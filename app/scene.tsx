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

// Each fin twists about its spine as it rises. Project both long edges
// through the same camera and paint from the rear of the stack forward.
function plume(
  ctx: CanvasRenderingContext2D,
  size: number,
  time: number,
  px: number,
  py: number,
  phase: number,
) {
  const count = 29;
  const yaw = 0.25 * sin(time * 0.47 + phase) + px * 0.44;
  const pitch = 0.15 * cos(time * 0.38 + phase) + py * 0.22;
  const cy = cos(yaw),
    sy = sin(yaw),
    cx = cos(pitch),
    sx = sin(pitch);
  const arc = sin(time * 0.54 + phase);
  const steps = 62;
  // Each row stores projected left and right points as x0, y0, x1, y1.
  const edge = new Float32Array(4 * (steps + 1));
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    const spread = u - 0.5;
    const length = 1.31 - 0.29 * u + 0.035 * sin(time * 0.58 + u * 5 + phase);
    const tilt = phase * 0.06 + u * 0.45 + arc * 0.16;
    for (let j = 0; j <= steps; j++) {
      const v = j / steps;
      const angle = tilt + 0.75 * sin(v * 6 + u * 2 + arc * 0.4);
      const taper = (0.65 + 0.35 * sin(Math.PI * v)) * (1 - v ** 8);
      const bend = sin(v * 6.3 + spread * 1.23 + 0.46 * arc - 0.83);
      const x = 0.15 + 0.31 * u + 0.153 * bend + 0.045 * arc * v - 0.205 * v;
      const y = v * length;
      const z = 0.42 * spread + 0.13 * sin(v * 4 + u * 2 + time * 0.37 + phase);
      for (let k = 0; k < 2; k++) {
        const d = (k - 0.5) * 0.145 * taper;
        const a = x + d * cos(angle),
          b = z + d * sin(angle);
        const rx = a * cy + b * sy;
        const rz = b * cy - a * sy;
        const ry = (y - 0.5) * cx - rz * sx;
        const depth = (y - 0.5) * sx + rz * cx;
        const projection = 2.8 / (2.8 - depth);
        const idx = j * 4 + k * 2;
        edge[idx] = rx * projection;
        edge[idx + 1] = ry * projection + 0.5;
      }
    }
    const path = new Path2D();
    path.moveTo(edge[0], edge[1]);
    for (let j = 1; j <= steps; j++) path.lineTo(edge[4 * j], edge[4 * j + 1]);
    for (let j = steps; j >= 0; j--)
      path.lineTo(edge[4 * j + 2], edge[4 * j + 3]);
    path.closePath();
    const heat = (0.5 + 0.5 * cos(u * 6 + time * 0.56 + phase)) ** 4;
    const shine = 0.5 + 0.5 * sin(u * 9 + time * 0.47 + phase + px);
    const band = 0.48 + 0.14 * sin(u * 4 + 0.45 * time + phase) - py * 0.09;
    const reflection = 84 * shine;
    const grad = ctx.createLinearGradient(0.15, 0, -0.08, length);
    grad.addColorStop(0, "#000");
    grad.addColorStop(band - 0.19, "#08090c");
    grad.addColorStop(band - 0.04, "#26262b");
    grad.addColorStop(
      band,
      `rgb(${40 + reflection} ${41 + reflection} ${45 + reflection})`,
    );
    grad.addColorStop(band + 0.13, "#17191f");
    grad.addColorStop(band + 0.22, "#070709");
    grad.addColorStop(0.89, `rgb(${27 + 70 * heat} ${18 + 20 * heat} 16)`);
    grad.addColorStop(1, "#000");
    ctx.fillStyle = grad;
    ctx.fill(path);
    const light = ctx.createLinearGradient(0.15, 0, -0.08, length);
    light.addColorStop(0, "#111217");
    light.addColorStop(band - 0.2, "#393a42");
    light.addColorStop(band, `rgb(248 249 255 / ${0.35 + 0.65 * shine})`);
    light.addColorStop(
      band + 0.12,
      `rgb(${71 + 172 * heat} ${72 + 24 * heat} ${82 - 44 * heat})`,
    );
    light.addColorStop(0.83, `rgb(254 97 24 / ${0.11 + 0.88 * heat})`);
    light.addColorStop(0.94, `rgb(255 124 60 / ${0.08 + 0.72 * heat})`);
    light.addColorStop(1, "#0000");
    ctx.lineWidth = min(1.5, devicePixelRatio) / size;
    ctx.strokeStyle = light;
    ctx.stroke(path);
  }
}

export function Landscape() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return;
    const ctx = context;
    let x = 0,
      y = 0,
      tx = 0,
      ty = 0,
      elapsed = 0;
    function lean(event: PointerEvent) {
      tx = clamp(event.clientX / innerWidth) - 0.5;
      ty = clamp(event.clientY / innerHeight) - 0.5;
    }
    function center() {
      tx = ty = 0;
    }
    function draw(time: number) {
      elapsed = time;
      const w = canvas.width,
        h = canvas.height;
      x += (tx - x) * 0.08;
      y += (ty - y) * 0.08;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      // In portrait, anchor the sculptures to opposite corners to keep the input clear.
      const narrow = w < h * 1.06;
      const size = narrow ? min(w * 1.05, h * 0.43) : min(h * 1.04, w * 0.65);
      ctx.save();
      ctx.translate(-size * 0.19, h + size * 0.16);
      ctx.scale(size, -size);
      plume(ctx, size, time, x, y, 0);
      ctx.restore();
      ctx.save();
      ctx.translate(w + size * 0.171, -size * 0.135);
      ctx.scale(-size, size);
      plume(ctx, size, time, -x, -y, 3);
      ctx.restore();
    }
    function resize() {
      const scale = min(
        devicePixelRatio,
        2048 / canvas.clientWidth,
        1600 / canvas.clientHeight,
      );
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      draw(elapsed);
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    canvas.dataset.ready = "";
    window.addEventListener("pointermove", lean);
    document.documentElement.addEventListener("pointerleave", center);
    window.addEventListener("pointercancel", center);
    const stop = animate(draw);
    return () => {
      stop();
      observer.disconnect();
      window.removeEventListener("pointermove", lean);
      document.documentElement.removeEventListener("pointerleave", center);
      window.removeEventListener("pointercancel", center);
    };
  }, []);
  return <canvas className="landscape" ref={ref} aria-hidden="true" />;
}
