// The one download at the bottom of Technical generation prompt (CHG-0160). Pure planning from saved, accepted data only,
// so the ZIP always matches what was accepted and never a half-edited screen.
import type { VideoPlan, VideoTarget } from "@/lib/factory/model";
import { parseClips, pipelineClipLength } from "@/lib/factory/video-segments";
import { startHere, type GuideInput } from "@/lib/factory/output-guide";
import { approvedFrames, blenderBlocked, spatialReferenceReport } from "./BlenderProduction";
import { savedTarget } from "./VideoAgentPicker";
import type { LibraryImage } from "./ImageLibrary";

export type OutputPackage = {folder: string; images: LibraryImage[]; extras: {name: string; text: string}[]; target: VideoTarget};
export type OutputsPlan = {ready: boolean; blockers: string[]; packages: OutputPackage[]; guides: GuideInput[]; readme: string; zipName: string};

const settingsText = (target: string, seconds: number, ratio: string, accepted: boolean, lines: string[]) =>
  [`Model: ${target}`, `Duration: ${seconds} seconds`, `Aspect ratio: ${ratio}`, `Status: ${accepted ? "Accepted" : "Draft - review before use"}`, ...lines].join("\n");

export function outputsPlan(cid: string, plan: VideoPlan | null | undefined, images: LibraryImage[]): OutputsPlan {
  const p = plan?.pipeline;
  const none: OutputsPlan = {ready: false, blockers: [], packages: [], guides: [], readme: "", zipName: "video-outputs"};
  if (!plan || !p?.beats?.accepted) return {...none, blockers: ["Accept the director's beat script first."]};
  const blockers: string[] = [];
  const packages: OutputPackage[] = [];
  const clipLength = pipelineClipLength(p);
  let clips: ReturnType<typeof parseClips> = [];
  try {if (clipLength) clips = parseClips(p.beats.text, p.duration, clipLength);} catch (e) {return {...none, blockers: [(e as Error).message]};}
  const units = clipLength ? clips.map(c => ({index: c.index, seconds: c.end - c.start, beat: c.text, label: "Clip " + c.index,
    folder: "clip-" + String(c.index).padStart(2, "0"), entry: p.technicalClips?.[String(c.index)], extra: [`Timeline: ${c.start}-${c.end}s`, `Opening: ${c.opening}`, `Closing: ${c.closing}`, `Transition: ${c.transition}`]}))
    : [{index: 0, seconds: p.duration, beat: p.beats.text, label: "The technical prompt", folder: "", entry: p.technical, extra: [] as string[]}];
  for (const u of units) {
    const target = savedTarget(u.entry?.videoTarget);
    if (!u.entry) {blockers.push(`${u.label}: generate the technical prompt.`); continue;}
    if (!u.entry.accepted) blockers.push(`${u.label}: save and accept it.`);
    if (!target) {blockers.push(`${u.label}: choose a video production agent and regenerate.`); continue;}
    if (blenderBlocked(plan, u.index)) blockers.push(`${u.label}: approve or abandon its Blender handoff.`);
    const selected: LibraryImage[] = [];
    for (const id of u.entry.assetIds ?? []) {
      const image = images.find(i => i.id === id);
      if (image) selected.push(image); else blockers.push(`${u.label}: an image saved with it is no longer in Project Assets. Regenerate and accept again.`);
    }
    const frames = approvedFrames(cid, plan, u.index, target, selected.length);
    const report = spatialReferenceReport(plan, u.index, target, selected.length);
    const prefix = u.folder ? u.folder + "/" : "";
    packages.push({folder: u.folder, target, images: [...selected, ...frames], extras: [
      {name: prefix + "prompt-to-paste.txt", text: u.entry.text},
      {name: prefix + (clipLength ? "director-beat.txt" : "director-beats.txt"), text: u.beat},
      {name: prefix + "generation-settings.txt", text: settingsText(target, u.seconds, p.aspectRatio, u.entry.accepted, u.extra)},
      ...(report ? [{name: prefix + "blender-spatial-inputs.txt", text: report}] : [])]});
  }
  const guides: GuideInput[] = [...new Set(packages.map(pkg => pkg.target))].map(target => {
    const mine = packages.filter(pkg => pkg.target === target);
    return {target, clips: clipLength ? mine.length : 0, seconds: clipLength || p.duration, aspectRatio: p.aspectRatio,
      prompts: mine.map(pkg => ({label: pkg.folder || "The prompt", text: pkg.extras[0].text})), blender: mine.some(pkg => pkg.extras.some(x => x.name.endsWith("blender-spatial-inputs.txt"))),
      voiceReference: !!plan.voiceReference};
  });
  const contents = clipLength ? ["One folder per clip (clip-01, clip-02 ...). Each holds assets (numbered pictures), prompt-to-paste.txt, director-beat.txt, generation-settings.txt and asset-manifest.txt."]
    : ["assets: the numbered pictures to upload, in order", "prompt-to-paste.txt: the technical prompt, ready to paste", "director-beats.txt: the accepted beat script, for reference",
      "generation-settings.txt: model, length and aspect ratio", "asset-manifest.txt: which picture is which tag"];
  const ready = !blockers.length && packages.length === units.length;
  return {ready, blockers, packages, guides, readme: startHere(guides, contents), zipName: "all-video-outputs"};
}
