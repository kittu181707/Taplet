"use client";
import { useEffect, useRef, useState } from "react";

// Browser implementations still expose different constructor names.
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  onstart: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
type Session = { service: Recognition; timeout?: number };

export function useDictation(goal: string, update: (s: string) => void) {
  const session = useRef<Session | null>(null);
  const [phase, setPhase] = useState<
    "idle" | "starting" | "listening" | "finishing"
  >("idle");
  const [partial, setPartial] = useState("");
  const [notice, setNotice] = useState("");

  function detach() {
    const current = session.current;
    session.current = null;
    window.clearTimeout(current?.timeout);
    return current;
  }
  function reset() {
    const current = detach();
    current?.service.abort();
    setPartial("");
    setPhase("idle");
    setNotice("");
  }
  useEffect(() => {
    function cancel(e: KeyboardEvent) {
      if (e.key === "Escape" && session.current) reset();
    }
    function hide() {
      if (document.hidden && session.current) reset();
    }
    document.addEventListener("keydown", cancel);
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("keydown", cancel);
      document.removeEventListener("visibilitychange", hide);
      detach()?.service.abort();
    };
  }, []);

  function toggle() {
    const current = session.current;
    if (current) {
      if (phase !== "listening") {
        reset();
        return;
      }
      setPhase("finishing");
      current.timeout = window.setTimeout(() => {
        if (session.current === current) {
          reset();
          setNotice("Dictation timed out. Try again.");
        }
      }, 5000);
      current.service.stop();
      return;
    }
    const browser = window as SpeechWindow;
    const Recognizer =
      browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognizer) {
      setNotice(
        "Dictation isn’t supported here. Try your keyboard mic or type a task.",
      );
      return;
    }
    if (goal.length >= 500) {
      setNotice("Make room in the prompt first.");
      return;
    }
    setNotice("");
    const prefix = goal && !/\s$/.test(goal) ? goal + " " : goal;
    try {
      const service = new Recognizer();
      const run: Session = { service };
      session.current = run;
      let words = "";
      service.lang = navigator.language || "en-US";
      service.continuous = false;
      service.interimResults = true;
      service.onstart = () => {
        if (session.current === run) setPhase("listening");
      };
      service.onresult = ({ results }) => {
        if (session.current !== run) return;
        words = Array.from(results, (r) => r[0]?.transcript.trim())
          .filter(Boolean)
          .join(" ");
        setPartial(words ? (prefix + words).slice(0, 500) : "");
      };
      service.onerror = ({ error }) => {
        if (session.current !== run) return;
        detach();
        setPhase("idle");
        setPartial("");
        setNotice(
          error === "not-allowed" || error === "service-not-allowed"
            ? "Allow microphone access or type your task."
            : error === "audio-capture"
              ? "No microphone found."
              : error === "no-speech"
                ? "No speech heard. Try again."
                : "Dictation unavailable. Try again or type your task.",
        );
      };
      service.onend = () => {
        if (session.current !== run) return;
        detach();
        setPhase("idle");
        setPartial("");
        if (!words) {
          setNotice("No speech heard. Try again.");
          return;
        }
        const text = prefix + words;
        update(text.slice(0, 500));
        if (text.length > 500) setNotice("Kept the first 500 characters.");
      };
      setPhase("starting");
      service.start();
    } catch {
      detach();
      setPhase("idle");
      setNotice("Couldn’t start dictation. Check your microphone.");
    }
  }
  return {
    active: phase !== "idle",
    toggle,
    reset,
    partial,
    notice:
      phase === "starting"
        ? "Starting microphone…"
        : phase === "finishing"
          ? "Finishing…"
          : phase === "listening"
            ? "Listening…"
            : notice,
  };
}
