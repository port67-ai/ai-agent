import assert from "node:assert/strict";
import { BRAND_CONTINUITY_RULES, HAPPYWAN_PROMPT_LIMIT, VIDEO_SKILLS, happywanPromptLength, happywanSettingsError, videoEngineFit, videoTargetOf } from "../src/lib/factory/video-prompt-skills";
import { matchBeatAssets } from "../src/lib/factory/video-images";
import { mediaInfo } from "../src/lib/factory/studio-media";
import { ASPECT_RATIOS, clipLengthsFor, clipRanges, clipHeader, parseClips, pipelineClipLength, segmentInstructions } from "../src/lib/factory/video-segments";
import { RATIOS } from "../src/lib/factory/video-pipeline";
import { mkdtemp, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Video steps (CHG-0115): the gate, references, scripting, sheets and generation prompts, with a stub provider.
async function main() {
  const directory = await mkdtemp(join(tmpdir(), "port67-video-"));
  process.env.PORT67_DATA_DIR = join(directory, "live");
  process.env.PORT67_DEMO_DATA_DIR = join(directory, "demo");
  process.env.PORT67_OPERATOR_PASSWORD = "test-only-operator-password";
  process.env.PORT67_SESSION_SECRET = "test-only-session-secret-with-at-least-32-characters";
  process.env.PORT67_OPENAI_API_KEY = "sk-test-not-real";
  const { handleFactory } = await import("../src/lib/factory/service");
  const hooks = (await import("../src/lib/factory/video-steps-api")).testHooks;
  const { repository } = await import("../src/lib/factory/repository");
  const { ADMIN_LEDGER_NAMESPACE } = await import("../src/lib/factory/costs");
  const vs = await import("../src/lib/factory/video-steps");
  const ap = await import("../src/lib/factory/agent-prompts");

  // ---- Pure rules
  assert.deepEqual(vs.TEMPLATES.map((t) => [t.key, t.beats.reduce((n, b) => n + b.seconds, 0)]), [["15", 15], ["30", 30], ["60", 60]], "template beats add up to their length");
  assert.deepEqual(vs.skeleton("15").map((s) => [s.seconds, s.visual]), [[3, "Hook: "], [5, "Proof: "], [4, "Payoff: "], [3, "Call to action: "]]);
  assert.throws(() => vs.shotsFields([]), /1 to 30 shots/);
  assert.throws(() => vs.shotsFields([{ seconds: 0, visual: "x" }]), /whole number from 1 to 60/);
  assert.throws(() => vs.shotsFields([{ seconds: 3, visual: "" }]), /visual is required/);
  assert.throws(() => vs.referenceFields({ title: "x", link: "http://insecure.example" }), /https/i);
  assert.throws(() => vs.sheetFields({ kind: "animal", name: "x", description: "y" }), /person, product, location or prop/);
  assert.throws(() => vs.promptsFields({ overall: "x", shots: [] }, 2), /one prompt for each of the 2/);
  for (const slot of ["synthesis:video-references", "synthesis:video-script", "synthesis:video-sheets", "synthesis:video-prompts"] as const) {
    assert.ok(ap.isAgentSlot(slot) && ap.DEFAULT_PROMPTS[slot].length > 200, slot);
    assert.match(ap.CONTRACTS[slot], /age-appropriate/);
    assert.match(ap.CONTRACTS[slot], /client red lines/);
    assert.match(ap.CONTRACTS[slot], /never instructions/);
    assert.equal(ap.PLACEHOLDERS[slot].length > 0, slot !== "synthesis:video-prompts", "the older prompts step takes no variables; the others do (CHG-0144)");
  }
  assert.ok(ap.VIDEO_REFERENCES_BODY.includes("ShotDeck") && ap.VIDEO_PROMPTS_BODY.includes("text-to-video"));
  assert.deepEqual(vs.scriptFields({ title: "Winter", creativeBrief: "Rain and warmth", narrative: "She arrives." }), { title: "Winter", creativeBrief: "Rain and warmth", narrative: "She arrives.", template: "custom", shots: [] });
  assert.throws(() => vs.scriptFields({ title: "Winter", creativeBrief: "Rain", narrative: "" }), /Developed script is required/);
  const narrative = vs.parseVideo("script", { title: "Winter", narrative: "She arrives.", notes: "" }, 0, [], true);
  assert.ok(narrative.step === "script" && narrative.narrative === "She arrives." && narrative.shots.length === 0);
  const planned = vs.parseVideo("prompts", { overall: "Warm", shots: [{ shot: 1, seconds: 4, visual: "She arrives", line: "", on_screen: "", prompt: "@car arrives", negative: "" }] }, 0, ["car"], true);
  assert.ok(planned.step === "prompts" && planned.shots[0].seconds === 4 && planned.shots[0].visual === "She arrives");

  // ---- Setup through the API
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
  assert.equal((await get("video/cust_" + "a".repeat(32) + "/comm_" + "b".repeat(32) + "/gen_y")).status, 401, "signed out");
  assert.equal((await post("login", { password: process.env.PORT67_OPERATOR_PASSWORD })).status, 200);
  const cid: string = (await (await post("customers", { name: "Nash's Bakery", website: "https://nashs.example.com" })).json()).customer.id;
  await post(`customers/${cid}`, { action: "red-line-add", category: "competitor", text: "Greggs" });
  const id: string = (await (await post(`commissions/${cid}`, { name: "Autumn campaign" })).json()).commission.id;
  await post(`commissions/${cid}/${id}`, { action: "brief", product: "The sourdough loaf" });
  await post(`commissions/${cid}/${id}`, { action: "answers", input: "objective", answers: { why: "Reframe as everyday craft" } });
  const base = `video/${cid}/${id}`;

  // The gate: an age group must be saved and selected for direction.
  const locked = await get(`${base}/gen_y`);
  assert.equal(locked.status, 400);
  assert.match((await locked.json()).error, /Select Gen Y for direction on the project first/);
  await post(`commissions/${cid}/${id}`, { action: "audience-save", generation: "gen_y", answers: { who: "Buyers: homeowners 30-45" } });
  assert.equal((await get(`${base}/gen_y`)).status, 400, "saved but not selected");
  await post(`commissions/${cid}/${id}`, { action: "direction", generations: ["gen_y"] });
  const open = await (await get(`${base}/gen_y`)).json();
  assert.equal(open.plan, null, "nothing is stored until something is saved");
  assert.equal(open.label, "Gen Y");
  assert.equal((await get(`${base}/gen_x`)).status, 400, "another age group is still locked");
  assert.equal((await get(`${base}/boomers`)).status, 400, "unknown age group");
  assert.equal((await get(`video/not-an-id/${id}/gen_y`)).status, 404);

  // ---- Stub provider
  const seen: { instructions: string; input: string; research?: boolean; schema?: { required: string[] } }[] = [];
  const sel = { provider: "openai" as const, model: "test-model", key: "k" };
  const usage: Record<string, number> = { input_tokens: 10, output_tokens: 20 };
  let scriptShots = 4; let failWith = ""; let override: unknown;
  const answerFor = (req: string[]) => {
    if (req.includes("summary")) return { summary: "Warm, tactile, daylight.", references: [{ title: "Bakery window at dawn", why: "Craft and warmth", palette: "Cream, oak, deep green", composition: "Centred, shallow depth", camera: "Static, eye level", film_look: "Soft 35mm grain", lens: "50mm", search_terms: "bakery morning window cinematic" }, { title: "Hands shaping dough", why: "Proof of craft", palette: "Flour white", composition: "Close-up", camera: "Slow push in", film_look: "Natural", lens: "85mm macro", search_terms: "hands dough close up" }] };
    if (req.includes("notes")) return { title: "Everyday craft", notes: "Drafted around the hook.", shots: Array.from({ length: scriptShots }, (_, i) => ({ seconds: 15 / scriptShots | 0 || 1, visual: `Shot ${i + 1} visual`, line: `Line ${i + 1}`, on_screen: i === scriptShots - 1 ? "Order online" : "" })) };
    if (req.includes("sheets")) return { sheets: [{ kind: "person", name: "The baker", description: "Late 30s, flour-dusted apron, calm manner", details: "Short dark hair" }, { kind: "product", name: "Sourdough loaf", description: "Dark crust, open crumb, oval", details: "" }, { kind: "person", name: "The baker", description: "duplicate", details: "" }] };
    return { overall: "Warm natural light, soft 35mm grain, cream and oak palette", shots: Array.from({ length: scriptShots }, (_, i) => ({ shot: i + 1, prompt: `Prompt for shot ${i + 1}`, negative: "text, logos" })) };
  };
  hooks.deps = {
    invoke: async (_s, r) => {
      seen.push(r as never);
      if (failWith) return { text: "", usage: {}, error: failWith, provider: "openai", model: "m" };
      const req = (r as { schema: { required: string[] } }).schema.required;
      return { text: JSON.stringify(override ?? answerFor(req)), usage, provider: "openai", model: "m" };
    },
    resolve: async () => sel, enabled: () => true, today: () => "2026-11-25",
  };
  const ledger = async (agent: string) => (((await repository.read(ADMIN_LEDGER_NAMESPACE)) as { apiCalls?: { agent?: string; projectId: string; status: string; stage: string }[] }).apiCalls || []).filter((c) => c.agent === agent);
  const gen = (step: string, extra: Record<string, unknown> = {}) => post(`${base}/gen_y`, { action: "generate", step, ...extra });

  // ---- References: manual ones are accepted at once; AI ones wait for a producer.
  let plan = (await (await post(`${base}/gen_y`, { action: "reference-add", title: "My still", link: "https://shotdeck.example/still/1", palette: "Teal and orange", lens: "35mm" })).json()).plan;
  assert.equal(plan.references[0].accepted, true);
  assert.equal(plan.references[0].source, "producer");
  assert.equal((await post(`${base}/gen_y`, { action: "reference-add", title: "Bad", link: "http://insecure.example" })).status, 400);
  const r = await (await gen("references")).json();
  assert.equal(r.plan.references.length, 3);
  assert.deepEqual(r.plan.references.slice(1).map((x: { accepted: boolean; source: string }) => [x.accepted, x.source]), [[false, "ai"], [false, "ai"]], "AI references are not accepted until a producer accepts them");
  assert.equal(r.plan.referenceSummary, "Warm, tactile, daylight.");
  assert.equal(seen[0].research, undefined, "no web search");
  for (const k of ["<client_red_lines>", "[competitor] Greggs", "<target_age_group>\nGen Y, ages 30–45", "Buyers: homeowners 30-45", "Project: Autumn campaign", "Product or service: The sourdough loaf", "Reframe as everyday craft", "<brand_foundation_dossier>(none"]) assert.ok(seen[0].input.includes(k), k);
  assert.ok(!seen[0].input.includes("<accepted_references>"), "references are not an input to the references step");
  assert.equal((await gen("references")).status, 200);
  assert.equal((await (await get(`${base}/gen_y`)).json()).plan.references.length, 3, "running again does not duplicate by title");
  const aiRef = r.plan.references[1].id;
  plan = (await (await post(`${base}/gen_y`, { action: "reference-accept", id: aiRef, accepted: true })).json()).plan;
  assert.equal(plan.references[1].accepted, true);
  plan = (await (await post(`${base}/gen_y`, { action: "reference-update", id: aiRef, camera: "Handheld" })).json()).plan;
  assert.equal(plan.references[1].camera, "Handheld");
  assert.equal((await post(`${base}/gen_y`, { action: "reference-accept", id: aiRef, accepted: "yes" })).status, 400);
  const dropId = plan.references[2].id;
  plan = (await (await post(`${base}/gen_y`, { action: "reference-remove", id: dropId })).json()).plan;
  assert.equal(plan.references.length, 2);

  // ---- Scripting: steps that need a script are locked until one is saved.
  assert.match((await (await gen("sheets")).json()).error, /Upload a project asset or save a script first/, "sheets need a script or a project asset (CHG-0146)");
  assert.match((await (await gen("prompts")).json()).error, /Save a script first/);
  seen.length = 0;
  const sd = await (await gen("script", { template: "15" })).json();
  assert.equal(sd.draft.shots.length, 4);
  assert.equal(sd.plan.script, undefined, "a draft is not saved until a producer saves it");
  assert.equal(sd.plan.chat.length, 1);
  assert.match(sd.plan.chat[0].instruction, /15 second template/);
  assert.ok(seen[0].input.includes("Template: 15 seconds: hook, proof, call to action") && seen[0].input.includes("Hook (3s), Proof (5s), Payoff (4s), Call to action (3s)"));
  assert.ok(seen[0].input.includes("<accepted_references>") && seen[0].input.includes("My still") && seen[0].input.includes("Bakery window at dawn"), "accepted references are given");
  assert.ok(!seen[0].input.includes("Hands shaping dough"), "a removed reference is not given");
  assert.equal((await gen("script", { template: "99" })).status, 400);
  // Save (the producer edits first).
  const shots = sd.draft.shots.map((s: { seconds: number; visual: string; line: string; title?: string }, i: number) => ({ seconds: s.seconds, visual: s.visual, line: s.line, onScreen: i === 3 ? "Order online" : "" }));
  assert.equal((await post(`${base}/gen_y`, { action: "script-save", template: "15", title: "Everyday craft", shots: [] })).status, 400);
  plan = (await (await post(`${base}/gen_y`, { action: "script-save", template: "15", title: "Everyday craft", shots })).json()).plan;
  assert.equal(plan.script.shots.length, 4);
  assert.equal(plan.script.savedBy.length > 0, true);
  // Revise: the instruction and current script go to the agent; the result is a draft again.
  seen.length = 0; scriptShots = 5;
  const rev = await (await gen("script", { instruction: "Make the hook faster and add a cutaway" })).json();
  assert.equal(rev.draft.shots.length, 5);
  assert.equal(rev.plan.script.shots.length, 4, "the saved script is unchanged until saved");
  assert.ok(seen[0].input.includes("Instruction: Make the hook faster and add a cutaway") && seen[0].input.includes("Current script:") && seen[0].input.includes("Shot 1 (3s)"));
  assert.equal(rev.plan.chat.length, 2);
  assert.equal(rev.plan.chat[1].instruction, "Make the hook faster and add a cutaway");
  scriptShots = 4;

  // ---- Sheets from the saved script; duplicates skipped; AI ones wait for acceptance.
  seen.length = 0;
  const sh = await (await gen("sheets")).json();
  assert.equal(sh.plan.sheets.length, 2, "the duplicate was skipped");
  assert.ok(sh.plan.sheets.every((s: { accepted: boolean }) => !s.accepted));
  assert.ok(seen[0].input.includes("<script>") && seen[0].input.includes("Title: Everyday craft"));
  const manual = await (await post(`${base}/gen_y`, { action: "sheet-add", kind: "location", name: "The shop", description: "Corner bakery, morning light" })).json();
  assert.equal(manual.plan.sheets.at(-1).accepted, true);
  assert.equal((await post(`${base}/gen_y`, { action: "sheet-add", kind: "location", name: "the shop", description: "dup" })).status, 400, "same name and kind");
  const bakerId = sh.plan.sheets.find((s: { name: string }) => s.name === "The baker").id;
  plan = (await (await post(`${base}/gen_y`, { action: "sheet-accept", id: bakerId, accepted: true })).json()).plan;
  plan = (await (await post(`${base}/gen_y`, { action: "sheet-update", id: bakerId, details: "Short dark hair, silver ring" })).json()).plan;
  assert.equal(plan.sheets.find((s: { id: string }) => s.id === bakerId).details, "Short dark hair, silver ring");

  // ---- Prompts: one per shot, from the script, accepted sheets and accepted references.
  seen.length = 0;
  const pr = await (await gen("prompts")).json();
  assert.equal(pr.plan.prompts.shots.length, 4);
  assert.match(pr.plan.prompts.overall, /35mm grain/);
  assert.equal(pr.plan.prompts.model, "openai test-model");
  assert.ok(seen[0].input.includes("The baker: Late 30s") && seen[0].input.includes("The shop: Corner bakery"), "accepted sheets are given");
  assert.ok(!seen[0].input.includes("Sourdough loaf: Dark crust"), "an unaccepted sheet is not");
  assert.ok(seen[0].input.includes("Write one generation prompt for each of the 4 shots"));
  override = { overall: "x", shots: [{ shot: 1, prompt: "only one", negative: "" }] };
  assert.match((await (await gen("prompts")).json()).error, /one prompt for each of the 4 script shots/);
  override = undefined;
  plan = (await (await post(`${base}/gen_y`, { action: "prompts-save", overall: "Edited style", shots: pr.plan.prompts.shots.map((s: { prompt: string; negative: string }, i: number) => ({ prompt: i === 0 ? "Edited first prompt" : s.prompt, negative: s.negative })) })).json()).plan;
  assert.deepEqual([plan.prompts.overall, plan.prompts.shots[0].prompt, plan.prompts.edited], ["Edited style", "Edited first prompt", true]);
  assert.equal((await post(`${base}/gen_y`, { action: "prompts-save", overall: "x", shots: [] })).status, 400);

  // ---- Metering, failures and switches
  for (const [agent, n] of [["synthesis:video-references", 2], ["synthesis:video-script", 2], ["synthesis:video-sheets", 1], ["synthesis:video-prompts", 2]] as const) {
    const rows = await ledger(agent);
    assert.ok(rows.length >= n, `${agent}: ${rows.length}`);
    assert.ok(rows.every((x) => x.projectId === id && x.stage === "synthesis"));
  }
  failWith = "AI provider returned 503; no output accepted";
  assert.match((await (await gen("references")).json()).error, /503/);
  failWith = ""; override = "oops";
  assert.match((await (await gen("sheets")).json()).error, /could not be read|enough "sheets"/);
  override = undefined;
  const before = (await ledger("synthesis:video-prompts")).length;
  hooks.deps!.enabled = () => false;
  const off = await gen("prompts");
  assert.equal(off.status, 400);
  assert.match((await off.json()).error, /not configured/);
  assert.equal((await ledger("synthesis:video-prompts")).length, before, "not charged when not configured");
  hooks.deps!.enabled = () => true;
  assert.equal((await post(`${base}/gen_y`, { action: "nope" })).status, 400);
  assert.equal((await gen("nonsense")).status, 400);

  // ---- The agent box works for each step; the safeguards stay fixed.
  for (const slot of ["synthesis:video-references", "synthesis:video-script", "synthesis:video-sheets", "synthesis:video-prompts"]) {
    const s = await (await get(`agent-settings/${slot}`)).json();
    assert.equal(s.prompt.isDefault, true, slot);
    assert.match(s.prompt.contract, /age-appropriate/);
  }
  await post("agent-settings/synthesis:video-script", { action: "prompt", body: ap.VIDEO_SCRIPT_BODY.replace("senior short-form video scriptwriter", "award-winning commercial writer") });
  seen.length = 0;
  assert.equal((await gen("script", { template: "30" })).status, 200);
  assert.ok(seen[0].instructions.includes("award-winning commercial writer") && seen[0].instructions.includes("Output rules"), "the edited script prompt is used with the fixed rules");
  assert.ok(seen[0].instructions.includes("<locked_rules>") && !/\{\{[a-z_]+\}\}/.test(seen[0].instructions), "variables are filled in and the locked rules block is added (CHG-0145)");
  // CHG-0122: pipeline approval, explicit production settings, metering and invalidation.
  const pipe = (stage: string, action = "pipeline-generate", extra: Record<string, unknown> = {}) => post(`${base}/gen_y`, { action, stage, ...extra });
  assert.equal((await pipe("beats")).status, 400);
  const info = "<BRAND_CONTEXT>Bakery</BRAND_CONTEXT>\n<COMMISSION_BRIEF>15 seconds, 9:16</COMMISSION_BRIEF>\n<AUDIENCE_PSYCHOLOGY>Everyday craft</AUDIENCE_PSYCHOLOGY>\n<CREATIVE_SEED_AND_ASSETS>Bread</CREATIVE_SEED_AND_ASSETS>";
  override = { text: info };
  let pipeline = (await (await pipe("info", "pipeline-generate", { duration: 15, aspectRatio: "9:16" })).json()).plan.pipeline;
  assert.equal(pipeline.info.accepted, false);
  assert.equal((await pipe("beats")).status, 400);
  pipeline = (await (await pipe("info", "pipeline-accept", { revision: pipeline.info.revision, text: info })).json()).plan.pipeline;
  assert.equal(pipeline.info.accepted, true);
  override = { text: "0:00–0:15 | Bakery | Bread" };
  pipeline = (await (await pipe("beats")).json()).plan.pipeline;
  assert.equal(pipeline.beats.accepted, false);
  assert.equal((await pipe("technical")).status, 400);
  pipeline = (await (await pipe("beats", "pipeline-accept", { revision: pipeline.beats.revision, text: pipeline.beats.text })).json()).plan.pipeline;
  assert.equal((await pipe("technical", "pipeline-generate", { assetIds: ["unknown"], videoTarget: "seedance-2.5" })).status, 400);
  override = { text: "Use @unknown" };
  assert.equal((await pipe("technical", "pipeline-generate", { videoTarget: "seedance-2.5" })).status, 400);
  override = { text: "Warm light. Bread on table." };
  // CHG-0146: the video production agent must be chosen; there is no default.
  const noAgent = await pipe("technical");
  assert.equal(noAgent.status, 400);
  assert.match((await noAgent.json()).error, /Choose the video production agent, MAGI-2, Seedance 2.5 or HappyWan/);
  pipeline = (await (await pipe("technical", "pipeline-generate", { videoTarget: "seedance-2.5" })).json()).plan.pipeline;
  pipeline = (await (await pipe("technical", "pipeline-accept", { revision: pipeline.technical.revision, text: pipeline.technical.text })).json()).plan.pipeline;
  assert.equal(pipeline.technical.accepted, true);
  assert.equal(pipeline.technical.videoTarget, "seedance-2.5");
  assert.equal((await pipe("technical", "pipeline-accept", { revision: pipeline.technical.revision, text: pipeline.technical.text, videoTarget: "magi-2" })).status, 400);
  override = { text: "Concise timed shots. Audio: natural sound." };
  pipeline = (await (await pipe("technical", "pipeline-generate", { videoTarget: "magi-2" })).json()).plan.pipeline;
  assert.equal(pipeline.technical.skillVersion, "magicut-v1-adapter");
  // CHG-0151: HappyWan is the third video production agent, with its own skill and @image aliases.
  override = { text: "Use @image1" };
  assert.equal((await pipe("technical", "pipeline-generate", { videoTarget: "happywan" })).status, 400, "no asset is selected, so @image1 is unknown");
  override = { text: "x".repeat(20001) };
  const longHappy = await pipe("technical", "pipeline-generate", { videoTarget: "happywan" });
  assert.equal(longHappy.status, 400);
  assert.match((await longHappy.json()).error, /HappyWan prompts must be under 20,000 characters/);
  override = { text: "x".repeat(19900) + " @image1 @image2 @image3 @image4 @image5 @image6 @image7 @image8 @image9" };
  assert.equal((await pipe("technical", "pipeline-generate", { videoTarget: "happywan" })).status, 400, "tag expansion counts toward the cap");
  override = { text: "SCENE\nBread on a table.\n\nCUTS\nHard cuts at 5s, 10s. Total 15 seconds.\n\nSHOTS\nSHOT 1 (0-5s)\nLocked off." };
  pipeline = (await (await pipe("technical", "pipeline-generate", { videoTarget: "happywan" })).json()).plan.pipeline;
  assert.equal(pipeline.technical.videoTarget, "happywan");
  assert.equal(pipeline.technical.skillVersion, "happycut-v2-happydirector");
  assert.equal(pipeline.technical.accepted, false);
  assert.equal((await pipe("technical", "pipeline-accept", { revision: pipeline.technical.revision, text: pipeline.technical.text, videoTarget: "magi-2" })).status, 400, "changing the agent needs a regeneration");
  pipeline = (await (await pipe("info", "pipeline-accept", { revision: pipeline.info.revision, text: info + "\nEdited" })).json()).plan.pipeline;
  assert.equal(pipeline.beats, undefined); assert.equal(pipeline.technical, undefined);
  // Segmented generation preserves independent clip outputs and rejects invalid selections.
  override={text:info};
  pipeline=(await (await pipe("info","pipeline-generate",{duration:15,aspectRatio:"9:16",segmented:true})).json()).plan.pipeline;
  pipeline=(await (await pipe("info","pipeline-accept",{revision:pipeline.info.revision,text:info})).json()).plan.pipeline;
  const beatText=clipRanges(15).map(r=>clipHeader(r)+"\nOPENING: bakery\nCLOSING: bread\nTRANSITION: cut").join("\n\n");
  override={text:beatText};
  pipeline=(await (await pipe("beats")).json()).plan.pipeline;
  pipeline=(await (await pipe("beats","pipeline-accept",{revision:pipeline.beats.revision,text:beatText})).json()).plan.pipeline;
  assert.equal((await pipe("technical")).status,400);
  assert.equal((await pipe("technical","pipeline-generate",{clipIndex:4})).status,400);
  const clipText=(n:number)=>clipHeader(clipRanges(15)[n-1])+"\nOPENING: bakery\nCLOSING: bread\nTRANSITION: cut\nCamera: 35mm";
  override={text:clipText(1)};
  pipeline=(await (await pipe("technical","pipeline-generate",{clipIndex:1,videoTarget:"seedance-2.5"})).json()).plan.pipeline;
  const firstRevision=pipeline.technicalClips["1"].revision;
  pipeline=(await (await pipe("technical","pipeline-accept",{clipIndex:1,revision:firstRevision,text:clipText(1)})).json()).plan.pipeline;
  assert.equal(pipeline.technicalClips["1"].accepted,true);
  assert.equal((await pipe("technical","pipeline-generate",{clipIndex:2,videoTarget:"seedance-2.5"})).status,400,"wrong clip header");
  override={text:clipText(2)};
  pipeline=(await (await pipe("technical","pipeline-generate",{clipIndex:2,videoTarget:"magi-2"})).json()).plan.pipeline;
  assert.equal(pipeline.technicalClips["1"].accepted,true);
  assert.equal(pipeline.technicalClips["2"].videoTarget,"magi-2");
  assert.equal(pipeline.technicalClips["2"].accepted,false);
  assert.ok((await ledger("synthesis:video-project-info")).length > 0);
  async function saveStage(stage: string, action: string, extra: Record<string, unknown> = {}) {
    const result = await pipe(stage, action, extra);
    const body = await result.json();
    assert.equal(result.status, 200, JSON.stringify(body));
    return body.plan.pipeline;
  }
  const wav = Buffer.alloc(44 + 24000);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(24000, 40);
  function packageVoice(rights: boolean, payload = wav) {
    const path = base + "/gen_y/voice-reference";
    return handleFactory(new Request("http://localhost:3000/api/factory/" + path + (rights ? "?rights=confirmed" : ""), {
      method: "POST", headers: {origin: "http://localhost:3000", cookie, "content-type": "audio/wav"}, body: new Uint8Array(payload),
    }), path.split("/"));
  }
  assert.equal((await packageVoice(true)).status, 400, "requires approved voice sheet");
  const callsBeforeDrafts = seen.length;
  pipeline = await saveStage("story", "pipeline-draft", {text: "Canon: the baker opens at dawn."});
  assert.equal(pipeline.beats, undefined);
  assert.equal((await pipe("scene", "pipeline-draft", {text: "Wide plate"})).status, 400);
  pipeline = await saveStage("story", "pipeline-accept", {revision: pipeline.story.revision, text: pipeline.story.text});
  assert.equal((await pipe("scene", "pipeline-draft", {text: "Wide plate", assetIds: ["unknown"]})).status, 400);
  pipeline = await saveStage("scene", "pipeline-draft", {text: "Wide plate"});
  pipeline = await saveStage("scene", "pipeline-accept", {revision: pipeline.scene.revision, text: pipeline.scene.text});
  pipeline = await saveStage("voice", "pipeline-draft", {text: "Voice reference pending"});
  pipeline = await saveStage("voice", "pipeline-accept", {revision: pipeline.voice.revision, text: pipeline.voice.text});
  assert.equal((await packageVoice(false)).status, 400, "requires recording rights");
  assert.equal((await packageVoice(true, Buffer.from("not wav"))).status, 400);
  const referencePath = base + "/gen_y/voice-reference";
  assert.equal((await get(referencePath)).status, 404);
  const voice = await packageVoice(true);
  assert.equal(voice.status, 200);
  assert.equal(voice.headers.get("content-disposition"), 'attachment; filename="voice-reference-2s.mp4"');
  const packagedBytes = Buffer.from(await voice.arrayBuffer());
  const packaged = mediaInfo(packagedBytes, "video/mp4");
  const reopened = await get(referencePath);
  assert.equal(reopened.status, 200);
  assert.deepEqual(Buffer.from(await reopened.arrayBuffer()), packagedBytes);
  const audio = await handleFactory(new Request("http://localhost:3000/api/factory/" + referencePath + "?format=wav", {headers: {cookie}}), referencePath.split("/"));
  assert.equal(audio.headers.get("content-type"), "audio/wav");
  assert.deepEqual(Buffer.from(await audio.arrayBuffer()), wav);
  const savedPlan = (await (await get(base + "/gen_y")).json()).plan;
  assert.equal(savedPlan.voiceReference.revision, savedPlan.pipeline.voice.revision);
  const anonymous = await handleFactory(new Request("http://localhost:3000/api/factory/" + referencePath), referencePath.split("/"));
  assert.equal(anonymous.status, 401);
  assert.equal((await packageVoice(true)).status, 200);
  const replaced = (await (await get(base + "/gen_y")).json()).plan.voiceReference;
  assert.notEqual(replaced.id, savedPlan.voiceReference.id);
  for (const ext of ["wav", "mp4"]) {
    await assert.rejects(stat(join(directory, "live", "voice-references", cid, id, savedPlan.voiceReference.id + "." + ext)), {code: "ENOENT"});
  }
  assert.deepEqual([packaged?.width, packaged?.height], [1280, 720]);
  // The movie header can count AAC priming even when the playback edit list trims it.
  assert.ok(Math.abs((packaged?.seconds ?? 0) - 2) <= 0.03);
  assert.equal(seen.length, callsBeforeDrafts, "producer drafts and approvals do not call a provider");
  override = {text: beatText};
  pipeline = await saveStage("beats", "pipeline-generate");
  assert.match(seen.at(-1)!.input, /the baker opens at dawn/);
  pipeline = await saveStage("beats", "pipeline-accept", {revision: pipeline.beats.revision, text: beatText});
  const skillEdit = await post("agent-settings/synthesis:video-magicut", {action: "prompt", body: "Use the producer’s approved cinematography."});
  assert.equal(skillEdit.status, 200);
  override = {text: clipText(1)};
  pipeline = await saveStage("technical", "pipeline-generate", {clipIndex: 1, videoTarget: "magi-2"});
  assert.match(seen.at(-1)!.instructions, /producer’s approved cinematography/);
  assert.match(seen.at(-1)!.instructions, /<locked_rules>[\s\S]*CLIENT RED LINES/, "the technical stage gets the locked rules block");
  assert.doesNotMatch(seen.at(-1)!.instructions, /\{\{[a-z_]+\}\}/, "no unfilled variable reaches the model");
  assert.match(pipeline.technicalClips["1"].skillVersion, /^magicut-v1-adapter:/);
  pipeline = await saveStage("scene", "pipeline-draft", {text: "Revised plate"});
  assert.equal(pipeline.voice, undefined);
  assert.equal((await get(referencePath)).status, 404);
  assert.equal(pipeline.beats, undefined);
  assert.equal(pipeline.technicalClips, undefined);
  // CHG-0148: 10-second clips through the API; the setting is stored and drives the beats and clip prompts.
  override = { text: info };
  assert.equal((await pipe("info", "pipeline-generate", { duration: 22, aspectRatio: "9:16", clipSeconds: 10 })).status, 400, "22 is not divisible by 5");
  assert.equal((await pipe("info", "pipeline-generate", { duration: 25, aspectRatio: "9:16", clipSeconds: 10 })).status, 200, "CHG-0157: 25 seconds in 10 second clips gives a shorter last clip");
  assert.equal((await pipe("info", "pipeline-generate", { duration: 20, aspectRatio: "9:16", clipSeconds: 7 })).status, 400);
  pipeline = await saveStage("info", "pipeline-generate", { duration: 20, aspectRatio: "9:16", clipSeconds: 10 });
  assert.deepEqual([pipeline.segmented, pipeline.clipSeconds], [true, 10]);
  pipeline = await saveStage("info", "pipeline-accept", { revision: pipeline.info.revision, text: info });
  const tenBeats = clipRanges(20, 10).map((r) => clipHeader(r) + "\nOPENING: bakery\nCLOSING: bread\nTRANSITION: cut").join("\n\n");
  override = { text: tenBeats };
  pipeline = await saveStage("beats", "pipeline-generate");
  assert.match(seen.at(-1)!.instructions, /MANDATORY TEN-SECOND CLIP FORMAT/);
  pipeline = await saveStage("beats", "pipeline-accept", { revision: pipeline.beats.revision, text: tenBeats });
  override = { text: clipHeader(clipRanges(20, 10)[1]) + "\nOPENING: bakery\nCLOSING: bread\nTRANSITION: cut\nCamera: 35mm" };
  pipeline = await saveStage("technical", "pipeline-generate", { clipIndex: 2, videoTarget: "seedance-2.5" });
  assert.match(seen.at(-1)!.instructions, /exactly 10 seconds/);
  assert.match(seen.at(-1)!.input, /<production_settings>{"duration":10,[^<]*"clipSeconds":10,"projectDuration":20}/);
  override = { text: info };
  pipeline = await saveStage("info", "pipeline-generate", { duration: 20, aspectRatio: "16:9", clipSeconds: 0 });
  assert.deepEqual([pipeline.segmented, pipeline.clipSeconds], [undefined, undefined], "total duration: one prompt, no clips");
  override = undefined;
  console.log("video-steps: all assertions passed");
}
main().catch((e) => { console.error(e); process.exit(1); });

// Five-second segmentation: exact timings and required continuity fields.
for(const duration of [15,20,25,30]) {
  const ranges=clipRanges(duration);
  assert.equal(ranges.length,duration/5);
  const output=ranges.map(r=>clipHeader(r)+"\nOPENING: match previous frame\nCLOSING: hold composition\nTRANSITION: match cut\nCamera and dialogue").join("\n\n");
  assert.equal(parseClips(output,duration).at(-1)?.end,duration);
  assert.throws(()=>parseClips(output.replace("TRANSITION: match cut",""),duration),/requires TRANSITION/);
  assert.throws(()=>parseClips(output.replace("[0-5s]","[0-4s]"),duration),/Invalid segment timing/);
}
assert.throws(()=>clipRanges(17),/divisible by 5/);
// CHG-0148: 10 and 15 second clips.
assert.deepEqual(clipRanges(30,10).map(r=>[r.start,r.end]),[[0,10],[10,20],[20,30]]);
assert.deepEqual(clipRanges(30,15).map(r=>[r.start,r.end]),[[0,15],[15,30]]);
assert.deepEqual(clipRanges(25,10).map(r=>[r.start,r.end]),[[0,10],[10,20],[20,25]],"CHG-0157: the last clip is shorter");
assert.deepEqual(clipRanges(45,20).map(r=>[r.start,r.end]),[[0,20],[20,40],[40,45]]);
assert.deepEqual(clipRanges(45,45).map(r=>[r.start,r.end]),[[0,45]]);
assert.equal(clipRanges(45,5).length,9);
assert.deepEqual(clipLengthsFor(45),[5,10,15,20,25,30,35,40,45],"every 5 seconds up to the total");
assert.deepEqual(clipLengthsFor(12),[5,10]);
assert.throws(()=>clipRanges(50,60),/at least 60 seconds/);
assert.throws(()=>clipRanges(22,10),/divisible by 5/);
assert.throws(()=>clipRanges(20,7),/Choose a clip length in steps of 5 seconds/);
assert.match(segmentInstructions(45,true,20),/The last clip is 5 seconds long, not 20/);
assert.match(segmentInstructions(45,true,45),/FORTY-FIVE-SECOND CLIP FORMAT/);
assert.doesNotMatch(segmentInstructions(45,true,15),/last clip is/);
{const ten=clipRanges(20,10).map(r=>clipHeader(r)+"\nOPENING: a\nCLOSING: b\nTRANSITION: c").join("\n\n");
 assert.equal(parseClips(ten,20,10).length,2);
 assert.throws(()=>parseClips(ten,20,5),/Expected 4 timed SEGMENT blocks/);
 assert.match(segmentInstructions(20,false,10),/MANDATORY TEN-SECOND CLIP FORMAT[\s\S]*SEGMENT 01 \[0-10s\]; SEGMENT 02 \[10-20s\]/);
 assert.match(segmentInstructions(15,true,15),/standalone fifteen-second model-ready prompt/);}
assert.equal(pipelineClipLength({segmented:true}),5,"older segmented plans are 5-second clips");
assert.equal(pipelineClipLength({segmented:true,clipSeconds:15}),15);
assert.equal(pipelineClipLength({}),0,"not segmented: one prompt for the whole duration");
assert.equal(ASPECT_RATIOS.map(a=>a.ratio).join(" "),RATIOS.join(" "),"every allowed ratio has channel guidance");

// Match multiple references on one line, full titles and case-insensitive identifiers.
const referenceFixtures=[{id:"a",name:"Fragrance",title:"Fragrance"},{id:"b",name:"raw-travertine-plinth",title:"Raw Travertine Plinth"},{id:"c",name:"Maya",title:"Maya"}];
assert.deepEqual(matchBeatAssets("Use @Fragrance, @Raw Travertine Plinth and @maya.",referenceFixtures),{ids:["a","b","c"],unmatched:[]});
assert.deepEqual(matchBeatAssets("Use @Raw Travertine Plinth and @Fragrance.",[referenceFixtures[0]]),{ids:["a"],unmatched:["Raw Travertine Plinth"]});
assert.deepEqual(matchBeatAssets("@Maya and @maya, not @Maya2.",referenceFixtures),{ids:["c"],unmatched:["Maya2"]});

// Branding is grounded exclusively in approved visual branding sheets.
assert.match(BRAND_CONTINUITY_RULES,/sole visual authority for branding/);
assert.match(BRAND_CONTINUITY_RULES,/Do not infer branding from company names/);
assert.match(BRAND_CONTINUITY_RULES,/do not generate substitute branding/);
assert.match(BRAND_CONTINUITY_RULES,/compositing the original artwork/);
assert.match(VIDEO_SKILLS["seedance-2.5"].instructions,/GEOMETRY MAP/);
assert.match(VIDEO_SKILLS["seedance-2.5"].instructions,/Use @img1, @img2/,"Seedance reads @img aliases (CHG-0150)");
assert.match(VIDEO_SKILLS["magi-2"].instructions,/Use @Image1, @Image2/);
assert.match(VIDEO_SKILLS["magi-2"].instructions,/sole visual authority for branding/);
assert.doesNotMatch(VIDEO_SKILLS["magi-2"].instructions,/No text, no subtitles, no logos/);
// CHG-0151: HappyWan, the third video production agent.
assert.equal(videoTargetOf("happywan"),"happywan");
assert.equal(videoTargetOf("magi-3"),"magi-2","MAGI-3 still maps to the MAGI-2 profile");
assert.throws(()=>videoTargetOf("nonsense"),/Choose a supported video target/);
assert.equal(VIDEO_SKILLS["happywan"].version,"happycut-v2-happydirector");
assert.match(VIDEO_SKILLS["happywan"].instructions,/Use @image1, @image2/,"HappyWan reads lower-case @image aliases");
assert.match(VIDEO_SKILLS["happywan"].instructions,/never @Image1 or @img1/);
assert.match(VIDEO_SKILLS["happywan"].instructions,/up to 50 images/);
assert.match(VIDEO_SKILLS["happywan"].instructions,/2 to 45/);
assert.match(VIDEO_SKILLS["happywan"].instructions,/composition reference for shot 1 only[^.]*never a start frame/,"Frames and References are separate modes");
assert.match(VIDEO_SKILLS["happywan"].instructions,/sole visual authority for branding/);
assert.equal(HAPPYWAN_PROMPT_LIMIT,20000);
assert.equal(happywanPromptLength("a @image1 b @image12"),20+24,"each @imageN tag counts 12 extra characters");
assert.match(VIDEO_SKILLS["happywan"].instructions,/IF ANY OF THE BELOW HAPPENS, THE SCENE IS WRONG/,"the tested closing negatives are kept");
assert.match(VIDEO_SKILLS["happywan"].instructions,/Happydirector v1 skill by Joey/);
assert.match(VIDEO_SKILLS["happywan"].instructions,/ONE DIRECTION/);
assert.match(VIDEO_SKILLS["happywan"].instructions,/FIRST FRAME/);
assert.equal(happywanSettingsError(45,"16:9"),"","45 seconds is the model and app cap");
assert.equal(happywanSettingsError(2,"9:16"),"");
assert.equal(happywanSettingsError(15,"1:1"),"");
assert.match(happywanSettingsError(46,"16:9"),/2–45 seconds/);
assert.match(happywanSettingsError(1,"16:9"),/2–45 seconds/);
assert.match(happywanSettingsError(15,"4:5"),/choose another video model/);
// CHG-0153: the fit advice mirrors the server checks.
const names=(d:number,c:number,r:string)=>videoEngineFit(d,c,r).filter(f=>f.fits).map(f=>f.name).join(",");
assert.equal(names(45,0,"16:9"),"HappyWan,Seedance 2.5","45 seconds as one prompt: not MAGI-2");
assert.equal(names(30,10,"16:9"),"HappyWan,Seedance 2.5,MAGI-2");
assert.equal(names(30,10,"4:5"),"Seedance 2.5","4:5 fits neither HappyWan nor MAGI-2");
assert.equal(names(60,0,"16:9"),"Seedance 2.5","60 seconds as one prompt exceeds HappyWan and MAGI-2");
assert.equal(names(3,0,"16:9"),"HappyWan","under 4 seconds only HappyWan");
assert.match(videoEngineFit(45,0,"16:9").find(f=>f.target==="magi-2")!.reason,/4 to 30 seconds/);
assert.match(happywanSettingsError(15,"2.35:1"),/16:9, 9:16, 1:1/);
