import { useState } from "react";
import { Link } from "react-router-dom";
import { useWebRTC } from "../hooks/useWebRTC.js";
import ConnectionStatus from "./ConnectionStatus.jsx";
import Controls from "./Controls.jsx";
import { CheckIcon, CopyIcon } from "./Icons.jsx";
import VideoTile from "./VideoTile.jsx";

export default function Call({ roomId }) {
  const { localStream, remoteStream, connectionState, error, isMicOn, isCameraOn, toggleMic, toggleCamera } =
    useWebRTC(roomId);

  if (error) {
    return (
      <main className="centered-page">
        <div className="card">
          <h1>Can't join the call</h1>
          <p className="muted">{error}</p>
          <Link to="/" className="btn btn-primary">
            Back to home
          </Link>
        </div>
      </main>
    );
  }

  return (
    <div className="call">
      <header className="call-header">
        <div className="room-info">
          <span className="muted">Room</span>
          <span className="room-code">{roomId}</span>
          <CopyLinkButton />
        </div>
        <ConnectionStatus state={connectionState} />
      </header>

      <main className="video-grid">
        <VideoTile stream={localStream} label="You" isLocal isCameraOff={!isCameraOn} isMicOff={!isMicOn} />
        <VideoTile
          stream={remoteStream}
          label="Guest"
          placeholder={connectionState ? "Connecting…" : "Waiting for someone to join. Share the room link!"}
        />
      </main>

      <Controls isMicOn={isMicOn} isCameraOn={isCameraOn} onToggleMic={toggleMic} onToggleCamera={toggleCamera} />
    </div>
  );
}

function CopyLinkButton() {
  const [copied, setCopied] = useState(false);

  async function copyLink() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button className="btn btn-small" onClick={copyLink}>
      {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}
