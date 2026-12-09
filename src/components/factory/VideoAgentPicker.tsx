"use client";
import { CheckCircle2 } from "lucide-react";
import type { VideoTarget } from "@/lib/factory/model";
import { VIDEO_SKILLS } from "@/lib/factory/video-prompt-skills";

// CHG-0146: the video production agent is an explicit choice made before Generate, not a default hidden in a list.
export const VIDEO_AGENTS: { id: VideoTarget; name: string; skill: string; limits: string }[] = [
  { id: "magi-2", name: "MAGI-2", skill: "Magicut V1", limits: "4 to 30 seconds, 16:9 or 9:16, up to 10 image references" },
  { id: "seedance-2.5", name: "Seedance 2.5", skill: "Shotcaller V2", limits: "4 seconds or longer, up to 9 image references" },
  { id: "happywan", name: "HappyWan", skill: "Happycut V1", limits: "2 to 40 seconds, 16:9, 9:16 or 1:1, up to 50 image references, native audio" },
];
/** The saved target if there is one; otherwise nothing is chosen. */
export const savedTarget = (v: unknown): VideoTarget | "" => (v === "magi-2" || v === "seedance-2.5" || v === "happywan" ? v : "");

export function VideoAgentPicker({ value, onChange, disabled }: { value: VideoTarget | ""; onChange: (v: VideoTarget) => void; disabled?: boolean }) {
  return (
    <fieldset className="w-agentpick">
      <legend>Video production agent</legend>
      <p className="f-small">Choose the video model this prompt is written for before you generate. Each one follows its own skill.</p>
      <div role="radiogroup" aria-label="Video production agent" className="w-agentpick-options">
        {VIDEO_AGENTS.map((a) => (
          <button key={a.id} type="button" role="radio" aria-checked={value === a.id} disabled={disabled}
            className={"w-agentpick-option" + (value === a.id ? " selected" : "")} onClick={() => onChange(a.id)}>
            <strong>{value === a.id && <CheckCircle2 size={16} aria-hidden="true" />} {a.name}</strong>
            <span>{a.skill} · {VIDEO_SKILLS[a.id].version}</span>
            <small>{a.limits}</small>
          </button>
        ))}
      </div>
      {!value && <p className="f-callout" role="status">Choose MAGI-2, Seedance 2.5 or HappyWan to continue.</p>}
    </fieldset>
  );
}
