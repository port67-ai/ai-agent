// A segmented production plan is an ordered, validated text contract, not a video render.
// CHG-0148: clips were 5, 10 or 15 seconds long (5 is the default for plans saved before). CHG-0157: any multiple of 5 seconds up to the total, so a 45 second video can be 5, 10, 15 ... 45 second clips; the last clip is shorter when the length does not divide the total.
export const CLIP_LENGTHS: readonly number[]=Array.from({length:24},(_,i)=>(i+1)*5);
export type ClipLength=number;
export const clipLengthOf=(v:unknown):ClipLength|0=>typeof v==="number"&&Number.isInteger(v)&&v>=5&&v<=120&&v%5===0?v:0;
/** The clip lengths offered for a total duration: every 5 seconds from 5 up to the total. */
export const clipLengthsFor=(duration:number):number[]=>CLIP_LENGTHS.filter(n=>n<=duration);
/** The clip length of a saved pipeline: its clipSeconds, or 5 for older segmented plans, or 0 for one continuous prompt. */
export const pipelineClipLength=(p?:{segmented?:boolean;clipSeconds?:number}):ClipLength|0=>!p?.segmented?0:(clipLengthOf(p.clipSeconds)||5);
const WORDS:Record<number,string>={5:"five",10:"ten",15:"fifteen",20:"twenty",25:"twenty-five",30:"thirty",35:"thirty-five",40:"forty",45:"forty-five"};
export type ClipRange={index:number;start:number;end:number};
export function clipRanges(duration:number,length:number=5):ClipRange[]{
 if(!clipLengthOf(length))throw Error("Choose a clip length in steps of 5 seconds");
 if(!Number.isInteger(duration)||duration<length||duration>120||duration%5!==0)throw Error(`${length}-second clips need a total duration divisible by 5 and at least ${length} seconds (${length}–120 seconds)`);
 return Array.from({length:Math.ceil(duration/length)},(_,i)=>({index:i+1,start:i*length,end:Math.min((i+1)*length,duration)}));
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
 return "\nMANDATORY "+word.toUpperCase()+"-SECOND CLIP FORMAT. Preserve the full narrative and master continuity. Produce exactly these headers, alone on their own lines: "+clipRanges(duration,length).map(clipHeader).join("; ")+". Each block must contain single-line OPENING:, CLOSING:, TRANSITION: fields with concrete frame composition, movement and handover, plus "+(technical?"a standalone "+word+"-second model-ready prompt including camera, lighting, motion, sound, negatives and selected attachment references; preserve the accepted beat and its continuity fields.":"director actions, narrative purpose, dialogue, camera and sound direction.")+" The opening of each subsequent clip must explicitly follow the prior closing frame or specify the intentional cut. Specify any required final-frame input; do not assume the model supports it. The final transition describes the ending."+(duration%length?" The last clip is "+(duration%length)+" seconds long, not "+length+"; write its prompt for that shorter length.":"")+" Do not combine clips or add extra segment headers.";
}
/** CHG-0148: the aspect ratios offered, each with the channels it suits best. */
export const ASPECT_RATIOS=[
 {ratio:"16:9",name:"Landscape",best:"YouTube videos, presentations"},
 {ratio:"9:16",name:"Vertical",best:"Stories, Reels, TikTok, YouTube Shorts"},
 {ratio:"1:1",name:"Square",best:"Profile avatars, grid social feeds"},
 {ratio:"4:5",name:"Portrait",best:"Vertical feed posts, such as Instagram portrait"},
 {ratio:"2.35:1",name:"Ultra-wide",best:"Film and cinema"},
] as const;
