import { alias, maxAttachments } from "./attachments";
import type { VideoTarget } from "./model";
import { BLENDER_TEMPLATE, OUTPUTS, REUSABLE_KINDS, SHOT_FIELDS, requiredOutputs, timeline, type BlenderSettings, type BlenderSource, type OutputRole, type ShotSpec, type TimedBeat } from "./blender-prompt";

type Output = {role: OutputRole; filename: string; assetId: string};
export type BlenderReusableAsset = {
  assetId: string; kind: typeof REUSABLE_KINDS[number]; purpose: "spatial" | "appearance" | "generated" | "source";
  name: string; detail: string; outputAssetId: string; appearanceAssetId: string;
};
export type BlenderVideoContinuity = {
  id: string; technicalRevision: string; mime: "image/png" | "image/jpeg" | "image/webp";
  bytes: number; reviewedAt: string; reviewedBy: string; assessment: string;
};
type Continuity = {status: "review" | "matched"; opening: string; closing: string; next: string};
export type Manifest = {
  schemaVersion: 1; handoffId: string; projectId: string; sceneId: string; shotId: string; sourceRevision: string;
  returnedRevision: number; templateVersion: string; createdAt: string; blenderVersion: string;
  targetDuration: number; renderedDuration: number; fps: number; resolution: number[]; aspectRatio: string;
  shot: ShotSpec; beats: TimedBeat[]; revisedPrompt: string; changeLog: string; outputs: Output[];
  assets?: BlenderReusableAsset[];
  dependencies: {assetId: string; detail: string; status: "available" | "missing"}[];
  continuity: Continuity; limitations: string; learnings: string; resume: string;
};
// A producer's answer to a dependency Claude reported as missing: link it to an image already in the project's
// Project Assets, or state that this scene does not use it. Stored beside the manifest, never inside it, and
// the identity of the producer is derived on the server.
export type DependencyResolution = {kind: "asset"; imageId: string; resolvedAt: string; resolvedBy: string} |
  {kind: "not-used"; resolvedAt: string; resolvedBy: string};
export type BlenderReturn = {manifest: Manifest; files: Record<string, {id: string; bytes: number}>; resolutions?: Record<string, DependencyResolution>};
export type BlenderHandoff = {
  id: string; clip: number; source: BlenderSource; settings: BlenderSettings; original: ShotSpec; prompt: string;
  templateVersion: string; createdAt: string;
  status: "generated" | "exported" | "in-progress" | "checkpoint" | "received" | "approved" | "abandoned";
  checkpoint?: string;
  returns: BlenderReturn[];
  approvedRevision?: number;
  reuseWithinCustomer?: boolean;
  videoReviews?: BlenderVideoContinuity[];
  approvedVideoReviewId?: string;
};
export type BlenderProduction = {enabled: boolean; active: Record<string, string>; history: BlenderHandoff[]};

const safeId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/;
const filename = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,94}\.[a-zA-Z0-9]{2,5}$/;
const extensions: Record<OutputRole, readonly string[]> = {
  blend: ["blend"], build: ["py"], blockout: ["mp4"], first: ["png", "jpg", "jpeg", "webp"],
  last: ["png", "jpg", "jpeg", "webp"], intermediate: ["png", "jpg", "jpeg", "webp"], depth: ["png"], mask: ["png"],
};
const record = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw Error("Expected an object");
  return v as Record<string, unknown>;
};
function str(v: unknown, limit: number, label: string, optional = false) {
  if (typeof v !== "string" || (!optional && !v.trim()) || v.length > limit) throw Error(`Invalid ${label} (maximum ${limit} characters)`);
  return v.trim();
}
function list(v: unknown, limit: number, label: string): unknown[] {
  if (!Array.isArray(v) || v.length > limit) throw Error(`Invalid ${label}`);
  return v;
}

export function blenderSettings(input: unknown, duration: number): BlenderSettings {
  const d = record(input);
  const {mode, fps, depth, mask, requirePrevious, requireGeneratedEnding} = d;
  if (mode !== "frames" && mode !== "animated" && mode !== "advanced") throw Error("Choose a Blender mode");
  if (typeof fps !== "number" || ![24, 25, 30, 48, 50, 60].includes(fps)) throw Error("Choose a supported preview frame rate");
  if (typeof depth !== "boolean" || typeof mask !== "boolean") throw Error("Select the optional pass settings");
  const seconds = (value: unknown, label: string, max: number) => {
    if (typeof value !== "number" || value < 0 || value > max || !Number.isInteger(value * fps)) throw Error(`Invalid ${label}; use a whole number of frames`);
    return value;
  };
  if (requirePrevious !== undefined && typeof requirePrevious !== "boolean") throw Error("Invalid preceding clip requirement");
  if (requireGeneratedEnding !== undefined && typeof requireGeneratedEnding !== "boolean") throw Error("Invalid generated frame requirement");
  return {mode, fps, depth, mask, requireGeneratedEnding: requireGeneratedEnding === true, requirePrevious: requirePrevious === true, handles: seconds(d.handles, "handles", 5),
    overlap: seconds(d.overlap, "overlap", Math.min(5, duration - 1)), camera: str(d.camera, 1000, "camera preferences", true),
    continuity: str(d.continuity, 1000, "continuity preferences", true)};
}

