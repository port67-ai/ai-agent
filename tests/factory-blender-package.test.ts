import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { unzip } from "../src/lib/factory/blender-zip";
import { collectPackage, findManifest, matchOutputs } from "../src/lib/factory/blender-package";
import { claudeBlenderPrompt, BLENDER_TEMPLATE } from "../src/lib/factory/blender-prompt";
import { blenderSettings, connectedBeats } from "./factory-blender-fixtures";

const table = Array.from({length: 256}, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(entries: {name: string; data: Buffer; deflate?: boolean}[]) {
  const parts: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name), body = e.deflate ? deflateRawSync(e.data) : e.data, method = e.deflate ? 8 : 0;
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc(e.data), 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(e.data.length, 22); local.writeUInt16LE(name.length, 26);
    const head = Buffer.alloc(46); head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(20, 6); head.writeUInt16LE(method, 10);
    head.writeUInt32LE(crc(e.data), 16); head.writeUInt32LE(body.length, 20); head.writeUInt32LE(e.data.length, 24); head.writeUInt16LE(name.length, 28); head.writeUInt32LE(offset, 42);
    parts.push(local, name, body); central.push(head, name);
    offset += 30 + name.length + body.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  const all = Buffer.concat([...parts, dir, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length) as ArrayBuffer;
}

(async () => {
  const text = Buffer.from("print('hello blender')\n".repeat(50));
  const archive = zip([
    {name: "manifest.json", data: Buffer.from('{"a":1}'), deflate: true},
    {name: "build.py", data: text, deflate: true},
    {name: "frame.png", data: Buffer.from([137, 80, 78, 71, 1, 2, 3])},
    {name: "__MACOSX/._build.py", data: Buffer.from("junk")},
    {name: ".DS_Store", data: Buffer.from("junk")},
    {name: "folder/", data: Buffer.alloc(0)},
    {name: "folder/nested.blend", data: Buffer.from("BLENDER-v500"), deflate: true},
  ]);
  const files = await unzip(archive);
  assert.deepEqual(files.map(f => f.name), ["manifest.json", "build.py", "frame.png", "nested.blend"]);
  assert.equal(Buffer.from(files[1].bytes).toString(), text.toString());
  assert.equal(files[2].bytes.length, 7);

  await assert.rejects(() => unzip(new ArrayBuffer(40)), /not a valid zip/);
  await assert.rejects(() => unzip(archive.slice(0, archive.byteLength - 30)), /not a valid zip|damaged|cut short/);
  await assert.rejects(() => unzip(archive, 100), /larger than the upload limit/);

  const picked = await collectPackage([new File([archive], "return.zip"), new File(["x"], "extra.txt")]);
  assert.equal(findManifest(picked).name, "manifest.json");
  await assert.rejects(() => collectPackage([new File([archive], "a.zip"), new File([archive], "b.zip")]), /two files called/);
  assert.throws(() => findManifest([{name: "x.png", blob: new Blob(["1"])}]), /No manifest/);
  assert.throws(() => findManifest([{name: "a.json", blob: new Blob(["1"])}, {name: "b.json", blob: new Blob(["1"])}]), /More than one/);

  const outputs = [{filename: "build.py"}, {filename: "FRAME.png"}, {filename: "last.png"}];
  const match = matchOutputs(outputs, picked, "manifest.json");
  assert.deepEqual(match.matched.map(m => m.output.filename), ["build.py", "FRAME.png"]);
  assert.deepEqual(match.missing, ["last.png"]);
  assert.deepEqual(match.unused.sort(), ["extra.txt", "nested.blend"]);

  const prompt = claudeBlenderPrompt({projectId: "p", sceneId: "s", shotId: "s-shot-0", sourceRevision: "r", duration: 10, projectDuration: 10, aspectRatio: "16:9",
    current: "beat", previous: null, next: null, context: {}} as never, blenderSettings, {} as never, "h1");
  assert.match(prompt, /Package for one-step upload/);
  assert.match(prompt, /port67_blender_return_r<returnedRevision>\.zip/);
  assert.equal(BLENDER_TEMPLATE, "1.2.0");
  assert.match(prompt, /Reference pre-flight, before any Blender work/);
  assert.match(prompt, /Model from it/);
  assert.match(prompt, /Style only/);
  assert.match(prompt, /Not used in this scene/);
  assert.match(prompt, /Do not start building until the user has answered/);
  assert.match(prompt, /do not ask the user to upload it again/);
  void connectedBeats;
  console.log("Blender package: zip reading, junk skipped, damaged and oversize zips refused, manifest and file matching, prompt asks for one zip.");
})().catch(error => {console.error(error); process.exitCode = 1;});
