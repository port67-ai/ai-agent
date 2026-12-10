"use client";
import { approvedFrames, blenderBlocked, spatialReferenceReport } from "./BlenderProduction";
import { AgentPopout } from "./AgentPopout";
import { TECHNICAL_SKILL_SLOTS } from "@/lib/factory/creative-skills";
import { useState } from "react";
import type { VideoPipeline,VideoPlan,VideoTarget } from "@/lib/factory/model";
import { VIDEO_SKILLS, videoTargetOf } from "@/lib/factory/video-prompt-skills";
import { parseClips, pipelineClipLength } from "@/lib/factory/video-segments";
import { matchBeatAssets } from "@/lib/factory/video-images";
import type { LibraryImage } from "./ImageLibrary";
import { assetUrl,downloadAssets,downloadText } from "./asset-downloads";
import { VideoAgentPicker, savedTarget } from "./VideoAgentPicker";
import { alias, attachmentBudget, maxAttachments, withAliases } from "@/lib/factory/attachments";

export function ClipTechnical({pipeline,plan,cid,images,busy,onSave}:{pipeline:VideoPipeline;plan?:VideoPlan|null;cid:string;images:LibraryImage[];busy:boolean;onSave:(payload:Record<string,unknown>)=>Promise<VideoPlan|undefined>}){
 const clipLen=pipelineClipLength(pipeline)||5;
 const clips=parseClips(pipeline.beats!.text,pipeline.duration,clipLen);
 const cacheKey="port67-clip:"+cid+":"+pipeline.beats!.revision;
 const [index,setIndex]=useState(()=>{try{const n=Number(sessionStorage.getItem(cacheKey));if(clips.some(c=>c.index===n))return n;}catch{}return clips[0]?.index||0;});
 const initial=pipeline.technicalClips?.[String(index)];
 const [expanded,setExpanded]=useState(index);
 const [target,setTarget]=useState<VideoTarget|"">(savedTarget(initial?.videoTarget));
 const [ids,setIds]=useState<string[]>(()=>initial?.assetIds||matchBeatAssets(clips.find(c=>c.index===index)?.text||"",images).ids);
 const [working,setWorking]=useState(false);
 const [message,setMessage]=useState("");
 const [draft,setDraft]=useState(initial?.text||"");
 const clip=clips.find(c=>c.index===index);
 const entry=pipeline.technicalClips?.[String(index)];
 const matched=matchBeatAssets(clip?.text||"",images);
 const selected=ids.map(id=>images.find(i=>i.id===id)).filter((i):i is LibraryImage=>!!i);
 const changed=!!entry&&(!target||videoTargetOf(entry.videoTarget)!==target||!entry.skillVersion?.startsWith(VIDEO_SKILLS[target].version)||JSON.stringify(entry.assetIds||[])!==JSON.stringify(selected.map(i=>i.id)));
 const disabled=busy||working;
 const referenceReport=spatialReferenceReport(plan,index,target,selected.length);
 // CHG-0149: at most 10 attachments per clip. Clips already drafted count their saved selection, the rest count the assets their beat names.
 const budget=attachmentBudget(pipeline.duration,clipLen,clips.map(c=>({index:c.index,start:c.start,end:c.end,count:(c.index===index?ids:pipeline.technicalClips?.[String(c.index)]?.assetIds||matchBeatAssets(c.text,images).ids).length})),target);
 const tooMany=selected.length>maxAttachments(target);
 function choose(n:number){const c=clips.find(x=>x.index===n)!;const saved=pipeline.technicalClips?.[String(n)];setIndex(n);setExpanded(n);try{sessionStorage.setItem(cacheKey,String(n));}catch{}setTarget(saved?.videoTarget?savedTarget(saved.videoTarget):target);setIds(saved?.assetIds||matchBeatAssets(c.text,images).ids);setDraft(saved?.text||"");setMessage("");}
 async function pack(text:string,assets:LibraryImage[],accepted:boolean){if(!clip)return;await downloadAssets(cid,[...assets, ...approvedFrames(cid,plan,index,target,assets.length)],"clip-"+String(index).padStart(2,"0")+"-"+clip.start+"-"+clip.end+"s-"+target,[{name:"director-beat.txt",text:clip.text},{name:"technical-prompt.txt",text},{name:"generation-settings.txt",text:"Model: "+target+"\nDuration: "+clipLen+" seconds\nAspect ratio: "+pipeline.aspectRatio+"\nTimeline: "+clip.start+"-"+clip.end+"s\nStatus: "+(accepted?"Accepted":"Draft - review before use")+"\nOpening: "+clip.opening+"\nClosing: "+clip.closing+"\nTransition: "+clip.transition}, ...(referenceReport ? [{name:"blender-spatial-inputs.txt",text:referenceReport}] : [])],true,target);}
 async function generate(){if(!clip||!target)return;if(!window.confirm("Generate technical prompt for clip "+index+"? This may incur AI drafting costs."))return;setWorking(true);setMessage("");try{const result=await onSave({action:"pipeline-generate",stage:"technical",clipIndex:index,videoTarget:target,assetIds:selected.map(i=>i.id)});const saved=result?.pipeline?.technicalClips?.[String(index)];if(!saved)throw Error("No clip prompt saved. Check the generation error.");setDraft(saved.text);await pack(saved.text,selected,false);setMessage("Clip draft saved and download requested. Review before use.");}catch(e){setMessage((e as Error).message);}finally{setWorking(false);}}
 async function accept(){if(!entry||changed||!target)return;setWorking(true);setMessage("");try{const result=await onSave({action:"pipeline-accept",stage:"technical",clipIndex:index,videoTarget:target,assetIds:selected.map(i=>i.id),revision:entry.revision,text:draft});const saved=result?.pipeline?.technicalClips?.[String(index)];if(!saved?.accepted)throw Error("Clip not accepted");setDraft(saved.text);setMessage("Clip accepted.");}catch(e){setMessage((e as Error).message);}finally{setWorking(false);}}
 async function download(){if(!entry||changed)return;setWorking(true);setMessage("");try{await pack(entry.text,selected,entry.accepted);setMessage("Download requested.");}catch(e){setMessage((e as Error).message);}finally{setWorking(false);}}
 return <div className="w-stack"><VideoAgentPicker value={target} disabled={disabled} onChange={setTarget}/>{budget.message&&<p className="f-callout" role="alert">{budget.message}</p>}{target&&<AgentPopout key={target} slot={TECHNICAL_SKILL_SLOTS[target]}/>}
 <h4>Select director&apos;s beat clip</h4><p className="f-small">{Object.keys(pipeline.technicalClips||{}).length} of {clips.length} clips drafted</p>{clips.map(c=><details key={c.index} className="f-panel" open={expanded===c.index}><summary onClick={e=>{e.preventDefault();setExpanded(expanded===c.index?0:c.index);}}> Clip {String(c.index).padStart(2,"0")} · {c.start}–{c.end}s · {pipeline.technicalClips?.[String(c.index)]?.accepted?"Accepted":pipeline.technicalClips?.[String(c.index)]?"Draft":"Not generated"}{index===c.index?" · Selected":""}</summary><pre className="whitespace-pre-wrap">{c.text}</pre><button type="button" className="f-button" disabled={disabled} onClick={()=>choose(c.index)}>Select clip {c.index}</button></details>)}
 {clip&&<><h4>Assets for clip {index}</h4><p className="f-small">Matching @names are preselected. Review and add any missing references. Numbering follows selection order: the prompt calls them {alias(1,target)}, {alias(2,target)} and so on{target==="seedance-2.5"?" (Seedance format)":target==="happywan"?" (HappyWan format)":""}, the ZIP names the files to match, and you upload them in that order. At most {maxAttachments(target)}. {selected.length} selected.</p>{tooMany&&<p className="f-callout" role="alert">{attachmentBudget(pipeline.duration,clipLen,[{index,start:clip.start,end:clip.end,count:selected.length}],target).message}</p>}{images.map(i=><label className="w-pipeline-asset" key={i.id}><input type="checkbox" checked={ids.includes(i.id)} disabled={disabled} onChange={e=>setIds(old=>e.target.checked?[...old,i.id]:old.filter(x=>x!==i.id))}/>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={assetUrl(cid,i)} alt={i.title||i.name}/><span>{i.title||i.name} · @{i.name}{matched.ids.includes(i.id)?" · Beat reference":""}{ids.includes(i.id)?" → "+alias(ids.indexOf(i.id)+1,target):""}</span></label>)}
 {referenceReport&&<p className="f-callout">{referenceReport}</p>}
 {matched.unmatched.length>0&&<p className="f-callout">Unmatched beat references: {matched.unmatched.map(n=>"@"+n).join(", ")}. Select appropriate assets manually.</p>}
 <button type="button" className="f-button" disabled={disabled||!target||tooMany||blenderBlocked(plan,index)} onClick={()=>void generate()}>{working?"Working…":"Generate & download clip ZIP"}</button>{changed&&<p className="f-callout">Model, skill or assets changed. Regenerate before accepting or downloading.</p>}
 {entry&&<><label className="f-field"><span>Technical prompt for clip {index}</span><textarea rows={18} value={draft} disabled={disabled} onChange={e=>setDraft(e.target.value)}/></label><p>{entry.accepted?"Accepted":"Draft — review before use"}</p><div className="w-actions"><button type="button" className="f-button" disabled={disabled||changed||!draft.trim()} onClick={()=>void accept()}>Save and accept clip</button><button type="button" className="f-button secondary" disabled={disabled||changed} onClick={()=>void download()}>Download saved clip ZIP</button><button type="button" className="f-button secondary" onClick={()=>void navigator.clipboard.writeText(withAliases(draft,[...selected,...approvedFrames(cid,plan,index,target,selected.length)],target).text)}>Copy prompt</button><button type="button" className="f-button secondary" onClick={()=>downloadText("clip-"+index+"-prompt.txt",withAliases(draft,[...selected,...approvedFrames(cid,plan,index,target,selected.length)],target).text)}>Download prompt text</button></div></>}</>}{message&&<p role="status">{message}</p>}</div>;
}
