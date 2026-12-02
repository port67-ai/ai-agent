import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AGENT_SLOTS } from "../src/lib/factory/agent-prompts";
import { BLOCKS, MANIFESTS, manifestFor, type BlockKey } from "../src/lib/factory/context-blocks";
import { VARIABLES, variablesForBlock } from "../src/lib/factory/prompt-variables";
import { AgentPanel, type AgentSettings } from "../src/components/factory/AgentPopout";

// Information shown in the AI agent box (CHG-0142): each item is a prompt variable such as {{company}}, with Insert and hover help.
// Every agent slot has a manifest, every key in a manifest is a described block, and no description is empty.
for (const slot of AGENT_SLOTS) {
  const m = manifestFor(slot);
  assert.ok(m, `manifest for ${slot}`);
  const seen = new Set<string>();
  for (const e of m!.entries) {
    assert.ok(BLOCKS[e.key], `${slot}: ${e.key} is a known block`);
    assert.ok(!seen.has(e.key), `${slot}: ${e.key} listed once`);
    seen.add(e.key);
    assert.ok(e.plan || e.today.state !== "none", `${slot}: ${e.key} is planned or sent today`);
  }
}
for (const [key, b] of Object.entries(BLOCKS)) {
  assert.ok(b.label.trim() && b.what.trim() && b.where.trim(), `${key} has a label, description and place`);
}
assert.equal(Object.keys(MANIFESTS).length, AGENT_SLOTS.length, "one manifest per agent slot, none extra");
for (const v of VARIABLES) if (v.block) assert.ok(BLOCKS[v.block as BlockKey], `${v.name} belongs to a known block`);
assert.deepEqual(variablesForBlock("dos.1").map((v) => v.name), ["dossier_reality_gap"]);

// What the code sends today, checked against the facts the manifests state.
const today = (slot: keyof typeof MANIFESTS, key: BlockKey) => MANIFESTS[slot].entries.find((e) => e.key === key)?.today.state ?? "none";
assert.equal(today("research:commission-objective", "dos.1"), "none", "the original objective prompt does not read the dossier");
assert.equal(today("synthesis:video-project-info", "dos.4"), "cut", "project information reads the dossier cut at 3,000 characters");
assert.equal(today("synthesis:intended-audience", "dos.4"), "full", "the audience agent reads the dossier up to 8,000 characters");
assert.equal(today("synthesis:video-director-beats", "dos.4"), "none", "beats do not read the dossier");
assert.equal(today("synthesis:video-technical", "vid.beats"), "full");

// A research step: variables are named, Insert works for those the step fills in, and the ones in the prompt are marked.
const keys = ["company", "product", "website", "dossier_reality_gap", "red_lines", "brand_purpose", "known_for", "social_links"];
const research: AgentSettings = {
  slot: "research:commission-objective", label: "Commission objective", stage: "research",
  route: { provider: "openai", model: "gpt-5-mini", source: "slot" },
  providers: [{ id: "openai", label: "OpenAI", models: ["gpt-5-mini"] }],
  switches: { research: true, synthesis: true },
  prompt: { body: "Write for {{company}}.", isDefault: true, version: 0, defaultBody: "Write for {{company}}.", placeholders: keys.map((key) => ({ key, label: key })), contract: "OUTPUT RULES" },
};
const h = renderToStaticMarkup(<AgentPanel s={research} busy={false} onRoute={() => {}} onPrompt={() => {}} onReset={() => {}} />);
assert.match(h, /<h5>Information for this prompt<\/h5>/);
assert.match(h, /<code>\{\{company\}\}<\/code>/);
assert.match(h, /<code>\{\{dossier_reality_gap\}\}<\/code><span class="f-tag light">digest<\/span><span class="f-tag red">not sent<\/span>/);
assert.match(h, /<span class="f-tag green">in your prompt<\/span>/, "company is in the prompt");
assert.match(h, /<button type="button" class="f-button secondary w-block-insert" aria-label="Insert \{\{dossier_reality_gap\}\} into the prompt">Insert<\/button>/);
assert.match(h, /<span role="tooltip" id="blk-dossier-reality-gap" class="w-block-tip"><strong>Dossier: reality gap<\/strong>/);
assert.match(h, /Edit it in: Brand Intelligence dossier on the customer account\./);
assert.match(h, /Filled in automatically when this step runs\./);
assert.match(h, /Insert adds a variable to the prompt at the cursor\./);
// A variable this step does not fill in cannot be inserted.
assert.match(h, /<button type="button" class="f-button secondary w-block-insert" disabled="" aria-label="Insert \{\{sub_brand\}\} into the prompt">Insert<\/button>/);
assert.match(h, /Cannot be used in this step&#x27;s prompt yet\./);
assert.match(h, /Copy brief for an LLM/);
assert.match(h, /<select aria-label="Large language model"/);
assert.match(h, /<textarea aria-label="Prompt"/);

// A video step does not take variables: it says so, lists what it receives, and offers no Insert.
const video = renderToStaticMarkup(<AgentPanel s={{ ...research, slot: "synthesis:video-technical", label: "Technical prompt", stage: "synthesis", prompt: { ...research.prompt, placeholders: [] } }} busy={false} onRoute={() => {}} onPrompt={() => {}} onReset={() => {}} />);
assert.match(video, /cannot take variables yet/);
assert.match(video, /Built by code for this step\. It has no variable\./);
assert.doesNotMatch(video, /Insert \{\{/, "no Insert on a step that takes no variables");
console.log("factory context blocks ok");
