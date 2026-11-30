// A segmented production plan is an ordered, validated text contract, not a video render.
export type ClipRange={index:number;start:number;end:number};
export function clipRanges(duration:number):ClipRange[]{
 if(!Number.isInteger(duration)||duration<5||duration>120||duration%5!==0)throw Error("Five-second production requires a duration divisible by five (5–120 seconds)");
 return Array.from({length:duration/5},(_,i)=>({index:i+1,start:i*5,end:(i+1)*5}));
}
export const clipHeader=(r:ClipRange)=>"SEGMENT "+String(r.index).padStart(2,"0")+" ["+r.start+"-"+r.end+"s]";
export type ClipText=ClipRange&{text:string;opening:string;closing:string;transition:string};
export function parseClips(text:string,duration:number):ClipText[]{
 const ranges=clipRanges(duration), matches=[...text.matchAll(/^SEGMENT (\d{2}) \[(\d+)-(\d+)s\]\s*$/gm)];
 if(matches.length!==ranges.length)throw Error("Expected "+ranges.length+" timed SEGMENT blocks");
 const clips=ranges.map((r,i)=>{
  const m=matches[i];if(Number(m[1])!==r.index||Number(m[2])!==r.start||Number(m[3])!==r.end)throw Error("Invalid segment timing: "+clipHeader(r));
  const block=text.slice(m.index!+m[0].length,matches[i+1]?.index??text.length).trim();
  const field=(name:string)=>{const re=new RegExp("^"+name+":[ \\t]*(.+)$","m");const value=block.match(re)?.[1]?.trim();if(!value)throw Error(clipHeader(r)+" requires "+name);return value;};
  return {...r,text:clipHeader(r)+"\n"+block,opening:field("OPENING"),closing:field("CLOSING"),transition:field("TRANSITION")};
 });
 return clips;
}
export function segmentInstructions(duration:number,technical:boolean){
 return "\nMANDATORY FIVE-SECOND CLIP FORMAT. Preserve the full narrative and master continuity. Produce exactly these headers, alone on their own lines: "+clipRanges(duration).map(clipHeader).join("; ")+". Each block must contain single-line OPENING:, CLOSING:, TRANSITION: fields with concrete frame composition, movement and handover, plus "+(technical?"a standalone five-second model-ready prompt including camera, lighting, motion, sound, negatives and selected attachment references; preserve the accepted beat and its continuity fields.":"director actions, narrative purpose, dialogue, camera and sound direction.")+" The opening of each subsequent clip must explicitly follow the prior closing frame or specify the intentional cut. Specify any required final-frame input; do not assume the model supports it. The final transition describes the ending. Do not combine clips or add extra segment headers.";
}
