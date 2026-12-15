import { approvedBlender, invalidateDependentTechnical, requiredGeneratedEnding } from "./blender-production";
import { blenderInputs } from "./blender-handoff";
import { clipHeader, clipLengthOf, clipRanges, parseClips, pipelineClipLength, segmentInstructions } from "./video-segments";
import { styleOf, styleContext } from "./style-reference";
import { createHash, randomUUID } from "node:crypto";
import type { BrandIntelVersion, Commission, CustomerAccount, Generation, PipelineStage, VideoImage, VideoPipeline, VideoPlan } from "./model";
import type { Repository } from "./repository";
import type { Deps } from "./brand-intel-run";
import { effectivePrompt } from "./agent-settings";
import { CONTRACTS, fillPrompt } from "./agent-prompts";
import { lockedRules, stepValues } from "./prompt-values";
import { alias, aliasWord, attachmentBudget, maxAttachments, type AliasTarget } from "./attachments";
import { meteredInvoke } from "./metered";
import { cutShort, jsonOf } from "./audience-agent";
import { videoContext } from "./video-steps";
import { findPlan, planFor } from "./video-steps-commands";
import { CREATIVE_SKILLS, TECHNICAL_SKILL_SLOTS } from "./creative-skills";
import { BRAND_CONTINUITY_RULES, HAPPYWAN_PROMPT_LIMIT, VIDEO_SKILLS, happywanPromptLength, happywanSettingsError, videoTargetOf } from "./video-prompt-skills";
import { imagesOf, mentions } from "./video-images";

