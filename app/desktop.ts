"use client";

import { useRef, useState, useLayoutEffect } from "react";

export type DockApp = {
  id: number;
  title: string;
  icon?: import("@/lib/dock-icon").IconDesign;
};
type Session = { id: number; initialGoal: string };
type Parked = Session & { app: DockApp; scroll: number };

const frameSelector =
  "[data-front] [data-step]:not([hidden]) .app-window:not([hidden]), [data-front] main > div:not([hidden]) > .guided.instrument";
function fly(frame: HTMLElement, icon: HTMLElement, opening: boolean) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  frame
    .getAnimations()
    .find((a) => a.id === "dock-flight")
    ?.cancel();
  if (reduced.matches) return;
  const box = frame.getBoundingClientRect();
  const tile = icon.getBoundingClientRect();
  if (!box.width || !tile.width) return;
  const x = tile.left + tile.width / 2 - (box.left + box.width / 2);
  const y = tile.top - box.top;
  const visible = Math.min(box.height, Math.max(1, innerHeight - box.top));
  const cut = box.height - visible;
  const scale = tile.width / box.width;
  const frames = [
    {
      transform: "translate(0,0) scale(1)",
      opacity: 1,
      clipPath: "inset(0 0 0 round 18px)",
    },
    {
      transform:
        "translate(" + x * 0.35 + "px," + y * 0.21 + "px) scale(.58,.76)",
      opacity: 1,
      clipPath: "inset(0 0 " + cut + "px round 22px)",
      offset: 0.44,
    },
    {
      transform:
        "translate(" +
        x +
        "px," +
        y +
        "px) scale(" +
        scale +
        "," +
        tile.height / visible +
        ")",
      opacity: 0.12,
      clipPath: "inset(0 0 " + cut + "px round 60px)",
    },
  ];
  const pane = frame.closest<HTMLElement>("[data-front]")!;
  pane.dataset.flying = "";
  const animation = frame.animate(
    frames.map((f) => ({ ...f, transformOrigin: "50% 0" })),
    {
      duration: opening ? 480 : 420,
      direction: opening ? "reverse" : "normal",
      easing: opening
        ? "cubic-bezier(.55,0,.8,.36)"
        : "cubic-bezier(.45,.02,.49,1)",
      id: "dock-flight",
    },
  );
  const stop = () => {
    if (reduced.matches) animation.cancel();
  };
  reduced.addEventListener("change", stop);
  const cleanup = () => {
    reduced.removeEventListener("change", stop);
    if (
      !frame
        .getAnimations()
        .some((a) => a.id === "dock-flight" && a !== animation)
    )
      delete pane.dataset.flying;
  };
  animation.finished.then(cleanup, cleanup);
  return animation;
}

// A session keeps its React tree while parked, including the OpenUI renderer,
// local edits and the selected step. Only the front session owns the refresh snapshot.
export function useDesktop() {
  const [front, setFront] = useState<Session>({ id: 0, initialGoal: "" });
  const [parked, setParked] = useState<Parked[]>([]);
  const next = useRef(1);
  const draft = useRef("");
  const switching = useRef(false);
  const incoming = useRef<Parked | null>(null);
  const minimizedId = useRef<number | undefined>(undefined);
  const sessions = [...parked, front].sort((a, b) => a.id - b.id);

  useLayoutEffect(() => {
    const pane = document.querySelector<HTMLElement>("[data-front]");
    if (pane) pane.inert = false;
    const app = incoming.current;
    incoming.current = null;
    switching.current = false;
    if (!app) {
      if (minimizedId.current !== undefined) {
        document
          .querySelector<HTMLElement>(
            '[data-app="' + minimizedId.current + '"]',
          )
          ?.focus({ preventScroll: true });
        minimizedId.current = undefined;
      }
      return;
    }
    document
      .querySelector<HTMLElement>("[data-front]")
      ?.scrollTo(0, app.scroll);
    const icon = document.querySelector<HTMLElement>(
      '[data-app="' + front.id + '"]',
    );
    const frame = document.querySelector<HTMLElement>(frameSelector);
    if (frame && icon) {
      frame.focus({ preventScroll: true });
      fly(frame, icon, true);
    }
  }, [front]);

  async function change(
    current: DockApp | undefined,
    goal: string,
    target?: number,
    starter?: string,
  ) {
    if (switching.current) return;
    const destination = parked.find((p) => p.id === target);
    switching.current = true;
    const scroll = document.querySelector("[data-front]")?.scrollTop ?? 0;
    const frame = document.querySelector<HTMLElement>(frameSelector);
    const icon = document.querySelector<HTMLElement>(
      '[data-app="' + front.id + '"]',
    );
    if (current && frame && icon) {
      frame
        .querySelectorAll<HTMLMediaElement>("audio,video")
        .forEach((media) => media.pause());
      const flight = fly(frame, icon, false);
      if (flight) {
        // A modal in a parked session would leave the new desktop inert.
        // Lock the outgoing session, including its header, until it is hidden.
        const pane = frame.closest<HTMLElement>("[data-front]")!;
        pane.inert = true;
        await flight.finished.catch(() => {});
      }
    }
    if (!current) draft.current = goal;
    const rest = parked.filter((p) => p.id !== target);
    // Closing leaves a last chance to reopen in the workspace. Once the
    // user leaves it, only windows still open belong in the Dock.
    if (
      current &&
      !document.querySelector("[data-front] [data-step]:not([hidden]) .reopen")
    ) {
      rest.push({ ...front, app: current, scroll });
      if (!destination) minimizedId.current = current.id;
    }
    setParked(rest);
    incoming.current = destination ?? null;
    setFront(
      destination ?? {
        id: next.current++,
        initialGoal: starter ?? draft.current,
      },
    );
    window.scrollTo(0, 0);
  }
  return { front, parked, sessions, change };
}
