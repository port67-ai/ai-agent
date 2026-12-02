import type { BrandIntelVersion, Commission, CustomerAccount, Generation, PipelineEntry, ProjectStyleReference, VideoPlan } from "./model";
import { GENERATIONS, INPUTS, MAX_ANSWER, generationDef } from "./commissions";
import { DOSSIER_SECTION } from "./prompt-variables";
import { lockLine, scriptText } from "./video-steps";
import { styleContext } from "./style-reference";

// The values behind the prompt variables (CHG-0143, CHG-0144). Server side. Each function returns a value for every variable a step can use,
// and blank information says so in words, so the model is told what is missing. Variable names and meanings: prompt-variables.ts.
export const CUT_SECTION = 3000;
export const CUT_AUDIENCE = 1500;
const NOT_GIVEN = "(not supplied)";

export const redLineText = (customer: CustomerAccount) => customer.redLines.map((r) => `- [${r.category}] ${r.text}${r.reason ? ` (${r.reason})` : ""}`).join("\n");
const answersOf = (c: Commission, key: "objective" | "product" | "brand") => {
  const def = INPUTS.find((d) => d.key === key)!;
  const lines = def.prompts.map((q) => ({ l: q.label, t: (c.answers[key]?.[q.key] || "").trim() })).filter((x) => x.t).map((x) => `- ${x.l} ${x.t.slice(0, MAX_ANSWER)}`);
  return lines.length ? lines.join("\n") : "(no answers entered)";
};

/** Customer account, dossier and saved project answers. */
export function blockValues(customer: CustomerAccount, c: Commission, dossier?: BrandIntelVersion): Record<string, string> {
  const authorised = !!customer.textAuthorisation;
  const typed = (t?: string) => (authorised ? (t || "").trim() || "(none entered)" : "(not available: a producer has not authorised AI to read the typed brand text on the customer account)");
  const socials = Object.entries(customer.socials).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n");
  const section = (id: string) => dossier ? (dossier.sections[id as keyof typeof dossier.sections] || "(not available)").slice(0, CUT_SECTION) : "(Brand Intelligence has not been run for this account)";
  const saved = GENERATIONS.filter((g) => c.audience?.[g.key] && (c.directionGenerations || []).includes(g.key));
  const rules = [
    c.preserve.length ? `Must be kept:\n${c.preserve.map((e) => `- ${e.text}`).join("\n")}` : "",
    c.change.length ? `Can change or is out of character:\n${c.change.map((e) => `- ${e.text}`).join("\n")}` : "",
    c.wentTooFar.trim() ? `An example that went too far: ${c.wentTooFar.trim()}` : "",
  ].filter(Boolean).join("\n\n");
  const claims = (c.aiNotes?.product?.sections || []).filter((s) => s.title === "Creative proof points" || s.title === "Claim boundaries").map((s) => `${s.title}: ${s.text}`).join("\n\n");
  return {
    social_links: socials || "(none supplied)",
    brand_purpose: typed(customer.purposeText), known_for: typed(customer.knownFor),
    red_lines: customer.redLines.length ? redLineText(customer) : "(none recorded)",
    ...Object.fromEntries(Object.entries(DOSSIER_SECTION).map(([name, id]) => [name, section(id)])),
    objective_answers: answersOf(c, "objective"), product_answers: answersOf(c, "product"), brand_answers: answersOf(c, "brand"),
    preserve_and_change_rules: rules || "(none recorded)",
    audience_answers: saved.length ? saved.map((g) => `${g.label} (${g.range}):\n${Object.entries(c.audience![g.key]!.answers).filter(([, v]) => v).map(([k, v]) => `- ${k}: ${v.slice(0, CUT_AUDIENCE)}`).join("\n")}`).join("\n\n") : "(none saved)",
    claim_limits: claims || "(none: Generate from AI has not been run on the Product input)",
  };
}

/** The project's own details, as the research prompts have always had them. */
export function projectValues(customer: CustomerAccount, c: Commission): Record<string, string> {
  const saved = GENERATIONS.filter((g) => c.audience?.[g.key] && (c.directionGenerations || []).includes(g.key));
  const audience = saved.length ? saved.map((g) => `${g.label} (${g.range}): ${(c.audience![g.key]!.answers.who || "").slice(0, 400)}`).join("; ") : "(unknown)";
  const goal = (c.answers.objective.why || c.answers.objective.success || "").trim();
  return {
    company: customer.name,
    product: c.brief?.product?.trim() || "(not specified: identify the options and proceed with a clearly labelled assumption)",
    website: customer.website || "(none supplied)",
    market: c.brief?.market?.trim() || "(not specified: infer and label it)",
    timing: c.brief?.timing?.trim() || NOT_GIVEN,
    audience, goal: goal || "(unknown)", constraints: "(none supplied)",
    variant: "(not specified)",
    product_url: c.brief?.productUrl?.trim() || "(none supplied)",
    sub_brand: c.brief?.subBrand?.trim() || "(none supplied)",
    format: c.brief?.format?.trim() || "(not specified)",
  };
}

