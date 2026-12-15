import type { BlockKey } from "./context-blocks";

// Prompt variables (CHG-0142). Pure and client-safe. A variable is a readable name in double braces, such as {{company}} or {{dossier_reality_gap}},
// that a prompt can hold. At run time the code replaces it with the stored information it names.
// Variables resolve today in the three "Generate from AI" research prompts (objective, product, brand expression). Other steps build their own context in code.
export type VarGroup = "account" | "dossier" | "project" | "answers" | "video";
export type VarInfo = {
  name: string;
  /** Plain-English name shown in the AI agent box. */
  label: string;
  /** What the value contains, and what it says when there is nothing to put in. */
  what: string;
  /** Where a producer edits the information. */
  from: string;
  group: VarGroup;
  /** The context block the variable belongs to, for the plan and today tags. */
  block?: BlockKey;
  /** True for variables added in CHG-0142; the older ones (company, product and so on) already existed. */
  added?: boolean;
};

const D = "Brand Intelligence dossier on the customer account";
const CUT = "Cut at 3,000 characters. Says that Brand Intelligence has not been run when the account has no finished dossier.";
export const VARIABLES: VarInfo[] = [
  // Customer account
  { name: "company", label: "Company name", what: "The business name on the customer account.", from: "Customer account, Business details", group: "account", block: "acct.identity" },
  { name: "website", label: "Company website", what: "The website on the customer account. Says (none supplied) when blank.", from: "Customer account, Business details", group: "account", block: "acct.identity" },
  { name: "social_links", label: "Social links", what: "One line per social account on the customer account, as platform: link. Says (none supplied) when there are none.", from: "Customer account, Business details", group: "account", block: "acct.identity", added: true },
  { name: "brand_purpose", label: "Brand purpose", what: "The typed brand purpose. Given to the AI only after a producer authorises AI to read the typed text on the account; otherwise it says so.", from: "Customer account, Brand purpose", group: "account", block: "acct.purpose", added: true },
  { name: "known_for", label: "What the brand is known for", what: "The typed text on what the brand is known for. Same authorisation rule as the brand purpose.", from: "Customer account, Brand purpose", group: "account", block: "acct.purpose", added: true },
  { name: "red_lines", label: "Client red lines", what: "Every red line, as [category] text (reason). The red lines are always sent anyway, inside the locked rules block the app adds after every prompt, so use this only to repeat them where you want emphasis.", from: "Customer account, Red lines", group: "account", block: "acct.redlines", added: true },
  // Brand Intelligence dossier
  { name: "dossier_assumption", label: "Dossier: assumption to verify", what: `The one assumption or contradiction about the brand that most needs checking. ${CUT}`, from: D, group: "dossier", block: "dos.0", added: true },
  { name: "dossier_reality_gap", label: "Dossier: reality gap", what: `What the brand says about itself against how people really see it, and the tension between the two. ${CUT}`, from: D, group: "dossier", block: "dos.1", added: true },
  { name: "dossier_offering", label: "Dossier: offering and operations", what: `The product range and prices, practical quirks of the offer and the competitive frame. ${CUT}`, from: D, group: "dossier", block: "dos.2", added: true },
  { name: "dossier_audience", label: "Dossier: audience and culture", what: `The real customer groups, where they are, and how and when they use the brand. ${CUT}`, from: D, group: "dossier", block: "dos.3", added: true },
  { name: "dossier_visual_look", label: "Dossier: visual and channel look", what: `The brand's visual codes, how each channel looks and feels, and clichés to retire. ${CUT}`, from: D, group: "dossier", block: "dos.4", added: true },
  { name: "dossier_voice", label: "Dossier: voice and tone", what: `How the brand speaks: voice, vocabulary, and how tone shifts by channel. ${CUT}`, from: D, group: "dossier", block: "dos.5", added: true },
  { name: "dossier_guardrails", label: "Dossier: guardrails and cues", what: `Anti-patterns to avoid and the cues to build on. ${CUT}`, from: D, group: "dossier", block: "dos.6", added: true },
  { name: "dossier_red_lines", label: "Dossier: researched red lines", what: `Taboos and risks inferred from the brand's history, marked as stated or inferred. ${CUT}`, from: D, group: "dossier", block: "dos.7", added: true },
  // Project details
  { name: "product", label: "Product or service", what: "The specific offer this project is about. Says (not specified) and asks the AI to label an assumption when blank.", from: "Projects, Inputs, Project details", group: "project", block: "proj.brief" },
  { name: "product_url", label: "Product page link", what: "The product page link. Says (none supplied) when blank.", from: "Projects, Inputs, Project details", group: "project", block: "proj.brief" },
  { name: "sub_brand", label: "Sub-brand or collection", what: "The sub-brand or collection. Says (none supplied) when blank.", from: "Projects, Inputs, Project details", group: "project", block: "proj.brief" },
  { name: "market", label: "Market and geography", what: "The target market. Says (not specified) and asks the AI to infer and label it when blank.", from: "Projects, Inputs, Project details", group: "project", block: "proj.brief" },
  { name: "timing", label: "Campaign timing", what: "The campaign timing or season. Says (not supplied) when blank.", from: "Projects, Inputs, Project details", group: "project", block: "proj.brief" },
  { name: "format", label: "Video format", what: "The proposed campaign format. Says (not specified) when blank.", from: "Projects, Inputs, Project details", group: "project", block: "proj.brief" },
  { name: "variant", label: "Variant, package or tier", what: "Always says (not specified) today; no project field feeds it yet.", from: "Not entered anywhere", group: "project" },
  { name: "constraints", label: "Budget and constraints", what: "Always says (none supplied) today; no project field feeds it yet.", from: "Not entered anywhere", group: "project" },
  { name: "goal", label: "Business goal", what: "Your answer to why the client commissioned the work, or if blank your measure of success. Says (unknown) when both are blank. Left blank for the product prompt.", from: "Projects, Inputs, Objective", group: "project", block: "proj.objective" },
  { name: "audience", label: "Audience summary", what: "One line per age group saved for direction: the name, age range and the first 400 characters of the \"who\" answer. Says (unknown) when none.", from: "Projects, Inputs, Audience", group: "project", block: "proj.audience" },
  // Saved answers
  { name: "objective_answers", label: "Objective answers", what: "Every answer on the Commission objective input, one line each. Says (no answers entered) when empty. Each answer is cut at 3,000 characters.", from: "Projects, Inputs, Objective", group: "answers", block: "proj.objective", added: true },
  { name: "product_answers", label: "Product answers", what: "Every answer on the Product input, one line each. Says (no answers entered) when empty. Each answer is cut at 3,000 characters.", from: "Projects, Inputs, Product", group: "answers", block: "proj.product", added: true },
  { name: "brand_answers", label: "Brand expression answers", what: "Every answer on the Brand expression input, one line each. Says (no answers entered) when empty. Each answer is cut at 3,000 characters.", from: "Projects, Inputs, Brand expression", group: "answers", block: "proj.brand", added: true },
  { name: "preserve_and_change_rules", label: "Preserve and change rules", what: "What must be kept, what can change or is out of character, and the example that went too far. Says (none recorded) when empty.", from: "Projects, Inputs, Brand expression", group: "answers", block: "proj.rules", added: true },
  { name: "audience_answers", label: "Audience answers", what: "The saved audience answers for each age group selected for direction: who buys and influences, motivations, words they use, what puts them off, reach. Each answer is cut at 1,500 characters. Says (none saved) when empty.", from: "Projects, Inputs, Audience", group: "answers", block: "proj.audience", added: true },
  { name: "claim_limits", label: "Claim limits and proof points", what: "What the product may and may not claim and the proof points creative can use, from the Product AI notes. Says so when Generate from AI has not been run on the Product input.", from: "Projects, Inputs, Product, AI notes", group: "answers", block: "proj.claims", added: true },
  // The age group and the video work so far (the audience agent and the video steps only)
  { name: "age_group", label: "Age group", what: "The age group this run is for, with its age range, and a note when it includes people under 18.", from: "Projects, Video steps (the age group you chose)", group: "video" },
  { name: "style_reference", label: "Style reference", what: "The cinematic style fields, notes and recreation prompt from the screenshot analysed for the project. Says (no style reference saved) when there is none.", from: "Video steps, Project assets", group: "video", block: "vid.style" },
  { name: "accepted_references", label: "Accepted references", what: "The references you accepted, one line each: palette, composition, camera, look, lens and why. Says (none accepted yet) when there are none.", from: "Video steps, References", group: "video", block: "vid.refs" },
  { name: "approved_script", label: "Approved script", what: "The saved script or narrative, with its title. Says (no script saved) when there is none.", from: "Video steps, Scripting", group: "video", block: "vid.script" },
  { name: "accepted_sheets", label: "Accepted sheets", what: "The accepted character, product, location and prop sheets, one line each. Says (none accepted yet) when there are none.", from: "Video steps, Scripting", group: "video", block: "vid.sheets" },
  { name: "image_library", label: "Image library", what: "One line per project image: its @name, category, title and description, plus its never-change features when it has a detailed asset profile. The model sees these words, never the picture. Says (none uploaded) when empty.", from: "Video steps, Project assets", group: "video", block: "vid.images" },
  { name: "project_information", label: "Project information", what: "The accepted summary the AI wrote from the project inputs. Says (not accepted yet) until you accept it.", from: "Video steps, Video generation", group: "video", block: "vid.info" },
  { name: "story_bible", label: "Story Bible", what: "The accepted Story Bible: the story, characters and world. Says (not accepted yet) until you accept it.", from: "Video steps, Video generation", group: "video", block: "vid.story" },
  { name: "scenecraft", label: "Scenecraft", what: "The accepted scene plan. Says (not accepted yet) until you accept it.", from: "Video steps, Video generation", group: "video", block: "vid.scene" },
  { name: "voicesheet", label: "Voicesheet", what: "The accepted plan for voices and dialogue. Says (not accepted yet) until you accept it.", from: "Video steps, Video generation", group: "video", block: "vid.voice" },
  { name: "director_beats", label: "Director beats", what: "The accepted beats. When the project is split into clips, one beat for each clip (any multiple of 5 seconds). Says (not accepted yet) until you accept it.", from: "Video steps, Video generation", group: "video", block: "vid.beats" },
];

