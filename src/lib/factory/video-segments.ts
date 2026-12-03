// A segmented production plan is an ordered, validated text contract, not a video render.
// CHG-0148: clips can be 5, 10 or 15 seconds long (5 is the original and the default for plans saved before).
export const CLIP_LENGTHS=[5,10,15] as const;
export type ClipLength=(typeof CLIP_LENGTHS)[number];
export const clipLengthOf=(v:unknown):ClipLength|0=>v===5||v===10||v===15?v:0;
/** The clip length of a saved pipeline: its clipSeconds, or 5 for older segmented plans, or 0 for one continuous prompt. */
export const pipelineClipLength=(p?:{segmented?:boolean;clipSeconds?:number}):ClipLength|0=>!p?.segmented?0:(clipLengthOf(p.clipSeconds)||5);
const WORDS:Record<number,string>={5:"five",10:"ten",15:"fifteen"};
export type ClipRange={index:number;start:number;end:number};
export function clipRanges(duration:number,length:number=5):ClipRange[]{
 if(!clipLengthOf(length))throw Error("Choose 5, 10 or 15 second clips");
 if(!Number.isInteger(duration)||duration<length||duration>120||duration%length!==0)throw Error(`${length}-second clips need a duration divisible by ${length} (${length}–120 seconds)`);
 return Array.from({length:duration/length},(_,i)=>({index:i+1,start:i*length,end:(i+1)*length}));
}
export const clipHeader=(r:ClipRange)=>"SEGMENT "+String(r.index).padStart(2,"0")+" ["+r.start+"-"+r.end+"s]";
export type ClipText=ClipRange&{text:string;opening:string;closing:string;transition:string};
export function parseClips(text:string,duration:number,length:number=5):ClipText[]{
 const ranges=clipRanges(duration,length), matches=[...text.matchAll(/^SEGMENT (\d{2}) \[(\d+)-(\d+)s\]\s*$/gm)];
 if(matches.length!==ranges.length)throw Error("Expected "+ranges.length+" timed SEGMENT blocks");
 const clips=ranges.map((r,i)=>{
  const m=matches[i];if(Number(m[1])!==r.index||Number(m[2])!==r.start||Number(m[3])!==r.end)throw Error("Invalid segment timing: "+clipHeader(r));
  const block=text.slice(m.index!+m[0].length,matches[i+1]?.index??text.length).trim();
  const field=(name:string)=>{const re=new RegExp("^"+name+":[ \\t]*(.+)$","m");const value=block.match(re)?.[1]?.trim();if(!value)throw Error(clipHeader(r)+" requires "+name);return value;};
  return {...r,text:clipHeader(r)+"\n"+block,opening:field("OPENING"),closing:field("CLOSING"),transition:field("TRANSITION")};
 });
 return clips;
}
export function segmentInstructions(duration:number,technical:boolean,length:number=5){
 const word=WORDS[length]||String(length);
 return "\nMANDATORY "+word.toUpperCase()+"-SECOND CLIP FORMAT. Preserve the full narrative and master continuity. Produce exactly these headers, alone on their own lines: "+clipRanges(duration,length).map(clipHeader).join("; ")+". Each block must contain single-line OPENING:, CLOSING:, TRANSITION: fields with concrete frame composition, movement and handover, plus "+(technical?"a standalone "+word+"-second model-ready prompt including camera, lighting, motion, sound, negatives and selected attachment references; preserve the accepted beat and its continuity fields.":"director actions, narrative purpose, dialogue, camera and sound direction.")+" The opening of each subsequent clip must explicitly follow the prior closing frame or specify the intentional cut. Specify any required final-frame input; do not assume the model supports it. The final transition describes the ending. Do not combine clips or add extra segment headers.";
}
/** CHG-0148: the aspect ratios offered, each with the channels it suits best. */
export const ASPECT_RATIOS=[
 {ratio:"16:9",name:"Landscape",best:"YouTube videos, presentations"},
 {ratio:"9:16",name:"Vertical",best:"Stories, Reels, TikTok, YouTube Shorts"},
 {ratio:"1:1",name:"Square",best:"Profile avatars, grid social feeds"},
 {ratio:"4:5",name:"Portrait",best:"Vertical feed posts, such as Instagram portrait"},
 {ratio:"2.35:1",name:"Ultra-wide",best:"Film and cinema"},
] as const;
