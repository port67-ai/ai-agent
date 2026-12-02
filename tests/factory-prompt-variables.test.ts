import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AGENT_SLOTS, DEFAULT_PROMPTS, MAX_PROMPT, PLACEHOLDERS, checkPrompt, placeholdersIn } from "../src/lib/factory/agent-prompts";
import { DOSSIER_SECTION, EXTRA_PLACEHOLDERS, STEP_VARIABLES, VARIABLES, tuningBrief, variableInfo } from "../src/lib/factory/prompt-variables";
import { lockedRules, stepValues } from "../src/lib/factory/prompt-values";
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
  } else {
    assert.deepEqual(keys, STEP_VARIABLES[slot] ?? [], `${slot} accepts its listed variables`);
    for (const k of keys) assert.ok(variableInfo(k), `${slot}: ${k} is described in the registry`);
  }
}
for (const slot of ["synthesis:video-shotcaller", "synthesis:video-magicut", "synthesis:video-prompts"] as const) assert.deepEqual(PLACEHOLDERS[slot], [], `${slot} takes no variables`);
assert.ok(!PLACEHOLDERS["synthesis:intended-audience"].some((p) => p.key === "audience_answers"), "the audience agent cannot read its own output");
assert.ok(PLACEHOLDERS["synthesis:video-technical"].some((p) => p.key === "director_beats"));
assert.ok(!PLACEHOLDERS["synthesis:video-script"].some((p) => p.key === "director_beats"), "a step cannot read work that comes after it");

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

