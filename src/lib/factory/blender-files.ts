import { mediaInfo } from "./studio-media";
import { randomUUID } from "node:crypto";
import { getImage, putImage, deleteImage, blenderKey } from "./video-image-store";
import { sniffImage } from "./video-images";
import { findPlan } from "./video-steps-commands";
import type { Generation } from "./model";
import type { Repository } from "./repository";

export function blenderMedia(bytes: Buffer, ext: string) {
  const img = sniffImage(bytes);
  if (img && (ext === img.slice(6) || (ext === "jpg" && img === "image/jpeg"))) return img;
  if (ext === "mp4" && bytes.length >= 16 && bytes.toString("ascii", 4, 8) === "ftyp") return "video/mp4";
  if (ext === "blend" && bytes.length >= 12 && (bytes.toString("ascii", 0, 7) === "BLENDER" ||
    bytes.subarray(0, 4).equals(Buffer.from([0x28, 0xb5, 0x2f, 0xfd])))) return "application/octet-stream";
  if (ext === "py" && bytes.length && !bytes.includes(0)) {
    new TextDecoder("utf-8", {fatal: true}).decode(bytes);
    return "application/octet-stream";
  }
  throw Error("File bytes do not match the manifest type");
}

export async function uploadBytes(request: Request, max: number) {
  const size = Number(request.headers.get("content-length") || 0);
  if (size > max) throw Error("Blender file exceeds the upload limit");
  const reader = request.body?.getReader();
  if (!reader) throw Error("Choose a file");
  let length = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    length += value.length;
    if (length > max) {
      await reader.cancel();
      throw Error("Blender file exceeds the upload limit");
    }
    chunks.push(value);
  }
  if (!length || (size && length !== size)) throw Error("Upload was empty or cut short");
  return Buffer.concat(chunks, length);
}

export async function handleBlenderFile(request: Request, repo: Repository, scope: {customerId: string; projectId: string; generation: Generation; ws: string}) {
  const q = new URL(request.url).searchParams;
  const {customerId, projectId, generation, ws} = scope;
  const locate = (plan: ReturnType<typeof findPlan>) => {
    const handoff = plan?.blender?.history.find(h => h.id === q.get("handoff"));
    const returned = handoff?.returns.find(r => String(r.manifest.returnedRevision) === q.get("revision"));
    const output = returned?.manifest.outputs.find(o => o.assetId === q.get("asset"));
    if (!plan || !handoff || !returned || !output) throw Error("Production file not found");
    const file = Object.hasOwn(returned.files, output.assetId) ? returned.files[output.assetId] : undefined;
    return {plan, handoff, returned, output, file};
  };
  const initial = locate(findPlan(await repo.read(ws), projectId, generation));
  const {output} = initial;
  const ext = output.filename.split(".").at(-1)!.toLowerCase();
  const key = (id: string) => blenderKey(customerId, projectId, id, ext);
  if (request.method === "GET") {
    if (!initial.file) return new Response(null, {status: 404});
    const bytes = await getImage(key(initial.file.id));
    const mime = blenderMedia(bytes, ext);
    return new Response(new Uint8Array(bytes), {headers: {
      "content-type": mime, "content-disposition": `attachment; filename="${output.filename}"`,
      "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "sandbox; default-src 'none'",
    }});
  }
  const checkUpload = (selection: typeof initial) => {
    const {plan, handoff, returned, file} = selection;
    if (!plan.blender?.enabled || plan.blender.active[String(handoff.clip)] !== handoff.id ||
      handoff.status !== "received" || handoff.returns.at(-1) !== returned || file) throw Error("Upload to an empty slot in the latest return package");
  };
  if (request.method !== "POST") return new Response(null, {status: 405});
  checkUpload(initial);
  const limit = output.role === "build" ? 1024 * 1024 : output.role === "blend" || output.role === "blockout" ? 40 * 1024 * 1024 : 8 * 1024 * 1024;
  const bytes = await uploadBytes(request, limit);
  const mime = blenderMedia(bytes, ext);
  if (mime.startsWith("image/") || mime === "video/mp4") {
    const media = mediaInfo(bytes, mime);
    const {resolution, renderedDuration, fps} = initial.returned.manifest;
    if (!media || media.width !== resolution[0] || media.height !== resolution[1]) throw Error("Media dimensions do not match the return manifest");
    if (mime === "video/mp4" && (media.seconds === undefined || Math.abs(media.seconds - renderedDuration) > 1 / fps)) {
      throw Error("Blockout duration does not match the return manifest");
    }
  }
  const id = randomUUID();
  await putImage(key(id), bytes, mime);
  try {
    const plan = await repo.mutate(ws, db => {
      const current = locate(findPlan(db, projectId, generation));
      checkUpload(current);
      current.returned.files[output.assetId] = {id, bytes: bytes.length};
      return current.plan;
    });
    return Response.json({plan}, {status: 201, headers: {"cache-control": "no-store"}});
  } catch (error) {
    await deleteImage(key(id));
    throw error;
  }
}
