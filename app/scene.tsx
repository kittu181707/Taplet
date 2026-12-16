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

// Traces fan out from the lower edge like the contacts of a payment chip.
// Build the etching once per size and sweep a warm highlight along its paths.
function copperTraces(width: number, height: number, scale: number) {
  const paths = new Path2D();
  const pads = new Path2D();
  const signals = Array.from({ length: 4 }, () => new Path2D());
  const pitch = Math.max(8, Math.round(scale * 9));
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < width / (2 * pitch); i++) {
      const group = floor(i / 6);
      const slot = i % 6;
      const u = (i + group * 1.4 + 1) * pitch;
      if (u > width / 2) break;
      const start = width / 2 + side * u;
      const y =
        height * 0.91 -
        min(0.32, (height * 0.25) / width) * u -
        pitch * ((group % 3) + slot * 0.16);
      const run =
        min(width * 0.16, height * 0.28) + pitch * 1.55 * sin(group * 1.2);
      const corner = start + side * run;
      const end = y - run - (slot + 2) * pitch;
      const trace = new Path2D();
      trace.moveTo(start, height);
      trace.lineTo(start, y + pitch);
      trace.quadraticCurveTo(start, y, start + side * pitch, y - pitch);
      trace.lineTo(corner - side * pitch, y - run + pitch);
      trace.quadraticCurveTo(corner, y - run, corner, y - run - pitch);
      trace.lineTo(corner, end);
      paths.addPath(trace);
      if (slot === 1 || slot === 4)
        signals[(group + slot) % signals.length].addPath(trace);
      pads.moveTo(corner + pitch * 0.16, end);
      pads.arc(corner, end, pitch * 0.16, 0, Math.PI * 2);
    }
  }
  return (ctx: CanvasRenderingContext2D, time: number) => {
    ctx.save();
    ctx.lineWidth = Math.max(0.8, scale * 0.8);
    ctx.strokeStyle = "rgba(255,148,88,.12)";
    ctx.stroke(paths);
    ctx.fillStyle = "rgba(255,154,94,.28)";
    ctx.fill(pads);
    signals.forEach((path, i) => {
      const offset = time * pitch * (6 + i * 0.55) + i * pitch * 11;
      ctx.setLineDash([pitch * 5, pitch * 47]);
      ctx.lineDashOffset = -offset;
      ctx.strokeStyle = "rgba(255,96,29,.4)";
      ctx.stroke(path);
      ctx.setLineDash([pitch, pitch * 51]);
      ctx.lineDashOffset = -offset - pitch * 4;
      ctx.strokeStyle = "rgba(255,179,97,.82)";
      ctx.stroke(path);
    });
    ctx.restore();
  };
}

export function Landscape() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext("2d", { alpha: false });
    if (!context) return;
    const ctx = context;
    const canvas = ctx.canvas;
    const cards = Array.from(
      canvas.parentElement!.querySelectorAll("canvas.card-face"),
    ).map((face, i) => makeCard(face as HTMLCanvasElement, i));
    let x = 0,
      y = 0,
      targetX = 0,
      targetY = 0,
      elapsed = 0;
    function lean(e: PointerEvent) {
      targetX = e.clientX / innerWidth - 0.5;
      targetY = e.clientY / innerHeight - 0.5;
    }
    let traces: ReturnType<typeof copperTraces>;
    let previous = 0;
    function draw(time: number) {
      if (
        time !== elapsed &&
        !document.querySelector("[data-front] .hero") &&
        time - previous < 0.1
      )
        return;
      previous = time;
      const w = canvas.width,
        h = canvas.height;
      elapsed = time;
      for (const card of cards) card(time, x, y);
      x += (targetX - x) * 0.06;
      y += (targetY - y) * 0.06;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w * 0.5, h * 1.14);
      ctx.scale(w * 0.92, h * (0.63 + 0.03 * cos(time * 0.66)));
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      glow.addColorStop(0, "#fa5518");
      glow.addColorStop(0.24, "#8a2207");
      glow.addColorStop(0.48, "#360e05");
      glow.addColorStop(0.78, "#0e0402");
      glow.addColorStop(1, "#000");
      ctx.fillStyle = glow;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
      traces(ctx, time);
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 230; i++) {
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
        const py = h * (1.04 - (age * 0.51) / z + y * 0.017);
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
        1440 / canvas.clientWidth,
        990 / canvas.clientHeight,
      );
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      traces = copperTraces(canvas.width, canvas.height, scale);
      draw(elapsed);
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    canvas.dataset.ready = "";
    window.addEventListener("pointermove", lean);
    const stop = animate(draw);
    return () => {
      delete canvas.dataset.ready;
      stop();

      observer.disconnect();
      window.removeEventListener("pointermove", lean);
    };
  }, []);
  return (
    <div className="wallpaper" aria-hidden="true">
      <canvas className="landscape" ref={ref} />
      {[0, 1, 2, 3].map((i) => (
        <canvas key={i} width={760} height={510} className="card-face" />
      ))}
    </div>
  );
}

