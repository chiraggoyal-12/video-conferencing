import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useWebRTC } from "../hooks/useWebRTC.js";
import Controls from "./Controls.jsx";
import { CheckIcon, CopyIcon, UsersIcon } from "./Icons.jsx";
import VideoTile from "./VideoTile.jsx";

export default function Call({ roomId }) {
  const navigate = useNavigate();
  const { localStream, peers, error, isMicOn, isCameraOn, toggleMic, toggleCamera } = useWebRTC(roomId);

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

  const participantCount = peers.size + 1;
  // While we're alone, a "waiting" tile takes the second slot.
  const tileCount = Math.max(participantCount, 2);

  return (
    <div className="call">
      <header className="call-header">
        <div className="room-info">
          <span className="muted">Room</span>
          <span className="room-code">{roomId}</span>
          <CopyLinkButton />
        </div>
        <div className="status">
          <UsersIcon size={15} />
          {participantCount === 1 ? "Only you so far" : `${participantCount} in this call`}
        </div>
      </header>

      <main className="video-grid" data-count={tileCount}>
        <VideoTile stream={localStream} label="You" isLocal isMicOn={isMicOn} isCameraOn={isCameraOn} />

        {/* One tile per participant in `peers`. Tiles appear and disappear as people join and leave. */}
        {[...peers].map(([peerId, peer]) => (
          <VideoTile
            key={peerId}
            stream={peer.stream}
            label={`Guest ${peerId.slice(0, 4)}`}
            isMicOn={peer.audio !== false}
            isCameraOn={peer.video !== false}
            connectionState={peer.connectionState}
          />
        ))}

        {peers.size === 0 && (
          <div className="tile">
            <div className="tile-placeholder">
              <div className="spinner" />
              <p>Waiting for others to join. Share the room link!</p>
            </div>
          </div>
        )}
      </main>

      {/* Leaving navigates away, which unmounts this component. useWebRTC's
          cleanup then tells the server and closes every connection. */}
      <Controls
        isMicOn={isMicOn}
        isCameraOn={isCameraOn}
        onToggleMic={toggleMic}
        onToggleCamera={toggleCamera}
        onLeave={() => navigate("/")}
      />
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
