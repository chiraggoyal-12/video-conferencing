import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import Call from "../components/Call.jsx";

export default function Room() {
  const { roomId } = useParams();
  const [hasJoined, setHasJoined] = useState(false);

  // Browsers won't autoplay video that has sound until the user has clicked
  // something on the page. This one "Join call" click makes sure the other
  // person's video plays, even if the room link was opened in a new tab.
  if (!hasJoined) {
    return (
      <main className="centered-page">
        <div className="card">
          <p className="eyebrow">Room</p>
          <h1 className="room-code-large">{roomId}</h1>
          <p className="muted">Your browser will ask to use your camera and microphone.</p>
          <button className="btn btn-primary" onClick={() => setHasJoined(true)}>
            Join call
          </button>
          <Link to="/" className="text-link">
            Back to home
          </Link>
        </div>
      </main>
    );
  }

  return <Call roomId={roomId} />;
}