export const GROUP_LABEL: Record<VarGroup, string> = { account: "Customer account", dossier: "Brand Intelligence dossier", project: "Project details", answers: "Saved project answers", video: "Age group and video work so far" };
export const variableInfo = (name: string) => VARIABLES.find((v) => v.name === name);
export const variablesForBlock = (key: BlockKey) => VARIABLES.filter((v) => v.block === key);
/** The variables added in CHG-0142, which every research prompt accepts on top of its own list. */
export const EXTRA_PLACEHOLDERS: { key: string; label: string }[] = VARIABLES.filter((v) => v.added).map((v) => ({ key: v.name, label: v.label }));
// The variables each non-research step fills in (CHG-0144). Research steps keep their own lists plus EXTRA_PLACEHOLDERS (agent-prompts.ts).
const BASE = ["company", "website", "product", "market", "timing", "product_url", "sub_brand", "format", "goal"];
const ACCOUNT = EXTRA_PLACEHOLDERS.map((p) => p.key).filter((k) => k !== "audience_answers");
const SHARED = [...BASE, ...ACCOUNT, "audience", "audience_answers", "age_group", "style_reference", "image_library"];
// Later video steps read the accepted Project information, and may also read the originals when a prompt asks for them.
const LATER = ["company", "website", "product", "market", "timing", "dossier_visual_look", "dossier_voice", "red_lines", "preserve_and_change_rules", "claim_limits", "age_group", "audience_answers", "project_information", "style_reference", "accepted_references", "approved_script", "accepted_sheets", "image_library"];
export const STEP_VARIABLES: Record<string, string[]> = {
  "synthesis:intended-audience": [...BASE, ...ACCOUNT, "age_group"],
  "synthesis:video-references": SHARED,
  "synthesis:video-script": [...SHARED, "accepted_references"],
  "synthesis:video-sheets": [...SHARED, "accepted_references", "approved_script"],
  "synthesis:video-project-info": [...SHARED, "accepted_references", "approved_script", "accepted_sheets"],
  "synthesis:video-story-bible": LATER,
  "synthesis:video-scene-craft": [...LATER, "story_bible"],
  "synthesis:video-voice-sheet": [...LATER, "story_bible", "scenecraft"],
  "synthesis:video-director-beats": [...LATER, "story_bible", "scenecraft", "voicesheet"],
  "synthesis:video-technical": [...LATER, "story_bible", "scenecraft", "voicesheet", "director_beats"],
};
/** The {key, label} list for a step that is not a research step. Empty for steps that cannot take variables yet. */
export const placeholdersFor = (slot: string): { key: string; label: string }[] => (STEP_VARIABLES[slot] ?? []).map((key) => ({ key, label: variableInfo(key)?.label ?? key }));
/** The dossier section each dossier variable reads. */
export const DOSSIER_SECTION: Record<string, "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7"> = {
  dossier_assumption: "0", dossier_reality_gap: "1", dossier_offering: "2", dossier_audience: "3", dossier_visual_look: "4", dossier_voice: "5", dossier_guardrails: "6", dossier_red_lines: "7",
};

