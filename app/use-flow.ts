import { useEffect, useRef, useState } from "react";
import {
  maxSteps,
  type Quote,
  type Result,
  type Selection,
  type Guide,
} from "@/lib/workspace";
import type { HomeApp, Opened } from "@/lib/library";
import type { VersionRef, DeskState } from "@/lib/workspace";
import type { Transfer } from "@/lib/handoff";
import type { View } from "@/lib/layout";

export type Stage = {
  quote: Quote;
  task?: string;
  result?: Result;
  phase: "review" | "waiting" | "done" | "failed";
  problem?: string;
};
const key = "burn-flow-v1";
type Catalog = "free" | "all";
type Snapshot = {
  saved?: VersionRef;
  steps: Stage[];
  index: number;
  goal: string;
  budget: Catalog;
  expires: number;
};

export function reference({ appId, version }: VersionRef) {
  return { appId, version };
}
export class Rejected extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly guided = false,
    readonly status?: number,
  ) {
    super(message);
  }
}
// Only live in-memory choices can have a pending form. Never persist or
// send a preview back as an executable selection.
export const pendingForms = new WeakMap<Guide, Promise<Guide | undefined>>();
async function firstChoices<T>(response: Response) {
  const reader = response
    .body!.pipeThrough(new TextDecoderStream())
    .getReader();
  let buffer = "";
  async function line() {
    while (!buffer.includes("\n")) {
      const { value, done } = await reader.read();
      if (done) throw new Error("Interrupted discovery");
      buffer += value;
    }
    const end = buffer.indexOf("\n");
    const item = buffer.slice(0, end);
    buffer = buffer.slice(end + 1);
    return item;
  }
  const first = JSON.parse((await line()).slice(0, -1) + "}").preview;
  const preview: Guide = first.tools ?? first;
  pendingForms.set(
    preview,
    line()
      .then((chunk) => {
        const data = JSON.parse("{" + chunk);
        const guide: Guide = data.tools ?? data;
        if (!Array.isArray(guide.options)) return;
        return guide;
      })
      .catch(() => undefined)
      .finally(() => reader.releaseLock()),
  );
  return first as T;
}
export async function post<T>(body: object, signal?: AbortSignal): Promise<T> {
  // A stalled discovery is safe to retry manually. Never interrupt a run,
  // payment confirmation or status check on this shorter deadline.
  const discovery =
    "action" in body &&
    (body.action === "guide" ||
      (body.action === "plan" && !("selection" in body && body.selection)));
  const timeout =
    discovery && typeof AbortSignal.any === "function"
      ? AbortSignal.timeout(15000)
      : undefined;
  try {
    const res = await fetch("/api/workspace", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(discovery &&
          typeof TextDecoderStream !== "undefined" && {
            "x-taplet-preview": "1",
          }),
      },
      signal: timeout
        ? signal
          ? AbortSignal.any([signal, timeout])
          : timeout
        : signal,
      body: JSON.stringify(body),
    });
    if (res.ok && res.headers.get("x-taplet-preview") === "1")
      return firstChoices<T>(res);
    const data = await res.json();
    if (!res.ok)
      throw new Rejected(
        data.error || "Request failed.",
        res.status >= 500 || data.retryable === true,
        data.guided === true,
        res.status,
      );
    return data;
  } catch (error) {
    if (timeout?.aborted && !signal?.aborted)
      throw new Rejected(
        "Search timed out. Try again with the same task.",
        true,
      );
    throw error;
  }
}

