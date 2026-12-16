"use client";
import { downloadAssets, downloadText, saveBlob } from "./asset-downloads";
import { parseClips, pipelineClipLength } from "@/lib/factory/video-segments";
import { ProductionSettings, validSettings, type ClipChoice } from "./ProductionSettings";
import { alias, attachmentBudget, maxAttachments } from "@/lib/factory/attachments";
import { matchBeatAssets } from "@/lib/factory/video-images";
import { CREATIVE_SKILLS, TECHNICAL_SKILL_SLOTS } from "@/lib/factory/creative-skills";
import { VIDEO_SKILLS } from "@/lib/factory/video-prompt-skills";
import { VideoAgentPicker, savedTarget } from "./VideoAgentPicker";
import { BlenderProduction, approvedFrames, blenderBlocked, spatialReferenceReport } from "./BlenderProduction";
import { ClipTechnical } from "./ClipTechnical";
import { AllOutputs } from "./AllOutputs";
import { WorkspaceTabs } from "./WorkspaceTabs";
import { useState } from "react";
import { CheckCircle2, ChevronDown, Copy, Lock, Sparkles } from "lucide-react";
import type { PipelineStage, PipelineEntry, VideoPlan, VideoTarget } from "@/lib/factory/model";
import { AgentPopout } from "./AgentPopout";
import type { LibraryImage } from "./ImageLibrary";
import { Field } from "./shared";

