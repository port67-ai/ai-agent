import assert from "node:assert/strict";
import { blenderReturn, blenderSettings, connectedBeats } from "./factory-blender-fixtures";
import { changeBlender } from "../src/lib/factory/blender-production";
import { missingFiles, missingPackage, unresolvedDependencies, type BlenderHandoff, type BlenderReturn } from "../src/lib/factory/blender-handoff";
import { claudeBlenderPrompt } from "../src/lib/factory/blender-prompt";
import type { VideoPlan } from "../src/lib/factory/model";

// Producers link a dependency Claude could not check to an existing Project Asset, or mark it not used.
// These tests drive the same state machine as the API with a minimal in-memory plan.
const source = {projectId: "p1", sceneId: "vp1", shotId: "vp1-shot-0", sourceRevision: "rev", duration: 10, projectDuration: 10, aspectRatio: "16:9",
  current: connectedBeats, previous: null, next: null, context: null};
const original = Object.fromEntries(["cameraPosition", "cameraHeight", "cameraAngle", "cameraMovement", "lens", "subjectMovement", "subjectPosition",
  "timing", "lighting", "composition", "environment", "transition"].map(field => [field, field === "lens" ? "35mm" : "See approved context."])) as BlenderHandoff["original"];
const handoff: BlenderHandoff = {id: "h1", clip: 0, source, settings: blenderSettings, original, prompt: claudeBlenderPrompt(source, blenderSettings, original, "h1"),
  templateVersion: "1.2.0", createdAt: "2026-12-16T10:00:00Z", status: "exported", returns: []};
const plan = {id: "vp1", commissionId: "p1", generation: "gen_y", pipeline: {sourceKey: "k", duration: 10, aspectRatio: "16:9"},
  blender: {enabled: true, active: {"0": "h1"}, history: [handoff]}} as unknown as VideoPlan;
const library = ["img-natasha", "img-rose", "img-defender"];
const act = (action: string, data: Record<string, unknown>, actor = "producer-1") => changeBlender(plan, action, {id: "h1", ...data}, null, true, library, actor);
const latest = () => plan.blender!.history[0].returns.at(-1) as BlenderReturn;

const manifest = (revision: number, dependencies: {assetId: string; status: "available" | "missing"; detail: string}[]) =>
  ({...blenderReturn(handoff, revision), dependencies});
const missing = (assetId: string) => ({assetId, status: "missing" as const, detail: "Descriptor only"});

// 1. A missing dependency blocks approval and is the only problem listed under Resolve dependency.
act("blender-receive", {manifest: manifest(1, [missing("img-natasha"), missing("img-rose"), {assetId: "img-defender", status: "available", detail: "Inspected"}])});
assert.deepEqual(unresolvedDependencies(latest()).map(d => d.assetId), ["img-natasha", "img-rose"]);
assert.ok(missingPackage(handoff, latest()).includes("Resolve dependency img-natasha"));
assert.ok(!missingFiles(handoff, latest()).some(problem => problem.startsWith("Resolve dependency")), "file problems exclude dependencies");

// 2. Only the server's own list of Project Assets can be linked, for the latest return, for a missing dependency.
assert.throws(() => act("blender-resolve", {revision: 1, dependencyId: "img-natasha", imageId: "img-from-another-project"}), /Project Assets/);
assert.throws(() => act("blender-resolve", {revision: 2, dependencyId: "img-natasha", imageId: "img-natasha"}), /latest return/);
assert.throws(() => act("blender-resolve", {revision: 1, dependencyId: "img-defender", notUsed: true}), /missing/, "an available dependency needs no link");
assert.throws(() => act("blender-resolve", {revision: 1, dependencyId: "nope", notUsed: true}), /missing/);
assert.throws(() => act("blender-resolve", {revision: 1, dependencyId: "img-natasha", imageId: "img-natasha", notUsed: true}), /Project Assets/);
assert.throws(() => act("blender-resolve", {revision: 1, dependencyId: "img-natasha"}), /Project Assets/);
assert.equal(latest().resolutions, undefined, "rejected requests change nothing");

// 3. Linking to a Project Asset and marking not used both clear the dependency, and the server records who and when.
act("blender-resolve", {revision: 1, dependencyId: "img-natasha", imageId: "img-natasha"}, "alex@port67");
let natasha = latest().resolutions!["img-natasha"];
assert.equal(natasha.kind, "asset");
assert.equal(natasha.kind === "asset" ? natasha.imageId : "", "img-natasha");
assert.equal(natasha.resolvedBy, "alex@port67");
assert.ok(Number.isFinite(Date.parse(natasha.resolvedAt)));
assert.deepEqual(unresolvedDependencies(latest()).map(d => d.assetId), ["img-rose"]);
assert.ok(missingPackage(handoff, latest()).includes("Resolve dependency img-rose"));
act("blender-resolve", {revision: 1, dependencyId: "img-rose", notUsed: true});
assert.equal(latest().resolutions!["img-rose"].kind, "not-used");
assert.deepEqual(unresolvedDependencies(latest()), []);
assert.ok(!missingPackage(handoff, latest()).some(problem => problem.startsWith("Resolve dependency")));

// 4. A link can be changed while the return is still awaiting approval.
act("blender-resolve", {revision: 1, dependencyId: "img-natasha", imageId: "img-rose"});
natasha = latest().resolutions!["img-natasha"];
assert.equal(natasha.kind === "asset" ? natasha.imageId : "", "img-rose");

// 5. A corrected return keeps links for dependencies it still lists as missing, and drops the rest.
act("blender-receive", {manifest: manifest(2, [missing("img-natasha"), missing("img-new")])});
assert.deepEqual(Object.keys(latest().resolutions!), ["img-natasha"]);
assert.deepEqual(unresolvedDependencies(latest()).map(d => d.assetId), ["img-new"]);
assert.throws(() => act("blender-resolve", {revision: 1, dependencyId: "img-new", notUsed: true}), /latest return/, "the superseded return is closed");
act("blender-resolve", {revision: 2, dependencyId: "img-new", notUsed: true});
assert.deepEqual(unresolvedDependencies(latest()), []);

// 6. A return with no missing dependency needs no link, and resolving is refused once the handoff is approved.
act("blender-receive", {manifest: manifest(3, [])});
assert.equal(latest().resolutions, undefined);
handoff.status = "approved";
assert.throws(() => act("blender-resolve", {revision: 3, dependencyId: "img-natasha", notUsed: true}), /unavailable/);

console.log("Blender dependencies: link to a Project Asset or mark not used, server-validated, recorded, carried forward and required before approval.");
