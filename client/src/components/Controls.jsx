import { MicIcon, MicOffIcon, VideoIcon, VideoOffIcon } from "./Icons.jsx";

function ControlButton({ label, isOff = false, onClick, children }) {
  return (
    <button className={`control-btn ${isOff ? "is-off" : ""}`} onClick={onClick} aria-label={label} title={label}>
      <span className="control-icon">{children}</span>
      <span className="control-label">{label}</span>
    </button>
  );
}

export default function Controls({ isMicOn, isCameraOn, onToggleMic, onToggleCamera }) {
  return (
    <footer className="controls">
      <ControlButton label={isMicOn ? "Mute" : "Unmute"} isOff={!isMicOn} onClick={onToggleMic}>
        {isMicOn ? <MicIcon /> : <MicOffIcon />}
      </ControlButton>
      <ControlButton label={isCameraOn ? "Stop video" : "Start video"} isOff={!isCameraOn} onClick={onToggleCamera}>
        {isCameraOn ? <VideoIcon /> : <VideoOffIcon />}
      </ControlButton>
    </footer>
  );
}
