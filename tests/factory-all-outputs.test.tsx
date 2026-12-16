import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { outputsPlan } from "../src/components/factory/all-outputs";
import { preparePackages } from "../src/components/factory/asset-downloads";
import { AllOutputs } from "../src/components/factory/AllOutputs";
import { outputGuide, startHere, type GuideInput } from "../src/lib/factory/output-guide";
import { HAPPYWAN_PROMPT_LIMIT } from "../src/lib/factory/video-prompt-skills";
import type { VideoPlan } from "../src/lib/factory/model";
import type { LibraryImage } from "../src/components/factory/ImageLibrary";
import { connectedBeats } from "./factory-blender-fixtures";

// CHG-0160: one download at the bottom of Technical generation prompt, and what to do with it in each video tool.
const image = (id: string, name: string, bytes = 1000) => ({id, name, title: name, category: "Person", mime: "image/png", bytes, commissionId: "c1", description: "", uploadedAt: "", uploadedBy: ""}) as unknown as LibraryImage;
const images = [image("a", "Natasha"), image("b", "Defender"), image("c", "Dog")];
const entry = (text: string, extra: Record<string, unknown> = {}) => ({text, accepted: true, revision: "r", generatedAt: "", by: "t", model: "m", videoTarget: "happywan", assetIds: ["a", "b"], ...extra});
const beats = {...entry("beats"), text: connectedBeats, videoTarget: undefined, assetIds: undefined};
const single = (technical: unknown, extra: Record<string, unknown> = {}) => ({id: "vp", commissionId: "c1", generation: "gen_y",
  pipeline: {sourceKey: "k", duration: 20, aspectRatio: "16:9", beats: {...beats, text: "A woman walks to a gate."}, technical, ...extra}}) as unknown as VideoPlan;
const clipped = (clips: Record<string, unknown>) => ({id: "vp", commissionId: "c1", generation: "gen_y",
  pipeline: {sourceKey: "k", duration: 20, clipSeconds: 10, segmented: true, aspectRatio: "16:9", beats, technicalClips: clips}}) as unknown as VideoPlan;

// 1. One prompt: everything accepted gives one package and a ready download.
const ok = outputsPlan("cust", single(entry("Use @Natasha at @Defender")), images);
assert.equal(ok.ready, true, ok.blockers.join(" | "));
assert.deepEqual(ok.packages.map(p => p.folder), [""]);
assert.deepEqual(ok.packages[0].images.map(i => i.id), ["a", "b"]);
assert.deepEqual(ok.packages[0].extras.map(x => x.name), ["prompt-to-paste.txt", "director-beats.txt", "generation-settings.txt"]);
assert.match(ok.packages[0].extras[2].text, /Model: happywan/);
assert.match(ok.packages[0].extras[2].text, /Duration: 20 seconds/);
assert.match(ok.readme, /^START HERE/);
assert.match(ok.readme, /WHAT IS IN THIS ZIP/);
assert.match(ok.readme, /HappyWan/);

// 2. Anything not accepted, not chosen or no longer in Project Assets blocks it, with a reason a producer can act on.
assert.match(outputsPlan("cust", single(undefined), images).blockers.join(" "), /generate the technical prompt/);
assert.match(outputsPlan("cust", single(entry("x", {accepted: false})), images).blockers.join(" "), /save and accept/);
assert.match(outputsPlan("cust", single(entry("x", {videoTarget: undefined})), images).blockers.join(" "), /choose a video production agent/);
assert.match(outputsPlan("cust", single(entry("x", {assetIds: ["a", "gone"]})), images).blockers.join(" "), /no longer in Project Assets/);
assert.equal(outputsPlan("cust", single(entry("x", {accepted: false})), images).ready, false);
assert.equal(outputsPlan("cust", {...single(entry("x")), pipeline: {...single(entry("x")).pipeline!, beats: undefined}} as VideoPlan, images).ready, false);
assert.equal(outputsPlan("cust", null, images).ready, false);

// 3. Clips: one folder per clip, each with its own numbering, and one guide per distinct video model.
const both = outputsPlan("cust", clipped({"1": entry("Clip one @Natasha", {videoTarget: "magi-2", assetIds: ["a"]}), "2": entry("Clip two @Dog", {assetIds: ["c", "a"]})}), images);
assert.equal(both.ready, true, both.blockers.join(" | "));
assert.deepEqual(both.packages.map(p => p.folder), ["clip-01", "clip-02"]);
assert.deepEqual(both.packages.map(p => p.target), ["magi-2", "happywan"]);
assert.deepEqual(both.guides.map(g => g.target).sort(), ["happywan", "magi-2"]);
assert.ok(both.packages[0].extras.some(x => x.name === "clip-01/prompt-to-paste.txt"));
assert.match(both.packages[1].extras[2].text, /Timeline: 10-20s/);
assert.match(both.packages[1].extras[2].text, /Opening: Match the actuator position/);
const half = outputsPlan("cust", clipped({"1": entry("one")}), images);
assert.equal(half.ready, false);
assert.match(half.blockers.join(" "), /Clip 2: generate the technical prompt/);

