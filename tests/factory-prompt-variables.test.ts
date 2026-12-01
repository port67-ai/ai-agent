import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AGENT_SLOTS, PLACEHOLDERS, checkPrompt, placeholdersIn } from "../src/lib/factory/agent-prompts";
import { DOSSIER_SECTION, EXTRA_PLACEHOLDERS, VARIABLES, tuningBrief, variableInfo } from "../src/lib/factory/prompt-variables";
import { RESEARCH_SLOT, promptValues, researchInstructions, type ResearchInput } from "../src/lib/factory/commission-agents";
import type { BrandIntelVersion, Commission, CustomerAccount } from "../src/lib/factory/model";

// Readable prompt variables (CHG-0142): the registry, run-time resolution in the research prompts, the LLM brief and the reference document.
const names = VARIABLES.map((v) => v.name);
assert.equal(new Set(names).size, names.length, "each variable is listed once");
for (const v of VARIABLES) {
  assert.match(v.name, /^[a-z_]+$/, `${v.name} fits the placeholder pattern`);
  assert.ok(v.label.trim() && v.what.trim() && v.from.trim(), `${v.name} has a label, description and place`);
}
for (const slot of AGENT_SLOTS) {
  const keys = PLACEHOLDERS[slot].map((p) => p.key);
  if (slot.startsWith("research:")) {
    for (const e of EXTRA_PLACEHOLDERS) assert.ok(keys.includes(e.key), `${slot} accepts ${e.key}`);
    for (const k of keys) assert.ok(variableInfo(k), `${slot}: ${k} is described in the registry`);
  } else assert.deepEqual(keys, [], `${slot} has no variables yet`);
}

const customer = {
  id: "c1", name: "Nash's", website: "https://nashs.example.com", socials: { instagram: "https://instagram.com/nashs" },
  redLines: [{ id: "r1", category: "topic", text: "No politics", reason: "client request", addedBy: "a", addedAt: "t" }],
  brandPurpose: [], purposeText: "Bread for everyone", knownFor: "Sourdough",
} as unknown as CustomerAccount;
const commission = {
  id: "p1", customerId: "c1", name: "Autumn loaf",
  answers: { objective: { why: "Sales are flat" }, product: { offer: "The loaf" }, audience: {}, brand: {} },
  brief: { product: "Sourdough loaf", market: "UK", timing: "Autumn" },
  audience: { gen_x: { answers: { who: "Commuters", motivation: "Saving time" }, savedAt: "t", savedBy: "a" } }, directionGenerations: ["gen_x"],
  preserve: [{ id: "a", text: "Warm tone", scope: "recurring", addedBy: "a", addedAt: "t" }], change: [], wentTooFar: "A parody ad",
  aiNotes: { product: { sections: [{ title: "Claim boundaries", text: "No health claims" }], sources: [], generatedAt: "t", by: "a", model: "m" } },
} as unknown as Commission;
const dossier = { version: 2, sections: { "1": "Gap text", "2": "x".repeat(5000) } } as unknown as BrandIntelVersion;
const authorised = { ...customer, textAuthorisation: { authorisedBy: "a", at: "t" } } as CustomerAccount;

