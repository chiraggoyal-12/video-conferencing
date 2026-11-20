import { useEffect, useState } from "react";
import { io } from "socket.io-client";

const SIGNALING_SERVER_URL = import.meta.env.VITE_SIGNALING_SERVER_URL || "http://localhost:3001";

// A STUN server tells the browser its public IP address and port, so peers on
// different networks can find a route to each other. Two tabs on one machine
// connect without it, but a real deployment needs it (and often a TURN server).
const RTC_CONFIG = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

/**
 * Runs a one-to-one WebRTC call in `roomId`.
 *
 *   1. Get the camera and microphone (getUserMedia).
 *   2. Connect to the signaling server and join the room.
 *   3. When the other person is in the room, exchange offer, answer and
 *      ICE candidates through the server.
 *   4. Audio and video then flow directly between the two browsers.
 */
export function useWebRTC(roomId) {
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  // null until a peer connection exists, then a copy of RTCPeerConnection.connectionState
  const [connectionState, setConnectionState] = useState(null);
  const [error, setError] = useState(null);
  const [isMicOn, setIsMicOn] = useState(true);
  const [isCameraOn, setIsCameraOn] = useState(true);

  useEffect(() => {
    // Set to true by the cleanup function below. Needed because the
    // component can unmount while we're still waiting for camera access.
    let cancelled = false;
    let stream = null;
    let socket = null;
    let peerConnection = null;
    let remotePeerId = null;

    // Creates the RTCPeerConnection to `peerId`, closing any older one.
    function createPeerConnection(peerId) {
      peerConnection?.close();

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnection = pc;
      remotePeerId = peerId;

      // Send our camera and microphone tracks to the other peer.
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      // ICE candidate handling (our side): the browser finds possible network
      // paths to this machine (local IP, public IP from STUN, ...). Each one
      // is sent to the other peer through the signaling server as it's found.
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit("ice-candidate", { to: peerId, candidate: event.candidate });
        }
      };

      // The other peer's audio and video tracks arrive here.
      pc.ontrack = (event) => setRemoteStream(event.streams[0]);

      // new -> connecting -> connected (or disconnected / failed). Shown in the UI.
      pc.onconnectionstatechange = () => setConnectionState(pc.connectionState);

      setRemoteStream(null);
      setConnectionState(pc.connectionState);
      return pc;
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

      // Join on every connect, so we rejoin automatically if the socket reconnects.
      socket.on("connect", () => socket.emit("join-room", roomId));

      socket.on("room-full", () => setError("This room is full. It already has 2 people in it."));

      // -----------------------------------------------------------------------
      // Offer/answer exchange
      // -----------------------------------------------------------------------
      // The person already in the room makes the offer when someone new
      // joins, and the newcomer only ever answers. Because only one side
      // offers, the two peers never send offers to each other at the same time.

      // We're already in the room and someone joined: offer them a connection.
      socket.on("user-joined", async ({ peerId }) => {
        const pc = createPeerConnection(peerId);
        const offer = await pc.createOffer(); // SDP: the media we send and the codecs we support
        await pc.setLocalDescription(offer);
        socket.emit("offer", { to: peerId, description: pc.localDescription });
      });

      // We're the newcomer and got an offer: accept it and send back an answer.
      socket.on("offer", async ({ from, description }) => {
        const pc = createPeerConnection(from);
        await pc.setRemoteDescription(description);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("answer", { to: from, description: pc.localDescription });
      });

      // The newcomer accepted our offer. Both sides now know each other's SDP.
      socket.on("answer", async ({ from, description }) => {
        if (from !== remotePeerId) return;
        await peerConnection.setRemoteDescription(description);
      });

      // -----------------------------------------------------------------------
      // ICE candidate handling (their side)
      // -----------------------------------------------------------------------
      // Each candidate is one possible network path to the other peer. The
      // browser tries them and uses the first pair that works.
      // A candidate can arrive while the offer or answer above is still being
      // processed. That's fine: Socket.IO delivers messages in order, and the
      // browser queues addIceCandidate until setRemoteDescription is done.
      socket.on("ice-candidate", async ({ from, candidate }) => {
        if (from !== remotePeerId) return;
        try {
          await peerConnection.addIceCandidate(candidate);
        } catch (err) {
          console.warn("Could not add ICE candidate", err);
        }
      });
    }

    start();

    // Runs when we leave the room page (or roomId changes).
    return () => {
      cancelled = true;
      socket?.disconnect();
      peerConnection?.close();
      stream?.getTracks().forEach((track) => track.stop()); // turns the camera light off
    };
  }, [roomId]);

  // Mute: the audio track keeps running but sends silence. The connection
  // stays up and nothing has to be renegotiated.
  function toggleMic() {
    const enabled = !isMicOn;
    localStream?.getAudioTracks().forEach((track) => (track.enabled = enabled));
    setIsMicOn(enabled);
  }

  // Camera off: same idea, the video track sends black frames.
  function toggleCamera() {
    const enabled = !isCameraOn;
    localStream?.getVideoTracks().forEach((track) => (track.enabled = enabled));
    setIsCameraOn(enabled);
  }

  return {
    localStream,
    remoteStream,
    connectionState,
    error,
    isMicOn,
    isCameraOn,
    toggleMic,
    toggleCamera,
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