const STAGES = [
  { id: "info", title: "Project information", button: "Generate project info", slot: "synthesis:video-project-info", description: "Consolidate brand context, commission brief, audience psychology and creative seed and assets." },
  { id: "story", title: "Story Bible", button: "Generate Story Bible", slot: "synthesis:video-story-bible", description: "Create and approve persistent narrative canon. Mark unknown facts rather than inventing them." },
  { id: "scene", title: "Scene Craft", button: "Generate scene plate plan", slot: "synthesis:video-scene-craft", description: "Prepare scene plate prompts and reference requirements. This stage does not render images." },
  { id: "voice", title: "Voice Sheet", button: "Generate voice reference plan", slot: "synthesis:video-voice-sheet", description: "Prepare voice design, character intake and speaking reference steps. Package a rights-cleared recording for the external video tool." },
  { id: "beats", title: "Director's beat script", button: "Generate director's beat script", slot: "synthesis:video-director-beats", description: "Develop timed cinematic beats from the accepted project information." },
  { id: "technical", title: "Technical generation prompt", button: "Generate technical prompt", slot: "synthesis:video-technical", description: "Select a video target and its prompting skill. Convert the accepted beats and selected references into model-ready prompts." },
] as const;
type Save = (action: string, data: Record<string, unknown>) => Promise<boolean>;
function Output({ entry, busy, onAccept, allowAccept, segmentedDuration, clipLength = 5, stage }: { entry: PipelineEntry; busy: boolean; onAccept: (text: string) => void; allowAccept: boolean; segmentedDuration?:number; clipLength?:number; stage:PipelineStage }) {
  const [text, setText] = useState(entry.text);
  const [copied, setCopied] = useState(false);
  let clips:ReturnType<typeof parseClips>=[];let clipError="";if(segmentedDuration&&(stage==="beats"||stage==="technical")){try{clips=parseClips(text,segmentedDuration,clipLength);}catch(e){clipError=(e as Error).message;}}
  return <div className="w-stack"><Field label="Generated output"><textarea rows={18} maxLength={24000} value={text} disabled={busy} onChange={e => setText(e.target.value)} /></Field><div className="w-actions"><button type="button" className="f-button" disabled={busy || !allowAccept || !text.trim() || !!clipError} onClick={() => onAccept(text)}>Save and accept</button><button type="button" className="f-button secondary" onClick={async () => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); } }}><Copy size={14} /> {copied ? "Copied" : "Copy output"}</button><button type="button" className="f-button secondary" onClick={()=>downloadText(stage+".txt",text)}>Download output</button></div>{clipError&&<p role="alert">{clipError}</p>}{clips.map(clip=><details key={clip.index} className="f-panel"><summary>Clip {clip.index} · {clip.start}–{clip.end}s</summary><pre className="whitespace-pre-wrap">{clip.text}</pre><div className="w-actions"><button type="button" className="f-button secondary" onClick={()=>void navigator.clipboard.writeText(clip.text)}>Copy clip</button><button type="button" className="f-button secondary" onClick={()=>downloadText(stage+"-"+String(clip.index).padStart(2,"0")+".txt",clip.text)}>Download clip</button></div></details>)}<p className="f-small">{entry.model} · {entry.accepted ? "Accepted" : "Draft — review before proceeding"} · {text.length.toLocaleString()} characters</p></div>;
}
function CreativeDraft({ entry, images, busy, onDraft, onGenerate }: {
  entry?: PipelineEntry;
  images: LibraryImage[];
  busy: boolean;
  onDraft: (text: string, ids: string[]) => void;
  onGenerate: (ids: string[]) => void;
}) {
  const [text, setText] = useState(entry?.text ?? "");
  const [ids, setIds] = useState(entry?.assetIds ?? []);
  return <div className="w-stack">
    {images.length > 0 && <fieldset className="w-stack">
      <legend>Project image references for this draft</legend>
      {images.map(image => <label key={image.id}>
        <input type="checkbox" checked={ids.includes(image.id)} disabled={busy}
          onChange={e => setIds(old => e.target.checked ? [...old, image.id] : old.filter(id => id !== image.id))}/>
        {image.title || image.name}
      </label>)}
    </fieldset>}
    <Field label="Producer draft"><textarea rows={6} maxLength={24000} value={text} disabled={busy} onChange={e => setText(e.target.value)}/></Field>
    <div className="w-actions">
      <button type="button" className="f-button" disabled={busy || !text.trim()} onClick={() => onDraft(text, ids)}>Save producer draft</button>
      <button type="button" className="f-button" disabled={busy} onClick={() => onGenerate(ids)}>Draft with AI</button>
    </div>
  </div>;
}
function VoiceReference({cid, plan}: {cid: string; plan: VideoPlan}) {
  const path = [cid, plan.commissionId, plan.generation].map(encodeURIComponent).join("/");
  const url = "/api/factory/video/" + path + "/voice-reference";
  const [saved, setSaved] = useState(plan.voiceReference?.revision === plan.pipeline?.voice?.revision && !!plan.voiceReference);
  const [recording, setRecording] = useState<File>();
  const [rights, setRights] = useState(false);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  async function download() {
    if (!recording || !rights) return;
    setWorking(true);
    setMessage("");
    try {
      const response = await fetch(url + "?rights=confirmed", {
        method: "POST", body: recording, headers: {"content-type": "audio/wav"}, cache: "no-store",
      });
      if (!response.ok) throw new Error((await response.json()).error || "Voice packaging failed");
      const filename = /filename="(voice-reference-\d+s\.mp4)"/.exec(response.headers.get("content-disposition") || "")?.[1];
      saveBlob(filename || "voice-reference.mp4", await response.blob());
      setSaved(true);
      setMessage("Saved to this project. Video download requested.");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setWorking(false);
    }
  }
  return <fieldset className="w-stack" disabled={working}>
    <legend>Project voice reference</legend>
    {saved && <div className="w-actions">
      <a className="f-button secondary" href={url + "?format=wav"}>Download saved WAV</a>
      <a className="f-button secondary" href={url}>Download saved MP4</a>
    </div>}
    <Field label="16-bit PCM WAV recording"><input type="file" accept=".wav,audio/wav"
      onChange={event => { setRecording(event.target.files?.[0]); setRights(false); }}/></Field>
    <label><input type="checkbox" checked={rights} onChange={event => setRights(event.target.checked)}/>
      I have permission to use this recording.</label>
    <button type="button" className="f-button" disabled={!recording || !rights || working}
      onClick={() => void download()}>{working ? "Packaging…" : saved ? "Replace saved voice reference" : "Save and download voice reference"}</button>
    {message && <p role="status">{message}</p>}
  </fieldset>;
}
export function VideoPipelineSection({ plan, cid, images, busy, onSave, onClipSave, onPlanUpdate, error }: { error?: string; plan: VideoPlan | null; cid: string; images: LibraryImage[]; busy: boolean; onSave: Save; onClipSave:(payload:Record<string,unknown>)=>Promise<VideoPlan|undefined>; onPlanUpdate?: (plan: VideoPlan) => void }) {
  const p = plan?.pipeline;
  const [open, setOpen] = useState<PipelineStage>(plan?.blender?.history.some(h => ["exported", "in-progress", "checkpoint", "received"].includes(h.status)) ? "technical" : !p?.info?.accepted ? "info" : !p.beats?.accepted ? "beats" : "technical");
  const [duration, setDuration] = useState(p?.duration ?? (plan?.script?.shots.reduce((n,s) => n+s.seconds,0) || 15));
  const [clip,setClip]=useState<ClipChoice>(p?pipelineClipLength(p):5);
  const [downloadError,setDownloadError]=useState("");
  const [downloading,setDownloading]=useState(false);
  const [aspectRatio, setAspectRatio] = useState(p?.aspectRatio ?? "16:9");
  const [assetIds, setAssetIds] = useState<string[]>(p?.technical?.assetIds || []);
  const [videoTarget, setVideoTarget] = useState<VideoTarget | "">(savedTarget(p?.technical?.videoTarget));
  const [running, setRunning] = useState<PipelineStage | null>(null);
  const selection = images.filter(i => assetIds.includes(i.id)).map(i => i.id);
  const referenceReport = spatialReferenceReport(plan, 0, videoTarget, selection.length);
  const selectedChanged = JSON.stringify(p?.technical?.assetIds || []) !== JSON.stringify(selection);
  const targetChanged = !!p?.technical && (!videoTarget || p.technical.videoTarget !== videoTarget || !p.technical.skillVersion?.startsWith(VIDEO_SKILLS[videoTarget].version));
  const settingsChanged = !!p && (p.duration !== duration || p.aspectRatio !== aspectRatio || pipelineClipLength(p)!==clip);
  const ready = !!plan?.script;
  const creativeStarted=!!(p?.story||p?.scene||p?.voice);
  const creativeComplete=!!(p?.story?.accepted&&p.scene?.accepted&&p.voice?.accepted);
  async function generate(stage: PipelineStage, references = selection) {
    if(!window.confirm("Generate or regenerate this stage? AI drafting may incur costs. Upstream changes invalidate downstream drafts."))return;
    setRunning(stage);
    try { await onSave("pipeline-generate", { stage, duration, aspectRatio, clipSeconds: clip, assetIds: references, ...(videoTarget ? { videoTarget } : {}) }); } finally { setRunning(null); }
  }
  async function accept(stage: PipelineStage, entry: PipelineEntry, text: string) {
    if (await onSave("pipeline-accept", { stage, revision: entry.revision, text, ...(stage === "technical" ? {assetIds: selection, videoTarget} : {}) })) setOpen(stage === "info" ? "story" : stage==="story"?"scene":stage==="scene"?"voice":stage==="voice"?"beats":"technical");
  }
  const validDuration=validSettings(duration,clip);
  // CHG-0149: warn as soon as the beats name more than 10 assets in a clip (or in the whole video when it is one prompt).
  const beatsBudget=(()=>{ if(!p?.beats) return {message:""}; const len=pipelineClipLength(p);
    try { return attachmentBudget(p.duration,len,len?parseClips(p.beats.text,p.duration,len).map(c=>({index:c.index,start:c.start,end:c.end,count:matchBeatAssets(c.text,images).ids.length})):[{index:1,start:0,end:p.duration,count:matchBeatAssets(p.beats.text,images).ids.length}],videoTarget); }
    catch { return {message:""}; } })();
  const tooMany=selection.length>maxAttachments(videoTarget);
  async function pack(production:boolean){setDownloading(true);setDownloadError("");try{const chosen=selection.map(id=>images.find(i=>i.id===id)!).filter(Boolean);const extras:{name:string;text:string}[]=[];if(production&&p?.technical?.accepted&&p.beats?.accepted){for(const stage of ["beats","technical"] as const){const text=p[stage]!.text;extras.push({name:stage+"/master.txt",text});if(p.segmented)for(const clip of parseClips(text,p.duration,pipelineClipLength(p)))extras.push({name:stage+"/clip-"+String(clip.index).padStart(2,"0")+".txt",text:clip.text});}}if(production&&referenceReport)extras.push({name:"blender-spatial-inputs.txt",text:referenceReport});await downloadAssets(cid,production ? [...chosen, ...approvedFrames(cid, plan, 0, videoTarget, chosen.length)] : chosen,production?"video-production":"selected-references",extras,true,production?savedTarget(p?.technical?.videoTarget):videoTarget);}catch(e){setDownloadError((e as Error).message);}finally{setDownloading(false);}}
  async function exportCreative(stage: "scene" | "voice", entry: PipelineEntry) {
    setDownloading(true);
    setDownloadError("");
    try {
      const references = (entry.assetIds || []).map(id => {
        const image = images.find(asset => asset.id === id);
        if (!image) throw new Error("A saved reference is missing. Revise and approve the plan again.");
        return image;
      });
      await downloadAssets(cid, references, stage + "-references", [{name: stage + "-plan.txt", text: entry.text}]);
    } catch (error) {
      setDownloadError((error as Error).message);
    } finally {
      setDownloading(false);
    }
  }
  return <div className="w-stack w-pipeline">
    {!ready && <p className="f-callout">Save a script in Scripting first.</p>}
    <WorkspaceTabs label="Production stages" active={open} onChange={id=>setOpen(id as PipelineStage)} disabled={busy} tabs={STAGES.map((s, i) => {
      const entry = p?.[s.id];
      const creative = s.id === "story" || s.id === "scene" || s.id === "voice";
      const clipEntries=Object.values(p?.technicalClips||{});
      const clipTotal=p?.segmented?Math.ceil(p.duration/pipelineClipLength(p)):0;
      const clipAccepted=clipEntries.filter(x=>x.accepted).length;
      const clipStage=s.id==="technical"&&!!p?.segmented;
      const complete=clipStage?clipTotal>0&&clipAccepted===clipTotal:!!entry?.accepted;
      const status=clipStage?`${clipEntries.length}/${clipTotal} drafted · ${clipAccepted} accepted`:entry?.accepted?"Accepted":entry?"Draft":"Not started";
      const unlocked = ready && (s.id === "info" || (!!p?.info?.accepted && !settingsChanged && (s.id==="story" || (s.id==="scene"&&!!p.story?.accepted) || (s.id==="voice"&&!!p.scene?.accepted&&!!p.story?.accepted) || (s.id==="beats"&&(!creativeStarted||creativeComplete)) || (s.id==="technical"&&!!p.beats?.accepted&&(!creativeStarted||creativeComplete)))));
      return {id:s.id,label:s.title,description:!unlocked?"Locked":status,icon:!unlocked?<Lock size={17}/>:complete?<CheckCircle2 size={17}/>:undefined,content:<section key={s.id} className="f-panel w-pipeline-stage">
        {i===0 && <p className="f-small w-pipeline-section">Project information</p>}
        <button type="button" className="w-pipeline-heading" aria-expanded={open === s.id} disabled={!unlocked || busy} onClick={() => setOpen(s.id)}><span><span className="f-small">Stage {i+1}</span><strong>{s.title}</strong></span><span className="w-pipeline-status">{!unlocked ? <><Lock size={16}/> Locked</> : complete ? <><CheckCircle2 size={16}/> {status}</> : status}<ChevronDown size={18}/></span></button>
        {s.id === "technical" && plan && (unlocked || plan.blender?.history.length) ? <BlenderProduction plan={plan} cid={cid} disabled={busy} save={onSave} update={onPlanUpdate} error={error} images={images}/> : null}
        {!unlocked&&<p className="f-callout">Complete and accept the preceding stage before continuing.</p>}{unlocked && <div className="w-stack w-pipeline-body">
          <p className="f-small">{s.description}</p>{(s.id==="story"||s.id==="scene"||s.id==="voice")&&<p className="f-small">Skill: {CREATIVE_SKILLS[s.id].name} · {CREATIVE_SKILLS[s.id].version}</p>}{s.id==="beats"&&!creativeStarted&&<p className="f-callout">Legacy workflow: creative plans not started. Use Story Bible to adopt the new workflow; starting it invalidates downstream drafts.</p>}{!clipStage&&<AgentPopout slot={s.slot}/>}
          {s.id === "info" && <ProductionSettings duration={duration} clip={clip} aspectRatio={aspectRatio} disabled={busy} onDuration={setDuration} onClip={setClip} onRatio={setAspectRatio}/>}
          {s.id === "technical" && p?.segmented && p.beats?.accepted && <ClipTechnical key={p.beats.revision} pipeline={p} plan={plan} cid={cid} images={images} busy={busy} onSave={onClipSave}/>}
          {creative && <CreativeDraft key={entry?.revision || s.id} entry={entry} images={s.id === "story" ? [] : images}
            busy={busy || !!running || !validDuration}
            onDraft={(text, assetIds) => void onSave("pipeline-draft", {stage: s.id, text, assetIds})}
            onGenerate={ids => void generate(s.id, ids)}/>}
          {(s.id === "scene" || s.id === "voice") && entry?.accepted && <>
            <button type="button" className="f-button secondary" disabled={downloading || busy}
              onClick={() => void exportCreative(s.id, entry)}>Download approved plan and references ZIP</button>
            {downloadError && <p role="alert">{downloadError}</p>}
          </>}
          {s.id === "voice" && entry?.accepted && plan && <VoiceReference key={entry.revision} cid={cid} plan={plan}/>}
          {clipStage && <AgentPopout slot={s.slot}/>}
          {s.id === "technical" && !clipStage && <VideoAgentPicker value={videoTarget} disabled={busy} onChange={setVideoTarget}/>}
          {s.id === "technical" && !clipStage && referenceReport && <p className="f-callout">{referenceReport}</p>}
          {s.id === "technical" && !clipStage && videoTarget && <AgentPopout key={videoTarget} slot={TECHNICAL_SKILL_SLOTS[videoTarget]}/>}
          {s.id === "technical" && !p?.segmented && <div className="w-stack">{targetChanged && videoTarget && <p className="f-callout">Video production agent changed. Regenerate before accepting.</p>}<h4>Select project assets</h4><p className="f-small">Select all relevant references, at most {maxAttachments(videoTarget)}. Only selected references may appear in the technical prompt. Numbering follows selection order: the prompt calls them {alias(1,videoTarget)}, {alias(2,videoTarget)} and so on{videoTarget==="seedance-2.5"?" (Seedance format)":videoTarget==="happywan"?" (HappyWan format)":""}, the ZIP names the files to match, and you upload them to the video tool in that order. {selection.length} selected.</p>{tooMany&&<p className="f-callout" role="alert">{attachmentBudget(p?.duration??duration,0,[{index:1,start:0,end:p?.duration??duration,count:selection.length}],videoTarget).message}</p>}{images.length === 0 && <p className="f-small">No project images uploaded yet. You can generate without image references.</p>}<div className="w-pipeline-assets">{images.map(i => <label className="w-pipeline-asset" key={i.id}><input type="checkbox" checked={selection.includes(i.id)} disabled={busy} onChange={e => setAssetIds(old => e.target.checked ? [...old,i.id] : old.filter(id => id !== i.id))}/>{/* eslint-disable-next-line @next/next/no-img-element */}<img loading="lazy" src={`/api/factory/video-images/${cid}/${i.commissionId}/file/${i.id}`} alt={i.title || i.name}/><span><strong>{i.title || i.name}</strong><small>{i.category || "Uncategorised"} · @{i.name}{selection.includes(i.id) ? " → "+alias(selection.indexOf(i.id)+1,videoTarget) : ""}</small></span></label>)}</div><div className="w-actions"><button type="button" className="f-button secondary" disabled={downloading||!selection.length} onClick={()=>void pack(false)}>Download selected references ZIP</button><button type="button" className="f-button secondary" disabled={downloading||!p?.technical?.accepted||!p.beats?.accepted||selectedChanged||targetChanged||settingsChanged} onClick={()=>void pack(true)}>Download production package ZIP</button></div>{downloadError&&<p role="alert">{downloadError}</p>}{selectedChanged && entry && <p className="f-callout">Asset selection changed. Regenerate before accepting.</p>}</div>}
          {s.id === "beats" && beatsBudget.message && <p className="f-callout" role="alert">{beatsBudget.message}</p>}
          {settingsChanged && s.id === "info" && <p className="f-callout">Production settings changed. Regenerate project information before continuing.</p>}
          {!creative&&!(s.id==="technical"&&p?.segmented)&&<div><button type="button" className="f-button" disabled={busy || !!running || !validDuration || (s.id==="technical" && (!videoTarget || tooMany || blenderBlocked(plan, 0)))} onClick={() => void generate(s.id)}><Sparkles size={15}/> {running === s.id ? "Generating…" : entry ? "Regenerate " + s.title.toLowerCase() : s.button}</button></div>}
          {entry && !(s.id==="technical"&&p?.segmented) && <Output key={entry.revision} entry={entry} stage={s.id} segmentedDuration={p?.segmented?p.duration:undefined} clipLength={pipelineClipLength(p)||5} busy={busy} allowAccept={!settingsChanged && !(s.id === "technical" && (selectedChanged || targetChanged))} onAccept={text => void accept(s.id,entry,text)}/>}
          {s.id === "technical" && plan && <AllOutputs plan={plan} cid={cid} images={images} busy={busy}/>}
        </div>}
      </section>};
    })}/>
  </div>;
}
