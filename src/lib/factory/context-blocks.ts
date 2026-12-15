import type { AgentSlot } from "./agent-prompts";

// Context blocks (CHG-0142). Pure and client-safe. A block is a named piece of stored information that an AI step can be given.
// This file only describes blocks and which steps use them. It is shown in the AI agent box so prompts can be tuned against it.
// It does not change what any prompt is sent. "plan" is where a block should go once prompts are assembled from blocks; "today" is what the code sends now.
export type BlockKey =
  | "acct.identity" | "acct.purpose" | "acct.redlines"
  | "dos.0" | "dos.1" | "dos.2" | "dos.3" | "dos.4" | "dos.5" | "dos.6" | "dos.7"
  | "proj.brief" | "proj.objective" | "proj.product" | "proj.claims" | "proj.brand" | "proj.rules" | "proj.audience"
  | "vid.style" | "vid.refs" | "vid.script" | "vid.sheets" | "vid.images" | "vid.info" | "vid.story" | "vid.scene" | "vid.voice" | "vid.beats" | "vid.voicelen"
  | "rules.locked";

export type BlockInfo = { label: string; what: string; where: string };

export const BLOCKS: Record<BlockKey, BlockInfo> = {
  "acct.identity": { label: "Business identity", what: "The business name, website and social links.", where: "Customer account, Business details" },
  "acct.purpose": { label: "Brand purpose", what: "The typed brand purpose and what the brand is known for. AI reads it only after you authorise that on the account.", where: "Customer account, Brand purpose" },
  "acct.redlines": { label: "Client red lines", what: "Topics, competitors, people, phrases and visuals the client does not want, each with its reason.", where: "Customer account, Red lines" },
  "dos.0": { label: "Dossier 0: assumption to verify", what: "The one assumption or contradiction between the brand's purpose and how the public sees it that most needs checking. Written last.", where: "Brand Intelligence dossier" },
  "dos.1": { label: "Dossier 1: reality gap", what: "What the brand says about itself against how people really see it, and the core tension between the two.", where: "Brand Intelligence dossier" },
  "dos.2": { label: "Dossier 2: offering and operations", what: "The product range and prices, practical quirks of the offer, and the competitive frame.", where: "Brand Intelligence dossier" },
  "dos.3": { label: "Dossier 3: audience and culture", what: "The real customer groups, where they are, and how and when they use the brand.", where: "Brand Intelligence dossier" },
  "dos.4": { label: "Dossier 4: visual and channel look", what: "The brand's visual codes, how each channel looks and feels, and clichés to retire.", where: "Brand Intelligence dossier" },
  "dos.5": { label: "Dossier 5: voice and tone", what: "How the brand speaks: voice, vocabulary, and how tone shifts by channel.", where: "Brand Intelligence dossier" },
  "dos.6": { label: "Dossier 6: guardrails and seed cues", what: "Anti-patterns to avoid and five to seven cues to build on. Includes your own red lines verbatim.", where: "Brand Intelligence dossier" },
  "dos.7": { label: "Dossier 7: researched red lines", what: "Taboos and risks inferred from the brand's history, marked as stated by the brand or inferred. Includes cultural, pricing, reputational and anti-persona limits.", where: "Brand Intelligence dossier" },
  "proj.brief": { label: "Project details", what: "The product, market, timing, video format, product link and sub-brand for this project.", where: "Projects, Inputs, Project details" },
  "proj.objective": { label: "Objective answers", what: "Why the client commissioned the work, what is being made, what the viewer should think, feel and do, and how success is measured.", where: "Projects, Inputs, Objective" },
  "proj.product": { label: "Product answers", what: "The offer, the need it meets, price, how it is used, why it is chosen and the proof behind it.", where: "Projects, Inputs, Product" },
  "proj.claims": { label: "Claim limits and proof points", what: "What the product may and may not claim, and the proof points creative can use. Comes from the Product AI notes. Not sent to any step today.", where: "Projects, Inputs, Product, AI notes" },
  "proj.brand": { label: "Brand expression answers", what: "What the audience should recognise about the brand, and what recurs across campaigns.", where: "Projects, Inputs, Brand expression" },
  "proj.rules": { label: "Preserve and change rules", what: "What must be kept, what can change or is out of character, and the one example that went too far.", where: "Projects, Inputs, Brand expression" },
  "proj.audience": { label: "Audience answers", what: "For the age group in use: who buys and influences, what motivates them, the words they use, what puts them off, and the intended reach.", where: "Projects, Inputs, Audience" },
  "vid.style": { label: "Style reference", what: "The cinematic style fields, notes and recreation prompt from the screenshot you analysed.", where: "Video steps, Project assets" },
  "vid.refs": { label: "Accepted references", what: "The references you accepted: palette, composition, camera, film look, lens and why.", where: "Video steps, References" },
  "vid.script": { label: "Approved script", what: "The approved script or narrative.", where: "Video steps, Scripting" },
  "vid.sheets": { label: "Accepted sheets", what: "The accepted character, product, location and prop sheets.", where: "Video steps, Scripting" },
  "vid.images": { label: "Image library", what: "Image names, categories, titles and descriptions. The model sees these words, never the picture itself.", where: "Video steps, Project assets" },
  "vid.info": { label: "Project information", what: "The accepted summary the AI wrote from the inputs above. Later steps read this instead of the original inputs.", where: "Video steps, Video generation" },
  "vid.story": { label: "Story Bible", what: "The accepted canon: the story, characters and world.", where: "Video steps, Video generation" },
  "vid.scene": { label: "Scenecraft", what: "The accepted scene plan, with any project images you chose by name.", where: "Video steps, Video generation" },
  "vid.voice": { label: "Voicesheet", what: "The accepted plan for voices and dialogue.", where: "Video steps, Video generation" },
  "vid.beats": { label: "Director beats", what: "The accepted beats. When split into clips, one beat for each clip (any multiple of 5 seconds).", where: "Video steps, Video generation" },
  "vid.voicelen": { label: "Voice recording length", what: "The length in seconds of the voice recording saved with the Voicesheet. Not sent to any step today.", where: "Video steps, Voicesheet" },
  "rules.locked": { label: "Locked rules block", what: "Built by code from the client red lines, your preserve and change rules, the went-too-far example and dossier sections 6 and 7 (each cut at 3,000 characters), and added unchanged after the prompt of every step. No AI rewrites it.", where: "Built by code from the customer account, the project inputs and the dossier" },
};

