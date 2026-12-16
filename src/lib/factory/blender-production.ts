import { createHash, randomUUID } from "node:crypto";
import { BLENDER_TEMPLATE, SHOT_FIELDS, claudeBlenderPrompt, type BlenderSource, type ShotSpec } from "./blender-prompt";
import { blenderSettings, missingPackage, readManifest, type BlenderProduction, type DependencyResolution } from "./blender-handoff";
import type { VideoPlan } from "./model";
import { parseClips, pipelineClipLength } from "./video-segments";

export function creativeRevision(p: NonNullable<VideoPlan["pipeline"]>) {
  return createHash("sha256").update(JSON.stringify([p.sourceKey, p.duration, p.aspectRatio,
    ...(["info", "story", "scene", "voice", "beats"] as const).map(s => p[s]?.accepted ? p[s]?.revision : null)])).digest("hex");
}

export function activeBlender(plan: VideoPlan, clip: number) {
  const b = plan.blender;
  return b?.enabled ? b.history.find(h => h.id === b.active[String(clip)] && h.status !== "abandoned") : undefined;
}

export function technicalFor(plan: VideoPlan, clip: number) {
  return clip ? plan.pipeline?.technicalClips?.[String(clip)] : plan.pipeline?.technical;
}

export function currentVideoReview(plan: VideoPlan, handoff: NonNullable<ReturnType<typeof activeBlender>>) {
  const technical = technicalFor(plan, handoff.clip);
  if (!technical?.accepted || technical.blenderHandoffId !== handoff.id) return;
  return handoff.videoReviews?.find(review => review.id === handoff.approvedVideoReviewId && review.technicalRevision === technical.revision);
}

function precedingApproval(plan: VideoPlan, clip: number) {
  const prior = activeBlender(plan, clip - 1);
  if (!prior || prior.status !== "approved" || !plan.pipeline || prior.source.sourceRevision !== creativeRevision(plan.pipeline) || !precedingIsCurrent(plan, prior)) return;
  const manifest = prior.returns.find(r => r.manifest.returnedRevision === prior.approvedRevision)?.manifest;
  return manifest ? {manifest, video: currentVideoReview(plan, prior)} : undefined;
}

export function requiredGeneratedEnding(plan: VideoPlan, clip: number) {
  const handoff = activeBlender(plan, clip);
  if (!handoff?.source.precedingApproval?.endingFrameId) return;
  return precedingApproval(plan, clip)?.video;
}

function precedingIsCurrent(plan: VideoPlan, handoff: NonNullable<ReturnType<typeof activeBlender>>) {
  const dependency = handoff.source.precedingApproval;
  if (!dependency) return true;
  const prior = precedingApproval(plan, handoff.clip);
  return prior?.manifest.handoffId === dependency.handoffId && prior.manifest.returnedRevision === dependency.returnedRevision &&
    (!dependency.endingFrameId || prior.video?.id === dependency.endingFrameId);
}

export function invalidateDependentTechnical(plan: VideoPlan) {
  const b = plan.blender;
  if (!b?.enabled || !plan.pipeline?.technicalClips) return;
  for (const later of b.history) {
    if (b.active[String(later.clip)] === later.id && !precedingIsCurrent(plan, later)) {
      delete plan.pipeline.technicalClips[String(later.clip)];
    }
  }
}

export function approvedBlender(plan: VideoPlan, clip: number) {
  const h = activeBlender(plan, clip);
  if (!h) return;
  if (!plan.pipeline || h.source.sourceRevision !== creativeRevision(plan.pipeline)) throw Error("Blender export is stale. Review the current creative plan and generate a new handoff.");
  if (!precedingIsCurrent(plan, h)) throw Error("The preceding Blender approval changed. Create a fresh handoff with the new closing state.");
  const approved = h.returns.find(r => r.manifest.returnedRevision === h.approvedRevision);
  if (h.status !== "approved" || !approved) throw Error("Reconcile and approve the Blender handoff before technical generation, or disable Blender for this plan.");
  return approved;
}

