"use client";
import { useMemo, useState } from "react";
import type { VideoPlan } from "@/lib/factory/model";
import { outputGuide } from "@/lib/factory/output-guide";
import { downloadPackages } from "./asset-downloads";
import { outputsPlan } from "./all-outputs";
import type { LibraryImage } from "./ImageLibrary";

// CHG-0160: the last step of Technical generation prompt. One download for everything accepted above it, and what to do with it.
export function AllOutputs({plan, cid, images, busy}: {plan: VideoPlan; cid: string; images: LibraryImage[]; busy: boolean}) {
  const result = useMemo(() => outputsPlan(cid, plan, images), [cid, plan, images]);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const [bad, setBad] = useState(false);
  async function download() {
    setWorking(true);
    setMessage("");
    setBad(false);
    try {
      await downloadPackages(cid, result.packages, result.zipName, result.readme);
      setMessage("Downloaded. Open START-HERE.txt first.");
    } catch (e) {
      setMessage((e as Error).message);
      setBad(true);
    } finally {setWorking(false);}
  }
  return <section className="f-panel w-stack" aria-label="Download all outputs" data-testid="all-outputs">
    <h4>Download all outputs</h4>
    <p className="f-small">When every prompt above is saved and accepted, one download holds the numbered pictures, the prompt to paste and the settings, ready for the video tool.</p>
    {!result.ready && !!result.blockers.length && <div className="f-callout"><strong>Not ready yet</strong>
      <ul>{[...new Set(result.blockers)].map(item => <li key={item}>{item}</li>)}</ul></div>}
    <div className="w-actions">
      <button type="button" className="f-button" disabled={busy || working || !result.ready} onClick={() => void download()}>{working ? "Preparing…" : "Download all outputs"}</button>
    </div>
    {message && <p role={bad ? "alert" : "status"}>{message}</p>}
    {result.guides.map(guide => {
      const {title, steps} = outputGuide(guide);
      return <details key={guide.target} open={result.guides.length === 1} data-testid={"guide-" + guide.target}>
        <summary>{title}</summary>
        <ol>{steps.map(step => <li key={step}>{step}</li>)}</ol>
      </details>;
    })}
  </section>;
}
