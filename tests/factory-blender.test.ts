import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blenderBytes, blenderReturn, blenderSettings, connectedBeats } from "./factory-blender-fixtures";
import { blenderInputs, missingPackage, shotChanges } from "../src/lib/factory/blender-handoff";
import { timeline } from "../src/lib/factory/blender-prompt";

async function main() {
  const directory = await mkdtemp(join(tmpdir(), "port67-blender-"));
  process.env.PORT67_DATA_DIR = directory;
  process.env.PORT67_OPERATOR_PASSWORD = "test-only-blender-password";
  process.env.PORT67_SESSION_SECRET = "test-only-session-secret-with-at-least-32-characters";
  const { handleFactory } = await import("../src/lib/factory/service");
  const { testHooks } = await import("../src/lib/factory/video-steps-api");
  let cookie = "";
  async function call(path: string[], body?: unknown) {
    const headers: Record<string, string> = { origin: "http://localhost:3000", cookie };
    if (body !== undefined) headers["content-type"] = "application/json";
    const response = await handleFactory(new Request("http://localhost:3000/api/factory/" + path.join("/"), { method: body !== undefined ? "POST" : "GET", headers, body: body === undefined ? undefined : JSON.stringify(body) }), path);
    const set = response.headers.get("set-cookie");
    if (set) { const pair = set.split(";")[0]; const name = pair.split("=")[0]; cookie = [...cookie.split(";").map((s) => s.trim()).filter((s) => s && !s.startsWith(name + "=")), pair].join("; "); }
    return response;
  }
  const post = (p: string, b: unknown) => call(p.split("/"), b);
  const get = (p: string) => call(p.split("/"));
  await get("session");
  assert.equal((await post("login", {password: process.env.PORT67_OPERATOR_PASSWORD})).status, 200);
  const cid = (await (await post("customers", {name: "Aperture Engineering"})).json()).customer.id;
  const id = (await (await post(`commissions/${cid}`, {name: "Optical actuator"})).json()).commission.id;
  const base = `video/${cid}/${id}`;
  await post(`commissions/${cid}/${id}`, {action: "audience-save", generation: "gen_y", answers: {who: "Instrumentation buyers"}});
  await post(`commissions/${cid}/${id}`, {action: "direction", generations: ["gen_y"]});
  const save = await post(`${base}/gen_y`, {action: "script-save", template: "custom", title: "Optical actuator", creativeBrief: "Calibration on a test bench", narrative: "An actuator moves to its datum."});
  assert.equal(save.status, 200);
  const syntheticCredential = "ghp_" + "x".repeat(32);
  const info = "<BRAND_CONTEXT>Aperture</BRAND_CONTEXT>\n<COMMISSION_BRIEF>Optical actuator</COMMISSION_BRIEF>\n<AUDIENCE_PSYCHOLOGY>Instrumentation buyers</AUDIENCE_PSYCHOLOGY>\n<CREATIVE_SEED_AND_ASSETS>Test bench " + syntheticCredential + "</CREATIVE_SEED_AND_ASSETS>";
  const seen: {input: string}[] = [];
  let override = {text: info};
  testHooks.deps = {
    enabled: () => true, today: () => "2026-12-09",
    resolve: async () => ({provider: "openai", model: "fixture", key: "fixture"}),
    invoke: async (_selection, request) => {
      seen.push({input: request.input});
      return {text: JSON.stringify(override), usage: {}, provider: "openai", model: "fixture"};
    },
  };
  const pipe = (stage: string, action: string, extra: Record<string, unknown> = {}) => post(`${base}/gen_y`, {action, stage, ...extra});
  async function saveStage(stage: string, action: string, extra: Record<string, unknown> = {}) {
    const result = await pipe(stage, action, extra);
    const body = await result.json();
    assert.equal(result.status, 200, JSON.stringify(body));
    return body.plan.pipeline;
  }
  // Connected two-shot Blender round trip through the real API and local repository.
  let pipeline = await saveStage("info", "pipeline-generate", {duration: 20, aspectRatio: "16:9", clipSeconds: 10});
  pipeline = await saveStage("info", "pipeline-accept", {revision: pipeline.info.revision, text: info});
  override = {text: connectedBeats};
  pipeline = await saveStage("beats", "pipeline-generate");
  pipeline = await saveStage("beats", "pipeline-accept", {revision: pipeline.beats.revision, text: connectedBeats});
  const blend = (action: string, extra: Record<string, unknown> = {}) => post(`${base}/gen_y`, {action: "blender-" + action, ...extra});
  assert.equal((await blend("toggle", {enabled: true})).status, 200);
  assert.equal((await blend("generate", {clip: 2, settings: {...blenderSettings, requirePrevious: true}})).status, 400);
  const generated = await blend("generate", {clip: 1, settings: blenderSettings});
  assert.equal(generated.status, 200);
  const handoff = (await generated.json()).plan.blender.history[0];
  const hid = handoff.id;
  assert.equal(timeline(handoff.source, handoff.settings).frames.count, 240);
  assert.equal(timeline(handoff.source, {...blenderSettings, overlap: 1}).visibleContributionAfterIncomingOverlap + 10, 19);
  for (const section of "ABCDEFGHIJ") assert.match(handoff.prompt, new RegExp("## " + section + "\\."));
  for (const fragment of ["FINALISE BLENDER HANDOFF", "SAVE BLENDER CHECKPOINT", "REVIEW PRODUCTION CHANGES", "35mm", "SEGMENT 02", "exactly 240 frames"]) assert.ok(handoff.prompt.includes(fragment), fragment);
  assert.ok(!handoff.prompt.includes(syntheticCredential));
  assert.match(handoff.prompt, /redacted credential/);
  assert.equal((await blend("approve", {id: hid})).status, 400);
  assert.equal((await blend("export", {id: hid})).status, 200);
  assert.equal((await blend("checkpoint", {id: hid, notes: "Resume on frame 125"})).status, 200);
  let snapshot = (await (await get(`${base}/gen_y`)).json()).plan;
  assert.equal(snapshot.blender.history[0].status, "checkpoint");
  assert.equal(snapshot.blender.history[0].checkpoint, "Resume on frame 125");
  assert.equal((await pipe("technical", "pipeline-generate", {clipIndex: 1, videoTarget: "magi-2"})).status, 400);
  const manifest = blenderReturn(handoff);
  for (const patch of [{projectId: "another-project"}, {sceneId: "another-scene"}, {sourceRevision: "wrong"}, {fps: 30}, {resolution: [1080, 1920]}, {beats: []}, {outputs: [{role: "first", filename: "../first.png", assetId: "first"}]}]) {
    assert.equal((await blend("receive", {id: hid, manifest: {...manifest, ...patch}})).status, 400);
  }
  assert.equal((await blend("receive", {id: hid, manifest: {...manifest, outputs: [], assets: []}})).status, 200);
  assert.equal((await blend("approve", {id: hid, revision: 1, continuityReviewed: true})).status, 400);
  const corrected = {...manifest, returnedRevision: 2};
  assert.equal((await blend("receive", {id: hid, manifest: corrected})).status, 200);
  async function file(role: string, bytes?: Buffer, route = `${base}/gen_y/blender-file`, handoffId = hid, revision = 2) {
    const url = "http://localhost:3000/api/factory/" + route + "?" + new URLSearchParams({handoff: handoffId, revision: String(revision), asset: role});
    return handleFactory(new Request(url, {method: bytes ? "POST" : "GET", headers: {origin: "http://localhost:3000", cookie}, body: bytes ? new Uint8Array(bytes) : undefined}), route.split("/"));
  }
  assert.equal((await file("first", Buffer.from("Not a PNG"))).status, 400);
  for (const [role, bytes] of Object.entries(blenderBytes)) assert.equal((await file(role, bytes)).status, 201, role);
  assert.equal((await file("first", blenderBytes.first)).status, 400, "uploads are immutable");
  const download = await file("build");
  assert.match(download.headers.get("content-disposition") ?? "", /^attachment/);
  assert.equal(download.headers.get("content-type"), "application/octet-stream");
  const otherCustomer = (await (await post("customers", {name: "Other customer"})).json()).customer.id;
  assert.equal((await file("first", undefined, `video/${otherCustomer}/${id}/gen_y/blender-file`)).status, 400);
  snapshot = (await (await get(`${base}/gen_y`)).json()).plan;
  const returned = snapshot.blender.history[0].returns[1];
  assert.deepEqual(missingPackage(handoff, returned), []);
  assert.ok(shotChanges(handoff.original, returned.manifest.shot).some(change => change.before === "35mm" && change.after === "50mm"));
  assert.deepEqual(blenderInputs("happywan", returned, 49).images.map(o => o.attachment), ["@image50"]);
  assert.equal((await blend("approve", {id: hid, revision: 2})).status, 400);
  assert.equal((await blend("approve", {id: hid, revision: 2, continuityReviewed: true})).status, 200);
  const ownAssets = await (await get(`${base}/gen_y/blender-assets`)).json();
  assert.equal(ownAssets.assets[0].assetId, "optical-track-rig");
  const sibling = (await (await post(`commissions/${cid}`, {name: "Another optical product"})).json()).commission.id;
  await post(`commissions/${cid}/${sibling}`, {action: "audience-save", generation: "gen_y", answers: {who: "Instrumentation buyers"}});
  await post(`commissions/${cid}/${sibling}`, {action: "direction", generations: ["gen_y"]});
  const siblingAssets = async () => (await (await get(`video/${cid}/${sibling}/gen_y/blender-assets`)).json()).assets;
  assert.deepEqual(await siblingAssets(), []);
  assert.equal((await blend("share-assets", {id: hid, enabled: true})).status, 200);
  assert.equal((await siblingAssets())[0].assetId, "optical-track-rig");
  override = {text: "SEGMENT 01 [0-10s]\nOPENING: Sensor\nCLOSING: Datum\nTRANSITION: Continue\nUse @Image1 and @Image2 for spatial guidance."};
  pipeline = await saveStage("technical", "pipeline-generate", {clipIndex: 1, videoTarget: "magi-2"});
  assert.match(seen.at(-1)!.input, /50mm/);
  assert.match(seen.at(-1)!.input, /spatialReferences/);
  const draft = pipeline.technicalClips["1"];
  pipeline = await saveStage("technical", "pipeline-accept", {clipIndex: 1, videoTarget: "magi-2", revision: draft.revision, text: draft.text});
  const endingParams = new URLSearchParams({handoff: hid, technicalRevision: pipeline.technicalClips["1"].revision});
  const endingPath = `${base}/gen_y/blender-ending-frame`;
  const uploadEnding = async () => handleFactory(new Request(`http://localhost:3000/api/factory/${endingPath}?${endingParams}`, {
    method: "POST", headers: {origin: "http://localhost:3000", cookie, "x-port67-continuity": encodeURIComponent("Actual sensor at datum, dolly travelling right")},
    body: new Uint8Array(blenderBytes.last),
  }), endingPath.split("/"));
  assert.equal((await blend("generate", {clip: 2, settings: {...blenderSettings, requireGeneratedEnding: true}})).status, 400);
  const endingResponse = await uploadEnding();
  assert.equal(endingResponse.status, 201);
  const endingReview = (await endingResponse.json()).plan.blender.history[0].videoReviews[0];
  const next = await blend("generate", {clip: 2, reuse: [hid + ":optical-track-rig"], settings: {...blenderSettings, overlap: 1, requirePrevious: true, requireGeneratedEnding: true}});
  assert.equal(next.status, 200);
  const adjacent = (await next.json()).plan.blender.history[1];
  assert.match(adjacent.prompt, /Actuator on datum and dolly moving right/);
  assert.match(adjacent.prompt, /Optical tracking rig/);
  assert.match(adjacent.prompt, /Actual sensor at datum/);
  assert.equal(adjacent.source.precedingApproval.endingFrameId, endingReview.id);
  assert.equal((await blend("export", {id: adjacent.id})).status, 200);
  // A dependency Claude could not check blocks approval until the producer links it or marks it not used.
  const withDependency = {...blenderReturn(adjacent), dependencies: [{assetId: "reference-sheet", status: "missing" as const, detail: "Descriptor only"}]};
  assert.equal((await blend("receive", {id: adjacent.id, manifest: withDependency})).status, 200);
  for (const [role, bytes] of Object.entries(blenderBytes)) {
    assert.equal((await file(role, bytes, undefined, adjacent.id, 1)).status, 201, role);
  }
  const approveAdjacent = () => blend("approve", {id: adjacent.id, revision: 1, continuityReviewed: true});
  assert.equal((await approveAdjacent()).status, 400, "an unresolved dependency blocks approval");
  const resolve = (extra: Record<string, unknown>) => blend("resolve", {id: adjacent.id, revision: 1, dependencyId: "reference-sheet", ...extra});
  assert.equal((await resolve({imageId: "not-in-this-project"})).status, 400, "only this project's Project Assets can be linked");
  assert.equal((await blend("resolve", {id: adjacent.id, revision: 1, dependencyId: "unknown", notUsed: true})).status, 400);
  assert.equal((await blend("resolve", {id: adjacent.id, revision: 9, dependencyId: "reference-sheet", notUsed: true})).status, 400);
  assert.equal((await resolve({notUsed: true, imageId: "x"})).status, 400);
  assert.equal((await resolve({})).status, 400);
  assert.equal((await approveAdjacent()).status, 400, "failed link attempts resolve nothing");
  const resolved = await resolve({notUsed: true});
  assert.equal(resolved.status, 200);
  const resolution = (await resolved.json()).plan.blender.history[1].returns[0].resolutions["reference-sheet"];
  assert.equal(resolution.kind, "not-used");
  assert.ok(resolution.resolvedAt && resolution.resolvedBy, "the producer and time are recorded by the server");
  assert.equal((await approveAdjacent()).status, 200);
  override = {text: "SEGMENT 02 [10-20s]\nOPENING: Match @Image1\nCLOSING: Calibration light\nTRANSITION: Cut"};
  await saveStage("technical", "pipeline-generate", {clipIndex: 2, videoTarget: "magi-2"});
  assert.match(seen.at(-1)!.input, /accepted-ending\.png/);
  assert.equal((await uploadEnding()).status, 201);
  assert.equal((await pipe("technical", "pipeline-generate", {clipIndex: 2, videoTarget: "magi-2"})).status, 400);
  snapshot = (await (await get(`${base}/gen_y`)).json()).plan;
  assert.equal(snapshot.pipeline.technicalClips["2"], undefined, "a replaced approved ending invalidates dependent technical output");
  const staleExport = await blend("generate", {clip: 2, settings: blenderSettings});
  assert.equal(staleExport.status, 200);
  const staleHandoff = (await staleExport.json()).plan.blender.history.at(-1);
  assert.equal((await blend("export", {id: staleHandoff.id})).status, 200);
  await saveStage("beats", "pipeline-accept", {revision: pipeline.beats.revision, text: connectedBeats.replace("calibration mark", "calibration light")});
  assert.equal((await blend("receive", {id: staleHandoff.id, manifest: blenderReturn(staleHandoff)})).status, 200);
  const stale = await blend("approve", {id: staleHandoff.id, revision: 1, continuityReviewed: true});
  assert.match((await stale.json()).error, /Upstream creative work changed/);
  assert.equal((await blend("toggle", {enabled: false})).status, 200);
  override = {text: "SEGMENT 01 [0-10s]\nOPENING: Sensor\nCLOSING: Datum\nTRANSITION: Continue"};
  await saveStage("technical", "pipeline-generate", {clipIndex: 1, videoTarget: "magi-2"});
  snapshot = (await (await get(`${base}/gen_y`)).json()).plan;
  assert.equal(snapshot.blender.history[0].prompt, handoff.prompt);
  assert.equal(snapshot.blender.history[0].approvedRevision, 2);
  assert.equal(snapshot.blender.history[0].returns[1].manifest.revisedPrompt, manifest.revisedPrompt);
  console.log("Blender round trip: two 10-second clips, durable checkpoint, validated files, revisions, continuity review, approval, routing and stale detection passed.");

}
main().catch(error => {console.error(error); process.exitCode = 1;});
