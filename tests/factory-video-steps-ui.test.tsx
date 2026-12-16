import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PromptsSection, ReferencesSection, ScriptAssets, ScriptSection, SheetsSection } from "../src/components/factory/VideoStepsSections";
import { VideoAgentPicker } from "../src/components/factory/VideoAgentPicker";
import { ProductionSettings } from "../src/components/factory/ProductionSettings";
import type { VideoPlan } from "../src/lib/factory/model";

// Video steps sections (CHG-0115): static render checks.
const noop = async () => true;
const plan: VideoPlan = {
  id: "vp1", commissionId: "c1", generation: "gen_z",
  references: [
    { id: "r1", title: "Dawn window", link: "", why: "warm", palette: "amber", composition: "centred", camera: "static", film: "35mm", lens: "50mm", searchTerms: "bakery dawn", source: "producer", accepted: true, addedBy: "a", addedAt: "2026-11-25T10:00:00Z" },
    { id: "r2", title: "Flour cloud", link: "", why: "", palette: "", composition: "", camera: "", film: "", lens: "", searchTerms: "", source: "ai", accepted: false, addedBy: "ai", addedAt: "2026-11-25T10:00:00Z" },
  ],
  referenceSummary: "Warm and tactile.",
  script: { template: "15", title: "Morning", shots: [{ seconds: 5, visual: "Hands knead dough", line: "Fresh daily", onScreen: "" }], savedBy: "a", savedAt: "2026-11-25T10:00:00Z" },
  chat: [{ id: "k1", instruction: "faster hook", reply: "Done", at: "2026-11-25T10:00:00Z" }] as VideoPlan["chat"],
  sheets: [{ id: "s1", kind: "location", name: "Bakery", description: "Small brick bakery", details: "", source: "ai", accepted: false }] as VideoPlan["sheets"],
  prompts: { overall: "Warm film look", shots: [{ shot: 1, prompt: "Hands knead dough", negative: "text" }], generatedAt: "2026-11-25T09:00:00Z", by: "a", model: "openai test" },
  createdAt: "", updatedAt: "", updatedBy: "a",
};
const p = { busy: false, generating: false, onSave: noop, onGenerate: () => {} };

const refs = renderToStaticMarkup(<ReferencesSection plan={plan} {...p} />);
assert.match(refs, /Dawn window/);
assert.match(refs, /Accepted/);
assert.match(refs, /AI draft, not accepted/);
assert.match(refs, /Warm and tactile\./);
assert.match(refs, /Generate reference brief/);
assert.match(refs, /Add reference/);

const script = renderToStaticMarkup(<ScriptSection plan={plan} {...p} />);
assert.match(script, /Story, themes and creative expectations/);
assert.match(script, /Develop script with AI/);
assert.match(script, /Developed script/);
assert.doesNotMatch(script, /Start from template/);
assert.match(script, /Save script/);
assert.match(script, /Revise with AI/);
assert.match(script, /faster hook/);
const noScript = renderToStaticMarkup(<ScriptSection plan={null} {...p} />);
assert.match(noScript, /Only the saved script is used/);

const sheets = renderToStaticMarkup(<SheetsSection plan={plan} {...p} />);
assert.match(sheets, /Small brick bakery/);
assert.match(sheets, /AI draft, not accepted/);
assert.match(renderToStaticMarkup(<SheetsSection plan={{ ...plan, script: undefined }} {...p} />), /Upload a project asset or save a script first\./);
// CHG-0146: with project assets uploaded, sheets can be drafted before a script exists.
const fromAssets = renderToStaticMarkup(<SheetsSection plan={{ ...plan, script: undefined }} {...p} assetCount={2} />);
assert.match(fromAssets, /Draft sheets from the project assets/);
assert.doesNotMatch(fromAssets, /Upload a project asset or save a script first/);

