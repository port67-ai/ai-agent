"use client";
import { useEffect, useState } from "react";

// Safety net: any error that no screen catches is shown in a banner that stays in view until dismissed.
const QUIET = /ResizeObserver loop|Script error\.?$/i;
export function ErrorWatch() {
  const [problem, setProblem] = useState("");
  useEffect(() => {
    const show = (text: unknown) => {
      const message = text instanceof Error ? text.message : typeof text === "string" ? text : "";
      if (message && !QUIET.test(message)) setProblem(message);
    };
    const onError = (event: ErrorEvent) => show(event.error ?? event.message);
    const onRejection = (event: PromiseRejectionEvent) => show(event.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {window.removeEventListener("error", onError); window.removeEventListener("unhandledrejection", onRejection);};
  }, []);
  if (!problem) return null;
  return <div className="f-toast error f-sticky-alert" role="alert">
    <span><strong>Something went wrong:</strong> {problem}. Nothing was lost if you were saving; check the screen and try again. If it repeats, send this message to the team.</span>
    <button type="button" className="f-button secondary" onClick={() => setProblem("")}>Dismiss</button>
  </div>;
}