export type PlanForm = "full" | "digest";
export type TodayState = "full" | "cut" | "partial" | "summary" | "none";
export type Today = { state: TodayState; note?: string };
export type ManifestEntry = { key: BlockKey; plan?: PlanForm; today: Today };
export type Manifest = { note?: string; entries: ManifestEntry[] };

const F = (note?: string): Today => ({ state: "full", note });
const C = (note?: string): Today => ({ state: "cut", note });
const P = (note?: string): Today => ({ state: "partial", note });
const S = (note?: string): Today => ({ state: "summary", note });
const NONE: Today = { state: "none" };

const ORDER = Object.keys(BLOCKS) as BlockKey[];
const build = (plan: Partial<Record<BlockKey, PlanForm>>, today: Partial<Record<BlockKey, Today>>, note?: string): Manifest => ({
  note,
  entries: ORDER.filter((k) => plan[k] || (today[k] && today[k]!.state !== "none")).map((key) => ({ key, plan: plan[key], today: today[key] ?? NONE })),
});

// What the shared video pack sends today to References, Script, Sheets and Project information (videoContext).
const CUT3000 = "first 3,000 characters of the section";
const shared = (): Partial<Record<BlockKey, Today>> => ({
  "acct.identity": F("name and website"), "acct.redlines": F(),
  "dos.0": C(CUT3000), "dos.1": C(CUT3000), "dos.2": C(CUT3000), "dos.3": C(CUT3000), "dos.4": C(CUT3000), "dos.5": C(CUT3000), "dos.6": C(CUT3000), "dos.7": C(CUT3000),
  "proj.brief": P("product, market, timing and format; not the product link or sub-brand"),
  "proj.objective": C("each answer cut at 3,000 characters"), "proj.product": C("each answer cut at 3,000 characters"), "proj.brand": C("each answer cut at 3,000 characters"),
  "proj.rules": P("preserve list and went-too-far example; not the can-change list"),
  "proj.audience": C("chosen age group only, each answer cut at 1,500 characters"),
  "vid.style": F(),
  "rules.locked": F("added after the prompt by code"),
});
const RULES_PART = F("added after the prompt by code");
const ONLY_NAMES = P("names, categories and descriptions only, never the picture");

