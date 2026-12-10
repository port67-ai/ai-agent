import type { VideoTarget } from "./model";
import { HAPPYCUT, MAGICUT, SHOTCALLER } from "./creative-skills";
// Adapted from owner-supplied GenHQ skills: seedance-25 and magi-2-video-prompting Lite.
// CHG-0151: HappyWan (Alibaba, via Higgsfield) is adapted from the owner-supplied HappyWan Prompt Engine, with its limits checked against Higgsfield's published HappyWan pages.
// Prompt profiles, not executable uploaded skills or verified vendor API capabilities.
export const SEEDANCE_OPENING = "Arricam LT, Cooke S4/i primes, 35mm Kodak Vision3 500T, 1.85:1 spherical, T2.8, shallow depth of field, halation on highlights, fine organic grain, lifted milky blacks, low contrast, no sharpening, no HDR.";
// Non-editable shared brand guard; model style is subordinate to approved creative identity.
export const BRAND_CONTINUITY_RULES = `BRAND FIDELITY (mandatory): The approved branding style sheets are the sole visual authority for branding. Copy only branding visibly evidenced in those sheets: exact logo artwork, spelling, typography, colour, proportions, placement and branded packaging or UI. Do not infer branding from company names, briefs, director beats, generic cinematic references, model defaults or other assets. They may describe narrative and approved dialogue but cannot author visual branding. Never invent, redraw, stylise, recolour, mirror, approximate or add brand marks, slogans, typography or branded end cards. For technical generation, use the selected branding sheet attachment and its exact model-specific reference identifier wherever its branding is required. Never fabricate an attachment. If a required branding sheet is not selected, unavailable or unclear, flag the missing reference for producer review; do not generate substitute branding. If exact reproduction is unreliable, reserve the sheet-defined placement for compositing the original artwork in post-production. Maintain the same sheet-defined branding between clips. Keep intentionally unbranded scenes unbranded. Generic model defaults must not remove sheet-evidenced branding or override approved creative direction. Client red lines and safety rules always apply.`;
export const VIDEO_SKILLS: Record<VideoTarget,{version:string; instructions:string}> = {
  "seedance-2.5": { ...SHOTCALLER, instructions: SHOTCALLER.instructions + "\nUse @img1, @img2 and subsequent numbered aliases from the selected attachment map (Seedance format; never @Image1). " + BRAND_CONTINUITY_RULES },
  "magi-2": { ...MAGICUT, instructions: MAGICUT.instructions + "\nUse @Image1, @Image2 and subsequent numbered aliases from the selected attachment map. " + BRAND_CONTINUITY_RULES },
  "happywan": { ...HAPPYCUT, instructions: HAPPYCUT.instructions + "\nUse @image1, @image2 and subsequent numbered aliases from the selected attachment map (HappyWan format; lower case, never @Image1 or @img1). In a clip, the clip contract's header and OPENING, CLOSING and TRANSITION lines come first; shot times inside the HappyWan prompt are relative to that clip. " + BRAND_CONTINUITY_RULES },
};
/** HappyWan prompt cap on Higgsfield is 20,000 characters (Happydirector v1). Higgsfield expands each @imageN tag on paste by about 12 characters, so the count includes that. */
export const HAPPYWAN_PROMPT_LIMIT = 20000;
export const HAPPYWAN_TAG_EXPANSION = 12;
/** Characters HappyWan will count for this prompt once Higgsfield has expanded its @imageN tags. */
export const happywanPromptLength = (text: string): number => text.length + HAPPYWAN_TAG_EXPANSION * (text.match(/@image\d+/g) || []).length;
/** HappyWan clips run 2 to 45 seconds in one prompt. */
export const HAPPYWAN_MIN_SECONDS = 2;
export const HAPPYWAN_MAX_SECONDS = 45;
/** Aspect ratios the app offers that HappyWan supports natively (it also has 21:9, 4:3 and 3:4, which the app does not offer). */
export const HAPPYWAN_RATIOS = ["16:9", "9:16", "1:1"];
/** The reason a prompt of this length and ratio cannot go to HappyWan, or an empty string. Pure, so the server and the tests share it. */
export const happywanSettingsError = (seconds: number, aspectRatio: string): string =>
  seconds < HAPPYWAN_MIN_SECONDS || seconds > HAPPYWAN_MAX_SECONDS || !HAPPYWAN_RATIOS.includes(aspectRatio)
    ? `HappyWan is limited to ${HAPPYWAN_MIN_SECONDS}–${HAPPYWAN_MAX_SECONDS} seconds per prompt and the ratios ${HAPPYWAN_RATIOS.join(", ")}. For a longer video choose clips; for 4:5 or 2.35:1 choose another video model.`
    : "";
/** CHG-0153: which video production agents can take these production settings, so Project information can advise before the agent is chosen at the technical prompt. Mirrors the checks in video-pipeline.ts. */
export type EngineFit = { target: VideoTarget; name: string; fits: boolean; reason: string };
export const videoEngineFit = (duration: number, clip: number, aspectRatio: string): EngineFit[] => {
  const seconds = clip || duration;
  const unit = clip ? "clips" : "a single prompt";
  const seedance = seconds < 4 ? `needs ${unit} of at least 4 seconds` : "";
  const magi = seconds < 4 || seconds > 30 ? `takes 4 to 30 seconds per prompt, and ${unit} here are ${seconds}` : !["16:9", "9:16"].includes(aspectRatio) ? "takes 16:9 or 9:16 only" : "";
  const happy = seconds < HAPPYWAN_MIN_SECONDS || seconds > HAPPYWAN_MAX_SECONDS ? `takes ${HAPPYWAN_MIN_SECONDS} to ${HAPPYWAN_MAX_SECONDS} seconds per prompt, and ${unit} here are ${seconds}` : !HAPPYWAN_RATIOS.includes(aspectRatio) ? `takes ${HAPPYWAN_RATIOS.join(", ")} only` : "";
  return [
    { target: "happywan", name: "HappyWan", fits: !happy, reason: happy },
    { target: "seedance-2.5", name: "Seedance 2.5", fits: !seedance, reason: seedance },
    { target: "magi-2", name: "MAGI-2", fits: !magi, reason: magi },
  ];
};
export const videoTargetOf = (v: unknown): VideoTarget => {
  if (v === undefined || v === "seedance-2.5") return "seedance-2.5";
  if (v === "magi-2" || v === "magi-3") return "magi-2";
  if (v === "happywan") return "happywan";
  throw new Error("Choose a supported video target");
};
