/* eslint-disable @typescript-eslint/no-require-imports -- Playwright browser fixtures use the existing tsx CommonJS hook. */
require("tsx/cjs");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { existsSync } = require("node:fs");
const { changeBlender } = require("../src/lib/factory/blender-production.ts");
const { blenderReturn, blenderBytes, connectedBeats } = require("./factory-blender-fixtures.ts");

(async () => {
  const origin = process.env.PORT67_TEST_ORIGIN || "http://localhost:3000";
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined), headless: true, args: ["--no-sandbox"]});
  const producer = {subject: "fixture", role: "operator", identity: "firebase", workspaceId: "fixture"};
  const cid = "cust_" + "1".repeat(32), pid = "comm_" + "2".repeat(32), gen = "gen_y";
  const entry = text => ({revision: "approved-" + text.length, accepted: true, text, model: "fixture"});
  const plan = {id: "vp_fixture", commissionId: pid, generation: gen, script: {shots: [], title: "Optical actuator"}, references: [], sheets: [], chat: [],
    pipeline: {sourceKey: "fixture", duration: 20, clipSeconds: 10, segmented: true, aspectRatio: "16:9",
      info: entry("An optical sensor explainer"), beats: entry(connectedBeats)}};
  let context;
  try {
    async function open() {
      context = await browser.newContext({viewport: {width: 1440, height: 1000}, permissions: ["clipboard-read", "clipboard-write"]});
      const page = await context.newPage();
      await page.route("**/api/factory/**", async route => {
        const request = route.request(), url = new URL(request.url());
        const path = url.pathname.split("/api/factory/")[1];
        let body = {};
        if (path.startsWith("workflow-overview/")) return route.fulfill({status: 404, json: {error: "Overview outside this fixture"}});
        if (path === "session") body = {principal: producer, config: {}};
        if (path === "customers") body = {customers: [{id: cid, name: "Aperture Engineering"}]};
        if (path === "commissions/" + cid) body = {commissions: [{id: pid, name: "Optical actuator", audience: {[gen]: {}}, directionGenerations: [gen]}]};
        if (path === `video-images/${cid}/${pid}`) body = {images: []};
        if (path === `video/${cid}/${pid}/${gen}`) {
          if (request.method() === "POST") {
            const data = request.postDataJSON();
            changeBlender(plan, data.action, data, {storyBible: "A sensor is calibrated"}, true);
          }
          body = {plan};
        }
        if (path.endsWith("/blender-file") && request.method() === "POST") {
          const returned = plan.blender.history[0].returns.at(-1);
          const asset = url.searchParams.get("asset");
          returned.files[asset] = {id: asset, bytes: request.postDataBuffer().length};
          body = {plan};
        }
        await route.fulfill({json: body});
      });
      await page.goto(origin + "/workspace", {waitUntil: "domcontentloaded", timeout: 120000});
      await page.getByRole("navigation", {name: "Workspace navigation"}).getByRole("button", {name: "Video generation"}).click();
      await page.getByLabel("Project", {exact: true}).selectOption(pid);
      await page.getByRole("tab", {name: "Technical generation prompt"}).click();
      return page;
    }
    let page = await open();
    const region = () => page.getByRole("region", {name: "Blender spatial control"});
    await region().getByLabel("Enable Blender").click();
    await region().getByRole("button", {name: "Generate Claude prompt", exact: true}).click();
    const [download] = await Promise.all([page.waitForEvent("download"), region().getByRole("button", {name: "Download Claude prompt"}).click()]);
    assert.match(download.suggestedFilename(), /^blender-1-/);
    await region().getByRole("button", {name: "Copy finalisation command"}).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), "FINALISE BLENDER HANDOFF");
    await page.reload();
    await page.getByRole("navigation", {name: "Workspace navigation"}).getByRole("button", {name: "Video generation"}).click();
    await region().getByText("Blender handoff awaiting reconciliation").waitFor();
    await context.close();
    page = await open();
    await region().getByText("Blender handoff awaiting reconciliation").waitFor();

    const h = plan.blender.history[0];
    const manifest = blenderReturn(h, 2);
    const importReturn = value => region().getByLabel("Import return manifest").setInputFiles({name: "manifest.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(value))});
    await importReturn({...manifest, returnedRevision: 1, outputs: [], assets: []});
    await region().getByText("Missing output role: blockout").waitFor();
    assert.equal(await region().getByRole("button", {name: "Approve reconciliation"}).isDisabled(), true);
    await importReturn(manifest);
    await region().getByText("Returned: 50mm", {exact: true}).waitFor();
    for (const o of manifest.outputs) {
      await region().getByLabel("Upload " + o.filename, {exact: true}).setInputFiles({name: o.filename, mimeType: "application/octet-stream", buffer: blenderBytes[o.assetId]});
      await region().getByRole("link", {name: o.filename, exact: true}).waitFor();
    }
    await region().getByLabel("I reviewed the continuity impact on adjoining shots").check();
    await region().getByRole("button", {name: "Approve reconciliation"}).click();
    await region().getByText("Handoff status: approved").waitFor();
    assert.equal(await region().getByText("Blender handoff awaiting reconciliation").count(), 0);
    await region().getByText("Blender revision history").click();
    await region().getByText(/Clip 1 · approved/).click();
    await region().getByRole("button", {name: "Download return revision 1"}).waitFor();
    await region().getByRole("button", {name: "Download return revision 2"}).waitFor();
    console.log("Blender browser workflow passed with synthetic API and files, including reopened session and reconciliation.");
  } finally {await browser.close();}
})().catch(error => {console.error(error); process.exitCode = 1;});
