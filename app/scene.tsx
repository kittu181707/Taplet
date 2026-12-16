"use client";

import { useEffect, useRef } from "react";

// Both scenes stop on a hidden tab and render a still when motion is reduced.
function animate(draw: (time: number) => void) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0,
    time = 0,
    previous = 0;
  function tick(now: number) {
    if (now - previous >= 1000 / 32) {
      time += Math.min(now - previous, 60) / 1000;
      previous = now;
      draw(time);
    }
    frame = requestAnimationFrame(tick);
  }
  function resume() {
    cancelAnimationFrame(frame);
    draw(time);
    if (!motion.matches && !document.hidden)
      frame = requestAnimationFrame(tick);
  }
  motion.addEventListener("change", resume);
  document.addEventListener("visibilitychange", resume);
  resume();
  return () => {
    cancelAnimationFrame(frame);
    motion.removeEventListener("change", resume);
    document.removeEventListener("visibilitychange", resume);
  };
}

const { sin, cos, max, min, floor } = Math;
const clamp = (v: number) => min(1, max(0, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Interpolate a repeating lattice of deterministic noise.
const grain = Float32Array.from({ length: 256 * 256 }, (_, i) => {
  const n = sin(i * 131.71) * 43758.5453;
  return n - floor(n);
});
function noise(x: number, y: number) {
  const i = floor(x),
    j = floor(y);
  const u = x - i,
    v = y - j;
  const a = (j & 255) << 8,
    b = ((j + 1) & 255) << 8;
  const l = i & 255,
    r = (i + 1) & 255;
  const t = u * u * (3 - 2 * u);
  return mix(
    mix(grain[a + l], grain[a + r], t),
    mix(grain[b + l], grain[b + r], t),
    v * v * (3 - 2 * v),
  );
}

export function Flame() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const { width, height } = ctx.canvas;
    const pixels = ctx.createImageData(width, height);
    const data = pixels.data;
    return animate((time) => {
      // Integrate emissive gas through slices of a twisting, tapered plume.
      for (let j = 0; j < height; j++) {
        const y = 1 - j / height;
        const rise = 4 * y - time * 2.8;
        const curl = (noise(2, rise * 0.76) - 0.5) * y * 0.47;
        for (let i = 0; i < width; i++) {
          const x = i / width - 0.5;
          let heat = 0;
          for (let k = 0; k < 7; k++) {
            const z = (k - 3) * 0.078;
            const flow = noise(x * 4 + z * 2 + 9, rise + z) - 0.5;
            const r = x - curl + flow * (y * 0.41 + 0.035);
            const radius =
              0.404 -
              y * 0.46 +
              (noise(8 * x + z + 33, rise * 1.65) - 0.5) * min(0.19, y * 0.36);
            const cap = (y - 0.32) * min(0, y - 0.32) * 1.95;
            const d = radius - Math.sqrt(r * r + z * z + cap);
            heat += clamp(d * 10) * (0.185 + 0.13 * noise(x * 9 + k, rise * 2));
          }
          const p = (i + j * width) * 4;
          heat *= clamp((1 - y) * 6);
          data[p] = 255;
          data[p + 1] = 38 + 142 * heat;
          data[p + 2] = 5 + 221 * max(0, heat - 0.73);
          data[p + 3] = 255 * clamp(heat * 3.5);
        }
      }
      ctx.putImageData(pixels, 0, 0);
    });
  }, []);
  return <canvas ref={ref} width="80" height="96" />;
}

