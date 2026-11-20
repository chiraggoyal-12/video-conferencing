import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { VideoIcon } from "../components/Icons.jsx";

// A short random room code, e.g. "k3x9qa".
function createRoomId() {
  return Math.random().toString(36).slice(2, 8);
}

export default function Home() {
  const navigate = useNavigate();
  const [roomCode, setRoomCode] = useState("");

  function handleJoin(event) {
    event.preventDefault();
    const code = roomCode.trim();
    if (code) navigate(`/room/${encodeURIComponent(code)}`);
  }

  return (
    <main className="centered-page">
      <div className="card">
        <div className="logo">
          <VideoIcon />
        </div>
        <h1>Video Call</h1>
        <p className="muted">Peer-to-peer video calls in the browser, powered by WebRTC.</p>

        <button className="btn btn-primary" onClick={() => navigate(`/room/${createRoomId()}`)}>
          Start a new room
        </button>

        <div className="divider">or join an existing room</div>

        <form className="join-form" onSubmit={handleJoin}>
          <input
            value={roomCode}
            onChange={(event) => setRoomCode(event.target.value)}
            placeholder="Room code"
            aria-label="Room code"
          />
          <button className="btn" type="submit" disabled={!roomCode.trim()}>
            Join
          </button>
        </form>
      </div>
    </main>
  );
}
