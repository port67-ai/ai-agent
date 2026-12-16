import type { LibraryImage } from "./ImageLibrary";
import { attachmentFilename, maxAttachments, uploadOrder, withAliases, type AliasTarget } from "@/lib/factory/attachments";

export const assetUrl = (cid:string,i:LibraryImage) => i.downloadUrl ?? "/api/factory/video-images/"+encodeURIComponent(cid)+"/"+encodeURIComponent(i.commissionId)+"/file/"+encodeURIComponent(i.id);
const safe = (s:string) => s.replace(/[^a-zA-Z0-9_.-]+/g,"-").replace(/^\.+/,"").slice(0,100)||"asset";
export const assetFilename = (i:LibraryImage) => safe(i.name)+"."+(i.mime==="image/jpeg"?"jpg":i.mime.split("/")[1]);
export function downloadText(name:string,text:string) { saveBlob(name,new Blob([text],{type:"text/plain;charset=utf-8"})); }
export function saveBlob(name:string,blob:Blob) { const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000); }
type FileEntry={name:string;data:Uint8Array};
const crc32=(bytes:Uint8Array)=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
// ZIP store method: preserve original bytes, no dependency or server-side file exposure.
export function zipBytes(files:FileEntry[]):Blob {
 const enc=new TextEncoder(), local:BlobPart[]=[], central:BlobPart[]=[];let offset=0,centralSize=0;
 for(const f of files){const n=enc.encode(f.name),crc=crc32(f.data),size=f.data.byteLength;
  const h=new Uint8Array(30),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,crc,true);v.setUint32(18,size,true);v.setUint32(22,size,true);v.setUint16(26,n.length,true);
  const ch=new Uint8Array(46),cv=new DataView(ch.buffer);cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);cv.setUint32(16,crc,true);cv.setUint32(20,size,true);cv.setUint32(24,size,true);cv.setUint16(28,n.length,true);cv.setUint32(42,offset,true);
  local.push(h,n,new Uint8Array(f.data));central.push(ch,n);offset+=30+n.length+size;centralSize+=46+n.length;
 }
 const end=new Uint8Array(22),ev=new DataView(end.buffer);ev.setUint32(0,0x06054b50,true);ev.setUint16(8,files.length,true);ev.setUint16(10,files.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);
 return new Blob([...local,...central,end],{type:"application/zip"});
}
/** The files and texts of a download, before zipping. Ordered downloads (for a video tool) follow the attachment rules of CHG-0149. */
export function prepareDownload(images:LibraryImage[],extras:{name:string;text:string}[],ordered:boolean,target?:AliasTarget|""){
 if(ordered&&images.length>maxAttachments(target))throw Error(`The video tools accept at most ${maxAttachments(target)} attachments. Select ${maxAttachments(target)} or fewer.`);
 const filenames=images.map((i,index)=>"assets/"+(ordered?attachmentFilename(index+1,i.mime,target):safe(i.category||"Uncategorised")+"/"+assetFilename(i)));
 if(!ordered)return {filenames,manifest:images.map((i,n)=>"@"+i.name+" => "+filenames[n]+" | "+(i.description||"")).join("\n"),texts:extras};
 // Every asset reference in the prompts becomes its @ImageN alias, matching the renamed files.
 const unresolved=new Set<string>();
 const texts=extras.map(x=>{const r=withAliases(x.text,images,target);r.unresolved.forEach(u=>unresolved.add(u));return {name:x.name,text:r.text};});
 const manifest=uploadOrder(images,target)+(unresolved.size?`\n\nCHECK: these references in the prompt are not among the selected assets: ${[...unresolved].map(u=>"@"+u).join(", ")}. Select the asset and download again, or edit the prompt.`:"");
 return {filenames,manifest,texts};
}
export async function downloadAssets(cid:string,images:LibraryImage[],name:string,extras:{name:string;text:string}[]=[],ordered=false,target?:AliasTarget|"") {
 const total=images.reduce((n,i)=>n+i.bytes,0);if(total>150*1024*1024)throw Error("Select a smaller batch (maximum 150 MB per ZIP).");
 const plan=prepareDownload(images,extras,ordered,target);
 const files:FileEntry[]=[];
 for(const [index,i] of images.entries()){
  const r=await fetch(assetUrl(cid,i),{cache:"no-store"});if(!r.ok)throw Error("Unable to download "+i.name);
  files.push({name:plan.filenames[index],data:new Uint8Array(await r.arrayBuffer())});
 }
 const enc=new TextEncoder();files.push({name:"asset-manifest.txt",data:enc.encode(plan.manifest)});
 for(const x of plan.texts)files.push({name:x.name,data:enc.encode(x.text)});
 saveBlob(safe(name)+".zip",zipBytes(files));
}
/** CHG-0160: one ZIP holding several ordered packages, one folder each, plus a START-HERE.txt. Each package keeps its own numbering and aliases. */
export type PackageSpec={folder:string;images:LibraryImage[];extras:{name:string;text:string}[];target:AliasTarget};
export function preparePackages(specs:PackageSpec[]){
 const total=specs.reduce((n,s)=>n+s.images.reduce((m,i)=>m+i.bytes,0),0);
 if(total>150*1024*1024)throw Error("The pictures come to more than 150 MB. Download the clips one at a time from each clip's own download button.");
 return specs.map(spec=>{const prefix=spec.folder?spec.folder+"/":"";const plan=prepareDownload(spec.images,spec.extras,true,spec.target);
  return {images:spec.images,filenames:plan.filenames.map(f=>prefix+f),manifestName:prefix+"asset-manifest.txt",manifest:plan.manifest,texts:plan.texts};});
}
export async function downloadPackages(cid:string,specs:PackageSpec[],name:string,readme:string){
 const prepared=preparePackages(specs);
 const enc=new TextEncoder(),files:FileEntry[]=[{name:"START-HERE.txt",data:enc.encode(readme)}];
 const cache=new Map<string,Uint8Array>();
 for(const pkg of prepared){
  for(const [index,i] of pkg.images.entries()){
   let data=cache.get(i.id);
   if(!data){const r=await fetch(assetUrl(cid,i),{cache:"no-store"});if(!r.ok)throw Error("Unable to download "+i.name);data=new Uint8Array(await r.arrayBuffer());cache.set(i.id,data);}
   files.push({name:pkg.filenames[index],data});
  }
  files.push({name:pkg.manifestName,data:enc.encode(pkg.manifest)});
  for(const x of pkg.texts)files.push({name:x.name,data:enc.encode(x.text)});
 }
 saveBlob(safe(name)+".zip",zipBytes(files));
}
