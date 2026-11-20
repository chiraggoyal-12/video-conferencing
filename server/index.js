// Signaling server for the video call app.
//
// WebRTC sends audio and video directly between browsers, but two browsers
// can't find each other on their own. This server introduces them: it tells a
// peer when someone else joins its room, and passes connection metadata
// (offers, answers, ICE candidates) between them. No audio or video ever
// passes through this server.

import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";

const PORT = process.env.PORT || 3001;

// Phase 1: one-to-one calls only.
const MAX_PARTICIPANTS_PER_ROOM = 2;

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
  // Peer discovery: joining a room
  // ---------------------------------------------------------------------------
  socket.on("join-room", (roomId) => {
    // Socket.IO already keeps track of which sockets are in which room.
    const room = io.sockets.adapter.rooms.get(roomId); // a Set of socket ids, or undefined
    if (room && room.size >= MAX_PARTICIPANTS_PER_ROOM) {
      socket.emit("room-full");
      return;
    }

    socket.join(roomId);
    console.log(`[join] ${socket.id} joined room "${roomId}"`);

    // Tell the peer already in the room that someone new arrived. That peer
    // starts the WebRTC handshake by sending the newcomer an offer.
    socket.to(roomId).emit("user-joined", { peerId: socket.id });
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

httpServer.listen(PORT, () => {
  console.log(`Signaling server listening on http://localhost:${PORT}`);
});
