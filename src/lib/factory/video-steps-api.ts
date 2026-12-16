import { handleBlenderFile, handleBlenderEndingFrame } from "./blender-files";
import { changeBlender, projectBlenderAssets } from "./blender-production";
import { randomUUID } from "node:crypto";
import { deleteImage, getImage, putImage, voiceReferenceKey } from "./video-image-store";
import { styleOf } from "./style-reference";
import type { Generation, Principal } from "./model";
import { repository } from "./repository";
import { CUSTOMERS_WORKSPACE } from "./customers";
import { CUSTOMER_ID, findCustomer } from "./customers-commands";
import { findCommission } from "./commissions-commands";
import { generationDef, generationKey } from "./commissions";
import { brandIntelWorkspace, realDeps, versionsOf, type Deps } from "./brand-intel-run";
import { currentVersion } from "./brand-intel";
import { effectivePrompt } from "./agent-settings";
import { STEP_SLOT, instructionText, narrativeBrief, templateDef, type VideoStep } from "./video-steps";
import { addChat, addReference, acceptReference, acceptSheet, addSheet, findPlan, planFor, removeReference, removeSheet, savePrompts, saveScript, storeParsed, updateReference, updateSheet } from "./video-steps-commands";
import { runVideoStep, videoWorkspace } from "./video-steps-run";
import { DEFAULT_SHEET_ASSETS, imagesOf, scriptAssetIds } from "./video-images";
import { renderVoiceReference } from "./video";
import { handlePipeline, pipelineIsCurrent } from "./video-pipeline";

// Video steps routes (CHG-0115). Producers and admins only. A plan belongs to one project and one age group, and the age group must have
// been saved and selected for direction on the project first.
//   GET  video/:customerId/:commissionId/:generation
//   POST video/:customerId/:commissionId/:generation  {action: reference-add | reference-update | reference-remove | reference-accept | script-save |
//        sheet-add | sheet-update | sheet-remove | sheet-accept | prompts-save | generate {step, instruction?, template?}}
/** Pictures of the selected project assets sent with the script and sheets calls (CHG-0146): at most six, each up to 3.5 MB, so every provider accepts them. */
const MAX_PICTURES = 6;
const PICTURE_MAX_BYTES = 3.5 * 1024 * 1024;
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
export const isVideoRoute = (path: string[]) => path[0] === "video";
export const isVoiceReferenceUpload = (request: Request, path: string[]) =>
  request.method === "POST" && isVideoRoute(path) && path.length === 5 && path[4] === "voice-reference";

export const isBlenderFileUpload = (request: Request, path: string[]) =>
  request.method === "POST" && isVideoRoute(path) && path.length === 5 && ["blender-file", "blender-ending-frame"].includes(path[4]);

async function voiceBytes(request: Request): Promise<Buffer> {
  const max = 24 * 1024 * 1024;
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Choose a WAV recording");
  const parts: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) return Buffer.concat(parts, length);
    length += value.length;
    if (length > max) {
      await reader.cancel();
      throw new Error("Voice recordings must be under 24 MB");
    }
    parts.push(value);
  }
}
/** Test seam only: replaces the model call. Never set in production code. */
export const testHooks: { deps?: Deps } = {};
const STEPS: VideoStep[] = ["references", "script", "sheets", "prompts"];

