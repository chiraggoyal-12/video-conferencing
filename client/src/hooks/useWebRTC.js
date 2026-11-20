import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";

const SIGNALING_SERVER_URL = import.meta.env.VITE_SIGNALING_SERVER_URL || "http://localhost:3001";

// A STUN server tells the browser its public IP address and port, so peers on
// different networks can find a route to each other. Tabs on one machine
// connect without it, but a real deployment needs it (and often a TURN server).
const RTC_CONFIG = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

/**
 * Runs a WebRTC call in `roomId` with up to 3 other people. It's a "mesh":
 * we hold one RTCPeerConnection per other participant.
 *
 *   1. Get the camera and microphone (getUserMedia).
 *   2. Connect to the signaling server and join the room.
 *   3. For each other participant, exchange offer, answer and ICE candidates
 *      through the server.
 *   4. Audio and video then flow directly between the browsers.
 */
export function useWebRTC(roomId) {
  const [localStream, setLocalStream] = useState(null);
  // Everyone else in the room, keyed by their id. The video grid renders this:
  //   peerId -> { stream, connectionState, audio, video }
  const [peers, setPeers] = useState(() => new Map());
  const [error, setError] = useState(null);
  const [isMicOn, setIsMicOn] = useState(true);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const socketRef = useRef(null); // lets the mute/camera buttons send "media-state"

  useEffect(() => {
    // Set to true by the cleanup function below. Needed because the
    // component can unmount while we're still waiting for camera access.
    let cancelled = false;
    let stream = null;
    let socket = null;

    // The RTCPeerConnection objects, one per other participant:
    //   peerId -> RTCPeerConnection
    // They're mutable browser objects that the UI never renders, so they live
    // here instead of in React state. `peers` holds what the UI shows.
    const peerConnections = new Map();

    // Adds or updates one participant in `peers`. A new Map makes React re-render.
    function updatePeer(peerId, changes) {
      setPeers((prev) => new Map(prev).set(peerId, { ...prev.get(peerId), ...changes }));
    }

    // Set up the connection to one other participant.
    function createPeerConnection(peerId) {
      peerConnections.get(peerId)?.close(); // replace any old connection to them

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnections.set(peerId, pc);

      // Send our camera and microphone tracks to this participant.
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      // ICE candidate handling (our side): the browser finds possible network
      // paths to this machine (local IP, public IP from STUN, ...). Each one
      // is sent to the participant through the signaling server as it's found.
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit("ice-candidate", { to: peerId, candidate: event.candidate });
        }
      };

      // This participant's audio and video tracks arrive here.
      pc.ontrack = (event) => updatePeer(peerId, { stream: event.streams[0] });

      // new -> connecting -> connected (or disconnected / failed). Shown on their tile.
      pc.onconnectionstatechange = () => updatePeer(peerId, { connectionState: pc.connectionState });

      updatePeer(peerId, { connectionState: pc.connectionState });
      return pc;
    }

    // Tear down the connection to a participant who left and remove their tile.
    function removePeer(peerId) {
      peerConnections.get(peerId)?.close();
      peerConnections.delete(peerId);
      setPeers((prev) => {
        const next = new Map(prev);
        next.delete(peerId);
        return next;
      });
    }

    async function start() {
      // getUserMedia only exists on secure pages: https:// or http://localhost.
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Camera access needs a secure page. Open the app on http://localhost or over HTTPS.");
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch (err) {
        if (!cancelled) setError(describeMediaError(err));
        return;
      }
      if (cancelled) {
        // We left the page while the permission prompt was open: release the camera.
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      setLocalStream(stream);

      socket = io(SIGNALING_SERVER_URL);
      socketRef.current = socket;

      // Join on every connect, so we rejoin automatically if the socket reconnects.
      socket.on("connect", () => socket.emit("join-room", { roomId, ...mediaStateOf(stream) }));

      socket.on("room-full", () => {
        // We're not joining: release the camera and disconnect straight away.
        stream.getTracks().forEach((track) => track.stop());
        socket.disconnect();
        setError("This room is full. It already has 4 people in it.");
      });

      // -----------------------------------------------------------------------
      // Room management: join / leave / state sync
      // -----------------------------------------------------------------------

      // Snapshot when we join: who is already here, and their mic/camera state.
      // Their tiles appear straight away. Each of them is about to send us an offer.
      socket.on("room-state", ({ participants }) => {
        participants.forEach(({ peerId, audio, video }) => updatePeer(peerId, { audio, video }));
      });

      // Someone joined after us: create a connection for them and send an offer.
      // The person already in the room always makes the offer and the newcomer
      // only answers, so two peers never send offers to each other at the same time.
      socket.on("user-joined", async ({ peerId, audio, video }) => {
        updatePeer(peerId, { audio, video });
        const pc = createPeerConnection(peerId);
        const offer = await pc.createOffer(); // SDP: the media we send and the codecs we support
        await pc.setLocalDescription(offer);
        socket.emit("offer", { to: peerId, description: pc.localDescription });
      });

      // Someone left: they clicked Leave, closed the tab, or lost their connection.
      socket.on("user-left", ({ peerId }) => removePeer(peerId));

      // Someone muted or unmuted, or turned their camera off or on.
      socket.on("media-state", ({ peerId, audio, video }) => updatePeer(peerId, { audio, video }));

      // -----------------------------------------------------------------------
      // Offer/answer exchange
      // -----------------------------------------------------------------------

      // We're the newcomer and someone already in the room sent an offer:
      // accept it and send back an answer.
      socket.on("offer", async ({ from, description }) => {
        const pc = createPeerConnection(from);
        await pc.setRemoteDescription(description);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("answer", { to: from, description: pc.localDescription });
      });

      // The newcomer accepted our offer. Both sides now know each other's SDP.
      socket.on("answer", async ({ from, description }) => {
        await peerConnections.get(from)?.setRemoteDescription(description);
      });

      // -----------------------------------------------------------------------
      // ICE candidate handling (their side)
      // -----------------------------------------------------------------------
      // Each candidate is one possible network path to that participant. The
      // browser tries them and uses the first pair that works.
      // A candidate can arrive while the offer or answer above is still being
      // processed. That's fine: Socket.IO delivers messages in order, and the
      // browser queues addIceCandidate until setRemoteDescription is done.
      socket.on("ice-candidate", async ({ from, candidate }) => {
        const pc = peerConnections.get(from);
        if (!pc) return;
        try {
          await pc.addIceCandidate(candidate);
        } catch (err) {
          console.warn("Could not add ICE candidate", err);
        }
      });
    }

    start();

    // Leaving the call: runs when this component unmounts (the "Leave call"
    // button, the browser's back button) or when roomId changes.
    return () => {
      cancelled = true;
      socket?.emit("leave-room"); // a clean leave, so the server tells the others straight away
      socket?.disconnect();
      socketRef.current = null;
      peerConnections.forEach((pc) => pc.close());
      stream?.getTracks().forEach((track) => track.stop()); // turns the camera light off
    };
  }, [roomId]);

  // Mute: the audio track keeps running but sends silence. The connection
  // stays up and nothing has to be renegotiated.
  function toggleMic() {
    if (!localStream) return;
    localStream.getAudioTracks().forEach((track) => (track.enabled = !isMicOn));
    setIsMicOn(!isMicOn);
    // State sync: tell the others, so they show a "Muted" badge on our tile.
    socketRef.current?.emit("media-state", mediaStateOf(localStream));
  }

  // Camera off: same idea, the video track sends black frames.
  function toggleCamera() {
    if (!localStream) return;
    localStream.getVideoTracks().forEach((track) => (track.enabled = !isCameraOn));
    setIsCameraOn(!isCameraOn);
    socketRef.current?.emit("media-state", mediaStateOf(localStream));
  }

  return { localStream, peers, error, isMicOn, isCameraOn, toggleMic, toggleCamera };
}

// Whether our mic and camera are on, read from the tracks themselves.
function mediaStateOf(stream) {
  return {
    audio: stream.getAudioTracks().some((track) => track.enabled),
    video: stream.getVideoTracks().some((track) => track.enabled),
  };
}

function describeMediaError(err) {
  switch (err.name) {
    case "NotAllowedError":
      return "Camera and microphone access was blocked. Allow it from the icon in the address bar, then reload.";
    case "NotFoundError":
      return "No camera or microphone was found.";
    case "NotReadableError":
      return "Your camera or microphone is being used by another app.";
    default:
      return `Could not start the camera and microphone (${err.name}).`;
  }
}
