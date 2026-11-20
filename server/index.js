// Signaling server for the video call app.
//
// WebRTC sends audio and video directly between browsers, but browsers can't
// find each other on their own. This server introduces them: it keeps track of
// who is in each room, tells everyone when someone joins or leaves, and passes
// connection metadata (offers, answers, ICE candidates) between them. No audio
// or video ever passes through this server.

import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";

const PORT = process.env.PORT || 3001;

// Every participant connects directly to every other one (a "mesh"), so each
// person uploads one copy of their video per participant. Four keeps that
// manageable on a normal laptop and home connection.
const MAX_PARTICIPANTS_PER_ROOM = 4;

// Room state. This is the single source of truth for who is in which room and
// whether their mic and camera are on:
//   roomId -> Map(socketId -> { audio: boolean, video: boolean })
// Clients keep their own copy in sync through the events below.
const rooms = new Map();

const app = express();
app.get("/", (req, res) => {
  res.send("Signaling server is running.");
});

const httpServer = createServer(app);

// The React dev server runs on another port (5173), so the browser treats it
// as a different origin and needs CORS permission to connect. There are no
// cookies or logins here, so allowing any origin is fine for a local demo.
// A real deployment would allow only its own domain.
const io = new Server(httpServer, { cors: { origin: "*" } });

io.on("connection", (socket) => {
  // ---------------------------------------------------------------------------
  // Room management: join
  // ---------------------------------------------------------------------------
  socket.on("join-room", ({ roomId, audio, video }) => {
    const room = rooms.get(roomId) ?? new Map();
    if (room.size >= MAX_PARTICIPANTS_PER_ROOM) {
      socket.emit("room-full");
      return;
    }

    // 1. Send the newcomer a snapshot of the room: who is already here and
    //    whether they're muted or have their camera off.
    const participants = [...room].map(([peerId, media]) => ({ peerId, ...media }));
    socket.emit("room-state", { participants });

    // 2. Add the newcomer to the room.
    room.set(socket.id, { audio, video });
    rooms.set(roomId, room);
    socket.join(roomId);
    socket.data.roomId = roomId;
    console.log(`[join]  ${socket.id} joined "${roomId}" (${room.size}/${MAX_PARTICIPANTS_PER_ROOM})`);

    // 3. Tell everyone else. Each of them will now send the newcomer an offer.
    socket.to(roomId).emit("user-joined", { peerId: socket.id, audio, video });
  });

  // ---------------------------------------------------------------------------
  // Room management: leave
  // ---------------------------------------------------------------------------
  // Clean leave: the user clicked "Leave call".
  socket.on("leave-room", () => leaveRoom(socket, "left"));

  // Ungraceful leave: the tab was closed, the browser crashed, or the network
  // dropped. Socket.IO notices the connection is gone and fires "disconnect".
  // After a clean leave this does nothing, because the socket is no longer in a room.
  socket.on("disconnect", (reason) => leaveRoom(socket, `disconnected: ${reason}`));

  // ---------------------------------------------------------------------------
  // State sync: mic / camera on or off
  // ---------------------------------------------------------------------------
  socket.on("media-state", ({ audio, video }) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    rooms.get(roomId).set(socket.id, { audio, video });
    socket.to(roomId).emit("media-state", { peerId: socket.id, audio, video });
  });

  // ---------------------------------------------------------------------------
  // Signaling relay: offer / answer / ICE candidate
  // ---------------------------------------------------------------------------
  // Each message says who it's for ("to"). The server passes it to that
  // socket unchanged and adds "from" so the receiver knows who sent it.
  // It never reads the SDP or the ICE candidate itself.
  socket.on("offer", ({ to, description }) => {
    io.to(to).emit("offer", { from: socket.id, description });
  });

  socket.on("answer", ({ to, description }) => {
    io.to(to).emit("answer", { from: socket.id, description });
  });

  socket.on("ice-candidate", ({ to, candidate }) => {
    io.to(to).emit("ice-candidate", { from: socket.id, candidate });
  });
});

// Removes a socket from its room and tells the others, so they can close their
// connection to it and remove its video tile.
function leaveRoom(socket, reason) {
  const roomId = socket.data.roomId;
  if (!roomId) return; // never joined, or already left

  socket.data.roomId = null;
  const room = rooms.get(roomId);
  room.delete(socket.id);
  if (room.size === 0) rooms.delete(roomId);
  socket.leave(roomId);

  console.log(`[leave] ${socket.id} left "${roomId}" (${reason})`);
  io.to(roomId).emit("user-left", { peerId: socket.id });
}

httpServer.listen(PORT, () => {
  console.log(`Signaling server listening on http://localhost:${PORT}`);
});
