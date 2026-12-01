import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AGENT_SLOTS, blockTokensIn, checkPrompt } from "../src/lib/factory/agent-prompts";
import { BLOCKS, MANIFESTS, blockToken, manifestFor, type BlockKey } from "../src/lib/factory/context-blocks";
import { AgentPanel, type AgentSettings } from "../src/components/factory/AgentPopout";

// Context blocks shown in the AI agent box (CHG-0142). Insert is a drafting aid; what the steps are sent is unchanged.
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

// What the code sends today, checked against the facts the manifests state.
const today = (slot: keyof typeof MANIFESTS, key: BlockKey) => MANIFESTS[slot].entries.find((e) => e.key === key)?.today.state ?? "none";
assert.equal(today("research:commission-objective", "dos.1"), "none", "the objective draft does not read the dossier today");
assert.equal(today("synthesis:video-project-info", "dos.4"), "cut", "project information reads the dossier cut at 3,000 characters");
assert.equal(today("synthesis:intended-audience", "dos.4"), "full", "the audience agent reads the dossier up to 8,000 characters");
assert.equal(today("synthesis:video-director-beats", "dos.4"), "none", "beats do not read the dossier");
assert.equal(today("synthesis:video-technical", "vid.beats"), "full");

// The panel names each block, shows both tags and the hover description.
const settings: AgentSettings = {
  slot: "synthesis:video-project-info", label: "Video project information", stage: "synthesis",
  route: { provider: "openai", model: "gpt-5-mini", source: "slot" },
  providers: [{ id: "openai", label: "OpenAI", models: ["gpt-5-mini"] }],
  switches: { research: true, synthesis: true },
  prompt: { body: "Write the project information.", isDefault: true, version: 0, defaultBody: "Write the project information.", placeholders: [], contract: "OUTPUT RULES" },
};
const h = renderToStaticMarkup(<AgentPanel s={settings} busy={false} onRoute={() => {}} onPrompt={() => {}} onReset={() => {}} />);
assert.match(h, /<h5>Blocks for this prompt<\/h5>/);
assert.match(h, /<li class="w-block" tabindex="0" aria-describedby="blk-dos-4"><code>dos\.4<\/code><span class="f-tag light">full text<\/span><span class="f-tag stale">cut<\/span>/);
assert.match(h, /<span role="tooltip" id="blk-dos-4" class="w-block-tip"><strong>Dossier 4: visual and channel look<\/strong>/);
assert.match(h, /Edit it in: Brand Intelligence dossier\./);
assert.match(h, /Plan: full text\. Today: cut, first 3,000 characters of the section\./);
assert.match(h, /Sent today but not listed separately in the plan \(the locked rules block takes over red lines, guardrails and rules\):/);
assert.match(h, /Insert adds a block reference to the prompt text at the cursor\./);
// Every block has an Insert button, and a reference is refused on save because nothing resolves it yet.
assert.match(h, /<button type="button" class="f-button secondary w-block-insert" aria-label="Insert block dos\.4 into the prompt">Insert<\/button>/);
assert.equal(blockToken("dos.4"), "{{block:dos.4}}");
assert.deepEqual(blockTokensIn("Use {{block:dos.4}} and {{ block:proj.brand }} and {{audience}}"), ["{{block:dos.4}}", "{{ block:proj.brand }}"]);
assert.throws(() => checkPrompt("synthesis:video-project-info", "Use {{block:dos.4}} here"), /Block reference cannot be saved yet: \{\{block:dos\.4\}\}/);
assert.equal(checkPrompt("synthesis:video-project-info", "Plain prompt."), "Plain prompt.");
// A block planned but not sent today says so.
assert.match(h, /<code>proj\.claims<\/code><span class="f-tag light">full text<\/span><span class="f-tag red">not sent<\/span>/);
// The model and prompt controls are still there.
assert.match(h, /<select aria-label="Large language model"/);
assert.match(h, /<textarea aria-label="Prompt"/);
console.log("factory context blocks ok");