// 4. The ZIP keeps each clip's own numbering and tags, in its own folder.
const prepared = preparePackages(both.packages);
assert.deepEqual(prepared[0].filenames, ["clip-01/assets/01-Image1.png"]);
assert.deepEqual(prepared[1].filenames, ["clip-02/assets/01-image1.png", "clip-02/assets/02-image2.png"]);
assert.equal(prepared[1].manifestName, "clip-02/asset-manifest.txt");
assert.match(prepared[1].texts[0].text, /Clip two @image1/, "the prompt uses the tag that matches the file name");
assert.match(prepared[0].texts[0].text, /Clip one @Image1/);
assert.match(prepared[1].manifest, /UPLOAD ORDER/);
assert.throws(() => preparePackages([{...both.packages[0], images: [image("big", "Big", 151 * 1024 * 1024)]}]), /150 MB/);

// 5. Instructions name the right tag, tool and limit for each model, and never invent a menu.
const base: GuideInput = {target: "happywan", clips: 0, seconds: 20, aspectRatio: "16:9", prompts: [{label: "The prompt", text: "short"}], blender: false, voiceReference: false};
const words = (g: GuideInput) => outputGuide(g).steps.join("\n");
assert.match(words(base), /Higgsfield and choose HappyWan, in References mode/);
assert.match(words(base), /@image1/);
assert.match(words(base), /20 seconds and the aspect ratio to 16:9/);
assert.match(words(base), /within it/);
assert.match(words({...base, target: "magi-2"}), /Artlist or Higgsfield.*MAGI-2/);
assert.match(words({...base, target: "magi-2"}), /@Image1/);
assert.match(words({...base, target: "seedance-2.5"}), /Seedance 2\.5/);
assert.match(words({...base, target: "seedance-2.5"}), /@img1/);
assert.doesNotMatch(words({...base, target: "magi-2"}), /20,000/, "the character limit is HappyWan's only");
const long = "x".repeat(HAPPYWAN_PROMPT_LIMIT - 5) + " @image1 @image2";
assert.match(words({...base, prompts: [{label: "clip-02", text: long}]}), /clip-02 \(\d+,\d+\) is over that limit/);
assert.doesNotMatch(words(base), /Blender|voice reference/);
assert.match(words({...base, blender: true}), /blender-spatial-inputs\.txt/);
assert.match(words({...base, voiceReference: true}), /Voice Sheet stage/);
const clippedWords = words({...base, clips: 2, seconds: 10});
assert.match(clippedWords, /clip-01, clip-02/);
assert.match(clippedWords, /OPENING line of the next clip/);
for (const text of [words(base), words({...base, clips: 2, blender: true, voiceReference: true}), startHere([base], ["a"])]) assert.ok(!text.includes("—"), "no em dashes");
assert.match(startHere([base, {...base, target: "magi-2"}], ["assets"]), /WHAT TO DO WITH THESE FILES IN MAGI-2/);

// 6. The section: disabled with reasons until ready, enabled with the instructions once it is.
const render = (plan: VideoPlan) => renderToStaticMarkup(<AllOutputs plan={plan} cid="cust" images={images} busy={false}/>);
const notReady = render(single(entry("x", {accepted: false})));
assert.match(notReady, /Not ready yet/);
assert.match(notReady, /save and accept it/);
assert.match(notReady, /<button[^>]*disabled=""[^>]*>Download all outputs/);
const ready = render(single(entry("x")));
assert.doesNotMatch(ready, /Not ready yet/);
assert.doesNotMatch(ready, /<button[^>]*disabled=""[^>]*>Download all outputs/);
assert.match(ready, /What to do with these files in HappyWan/);
assert.match(ready, /Higgsfield/);
assert.match(render(clipped({"1": entry("one", {videoTarget: "magi-2", assetIds: ["a"]}), "2": entry("two")})), /What to do with these files in MAGI-2[\s\S]*What to do with these files in HappyWan/);

console.log("All outputs: readiness, one ZIP with per-clip folders and numbering, START-HERE and per-model instructions passed.");
