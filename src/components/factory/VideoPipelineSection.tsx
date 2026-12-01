"use client";
import { downloadAssets, downloadText, saveBlob } from "./asset-downloads";
import { clipRanges, parseClips } from "@/lib/factory/video-segments";
import { CREATIVE_SKILLS, TECHNICAL_SKILL_SLOTS } from "@/lib/factory/creative-skills";
import { VIDEO_SKILLS, videoTargetOf } from "@/lib/factory/video-prompt-skills";
import { ClipTechnical } from "./ClipTechnical";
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
function Output({ entry, busy, onAccept, allowAccept, segmentedDuration, stage }: { entry: PipelineEntry; busy: boolean; onAccept: (text: string) => void; allowAccept: boolean; segmentedDuration?:number; stage:PipelineStage }) {
  const [text, setText] = useState(entry.text);
  const [copied, setCopied] = useState(false);
  let clips:ReturnType<typeof parseClips>=[];let clipError="";if(segmentedDuration&&(stage==="beats"||stage==="technical")){try{clips=parseClips(text,segmentedDuration);}catch(e){clipError=(e as Error).message;}}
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
export function VideoPipelineSection({ plan, cid, images, busy, onSave, onClipSave }: { plan: VideoPlan | null; cid: string; images: LibraryImage[]; busy: boolean; onSave: Save; onClipSave:(payload:Record<string,unknown>)=>Promise<VideoPlan|undefined> }) {
  const p = plan?.pipeline;
  const [open, setOpen] = useState<PipelineStage>(!p?.info?.accepted ? "info" : !p.beats?.accepted ? "beats" : "technical");
  const [duration, setDuration] = useState(p?.duration ?? (plan?.script?.shots.reduce((n,s) => n+s.seconds,0) || 15));
  const [segmented,setSegmented]=useState(p?!!p.segmented:true);
  const [downloadError,setDownloadError]=useState("");
  const [downloading,setDownloading]=useState(false);
  const [aspectRatio, setAspectRatio] = useState(p?.aspectRatio ?? "16:9");
  const [assetIds, setAssetIds] = useState<string[]>(p?.technical?.assetIds || []);
  const [videoTarget, setVideoTarget] = useState<VideoTarget>(videoTargetOf(p?.technical?.videoTarget));
  const [running, setRunning] = useState<PipelineStage | null>(null);
  const selection = images.filter(i => assetIds.includes(i.id)).map(i => i.id);
  const selectedChanged = JSON.stringify(p?.technical?.assetIds || []) !== JSON.stringify(selection);
  const targetChanged = !!p?.technical && (p.technical.videoTarget !== videoTarget || !p.technical.skillVersion?.startsWith(VIDEO_SKILLS[videoTarget].version));
  const settingsChanged = !!p && (p.duration !== duration || p.aspectRatio !== aspectRatio || !!p.segmented!==segmented);
  const ready = !!plan?.script;
  const creativeStarted=!!(p?.story||p?.scene||p?.voice);
  const creativeComplete=!!(p?.story?.accepted&&p.scene?.accepted&&p.voice?.accepted);
  async function generate(stage: PipelineStage, references = selection) {
    if(!window.confirm("Generate or regenerate this stage? AI drafting may incur costs. Upstream changes invalidate downstream drafts."))return;
    setRunning(stage);
    try { await onSave("pipeline-generate", { stage, duration, aspectRatio, segmented, assetIds: references, videoTarget }); } finally { setRunning(null); }
  }
  async function accept(stage: PipelineStage, entry: PipelineEntry, text: string) {
    if (await onSave("pipeline-accept", { stage, revision: entry.revision, text, ...(stage === "technical" ? {assetIds: selection, videoTarget} : {}) })) setOpen(stage === "info" ? "story" : stage==="story"?"scene":stage==="scene"?"voice":stage==="voice"?"beats":"technical");
  }
  const validDuration=Number.isInteger(duration)&&duration>=3&&duration<=120&&(!segmented||(duration>=5&&duration%5===0));
  async function pack(production:boolean){setDownloading(true);setDownloadError("");try{const chosen=selection.map(id=>images.find(i=>i.id===id)!).filter(Boolean);const extras:{name:string;text:string}[]=[];if(production&&p?.technical?.accepted&&p.beats?.accepted){for(const stage of ["beats","technical"] as const){const text=p[stage]!.text;extras.push({name:stage+"/master.txt",text});if(p.segmented)for(const clip of parseClips(text,p.duration))extras.push({name:stage+"/clip-"+String(clip.index).padStart(2,"0")+".txt",text:clip.text});}}await downloadAssets(cid,chosen,production?"video-production":"selected-references",extras,true);}catch(e){setDownloadError((e as Error).message);}finally{setDownloading(false);}}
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
      const clipTotal=p?.segmented?p.duration/5:0;
      const clipAccepted=clipEntries.filter(x=>x.accepted).length;
      const clipStage=s.id==="technical"&&!!p?.segmented;
      const complete=clipStage?clipTotal>0&&clipAccepted===clipTotal:!!entry?.accepted;
      const status=clipStage?`${clipEntries.length}/${clipTotal} drafted · ${clipAccepted} accepted`:entry?.accepted?"Accepted":entry?"Draft":"Not started";
      const unlocked = ready && (s.id === "info" || (!!p?.info?.accepted && !settingsChanged && (s.id==="story" || (s.id==="scene"&&!!p.story?.accepted) || (s.id==="voice"&&!!p.scene?.accepted&&!!p.story?.accepted) || (s.id==="beats"&&(!creativeStarted||creativeComplete)) || (s.id==="technical"&&!!p.beats?.accepted&&(!creativeStarted||creativeComplete)))));
      return {id:s.id,label:s.title,description:!unlocked?"Locked":status,icon:!unlocked?<Lock size={17}/>:complete?<CheckCircle2 size={17}/>:undefined,content:<section key={s.id} className="f-panel w-pipeline-stage">
        {i===0 && <p className="f-small w-pipeline-section">Project information</p>}
        <button type="button" className="w-pipeline-heading" aria-expanded={open === s.id} disabled={!unlocked || busy} onClick={() => setOpen(s.id)}><span><span className="f-small">Stage {i+1}</span><strong>{s.title}</strong></span><span className="w-pipeline-status">{!unlocked ? <><Lock size={16}/> Locked</> : complete ? <><CheckCircle2 size={16}/> {status}</> : status}<ChevronDown size={18}/></span></button>
        {!unlocked&&<p className="f-callout">Complete and accept the preceding stage before continuing.</p>}{unlocked && <div className="w-stack w-pipeline-body">
          <p className="f-small">{s.description}</p>{(s.id==="story"||s.id==="scene"||s.id==="voice")&&<p className="f-small">Skill: {CREATIVE_SKILLS[s.id].name} · {CREATIVE_SKILLS[s.id].version}</p>}{s.id==="beats"&&!creativeStarted&&<p className="f-callout">Legacy workflow: creative plans not started. Use Story Bible to adopt the new workflow; starting it invalidates downstream drafts.</p>}{!clipStage&&<AgentPopout slot={s.slot}/>}
          {s.id === "info" && <><label><input type="checkbox" checked={segmented} disabled={busy} onChange={e=>setSegmented(e.target.checked)}/> Generate in five-second clips</label>{segmented&&validDuration&&<p>{clipRanges(duration).map(r=>r.start+"–"+r.end+"s").join(" · ")}</p>}{segmented&&!validDuration&&<p role="alert">Choose a duration divisible by five.</p>}<div className="w-pickers"><Field label="Target duration (seconds)"><input type="number" min={3} max={120} step={1} value={duration} disabled={busy} onChange={e => setDuration(Number(e.target.value))}/></Field><Field label="Aspect ratio"><select value={aspectRatio} disabled={busy} onChange={e => setAspectRatio(e.target.value)}>{["16:9","9:16","1:1","4:5","2.35:1"].map(r => <option key={r}>{r}</option>)}</select></Field></div></>}
          {s.id === "technical" && p?.segmented && p.beats?.accepted && <ClipTechnical key={p.beats.revision} pipeline={p} cid={cid} images={images} busy={busy} onSave={onClipSave}/>}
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
          {s.id === "technical" && !clipStage && <AgentPopout key={videoTarget} slot={TECHNICAL_SKILL_SLOTS[videoTarget]}/>}
          {s.id === "technical" && !p?.segmented && <div className="w-stack"><fieldset className="w-stack"><legend>Select target video model</legend><label><input type="radio" name="video-target" checked={videoTarget==="seedance-2.5"} disabled={busy} onChange={()=>setVideoTarget("seedance-2.5")}/> Seedance 2.5 — Shotcaller V2</label><label><input type="radio" name="video-target" checked={videoTarget==="magi-2"} disabled={busy} onChange={()=>setVideoTarget("magi-2")}/> MAGI-2 — Magicut V1</label></fieldset>{targetChanged && <p className="f-callout">Video target changed. Regenerate before accepting.</p>}<h4>Select project assets</h4><p className="f-small">Select all relevant references. Only selected references may appear in the technical prompt. Attach the actual files separately in the video tool.</p>{images.length === 0 && <p className="f-small">No project images uploaded yet. You can generate without image references.</p>}<div className="w-pipeline-assets">{images.map(i => <label className="w-pipeline-asset" key={i.id}><input type="checkbox" checked={selection.includes(i.id)} disabled={busy} onChange={e => setAssetIds(old => e.target.checked ? [...old,i.id] : old.filter(id => id !== i.id))}/>{/* eslint-disable-next-line @next/next/no-img-element */}<img loading="lazy" src={`/api/factory/video-images/${cid}/${i.commissionId}/file/${i.id}`} alt={i.title || i.name}/><span><strong>{i.title || i.name}</strong><small>{i.category || "Uncategorised"} · @{i.name}{selection.includes(i.id) ? " → @Image"+(selection.indexOf(i.id)+1) : ""}</small></span></label>)}</div><div className="w-actions"><button type="button" className="f-button secondary" disabled={downloading||!selection.length} onClick={()=>void pack(false)}>Download selected references ZIP</button><button type="button" className="f-button secondary" disabled={downloading||!p?.technical?.accepted||!p.beats?.accepted||selectedChanged||targetChanged||settingsChanged} onClick={()=>void pack(true)}>Download production package ZIP</button></div>{downloadError&&<p role="alert">{downloadError}</p>}{selectedChanged && entry && <p className="f-callout">Asset selection changed. Regenerate before accepting.</p>}</div>}
          {settingsChanged && s.id === "info" && <p className="f-callout">Production settings changed. Regenerate project information before continuing.</p>}
          {!creative&&!(s.id==="technical"&&p?.segmented)&&<div><button type="button" className="f-button" disabled={busy || !!running || !validDuration} onClick={() => void generate(s.id)}><Sparkles size={15}/> {running === s.id ? "Generating…" : entry ? "Regenerate " + s.title.toLowerCase() : s.button}</button></div>}
          {entry && !(s.id==="technical"&&p?.segmented) && <Output key={entry.revision} entry={entry} stage={s.id} segmentedDuration={p?.segmented?p.duration:undefined} busy={busy} allowAccept={!settingsChanged && !(s.id === "technical" && (selectedChanged || targetChanged))} onAccept={text => void accept(s.id,entry,text)}/>}
        </div>}
      </section>};
    })}/>
  </div>;
}