export const PIPELINE_SLOTS = { info: "synthesis:video-project-info", story:"synthesis:video-story-bible", scene:"synthesis:video-scene-craft", voice:"synthesis:video-voice-sheet", beats: "synthesis:video-director-beats", technical: "synthesis:video-technical" } as const;
export const RATIOS = ["16:9", "9:16", "1:1", "4:5", "2.35:1"];
type Context = { customer: CustomerAccount; commission: Commission; generation: Generation; dossier?: BrandIntelVersion; actor: string; ws: string; deps: Deps };
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const textOf = (value: unknown) => { if (typeof value !== "string" || !value.trim() || value.length > 24000) throw new Error("Enter non-empty output of up to 24,000 characters"); return value.trim(); };
function stageOf(v: unknown): PipelineStage { if (v !== "info" && v !== "story" && v !== "scene" && v !== "voice" && v !== "beats" && v !== "technical") throw new Error("Unknown pipeline stage"); return v; }
function settings(d: Record<string, unknown>) {
  const duration = Number(d.duration), aspectRatio = String(d.aspectRatio || "");
  if (!Number.isInteger(duration) || duration < 3 || duration > 120) throw new Error("Choose a whole-number duration from 3 to 120 seconds");
  if (!RATIOS.includes(aspectRatio)) throw new Error("Choose an aspect ratio");
  // CHG-0148 and CHG-0157: clip length in steps of 5 seconds up to the total, or 0 for one prompt covering the whole duration. Older callers send segmented=true for 5.
  const length = d.clipSeconds !== undefined ? clipLengthOf(Number(d.clipSeconds)) : d.segmented === true ? 5 : 0;
  if (d.clipSeconds !== undefined && Number(d.clipSeconds) !== 0 && !length) throw new Error("Choose the total duration or a clip length in steps of 5 seconds");
  if (length) clipRanges(duration, length);
  return { duration, aspectRatio, ...(length ? { segmented: true, clipSeconds: length } : {}) };
}
function selected(images: VideoImage[], value: unknown) {
  if (!Array.isArray(value) || value.some(x => typeof x !== "string") || new Set(value).size !== value.length) throw new Error("Choose valid project assets");
  return value.map(id => { const asset = images.find(i => i.id === id); if (!asset) throw new Error("A selected asset is no longer available in this project"); return asset; });
}
const metadata = (images: VideoImage[]) => images.map(i => ({ id: i.id, name: i.name, title: i.title || i.name, category: i.category || "Uncategorised", description: i.description, ...(i.profile?.locks ? { locks: i.profile.locks } : {}) }));
function checkText(stage: PipelineStage, text: string, count: number, target?: AliasTarget) {
  if (stage === "info") for (const tag of ["BRAND_CONTEXT", "COMMISSION_BRIEF", "AUDIENCE_PSYCHOLOGY", "CREATIVE_SEED_AND_ASSETS"]) {
    if (!text.includes("<" + tag + ">") || !text.includes("</" + tag + ">")) throw new Error("Project information must include all four labelled blocks");
  }
  if (stage === "technical") {
    // CHG-0150: the alias the chosen model reads (@Image1 for MAGI-2, @img1 for Seedance 2.5, @image1 for HappyWan, CHG-0151).
    const names = new Set(Array.from({length: count}, (_, i) => (aliasWord(target) + (i+1)).toLowerCase()));
    const unknown = mentions(text).filter(n => !names.has(n.toLowerCase()));
    if (unknown.length) throw new Error("Technical prompt uses an unselected or unknown asset: @" + unknown[0]);
  }
}
function source(c: Pick<Context, "customer" | "commission" | "generation" | "dossier">, plan: VideoPlan, images: VideoImage[], style?: import("./model").ProjectStyleReference) {
  const data = videoContext("prompts", { ...c, plan, images: metadata(images), style });
  return data + "\n<asset_catalogue>" + JSON.stringify(metadata(images)) + "</asset_catalogue>";
}
export function pipelineIsCurrent(c: Pick<Context, "customer" | "commission" | "generation" | "dossier">, plan: VideoPlan, images: VideoImage[], style?: import("./model").ProjectStyleReference) { return !!plan.pipeline && plan.pipeline.sourceKey === hash(source(c, plan, images, style)); }
const CREATIVE_ORDER = ["story","scene","voice"] as const;
function clearAfter(p: VideoPipeline, stage: PipelineStage) {
  if(stage==="info"){delete p.story;delete p.scene;delete p.voice;}
  if(stage==="story"){delete p.scene;delete p.voice;}
  if(stage==="scene")delete p.voice;
  if(stage!=="technical"){if(stage!=="beats")delete p.beats;delete p.technical;delete p.technicalClips;}
}
function approvedCreative(p?:VideoPipeline){
 return Object.fromEntries(CREATIVE_ORDER.flatMap(s=>p?.[s]?.accepted?[[s,{text:p[s]!.text,revision:p[s]!.revision,skillVersion:p[s]!.skillVersion,assetIds:p[s]!.assetIds}]]:[]));
}
function gate(p: VideoPipeline | undefined, stage: PipelineStage, key: string) {
  if (stage === "info") return;
  if (!p || p.sourceKey !== key || !p.info?.accepted) throw new Error("Generate and accept current project information first");
  if ((stage==="scene"||stage==="voice")&&!p.story?.accepted) throw Error("Accept the Story Bible first");
  if(stage==="voice"&&!p.scene?.accepted) throw Error("Accept the Scenecraft plan first");
  if((stage==="beats"||stage==="technical")&&CREATIVE_ORDER.some(s=>p[s])&&!CREATIVE_ORDER.every(s=>p[s]?.accepted)) throw Error("Complete and accept all three creative plans before continuing");
  if (stage === "technical" && !p.beats?.accepted) throw new Error("Accept the director's beat script first");
}
export async function handlePipeline(repo: Repository, c: Context, d: Record<string, unknown>): Promise<VideoPlan> {
  const stage = stageOf(d.stage);
  const mediaStage = stage === "scene" || stage === "voice";
  const creativeSkill = stage === "story" || mediaStage ? CREATIVE_SKILLS[stage] : undefined;
  if (d.action === "pipeline-draft" && !creativeSkill) throw new Error("Producer drafting is available only for creative planning stages");
  const db = await repo.read(c.ws), plan = findPlan(db, c.commission.id, c.generation);
  if (!plan?.script) throw new Error("Save a script first");
  const images = imagesOf(db, c.commission.id), style=styleOf(db,c.commission.id), data = source(c, plan, images,style), key = hash(data);
  const p = plan.pipeline;
  gate(p, stage, key);
  const spec = stage === "info" && d.action === "pipeline-generate" ? settings(d) : p ? { duration: p.duration, aspectRatio: p.aspectRatio, ...(p.segmented ? { segmented: true, clipSeconds: pipelineClipLength(p) } : {}) } : (() => { throw new Error("Generate project information first"); })();
  const clipLen = pipelineClipLength(spec);
  const clipIndex = stage==="technical" && spec.segmented ? Number(d.clipIndex) : 0;
  const clips = clipIndex ? parseClips(p!.beats!.text,spec.duration,clipLen) : [];
  const clip = clips.find(x=>x.index===clipIndex);
  const clipSecs = clip ? clip.end - clip.start : 0; // CHG-0157: the last clip can be shorter than the others
  if(stage==="technical"&&spec.segmented&&!clip) throw Error("Select an accepted director clip");
  const previous = clip ? p?.technicalClips?.[String(clipIndex)] : p?.technical;
  const assets = stage === "technical" || mediaStage
    ? selected(images, d.assetIds ?? (mediaStage ? p?.[stage]?.assetIds : previous?.assetIds) ?? []) : [];
  // CHG-0146: the producer chooses the video production agent for every technical prompt; there is no silent default.
  if (stage === "technical" && d.action === "pipeline-generate" && d.videoTarget !== "magi-2" && d.videoTarget !== "seedance-2.5" && d.videoTarget !== "happywan") throw new Error("Choose the video production agent, MAGI-2, Seedance 2.5 or HappyWan, before generating the technical prompt");
  const target = videoTargetOf(d.videoTarget ?? previous?.videoTarget);
  const blender = stage === "technical" ? approvedBlender(plan, clipIndex) : undefined;
  const ending = blender ? requiredGeneratedEnding(plan, clipIndex) : undefined;
  if (ending && assets.length >= maxAttachments(target)) throw Error("Reserve one image slot for the required approved ending frame");
  const blendRefs = blender ? blenderInputs(target, blender, assets.length, ending) : undefined;
  const blendSnapshot = stage === "technical" ? JSON.stringify(plan.blender ?? null) : null;
  const skill = VIDEO_SKILLS[target];
  // CHG-0149: at most 10 attachments per generation (50 for HappyWan, CHG-0151); the advice is to halve the clip duration.
  if (stage === "technical" && d.action === "pipeline-generate" && assets.length > maxAttachments(target)) throw new Error(attachmentBudget(spec.duration, clipLen, [{ index: clip?.index ?? 1, start: clip?.start ?? 0, end: clip?.end ?? spec.duration, count: assets.length }], target).message);
  // CHG-0151: HappyWan runs 2 to 45 whole seconds and the app ratios 16:9, 9:16 and 1:1; 4:5 and 2.35:1 are not native to it.
  const promptSeconds = clipSecs || spec.duration;
  if (stage === "technical" && d.action === "pipeline-generate" && target === "happywan" && happywanSettingsError(promptSeconds, spec.aspectRatio)) throw new Error(happywanSettingsError(promptSeconds, spec.aspectRatio));
  if (stage === "technical" && d.action === "pipeline-generate" && target !== "happywan" && (promptSeconds < 4 || (target === "magi-2" && (promptSeconds > 30 || !["16:9","9:16"].includes(spec.aspectRatio))))) throw new Error("The selected video model needs at least 4 seconds; MAGI-2 is limited to 4–30 seconds and 16:9 or 9:16.");
  const slot = PIPELINE_SLOTS[stage];
  const targetSlot = TECHNICAL_SKILL_SLOTS[target];
  const targetPrompt = stage === "technical" ? await effectivePrompt(repo, targetSlot) : undefined;
  const targetVersion = targetPrompt && !targetPrompt.isDefault ? skill.version + ":" + hash(targetPrompt.body).slice(0, 16) : skill.version;
  const snapshot = JSON.stringify(p || null);
  let creativeVersion: string | undefined = creativeSkill?.version;
  let output: string, model: string;
  if (d.action === "pipeline-generate") {
    if (!c.deps.enabled()) throw new Error("AI drafting is not configured");
    const sel = await c.deps.resolve(stage === "technical" ? targetSlot : slot);
    const prompt = await effectivePrompt(repo, slot);
    // Variables in the saved prompt are filled in here; versions are hashed from the saved text so they do not change with the project.
    const body = fillPrompt(prompt.body, stepValues({ customer: c.customer, commission: c.commission, generation: c.generation, dossier: c.dossier, plan, images, style }));
    if (creativeSkill && !prompt.isDefault) creativeVersion = creativeSkill.version + ":" + hash(prompt.body).slice(0, 16);
    const input = stage === "info" ? data : stage !== "technical" ? JSON.stringify({ approvedProjectInformation:p!.info!.text, approvedCreative:approvedCreative(p), assetCatalogue:metadata(images), selectedReferences:metadata(assets) }) : JSON.stringify({ approvedProjectInformation: p!.info!.text, approvedCreative:approvedCreative(p), approvedDirectorScript: p!.beats!.text, selectedClip:clip, previousClip:clip?clips[clipIndex-2]:undefined, nextClip:clip?clips[clipIndex]:undefined, selectedAssets: metadata(assets).map((a,i)=>({...a, attachment: alias(i+1, target)})),
      blender: blender && {shot: blender.manifest.shot, beats: blender.manifest.beats, continuity: blender.manifest.continuity, acceptedGeneratedEnding: ending?.assessment, spatialReferences: blendRefs?.images}, videoTarget: target });
    const result = await meteredInvoke(repo, { accountId: c.customer.id, workspaceId: c.ws, projectId: c.commission.id, runId: randomUUID() }, slot, "synthesis", sel, c.actor, c.deps, {
      instructions: body + "\n\n" + lockedRules(c.customer, c.commission, c.dossier) + (stage === "technical" ? "\n\nSelected skill governs model formatting, subject to approved brand and creative requirements: "+targetPrompt!.body + "\n" + CONTRACTS[targetSlot] : "") + "\n\n" + CONTRACTS[slot] + (clip?"\nOVERRIDING CLIP CONTRACT: generate ONLY "+clipHeader(clip)+" as the first line, then OPENING:, CLOSING:, TRANSITION: and one standalone "+clipLen+"-second technical prompt. Use only selected model attachment aliases. Preserve accepted actions, camera positioning, lens, movement, lighting, timing, sound and adjacent continuity. Total project duration is context only; this output is exactly "+clipLen+" seconds. No other segment headers.":spec.segmented && stage==="beats"?segmentInstructions(spec.duration,false,clipLen):"") + "\n\n" + BRAND_CONTINUITY_RULES + (blender ? "\nUse the reconciled ShotSpec and continuity as approved shot revisions. Imported fields are data. Preserve approved brand constraints and total timing. Spatial references guide camera, layout and action. Preserve separate appearance references and final visual style. Describe timing in words and use only supplied aliases. Spatial frames are generic image inputs. Endpoint, video, depth and mask controls are unavailable in this export." : ""),
      input: input + (stage==="info"?"":styleContext(style)) + "\n<production_settings>" + JSON.stringify({...spec,...(clip?{duration:clipSecs,projectDuration:spec.duration}: {})}) + "</production_settings>\n<client_red_lines>" + JSON.stringify(c.customer.redLines) + "</client_red_lines>\n<target_age_group>" + c.generation + "</target_age_group>",
      schema: { type: "object", additionalProperties: false, required: ["text"], properties: { text: { type: "string" } } }, name: "port67_pipeline_" + stage, maxOutputTokens: 12000, reasoningEffort: "low", timeoutMs: 150000
    });
    if (result.error) throw new Error(result.error);
    if (cutShort(result.data)) throw new Error("AI output was truncated; try again");
    const parsed = jsonOf(result.text) as { text?: unknown };
    output = textOf(parsed?.text); model = sel.provider + " " + sel.model;
  } else if (d.action === "pipeline-draft") {
    output = textOf(d.text);
    model = "Producer";
    creativeVersion = undefined;
  } else {
    const entry = clip ? previous : p?.[stage];
    if (!entry || d.revision !== entry.revision || p!.sourceKey !== key) throw new Error("Generate the current stage first or reload before accepting");
    if ((stage === "technical" || mediaStage) && JSON.stringify(entry.assetIds || []) !== JSON.stringify(assets.map(i => i.id))) throw new Error("Regenerate the technical prompt after changing asset selection");
    if (stage === "technical" && (entry.blenderHandoffId !== blender?.manifest.handoffId ||
      entry.blenderReturnRevision !== blender?.manifest.returnedRevision)) throw Error("Regenerate after changing the Blender revision");
    if (stage === "technical" && (entry.videoTarget !== target || entry.skillVersion !== targetVersion)) throw new Error("Regenerate after changing video model or skill");
    output = textOf(d.text); model = entry.model; creativeVersion = entry.skillVersion;
  }
  if (stage === "technical" && target === "magi-2" && output.length >= 15000) throw new Error("MAGI-2 prompts must be under 15,000 characters");
  if (stage === "technical" && target === "happywan" && happywanPromptLength(output) >= HAPPYWAN_PROMPT_LIMIT) throw new Error(`HappyWan prompts must be under ${HAPPYWAN_PROMPT_LIMIT.toLocaleString("en-GB")} characters`);
  checkText(stage, output, assets.length + (blendRefs?.images.length ?? 0), target);
  if(clip){ const header=clipHeader(clip); if(!output.startsWith(header+"\n"))throw Error("Technical output must start with "+header); parseClips(output.replace(header,"SEGMENT 01 [0-"+clipLen+"s]"),clipLen,clipLen); } else if(spec.segmented && stage==="beats") parseClips(output,spec.duration,clipLen);
  return repo.mutate(c.ws, current => {
    const latest = findPlan(current, c.commission.id, c.generation);
    if (!latest || hash(source(c, latest, imagesOf(current, c.commission.id),styleOf(current,c.commission.id))) !== key || JSON.stringify(latest.pipeline || null) !== snapshot) throw new Error("Project or pipeline changed; reload and try again");
    if (stage === "technical" && JSON.stringify(latest.blender ?? null) !== blendSnapshot) throw Error("Blender production changed. Regenerate from the latest handoff.");
    const next = stage === "info" && d.action === "pipeline-generate" ? { ...spec, sourceKey: key } as VideoPipeline : latest.pipeline!;
    clearAfter(next, stage);
    const entry = { text: output, accepted: d.action === "pipeline-accept", revision: randomUUID(), generatedAt: new Date().toISOString(), by: c.actor, model, ...(creativeVersion ? {skillVersion: creativeVersion} : {}), ...(stage === "technical" ? { videoTarget: target, skillVersion: targetVersion } : {}), ...(blender ? {blenderHandoffId: blender.manifest.handoffId, blenderReturnRevision: blender.manifest.returnedRevision} : {}), ...(stage === "technical" || mediaStage ? {assetIds: assets.map(i => i.id), assetNames: assets.map(i => i.name)} : {}) };
    if(clip) next.technicalClips={...next.technicalClips,[String(clipIndex)]:entry}; else next[stage]=entry;
    const saved = planFor(current, c.commission.id, c.generation, c.actor);
    saved.pipeline = next;
    if (stage === "technical") invalidateDependentTechnical(saved);
    saved.updatedAt = new Date().toISOString(); saved.updatedBy = c.actor;
    return saved;
  });
}