// Emboss a physical card once. The moving burn line clips this texture in
// card coordinates before it is projected into the scene.
function printCard(index: number) {
  const sheet = document.createElement("canvas");
  sheet.width = 760;
  sheet.height = 510;
  const pen = sheet.getContext("2d")!;
  const silver = index === 0 || index === 3;
  const metal = pen.createLinearGradient(75, 65, 534, 490);
  metal.addColorStop(0, silver ? "#9f8c78" : "#54565e");
  metal.addColorStop(0.29, silver ? "#504438" : "#282930");
  metal.addColorStop(0.72, "#111114");
  metal.addColorStop(1, "#2f1b17");
  pen.beginPath();
  pen.roundRect(48, 46, 664, 418, 35);
  pen.clip();
  pen.fillStyle = metal;
  pen.fillRect(0, 0, 760, 510);
  pen.lineWidth = 5;
  pen.strokeStyle = "#ffeddb99";
  pen.stroke();
  for (let n = 0; n < 4800; n++) {
    pen.fillStyle = n % 2 ? "#ffffff0a" : "#00000012";
    pen.fillRect(
      grain[n] * 760,
      grain[5000 + n] * 510,
      grain[n + 10000] * 122,
      1,
    );
  }
  pen.strokeStyle = "#ffefdc1a";
  pen.lineWidth = 1;
  for (let i = 0; i < 68; i++) {
    pen.beginPath();
    pen.moveTo(190 + 4 * i, 490);
    pen.bezierCurveTo(640 + 5 * i, 200, 180 + 7 * i, 310, 820, 22 + i * 3);
    pen.stroke();
  }
  pen.fillStyle = "#fff8ec";
  pen.shadowColor = "#000a";
  pen.shadowOffsetY = 2;
  pen.font = "600 26px system-ui";
  pen.fillText(index % 2 ? "AUTO RENEW" : "MONTHLY", 99, 121);
  pen.font = "600 42px system-ui";
  pen.fillText("↻", 602, 124);
  pen.font = "bold 32px monospace";
  pen.fillText("••••   ••••   ••••", 101, 344);
  pen.font = "500 24px monospace";
  pen.fillText("SUBSCRIPTION", 102, 413);
  pen.shadowOffsetY = 0;
  const gold = pen.createLinearGradient(115, 192, 172, 262);
  gold.addColorStop(0, "#e7b57c");
  gold.addColorStop(0.38, "#fff1c0");
  gold.addColorStop(1, "#b9875a");
  pen.fillStyle = gold;
  pen.beginPath();
  pen.roundRect(102, 190, 93, 70, 12);
  pen.fill();
  pen.lineWidth = 2;
  pen.strokeStyle = "#754b2bcc";
  pen.stroke();
  pen.beginPath();
  pen.roundRect(130, 203, 36, 43, 8);
  for (const y of [209, 225, 241]) {
    pen.moveTo(102, y);
    pen.lineTo(130, y);
    pen.moveTo(166, y);
    pen.lineTo(195, y);
  }
  pen.moveTo(148, 190);
  pen.lineTo(148, 203);
  pen.moveTo(148, 246);
  pen.lineTo(148, 260);
  pen.stroke();
  return sheet;
}

