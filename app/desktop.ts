"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useLayoutEffect,
} from "react";
import type { Opened } from "@/lib/library";
import type { VersionRef } from "@/lib/workspace";

export type DockApp = {
  id: number;
  title: string;
  icon?: import("@/lib/dock-icon").IconDesign;
  saved?: VersionRef;
};
export type RecentDockApp = Omit<DockApp, "id"> & { id?: number };
type Session = { id: number; initialGoal: string; opened?: Opened };

const dockLimit = 5;
const recentKey = "cinderkit-recent-dock-v1";

function savedEntries(value: unknown): RecentDockApp[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value
    .flatMap((entry): RecentDockApp[] => {
      if (!entry || typeof entry !== "object") return [];
      const { appId, version, name } = entry as Partial<VersionRef>;
      if (
        typeof appId !== "string" ||
        !appId ||
        appId.length > 128 ||
        !Number.isSafeInteger(version) ||
        Number(version) < 1 ||
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 80 ||
        seen.has(appId)
      )
        return [];
      seen.add(appId);
      return [
        { title: name, saved: { appId, version: Number(version), name } },
      ];
    })
    .slice(0, dockLimit);
}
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
  const [recent, setRecent] = useState<RecentDockApp[]>([]);
  const [historyReady, setHistoryReady] = useState(false);
  useLayoutEffect(() => {
    try {
      const initial = savedEntries(
        JSON.parse(sessionStorage.getItem(recentKey) ?? "[]"),
      );
      setRecent((live) =>
        [
          ...live,
          ...initial.filter(
            (saved) =>
              !live.some((entry) => entry.saved?.appId === saved.saved?.appId),
          ),
        ].slice(0, dockLimit),
      );
    } catch {
      // The current tab still keeps live workspaces when storage is unavailable.
    }
    setHistoryReady(true);
  }, []);
  useEffect(() => {
    if (!historyReady) return;
    try {
      // Store only saved-app pointers, never drafts, quote tokens, or results.
      const pointers = recent.flatMap((entry) =>
        entry.saved ? [entry.saved] : [],
      );
      sessionStorage.setItem(recentKey, JSON.stringify(pointers));
    } catch {
      // Keep in-memory history.
    }
  }, [historyReady, recent]);

  const removedSaved = useRef(new Set<string>());
  const isRemoved = useCallback(
    (appId: string) => removedSaved.current.has(appId),
    [],
  );
  const remember = useCallback((candidate: DockApp, promote: boolean) => {
    const app =
      candidate.saved && removedSaved.current.has(candidate.saved.appId)
        ? { ...candidate, saved: undefined }
        : candidate;
    setRecent((list) => {
      const matches = (entry: RecentDockApp) =>
        app.id === entry.id ||
        (!!app.saved && app.saved.appId === entry.saved?.appId);
      if (promote)
        return [app, ...list.filter((entry) => !matches(entry))].slice(
          0,
          dockLimit,
        );
      if (!list.some((entry) => entry.id === app.id)) return list;
      return list.flatMap((entry) =>
        entry.id === app.id ? [app] : matches(entry) ? [] : [entry],
      );
    });
  }, []);
  const detach = useCallback((id: number) => {
    setRecent((list) => {
      if (!list.some((entry) => entry.id === id)) return list;
      return list.flatMap((entry) =>
        entry.id !== id
          ? [entry]
          : entry.saved
            ? [{ title: entry.title, saved: entry.saved, icon: entry.icon }]
            : [],
      );
    });
  }, []);
  const forgetSaved = useCallback((appId: string) => {
    removedSaved.current.add(appId);
    setParked((list) =>
      list.map((entry) =>
        entry.app.saved?.appId === appId
          ? { ...entry, app: { ...entry.app, saved: undefined } }
          : entry,
      ),
    );
    setRecent((list) => list.filter((entry) => entry.saved?.appId !== appId));
  }, []);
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
        (
          document.querySelector<HTMLElement>(
            '[data-app="' + minimizedId.current + '"]',
          ) ?? document.querySelector<HTMLElement>(".open-windows > summary")
        )?.focus({ preventScroll: true });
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
    if (frame) {
      frame.focus({ preventScroll: true });
      if (icon) fly(frame, icon, true);
    }
  }, [front]);

  async function change(
    current: DockApp | undefined,
    goal: string,
    target?: number,
    starter?: string,
    opened?: Opened,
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
    } else if (current) {
      detach(current.id);
    }
    setParked(rest);
    incoming.current = destination ?? null;
    setFront(
      destination ?? {
        id: next.current++,
        initialGoal: opened?.goal ?? starter ?? draft.current,
        opened,
      },
    );
    window.scrollTo(0, 0);
  }
  return {
    front,
    parked,
    sessions,
    recent,
    remember,
    detach,
    forgetSaved,
    isRemoved,
    change,
  };
}
