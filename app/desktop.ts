"use client";

import {
  useCallback,
  useMemo,
  useEffect,
  useRef,
  useState,
  useLayoutEffect,
} from "react";
import { reference } from "./use-flow";
import type { HomeApp, Opened } from "@/lib/library";
import type { VersionRef } from "@/lib/workspace";

export type DockApp = {
  id: number;
  title: string;
  icon?: import("@/lib/dock-icon").IconDesign;
  saved?: VersionRef;
  runId?: string;
};
export type RecentDockApp = Omit<DockApp, "id"> & {
  id?: number;
  shared?: Pick<HomeApp, "source" | "provider">;
};
type Draft = { goal: string; budget: "free" | "all" };
type Session = {
  id: number;
  initialGoal: string;
  initialBrowse?: boolean;
  initialBudget?: Draft["budget"];
  opened?: Opened;
};

const dockLimit = 5;
const savedOrderKey = "taplet-recent-versions-v1";
const recentKey = "cinderkit-recent-dock-v1";

// Shared Home cards are independent of the local switcher and its drafts.
export function useHomeApps(active: boolean, local: RecentDockApp[]) {
  const [cards, setCards] = useState<HomeApp[]>([]);
  useEffect(() => {
    if (!active) return;
    let request: AbortController | undefined;
    function load() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      fetch("/recent-apps?scope=home", {
        cache: "no-store",
        signal: controller.signal,
      })
        .then(async (res) => (res.ok ? res.json() : []))
        .then((items) => {
          if (!controller.signal.aborted && Array.isArray(items))
            setCards(items);
        })
        .catch(() => {
          if (!controller.signal.aborted) setCards([]);
        });
    }
    load();
    window.addEventListener("focus", load);
    return () => {
      request?.abort();
      window.removeEventListener("focus", load);
    };
  }, [active, local]);
  return useMemo(() => {
    if (!active || !cards.length) return local;
    return cards.map(
      ({ title, source, provider, saved, runId }): RecentDockApp => {
        const live = local.find((app) =>
          saved
            ? app.saved?.appId === saved.appId &&
              app.saved.version === saved.version
            : runId && app.runId === runId,
        );
        return { title, id: live?.id, saved, shared: { source, provider } };
      },
    );
  }, [active, cards, local]);
}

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
function transitionWindow(frame: HTMLElement, opening: boolean) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  frame
    .getAnimations()
    .find((a) => a.id === "dock-flight")
    ?.cancel();
  if (reduced.matches) return;
  const animation = frame.animate(
    [
      { opacity: 1, transform: "translateY(0)" },
      { opacity: 0, transform: "translateY(9px) scale(.983)" },
    ],
    {
      duration: opening ? 220 : 120,
      direction: opening ? "reverse" : "normal",
      easing: opening ? "cubic-bezier(.74,0,.82,1)" : "ease-out",
      id: "dock-flight",
    },
  );
  const stop = () => {
    if (reduced.matches) animation.cancel();
  };
  reduced.addEventListener("change", stop);
  const cleanup = () => {
    reduced.removeEventListener("change", stop);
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
    const controller = new AbortController();
    try {
      const initial = savedEntries(
        JSON.parse(sessionStorage.getItem(recentKey) ?? "[]"),
      );
      if (initial.length)
        setRecent((live) =>
          [
            ...live,
            ...initial.filter(
              (saved) =>
                !live.some(
                  (entry) => entry.saved?.appId === saved.saved?.appId,
                ),
            ),
          ].slice(0, dockLimit),
        );
      if (initial.length < dockLimit) {
        // Older saves may predate local shortcuts. Resolve names against the
        // current browser's library even with no local ordering information.
        const stored: unknown = JSON.parse(
          localStorage.getItem(savedOrderKey) ?? "[]",
        );
        const order = Array.isArray(stored)
          ? stored.map((ref) => ref?.appId)
          : [];
        fetch("/recent-apps", { signal: controller.signal, cache: "no-store" })
          .then(async (res) => (res.ok ? await res.json() : []))
          .then((items: (VersionRef & Pick<RecentDockApp, "icon">)[]) => {
            if (controller.signal.aborted || !Array.isArray(items)) return;
            const rank = (id: string) =>
              order.includes(id) ? order.indexOf(id) : Infinity;
            const restored = items
              .filter((a) => !removedSaved.current.has(a.appId))
              .sort((a, b) => rank(a.appId) - rank(b.appId))
              .slice(0, dockLimit)
              .map(({ name, version, appId, icon }) => ({
                title: name,
                icon,
                saved: { appId, version, name },
              }));
            if (restored.length)
              setRecent((live) =>
                [
                  ...live,
                  ...restored.filter(
                    (a) => !live.some((b) => b.saved?.appId === a.saved.appId),
                  ),
                ].slice(0, dockLimit),
              );
          })
          .catch(() => {})
          .finally(() => {
            if (!controller.signal.aborted) setHistoryReady(true);
          });
        return () => controller.abort();
      }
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
      if (pointers.length)
        localStorage.setItem(
          savedOrderKey,
          JSON.stringify(pointers.map(reference)),
        );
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
    try {
      const order = JSON.parse(localStorage.getItem(savedOrderKey) ?? "[]");
      if (Array.isArray(order))
        localStorage.setItem(
          savedOrderKey,
          JSON.stringify(order.filter((ref) => ref?.appId !== appId)),
        );
    } catch {
      /* Storage may be disabled. */
    }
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
  const draft = useRef<Draft>({ goal: "", budget: "all" });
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
    if (pane?.querySelector(".wide, .instrument"))
      window.scrollTo(0, app.scroll);
    const icon = document.querySelector<HTMLElement>(
      '[data-app="' + front.id + '"]',
    );
    const frame = document.querySelector<HTMLElement>(frameSelector);
    if (frame) {
      frame.focus({ preventScroll: true });
      if (icon) transitionWindow(frame, true);
    }
  }, [front]);

  async function change(
    current: DockApp | undefined,
    task: Draft,
    target?: number,
    starter?: string,
    opened?: Opened,
    initialBrowse = false,
  ) {
    if (switching.current) return;
    const destination = parked.find((p) => p.id === target);
    switching.current = true;
    const scroll =
      document.querySelector("[data-front]")?.scrollTop || window.scrollY;
    const frame = document.querySelector<HTMLElement>(frameSelector);
    const icon = document.querySelector<HTMLElement>(
      '[data-app="' + front.id + '"]',
    );
    if (current && frame && icon) {
      frame
        .querySelectorAll<HTMLMediaElement>("audio,video")
        .forEach((media) => media.pause());
      const flight = transitionWindow(frame, false);
      if (flight) {
        // A modal in a parked session would leave the new desktop inert.
        // Lock the outgoing session, including its header, until it is hidden.
        const pane = frame.closest<HTMLElement>("[data-front]")!;
        pane.inert = true;
        await flight.finished.catch(() => {});
      }
    }
    if (!current) draft.current = task;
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
        initialBrowse,
        initialGoal: opened?.goal ?? starter ?? draft.current.goal,
        initialBudget:
          opened || starter !== undefined ? "all" : draft.current.budget,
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