export function readManifest(input: unknown, h: BlenderHandoff): Manifest {
  const d = record(input);
  const { projectId, sceneId, shotId, sourceRevision, aspectRatio, duration } = h.source;
  const { fps } = h.settings;
  const timing = timeline(h.source, h.settings);
  const renderedDuration = timing.rendered;
  const expected = {schemaVersion: 1 as const, projectId, sceneId, shotId, sourceRevision, handoffId: h.id,
    templateVersion: h.templateVersion || BLENDER_TEMPLATE, aspectRatio, fps, targetDuration: duration, renderedDuration};
  for (const [field, value] of Object.entries(expected)) if (d[field] !== value) throw Error(`Manifest ${field} does not match the export`);
  const rev = d.returnedRevision;
  if (typeof rev !== "number" || !Number.isSafeInteger(rev) || rev <= (h.returns.at(-1)?.manifest.returnedRevision ?? 0)) throw Error("Use a new increasing returned revision");
  const createdAt = str(d.createdAt, 35, "creation time");
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(createdAt) || !Number.isFinite(Date.parse(createdAt))) throw Error("Use an ISO-8601 UTC creation time");
  const resolution = list(d.resolution, 2, "resolution").map(n => {
    if (typeof n !== "number" || !Number.isInteger(n) || n < 16 || n > 8192) throw Error("Invalid resolution");
    return n;
  });
  const [ratioWidth, ratioHeight] = aspectRatio.split(":").map(Number);
  if (resolution.length !== 2 || Math.abs(resolution[0] - resolution[1] * ratioWidth / ratioHeight) > 1) throw Error("Resolution does not match the aspect ratio");
  const outputs = list(d.outputs, 24, "outputs").map(value => {
    const o = record(value);
    const role = OUTPUTS.find(r => r === o.role);
    const name = str(o.filename, 100, "filename");
    const id = str(o.assetId, 96, "asset identifier");
    if (!role || !filename.test(name) || !safeId.test(id) || !extensions[role].includes(name.split(".").at(-1)!.toLowerCase())) throw Error("Invalid output type, filename or identifier");
    return {role, filename: name, assetId: id};
  });
  if (new Set(outputs.map(o => o.filename.toLowerCase())).size !== outputs.length || new Set(outputs.map(o => o.assetId)).size !== outputs.length) throw Error("Asset IDs and filenames must be unique");
  const assets = d.assets === undefined ? [] : list(d.assets, 24, "reusable assets").map(value => {
    const a = record(value);
    const kind = REUSABLE_KINDS.find(candidate => candidate === a.kind);
    const purpose = a.purpose;
    const assetId = str(a.assetId, 96, "reusable asset identifier");
    const outputAssetId = str(a.outputAssetId, 96, "reusable output identifier");
    const appearanceAssetId = str(a.appearanceAssetId, 96, "appearance identifier", true);
    if (!safeId.test(assetId) || !kind || (purpose !== "spatial" && purpose !== "appearance" && purpose !== "generated" && purpose !== "source")) throw Error("Invalid reusable asset classification");
    if (!outputs.some(o => o.assetId === outputAssetId)) throw Error("Reusable assets need an output listed in this manifest");
    if (appearanceAssetId && !h.source.appearanceAssetIds?.includes(appearanceAssetId)) throw Error("Appearance links must refer to an image from the exported project");
    return {assetId, kind, purpose: purpose as BlenderReusableAsset["purpose"], outputAssetId, appearanceAssetId,
      name: str(a.name, 120, "asset name"), detail: str(a.detail, 800, "asset detail")};
  });
  if (new Set(assets.map(a => a.assetId)).size !== assets.length) throw Error("Reusable asset IDs must be unique");
  const dependencies = list(d.dependencies, 24, "dependencies").map(value => {
    const o = record(value);
    const id = str(o.assetId, 96, "dependency identifier");
    const status = o.status;
    if (!safeId.test(id) || (status !== "available" && status !== "missing")) throw Error("Invalid dependency");
    return {assetId: id, status: status as "available" | "missing", detail: str(o.detail, 500, "dependency detail")};
  });
  if (new Set(dependencies.map(o => o.assetId)).size !== dependencies.length) throw Error("Dependency IDs must be unique");
  const c = record(d.continuity), status = c.status;
  if (status !== "review" && status !== "matched") throw Error("Invalid continuity status");
  let nextFrame = timing.visibleStartFrame;
  const beats = list(d.beats, 30, "timed beats").map(value => {
    const beat = record(value);
    const {startSeconds, endSeconds, startFrame, endFrame} = beat;
    const frameOffset = timing.visibleStartFrame - 1;
    if (typeof startSeconds !== "number" || typeof endSeconds !== "number" ||
      typeof startFrame !== "number" || typeof endFrame !== "number" ||
      !Number.isInteger(startFrame) || !Number.isInteger(endFrame) ||
      startFrame !== nextFrame || endFrame < startFrame || endFrame > timing.visibleEndFrame ||
      Math.abs(startSeconds * fps - (startFrame - frameOffset - 1)) > 0.0001 ||
      Math.abs(endSeconds * fps - (endFrame - frameOffset)) > 0.0001) throw Error("Timed beats must cover consecutive visible frames");
    nextFrame = endFrame + 1;
    return {startSeconds, endSeconds, startFrame, endFrame, subjectAction: str(beat.subjectAction, 400, "beat subject action"),
      cameraAction: str(beat.cameraAction, 400, "beat camera action"), objectAction: str(beat.objectAction, 400, "beat object action"),
      composition: str(beat.composition, 400, "beat composition"), endState: str(beat.endState, 400, "beat end state"), nextBeat: str(beat.nextBeat, 400, "next beat")};
  });
  if (nextFrame !== timing.visibleEndFrame + 1) throw Error("Timed beats must cover the entire approved clip");
  const sheet = record(d.shot);
  const shot = Object.fromEntries(SHOT_FIELDS.map(field => [field, str(sheet[field], 1400, field)])) as ShotSpec;
  return {...expected, returnedRevision: rev, createdAt, resolution, blenderVersion: str(d.blenderVersion, 80, "Blender version"),
    shot, beats, outputs, assets, dependencies, revisedPrompt: str(d.revisedPrompt, 24000, "revised prompt"), changeLog: str(d.changeLog, 6000, "change log"),
    continuity: {status, opening: str(c.opening, 2000, "opening state"), closing: str(c.closing, 2000, "closing state"), next: str(c.next, 2000, "next shot impact")},
    limitations: str(d.limitations, 2000, "limitations", true), learnings: str(d.learnings, 2000, "learnings", true),
    resume: str(d.resume, 2000, "resume instructions")};
}

