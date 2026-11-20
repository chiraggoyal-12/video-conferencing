// Shows RTCPeerConnection.connectionState as a coloured status pill.
const STATES = {
  new: { label: "Connecting…", tone: "connecting" },
  connecting: { label: "Connecting…", tone: "connecting" },
  connected: { label: "Connected", tone: "connected" },
  disconnected: { label: "Disconnected", tone: "disconnected" },
  failed: { label: "Connection failed", tone: "disconnected" },
  closed: { label: "Disconnected", tone: "disconnected" },
};

const WAITING = { label: "Waiting for someone to join", tone: "idle" };

export default function ConnectionStatus({ state }) {
  const { label, tone } = state ? STATES[state] : WAITING;
  return (
    <div className={`status status-${tone}`} role="status">
      <span className="status-dot" />
      {label}
    </div>
  );
}
