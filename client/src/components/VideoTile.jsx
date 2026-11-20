import { useEffect, useRef } from "react";
import { MicOffIcon } from "./Icons.jsx";

// One participant's video. A MediaStream can't be passed to <video> as a
// normal prop, so we attach it through a ref: video.srcObject = stream.
export default function VideoTile({ stream, label, isLocal = false, isCameraOff = false, isMicOff = false, placeholder }) {
  const videoRef = useRef(null);

  useEffect(() => {
    videoRef.current.srcObject = stream;
  }, [stream]);

  const showVideo = stream && !isCameraOff;

  return (
    <div className="tile">
      {/* Our own video is muted so we don't hear ourselves, and mirrored like a mirror. */}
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
              <p>{placeholder}</p>
            </>
          )}
        </div>
      )}

      <div className="tile-label">
        {isMicOff && <MicOffIcon size={14} />}
        {label}
      </div>
    </div>
  );
}
