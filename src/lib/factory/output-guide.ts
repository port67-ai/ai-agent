// Plain-language instructions for what to do with the downloaded outputs in the chosen video tool (CHG-0160).
// Pure and client-safe. Wording sticks to what the app knows: the upload order, the reference tag each model reads, and the limits
// in video-prompt-skills.ts and attachments.ts. It does not describe a vendor's menus, which can change.
import { alias } from "./attachments";
import { HAPPYWAN_PROMPT_LIMIT, HAPPYWAN_TAG_EXPANSION, happywanPromptLength } from "./video-prompt-skills";
import type { VideoTarget } from "./model";

export type GuideInput = {
  target: VideoTarget;
  /** Clip folders in the ZIP. 0 means one prompt for the whole video. */
  clips: number;
  /** Length of one clip (or of the whole video) in seconds. */
  seconds: number;
  aspectRatio: string;
  /** Prompt texts as they will be pasted, with a label for each, used to check HappyWan's character limit. */
  prompts: {label: string; text: string}[];
  /** True when any included reference is a Blender still. */
  blender: boolean;
  /** True when the Voice Sheet has a saved voice reference to download separately. */
  voiceReference: boolean;
};

export const TARGET_NAME: Record<VideoTarget, string> = {"happywan": "HappyWan", "seedance-2.5": "Seedance 2.5", "magi-2": "MAGI-2"};

const where = (target: VideoTarget) => target === "happywan" ? "Open Higgsfield and choose HappyWan, in References mode."
  : `Open Artlist or Higgsfield, whichever you use, and choose ${TARGET_NAME[target]}.`;

export function outputGuide(g: GuideInput): {title: string; steps: string[]} {
  const name = TARGET_NAME[g.target];
  const clipped = g.clips > 0;
  const first = `01-${alias(1, g.target).slice(1)}`;
  const over = g.target === "happywan" ? g.prompts.map(p => ({label: p.label, length: happywanPromptLength(p.text)})).filter(x => x.length > HAPPYWAN_PROMPT_LIMIT) : [];
  const steps = [
    clipped ? `Unzip the download. Each clip has its own folder, named clip-01, clip-02 and so on. Work through them in order, one at a time.`
      : `Unzip the download. The pictures are in the assets folder and the prompt is prompt-to-paste.txt.`,
    where(g.target),
    `Set the length to ${g.seconds} seconds and the aspect ratio to ${g.aspectRatio}. ${clipped ? "Each clip folder repeats these in generation-settings.txt." : "They are repeated in generation-settings.txt."}`,
    `Upload the pictures from ${clipped ? "that clip's assets folder" : "the assets folder"} in filename order, ${first} first. Do not rename or reorder them. The number in each filename is the tag the prompt uses, so ${first} is ${alias(1, g.target)}.`,
    `Open prompt-to-paste.txt${clipped ? " in the same clip folder" : ""}, copy all of it and paste it into the prompt box. Leave the ${alias(1, g.target).slice(0, -1)}N tags as they are.`,
    ...(g.target === "happywan" ? [
      `HappyWan allows ${HAPPYWAN_PROMPT_LIMIT.toLocaleString("en-GB")} characters, and each tag counts about ${HAPPYWAN_TAG_EXPANSION} more once pasted.${over.length ? ` ${over.map(x => `${x.label} (${x.length.toLocaleString("en-GB")})`).join(", ")} ${over.length === 1 ? "is" : "are"} over that limit. Shorten ${over.length === 1 ? "it" : "them"} in Port67.ai and download again.` : " Your prompt is within it."}`,
      `HappyWan makes the sound itself, so any speech or sound in the prompt is generated with the picture.`] : []),
    ...(g.blender ? [`Some pictures are Blender stills that carry the camera and layout. ${clipped ? "Each clip's" : "The"} blender-spatial-inputs.txt says which. The Blender blockout video is not in this download. If the tool accepts a video, attach it yourself from your own record of the handoff.`] : []),
    ...(g.voiceReference ? [`A voice reference is saved for this project. Download it from the Voice Sheet stage and attach it if the tool asks for audio.`] : []),
    `Generate${clipped ? " the first clip" : ""} and review the result against the director's beat in director-beat${clipped ? ".txt in that folder" : "s.txt"}.`,
    ...(clipped ? [`Before you start the next clip, check that the last frame of the finished clip matches the OPENING line of the next clip's director-beat.txt. If it does not, fix the prompt in Port67.ai and download again.`] : []),
  ];
  return {title: `What to do with these files in ${name}`, steps};
}

/** The START-HERE.txt placed at the top of the ZIP. */
export function startHere(guides: GuideInput[], contents: string[]): string {
  const sections = guides.map(g => {
    const {title, steps} = outputGuide(g);
    return `${title.toUpperCase()}\n${steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}`;
  });
  return ["START HERE", "", "This download holds everything the video tool needs: the numbered pictures, the prompt to paste and the settings.", "",
    "WHAT IS IN THIS ZIP", ...contents.map(c => `- ${c}`), "", ...sections.flatMap(s => [s, ""]),
    "Port67.ai keeps the accepted prompts. If you change anything there, download again so these files match."].join("\n");
}
