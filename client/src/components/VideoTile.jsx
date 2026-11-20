import { useEffect, useRef } from "react";
import ConnectionStatus from "./ConnectionStatus.jsx";
import { MicOffIcon, VideoOffIcon } from "./Icons.jsx";

// One participant's video. A MediaStream can't be passed to <video> as a
// normal prop, so we attach it through a ref: video.srcObject = stream.
export default function VideoTile({ stream, label, isLocal = false, isMicOn = true, isCameraOn = true, connectionState }) {
  const videoRef = useRef(null);

  useEffect(() => {
    videoRef.current.srcObject = stream ?? null;
  }, [stream]);

  const showVideo = stream && isCameraOn;

  return (
    <div className="tile">
      {/* Our own video is muted so we don't hear ourselves, and mirrored like a mirror.
          When the camera is off the video is hidden, not removed: it still plays the audio. */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isLocal}
        className={`${isLocal ? "mirrored" : ""} ${showVideo ? "" : "hidden"}`}
      />

      {!showVideo && (
        <div className="tile-placeholder">
          {stream ? (
            <div className="avatar">{label.charAt(0).toUpperCase()}</div>
          ) : (
            <>
              <div className="spinner" />
              <p>Connecting…</p>
            </>
          )}
        </div>
      )}

      {/* Mic and camera state. For other participants this comes from their "media-state" events. */}
      <div className="tile-badges">
        {!isMicOn && (
          <span className="badge">
            <MicOffIcon size={13} /> Muted
          </span>
        )}
        {!isCameraOn && (
          <span className="badge">
            <VideoOffIcon size={13} /> Camera off
          </span>
        )}
      </div>

      {!isLocal && (
        <div className="tile-status">
          <ConnectionStatus state={connectionState} />
        </div>
      )}

      <div className="tile-label">{label}</div>
    </div>
  );
}
