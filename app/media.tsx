"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  ArrowLeftRight,
  Repeat2,
  SkipBack,
  SkipForward,
  Scan,
} from "lucide-react";

import type { Cue } from "@/lib/studio";
function clock(value: number) {
  const seconds = Math.floor(value);
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
function usePeaks(src: string, duration: number) {
  const [peaks, set] = useState<number[]>([]);
  useEffect(() => {
    set([]);
    const local = src.startsWith("blob:");
    const staged = URL.parse(src)?.origin === "https://sfs.monid.ai";
    if (
      (!local && !staged) ||
      !duration ||
      duration > 180 ||
      !window.OfflineAudioContext
    )
      return;
    const cancel = new AbortController();
    async function sample() {
      const file = await fetch(src, {
        signal: cancel.signal,
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
      });
      const bytes = Number(file.headers.get("content-length"));
      if (!file.ok || (staged && !(bytes > 0 && bytes <= 8_000_000))) {
        await file.body?.cancel();
        return;
      }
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

function precise(n: number) {
  return clock(n) + "." + (Math.floor(n * 10) % 10);
}

export function MediaDeck({
  src,
  label,
  onMeasure,
  original,
  video = false,
  cues,
}: {
  src: string;
  label: string;
  onMeasure?: (n: number) => void;
  original?: string;
  video?: boolean;
  cues?: Cue[];
}) {
  const ref = useRef<HTMLMediaElement | null>(null);
  const [playing, play] = useState(false);
  const [error, fail] = useState(false);
  const [time, seek] = useState(0);
  const [duration, measure] = useState(0);
  const [speed, rate] = useState(1);
  const [before, compare] = useState(false);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState<number>();
  const [loop, repeat] = useState(false);
  const track = before && original ? original : src;
  const name = before ? "Original" : label;
  const peaks = usePeaks(video ? "" : track, duration);
  const resume = useRef<
    { at: number; play: boolean; muted: boolean; volume: number } | undefined
  >(undefined);
  const stop = Math.min(duration, end ?? duration);
  const active = cues?.findIndex((c) => time >= c.start && time < c.end) ?? -1;
  function switchTrack(toOriginal: boolean) {
    const el = ref.current;
    if (before === toOriginal || !el) return;
    resume.current = {
      at: el.currentTime,
      play: !el.paused,
      muted: el.muted,
      volume: el.volume,
    };
    el.pause();
    play(false);
    fail(false);
    measure(0);
    compare(toOriginal);
  }
  function jump(to: number) {
    const el = ref.current;
    if (!el || !duration) return;
    const at = Math.min(duration, Math.max(0, to));
    if (at < start || at >= stop) repeat(false);
    el.currentTime = at;
    seek(at);
  }
  function toggle() {
    const el = ref.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    if (loop && (el.currentTime < start || el.currentTime >= stop)) jump(start);
    void el.play().catch(() => fail(true));
  }
  function clear() {
    setStart(0);
    setEnd(undefined);
    repeat(false);
  }
  // A single timer follows the playback clock only while a section is looping.
  useEffect(() => {
    const el = ref.current;
    if (!el || !playing || !loop || !duration || stop <= start) return;
    let id: number;
    function check(media: HTMLMediaElement) {
      if (media.paused) return;
      if (media.currentTime >= stop || media.currentTime < start)
        media.currentTime = start;
      id = window.setTimeout(
        () => check(media),
        Math.max(32, ((stop - media.currentTime) * 1000) / media.playbackRate),
      );
    }
    check(el);
    return () => clearTimeout(id);
  }, [playing, loop, start, stop, duration, speed, track, time]);

  const speedButton = (
    <button
      type="button"
      aria-label={"Playback speed " + speed + " times"}
      onClick={() => {
        const n = speed >= 2 ? 0.5 : speed + 0.25;
        if (ref.current) ref.current.playbackRate = n;
        rate(n);
      }}
    >
      {speed}×
    </button>
  );
  const cueList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = cueList.current;
    const current = list?.children[active];
    if (!playing || !list || !current || list.matches(":hover")) return;
    const bounds = list.getBoundingClientRect(),
      row = current.getBoundingClientRect();
    if (row.top < bounds.top || row.bottom > bounds.bottom)
      list.scrollTop += row.top - bounds.top - (bounds.height - row.height) / 2;
  }, [active, playing]);

  const media = {
    src: track,
    preload: "metadata",
    "aria-label": name,
    ref: (el: HTMLMediaElement | null) => {
      ref.current = el;
    },
    onDurationChange: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      // Some recordings publish a finite timeline only after playback begins.
      const el = e.currentTarget;
      if (
        el.readyState >= 1 &&
        Number.isFinite(el.duration) &&
        el.duration > 0 &&
        el.duration !== duration
      ) {
        measure(el.duration);
        onMeasure?.(el.duration);
        if (start >= el.duration) clear();
      }
    },
    onLoadedMetadata: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      const el = e.currentTarget,
        n = el.duration;
      const pos = resume.current;
      resume.current = undefined;
      el.playbackRate = speed;
      if (Number.isFinite(n) && n > 0) {
        measure(n);
        onMeasure?.(n);
        if (start >= n) clear();
        if (pos) {
          el.volume = pos.volume;
          el.muted = pos.muted;
          el.currentTime = Math.min(pos.at, n);
          seek(el.currentTime);
          if (pos.play) void el.play().catch(() => play(false));
        }
      }
    },
    onPlay: () => {
      play(true);
      fail(false);
    },
    onPause: () => play(false),
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      if (!resume.current) seek(e.currentTarget.currentTime);
    },
    onRateChange: (e: React.SyntheticEvent<HTMLMediaElement>) =>
      rate(e.currentTarget.playbackRate),
    onEnded: (e: React.SyntheticEvent<HTMLMediaElement>) => {
      if (!loop) return;
      e.currentTarget.currentTime = start;
      void e.currentTarget.play().catch(() => play(false));
    },
    onError: () => {
      measure(0);
      resume.current = undefined;
      fail(true);
      play(false);
    },
  };
  return (
    <div className="media-review">
      {original && original !== src && (
        <div
          className="track-switch"
          role="group"
          aria-label="Compare with original"
        >
          <button
            type="button"
            aria-pressed={before}
            onClick={() => switchTrack(true)}
          >
            Original
          </button>
          <button
            type="button"
            aria-pressed={!before}
            onClick={() => switchTrack(false)}
          >
            Result
          </button>
        </div>
      )}
      {video ? (
        <>
          <video key={track} {...media} playsInline controls />
          {error && <small>Video preview unavailable</small>}
        </>
      ) : (
        <audio key={track} {...media} />
      )}
      {!video && (
        <div className="audio-deck" data-playing={playing}>
          <button
            type="button"
            className="play-disc"
            aria-label={(playing ? "Pause " : "Play ") + name}
            onClick={toggle}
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
              style={
                {
                  "--played": (duration ? (time / duration) * 100 : 0) + "%",
                } as CSSProperties
              }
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
              {!!duration && (loop || start > 0 || end != null) && (
                <span
                  className="review-span"
                  style={{
                    left: (start / duration) * 100 + "%",
                    right: (1 - stop / duration) * 100 + "%",
                  }}
                />
              )}
              <input
                type="range"
                aria-label={"Seek " + name}
                aria-valuetext={precise(time)}
                min="0"
                max={duration || 1}
                step=".01"
                value={duration ? time : 0}
                disabled={!duration}
                onChange={(e) => jump(+e.target.value)}
              />
            </div>
            <div>
              <span>{precise(time)}</span>
              <span>{error ? "Preview unavailable" : precise(duration)}</span>
            </div>
          </div>
          {speedButton}
        </div>
      )}
      {!!duration && (
        <div className="review-tools" role="group" aria-label="Playback region">
          {video && (
            <div className="video-trim">
              <button
                type="button"
                aria-label="Back one tenth of a second"
                onClick={() => {
                  ref.current?.pause();
                  jump((ref.current?.currentTime ?? time) - 0.1);
                }}
              >
                −0.1s
              </button>
              <span>{precise(time)}</span>
              <button
                type="button"
                aria-label="Forward one tenth of a second"
                onClick={() => {
                  ref.current?.pause();
                  jump((ref.current?.currentTime ?? time) + 0.1);
                }}
              >
                +0.1s
              </button>
              {speedButton}
            </div>
          )}
          <button
            type="button"
            aria-label="Back five seconds"
            title="Back 5 seconds"
            onClick={() => jump(time - 5)}
          >
            <SkipBack size={14} />
            5s
          </button>
          <button
            type="button"
            aria-label="Forward five seconds"
            title="Forward 5 seconds"
            onClick={() => jump(time + 5)}
          >
            5s
            <SkipForward size={14} />
          </button>
          <button
            type="button"
            aria-label="Set loop start"
            title="Set start at playhead"
            disabled={time >= stop - 0.1}
            onClick={() =>
              setStart(Math.min(stop - 0.1, ref.current?.currentTime ?? time))
            }
          >
            In {precise(start)}
          </button>
          <button
            type="button"
            aria-label="Set loop end"
            title="Set end at playhead"
            disabled={time <= start + 0.1}
            onClick={() => {
              setEnd(Math.max(start + 0.1, ref.current?.currentTime ?? time));
              jump(start);
            }}
          >
            Out {precise(stop)}
          </button>
          <button
            type="button"
            aria-pressed={loop}
            onClick={() => {
              if (!loop) {
                jump(start);
                if (ref.current?.paused) toggle();
              }
              repeat(!loop);
            }}
          >
            <Repeat2 size={15} />
            Loop
          </button>
          <button
            type="button"
            title="Clear playback region"
            aria-label="Reset loop"
            disabled={!loop && !start && end == null}
            onClick={clear}
          >
            <RotateCcw size={14} />
          </button>
        </div>
      )}
      {cues?.length ? (
        <div
          ref={cueList}
          className="cue-list"
          role="group"
          aria-label="Timed captions"
        >
          {cues.map((cue, i) => (
            <button
              key={i}
              type="button"
              aria-current={active === i ? "true" : undefined}
              disabled={!duration || cue.start >= duration}
              onClick={() => {
                repeat(false);
                jump(cue.start);
                if (ref.current?.paused)
                  void ref.current.play().catch(() => fail(true));
              }}
            >
              <span>{precise(cue.start)}</span>
              {cue.line}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Picture({
  src,
  label,
  original,
  alternatives = [],
}: {
  src: string;
  label: string;
  original?: string;
  alternatives?: { url: string; label: string }[];
}) {
  const [zoom, setZoom] = useState(1);
  const [size, resize] = useState("");
  const [amount, move] = useState(50);
  const [compare, toggle] = useState(false);
  const [selected, pick] = useState(0);
  const [failed, fail] = useState(false);
  const [unavailable, missing] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const options =
    original && original !== src
      ? [{ label: "Original", url: original }, ...alternatives]
      : alternatives;
  const prior = options[selected];
  function magnify(next: number) {
    const box = frame.current;
    if (!box) return;
    const x = (box.scrollLeft + box.clientWidth / 2) / box.scrollWidth;
    const y = (box.scrollTop + box.clientHeight / 2) / box.scrollHeight;
    toggle(false);
    setZoom(next);
    requestAnimationFrame(() => {
      box.scrollLeft = x * box.scrollWidth - box.clientWidth / 2;
      box.scrollTop = y * box.scrollHeight - box.clientHeight / 2;
    });
  }
  return (
    <div className="picture">
      <div
        ref={frame}
        className={zoom > 1 ? "picture-frame magnified" : "picture-frame"}
        tabIndex={zoom > 1 ? 0 : undefined}
      >
        <img
          src={src}
          alt={label}
          style={{ width: zoom * 100 + "%" }}
          referrerPolicy="no-referrer"
          onError={() => missing(true)}
          onLoad={(e) => {
            const img = e.currentTarget;
            resize(img.naturalWidth + " × " + img.naturalHeight);
          }}
        />
        {compare && prior && (
          <>
            <img
              className="prior"
              key={prior.url}
              alt={prior.label}
              src={prior.url}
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
              type="range"
              aria-label={"Compare " + prior.label + " and result"}
              value={amount}
              onChange={(e) => move(+e.target.value)}
            />
          </>
        )}
      </div>
      {unavailable ? (
        <small>Image preview unavailable</small>
      ) : (
        <div className="picture-tools">
          <small>{size}</small>
          {prior && (
            <>
              {options.length > 1 && (
                <select
                  aria-label="Compare against"
                  value={selected}
                  onChange={(e) => {
                    pick(+e.target.value);
                    fail(false);
                    setZoom(1);
                    toggle(true);
                  }}
                >
                  {options.map((o, i) => (
                    <option key={i} value={i}>
                      {o.label}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                aria-pressed={compare}
                onClick={() => {
                  setZoom(1);
                  fail(false);
                  toggle(!compare);
                }}
              >
                <ArrowLeftRight size={14} />
                {compare
                  ? "Show result"
                  : options.length === 1 && prior.label !== "Original"
                    ? "Compare " + prior.label
                    : "Compare"}
              </button>
            </>
          )}
          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoom === 1}
            onClick={() => magnify(zoom / 2)}
          >
            <ZoomOut size={16} />
          </button>
          <button
            type="button"
            aria-label="Fit image"
            disabled={zoom === 1}
            onClick={() => magnify(1)}
          >
            <Scan size={14} />
            {zoom === 1 ? "Fit" : zoom + "×"}
          </button>
          <button
            type="button"
            aria-label="Zoom image"
            disabled={zoom >= 4}
            onClick={() => magnify(zoom * 2)}
          >
            <ZoomIn size={16} />
          </button>
        </div>
      )}
      {failed && (
        <small>Comparison unavailable. Your result is still here.</small>
      )}
    </div>
  );
}