function makeCard(face: HTMLCanvasElement, index: number) {
  const paper = printCard(index);
  const ctx = face.getContext("2d")!;
  const scale = index < 2 ? 0.75 : 0.38;
  face.width = Math.round(760 * scale);
  face.height = Math.round(510 * scale);
  ctx.scale(scale, scale);
  let last = -1;
  // Reuse a light sprite for each coal instead of building gradients per frame.
  const flare = document.createElement("canvas");
  flare.width = flare.height = 116;
  const glow = flare.getContext("2d")!;
  const light = glow.createRadialGradient(58, 58, 0, 58, 58, 58);
  light.addColorStop(0, "#ff540559");
  light.addColorStop(1, "#ff490000");
  glow.fillStyle = light;
  glow.fillRect(0, 0, 116, 116);
  const sign = index % 2 === 0 ? 1 : -1;
  const close = index < 2;
  const phase = index * 1.97;
  const edge = new Float32Array(760);
  for (let u = 0; u < 760; u++) {
    edge[u] =
      185 -
      (u - 380) * sign * 0.44 +
      noise(u * 0.021, phase) * 79 +
      noise(u * 0.11, phase + 1) * 27 +
      noise(u * 0.43, phase) * 11;
  }
  return (time: number, x: number, y: number) => {
    const t = time * 0.52 + phase;
    const lift = sin(t) * 5 - y * 9,
      move = cos(t * 0.81) * 5 - x * 11;
    face.style.transform =
      "translate3d(" +
      move +
      "%," +
      lift +
      "%,0) rotateZ(" +
      (sign * (close ? -22 : 32) + sin(t * 0.53) * 7) +
      "deg) rotateY(" +
      (sign * 23 + sin(t * 0.75) * 13 - x * 16) +
      "deg) rotateX(" +
      (cos(t) * 14 - 9 + y * 15) +
      "deg)";
    const tick = floor(time * (close ? 13 : 6) + index * 0.5);
    if (last === tick) return;
    last = tick;
    ctx.clearRect(0, 0, 760, 510);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let i = 0; i < 760; i += 3) {
      const v =
        edge[i] + 31 * sin(t * 0.58) + noise(i * 0.035, time * 1.52) * 15;
      ctx.lineTo(i, v);
    }
    ctx.lineTo(760, 0);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(paper, 0, 0);
    ctx.globalCompositeOperation = "source-atop";
    const sheen = ctx.createLinearGradient(0, 0, 760, 160);
    const center = 0.5 + 0.34 * sin(t * 0.67);
    sheen.addColorStop(center - 0.16, "#ffffff00");
    sheen.addColorStop(center, "#ffe7c727");
    sheen.addColorStop(center + 0.16, "#ffffff00");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 760, 510);
    ctx.restore();
    // A blackened lip, incandescent filaments and a pool of reflected light.
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(48, 46, 664, 418, 35);
    ctx.clip();
    ctx.beginPath();
    for (let i = 0; i < 760; i += 3) {
      ctx.lineTo(
        i,
        edge[i] + 31 * sin(t * 0.58) + noise(i * 0.035, time * 1.52) * 15,
      );
    }
    ctx.lineJoin = "round";
    for (const [width, color] of [
      [50, "#17070490"],
      [26, "#170904"],
      [15, "#8d1804"],
      [8, "#fa3605"],
      [3, "#ffbb57"],
    ] as const) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalCompositeOperation = "lighter";
    for (let n = 0; n < 86; n++) {
      const u = 65 + floor(grain[n + index * 300] * 628);
      const age = (grain[n + 610] + time * 0.57) % 1;
      const v =
        edge[u] + 31 * sin(t * 0.58) + noise(u * 0.035, time * 1.52) * 15;
      if (v < 48 || v > 460) continue;
      const radius = (1 - age) * 1.65;
      ctx.fillStyle = "#ff8223";
      ctx.fillRect(
        u + age * 34 * sin(n + t),
        v - age * 99,
        radius * 1.75,
        radius * 4,
      );
      if (n % 3 === 0) {
        ctx.drawImage(flare, u - 58, v - 58);
      }
    }
    ctx.globalCompositeOperation = "source-over";
  };
}