export async function handleVideo(request: Request, path: string[], a: Principal, data: Record<string, unknown>): Promise<Response> {
  if (a.role !== "operator") return json({ error: "Forbidden: producer or admin access required" }, 403);
  if (a.demo) return json({ error: "Video steps are not available in the synthetic demo" }, 403);
  const [, cid, commissionId, gen] = path;
  const voiceRoute = path.length === 5 && path[4] === "voice-reference";
  const voiceUpload = isVoiceReferenceUpload(request, path);
  const blenderFile = path.length === 5 && path[4] === "blender-file";
  const blenderAssets = path.length === 5 && path[4] === "blender-assets";
  const blenderEnding = path.length === 5 && path[4] === "blender-ending-frame";
  if ((path.length !== 4 && !voiceRoute && !blenderFile && !blenderAssets && !blenderEnding) || !CUSTOMER_ID.test(cid)) return json({ error: "Not found" }, 404);
  const actor = a.subject;
  const customer = findCustomer(await repository.read(CUSTOMERS_WORKSPACE), cid);
  const commission = findCommission(await repository.read(`factory-commissions-${cid}`), commissionId);
  const generation: Generation = generationKey(gen);
  const label = generationDef(generation)!.label;
  if (!commission.audience?.[generation] || !(commission.directionGenerations || []).includes(generation)) throw new Error(`Select ${label} for direction on the project first. Video steps start from a saved, selected age group.`);
  const ws = videoWorkspace(cid);
  const view = (p: ReturnType<typeof findPlan>) => json({ plan: p || null, commission: { id: commission.id, name: commission.name }, customer: { id: customer.id, name: customer.name }, generation, label });

  if (blenderAssets) {
    if (request.method !== "GET") return json({error: "Method not allowed"}, 405);
    return json({assets: projectBlenderAssets((await repository.read(ws)).videoPlans ?? [], commissionId)});
  }
  if (blenderEnding) {
    const dossier = request.method === "POST" ? currentVersion(versionsOf(await repository.read(brandIntelWorkspace(cid)))) : undefined;
    return handleBlenderEndingFrame(request, repository, {customerId: cid, projectId: commissionId, generation, ws, actor,
      isCurrent: (plan, db) => pipelineIsCurrent({customer, commission, generation, dossier}, plan, imagesOf(db, commissionId), styleOf(db, commissionId))});
  }
  if (blenderFile) return handleBlenderFile(request, repository, {customerId: cid, projectId: commissionId, generation, ws});

  if (voiceRoute) {
    const query = new URL(request.url).searchParams;
    const dossier = currentVersion(versionsOf(await repository.read(brandIntelWorkspace(cid))));
    const db = await repository.read(ws);
    const plan = findPlan(db, commissionId, generation);
    const voice = plan?.pipeline?.voice;
    const current = (candidate: NonNullable<typeof plan>, snapshot: typeof db) =>
      pipelineIsCurrent({customer, commission, generation, dossier}, candidate, imagesOf(snapshot, commissionId), styleOf(snapshot, commissionId));
    if (!plan || !voice?.accepted || !current(plan, db)) {
      return json({error: "Approve the current Voice Sheet to use its voice reference"}, voiceUpload ? 400 : 404);
    }
    const key = (id: string, extension: "wav" | "mp4") => voiceReferenceKey(cid, commissionId, id, extension);
    const download = (bytes: Buffer, seconds: number, format: "wav" | "mp4") =>
      new Response(new Uint8Array(bytes), {headers: {
        "content-type": format === "wav" ? "audio/wav" : "video/mp4",
        "content-disposition": `attachment; filename="voice-reference-${seconds}s.${format}"`,
        "cache-control": "private, no-store", "x-content-type-options": "nosniff",
      }});
    if (!voiceUpload) {
      const saved = plan.voiceReference;
      const format = query.get("format") ?? "mp4";
      if (request.method !== "GET" || !saved || saved.revision !== voice.revision || (format !== "wav" && format !== "mp4")) {
        return json({error: "Voice reference not found"}, 404);
      }
      return download(await getImage(key(saved.id, format)), saved.seconds, format);
    }
    if (query.get("rights") !== "confirmed") throw new Error("Confirm you have permission to use this recording");

    const recording = await voiceBytes(request);
    const {video, seconds} = await renderVoiceReference(recording);
    const id = randomUUID();
    const wavKey = key(id, "wav"), mp4Key = key(id, "mp4");
    let previousId: string | undefined;
    try {
      await putImage(wavKey, recording, "audio/wav");
      await putImage(mp4Key, video, "video/mp4");
      previousId = await repository.mutate(ws, snapshot => {
        const latest = findPlan(snapshot, commissionId, generation);
        if (!latest || latest.pipeline?.voice?.revision !== voice.revision || !current(latest, snapshot) ||
            latest.voiceReference?.id !== plan.voiceReference?.id) {
          throw new Error("The Voice Sheet or saved reference changed. Reload and try again.");
        }
        const previous = latest.voiceReference?.id;
        latest.voiceReference = {id, revision: voice.revision, seconds, savedAt: new Date().toISOString(), savedBy: actor};
        return previous ?? null;
      }) ?? undefined;
    } catch (error) {
      await Promise.all([deleteImage(wavKey), deleteImage(mp4Key)]);
      throw error;
    }
    if (previousId) await Promise.all([deleteImage(key(previousId, "wav")), deleteImage(key(previousId, "mp4"))]);
    return download(video, seconds, "mp4");
  }

  if (request.method === "GET") return view(findPlan(await repository.read(ws), commissionId, generation));
  const action = typeof data.action === "string" ? data.action : "";

  if (action.startsWith("blender-")) {
    const dossier = currentVersion(versionsOf(await repository.read(brandIntelWorkspace(cid))));
    return view(await repository.mutate(ws, db => {
      const plan = findPlan(db, commissionId, generation);
      if (!plan) throw Error("Save a video plan first");
      const images = imagesOf(db, commissionId);
      const style = styleOf(db, commissionId);
      const accepted = (stage: "info" | "story" | "scene" | "voice") => plan.pipeline?.[stage]?.accepted ? plan.pipeline[stage]?.text : null;
      const reuse = data.reuse ?? [];
      if (!Array.isArray(reuse) || reuse.length > 24) throw Error("Select up to 24 reusable Blender assets");
      const reusableBlenderAssets = projectBlenderAssets(db.videoPlans ?? [], commissionId).filter(asset =>
        reuse.includes(asset.handoffId + ":" + asset.assetId));
      if (reusableBlenderAssets.length !== reuse.length) throw Error("A reusable asset is no longer available for this project");
      const context = {
        project: commission.name, customer: customer.name, audience: label, brief: commission.brief,
        redLines: customer.redLines, projectInformation: accepted("info"), storyBible: accepted("story"),
        sceneCraft: accepted("scene"), voiceSheet: accepted("voice"),
        references: plan.references.filter(r => r.accepted).map(({id, title, why, palette, composition, camera, film, lens}) =>
          ({id, title, why, palette, composition, camera, film, lens})),
        assets: images.map(({id, name, title, category, description, profile}) => ({id, name, title, category, description, locks: profile?.locks})),
        style: style ? {imageId: style.imageId, fields: style.fields, notes: style.notes} : null,
        reusableBlenderAssets,
        approvedLearnings: plan.blender?.history.flatMap(h => h.returns.filter(r =>
          r.manifest.returnedRevision === h.approvedRevision && r.manifest.learnings).map(r => r.manifest.learnings)).slice(-8),
      };
      changeBlender(plan, action, data, context, pipelineIsCurrent({customer, commission, generation, dossier}, plan, images, style), images.map(image => image.id), actor);
      return plan;
    }));
  }

  if (action === "pipeline-generate" || action === "pipeline-accept" || action === "pipeline-draft") {
    const dossier = currentVersion(versionsOf(await repository.read(brandIntelWorkspace(cid))));
    const base = testHooks.deps || realDeps(repository);
    const deps: Deps = testHooks.deps ? base : { ...base, enabled: () => process.env.PORT67_SYNTHESIS_ENABLED === "true" };
    return view(await handlePipeline(repository, { customer, commission, generation, dossier, actor, ws, deps }, data));
  }

  if (action === "generate") {
    const step = data.step as VideoStep;
    if (!STEPS.includes(step)) throw new Error("Unknown step");
    const snapshot = await repository.read(ws);
    const existing = findPlan(snapshot, commissionId, generation);
    const library = imagesOf(snapshot, commissionId);
    // CHG-0146: the project assets the script and sheets are written about. The script uses the producer's selection (or the saved one);
    // sheets use the saved script's selection, or without a script every person, product, location and prop image.
    const featuredIds = step === "script" ? scriptAssetIds(snapshot, commissionId, data.assetIds ?? existing?.script?.assetIds)
      : step === "sheets" ? (existing?.script?.assetIds?.length ? existing.script.assetIds.filter((id) => library.some((i) => i.id === id)) : library.filter((i) => i.category !== "Scene").slice(0, DEFAULT_SHEET_ASSETS).map((i) => i.id))
      : [];
    if (step === "prompts" && !existing?.script) throw new Error("Save a script first. This step is written from it.");
    if (step === "sheets" && !existing?.script && !featuredIds.length) throw new Error("Upload a project asset or save a script first. Sheets are written from them.");
    const featured = featuredIds.map((id) => library.find((i) => i.id === id)!);
    const pictures: { name: string; mime: string; base64: string }[] = [];
    for (const i of featured) {
      if (pictures.length >= MAX_PICTURES || i.bytes > PICTURE_MAX_BYTES) continue;
      try { pictures.push({ name: i.name, mime: i.mime, base64: (await getImage(i.storageKey)).toString("base64") }); } catch { /* described in words only */ }
    }
    if (step === "script" && data.template !== undefined && data.template !== "custom" && !templateDef(String(data.template))) throw new Error("Choose a template");
    const instruction = instructionText(data.instruction);
    const creative = step === "script" && "creativeBrief" in data ? narrativeBrief(data) : undefined;
    const revision = creative && typeof data.narrative === "string" && data.narrative.length <= 20000 ? data.narrative : undefined;
    const dossier = currentVersion(versionsOf(await repository.read(brandIntelWorkspace(cid))));
    const base = testHooks.deps || realDeps(repository);
    const deps: Deps = testHooks.deps ? base : { ...base, enabled: () => process.env.PORT67_SYNTHESIS_ENABLED === "true" };
    const body = (await effectivePrompt(repository, STEP_SLOT[step])).body;
    const revising = step === "script" && !!instruction && !!existing?.script && data.template === undefined;
    const images = library.map((i) => ({ name: i.name, description: i.description, title: i.title, category: i.category, locks: i.profile?.locks }));
    const { parsed, model, assetsShortened } = await runVideoStep(repository, { customer, commission, generation, plan: existing, dossier, images, style:styleOf(snapshot,commissionId), step, instruction: instruction || undefined, template: data.template as string | undefined, creative, revision,
      featured: featured.map((i) => ({ name: i.name, description: i.description, title: i.title, category: i.category, profile: i.profile })), pictures }, actor, deps, body);
    let draft: unknown = null;
    const plan = await repository.mutate(ws, (db) => {
      const p = planFor(db, commissionId, generation, actor);
      if ((step === "sheets" || step === "prompts") && p.script?.savedAt !== existing?.script?.savedAt) throw new Error("The saved script changed during generation. Try again.");
      if (parsed.step === "script") {
        addChat(p, instruction || (creative ? "Develop creative narrative" : `New script from the ${data.template === "custom" || !data.template ? "custom" : data.template + " second"} template`), parsed.notes || (revising ? "Revised." : "Drafted."), actor);
        draft = creative ? { title: creative.title, creativeBrief: creative.creativeBrief, narrative: parsed.narrative, notes: parsed.notes, assetIds: featuredIds } : { title: parsed.title, shots: parsed.shots, notes: parsed.notes };
      } else storeParsed(p, parsed, model, actor);
      return p;
    });
    const assetNotice = assetsShortened.length ? `${assetsShortened.length} of ${featured.length} asset profiles were shortened to keep the prompt a safe size (${assetsShortened.slice(0, 5).map((n) => "@" + n).join(", ")}${assetsShortened.length > 5 ? " and more" : ""}). The AI still saw their names and descriptions. Choose fewer assets for fuller profiles.` : "";
    return json({ plan, draft, model, label, ...(assetNotice ? { assetNotice } : {}) });
  }

  const plan = await repository.mutate(ws, (db) => {
    const p = planFor(db, commissionId, generation, actor);
    if (action === "reference-add") addReference(p, data, actor);
    else if (action === "reference-update") updateReference(p, data.id, data, actor);
    else if (action === "reference-remove") removeReference(p, data.id, actor);
    else if (action === "reference-accept") acceptReference(p, data.id, data.accepted, actor);
    else if (action === "script-save") saveScript(p, data, actor, scriptAssetIds(db, commissionId, data.assetIds));
    else if (action === "sheet-add") addSheet(p, data, actor);
    else if (action === "sheet-update") updateSheet(p, data.id, data, actor);
    else if (action === "sheet-remove") removeSheet(p, data.id, actor);
    else if (action === "sheet-accept") acceptSheet(p, data.id, data.accepted, actor);
    else if (action === "prompts-save") savePrompts(p, data, actor);
    else throw new Error("Unknown action");
    return p;
  });
  return view(plan);
}
