import { useLayoutEffect, useRef, useState } from "react";

export const pitch = 18;
export const positions = [0, 1, -1, 2, -2];
export const slot = (n: number) => ((((n + 2) % 5) + 5) % 5) - 2;
export const mirror = (n: number) => (n < 0 ? n + 5 : n - 5);

// Position, velocity and target are in card widths. Keep one running motion
// across the gaps between input events, including direction changes.
export function useWheel() {
  const root = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const turn = useRef((_step: number, _absolute = false) => {});
  const sync = useRef(() => {});
  useLayoutEffect(() => {
    const deck = root.current!;
    const rotor = deck.querySelector<HTMLElement>(".wheel-rotor")!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let position = 0,
      target = 0,
      velocity = 0,
      base = 0;
    let frame = 0,
      lastFrame = 0,
      lastScroll = -Infinity;
    let scrolling = false,
      suppressClick = false;
    let drag:
      | {
          id: number;
          x: number;
          y: number;
          span: number;
          start: number;
          time: number;
          axis?: "x" | "y";
        }
      | undefined;

    // The twin at the opposite edge covers each wrap. Neither artwork nor
    // controls need to be rebuilt while the wheel is spinning.
    function placeCards() {
      for (let i = 0; i < rotor.children.length; i++) {
        const card = rotor.children[i] as HTMLElement;
        const n = slot(positions[i % positions.length] + base);
        const value = String((i < positions.length ? n : mirror(n)) - base);
        if (card.style.getPropertyValue("--position") !== value)
          card.style.setProperty("--position", value);
      }
    }
    sync.current = placeCards;
    function paint() {
      const next = Math.round(position);
      if (next !== base) {
        base = next;
        placeCards();
      }
      rotor.style.transform = "rotate(" + position * pitch + "deg)";
    }
    function finish() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      scrolling = false;
      position = target = slot(Math.round(target));
      velocity = 0;
      paint();
      delete deck.dataset.turning;
      setOffset(position);
    }
    function tick(now: number) {
      frame = 0;
      const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
      lastFrame = now;
      if (reduced.matches) {
        finish();
        return;
      }
      if (drag?.axis) {
        paint();
        return;
      }
      if (scrolling && now - lastScroll > 110) {
        scrolling = false;
        target = Math.round(target);
      }
      // Analytic critically damped spring. No timer, queue or easing reset
      // between cards; the previous velocity survives every new input.
      const k = 19;
      const decay = Math.exp(-k * dt);
      const distance = position - target;
      const change = velocity + k * distance;
      position = target + (distance + change * dt) * decay;
      velocity = (velocity - k * change * dt) * decay;
      if (
        !scrolling &&
        Math.abs(target - position) < 0.009 &&
        Math.abs(velocity) < 0.16
      ) {
        finish();
        return;
      }
      paint();
      frame = requestAnimationFrame(tick);
    }
    function start() {
      if (reduced.matches) {
        finish();
        return;
      }
      if (frame) return;
      deck.dataset.turning = "";
      lastFrame = performance.now();
      frame = requestAnimationFrame(tick);
    }
    turn.current = (delta, absolute = false) => {
      if (drag) return;
      scrolling = false;
      const nearest = Math.round(position);
      target = absolute
        ? nearest + slot(delta - nearest)
        : Math.round(target) + delta;
      start();
    };
    function wheel(e: WheelEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        drag ||
        !(e.target instanceof Element) ||
        e.target.closest("dialog,.open-windows-list,.error") ||
        (e.target instanceof HTMLTextAreaElement &&
          e.target.scrollHeight > e.target.clientHeight)
      )
        return;
      const raw =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? -e.deltaX : e.deltaY;
      if (!raw) return;
      const delta =
        raw * (e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? 120 : 1);
      const now = performance.now();
      if (reduced.matches) {
        if (now - lastScroll > 150) {
          turn.current(Math.sign(delta));
          lastScroll = now;
        }
        return;
      }
      // Trackpads deliver many small samples per notch. Retain every
      // sample, at a lower gain than a discrete mouse-wheel click.
      const gain = e.deltaMode === 0 && now - lastScroll < 35 ? 0.26 : 1;
      const unit = Math.max(-1, Math.min(1, delta / 110)) * gain;
      // Trackpad momentum already supplies distance. Limit pending travel
      // so a long fling stays in reach and a reversal takes effect at once.
      if ((target - position) * unit < 0 && Math.abs(target - position) > 1)
        target = position;
      target =
        position + Math.max(-2.1, Math.min(2.1, target - position + unit));
      lastScroll = now;
      scrolling = true;
      start();
    }
    function down(e: PointerEvent) {
      if (e.button !== 0 || !e.isPrimary) return;
      suppressClick = false;
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        span: Math.max(90, rotor.offsetWidth * 1.16),
        start: position,
        time: e.timeStamp,
      };
    }
    function move(e: PointerEvent) {
      if (!drag || drag.id !== e.pointerId) return;
      const x = e.clientX - drag.x,
        y = drag.y - e.clientY;
      if (!drag.axis) {
        if (Math.max(Math.abs(x), Math.abs(y)) < 7) return;
        drag.axis = Math.abs(x) > Math.abs(y) ? "x" : "y";
        deck.setPointerCapture(e.pointerId);
        suppressClick = true;
        scrolling = false;
        velocity = 0;
      }
      const next = drag.start + (drag.axis === "x" ? x : y) / drag.span;
      const dt = Math.max(8, e.timeStamp - drag.time);
      velocity =
        0.5 * velocity +
        0.5 * Math.max(-9, Math.min(9, ((next - position) * 1000) / dt));
      drag.time = e.timeStamp;
      position = next;
      if (!reduced.matches) start();
    }
    function release(e: PointerEvent) {
      if (!drag || drag.id !== e.pointerId) return;
      const { start: origin, axis, time } = drag;
      drag = undefined;
      if (!axis) return;
      if (e.type !== "pointerup" || e.timeStamp - time > 85) velocity = 0;
      const distance = position - origin;
      target = Math.round(position + velocity * 0.11);
      if (
        e.type === "pointerup" &&
        Math.abs(distance) > 0.22 &&
        target === Math.round(origin)
      )
        target += Math.sign(distance);
      start();
    }
    function click(e: MouseEvent) {
      if (suppressClick && e.detail) {
        e.stopPropagation();
        e.preventDefault();
        suppressClick = false;
      }
    }
    const events = new AbortController();
    const options = { passive: true, signal: events.signal };
    window.addEventListener("wheel", wheel, options);
    deck.addEventListener("pointerdown", down, options);
    window.addEventListener("pointermove", move, options);
    window.addEventListener("pointerup", release, options);
    window.addEventListener("pointercancel", release, options);
    deck.addEventListener("click", click, {
      capture: true,
      signal: events.signal,
    });
    return () => {
      events.abort();
      cancelAnimationFrame(frame);
    };
  }, []);
  // A saved app may arrive during a turn and replace a placeholder node.
  useLayoutEffect(() => sync.current());
  return { root, offset, turn };
}