// Every variable a research prompt accepts has a value, for all three prompts, with or without a dossier.
for (const input of ["objective", "product", "brand"] as ResearchInput[]) {
  for (const d of [undefined, dossier]) {
    const values = promptValues(customer, commission, input, d);
    for (const p of PLACEHOLDERS[RESEARCH_SLOT[input]]) assert.ok(typeof values[p.key] === "string" && values[p.key].length > 0, `${input}: ${p.key} has a value`);
  }
}
const v = promptValues(authorised, commission, "objective", dossier);
assert.equal(v.company, "Nash's");
assert.match(v.social_links, /instagram: https:\/\/instagram\.com\/nashs/);
assert.equal(v.brand_purpose, "Bread for everyone");
assert.equal(v.known_for, "Sourdough");
assert.match(promptValues(customer, commission, "objective").brand_purpose, /not available/, "typed brand text is withheld until a producer authorises it");
assert.equal(v.red_lines, "- [topic] No politics (client request)");
assert.equal(v.dossier_reality_gap, "Gap text");
assert.equal(v.dossier_offering.length, 3000, "a dossier section is cut at 3,000 characters");
assert.equal(v.dossier_voice, "(not available)", "a section the dossier lacks says so");
assert.match(promptValues(customer, commission, "objective").dossier_voice, /has not been run/);
assert.match(v.objective_answers, /Sales are flat/);
assert.match(v.product_answers, /The loaf/);
assert.equal(promptValues(customer, commission, "objective").brand_answers, "(no answers entered)");
assert.match(v.audience_answers, /Gen X/);
assert.match(v.audience_answers, /- motivation: Saving time/);
assert.match(v.preserve_and_change_rules, /Warm tone/);
assert.match(v.preserve_and_change_rules, /A parody ad/);
assert.equal(v.claim_limits, "Claim boundaries: No health claims");
assert.equal(Object.keys(DOSSIER_SECTION).length, 8, "all eight dossier sections have a variable");

// A prompt that holds variables is filled in; the red lines are always present, once.
const withVars = researchInstructions("objective", authorised, commission, "Hello {{company}}. Gap: {{dossier_reality_gap}}", dossier);
assert.match(withVars, /Hello Nash's\. Gap: Gap text/);
assert.match(withVars, /CLIENT RED LINES \(verbatim/, "red lines are added at the end when the prompt does not place them");
const placed = researchInstructions("objective", authorised, commission, "Limits:\n{{red_lines}}", dossier);
assert.match(placed, /Limits:\n- \[topic\] No politics \(client request\)/);
assert.doesNotMatch(placed, /CLIENT RED LINES \(verbatim/, "no second copy when the prompt places the red lines");
assert.equal((placed.match(/No politics/g) || []).length, 1);
assert.doesNotMatch(researchInstructions("product", authorised, commission, undefined, dossier), /\{\{[a-z_]+\}\}/, "no unfilled variable in the original prompt");

// What can be saved.
assert.equal(checkPrompt("research:commission-objective", "Use {{dossier_voice}} and {{company}}"), "Use {{dossier_voice}} and {{company}}");
assert.throws(() => checkPrompt("synthesis:video-script", "Use {{dossier_voice}}"), /no placeholders/);
assert.throws(() => checkPrompt("research:commission-objective", "Use {{dossier_vioce}}"), /Unknown placeholder: \{\{dossier_vioce\}\}/);
assert.deepEqual(placeholdersIn("{{a_b}} {{ c }} {{block:dos.4}}"), ["a_b", "c"]);

// The brief for an LLM lists what the step accepts, separately from what it does not.
const brief = tuningBrief({ label: "Commission objective", web: true, body: "MY PROMPT {{company}}", contract: "FIXED RULES", available: PLACEHOLDERS["research:commission-objective"].map((p) => p.key) });
assert.match(brief, /Available in this step[\s\S]*\{\{dossier_voice\}\} \(Dossier: voice and tone\)/);
assert.match(brief, /MY PROMPT \{\{company\}\}/);
assert.match(brief, /FIXED RULES/);
assert.match(brief, /Exists but not available in this step[\s\S]*\{\{sub_brand\}\}/, "variables the objective step lacks are named so an LLM does not use them");
assert.doesNotMatch(brief, /—/, "no em dashes");
const none = tuningBrief({ label: "Script", web: false, body: "B", contract: "C", available: [] });
assert.match(none, /Available in this step\n\n\(none\)/);

// The reference document names every variable.
const doc = readFileSync(join(process.cwd(), "docs/PROMPT_VARIABLES.md"), "utf8");
for (const name of names) assert.ok(doc.includes(`{{${name}}}`), `docs/PROMPT_VARIABLES.md describes {{${name}}}`);
console.log("factory prompt variables ok");
