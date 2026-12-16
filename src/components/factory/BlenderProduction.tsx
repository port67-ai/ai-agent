"use client";
import { useEffect, useRef, useState } from "react";
import type { VideoPlan, VideoTarget } from "@/lib/factory/model";
import type { BlenderSettings } from "@/lib/factory/blender-prompt";
import { CHECKPOINT, FINALISE, requiredOutputs } from "@/lib/factory/blender-prompt";
import { blenderCapabilities, blenderInputs, missingFiles, missingPackage, shotChanges, type BlenderHandoff, type BlenderReturn } from "@/lib/factory/blender-handoff";
import type { projectBlenderAssets } from "@/lib/factory/blender-production";
import { pipelineClipLength } from "@/lib/factory/video-segments";
import { collectPackage, findManifest, matchOutputs } from "@/lib/factory/blender-package";
import { downloadText } from "./asset-downloads";
import type { LibraryImage } from "./ImageLibrary";

type Save = (action: string, data: Record<string, unknown>) => Promise<boolean>;
export const blenderFileUrl = (cid: string, plan: VideoPlan, h: BlenderHandoff, r: BlenderReturn, id: string) =>
  `/api/factory/video/${cid}/${plan.commissionId}/${plan.generation}/blender-file?` +
  new URLSearchParams({handoff: h.id, revision: String(r.manifest.returnedRevision), asset: id});

function endingFrameUrl(cid: string, plan: VideoPlan, handoff: BlenderHandoff, query: Record<string, string>) {
  return `/api/factory/video/${cid}/${plan.commissionId}/${plan.generation}/blender-ending-frame?` +
    new URLSearchParams({handoff: handoff.id, ...query});
}

const STEPS = ["Prompt", "Build in Claude", "Import zip", "Approve", "Use"];
export function blenderStep(status?: BlenderHandoff["status"]) {
  switch (status) {
    case "generated": return {at: 0, text: "Copy the prompt."};
    case "exported": case "in-progress": return {at: 1, text: "Paste it into Claude. When happy, type FINALISE BLENDER HANDOFF, then import the zip below."};
    case "checkpoint": return {at: 1, text: "Paused. Reopen the project in Blender and tell Claude to resume."};
    case "received": return {at: 3, text: "Check the changes, then Approve."};
    case "approved": return {at: 4, text: "Done. Generate the technical prompt."};
    default: return {at: 0, text: "Pick a clip, then Generate Claude prompt."};
  }
}

export function blenderBlocked(plan: VideoPlan | null | undefined, clip: number) {
  const b = plan?.blender;
  return !!b?.enabled && b.history.some(h => h.id === b.active[String(clip)] && h.status !== "abandoned" && h.status !== "approved");
}

function currentReturn(plan: VideoPlan | null | undefined, clip: number) {
  if (!plan?.blender?.enabled) return;
  const h = plan.blender.history.find(item => item.id === plan.blender?.active[String(clip)] && item.status === "approved");
  const r = h?.returns.find(item => item.manifest.returnedRevision === h.approvedRevision);
  const dependency = h?.source.precedingApproval;
  const prior = dependency && plan.blender.history.find(item => item.id === dependency.handoffId &&
    item.id === plan.blender?.active[String(item.clip)]);
  const ending = prior && dependency?.endingFrameId === prior.approvedVideoReviewId ?
    prior.videoReviews?.find(review => review.id === dependency?.endingFrameId) : undefined;
  return h && r ? {plan, h, r, prior, ending} : undefined;
}

export function spatialReferenceReport(plan: VideoPlan | null | undefined, clip: number, target: VideoTarget | "", selected: number) {
  const approval = currentReturn(plan, clip);
  if (!target || !approval) return "";
  const {images, omitted} = blenderInputs(target, approval.r, selected, approval.ending);
  const included = images.map(o => `${o.filename} as ${o.attachment}`).join(", ");
  const excluded = omitted.map(o => o.filename).join(", ");
  return [
    approval.ending && !images.some(image => image.assetId === approval.ending?.id) ? "Remove one project image to make room for the required accepted ending frame." : "",
    included ? `Blender spatial images for ${target}: ${included}.` : "No Blender stills fit the remaining attachment slots.",
    excluded ? `Files omitted by the attachment limit or model input support: ${excluded}. They remain in the approved handoff.` : "",
  ].filter(Boolean).join(" ");
}