const prompts = renderToStaticMarkup(<PromptsSection plan={plan} {...p} />);
assert.match(prompts, /Copy everything/);
assert.match(prompts, /Copy shot 1/);
assert.match(prompts, /Regenerate prompts/);
assert.match(prompts, /The script was saved after these prompts were generated/);
assert.doesNotMatch(renderToStaticMarkup(<PromptsSection plan={{ ...plan, script: { ...plan.script!, savedAt: "2026-11-25T08:00:00Z" } }} {...p} />), /saved after these prompts/);
// CHG-0146: the script picks its project assets; the video production agent is an explicit choice.
const lib = [{ id: "i1", commissionId: "c1", name: "bottle", title: "Eau de Parfum", category: "Product" as const, description: "Clear liquid", mime: "image/png" as const, bytes: 1, uploadedAt: "t", uploadedBy: "a" }];
const picker = renderToStaticMarkup(<ScriptAssets cid="cust" images={lib} value={["i1"]} onChange={() => {}} disabled={false} />);
assert.match(picker, /<legend>Project assets in this script<\/legend>/);
assert.match(picker, /1 selected/);
assert.match(picker, /<input type="checkbox" checked=""\/>/);
assert.match(picker, /up to 50\./);
assert.doesNotMatch(picker, /accept 10 attachments/, "no model hint at or under ten");
const many = Array.from({ length: 11 }, (_, i) => ({ ...lib[0], id: "m" + i, name: "m" + i }));
assert.match(renderToStaticMarkup(<ScriptAssets cid="cust" images={many} value={many.map((i) => i.id)} onChange={() => {}} disabled={false} />), /MAGI-2 and Seedance 2\.5 accept 10 attachments per generation, HappyWan up to 50/);
assert.match(picker, /Product · @bottle/);
assert.match(picker, /No detailed profile/);
assert.match(renderToStaticMarkup(<ScriptAssets cid="cust" images={[{ ...lib[0], profile: { detail: "Clear glass", filming: "", locks: "", unknowns: "", source: "ai", by: "a", at: "t" } }]} value={[]} onChange={() => {}} disabled={false} />), /title="Clear glass">Detailed profile</);
assert.match(renderToStaticMarkup(<ScriptAssets cid="cust" images={[]} value={[]} onChange={() => {}} disabled={false} />), /Upload the product, people and places in Project assets first/);
assert.match(renderToStaticMarkup(<ScriptSection plan={plan} {...p} cid="cust" images={lib} />), /Project assets in this script/);
const none = renderToStaticMarkup(<VideoAgentPicker value="" onChange={() => {}} />);
assert.match(none, /role="radio" aria-checked="false"[^>]*><strong> MAGI-2<\/strong>/);
assert.match(none, /Seedance 2\.5/);
assert.match(none, /Choose MAGI-2, Seedance 2\.5 or HappyWan to continue\./);
// CHG-0151: HappyWan is the third choice, with its own skill and limits.
assert.match(none, /HappyWan/);
assert.match(none, /Happycut V2 · happycut-v2-happydirector/);
assert.match(none, /2 to 45 seconds, 16:9, 9:16 or 1:1, up to 50 image references, native audio/);
const happy = renderToStaticMarkup(<VideoAgentPicker value="happywan" onChange={() => {}} />);
assert.match(happy, /aria-checked="true" class="w-agentpick-option selected"/);
assert.equal((happy.match(/aria-checked="true"/g) || []).length, 1, "only HappyWan is selected");
assert.match(happy, /<\/svg> HappyWan<\/strong>/, "the selected option shows the tick and its name");
assert.doesNotMatch(happy, /to continue/);
const magi = renderToStaticMarkup(<VideoAgentPicker value="magi-2" onChange={() => {}} />);
assert.match(magi, /aria-checked="true" class="w-agentpick-option selected"/);
assert.doesNotMatch(magi, /to continue/);
// CHG-0148: total duration or 5, 10 or 15 second clips, and aspect ratios with their best channels.
const ps = (duration: number, clip: number, ratio = "9:16") => renderToStaticMarkup(<ProductionSettings duration={duration} clip={clip} aspectRatio={ratio} disabled={false} onDuration={() => {}} onClip={() => {}} onRatio={() => {}} />);
const ten = ps(30, 10);
assert.match(ten, /<select aria-label="Clip duration">/);
for (const label of ["Total duration \\(one prompt\\)", "5-second clips", "10-second clips", "15-second clips", "25-second clips", "30 seconds \\(one clip\\)"]) assert.match(ten, new RegExp(`<option[^>]*>${label}</option>`));
assert.match(ten, /<option value="10" selected="">10-second clips<\/option>/);
assert.match(ten, /3 clips: 0–10s · 10–20s · 20–30s\. 9:16 Vertical, best for Stories, Reels, TikTok, YouTube Shorts\./);
assert.match(ps(15, 0, "16:9"), /One prompt for the full 15 seconds\. 16:9 Landscape, best for YouTube videos, presentations\./);
assert.match(ps(22, 10), /role="alert">10-second clips need a total duration divisible by 5/);
assert.match(ps(25, 10), /3 clips: 0–10s · 10–20s · 20–25s/, "CHG-0157: the last clip is shorter");
const fortyFive = ps(45, 15);
for (const n of [5, 10, 15, 20, 25, 30, 35, 40]) assert.match(fortyFive, new RegExp(`<option value="${n}"[^>]*>${n}-second clips</option>`), `${n} second clips offered`);
assert.match(fortyFive, /<option value="45"[^>]*>45 seconds \(one clip\)<\/option>/);
assert.doesNotMatch(fortyFive, /<option value="50"/);
assert.match(fortyFive, /3 clips: 0–15s · 15–30s · 30–45s/);
assert.match(ps(45, 35), /5 clips|2 clips: 0–35s · 35–45s/);
assert.match(ps(45, 35), /MAGI-2 takes 4 to 30 seconds per prompt, and clips here are 35/);
assert.match(ten, /<select aria-label="Aspect ratio">/);
for (const [r, best] of [["16:9", "Landscape: YouTube videos, presentations"], ["9:16", "Vertical: Stories, Reels, TikTok, YouTube Shorts"], ["1:1", "Square: Profile avatars, grid social feeds"], ["4:5", "Portrait: Vertical feed posts, such as Instagram portrait"], ["2.35:1", "Ultra-wide: Film and cinema"]])
  assert.match(ten, new RegExp(`<option value="${r.replace(".", "\\.")}"[^>]*>${r.replace(".", "\\.")} ${best}</option>`), r);
assert.match(ten, /<option value="9:16" selected="">/);
// CHG-0153: Project information advises which video agents fit the settings; the agent is still chosen at the technical prompt.
const fit45 = ps(45, 0, "16:9");
assert.match(fit45, /data-testid="engine-fit">Video agents that fit: HappyWan, Seedance 2\./);
assert.match(fit45, /MAGI-2 takes 4 to 30 seconds per prompt, and a single prompt here are 45\./);
assert.match(fit45, /You choose the agent at the technical prompt\./);
assert.match(ps(30, 10, "4:5"), /Video agents that fit: Seedance 2\.5\. HappyWan takes 16:9, 9:16, 1:1 only\. MAGI-2 takes 16:9 or 9:16 only\./);
assert.match(ps(30, 10, "16:9"), /To use HappyWan(?:'|&#x27;)s single long prompt, choose Total duration \(one prompt\)\./);
assert.doesNotMatch(ps(45, 0, "16:9"), /single long prompt/);
assert.doesNotMatch(ps(22, 10), /engine-fit/, "invalid settings show only the fix");
console.log("video-steps-ui: all assertions passed");
