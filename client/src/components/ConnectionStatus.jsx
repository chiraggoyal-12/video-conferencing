// Shows one RTCPeerConnection's connectionState as a coloured status pill.
const STATES = {
  new: { label: "Connecting…", tone: "connecting" },
  connecting: { label: "Connecting…", tone: "connecting" },
  connected: { label: "Connected", tone: "connected" },
  disconnected: { label: "Disconnected", tone: "disconnected" },
  failed: { label: "Connection failed", tone: "disconnected" },
  closed: { label: "Disconnected", tone: "disconnected" },
};

export default function ConnectionStatus({ state = "new" }) {
  const { label, tone } = STATES[state];
  return (
    <div className={`status status-${tone}`} role="status">
      <span className="status-dot" />
      {label}
    </div>
  );
}
