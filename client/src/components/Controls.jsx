import { MicIcon, MicOffIcon, PhoneOffIcon, VideoIcon, VideoOffIcon } from "./Icons.jsx";

function ControlButton({ label, className = "", onClick, children }) {
  return (
    <button className={`control-btn ${className}`} onClick={onClick} aria-label={label} title={label}>
      <span className="control-icon">{children}</span>
      <span className="control-label">{label}</span>
    </button>
  );
}

export default function Controls({ isMicOn, isCameraOn, onToggleMic, onToggleCamera, onLeave }) {
  return (
    <footer className="controls">
      <ControlButton label={isMicOn ? "Mute" : "Unmute"} className={isMicOn ? "" : "is-off"} onClick={onToggleMic}>
        {isMicOn ? <MicIcon /> : <MicOffIcon />}
      </ControlButton>
      <ControlButton
        label={isCameraOn ? "Stop video" : "Start video"}
        className={isCameraOn ? "" : "is-off"}
        onClick={onToggleCamera}
      >
        {isCameraOn ? <VideoIcon /> : <VideoOffIcon />}
      </ControlButton>
      <ControlButton label="Leave call" className="leave" onClick={onLeave}>
        <PhoneOffIcon />
      </ControlButton>
    </footer>
  );
}