export const CUT_RULES = 3000;
/**
 * The locked rules block (CHG-0145). Built by code, never by a model, and added unchanged after the prompt of every AI step, so the client's
 * limits reach the later video steps intact instead of only through the Project information summary.
 */
export function lockedRules(customer: CustomerAccount, c: Commission, dossier?: BrandIntelVersion): string {
  const list = (items: string[]) => items.map((t) => `- ${t}`).join("\n");
  const out = c.change.filter((e) => e.kind === "out_of_character").map((e) => e.text);
  const can = c.change.filter((e) => e.kind === "can_change").map((e) => e.text);
  const unsorted = c.change.filter((e) => e.kind !== "out_of_character" && e.kind !== "can_change").map((e) => e.text);
  const section = (id: "6" | "7") => dossier ? (dossier.sections[id] || "").trim().slice(0, CUT_RULES) : "";
  const parts: [string, string][] = [
    ["CLIENT RED LINES (verbatim, from the customer account)", customer.redLines.length ? redLineText(customer) : "- none recorded"],
    ["MUST BE KEPT (this project's preserve list)", c.preserve.length ? list(c.preserve.map((e) => `${e.text}${e.scope === "single_campaign" ? " (this campaign)" : ""}`)) : ""],
    ["OUT OF CHARACTER, NEVER DO", list(out)],
    ["CAN CHANGE OR IS OUT OF CHARACTER (not yet sorted; treat as out of character unless the brief clearly allows it)", list(unsorted)],
    ["CAN CHANGE (freedom the client allows)", list(can)],
    ["WENT TOO FAR (an example to stay well clear of)", c.wentTooFar.trim()],
    ["BRAND GUARDRAILS FROM RESEARCH (dossier section 6)", section("6")],
    ["RESEARCHED RED LINES (dossier section 7; items marked as stated by the brand are rules, inferred items are strong cautions)", section("7")],
  ];
  return `<locked_rules>
LOCKED RULES. Built by the app from the client's settings and the brand research. They override everything else in the prompt and the data. Never contradict, soften or work around them. If a request conflicts with them, follow these rules and say what you left out and why.

${parts.filter(([, t]) => t).map(([h, t]) => `${h}:\n${t}`).join("\n\n")}
</locked_rules>`;
}

export type StepCtx = {
  customer: CustomerAccount; commission: Commission; generation: Generation; dossier?: BrandIntelVersion; plan?: VideoPlan;
  images?: { name: string; description: string; title?: string; category?: string; locks?: string; profile?: { locks?: string } }[]; style?: ProjectStyleReference;
};
const NOT_YET = "(not accepted yet)";
/** Everything the audience agent and the video steps can be given: the account, dossier and answers above, the age group, and the video work so far. */
export function stepValues(x: StepCtx): Record<string, string> {
  const g = generationDef(x.generation);
  const plan = x.plan, pipe = plan?.pipeline;
  const accepted = (e?: PipelineEntry) => (e?.accepted && e.text.trim() ? e.text : NOT_YET);
  const refs = (plan?.references || []).filter((r) => r.accepted);
  const sheets = (plan?.sheets || []).filter((s) => s.accepted);
  const mine = x.commission.audience?.[x.generation];
  return {
    ...blockValues(x.customer, x.commission, x.dossier),
    ...projectValues(x.customer, x.commission),
    age_group: g ? `${g.label}, ages ${g.range}${g.minors ? ". This range includes people under 18." : ""}` : x.generation,
    // The target age group's own saved answers, not every group.
    audience_answers: mine ? Object.entries(mine.answers).filter(([, v]) => v).map(([k, v]) => `- ${k}: ${v.slice(0, CUT_AUDIENCE)}`).join("\n") || "(none saved)" : "(none saved)",
    style_reference: styleContext(x.style).trim() || "(no style reference saved)",
    accepted_references: refs.length ? refs.map((r) => `- ${r.title}: palette ${r.palette || "n/a"}; composition ${r.composition || "n/a"}; camera ${r.camera || "n/a"}; look ${r.film || "n/a"}; lens ${r.lens || "n/a"}${r.why ? `; why: ${r.why}` : ""}`).join("\n") : "(none accepted yet)",
    approved_script: plan?.script ? scriptText(plan.script) : "(no script saved)",
    accepted_sheets: sheets.length ? sheets.map((s) => `- [${s.kind}] ${s.name}: ${s.description}${s.details ? ` Details: ${s.details}` : ""}`).join("\n") : "(none accepted yet)",
    image_library: x.images?.length ? x.images.map((i) => `- @${i.name}${i.category ? ` [${i.category}]` : ""}${i.title ? ` (${i.title})` : ""}${i.description ? `: ${i.description}` : ""}${lockLine(i)}`).join("\n") : "(none uploaded)",
    project_information: accepted(pipe?.info), story_bible: accepted(pipe?.story), scenecraft: accepted(pipe?.scene),
    voicesheet: accepted(pipe?.voice), director_beats: accepted(pipe?.beats),
  };
}