// Broad, radiused folds frame a quiet center. On a phone, route the
// returns above and below the composer instead of behind its edges.
function graphite(width: number, height: number) {
  const sheet = document.createElement("canvas");
  sheet.width = width;
  sheet.height = height;
  const ctx = sheet.getContext("2d")!;
  const portrait = width < height * 1.16;
  const r = min(
    width * (portrait ? 0.113 : 0.069),
    height * (portrait ? 0.073 : 0.091),
  );
  const path = new Path2D();
  const shadow = new Path2D();
  const pi = Math.PI;
  const top = height * (portrait ? 0.149 : 0.139);
  const left = width * (portrait ? 0.62 : 0.237);
  const side = width * 0.077;
  const upper = new Path2D();
  upper.moveTo(-r, top);
  upper.arc(left, top + r, r, -pi / 2, pi / 2);
  if (portrait) {
    upper.lineTo(-r, top + 2 * r);
  } else {
    upper.arcTo(side, top + 2 * r, side, height + r, r * 1.7);
    upper.lineTo(side, height + r);
  }
  path.addPath(upper);
  if (!portrait) upper.lineTo(-r, height + r);
  shadow.addPath(upper);

  if (!portrait) {
    const right = width * 0.825;
    const fold = new Path2D();
    fold.moveTo(width + r, height * 0.735);
    fold.arcTo(right, height * 0.735, right, 0, r * 1.55);
    fold.arc(right + r, height * 0.28, r, pi, 2 * pi);
    fold.arcTo(right + 2 * r, height * 0.51, width + r, height * 0.51, r * 0.7);
    fold.lineTo(width + r, height * 0.51);
    path.addPath(fold);
    shadow.addPath(fold);
  }

  const low = height * (portrait ? 0.645 : 0.647);
  const x = side + 2 * r;
  const bottom = new Path2D();
  if (portrait) {
    bottom.moveTo(width + r, low);
    bottom.arc(width * 0.34, low + r, r, -pi / 2, pi / 2, true);
    bottom.arcTo(width * 0.72, low + 2 * r, width * 0.72, height + r, r);
    bottom.lineTo(width * 0.72, height + r);
  } else {
    bottom.moveTo(x, height + r);
    bottom.arcTo(x, low, width, low, r * 1.18);
    bottom.arc(width * 0.545, low + r, r, -pi / 2, pi / 2);
    bottom.arcTo(x + 2 * r, low + 2 * r, x + 2 * r, height + r, r * 0.95);
    bottom.lineTo(x + 2 * r, height + r);
  }
  path.addPath(bottom);
  if (portrait) bottom.lineTo(width + r, height + r);
  shadow.addPath(bottom);

  // Bake the bevel and sharp rim once. Only the reflection moves per frame.
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, width, height);
  const samples = Math.min(96, Math.ceil(r));
  for (let i = samples; i > 0; i--) {
    const t = i / samples;
    const brightness = floor(186 * (1 - t) ** 1.44);
    ctx.strokeStyle =
      "rgb(" + brightness + "," + brightness + "," + brightness * 1.08 + ")";
    ctx.lineWidth = t * r * 2;
    ctx.stroke(path);
  }
  ctx.fillStyle = "#000000c0";
  ctx.fill(shadow);
  ctx.strokeStyle = "#fcfeff";
  ctx.lineWidth = max(1, r * 0.015);
  ctx.stroke(path);
  return sheet;
}

export function Landscape() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return;
    const ctx = context;
    let sheet: HTMLCanvasElement | undefined;
    let elapsed = 0,
      x = 0,
      y = 0,
      tx = 0,
      ty = 0;
    function lean(event: PointerEvent) {
      tx = event.clientX / innerWidth - 0.5;
      ty = event.clientY / innerHeight - 0.5;
    }
    function draw(time: number) {
      elapsed = time;
      if (!sheet) return;
      const w = canvas.width,
        h = canvas.height;
      x += (tx - x) * 0.07;
      y += (ty - y) * 0.07;
      // Ease back from the opening close-up, then keep a slow studio-light sweep.
      const zoom =
        1.032 + 0.012 * cos(time * 0.31) + 0.105 * Math.exp(-time * 2.45);
      ctx.drawImage(
        sheet,
        ((1 - zoom) * w) / 2 - x * w * 0.016,
        ((1 - zoom) * h) / 2 - y * h * 0.016,
        w * zoom,
        h * zoom,
      );
      ctx.globalCompositeOperation = "multiply";
      const sweep = ctx.createLinearGradient(
        0,
        0,
        w,
        h * (0.52 + 0.14 * sin(time * 0.29)),
      );
      const phase = 0.5 + 0.116 * sin(time * 0.41) + x * 0.12;
      sweep.addColorStop(0, "#0a0b0d");
      sweep.addColorStop(phase - 0.276, "#d6d7e0");
      sweep.addColorStop(phase - 0.15, "#4b4b50");
      sweep.addColorStop(phase, "#24252b");
      sweep.addColorStop(phase + 0.18, "#82848e");
      sweep.addColorStop(phase + 0.27, "#dcdee5");
      sweep.addColorStop(1, "#1a1b24");
      ctx.fillStyle = sweep;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
    }
    function resize() {
      const scale = min(
        devicePixelRatio,
        2048 / canvas.clientWidth,
        1600 / canvas.clientHeight,
      );
      const width = Math.round(canvas.clientWidth * scale);
      const height = Math.round(canvas.clientHeight * scale);
      if (
        !width ||
        !height ||
        (sheet && width === canvas.width && height === canvas.height)
      )
        return;
      canvas.width = width;
      canvas.height = height;
      sheet = graphite(width, height);
      draw(elapsed);
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    canvas.dataset.ready = "";
    window.addEventListener("pointermove", lean);
    const stop = animate(draw);
    return () => {
      stop();
      observer.disconnect();
      window.removeEventListener("pointermove", lean);
    };
  }, []);
  return <canvas className="landscape" ref={ref} aria-hidden="true" />;
}