/**
 * A brief to paste into any LLM when tuning a prompt: what variables exist, which this step can use, the current prompt and the fixed rules.
 * `available` is the step's own list, so the LLM cannot invent a name that would be refused.
 */
export function tuningBrief(input: { label: string; web: boolean; body: string; contract: string; available: string[] }): string {
  const ok = new Set(input.available);
  const row = (v: VarInfo) => `- {{${v.name}}} (${v.label}): ${v.what} Edited in: ${v.from}.`;
  const usable = VARIABLES.filter((v) => ok.has(v.name));
  const unusable = VARIABLES.filter((v) => !ok.has(v.name));
  const groups = (list: VarInfo[]) => (Object.keys(GROUP_LABEL) as VarGroup[]).map((g) => ({ g, rows: list.filter((v) => v.group === g) })).filter((x) => x.rows.length)
    .map((x) => `${GROUP_LABEL[x.g]}\n${x.rows.map(row).join("\n")}`).join("\n\n");
  return [
    `# Brief: improve the "${input.label}" prompt`,
    `You are helping tune one prompt in the Port67 video agency app. The prompt is a template. Before each run the app replaces every {{name}} with stored information of that name, then adds the fixed output rules at the end. ${input.web ? "The step can search the web." : "The step does not search the web."}`,
    "## What to do",
    "1. Review the current prompt below: what it asks for, what is vague, where it risks invented claims, and which stored information it does not use.",
    "2. Rewrite it to use the variables below where they would improve the result, placing each where the model needs that information.",
    "## Rules",
    "- Use only the variables listed under \"Available in this step\", written exactly as shown, in double braces. Any other {{name}} is refused when the prompt is saved.",
    "- Do not paste the stored information in yourself. The variable carries it. Do not repeat the fixed output rules; the app adds them.",
    "- A variable can say (not supplied) or similar when information is missing. Tell the model how to handle that, for example label an assumption, and never invent facts.",
    "- Keep the prompt under 20,000 characters. Plain language. No em dashes.",
    "- Return the full rewritten prompt, then a short list of what you changed and why.",
    "## Available in this step",
    groups(usable) || "(none)",
    ...(unusable.length ? ["## Exists but not available in this step (do not use)", groups(unusable)] : []),
    "## Fixed output rules (added after the prompt, not editable)",
    input.contract,
    "## Current prompt",
    input.body,
  ].join("\n\n");
}
