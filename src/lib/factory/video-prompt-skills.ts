import type { VideoTarget } from "./model";
import { MAGICUT, SHOTCALLER } from "./creative-skills";
// Adapted from owner-supplied GenHQ skills: seedance-25 and magi-2-video-prompting Lite.
// Prompt profiles, not executable uploaded skills or verified vendor API capabilities.
export const SEEDANCE_OPENING = "Arricam LT, Cooke S4/i primes, 35mm Kodak Vision3 500T, 1.85:1 spherical, T2.8, shallow depth of field, halation on highlights, fine organic grain, lifted milky blacks, low contrast, no sharpening, no HDR.";
// Non-editable shared brand guard; model style is subordinate to approved creative identity.
export const BRAND_CONTINUITY_RULES = `BRAND FIDELITY (mandatory): The approved branding style sheets are the sole visual authority for branding. Copy only branding visibly evidenced in those sheets: exact logo artwork, spelling, typography, colour, proportions, placement and branded packaging or UI. Do not infer branding from company names, briefs, director beats, generic cinematic references, model defaults or other assets. They may describe narrative and approved dialogue but cannot author visual branding. Never invent, redraw, stylise, recolour, mirror, approximate or add brand marks, slogans, typography or branded end cards. For technical generation, use the selected branding sheet attachment and its exact model-specific reference identifier wherever its branding is required. Never fabricate an attachment. If a required branding sheet is not selected, unavailable or unclear, flag the missing reference for producer review; do not generate substitute branding. If exact reproduction is unreliable, reserve the sheet-defined placement for compositing the original artwork in post-production. Maintain the same sheet-defined branding between clips. Keep intentionally unbranded scenes unbranded. Generic model defaults must not remove sheet-evidenced branding or override approved creative direction. Client red lines and safety rules always apply.`;
export const VIDEO_SKILLS: Record<VideoTarget,{version:string; instructions:string}> = {
  "seedance-2.5": { ...SHOTCALLER, instructions: SHOTCALLER.instructions + "\nUse @img1, @img2 and subsequent numbered aliases from the selected attachment map (Seedance format; never @Image1). " + BRAND_CONTINUITY_RULES },
  "magi-2": { ...MAGICUT, instructions: MAGICUT.instructions + "\nUse @Image1, @Image2 and subsequent numbered aliases from the selected attachment map. " + BRAND_CONTINUITY_RULES },
};
export const videoTargetOf = (v: unknown): VideoTarget => {
  if (v === undefined || v === "seedance-2.5") return "seedance-2.5";
  if (v === "magi-2" || v === "magi-3") return "magi-2";
  throw new Error("Choose a supported video target");
};
