import { useEffect, useRef, useState } from "react";
import { maxSteps, type Quote, type Result } from "@/lib/workspace";
import type { View } from "@/lib/layout";

export type Stage = {
  quote: Quote;
  task?: string;
  result?: Result;
  phase: "review" | "waiting" | "done" | "failed";
  problem?: string;
};
const key = "burn-flow-v1";
type Snapshot = {
  steps: Stage[];
  index: number;
  goal: string;
  budget: number;
  expires: number;
};

class Rejected extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}
async function post<T>(body: object, signal: AbortSignal): Promise<T> {
  const res = await fetch("/api/workspace", {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal,
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok)
    throw new Rejected(
      data.error || "Request failed.",
      res.status >= 500 || data.retryable === true,
    );
  return data;
}

export function useFlow() {
  const [steps, setSteps] = useState<Stage[]>([]);
  const [index, setIndex] = useState(0);
  const [goal, setGoal] = useState("");
  const [budget, setBudget] = useState(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const active = useRef<AbortController | null>(null);
  const stage = steps[index];
  const quote = stage?.quote;
  const result = stage?.result;

  useEffect(() => {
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
        setBudget(snapshot.budget);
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
        if (!signal.aborted)
          setError(
            "Couldn’t restore every step. The local session may have expired.",
          );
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
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      if (!steps.length) {
        sessionStorage.removeItem(key);
        return;
      }
      const snapshot: Snapshot = {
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
  }, [goal, budget, index, steps, ready]);

  function stop() {
    active.current?.abort();
    active.current = null;
    setBusy("");
    setError("");
  }
  function visit(i: number) {
    stop();
    setIndex(i);
    window.scrollTo(0, 0);
  }
  function reset(clear = false) {
    visit(0);
    setSteps([]);
    if (clear) setGoal("");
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
  async function request(
    action: "plan" | "next" | "approve" | "status",
    row?: string,
    task?: string,
    before = action === "next" ? index + 1 : 0,
  ) {
    if (active.current || !ready) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setBusy(action);
    setError("");
    window.scrollTo(0, 0);
    try {
      if (action === "plan" || action === "next") {
        const planned = await post<Quote>(
          action === "plan"
            ? { action, goal, budget }
            : {
                action,
                goal: task,
                parent: steps[before - 1].quote.id,
                row,
                budget,
              },
          signal,
        );
        if (signal.aborted) return;
        setSteps((prev) => [
          ...prev.slice(0, before),
          { quote: planned, task, phase: "review" },
        ]);
        setIndex(before);
        return;
      }
      update(index, { phase: "waiting", problem: undefined });
      const check = { action: "status", id: quote.id };
      type Reply = Result | { status: "waiting" };
      let data = await post<Reply>(
        action === "approve" ? { action, token: quote.token } : check,
        signal,
      );
      for (let i = 0; i < 4 && !signal.aborted && "status" in data; i++) {
        setBusy("status");
        await new Promise((resolve) => setTimeout(resolve, 1500 * (i + 1)));
        if (signal.aborted) return;
        data = await post<Reply>(check, signal);
      }
      if (!signal.aborted && !("status" in data))
        update(index, { phase: "done", result: data });
    } catch (e) {
      if (signal.aborted) return;
      const message =
        e instanceof Rejected
          ? e.message
          : "Couldn’t reach the server. Please retry.";
      if (action === "approve" || action === "status") {
        update(index, {
          phase: e instanceof Rejected && !e.retryable ? "failed" : "waiting",
          problem: message,
        });
      } else setError(message);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy("");
      }
    }
  }
  function submit() {
    if (!quote && goal.trim().length < 3) return;
    return request(quote ? "approve" : "plan");
  }
  return {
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
    submit,
    next: (row: string, task: string) => request("next", row, task),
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
