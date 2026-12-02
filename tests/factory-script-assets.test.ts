import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// CHG-0146: project assets chosen for the script reach the script and sheets agents as pictures and exact descriptions;
// providers accept several images; the video production agent must be chosen.
async function main() {
  const directory = await mkdtemp(join(tmpdir(), "port67-scriptassets-"));
  process.env.PORT67_DATA_DIR = join(directory, "live");
  process.env.PORT67_DEMO_DATA_DIR = join(directory, "demo");
  process.env.PORT67_PROVIDER_RETRY = "off";
  const { repository } = await import("../src/lib/factory/repository");
  const { runVideoStep, assetsBlock, ASSET_RULE } = await import("../src/lib/factory/video-steps-run");
  const { scriptAssetIds, MAX_SCRIPT_ASSETS } = await import("../src/lib/factory/video-images");
  const { saveScript } = await import("../src/lib/factory/video-steps-commands");
  const { invokeProvider } = await import("../src/lib/factory/providers");
  type Db = import("../src/lib/factory/model").Database;

  // The listing names each asset, says which picture shows it, and marks assets without a picture.
  const featured = [
    { name: "bottle", category: "Product", title: "Eau de Parfum 50ml", description: "Clear liquid, square glass bottle, polished silver lid, embossed logo" },
    { name: "model", category: "Person", description: "Woman in her 30s, dark bob" },
  ];
  const block = assetsBlock(featured, ["bottle"]);
  assert.match(block, /<project_assets_in_this_script>/);
  assert.match(block, /- @bottle \[Product\] "Eau de Parfum 50ml": Clear liquid, square glass bottle, polished silver lid, embossed logo \(picture 1 attached\)/);
  assert.match(block, /- @model \[Person\]: Woman in her 30s, dark bob \(no picture attached; use the description\)/);
  assert.match(block, /The picture attached to this message shows them/);
  assert.equal(assetsBlock([], []), "");
  for (const k of ["Never call a branded product unbranded", "closure, cap or lid", "never change its colour, shape or parts", "follow the picture"]) assert.ok(ASSET_RULE.includes(k), k);

  // Asset selection: only this project's images, no repeats, at most eight.
  const img = (id: string, commissionId = "p1") => ({ id, commissionId, name: id, description: "", mime: "image/png", bytes: 10, storageKey: "k", uploadedAt: "t", uploadedBy: "a" });
  const db = { videoImages: [img("a"), img("b"), img("x", "other"), ...Array.from({ length: 9 }, (_, i) => img("n" + i))] } as unknown as Db;
  assert.deepEqual(scriptAssetIds(db, "p1", ["b", "a"]), ["b", "a"], "order is kept");
  assert.deepEqual(scriptAssetIds(db, "p1", undefined), []);
  assert.throws(() => scriptAssetIds(db, "p1", ["x"]), /Image not found/, "another project's image is refused");
  assert.throws(() => scriptAssetIds(db, "p1", ["a", "a"]), /up to 8/);
  assert.throws(() => scriptAssetIds(db, "p1", Array.from({ length: MAX_SCRIPT_ASSETS + 1 }, (_, i) => "n" + i)), /up to 8/);
  const plan = { references: [], sheets: [], chat: [] } as unknown as import("../src/lib/factory/model").VideoPlan;
  saveScript(plan, { title: "Glow", creativeBrief: "Night out", narrative: "She arrives." }, "jed", ["b"]);
  assert.deepEqual(plan.script?.assetIds, ["b"]);
  saveScript(plan, { title: "Glow", creativeBrief: "Night out", narrative: "She arrives." }, "jed");
  assert.equal(plan.script?.assetIds, undefined, "no selection is stored as none");

  // The script call carries the listing, the rule and the pictures; a text-only provider gets the words only.
  const customer = { id: "c1", name: "Maison", website: "", socials: {}, redLines: [], brandPurpose: [] } as never;
  const commission = { id: "p1", customerId: "c1", name: "Launch", answers: { objective: {}, product: {}, audience: {}, brand: {} }, preserve: [], change: [], wentTooFar: "", evidence: [], confirmed: {}, audience: {} } as never;
  const seen: { input: string; images?: { mime: string; base64: string }[] }[] = [];
  let provider: "openai" | "deepseek" = "openai";
  const deps = {
    invoke: async (_s: unknown, r: unknown) => { seen.push(r as never); return { text: JSON.stringify({ title: "Glow", narrative: "@bottle, clear liquid under a polished silver lid.", notes: "" }), usage: {}, provider, model: "m" }; },
    resolve: async () => ({ provider, model: "m", key: "k" }), enabled: () => true, today: () => "2026-12-02",
  };
  const pictures = [{ name: "bottle", mime: "image/png", base64: "QUJD" }];
  const run = { customer, commission, generation: "gen_y" as const, step: "script" as const, creative: { title: "Glow", creativeBrief: "Night out" }, featured, pictures };
  await runVideoStep(repository, run, "jed", deps as never);
  assert.match(seen[0].input, /<project_assets_in_this_script>[\s\S]*@bottle[\s\S]*TASK[\s\S]*Never call a branded product unbranded/);
  assert.deepEqual(seen[0].images, [{ mime: "image/png", base64: "QUJD" }], "the picture is attached");
  provider = "deepseek";
  await runVideoStep(repository, run, "jed", deps as never);
  assert.equal(seen[1].images, undefined, "no pictures to a provider without image input");
  assert.match(seen[1].input, /No pictures are attached; rely on the descriptions/);
  await runVideoStep(repository, { ...run, featured: [], pictures: [] }, "jed", deps as never);
  assert.doesNotMatch(seen[2].input, /project_assets_in_this_script|Never call a branded/, "nothing added without a selection");

  // Providers put every picture in the request, in order.
  const bodies: Record<string, unknown>[] = [];
  globalThis.fetch = (async (_u: string, init: { body: string }) => {
    bodies.push(JSON.parse(init.body));
    return Response.json({ output: [{ content: [{ type: "output_text", text: "{}" }] }], content: [{ type: "text", text: "{}" }], candidates: [{ content: { parts: [{ text: "{}" }] } }], usage: {} });
  }) as never;
  const two = [{ mime: "image/png", base64: "AAA" }, { mime: "image/jpeg", base64: "BBB" }];
  for (const p of ["openai", "anthropic", "gemini"] as const) await invokeProvider({ provider: p, model: "m", key: "k" }, { instructions: "i", input: "data", images: two });
  const text = bodies.map((b) => JSON.stringify(b));
  assert.match(text[0], /"input_image","image_url":"data:image\/png;base64,AAA"\}.*"input_image","image_url":"data:image\/jpeg;base64,BBB"/, "OpenAI");
  assert.match(text[1], /"media_type":"image\/png","data":"AAA".*"media_type":"image\/jpeg","data":"BBB"/, "Anthropic");
  assert.match(text[2], /"mimeType":"image\/png","data":"AAA".*"mimeType":"image\/jpeg","data":"BBB"/, "Gemini");
  await invokeProvider({ provider: "openai", model: "m", key: "k" }, { instructions: "i", input: "data", image: { mime: "image/png", base64: "ONE" } });
  assert.match(JSON.stringify(bodies[3]), /base64,ONE/, "the single style-reference image still works");
  await assert.rejects(invokeProvider({ provider: "deepseek", model: "m", key: "k" }, { instructions: "i", input: "data", images: two }), /image-capable/);
  console.log("script assets: selection, pictures, asset rule and multi-image providers passed");
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
