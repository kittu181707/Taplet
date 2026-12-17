import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

export const pitch = 18;
export const positions = [0, 1, -1, 2, -2];
export const slot = (n: number) => ((((n + 2) % 5) + 5) % 5) - 2;

// Each turn moves the entire fan. The two outside prints cover the wrap
// while the five stable cards change slots at the end of a turn.
export function useWheel() {
  const root = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const turn = useRef((_step: number, _absolute = false) => {});
  useEffect(() => {
    const deck = root.current!;
    const rotor = deck.querySelector<HTMLElement>(".wheel-rotor")!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let settled = 0,
      destination = 0,
      step = 0;
    let motion: Animation | undefined;
    const rotate = (n: number) => "rotate(" + n * pitch + "deg)";
    function settle(next: number) {
      settled = slot(next);
      flushSync(() => setOffset(settled));
      rotor.style.removeProperty("transform");
      motion?.cancel();
      motion = undefined;
      step = 0;
      if (destination !== settled) animate();
      else delete deck.dataset.turning;
    }
    function animate(start = 0) {
      step = Math.sign(slot(destination - settled));
      if (reduced.matches || !rotor.animate) {
        settle(destination);
        return;
      }
      if (Math.abs(step - start) < 0.005) {
        settle(settled + step);
        return;
      }
      deck.dataset.turning = "";
      motion = rotor.animate(
        [{ transform: rotate(start) }, { transform: rotate(step) }],
        {
          duration: Math.max(110, 235 * Math.abs(step - start)),
          easing: "cubic-bezier(.22,.68,.25,1)",
          fill: "forwards",
        },
      );
      motion.onfinish = () => settle(settled + step);
    }
    let drag:
      | { id: number; x: number; y: number; span: number; distance: number }
      | undefined;
    let suppressClick = false;
    turn.current = (delta, absolute = false) => {
      if (drag || (!delta && !absolute)) return;
      if (absolute) destination = slot(delta);
      else if (motion) {
        // Buffer at most one intentional tick. Reverse immediately in place.
        if (step && Math.sign(delta) === -step) {
          destination = settled;
          motion.reverse();
          step = 0;
        } else destination = slot(settled + step + delta);
        return;
      } else destination = slot(settled + delta);
      if (!motion && destination !== settled) animate();
    };
    let sum = 0;
    let previous = -Infinity;
    let lastTurn = -Infinity;
    let direction = 0;
    function wheel(e: WheelEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        drag ||
        document.querySelector("dialog[open]") ||
        !(e.target instanceof Element) ||
        e.target.closest(".open-windows-list,.error") ||
        (e.target instanceof HTMLTextAreaElement &&
          e.target.scrollHeight > e.target.clientHeight)
      )
        return;
      const delta =
        (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? -e.deltaX : e.deltaY) *
        (e.deltaMode ? 36 : 1);
      if (!delta) return;
      const now = e.timeStamp;
      const sign = Math.sign(delta);
      const fresh = now - previous > 100 || sign !== direction;
      previous = now;
      if (fresh) {
        sum = 0;
        lastTurn = -Infinity;
        direction = sign;
      }

      // Time the repeat interval from the last accepted turn. A continuous
      // stream of wheel events must never keep extending the lockout.
      const elapsed = now - lastTurn;
      const tick = e.deltaMode !== 0 || Math.abs(delta) >= 80;
      if (elapsed < (tick ? 95 : 180)) return;
      sum += Math.abs(delta);
      if (sum < (lastTurn === -Infinity ? 20 : 64)) return;
      sum = 0;
      lastTurn = now;
      turn.current(sign);
    }
    function down(e: PointerEvent) {
      suppressClick = false;
      if (e.button !== 0 || !e.isPrimary || motion) return;
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        span: Math.max(90, rotor.offsetWidth),
        distance: 0,
      };
    }
    function move(e: PointerEvent) {
      if (!drag || drag.id !== e.pointerId) return;
      const x = e.clientX - drag.x,
        y = drag.y - e.clientY;
      const displacement = Math.abs(x) > Math.abs(y) ? x : y;
      if (!suppressClick && Math.abs(displacement) < 7) return;
      if (!suppressClick) {
        deck.setPointerCapture(e.pointerId);
        suppressClick = true;
        deck.dataset.turning = "";
      }
      drag.distance = Math.min(1, Math.max(-1, displacement / drag.span));
      if (!reduced.matches) rotor.style.transform = rotate(drag.distance);
    }
    function release(e: PointerEvent) {
      if (!drag || drag.id !== e.pointerId) return;
      const { distance, span } = drag;
      drag = undefined;
      if (!suppressClick) return;
      const commit =
        e.type === "pointerup" &&
        Math.abs(distance) * span >= Math.min(42, span * 0.23);
      destination = slot(settled + (commit ? Math.sign(distance) : 0));
      animate(distance);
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
      motion?.cancel();
    };
  }, []);
  return { root, offset, turn };
}
