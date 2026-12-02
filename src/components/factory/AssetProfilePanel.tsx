"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import type { VideoImage } from "@/lib/factory/model";
import { PROFILE_LIMITS } from "@/lib/factory/video-images";

// Detailed asset profile on a project asset (CHG-0147). Describe with AI reads the picture; the producer checks and corrects it.
// The script and sheets agents read it whenever the asset is selected for a script.
type Img = Omit<VideoImage, "storageKey">;
export type ProfileDraft = { detail: string; filming: string; locks: string; unknowns: string };
const stamp = (at: string) => at.slice(0, 16).replace("T", " ") + " UTC";

export function AssetProfilePanel({ image, busy, onDescribe, onSave }: { image: Img; busy: boolean; onDescribe: (id: string) => void; onSave: (id: string, d: ProfileDraft) => Promise<boolean> }) {
  const p = image.profile;
  const [d, setD] = useState<ProfileDraft>({ detail: p?.detail || "", filming: p?.filming || "", locks: p?.locks || "", unknowns: p?.unknowns || "" });
  const set = (k: keyof ProfileDraft) => (e: { target: { value: string } }) => setD((x) => ({ ...x, [k]: e.target.value }));
  const changed = !p || (["detail", "filming", "locks", "unknowns"] as const).some((k) => d[k].trim() !== (p[k] || "").trim());
  return (
    <section className="w-profile" aria-labelledby={`prof-${image.id}`}>
      <h4 id={`prof-${image.id}`}>Detailed asset profile</h4>
      <p className="f-small">The script and sheets agents read this whenever @{image.name} is selected for a script. Describe with AI studies the picture and writes the exact details, any visible text, how to film it (camera, light, colour and environment) and the features that must never change. Check it and correct anything wrong before you rely on it.</p>
      {p ? <p className="f-small">{p.source === "ai" ? `AI draft (${p.model || "model"})` : "Written or edited by a producer"}, {stamp(p.at)} by {p.by}.</p>
        : <p className="f-callout">Not described yet. Without a profile the script relies on the short description and the picture.</p>}
      <div><button type="button" className="f-button" disabled={busy} onClick={() => { if (window.confirm(`Describe @${image.name} with AI? This uses an image-capable model and may incur a small AI cost.${p ? " It replaces the current profile." : ""}`)) onDescribe(image.id); }}>
        <Sparkles size={15} /> {p ? "Describe again with AI" : "Describe with AI"}</button></div>
      <form className="f-form-grid w-onecol" onSubmit={async (e) => { e.preventDefault(); await onSave(image.id, d); }}>
        <label className="f-field"><span>Detailed description</span><textarea rows={8} required maxLength={PROFILE_LIMITS.detail} disabled={busy} value={d.detail} onChange={set("detail")} placeholder="Form, every part with material, colour and finish, contents, visible text and logos word for word, distinctive details, scale" /></label>
        <label className="f-field"><span>Filming notes (camera, light, colour, environment)</span><textarea rows={5} maxLength={PROFILE_LIMITS.filming} disabled={busy} value={d.filming} onChange={set("filming")} placeholder="Angles and shot sizes that show it best, lighting for its materials, palette, settings that suit or clash" /></label>
        <label className="f-field"><span>Never change (one per line)</span><textarea rows={4} maxLength={PROFILE_LIMITS.locks} disabled={busy} value={d.locks} onChange={set("locks")} placeholder="Lid: polished silver, faceted, not a cap" /></label>
        <label className="f-field"><span>Unknowns</span><textarea rows={2} maxLength={PROFILE_LIMITS.unknowns} disabled={busy} value={d.unknowns} onChange={set("unknowns")} /></label>
        <div><button className="f-button" disabled={busy || !d.detail.trim() || !changed}>Save profile</button></div>
      </form>
    </section>
  );
}