// Dependencies Claude marked "missing" that the producer has not yet linked to a Project Asset or marked not used.
export function unresolvedDependencies(returned: BlenderReturn) {
  return returned.manifest.dependencies.filter(d => d.status === "missing" && !returned.resolutions?.[d.assetId]);
}

export function missingFiles(h: BlenderHandoff, returned: BlenderReturn) {
  return [
    ...requiredOutputs(h.settings).filter(role => !returned.manifest.outputs.some(o => o.role === role)).map(role => `Missing output role: ${role}`),
    ...returned.manifest.outputs.filter(o => !Object.hasOwn(returned.files, o.assetId)).map(o => `Upload ${o.filename}`),
  ];
}

export function missingPackage(h: BlenderHandoff, returned: BlenderReturn) {
  return [...missingFiles(h, returned), ...unresolvedDependencies(returned).map(d => `Resolve dependency ${d.assetId}`)];
}

export function shotChanges(original: ShotSpec, updated: ShotSpec) {
  return SHOT_FIELDS.filter(field => original[field] !== updated[field]).map(field => ({field, before: original[field], after: updated[field],
    review: field === "timing" || field === "transition" ? "Director’s beat script and adjoining shots" :
      field === "environment" || field === "subjectPosition" || field === "subjectMovement" ? "Scene Craft, Story Bible and adjoining shots" :
        "Scene Craft and adjoining shots"}));
}

// Capabilities are limited to the currently implemented manual upload contract.
export const blenderCapabilities = {
  "magi-2": {text: true, image: true, multipleImages: true, seconds: "4–30", ratios: "16:9, 9:16"},
  "seedance-2.5": {text: true, image: true, multipleImages: true, seconds: "4+ in Port67.ai; confirm provider limits", ratios: "Confirm provider limits"},
  happywan: {text: true, image: true, multipleImages: true, seconds: "2–40 in Port67.ai", ratios: "16:9, 9:16, 1:1"},
} as const;

export function blenderInputs(target: VideoTarget, approved: BlenderReturn, selected: number, ending?: BlenderVideoContinuity) {
  const imageRoles = ["first", "last", "intermediate"];
  const stills = approved.manifest.outputs.filter(o => imageRoles.includes(o.role));
  const files: Output[] = ending ? [{role: "first", filename: "accepted-ending." + ending.mime.slice(6), assetId: ending.id}, ...stills] : stills;
  const images = files.slice(0, Math.max(0, maxAttachments(target) - selected));
  return {images: images.map((o, n) => ({...o, attachment: alias(selected + n + 1, target)})),
    omitted: approved.manifest.outputs.filter(o => [...imageRoles,"blockout","depth","mask"].includes(o.role) && !images.includes(o))};
}