const draftToday = { "acct.identity": F("name and website"), "acct.redlines": F("inside the locked rules block, verbatim"), "rules.locked": F("added after the prompt by code") } as const;
const WHO = P("the \"who\" answer for age groups selected for direction, cut at 400 characters");
const technical = build(
  { "rules.locked": "full", "vid.info": "full", "vid.beats": "full", "vid.story": "full", "vid.scene": "full", "vid.voice": "full", "vid.images": "full", "vid.style": "full" },
  { "rules.locked": RULES_PART, "vid.info": F(), "vid.beats": F("this clip and its neighbours when segmented"), "vid.story": F(), "vid.scene": F(), "vid.voice": F(), "vid.images": P("the images you select: name, title, category, description and an @Image label"), "vid.style": F() },
  "Plan: also add an avoid line built from the red lines.",
);

export const MANIFESTS: Record<AgentSlot, Manifest> = {
  "research:commission-objective": build(
    { "acct.identity": "full", "acct.redlines": "full", "acct.purpose": "full", "proj.brief": "full", "dos.1": "digest", "dos.2": "digest", "dos.3": "digest" },
    { ...draftToday, "proj.brief": P("product, market and timing"), "proj.audience": WHO, "proj.objective": P("your \"why\" or \"success\" answer, used as the business goal") },
    "Searches the web. The original prompt does not use the dossier; add a dossier variable to the prompt to give it one.",
  ),
  "research:commission-product": build(
    { "acct.identity": "full", "acct.redlines": "full", "acct.purpose": "full", "proj.brief": "full", "dos.2": "full", "dos.1": "digest", "dos.3": "digest" },
    { ...draftToday, "proj.brief": P("product, market, timing and product link"), "proj.audience": WHO },
    "Searches the web. The original prompt does not use the dossier; add a dossier variable to the prompt to give it one.",
  ),
  "research:commission-brand": build(
    { "acct.identity": "full", "acct.redlines": "full", "acct.purpose": "full", "proj.brief": "full", "dos.4": "full", "dos.5": "full", "dos.2": "digest" },
    { ...draftToday, "proj.brief": F("product, product link, sub-brand, market, timing and format") },
    "Searches the web. The original prompt does not use the dossier; add a dossier variable to the prompt to give it one.",
  ),
  "synthesis:intended-audience": build(
    { "acct.identity": "full", "acct.redlines": "full", "proj.brief": "full", "proj.objective": "full", "proj.product": "full", "proj.claims": "full", "proj.brand": "full", "proj.rules": "full", "dos.3": "full", "dos.6": "full", "dos.7": "full", "dos.1": "digest", "dos.2": "digest", "dos.4": "digest", "dos.5": "digest" },
    { ...draftToday, "dos.0": F("up to 8,000 characters"), "dos.1": F("up to 8,000 characters"), "dos.2": F("up to 8,000 characters"), "dos.3": F("up to 8,000 characters"), "dos.4": F("up to 8,000 characters"), "dos.5": F("up to 8,000 characters"), "dos.6": F("up to 8,000 characters"), "dos.7": F("up to 8,000 characters"),
      "proj.objective": F("each answer up to 3,000 characters"), "proj.product": F("each answer up to 3,000 characters"), "proj.brand": F("each answer up to 3,000 characters"), "proj.rules": F("preserve, can-change and went-too-far") },
    "No web search. Needs a finished dossier. Does not read the project details today.",
  ),
  "synthesis:video-references": build(
    { "acct.identity": "full", "rules.locked": "full", "proj.brief": "full", "proj.objective": "full", "proj.brand": "full", "proj.audience": "full", "dos.4": "full", "vid.style": "full", "dos.1": "digest", "dos.2": "digest", "dos.3": "digest", "dos.5": "digest" },
    shared(),
  ),
  "synthesis:video-script": build(
    { "acct.identity": "full", "rules.locked": "full", "proj.brief": "full", "proj.objective": "full", "proj.product": "full", "proj.claims": "full", "proj.brand": "full", "proj.audience": "full", "dos.5": "full", "vid.refs": "full", "dos.1": "digest", "dos.2": "digest", "dos.3": "digest", "dos.4": "digest" },
    { ...shared(), "vid.refs": F("accepted references only") },
  ),
  "synthesis:video-sheets": build(
    { "acct.identity": "full", "rules.locked": "full", "proj.product": "full", "dos.4": "full", "vid.script": "full", "vid.refs": "full", "vid.style": "full", "dos.5": "digest" },
    { ...shared(), "vid.refs": F("accepted references only"), "vid.script": F("the approved narrative; needs a saved script") },
  ),
  "synthesis:video-prompts": build({}, { ...shared(), "vid.refs": F(), "vid.script": F(), "vid.sheets": F("accepted only"), "vid.images": ONLY_NAMES },
    "Older prompts step. It is not part of the block plan."),
  "synthesis:video-project-info": build(
    { "acct.identity": "full", "rules.locked": "full", "proj.brief": "full", "proj.objective": "full", "proj.product": "full", "proj.claims": "full", "proj.brand": "full", "proj.audience": "full", "dos.4": "full", "dos.5": "full", "vid.refs": "full", "vid.script": "full", "vid.sheets": "full", "vid.images": "full", "vid.style": "full", "dos.0": "digest", "dos.1": "digest", "dos.2": "digest", "dos.3": "digest" },
    { ...shared(), "vid.refs": F("accepted references only"), "vid.script": F("the approved narrative"), "vid.sheets": F("accepted sheets only"), "vid.images": ONLY_NAMES },
    "Writes the summary that every later step reads.",
  ),
  "synthesis:video-story-bible": build(
    { "rules.locked": "full", "vid.info": "full", "vid.script": "full", "vid.refs": "full", "vid.sheets": "full", "proj.objective": "full", "vid.style": "full", "vid.images": "full", "dos.5": "digest" },
    { "rules.locked": RULES_PART, "vid.info": F(), "vid.style": F(), "vid.images": ONLY_NAMES, "vid.script": S("only as summarised in the project information"), "vid.refs": S("only as summarised"), "vid.sheets": S("only as summarised"), "proj.objective": S("only as summarised"), "dos.5": S("only as summarised") },
    "You can type this step yourself instead of generating it.",
  ),
  "synthesis:video-scene-craft": build(
    { "rules.locked": "full", "vid.info": "full", "vid.story": "full", "vid.sheets": "full", "dos.4": "full", "vid.style": "full", "vid.images": "full" },
    { "rules.locked": RULES_PART, "vid.info": F(), "vid.story": F(), "vid.style": F(), "vid.images": P("all image names, plus the ones you chose for this plan"), "vid.sheets": S("only as summarised in the project information"), "dos.4": S("only as summarised") },
    "You can type this step yourself instead of generating it.",
  ),
  "synthesis:video-voice-sheet": build(
    { "rules.locked": "full", "vid.info": "full", "vid.story": "full", "vid.scene": "full", "dos.5": "full", "vid.sheets": "full", "vid.voicelen": "full", "vid.style": "full", "vid.images": "full" },
    { "rules.locked": RULES_PART, "vid.info": F(), "vid.story": F(), "vid.scene": F(), "vid.style": F(), "vid.images": ONLY_NAMES, "dos.5": S("only as summarised in the project information"), "vid.sheets": S("only as summarised") },
    "You can type this step yourself instead of generating it.",
  ),
  "synthesis:video-director-beats": build(
    { "rules.locked": "full", "vid.info": "full", "vid.story": "full", "vid.scene": "full", "vid.voice": "full", "vid.script": "full", "vid.sheets": "full", "vid.style": "full", "vid.images": "full" },
    { "rules.locked": RULES_PART, "vid.info": F(), "vid.story": F("only if the creative steps are started"), "vid.scene": F("only if the creative steps are started"), "vid.voice": F("only if the creative steps are started"), "vid.style": F(), "vid.images": ONLY_NAMES, "vid.script": S("only as summarised in the project information"), "vid.sheets": S("only as summarised") },
  ),
  "synthesis:video-technical": technical,
  "synthesis:video-shotcaller": { ...technical, note: "Formats the technical prompt for Seedance 2.5. It reads the same blocks as the technical prompt." },
  "synthesis:video-magicut": { ...technical, note: "Formats the technical prompt for MAGI-2. It reads the same blocks as the technical prompt." },
  "synthesis:video-happywan": { ...technical, note: "Formats the technical prompt for HappyWan. It reads the same blocks as the technical prompt." },
};

export const manifestFor = (slot: string): Manifest | undefined => (MANIFESTS as Record<string, Manifest | undefined>)[slot];

export const TODAY_LABEL: Record<TodayState, string> = { full: "sent", cut: "cut", partial: "partly sent", summary: "summary only", none: "not sent" };
export const PLAN_LABEL: Record<PlanForm, string> = { full: "full text", digest: "digest" };
