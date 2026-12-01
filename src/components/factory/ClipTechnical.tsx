"use client";
import { AgentPopout } from "./AgentPopout";
import { TECHNICAL_SKILL_SLOTS } from "@/lib/factory/creative-skills";
import { useState } from "react";
import type { VideoPipeline,VideoPlan,VideoTarget } from "@/lib/factory/model";
import { VIDEO_SKILLS, videoTargetOf } from "@/lib/factory/video-prompt-skills";
import { parseClips } from "@/lib/factory/video-segments";
import { matchBeatAssets } from "@/lib/factory/video-images";
import type { LibraryImage } from "./ImageLibrary";
import { assetUrl,downloadAssets,downloadText } from "./asset-downloads";

export function ClipTechnical({pipeline,cid,images,busy,onSave}:{pipeline:VideoPipeline;cid:string;images:LibraryImage[];busy:boolean;onSave:(payload:Record<string,unknown>)=>Promise<VideoPlan|undefined>}){
 const clips=parseClips(pipeline.beats!.text,pipeline.duration);
 const cacheKey="port67-clip:"+cid+":"+pipeline.beats!.revision;
 const [index,setIndex]=useState(()=>{try{const n=Number(sessionStorage.getItem(cacheKey));if(clips.some(c=>c.index===n))return n;}catch{}return clips[0]?.index||0;});
 const initial=pipeline.technicalClips?.[String(index)];
 const [expanded,setExpanded]=useState(index);
 const [target,setTarget]=useState<VideoTarget>(videoTargetOf(initial?.videoTarget));
 const [ids,setIds]=useState<string[]>(()=>initial?.assetIds||matchBeatAssets(clips.find(c=>c.index===index)?.text||"",images).ids);
 const [working,setWorking]=useState(false);
 const [message,setMessage]=useState("");
 const [draft,setDraft]=useState(initial?.text||"");
 const clip=clips.find(c=>c.index===index);
 const entry=pipeline.technicalClips?.[String(index)];
 const matched=matchBeatAssets(clip?.text||"",images);
 const selected=ids.map(id=>images.find(i=>i.id===id)).filter((i):i is LibraryImage=>!!i);
 const changed=!!entry&&(videoTargetOf(entry.videoTarget)!==target||!entry.skillVersion?.startsWith(VIDEO_SKILLS[target].version)||JSON.stringify(entry.assetIds||[])!==JSON.stringify(selected.map(i=>i.id)));
 const disabled=busy||working;
 function choose(n:number){const c=clips.find(x=>x.index===n)!;const saved=pipeline.technicalClips?.[String(n)];setIndex(n);setExpanded(n);try{sessionStorage.setItem(cacheKey,String(n));}catch{}setTarget(saved?.videoTarget?videoTargetOf(saved.videoTarget):target);setIds(saved?.assetIds||matchBeatAssets(c.text,images).ids);setDraft(saved?.text||"");setMessage("");}
 async function pack(text:string,assets:LibraryImage[],accepted:boolean){if(!clip)return;await downloadAssets(cid,assets,"clip-"+String(index).padStart(2,"0")+"-"+clip.start+"-"+clip.end+"s-"+target,[{name:"director-beat.txt",text:clip.text},{name:"technical-prompt.txt",text},{name:"generation-settings.txt",text:"Model: "+target+"\nDuration: 5 seconds\nAspect ratio: "+pipeline.aspectRatio+"\nTimeline: "+clip.start+"-"+clip.end+"s\nStatus: "+(accepted?"Accepted":"Draft - review before use")+"\nOpening: "+clip.opening+"\nClosing: "+clip.closing+"\nTransition: "+clip.transition}],true);}
 async function generate(){if(!clip)return;if(!window.confirm("Generate technical prompt for clip "+index+"? This may incur AI drafting costs."))return;setWorking(true);setMessage("");try{const result=await onSave({action:"pipeline-generate",stage:"technical",clipIndex:index,videoTarget:target,assetIds:selected.map(i=>i.id)});const saved=result?.pipeline?.technicalClips?.[String(index)];if(!saved)throw Error("No clip prompt saved. Check the generation error.");setDraft(saved.text);await pack(saved.text,selected,false);setMessage("Clip draft saved and download requested. Review before use.");}catch(e){setMessage((e as Error).message);}finally{setWorking(false);}}
 async function accept(){if(!entry||changed)return;setWorking(true);setMessage("");try{const result=await onSave({action:"pipeline-accept",stage:"technical",clipIndex:index,videoTarget:target,assetIds:selected.map(i=>i.id),revision:entry.revision,text:draft});const saved=result?.pipeline?.technicalClips?.[String(index)];if(!saved?.accepted)throw Error("Clip not accepted");setDraft(saved.text);setMessage("Clip accepted.");}catch(e){setMessage((e as Error).message);}finally{setWorking(false);}}
 async function download(){if(!entry||changed)return;setWorking(true);setMessage("");try{await pack(entry.text,selected,entry.accepted);setMessage("Download requested.");}catch(e){setMessage((e as Error).message);}finally{setWorking(false);}}
 return <div className="w-stack"><fieldset className="w-stack"><legend>Video production agent</legend><select aria-label="Target video model" value={target} disabled={disabled} onChange={e=>setTarget(e.target.value as VideoTarget)}><option value="seedance-2.5">Seedance 2.5 — Shotcaller V2</option><option value="magi-2">MAGI-2 — Magicut V1</option></select><p className="f-small">Active skill: {VIDEO_SKILLS[target].version}</p><AgentPopout key={target} slot={TECHNICAL_SKILL_SLOTS[target]}/></fieldset>
 <h4>Select director&apos;s beat clip</h4><p className="f-small">{Object.keys(pipeline.technicalClips||{}).length} of {clips.length} clips drafted</p>{clips.map(c=><details key={c.index} className="f-panel" open={expanded===c.index}><summary onClick={e=>{e.preventDefault();setExpanded(expanded===c.index?0:c.index);}}> Clip {String(c.index).padStart(2,"0")} · {c.start}–{c.end}s · {pipeline.technicalClips?.[String(c.index)]?.accepted?"Accepted":pipeline.technicalClips?.[String(c.index)]?"Draft":"Not generated"}{index===c.index?" · Selected":""}</summary><pre className="whitespace-pre-wrap">{c.text}</pre><button type="button" className="f-button" disabled={disabled} onClick={()=>choose(c.index)}>Select clip {c.index}</button></details>)}
 {clip&&<><h4>Assets for clip {index}</h4><p className="f-small">Matching @names are preselected. Review and add any missing references; attachment numbering follows selection order.</p>{images.map(i=><label className="w-pipeline-asset" key={i.id}><input type="checkbox" checked={ids.includes(i.id)} disabled={disabled} onChange={e=>setIds(old=>e.target.checked?[...old,i.id]:old.filter(x=>x!==i.id))}/>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={assetUrl(cid,i)} alt={i.title||i.name}/><span>{i.title||i.name} · @{i.name}{matched.ids.includes(i.id)?" · Beat reference":""}{ids.includes(i.id)?" → @Image"+(ids.indexOf(i.id)+1):""}</span></label>)}
 {matched.unmatched.length>0&&<p className="f-callout">Unmatched beat references: {matched.unmatched.map(n=>"@"+n).join(", ")}. Select appropriate assets manually.</p>}
 <button type="button" className="f-button" disabled={disabled||selected.length>(target==="seedance-2.5"?9:10)} onClick={()=>void generate()}>{working?"Working…":"Generate & download clip ZIP"}</button>{changed&&<p className="f-callout">Model, skill or assets changed. Regenerate before accepting or downloading.</p>}
 {entry&&<><label className="f-field"><span>Technical prompt for clip {index}</span><textarea rows={18} value={draft} disabled={disabled} onChange={e=>setDraft(e.target.value)}/></label><p>{entry.accepted?"Accepted":"Draft — review before use"}</p><div className="w-actions"><button type="button" className="f-button" disabled={disabled||changed||!draft.trim()} onClick={()=>void accept()}>Save and accept clip</button><button type="button" className="f-button secondary" disabled={disabled||changed} onClick={()=>void download()}>Download saved clip ZIP</button><button type="button" className="f-button secondary" onClick={()=>void navigator.clipboard.writeText(draft)}>Copy prompt</button><button type="button" className="f-button secondary" onClick={()=>downloadText("clip-"+index+"-prompt.txt",draft)}>Download prompt text</button></div></>}</>}{message&&<p role="status">{message}</p>}</div>;
}
