import { unzip } from "./blender-zip";

export type PackageFile = {name: string; blob: Blob};
export const MANIFEST_MAX_BYTES = 62000;

// Flattens the chosen files and any zips into one list, so one upload can carry the whole return package.
export async function collectPackage(picked: File[]): Promise<PackageFile[]> {
  const files: PackageFile[] = [];
  for (const file of picked) {
    if (/\.zip$/i.test(file.name)) for (const entry of await unzip(await file.arrayBuffer())) files.push({name: entry.name, blob: new Blob([entry.bytes as BlobPart])});
    else files.push({name: file.name, blob: file});
  }
  const seen = new Set<string>();
  for (const file of files) {
    const key = file.name.toLowerCase();
    if (seen.has(key)) throw Error(`The package holds two files called ${file.name}. Keep one.`);
    seen.add(key);
  }
  return files;
}

export function findManifest(files: PackageFile[]): PackageFile {
  const json = files.filter(f => /\.json$/i.test(f.name));
  if (!json.length) throw Error("No manifest found. Include manifest.json in the zip, or select it with the files.");
  const named = json.filter(f => /manifest/i.test(f.name));
  const pick = named.length === 1 ? named : json;
  if (pick.length !== 1) throw Error("More than one .json file found. Keep only the manifest.");
  if (pick[0].blob.size > MANIFEST_MAX_BYTES) throw Error("Manifest must be under 62 KB");
  return pick[0];
}

export function matchOutputs<T extends {filename: string}>(outputs: T[], files: PackageFile[], manifestName: string) {
  const byName = new Map(files.map(f => [f.name.toLowerCase(), f]));
  const matched: {output: T; file: PackageFile}[] = [];
  const missing: string[] = [];
  for (const output of outputs) {
    const file = byName.get(output.filename.toLowerCase());
    if (file) matched.push({output, file}); else missing.push(output.filename);
  }
  const used = new Set(matched.map(m => m.file.name.toLowerCase()));
  const unused = files.filter(f => f.name !== manifestName && !used.has(f.name.toLowerCase())).map(f => f.name);
  return {matched, missing, unused};
}