export function changeBlender(plan: VideoPlan, action: string, d: Record<string, unknown>, context: unknown, current: boolean, appearanceAssetIds: string[] = [], actor = "") {
  const b: BlenderProduction = plan.blender ??= {enabled: false, active: {}, history: []};
  if (action === "blender-toggle") {
    if (typeof d.enabled !== "boolean") throw Error("Choose whether to use Blender");
    if (b.enabled !== d.enabled && plan.pipeline) {
      if (plan.pipeline.technical?.blenderHandoffId || (d.enabled && b.active["0"])) delete plan.pipeline.technical;
      for (const [clip, entry] of Object.entries(plan.pipeline.technicalClips ?? {})) {
        if (entry.blenderHandoffId || (d.enabled && b.active[clip])) delete plan.pipeline.technicalClips?.[clip];
      }
    }
    b.enabled = d.enabled;
    return;
  }
  if (action === "blender-share-assets") {
    const h = b.history.find(item => item.id === d.id && item.status === "approved");
    if (!h || typeof d.enabled !== "boolean") throw Error("Choose an approved package and a reuse setting");
    h.reuseWithinCustomer = d.enabled;
    return;
  }
  if (!b.enabled) throw Error("Enable Blender first");
  if (action === "blender-generate") {
    const p = plan.pipeline;
    if (!current || !p?.info?.accepted || !p.beats?.accepted ||
        (["story", "scene", "voice"] as const).some(s => p[s]) && !(["story", "scene", "voice"] as const).every(s => p[s]?.accepted)) throw Error("Approve current creative stages and the director’s beat script first");
    const clip = d.clip;
    const clips = p.segmented ? parseClips(p.beats.text, p.duration, pipelineClipLength(p)) : [];
    const selected = clips.find(c => c.index === clip);
    if (typeof clip !== "number" || (p.segmented ? !selected : clip !== 0)) throw Error("Choose an approved director clip");
    const duration = selected ? selected.end - selected.start : p.duration;
    const prior = activeBlender(plan, clip);
    if (prior && !["generated", "approved"].includes(prior.status) && prior.source.sourceRevision === creativeRevision(p) && precedingIsCurrent(plan, prior)) throw Error("Approve or abandon the current handoff before regenerating");
    const settings = blenderSettings(d.settings, duration);
    const previousApproval = precedingApproval(plan, clip);
    if ((settings.requirePrevious || settings.requireGeneratedEnding) && (clip <= 1 || !previousApproval)) throw Error("Approve the preceding Blender clip before exporting this dependent handoff");
    if (settings.requireGeneratedEnding && !previousApproval?.video) throw Error("Approve the preceding generated clip’s ending frame before exporting this handoff");
    const source: BlenderSource = {projectId: plan.commissionId, sceneId: plan.id, shotId: plan.id + "-shot-" + clip,
      sourceRevision: creativeRevision(p), duration, projectDuration: p.duration, aspectRatio: p.aspectRatio,
      current: selected?.text ?? p.beats.text, previous: selected && clip > 1 ? {beat: clips[clip - 2]?.text,
        approvedBlenderClosing: previousApproval?.manifest.continuity.closing ?? null,
        acceptedGeneratedEnding: previousApproval?.video?.assessment ?? null} : null,
      next: selected ? clips[clip]?.text ?? null : null, context, appearanceAssetIds,
      ...((settings.requirePrevious || settings.requireGeneratedEnding) && previousApproval ? {precedingApproval: {
        handoffId: previousApproval.manifest.handoffId, returnedRevision: previousApproval.manifest.returnedRevision,
        ...(settings.requireGeneratedEnding && previousApproval.video ? {endingFrameId: previousApproval.video.id} : {}),
      }} : {})};
    if (clip <= 1 && settings.overlap) throw Error("Incoming overlap requires a preceding clip");
    const beat = selected?.text ?? p.beats.text;
    const label = (field: string) => field.replace(/[A-Z]/g, letter => " " + letter.toLowerCase());
    const original = Object.fromEntries(SHOT_FIELDS.map(field => {
      const explicit = beat.match(new RegExp("^" + label(field) + ":[ \t]*(.+)$", "im"))?.[1]?.trim();
      const fallback = field === "timing" ? `${duration}s approved clip. See timed director beat script.` :
        field === "transition" && selected ? selected.transition : "See approved context. No structured value supplied.";
      return [field, explicit || fallback];
    })) as ShotSpec;
    const id = randomUUID();
    const prompt = claudeBlenderPrompt(source, settings, original, id);
    // The full exported context is in the immutable prompt; retain only lineage and clip data separately.
    b.history.push({id, clip, source: {...source, context: null}, settings, original, prompt, templateVersion: BLENDER_TEMPLATE,
      createdAt: new Date().toISOString(), status: "generated", returns: []});
    b.active[String(clip)] = id;
    if (clip) delete p.technicalClips?.[String(clip)];
    else delete p.technical;
    invalidateDependentTechnical(plan);
    return;
  }

  const h = b.history.find(item => item.id === d.id);
  if (!h || b.active[String(h.clip)] !== h.id || h.status === "abandoned") throw Error("Select the active handoff");
  const fresh = current && plan.pipeline && h.source.sourceRevision === creativeRevision(plan.pipeline) && precedingIsCurrent(plan, h);
  if (action === "blender-export" && (h.status === "generated" || h.status === "exported")) {
    if (!fresh) throw Error("The creative plan changed. Generate a new handoff.");
    h.status = "exported";
  } else if (action === "blender-start" && ["exported", "checkpoint"].includes(h.status)) {
    h.status = "in-progress";
  } else if (action === "blender-checkpoint" && ["exported", "in-progress", "checkpoint"].includes(h.status)) {
    if (typeof d.notes !== "string" || !d.notes.trim() || d.notes.length > 3000) throw Error("Enter checkpoint resume notes");
    h.checkpoint = d.notes.trim();
    h.status = "checkpoint";
  } else if (action === "blender-receive" && ["exported", "in-progress", "checkpoint", "received"].includes(h.status)) {
    const manifest = readManifest(d.manifest, h);
    const previous = h.returns.at(-1);
    const files = Object.fromEntries(manifest.outputs.flatMap(o => {
      const file = previous && Object.hasOwn(previous.files, o.assetId) ? previous.files[o.assetId] : undefined;
      // Only carry files explicitly identified as the same asset in a corrected manifest.
      return file && previous?.manifest.outputs.some(old => old.assetId === o.assetId && old.filename === o.filename && old.role === o.role) ? [[o.assetId, file]] : [];
    }));
    // A producer's link to a Project Asset carries forward while a corrected return still lists the same dependency as missing.
    const resolutions = Object.fromEntries(manifest.dependencies.flatMap(dependency => {
      const earlier = dependency.status === "missing" ? previous?.resolutions?.[dependency.assetId] : undefined;
      return earlier ? [[dependency.assetId, earlier]] : [];
    }));
    h.returns.push({manifest, files, ...(Object.keys(resolutions).length ? {resolutions} : {})});
    h.status = "received";
  } else if (action === "blender-resolve" && h.status === "received") {
    // appearanceAssetIds is the server's own list of this project's Project Assets, so a client cannot link an image from elsewhere.
    const returned = h.returns.at(-1);
    if (!returned || d.revision !== returned.manifest.returnedRevision) throw Error("Resolve dependencies on the latest return");
    const dependency = typeof d.dependencyId === "string" ?
      returned.manifest.dependencies.find(item => item.assetId === d.dependencyId && item.status === "missing") : undefined;
    if (!dependency) throw Error("Choose a dependency that the return lists as missing");
    const stamp = {resolvedAt: new Date().toISOString(), resolvedBy: actor};
    let resolution: DependencyResolution;
    if (d.notUsed === true && d.imageId === undefined) resolution = {kind: "not-used", ...stamp};
    else if (typeof d.imageId === "string" && d.notUsed === undefined && appearanceAssetIds.includes(d.imageId)) resolution = {kind: "asset", imageId: d.imageId, ...stamp};
    else throw Error("Choose an image from this project’s Project Assets, or mark the dependency as not used");
    (returned.resolutions ??= {})[dependency.assetId] = resolution;
  } else if (action === "blender-approve" && h.status === "received") {
    const returned = h.returns.at(-1);
    if (!fresh) throw Error("Upstream creative work changed. Review these changes against the current plan and generate a new handoff.");
    if (!returned || d.revision !== returned.manifest.returnedRevision || missingPackage(h, returned).length) throw Error("Review and complete the latest return package");
    if (d.continuityReviewed !== true) throw Error("Confirm that adjoining shot continuity has been reviewed");
    h.approvedRevision = returned.manifest.returnedRevision;
    h.status = "approved";
  } else if (action === "blender-abandon" && h.status !== "approved") {
    h.status = "abandoned";
  } else {
    throw Error("That action is unavailable for the current handoff state");
  }
  if (plan.pipeline) {
    if (h.clip) delete plan.pipeline.technicalClips?.[String(h.clip)];
    else delete plan.pipeline.technical;
  }
}

export function projectBlenderAssets(plans: VideoPlan[], targetProject: string) {
  return plans.flatMap(plan => (plan.blender?.history ?? []).flatMap(h => {
    if (h.status !== "approved" || (plan.commissionId !== targetProject && !h.reuseWithinCustomer)) return [];
    const returned = h.returns.find(r => r.manifest.returnedRevision === h.approvedRevision);
    if (!returned) return [];
    return (returned.manifest.assets ?? []).flatMap(asset => {
      const file = returned.manifest.outputs.find(output => output.assetId === asset.outputAssetId);
      if (!file || !Object.hasOwn(returned.files, file.assetId)) return [];
      return [{...asset, projectId: plan.commissionId, generation: plan.generation, handoffId: h.id,
        returnedRevision: returned.manifest.returnedRevision, filename: file.filename}];
    });
  })).slice(-60);
}