export function useFlow(
  initialGoal: string,
  boot: boolean,
  foreground: boolean,
  opened?: Opened,
  initialBudget: Catalog = "all",
  record?: (
    quote: Quote,
    phase: "waiting" | "done" | "failed",
    result?: Result,
  ) => void,
  initialBrowse = false,
) {
  const [steps, setSteps] = useState<Stage[]>(
    () => opened?.steps.map((step) => ({ ...step, phase: "done" })) ?? [],
  );
  const [index, setIndex] = useState(opened?.index ?? 0);
  const [savedApp, setSavedApp] = useState<VersionRef | undefined>(opened?.ref);
  const [generation, setGeneration] = useState(0);
  const desks = useRef(new Map<string, () => DeskState>());
  const [goal, setGoal] = useState(initialGoal);
  const [budget, setBudget] = useState<Catalog>(initialBudget);
  const [guide, setGuide] = useState<
    | {
        action: "plan" | "next";
        row?: string;
        task?: string;
        before: number;
        direct?: boolean;
        shared?: Pick<HomeApp, "source" | "provider">;
        tools?: Guide;
        query?: string;
      }
    | undefined
  >(
    initialBrowse
      ? { action: "plan", before: 0, direct: true, query: "" }
      : undefined,
  );
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(!boot);
  const active = useRef<AbortController | null>(null);
  const stage = steps[index];
  const quote = stage?.quote;
  const result = stage?.result;

  useEffect(() => {
    if (!boot) return;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    async function restore() {
      const saved: Stage[] = [];
      try {
        const raw = sessionStorage.getItem(key);
        if (!raw) return;
        const snapshot: Snapshot = JSON.parse(raw);
        if (snapshot.expires < Date.now()) return;
        setBusy("restore");
        setGoal(snapshot.goal);
        setBudget(snapshot.budget === "free" ? "free" : "all");
        if (snapshot.saved) {
          setSavedApp(snapshot.saved);
          if (snapshot.steps.every((s) => s.phase === "done")) {
            const data = await post<Opened>(
              { action: "open", ref: reference(snapshot.saved) },
              signal,
            );
            if (signal.aborted) return;
            saved.push(
              ...data.steps.map((s) => ({ ...s, phase: "done" as const })),
            );
            setIndex(Math.min(snapshot.index, saved.length - 1));
            return;
          }
        }
        for (const { quote, phase, problem, task } of snapshot.steps.slice(
          0,
          maxSteps,
        )) {
          if (signal.aborted) return;
          try {
            const result =
              phase === "done"
                ? await post<Result>(
                    { action: "restore", id: quote.id },
                    signal,
                  )
                : undefined;
            saved.push({ quote, phase, problem, result, task });
          } catch (e) {
            const terminal = e instanceof Rejected && !e.retryable;
            saved.push({
              quote,
              task,
              phase: terminal ? "failed" : "waiting",
              problem: terminal
                ? "Original result expired. Plan this step again."
                : "Couldn’t load this result. Resume to retry.",
            });
          }
        }
        if (!signal.aborted)
          setIndex(Math.max(0, Math.min(snapshot.index, saved.length - 1)));
      } catch {
        if (!signal.aborted) {
          setSavedApp(undefined);
          setError(
            "Couldn’t restore every step. The local session may have expired.",
          );
        }
      } finally {
        if (!signal.aborted) {
          setSteps(saved);
          setBusy("");
          setReady(true);
          active.current = null;
        }
      }
    }
    void restore();
    return () => active.current?.abort();
  }, [boot]);

  useEffect(() => {
    if (!ready || !foreground) return;
    try {
      if (!steps.length) {
        sessionStorage.removeItem(key);
        return;
      }
      const snapshot: Snapshot = {
        saved: savedApp,
        goal,
        budget,
        index,
        expires: Date.now() + 3600000,
        steps: steps.map(({ quote, phase, problem, task }) => ({
          task,
          quote: phase === "done" ? { ...quote, token: "" } : quote,
          phase,
          problem,
        })),
      };
      sessionStorage.setItem(key, JSON.stringify(snapshot));
    } catch {
      /* Storage may be unavailable. In-memory workspaces still work. */
    }
  }, [goal, budget, index, steps, ready, savedApp, foreground]);

  function stop() {
    setGuide(undefined);
    active.current?.abort();
    active.current = null;
    setBusy("");
    setError("");
  }
  function visit(i: number) {
    stop();
    setIndex(i);
    document.querySelector("[data-front]")?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }
  function reset(clear = false) {
    visit(0);
    setSteps([]);
    setSavedApp(undefined);
    if (clear) {
      setGoal("");
      setBudget("all");
    }
  }
  function update(i: number, change: Partial<Stage>) {
    setSteps((current) =>
      current.map((s, k) => (k === i ? { ...s, ...change } : s)),
    );
  }
  function updateView(id: string, view: View) {
    setSteps((current) =>
      current.map((s) =>
        s.quote.id === id && s.result
          ? { ...s, result: { ...s.result, ...view } }
          : s,
      ),
    );
  }
  function updateTextEdit(id: string, position: number, text: string) {
    setSteps((current) =>
      current.map((step) => {
        const result = step.result;
        const source = result?.assets?.[position];
        if (step.quote.id !== id || !result || source?.kind !== "text")
          return step;
        const edits = (result.textEdits ?? []).filter(
          (e) => e.index !== position,
        );
        if (text !== (source.text ?? "")) edits.push({ index: position, text });
        return {
          ...step,
          result: { ...result, textEdits: edits.length ? edits : undefined },
        };
      }),
    );
  }
  async function request(
    action: "plan" | "next" | "approve" | "status",
    row?: string,
    task?: string,
    before = action === "next" ? index + 1 : 0,
    selection?: Selection,
    mode: Catalog = budget,
  ) {
    if (active.current || !ready) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setBusy(action);
    setError("");
    document.querySelector("[data-front]")?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    try {
      if (action === "plan" || action === "next") {
        // Direct catalog searches can start with an empty or unrelated launcher draft.
        const planGoal =
          guide?.direct && selection ? "Use " + selection.query.trim() : goal;
        const planned = await post<Quote | { tools: Guide; query: string }>(
          action === "plan"
            ? {
                action,
                goal: planGoal,
                budget: mode,
                selection,
              }
            : {
                action,
                selection,
                goal: task,
                parent: steps[before - 1].quote.id,
                saved: savedApp ? reference(savedApp) : undefined,
                row,
                budget: mode,
              },
          signal,
        );
        if (signal.aborted) return;
        if ("tools" in planned) {
          setGuide({
            action,
            before,
            row,
            task,
            tools: planned.tools,
            query: planned.query,
          });
          return;
        }
        if (guide?.direct) setGoal(planGoal);
        setGuide(undefined);
        setSteps((prev) => [
          ...prev.slice(0, before),
          { quote: planned, task, phase: "review" },
        ]);
        setIndex(before);
        if (action === "plan") setSavedApp(undefined);
        return;
      }
      record?.(quote, "waiting");
      update(index, { phase: "waiting", problem: undefined });
      const check = { action: "status", id: quote.id };
      type Reply = Result | { status: "waiting" };
      let data = await post<Reply>(
        action === "approve"
          ? { action, token: quote.token, approvedPrice: quote.price }
          : check,
        signal,
      );
      for (let i = 0; i < 4 && !signal.aborted && "status" in data; i++) {
        setBusy("status");
        await new Promise((resolve) => setTimeout(resolve, 1500 * (i + 1)));
        if (signal.aborted) return;
        data = await post<Reply>(check, signal);
      }
      if (!signal.aborted && !("status" in data)) {
        record?.(quote, "done", data);
        update(index, { phase: "done", result: data });
        if (data.saved) setSavedApp(data.saved);
      }
    } catch (e) {
      if (signal.aborted) return;
      const message =
        e instanceof Rejected
          ? e.message
          : "Couldn’t reach the server. Please retry.";
      if (action === "approve" || action === "status") {
        if (e instanceof Rejected && !e.retryable) record?.(quote, "failed");
        update(index, {
          phase: e instanceof Rejected && !e.retryable ? "failed" : "waiting",
          problem: message,
        });
      } else {
        if (e instanceof Rejected && e.guided) {
          setGuide({ action, row, task, before });
          // The inline guide already explains the provider outage.
          setError("");
        } else setError(message);
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy("");
      }
    }
  }
  async function transferAsset(
    parent: string,
    task: string,
    transfer: Transfer,
    selection: Selection,
  ) {
    if (
      active.current ||
      !ready ||
      !result ||
      quote.id !== parent ||
      steps.some((s) => s.phase === "waiting")
    )
      throw Error("Finish the active run before continuing.");
    const controller = new AbortController();
    active.current = controller;
    setBusy("next");
    setError("");
    try {
      const planned = await post<Quote>(
        {
          action: "handoff",
          parent,
          goal: task,
          budget,
          transfer,
          selection,
          saved: savedApp ? reference(savedApp) : undefined,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setSteps((prev) => [
        ...prev.slice(0, index + 1),
        { quote: planned, task, phase: "review" },
      ]);
      setIndex(index + 1);
      window.scrollTo(0, 0);
    } catch (e) {
      if (!controller.signal.aborted)
        throw Error(
          e instanceof Rejected
            ? e.message
            : "Could not prepare this step. Please try again.",
        );
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy("");
      }
    }
  }
  function browse(shared?: Pick<HomeApp, "source" | "provider">) {
    if (active.current || !ready) return;
    setError("");
    setBudget("all");
    setGuide({
      action: "plan",
      before: 0,
      direct: true,
      shared,
      query: shared?.source ?? "",
    });
  }
  function submit() {
    if (!quote && goal.trim().length < 3) return;
    if (!quote) {
      setBudget("all");
      void import("./studio").catch(() => {});
    }
    return quote
      ? request("approve")
      : request("plan", undefined, undefined, 0, undefined, "all");
  }
  function openApp(data: Opened) {
    visit(data.index);
    setSavedApp(data.ref);
    setGoal(data.goal);
    setBudget("all");
    setGeneration((g) => g + 1);
    setSteps(data.steps.map((s) => ({ ...s, phase: "done" })));
  }
  function review(quote: Quote, keepBudget = false) {
    visit(0);
    if (!keepBudget) setBudget("all");
    setSteps([{ quote, phase: "review" }]);
  }
  function snapshot() {
    return steps
      .filter((s) => s.phase === "done")
      .map((s) => ({
        id: s.quote.id,
        program: s.result!.program,
        desk: desks.current.get(s.quote.id)?.(),
        textEdits: s.result!.textEdits,
      }));
  }
  return {
    desks,
    savedApp,
    setSavedApp,
    generation,
    openApp,
    review,
    snapshot,
    steps,
    index,
    goal,
    setGoal,
    budget,
    setBudget,
    error,
    setError,
    busy,
    ready,
    stage,
    quote,
    result,
    stop,
    visit,
    reset,
    updateView,
    updateTextEdit,
    transferAsset,
    submit,
    guide,
    browse,
    guided: (selection: Selection) =>
      guide &&
      request(guide.action, guide.row, guide.task, guide.before, selection),
    next: (row: string, task: string) => request("next", row, task),
    findFree: () => {
      setBudget("free");
      return index
        ? request(
            "next",
            quote.origin?.row,
            stage.task ?? quote.operation,
            index,
            undefined,
            "free",
          )
        : request("plan", undefined, undefined, 0, undefined, "free");
    },
    replan: () =>
      index === 0
        ? request("plan")
        : request(
            "next",
            quote.origin?.row,
            stage.task ?? quote.operation,
            index,
          ),
    resume: () => request("status"),
  };
}
