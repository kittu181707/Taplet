"use client";
import { useEffect, useRef } from "react";

// Each slice is an oblique glass disc. Sweep the thickness and tilt along
// a moving spine so the wave stays sharp even on a wide or high-DPI display.
type Motion = { x: number; y: number; pulse: number };
function paint(
  ctx: CanvasRenderingContext2D,
  right: boolean,
  t: number,
  motion: Motion,
) {
  const { sin, cos, PI } = Math;
  ctx.clearRect(0, 0, 520, 580);
  const pull = motion.y * (right ? 1 + motion.x : 1 - motion.x);
  const colors = right
    ? [263, 282, 311, 332, 349, 364, 380, 391]
    : [222, 227, 245, 261, 281, 305, 332, 354];
  for (let i = 0; i < 49; i++) {
    const u = i / 48;
    const k = u * (colors.length - 1);
    const low = Math.min(Math.floor(k), colors.length - 2);
    const ripple = Math.exp(-((u - motion.pulse) ** 2) * 24);
    const h =
      colors[low] +
      (colors[low + 1] - colors[low]) * (k - low) +
      motion.x * 15 +
      25 * ripple;

    const phase = t + u * 4 + (right ? 1.8 : 0);
    const x = right ? 540 - 11 * i : -20 + 11 * i;
    const y =
      290 +
      (right ? 1 : -1) * Math.cos(u * PI * 1.26 - 0.26) * 75 +
      16 * sin(phase) +
      pull * (18 + 24 * sin(u * PI)) +
      (right ? 1 : -1) * 22 * ripple;
    const depth = right ? 1 - u : u;
    const radius =
      34 +
      116 * (0.5 + 0.5 * cos(PI * u)) +
      16 * sin(phase + 0.6) +
      ripple * 19;
    const thickness = radius * (0.28 + 0.09 * sin(phase + u * 2));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(
      0.14 + 0.36 * sin(3.8 * u - 1 + 0.32 * cos(phase)) + (right ? 0.05 : 0),
    );
    ctx.scale(thickness, radius);
    const g = ctx.createLinearGradient(-0.84, -0.64, 0.81, 0.74);
    const shift = 24 * sin(depth * 3.6 + t * 0.5);
    g.addColorStop(0, `hsl(${h - 14} 96% 69% / .56)`);
    g.addColorStop(0.13, `hsl(${h} 99% 86% / .85)`);
    g.addColorStop(0.23, `hsl(${h + 5} 96% 76% / .65)`);
    g.addColorStop(0.46, `hsl(${h + shift} 100% 59% / .6)`);
    g.addColorStop(0.69, `hsl(${h + 15} 100% 58% / .79)`);
    g.addColorStop(0.87, `hsl(${h + 32} 100% 79% / .91)`);
    g.addColorStop(1, `hsl(${h + 50} 100% 87% / .87)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, 2 * PI);
    ctx.fill();
    const edge = ctx.createRadialGradient(0.02, 0, 0.57, 0, 0, 1);
    edge.addColorStop(0, "#fff0");
    edge.addColorStop(0.58, "#fff2");
    edge.addColorStop(0.78, "#ffffffa8");
    edge.addColorStop(0.91, `hsl(${h - 10} 90% 47% / .38)`);
    edge.addColorStop(1, "#fffb");
    ctx.fillStyle = edge;
    ctx.fill();
    ctx.restore();
  }
}
export function Wave({ active }: { active: boolean }) {
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const canvases = Array.from(group.current!.querySelectorAll("canvas"));
    const contexts = canvases.map((canvas) => {
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(2, 0, 0, 2, 0, 0);
      return ctx;
    });
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const motion: Motion = { x: 0, y: 0, pulse: -2 };
    let targetX = 0,
      targetY = 0,
      fired = -Infinity;
    const move = (event: PointerEvent) => {
      targetX = (2 * event.clientX) / innerWidth - 1;
      targetY = (2 * event.clientY) / innerHeight - 1;
    };
    const center = () => {
      targetX = targetY = 0;
    };
    const release = (event: PointerEvent) => {
      if (event.pointerType === "touch") center();
    };
    const excite = () => {
      fired = performance.now();
    };
    const hero = group.current!.closest(".hero");
    const start = performance.now();
    let frame = 0,
      last = -Infinity;
    function draw(now: number) {
      if (now - last > 1000 / 30) {
        motion.x += (targetX - motion.x) * 0.16;
        motion.y += (targetY - motion.y) * 0.16;
        // A keystroke or dock tap travels outwards from the composer.
        motion.pulse = 1.1 - (now - fired) / 680;
        last = now;
        contexts.forEach((ctx, i) =>
          paint(ctx, i === 1, (now - start) * 0.00065, motion),
        );
      }
      if (!reduced.matches) frame = requestAnimationFrame(draw);
    }
    function resume() {
      cancelAnimationFrame(frame);
      if (!document.hidden) draw(performance.now());
    }
    if (hero) {
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerdown", move);
      window.addEventListener("pointerup", release);
      document.addEventListener("pointerleave", center);
      hero.addEventListener("input", excite);
      hero.addEventListener("click", excite);
    }
    resume();
    reduced.addEventListener("change", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", move);
      window.removeEventListener("pointerup", release);
      document.removeEventListener("pointerleave", center);
      hero?.removeEventListener("input", excite);
      hero?.removeEventListener("click", excite);
      reduced.removeEventListener("change", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);
  return (
    <div
      aria-hidden="true"
      className={"wave" + (active ? " building" : "")}
      ref={group}
    >
      <canvas width={1040} height={1160} />
      <canvas width={1040} height={1160} />
    </div>
  );
}

export function Pulse() {
  return (
    <div className="pulse" aria-hidden="true">
      {Array.from({ length: 17 }, (_, i) => (
        <i
          key={i}
          style={{
            animationDelay: i * -75 + "ms",
            height: 18 + 52 * Math.sin((Math.PI * i) / 16) + "%",
            background:
              "linear-gradient(160deg,#fff7,hsl(" +
              (225 + i * 9) +
              " 96% 72%),hsl(" +
              (254 + i * 9) +
              " 98% 60%) 73%, #ffe6c4)",
          }}
        />
      ))}
    </div>
  );
}