// A prompt that holds variables is filled in; the locked rules block always follows it, then the fixed output rules (CHG-0145).
const withVars = researchInstructions("objective", authorised, commission, "Hello {{company}}. Gap: {{dossier_reality_gap}}", dossier);
assert.match(withVars, /Hello Nash's\. Gap: Gap text/);
assert.match(withVars, /<locked_rules>[\s\S]*CLIENT RED LINES \(verbatim[\s\S]*- \[topic\] No politics \(client request\)[\s\S]*<\/locked_rules>\n\nOUTPUT RULES \(fixed\)/);
const placed = researchInstructions("objective", authorised, commission, "Limits:\n{{red_lines}}", dossier);
assert.match(placed, /Limits:\n- \[topic\] No politics \(client request\)/);
assert.equal((placed.match(/No politics/g) || []).length, 2, "placing the red lines repeats them; the locked block always holds them");
const empty = researchInstructions("objective", customer, commission, "x", undefined);
assert.match(empty, /CLIENT RED LINES \(verbatim, from the customer account\):\n- \[topic\] No politics/);
assert.doesNotMatch(researchInstructions("product", authorised, commission, undefined, dossier), /\{\{[a-z_]+\}\}/, "no unfilled variable in the original prompt");

// The audience agent and video steps: every variable a step accepts has a value, and later work shows only once accepted.
const plan = {
  references: [{ id: "r1", title: "Rain noir", palette: "grey", composition: "wide", camera: "handheld", film: "grain", lens: "35mm", why: "mood", accepted: true }, { id: "r2", title: "Rejected", accepted: false }],
  sheets: [{ id: "s1", kind: "person", name: "Anna", description: "The commuter", details: "", accepted: true }],
  script: { template: "custom", title: "Winter", narrative: "She arrives.", shots: [], savedBy: "a", savedAt: "t" },
  pipeline: { info: { text: "SUMMARY TEXT", accepted: true }, story: { text: "DRAFT STORY", accepted: false }, beats: { text: "BEATS", accepted: true } },
} as unknown as import("../src/lib/factory/model").VideoPlan;
const images = [{ name: "car", description: "A red car", title: "Car", category: "Product" }];
const sv = stepValues({ customer: authorised, commission, generation: "gen_x", dossier, plan, images });
for (const slot of Object.keys(STEP_VARIABLES)) for (const k of STEP_VARIABLES[slot]) assert.ok(typeof sv[k] === "string" && sv[k].length > 0, `${slot}: ${k} has a value`);
assert.match(sv.age_group, /Gen X, ages 46/);
assert.match(sv.accepted_references, /Rain noir: palette grey/);
assert.doesNotMatch(sv.accepted_references, /Rejected/, "a reference you have not accepted is not given");
assert.match(sv.accepted_sheets, /\[person\] Anna: The commuter/);
assert.match(sv.approved_script, /Approved narrative:\nShe arrives\./);
assert.equal(sv.image_library, "- @car [Product] (Car): A red car");
assert.equal(sv.project_information, "SUMMARY TEXT");
assert.equal(sv.story_bible, "(not accepted yet)", "a draft that is not accepted is withheld");
assert.equal(sv.director_beats, "BEATS");
assert.equal(sv.style_reference, "(no style reference saved)");
assert.match(sv.audience_answers, /- who: Commuters/, "the target age group's own answers");
assert.equal(stepValues({ customer, commission, generation: "gen_y" }).audience_answers, "(none saved)");
assert.equal(stepValues({ customer, commission, generation: "gen_x" }).project_information, "(not accepted yet)");

// The locked rules block: built by code from the account, the project and dossier sections 6 and 7; empty parts are left out.
const ruled = { ...commission, change: [{ id: "c1", text: "Music style", scope: "recurring", kind: "can_change" }, { id: "c2", text: "Slapstick", scope: "recurring", kind: "out_of_character" }, { id: "c3", text: "Old entry", scope: "recurring" }] } as unknown as Commission;
const rd = { ...dossier, sections: { ...dossier.sections, "6": "Avoid stock chefs", "7": "Never discount [Stated]" } } as unknown as BrandIntelVersion;
const lr = lockedRules(customer, ruled, rd);
assert.match(lr, /^<locked_rules>\nLOCKED RULES\./);
assert.match(lr, /MUST BE KEPT \(this project's preserve list\):\n- Warm tone/);
assert.match(lr, /OUT OF CHARACTER, NEVER DO:\n- Slapstick/);
assert.match(lr, /CAN CHANGE \(freedom the client allows\):\n- Music style/);
assert.match(lr, /not yet sorted[^\n]*:\n- Old entry/);
assert.match(lr, /WENT TOO FAR[^\n]*:\nA parody ad/);
assert.match(lr, /dossier section 6\):\nAvoid stock chefs/);
assert.match(lr, /dossier section 7[^\n]*:\nNever discount \[Stated\]/);
const bare = lockedRules({ ...customer, redLines: [] } as CustomerAccount, { ...commission, preserve: [], change: [], wentTooFar: "" } as Commission);
assert.match(bare, /CLIENT RED LINES[^\n]*:\n- none recorded/);
assert.doesNotMatch(bare, /MUST BE KEPT|WENT TOO FAR|dossier section/, "empty parts are left out");

// Every default prompt uses only variables its step fills in, and stays within the prompt limit.
for (const slot of AGENT_SLOTS) {
  const allowed = PLACEHOLDERS[slot].map((p) => p.key);
  for (const k of placeholdersIn(DEFAULT_PROMPTS[slot])) assert.ok(allowed.includes(k), `${slot} default uses {{${k}}}, which it fills in`);
  assert.ok(DEFAULT_PROMPTS[slot].length <= MAX_PROMPT, `${slot} default fits the prompt limit`);
}

// What can be saved.
assert.equal(checkPrompt("research:commission-objective", "Use {{dossier_voice}} and {{company}}"), "Use {{dossier_voice}} and {{company}}");
assert.equal(checkPrompt("synthesis:video-script", "Use {{dossier_voice}} and {{accepted_references}}"), "Use {{dossier_voice}} and {{accepted_references}}");
assert.throws(() => checkPrompt("synthesis:video-script", "Use {{director_beats}}"), /Unknown placeholder: \{\{director_beats\}\}/);
assert.throws(() => checkPrompt("synthesis:video-magicut", "Use {{company}}"), /no placeholders/);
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
