"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  ArrowLeftRight,
} from "lucide-react";

function clock(value: number) {
  const seconds = Math.floor(value);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
function usePeaks(src: string, duration: number) {
  const [peaks, set] = useState<number[]>([]);
  useEffect(() => {
    if (
      !src.startsWith("blob:") ||
      !duration ||
      duration > 180 ||
      !window.OfflineAudioContext
    )
      return;
    const cancel = new AbortController();
    async function sample() {
      const file = await fetch(src, { signal: cancel.signal });
      const buffer = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(
        await file.arrayBuffer(),
      );
      if (cancel.signal.aborted) return;
      const data = buffer.getChannelData(0);
      const stride = Math.ceil(data.length / 84);
      const values = Array.from({ length: 84 }, (_, i) => {
        let peak = 0;
        for (
          let j = i * stride;
          j < Math.min(data.length, (i + 1) * stride);
          j++
        )
          peak = Math.max(peak, Math.abs(data[j]));
        return peak;
      });
      const max = Math.max(0.001, ...values);
      set(values.map((v) => v / max));
    }
    void sample().catch(() => {});
    return () => cancel.abort();
  }, [src, duration]);
  return peaks;
}
export function AudioDeck({
  src,
  label,
  onMeasure,
}: {
  src: string;
  label: string;
  onMeasure?: (n: number) => void;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, play] = useState(false);
  const [error, fail] = useState(false);
  const [time, seek] = useState(0);
  const [duration, measure] = useState(0);
  const [speed, rate] = useState(1);
  const peaks = usePeaks(src, duration);
  const progress = (duration ? (time / duration) * 100 : 0) + "%";
  const jump = (to: number) => {
    if (ref.current && duration) {
      ref.current.currentTime = to;
      seek(to);
    }
  };
  return (
    <div className="audio-deck" data-playing={playing}>
      <audio
        ref={ref}
        preload="metadata"
        src={src}
        aria-label={label}
        onLoadedMetadata={(e) => {
          const n = e.currentTarget.duration;
          if (Number.isFinite(n)) {
            measure(n);
            onMeasure?.(n);
          }
        }}
        onPlay={() => {
          play(true);
          fail(false);
        }}
        onPause={() => play(false)}
        onTimeUpdate={(e) => seek(e.currentTarget.currentTime)}
        onError={() => fail(true)}
      />
      <button
        type="button"
        className="play-disc"
        aria-label={(playing ? "Pause " : "Play ") + label}
        onClick={() => {
          const a = ref.current!;
          if (a.paused) void a.play().catch(() => fail(true));
          else a.pause();
        }}
      >
        {playing ? (
          <Pause size={17} fill="currentColor" />
        ) : (
          <Play size={17} fill="currentColor" />
        )}
      </button>
      <div className="audio-track">
        <div
          className="scrub"
          style={{ "--played": progress } as CSSProperties}
        >
          {peaks.length > 0 ? (
            <div className="peaks">
              {peaks.map((v, i) => (
                <i
                  key={i}
                  style={{
                    height: Math.max(6, v * 100) + "%",
                    background:
                      i * duration <= time * peaks.length
                        ? "var(--accent)"
                        : undefined,
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="track-line" />
          )}
          <input
            type="range"
            aria-label={"Seek " + label}
            aria-valuetext={clock(time)}
            min="0"
            max={duration || 1}
            step=".01"
            value={time}
            disabled={!duration}
            onChange={(e) => jump(+e.target.value)}
          />
        </div>
        <div>
          <span>{clock(time)}</span>
          <span>{error ? "Preview unavailable" : clock(duration)}</span>
        </div>
      </div>
      <button
        type="button"
        aria-label="Replay from start"
        onClick={() => jump(0)}
      >
        <RotateCcw size={15} />
      </button>
      <button
        type="button"
        aria-label={"Playback speed " + speed + " times"}
        onClick={() => {
          const n = speed === 2 ? 0.75 : speed + 0.25;
          ref.current!.playbackRate = n;
          rate(n);
        }}
      >
        {speed}×
      </button>
    </div>
  );
}

export function Picture({
  src,
  label,
  original,
}: {
  src: string;
  label: string;
  original?: string;
}) {
  const [zoom, setZoom] = useState(false);
  const [amount, move] = useState(50);
  const [compare, toggle] = useState(false);
  const [failed, fail] = useState(false);
  return (
    <div className="picture">
      <div className={zoom ? "picture-frame magnified" : "picture-frame"}>
        <img src={src} alt={label} referrerPolicy="no-referrer" />
        {compare && original && (
          <>
            <img
              className="prior"
              alt="Before"
              src={original}
              style={{ clipPath: "inset(0 " + (100 - amount) + "% 0 0)" }}
              onError={() => {
                fail(true);
                toggle(false);
              }}
              referrerPolicy="no-referrer"
            />
            <i style={{ left: amount + "%" }}>
              <ArrowLeftRight size={14} />
            </i>
            <input
              aria-label="Compare original and result"
              type="range"
              value={amount}
              onChange={(e) => move(+e.target.value)}
            />
          </>
        )}
      </div>
      <div className="picture-tools">
        {original && !failed && (
          <button
            type="button"
            aria-pressed={compare}
            onClick={() => {
              setZoom(false);
              toggle(!compare);
            }}
          >
            <ArrowLeftRight size={14} />
            {compare ? "Show result" : "Compare"}
          </button>
        )}
        <button
          type="button"
          aria-label={zoom ? "Fit image" : "Zoom image"}
          onClick={() => {
            toggle(false);
            setZoom(!zoom);
          }}
        >
          {zoom ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
        </button>
      </div>
      {failed && (
        <small>Original unavailable. Your result is still here.</small>
      )}
    </div>
  );
}