export function approvedFrames(cid: string, plan: VideoPlan | null | undefined, clip: number, target: VideoTarget | "", selected: number): LibraryImage[] {
  const approval = currentReturn(plan, clip);
  if (!approval || !target) return [];
  const {plan: approvedPlan, h, r, ending, prior} = approval;
  return blenderInputs(target, r, selected, ending).images.map(o => {
    if (ending && prior && o.assetId === ending.id) return {id: ending.id, name: o.filename, description: "Approved ending frame from the preceding generated clip",
      commissionId: approvedPlan.commissionId, bytes: ending.bytes, uploadedAt: ending.reviewedAt, uploadedBy: ending.reviewedBy, mime: ending.mime,
      downloadUrl: endingFrameUrl(cid, approvedPlan, prior, {review: ending.id})};
    const ext = o.filename.split(".").at(-1)?.toLowerCase();
    return {id: o.assetId, name: o.filename, description: `Blender ${o.role} frame · spatial guidance`,
      commissionId: approvedPlan.commissionId, bytes: r.files[o.assetId].bytes, uploadedAt: h.createdAt, uploadedBy: "",
      mime: ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg",
      downloadUrl: blenderFileUrl(cid, approvedPlan, h, r, o.assetId)};
  });
}

function PromptPreview({prompt}: {prompt: string}) {
  const [intro, ...sections] = prompt.split(/(?=^## [A-J]\. )/m);
  return <details>
    <summary>View complete Claude prompt</summary>
    <pre className="whitespace-pre-wrap">{intro}</pre>
    {sections.map(part => {
      const firstLine = part.indexOf("\n");
      return <details key={part.slice(0, firstLine)}>
        <summary>{part.slice(3, firstLine)}</summary>
        <pre className="whitespace-pre-wrap">{part.slice(firstLine + 1).trim()}</pre>
      </details>;
    })}
  </details>;
}

export function DependencyLinks({r, images, cid, editable, locked, onResolve}: {
  r: BlenderReturn; images: LibraryImage[]; cid: string; editable: boolean; locked: boolean;
  onResolve: (dependencyId: string, choice: string) => void;
}) {
  const dependencies = r.manifest.dependencies.filter(d => d.status === "missing");
  const [chosen, setChosen] = useState<Record<string, string>>({});
  if (!dependencies.length) return null;
  const saved = (id: string) => {
    const resolution = r.resolutions?.[id];
    return resolution ? (resolution.kind === "asset" ? resolution.imageId : "not-used") : images.some(i => i.id === id) ? id : "";
  };
  return <fieldset className="w-stack" data-testid="blender-dependencies">
    <legend>Dependencies to resolve</legend>
    <p className="f-small">Claude could not check these files. Link each one to an image already in Project Assets, so nothing is uploaded again. Choose Not used in this scene if it does not apply.</p>
    {dependencies.map(dependency => {
      const known = images.find(i => i.id === dependency.assetId);
      const choice = chosen[dependency.assetId] ?? saved(dependency.assetId);
      const picked = images.find(i => i.id === choice);
      const resolution = r.resolutions?.[dependency.assetId];
      const linked = resolution?.kind === "asset" ? images.find(i => i.id === resolution.imageId) : undefined;
      return <div key={dependency.assetId} className="w-stack">
        <strong>{known ? known.title || known.name : dependency.assetId}</strong>
        <span className="f-small">{dependency.detail}</span>
        <label className="f-field">Project asset<select value={choice} disabled={locked || !editable}
          onChange={e => setChosen(old => ({...old, [dependency.assetId]: e.target.value}))}>
          <option value="">Choose a project asset</option>
          {images.map(i => <option key={i.id} value={i.id}>{i.title || i.name} · {i.category || "Uncategorised"} · @{i.name}</option>)}
          <option value="not-used">Not used in this scene</option>
        </select></label>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {picked && <img loading="lazy" width={96} src={`/api/factory/video-images/${cid}/${picked.commissionId}/file/${picked.id}`} alt={picked.title || picked.name}/>}
        <button type="button" className="f-button" disabled={locked || !editable || !choice} onClick={() => onResolve(dependency.assetId, choice)}>{resolution ? "Update link" : "Link asset"}</button>
        {resolution && <p role="status">{resolution.kind === "not-used" ? "Marked not used in this scene." : `Linked to ${linked ? linked.title || linked.name : resolution.imageId}.`}</p>}
      </div>;
    })}
  </fieldset>;
}

export function BlenderProduction({plan, cid, disabled, save, update, error, images = []}: {
  plan: VideoPlan; cid: string; disabled: boolean; save: Save; update?: (plan: VideoPlan) => void; error?: string; images?: LibraryImage[];
}) {
  const b = plan.blender, p = plan.pipeline;
  const length = pipelineClipLength(p);
  const count = p && length ? p.duration / length : 0;
  const [chosen, setChosen] = useState(0);
  const clip = count ? Math.max(1, Math.min(chosen, count)) : 0;
  const h = b?.history.find(item => item.id === b.active[String(clip)]);
  const [settings, setSettings] = useState<BlenderSettings>({mode: "animated", fps: 24, handles: 0, overlap: 0, camera: "", continuity: "", depth: false, mask: false});
  const [message, setMessage] = useState("");
  const [bad, setBad] = useState(false);
  const [issues, setIssues] = useState<string[]>([]);
  const alertRef = useRef<HTMLDivElement>(null);
  const say = (text: string, problem = false) => {setMessage(text); setBad(problem);};
  useEffect(() => {if (bad || error || issues.length) alertRef.current?.scrollIntoView({block: "nearest", behavior: "smooth"});}, [bad, error, issues, message]);
  const [reuseList, setReuseList] = useState<ReturnType<typeof projectBlenderAssets>>();
  const [reuse, setReuse] = useState<string[]>([]);
  const [working, setWorking] = useState(false);
  const locked = working || disabled;
  const pending = b?.history.filter(item => b.active[String(item.clip)] === item.id && ["exported", "in-progress", "checkpoint", "received"].includes(item.status)) ?? [];
  const copy = async (text: string) => {
    try {await navigator.clipboard.writeText(text); say("Copied.");}
    catch {say("Clipboard unavailable. Select the text or download the prompt.", true);}
  };
  async function exportPrompt(method: "copy" | "download") {
    if (!h) return;
    if (h.status === "generated" && !(await save("blender-export", {id: h.id}))) return;
    if (method === "copy") await copy(h.prompt);
    else downloadText(`blender-${h.clip}-${h.id}.md`, h.prompt);
  }
  async function browseReuse() {
    setWorking(true);
    try {
      const result = await fetch(`/api/factory/video/${cid}/${plan.commissionId}/${plan.generation}/blender-assets`, {cache: "no-store"});
      const data = await result.json();
      if (!result.ok) throw Error(data.error || "Cannot load reusable Blender assets");
      setReuseList(data.assets);
    } catch (e) {say((e as Error).message, true);}
    finally {setWorking(false);}
  }
  async function importPackage(picked: File[]) {
    if (!h || !picked.length) return;
    setWorking(true);
    say("");
    setIssues([]);
    try {
      const files = await collectPackage(picked);
      const found = findManifest(files);
      let manifest: {returnedRevision?: unknown; outputs?: {filename: string; assetId: string}[]};
      try {manifest = JSON.parse(await found.blob.text());} catch {throw Error(`${found.name} is not valid JSON. Ask Claude to write the manifest again.`);}
      const outputs = Array.isArray(manifest.outputs) ? manifest.outputs : [];
      if (!(await save("blender-receive", {id: h.id, manifest}))) {
        say("The manifest was refused. The reason is in the red banner at the top of the page and below.", true);
        return;
      }
      const {matched, missing, unused} = matchOutputs(outputs, files, found.name);
      const found_issues: string[] = missing.map(name => `Missing from the package: ${name}. Upload it on its own below.`);
      const base = `/api/factory/video/${cid}/${plan.commissionId}/${plan.generation}/blender-file?`;
      let sent = 0;
      for (const {output, file} of matched) {
        say(`Uploading ${output.filename} (${++sent} of ${matched.length})`);
        const result = await fetch(base + new URLSearchParams({handoff: h.id, revision: String(manifest.returnedRevision), asset: output.assetId}), {method: "POST", body: file.blob});
        const data = await result.json().catch(() => ({} as {error?: string; plan?: VideoPlan}));
        if (!result.ok) found_issues.push(`${output.filename} was refused: ${data.error || "upload failed"}`);
        else if (data.plan) update?.(data.plan);
      }
      for (const name of unused) found_issues.push(`${name} is not listed in the manifest, so it was ignored.`);
      setIssues(found_issues);
      if (found_issues.length) say(`Manifest imported. ${matched.length - found_issues.filter(i => i.includes("was refused")).length} of ${outputs.length} files uploaded. Check the warnings below.`, true);
      else say(`Package imported. Manifest and all ${matched.length} files uploaded. Review the changes, then approve.`);
    } catch (e) {say((e as Error).message, true);}
    finally {setWorking(false);}
  }
  async function upload(handoff: BlenderHandoff, r: BlenderReturn, id: string, file?: File) {
    if (!file) return;
    setWorking(true);
    say("");
    setIssues([]);
    try {
      const result = await fetch(blenderFileUrl(cid, plan, handoff, r, id), {method: "POST", body: file});
      const data = await result.json();
      if (!result.ok) throw Error(data.error || "Upload failed");
      update?.(data.plan);
    } catch (e) {say((e as Error).message, true);}
    finally {setWorking(false);}
  }
  const action = (name: string, extra?: Record<string, unknown>) => void save(name, {id: h?.id, ...extra});
  const r = h?.returns.at(-1);
  const [notes, setNotes] = useState("");
  const [assessment, setAssessment] = useState("");
  const [endingFile, setEndingFile] = useState<File>();
  const technical = clip ? p?.technicalClips?.[String(clip)] : p?.technical;
  const videoReview = h?.videoReviews?.find(item => item.id === h.approvedVideoReviewId && item.technicalRevision === technical?.revision);
  async function approveEnding() {
    if (!h || !technical?.accepted || !endingFile) return;
    setWorking(true);
    say("");
    setIssues([]);
    try {
      const result = await fetch(endingFrameUrl(cid, plan, h, {technicalRevision: technical.revision}),
        {method: "POST", body: endingFile, headers: {"x-port67-continuity": encodeURIComponent(assessment)}});
      const data = await result.json();
      if (!result.ok) throw Error(data.error || "Ending frame approval failed");
      update?.(data.plan);
      setEndingFile(undefined);
      setAssessment("");
    } catch (e) {say((e as Error).message, true);}
    finally {setWorking(false);}
  }

  const [reviewed, setReviewed] = useState("");
  const reviewKey = r ? h?.id + ":" + r.manifest.returnedRevision : "";
  return <section className="f-panel w-stack" aria-label="Blender spatial control">
    <h3>Blender spatial control</h3>
    {b?.enabled && (() => {const step = blenderStep(h?.status); return <div data-testid="blender-next" className="f-stepper">
      <ol aria-label="Blender steps">{STEPS.map((name, i) => <li key={name} className={i < step.at ? "done" : i === step.at ? "now" : ""} aria-current={i === step.at ? "step" : undefined}><span>{i + 1}</span>{name}</li>)}</ol>
      <p><strong>{step.text}</strong></p>
    </div>;})()}
    {(message || error || !!issues.length) && <div ref={alertRef} className={"f-toast w-error " + (bad || error ? "error" : "f-toast-ok")} role={bad || error ? "alert" : "status"} tabIndex={-1}>
      <div>
        {error && <p><strong>Problem:</strong> {error}</p>}
        {message && <p>{message}</p>}
        {!!issues.length && <ul>{issues.map(item => <li key={item}>{item}</li>)}</ul>}
      </div>
    </div>}
    <label><input type="checkbox" checked={!!b?.enabled} disabled={locked} onChange={e => void save("blender-toggle", {enabled: e.target.checked})}/> Enable Blender</label>
    {!!pending.length && <div className="f-callout">
      <strong>Blender handoff awaiting reconciliation</strong>
      <p>Outstanding {pending.map(item => item.clip ? `clip ${item.clip} (${item.status})` : item.status).join(", ")}.</p>
      <p>Finished working in Claude and Blender? Paste <code>{FINALISE}</code> into Claude to prepare the return package. When pausing, use <code>{CHECKPOINT}</code>.</p>
      <div className="w-actions">
        <button type="button" className="f-button" onClick={() => void copy(FINALISE)}>Copy finalisation command</button>
        <button type="button" className="f-button" onClick={() => void copy(CHECKPOINT)}>Copy checkpoint command</button>
      </div>
    </div>}
    {b?.enabled && <>
      {count > 0 && <label className="f-field">Blender clip<select value={clip} disabled={locked} onChange={e => {setChosen(Number(e.target.value)); setNotes(""); setEndingFile(undefined); setAssessment("");}}>
        {Array.from({length: count}, (_, n) => <option key={n} value={n + 1}>Clip {n + 1} · {n * length}–{(n + 1) * length}s</option>)}
      </select></label>}
      <p>{length || p?.duration} seconds · {p?.aspectRatio}</p>
      <label className="f-field">Mode<select value={settings.mode} disabled={locked} onChange={e => setSettings({...settings, mode: e.target.value as BlenderSettings["mode"]})}>
        <option value="frames">Reference frames only</option><option value="animated">Animated blockout and camera</option><option value="advanced">Advanced spatial control</option>
      </select></label>
      <label className="f-field">Frame rate<select value={settings.fps} disabled={locked} onChange={e => setSettings({...settings, fps: Number(e.target.value)})}>{[24,25,30,48,50,60].map(fps => <option key={fps}>{fps}</option>)}</select></label>
      <label className="f-field">Handle seconds per end<input type="number" step="any" min={0} max={5} value={settings.handles} disabled={locked} onChange={e => setSettings({...settings, handles: Number(e.target.value)})}/></label>
      <label className="f-field">Incoming overlap seconds<input type="number" step="any" min={0} max={5} value={settings.overlap} disabled={locked} onChange={e => setSettings({...settings, overlap: Number(e.target.value)})}/></label>
      <label className="f-field">Camera preferences<textarea value={settings.camera} disabled={locked} maxLength={1000} onChange={e => setSettings({...settings, camera: e.target.value})}/></label>
      <label className="f-field">Continuity and scene reuse<textarea value={settings.continuity} disabled={locked} maxLength={1000} onChange={e => setSettings({...settings, continuity: e.target.value})}/></label>
      {clip > 1 && <label><input type="checkbox" checked={!!settings.requireGeneratedEnding} disabled={locked} onChange={e => setSettings({...settings, requireGeneratedEnding: e.target.checked})}/> Require the preceding generated clip’s accepted ending frame</label>}
      {clip > 1 && <label><input type="checkbox" checked={!!settings.requirePrevious} disabled={locked} onChange={e => setSettings({...settings, requirePrevious: e.target.checked})}/> Require the preceding clip’s approved Blender closing state</label>}
      <label><input type="checkbox" checked={settings.depth} disabled={locked} onChange={e => setSettings({...settings, depth: e.target.checked})}/> Export depth pass</label>
      <label><input type="checkbox" checked={settings.mask} disabled={locked} onChange={e => setSettings({...settings, mask: e.target.checked})}/> Export object mask</label>
      <button type="button" className="f-button secondary" disabled={locked} onClick={() => void browseReuse()}>Browse reusable Blender assets</button>
      {reuseList && (reuseList.length ? <fieldset className="w-stack"><legend>Include approved reusable assets</legend>{reuseList.map(asset => {
        const key = asset.handoffId + ":" + asset.assetId;
        const query = new URLSearchParams({handoff: asset.handoffId, revision: String(asset.returnedRevision), asset: asset.outputAssetId});
        const url = `/api/factory/video/${cid}/${asset.projectId}/${asset.generation}/blender-file?${query}`;
        return <div key={key}><label><input type="checkbox" checked={reuse.includes(key)} disabled={locked} onChange={e =>
          setReuse(list => e.target.checked ? [...list, key] : list.filter(id => id !== key))}/> {asset.name} · {asset.kind} · {asset.purpose}</label>{" "}
          <a href={url}>Download {asset.filename}</a></div>;
      })}</fieldset> : <p>No approved reusable Blender assets are available for this project.</p>)}
      <button type="button" className="f-button" disabled={locked || !p?.beats?.accepted} onClick={() => void save("blender-generate", {clip, reuse, settings: {...settings, requirePrevious: clip > 1 && settings.requirePrevious === true, requireGeneratedEnding: clip > 1 && settings.requireGeneratedEnding === true}})}>{h ? "Generate new Claude prompt revision" : "Generate Claude prompt"}</button>
      {h && h.status !== "abandoned" && <>
        <p>Handoff status: {h.status}</p>
        <PromptPreview prompt={h.prompt}/>
        <div className="w-actions">
          <button type="button" className="f-button" disabled={locked} onClick={() => void exportPrompt("copy")}>Copy complete Claude prompt</button>
          <button type="button" className="f-button secondary" disabled={locked} onClick={() => void exportPrompt("download")}>Download Claude prompt</button>
        </div>
        <details><summary>Required return package</summary><p>Manifest with revised prompt, ShotSpec, change log, dependencies, continuity state and resume notes. Files: {requiredOutputs(h.settings).join(", ")}.</p></details>
        {["exported", "in-progress", "checkpoint", "received"].includes(h.status) && <>
          <label className="f-field">Import return package (zip, or manifest and files together)<input type="file" multiple accept=".zip,.json,.blend,.py,.png,.jpg,.jpeg,.webp,.mp4" disabled={locked} onChange={e => {void importPackage(Array.from(e.target.files ?? [])); e.target.value = "";}}/></label>
          <label className="f-field">Import return manifest<input type="file" accept=".json" disabled={locked} onChange={e => {void importPackage(Array.from(e.target.files ?? []).slice(0, 1)); e.target.value = "";}}/></label>
          <p className="f-small">Partial return? List only the files you have in the manifest. Import a higher revision when you finish.</p>
        </>}
        {["exported", "checkpoint"].includes(h.status) && <button type="button" className="f-button" disabled={locked} onClick={() => action("blender-start")}>{h.status === "checkpoint" ? "Resume external work" : "Mark external work in progress"}</button>}
        {["exported", "in-progress", "checkpoint"].includes(h.status) && <>
          {h.checkpoint && <p className="whitespace-pre-wrap">{h.checkpoint}</p>}
          <label className="f-field">Checkpoint resume notes<textarea value={notes} onChange={e => setNotes(e.target.value)} maxLength={3000} disabled={locked}/></label>
          <button type="button" className="f-button" disabled={locked || !notes.trim()} onClick={() => action("blender-checkpoint", {notes})}>Record checkpoint</button>
        </>}
        {r && <section className="w-stack" aria-label="Production reconciliation">
          <h4>Production reconciliation · return {r.manifest.returnedRevision}</h4>
          {missingFiles(h, r).length > 0 && <ul>{missingFiles(h, r).map(problem => <li key={problem}>{problem}</li>)}</ul>}
          <DependencyLinks key={reviewKey} r={r} images={images} cid={cid} editable={h.status === "received"} locked={locked}
            onResolve={(dependencyId, choice) => action("blender-resolve", {revision: r.manifest.returnedRevision, dependencyId,
              ...(choice === "not-used" ? {notUsed: true} : {imageId: choice})})}/>
          <dl>{shotChanges(h.original, r.manifest.shot).map(change => <div key={change.field}>
            <dt><strong>{change.field}</strong></dt><dd>Original: {change.before}</dd><dd>Returned: {change.after}</dd><dd>Review: {change.review}</dd>
          </div>)}</dl>
          <details><summary>Original director beat</summary><pre className="whitespace-pre-wrap">{String(h.source.current)}</pre></details>
          <details><summary>Returned beat timing</summary><ul>{r.manifest.beats.map(beat => <li key={beat.startFrame}>{beat.startSeconds}–{beat.endSeconds}s · frames {beat.startFrame}–{beat.endFrame} · {beat.subjectAction} · {beat.cameraAction}</li>)}</ul></details>
          <p>Opening: {r.manifest.continuity.opening}</p><p>Closing: {r.manifest.continuity.closing}</p><p>Next shot: {r.manifest.continuity.next}</p>
          <details><summary>Revised prompt and change log</summary><pre className="whitespace-pre-wrap">{r.manifest.revisedPrompt}</pre><pre className="whitespace-pre-wrap">{r.manifest.changeLog}</pre></details>
          {r.manifest.outputs.map(o => Object.hasOwn(r.files, o.assetId) ? <a key={o.assetId} href={blenderFileUrl(cid, plan, h, r, o.assetId)}>{o.filename}</a> :
            <label key={o.assetId} className="f-field">Upload {o.filename}<input type="file" accept={'.' + o.filename.split(".").at(-1)} disabled={locked} onChange={e => void upload(h, r, o.assetId, e.target.files?.[0])}/></label>)}
          {h.status === "received" && <>
            <label><input type="checkbox" checked={reviewed === reviewKey} onChange={e => setReviewed(e.target.checked ? reviewKey : "")}/> I reviewed the continuity impact on adjoining shots</label>
            <button type="button" className="f-button" disabled={locked || reviewed !== reviewKey || !!missingPackage(h, r).length} onClick={() => action("blender-approve", {revision: r.manifest.returnedRevision, continuityReviewed: true})}>Approve reconciliation</button>
          </>}
          {h.status === "approved" && !!r.manifest.assets?.length && <label><input type="checkbox" checked={!!h.reuseWithinCustomer}
            disabled={locked} onChange={e => action("blender-share-assets", {enabled: e.target.checked})}/> Allow these assets in other projects for this customer</label>}
          {technical?.accepted && technical.blenderHandoffId === h.id && <details>
            <summary>Review generated clip continuity</summary>
            {videoReview && <p className="f-callout">Generated clip ending approved. <a href={endingFrameUrl(cid, plan, h, {review: videoReview.id})}>Download accepted ending frame</a></p>}
            <label className="f-field">Ending state assessment<textarea maxLength={2000} value={assessment} disabled={locked} onChange={e => setAssessment(e.target.value)} placeholder="Camera, subjects, motion, lighting, objects and environment at the ending frame"/></label>
            <label className="f-field">Actual generated ending frame<input key={videoReview?.id ?? "pending"} type="file" accept="image/png,image/jpeg,image/webp" disabled={locked} onChange={e => setEndingFile(e.target.files?.[0])}/></label>
            <button type="button" className="f-button" disabled={locked || !assessment.trim() || !endingFile} onClick={() => void approveEnding()}>Approve generated ending frame</button>
          </details>}
          {h.status === "approved" && <details><summary>Video model support</summary>
            {Object.entries(blenderCapabilities).map(([name, capability]) => <p key={name}>{name}: text and ordered images · {capability.seconds} · {capability.ratios}. Attachment limits apply.</p>)}
            <p>Ordered stills provide spatial guidance. Dedicated endpoints, blockout video, extension, depth and masks are unavailable in the current export adapters.</p>
          </details>}
        </section>}
        {h.status !== "approved" && <button type="button" className="f-button secondary" disabled={locked} onClick={() => action("blender-abandon")}>Abandon handoff</button>}
      </>}
    </>}
    {!!b?.history.length && <details><summary>Blender revision history</summary>{[...b.history].reverse().map(item => <details key={item.id}>
      <summary>{item.createdAt} · {item.clip ? `Clip ${item.clip}` : "Full plan"} · {item.status}</summary>
      <details><summary>View original prompt</summary><pre className="whitespace-pre-wrap">{item.prompt}</pre></details>
      {item.status !== "generated" && <button type="button" className="f-button secondary" onClick={() => downloadText(`blender-${item.id}.md`, item.prompt)}>Download original prompt</button>}
      {item.videoReviews?.map(review => <p key={review.id}><a href={endingFrameUrl(cid, plan, item, {review: review.id})}>Download generated ending frame reviewed {review.reviewedAt}</a></p>)}
      {item.returns.map(version => <div key={version.manifest.returnedRevision}><button type="button" className="f-button secondary" onClick={() => downloadText(`return-${version.manifest.returnedRevision}.json`, JSON.stringify(version.manifest, null, 2))}>Download return revision {version.manifest.returnedRevision}</button>
        {version.manifest.outputs.filter(o => Object.hasOwn(version.files, o.assetId)).map(o => <p key={o.assetId}><a href={blenderFileUrl(cid, plan, item, version, o.assetId)}>{o.filename}</a></p>)}</div>)}
    </details>)}</details>}
  </section>;
}
