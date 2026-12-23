"use client";
import { useRef, useEffect, useState } from "react";

type Recognition = {
  lang: string;
  start: () => void;
  abort: () => void;
  onresult: (e: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void;
  onerror: () => void;
  onend: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
export function Dictate({
  onDraft,
  onListening,
  disabled,
}: {
  onListening?: (active: boolean) => void;
  onDraft: (value: string) => void;
  disabled: boolean;
}) {
  const active = useRef<Recognition | null>(null);
  const [status, setStatus] = useState("");
  useEffect(
    () => () => {
      active.current?.abort();
    },
    [],
  );
  useEffect(() => {
    onListening?.(status === "Listening…");
  }, [status, onListening]);
  function listen() {
    if (active.current) {
      active.current.abort();
      return;
    }
    const w = window as SpeechWindow;
    const Engine = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Engine)
      return setStatus("Voice input unavailable. Type a message instead.");
    const mic = new Engine();
    mic.lang = "en-IN";
    mic.onresult = (e) => {
      const draft = e.results[0]?.[0]?.transcript?.trim();
      if (draft) {
        onDraft(draft.slice(0, 500));
        setStatus("Review your words before sending.");
      }
    };
    mic.onend = () => {
      active.current = null;
      setStatus((s) => (s === "Listening…" ? "" : s));
    };
    mic.onerror = () =>
      setStatus(
        "Couldn’t hear you. Check microphone permission or type instead.",
      );
    try {
      active.current = mic;
      mic.start();
      setStatus("Listening…");
    } catch {
      active.current = null;
      setStatus("Microphone unavailable.");
    }
  }
  return (
    <div className="voiceRow">
      <button
        disabled={disabled}
        type="button"
        onClick={listen}
        title="Your browser may send audio to its speech provider"
      >
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth="2"
          fill="none"
        >
          <rect x="9" y="2" width="6" height="13" rx="3" />
          <path d="M5 10v2a7 7 0 0014 0v-2M12 19v3" />
        </svg>
        {status === "Listening…" ? "Stop" : "Dictate"}
      </button>
      <span role="status">{status}</span>
    </div>
  );
}
export function ReadReply({ text }: { text: string }) {
  const [label, setLabel] = useState("Read aloud");
  useEffect(
    () => () => {
      window.speechSynthesis?.cancel();
    },
    [],
  );
  function speak() {
    if (!window.speechSynthesis) return setLabel("Speech unavailable");
    window.speechSynthesis.cancel();
    if (label === "Stop reading") {
      setLabel("Read aloud");
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = /[\u0900-\u097f]/.test(text) ? "hi-IN" : "en-IN";
    u.onend = u.onerror = () => setLabel("Read aloud");
    setLabel("Stop reading");
    window.speechSynthesis.speak(u);
  }
  return (
    <button className="readReply" type="button" onClick={speak}>
      {label}
    </button>
  );
}
