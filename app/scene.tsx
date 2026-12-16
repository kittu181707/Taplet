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

const { sin, cos, abs, max, min, floor } = Math;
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

const terrainWidth = 1728,
  terrainHeight = 730;

// Project successive depth slices into a cached relief map. The slope of
// each ridge determines how much of the low backlight reaches the rock.
function* mountain(layer: number) {
  const surface = document.createElement("canvas");
  const w = (surface.width = terrainWidth),
    h = (surface.height = terrainHeight);
  const ctx = surface.getContext("2d")!;
  const image = ctx.createImageData(w, h);
  const row = new Float32Array(w);
  const top = new Int32Array(w).fill(h);
  for (let z = 0; z < 165; z++) {
    if (z % 4 === 0) yield;
    const distance = 1 + z / 480;
    let last = 0;
    for (let i = 0; i < w; i++) {
      const x = (i / w - 0.5) * distance;
      const side = abs(x);
      let u = x * 9 + layer * 24 + 11,
        v = z * 0.017 + layer * 6;
      let rough = 0,
        weight = 1;
      for (let octave = 0; octave < 6; octave++) {
        const peak = 1 - abs(noise(u, v) * 2 - 1);
        rough += peak * peak * weight;
        weight *= 0.51;
        const next = 1.85 * u + v;
        v = 1.85 * v - u;
        u = next;
      }
      const base = 280 + layer * 59 - side * side * (625 + 80 * layer);
      const ridge = (rough - 0.6) * (25 + side * 116) - (z - 96) ** 2 * 0.021;
      const y = 110 + base - ridge / distance;
      const slope = last - y,
        depth = row[i] - y;
      last = row[i] = y;
      const edge = max(0, floor(y));
      if (edge >= top[i]) continue;
      const incidence = clamp(
        (slope * Math.sign(x) * 0.93 - 0.12 * depth) /
          Math.hypot(1, slope, depth),
      );
      const light = incidence ** 2 * (1 + side) * 0.78;
      const haze = (1 - layer / 4) ** 2.8 * (1 - 1.22 * side);
      for (let j = edge; j < top[i]; j++) {
        const p = (j * w + i) * 4;
        const fleck = grain[(p / 4) & 65535];
        const shine = light * (0.65 + fleck * 0.5) * clamp((600 - j) / 250);
        image.data[p] = 4 + shine * 148 + haze * 126;
        image.data[p + 1] = 5 + shine * 68 + haze * 47;
        image.data[p + 2] = 8 + shine * 42 + haze * 25;
        image.data[p + 3] = 255;
      }
      top[i] = edge;
    }
  }
  ctx.putImageData(image, 0, 0);
  return surface;
}

export function Landscape() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext("2d", { alpha: false });
    if (!context) return;
    const ctx = context;
    const canvas = ctx.canvas;
    const layers: HTMLCanvasElement[] = [];
    let x = 0,
      y = 0,
      targetX = 0,
      targetY = 0,
      elapsed = 0;
    function lean(e: PointerEvent) {
      targetX = e.clientX / innerWidth - 0.5;
      targetY = e.clientY / innerHeight - 0.5;
    }
    function draw(time: number) {
      const w = canvas.width,
        h = canvas.height;
      elapsed = time;
      if (layers.length < 4) return;
      x += (targetX - x) * 0.06;
      y += (targetY - y) * 0.06;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w * (0.5 + 0.07 * sin(time * 0.27)), h * 0.728);
      ctx.scale(w, h * (0.39 + 0.02 * cos(time * 0.66)));
      const sky = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      sky.addColorStop(0, "#fff6bf");
      sky.addColorStop(0.084, "#ffb972");
      sky.addColorStop(0.19, "#de501b");
      sky.addColorStop(0.4, "#60200e");
      sky.addColorStop(0.68, "#160906");
      sky.addColorStop(1, "#000");
      ctx.fillStyle = sky;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();

      layers.forEach((layer, i) => {
        const shift = (i + 1) ** 2;
        const dx = (sin(time * 0.21) * 0.0016 - x * 0.003) * shift;
        const dy = (cos(time * 0.27) * 0.00065 - y * 0.0016) * shift;
        const spread = max(1.12, min(1.94, h / w));
        ctx.drawImage(
          layer,
          w * ((1 - spread) / 2 + dx),
          h * (0.314 + dy),
          w * spread,
          h * 0.801,
        );
      });
      const shade = ctx.createLinearGradient(0, h * 0.62, 0, h);
      shade.addColorStop(0, "#0000");
      shade.addColorStop(1, "#000e");
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 112; i++) {
        const z = 0.45 + grain[i] * 1.8;
        const age = (grain[i + 117] + (time * 0.076) / z) % 1;
        const px =
          w *
          (0.5 +
            ((grain[i + 226] - 0.5) * 1.8 +
              0.043 * sin(time * 0.8 + i) +
              age * 0.17 -
              x * 0.056) /
              z);
        const py = h * (0.86 - (age * 0.49) / z + y * 0.017);
        const size = (max(0.86, w / 1280) * (0.5 + grain[i + 338])) / z;
        ctx.globalAlpha =
          sin(age * Math.PI) ** 2 * (0.55 + 0.37 * cos(i * 32 + time * 3));
        ctx.fillStyle = "#ff7733";
        ctx.beginPath();
        ctx.ellipse(
          px,
          py,
          size * 0.61,
          size * 1.35,
          0.5 * sin(i + time),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    function resize() {
      const scale = min(
        devicePixelRatio,
        1920 / canvas.clientWidth,
        1250 / canvas.clientHeight,
      );
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      draw(elapsed);
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    let frame = 0;
    // Yield between depth slices so the first interaction stays responsive.
    let terrain = mountain(0);
    function build() {
      const start = performance.now();
      do {
        const next = terrain.next();
        if (next.done) {
          layers.push(next.value);
          if (layers.length === 4) {
            draw(elapsed);
            canvas.dataset.ready = "";
            return;
          }
          terrain = mountain(layers.length);
        }
      } while (performance.now() - start < 7);
      frame = requestAnimationFrame(build);
    }
    frame = requestAnimationFrame(build);
    window.addEventListener("pointermove", lean);
    const stop = animate(draw);
    return () => {
      delete canvas.dataset.ready;
      stop();
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("pointermove", lean);
    };
  }, []);
  return <canvas className="landscape" aria-hidden="true" ref={ref} />;
}
