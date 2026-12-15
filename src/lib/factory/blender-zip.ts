// Reads a small ZIP in the browser (or Node) so a producer can upload a Blender return package in one step.
// Supports stored and deflate entries only. It rejects encrypted and Zip64 archives with a clear reason.
export type ZipFile = {name: string; bytes: Uint8Array};
export const ZIP_MAX_FILES = 40;
export const ZIP_MAX_BYTES = 120 * 1024 * 1024;

const u16 = (v: DataView, o: number) => v.getUint16(o, true);
const u32 = (v: DataView, o: number) => v.getUint32(o, true);

async function inflate(data: Uint8Array, expected: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw Error("This browser cannot open zip files. Select the manifest and files together instead.");
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const out = new Uint8Array(expected);
  let length = 0;
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    if (length + value.length > expected) {
      await reader.cancel();
      throw Error("A file in the zip is larger than it says it is");
    }
    out.set(value, length);
    length += value.length;
  }
  if (length !== expected) throw Error("A file in the zip is damaged");
  return out;
}

export function ignoredZipName(name: string) {
  const base = name.split("/").at(-1) ?? "";
  return !base || name.endsWith("/") || name.startsWith("__MACOSX/") || base === ".DS_Store" || base.startsWith("._") || base === "Thumbs.db";
}

export async function unzip(buffer: ArrayBuffer, maxBytes = ZIP_MAX_BYTES): Promise<ZipFile[]> {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer);
  let end = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i--) {
    if (u32(view, i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw Error("This is not a valid zip file");
  const count = u16(view, end + 10), directory = u32(view, end + 16);
  if (count === 0xffff || directory === 0xffffffff) throw Error("Zip64 archives are not supported. Select the manifest and files together instead.");
  if (count > ZIP_MAX_FILES * 4) throw Error("The zip holds too many files");
  const files: ZipFile[] = [];
  let total = 0, p = directory;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buffer.byteLength || u32(view, p) !== 0x02014b50) throw Error("The zip index is damaged");
    const flags = u16(view, p + 8), method = u16(view, p + 10), size = u32(view, p + 20), original = u32(view, p + 24);
    const nameLength = u16(view, p + 28), extra = u16(view, p + 30), comment = u16(view, p + 32), local = u32(view, p + 42);
    const name = new TextDecoder("utf-8").decode(bytes.subarray(p + 46, p + 46 + nameLength));
    p += 46 + nameLength + extra + comment;
    if (ignoredZipName(name)) continue;
    if (flags & 1) throw Error("The zip is password protected");
    if (files.length >= ZIP_MAX_FILES) throw Error("The zip holds too many files");
    total += original;
    if (total > maxBytes) throw Error("The zip is larger than the upload limit");
    if (local + 30 > buffer.byteLength || u32(view, local) !== 0x04034b50) throw Error("The zip index is damaged");
    const start = local + 30 + u16(view, local + 26) + u16(view, local + 28);
    if (start + size > buffer.byteLength) throw Error("The zip is cut short");
    const raw = bytes.subarray(start, start + size);
    let data: Uint8Array;
    if (method === 0) {
      if (size !== original) throw Error("A file in the zip is damaged");
      data = raw.slice();
    } else if (method === 8) data = await inflate(raw, original);
    else throw Error("The zip uses a compression method that is not supported");
    files.push({name: name.split("/").at(-1)!, bytes: data});
  }
  return files;
}
