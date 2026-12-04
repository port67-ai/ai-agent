// Attachment rules for video generation (CHG-0149). Pure and client-safe.
// 1. The video tools (Artlist, Higgsfield) accept at most 10 attachments per generation, images or video.
// 2. Assets are numbered in selection order: the prompt calls them @Image1, @Image2 ..., the downloaded files carry the same number,
//    and they must be uploaded in that order.
// 3. The only reason to shorten the clip duration is a clip that needs more than 10 assets; then the advice is to halve it.
import { CLIP_LENGTHS } from "./video-segments";

export const MAX_ATTACHMENTS = 10;
// CHG-0150: each video model has its own reference word. Seedance 2.5 reads @img1, @img2; MAGI-2 reads @Image1, @Image2.
export type AliasTarget = "seedance-2.5" | "magi-2";
export const aliasWord = (target?: AliasTarget | "") => (target === "seedance-2.5" ? "img" : "Image");
export const alias = (n: number, target?: AliasTarget | "") => `@${aliasWord(target)}${n}`;
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "video/mp4": "mp4" };
/** The downloaded file for attachment n: sorts in upload order and carries the alias, e.g. 01-Image1.png, or 01-img1.png for Seedance. */
export const attachmentFilename = (n: number, mime: string, target?: AliasTarget | "") => `${String(n).padStart(2, "0")}-${aliasWord(target)}${n}.${EXT[mime] || mime.split("/")[1] || "bin"}`;

type Named = { name: string; title?: string };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Rewrite every reference to a selected asset into the chosen model's alias (@Image2 for MAGI-2, @img2 for Seedance 2.5):
 * @name, @Full Title, the markdown form @[Title](x), and either model's alias or a loose spelling of it (@image 2, @Image_2, @img2).
 * Returns any @ reference left unresolved.
 */
export function withAliases(text: string, assets: Named[], target?: AliasTarget | ""): { text: string; unresolved: string[] } {
  const alias_ = (k: number) => alias(k, target);
  const n = assets.length;
  let out = text;
  // Markdown mentions: @[label](target)
  out = out.replace(/@\[([^\]\n]{1,80})\]\([^)\n]{0,80}\)/g, (m, label: string) => {
    const num = label.match(/^\s*im(?:a?ge|g)[\s_-]*(\d{1,2})\s*$/i);
    if (num && Number(num[1]) >= 1 && Number(num[1]) <= n) return alias_(Number(num[1]));
    const k = assets.findIndex((a) => [a.name, a.title || ""].some((x) => x && x.toLowerCase() === label.trim().toLowerCase()));
    return k >= 0 ? alias_(k + 1) : m;
  });
  // Either model's alias and loose spellings: @image 2, @Image_2, @IMAGE-2, @img2, @Img 2
  out = out.replace(/@im(?:age|g)[\s_-]*(\d{1,2})\b/gi, (m, d: string) => (Number(d) >= 1 && Number(d) <= n ? alias_(Number(d)) : m));
  // Names and full titles, longest first, so "@Raw Travertine Plinth" is not cut short by "@Raw".
  const keys = assets.flatMap((a, i) => [a.name, a.title || ""].filter(Boolean).map((k) => ({ k, i })))
    .filter((x) => !/^im(?:age|g)\d+$/i.test(x.k)).sort((a, b) => b.k.length - a.k.length);
  for (const { k, i } of keys) out = out.replace(new RegExp(`(^|[\\s(,;:"'])@${esc(k)}(?![A-Za-z0-9_-])`, "gi"), (_m, pre: string) => `${pre}${alias_(i + 1)}`);
  const word = aliasWord(target);
  const unresolved = [...new Set([...out.matchAll(/(^|[\s(,;:"'])@(\[[^\]\n]*\]|[A-Za-z0-9_-]+)/g)].map((m) => m[2]).filter((x) => {
    const d = x.match(new RegExp(`^${word}(\\d{1,2})$`));
    return !(d && Number(d[1]) >= 1 && Number(d[1]) <= n);
  }))];
  return { text: out, unresolved };
}

/** The upload instructions written into every ordered download. */
export function uploadOrder(assets: (Named & { mime: string; description?: string })[], target?: AliasTarget | ""): string {
  return [
    `UPLOAD ORDER: upload these ${assets.length} file${assets.length === 1 ? "" : "s"} to the video tool in exactly this order. The prompt refers to them as ${alias(1, target)}, ${alias(2, target)} and so on${target === "seedance-2.5" ? " (Seedance 2.5 format)" : target === "magi-2" ? " (MAGI-2 format)" : ""}. Maximum ${MAX_ATTACHMENTS}.`,
    ...assets.map((a, i) => `${i + 1}. ${attachmentFilename(i + 1, a.mime, target)} = ${alias(i + 1, target)} = @${a.name}${a.title && a.title !== a.name ? ` (${a.title})` : ""}${a.description ? ` | ${a.description}` : ""}`),
  ].join("\n");
}

/** The shorter clip length to suggest when a clip needs too many assets: half the current length, rounded down to an allowed length that divides the total. */
export function halvedClipLength(duration: number, clip: number): number | 0 {
  const current = clip || duration;
  return [...CLIP_LENGTHS].reverse().find((l) => l <= current / 2 && duration % l === 0 && l < current) || 0;
}

export type BudgetIssue = { index: number; start: number; end: number; count: number };
/**
 * Check each clip (or the whole video, when it is one prompt) against the 10-attachment limit.
 * Returns the clips over the limit and the advice. Shortening the clips is advised only here.
 */
export function attachmentBudget(duration: number, clip: number, perClip: BudgetIssue[]): { over: BudgetIssue[]; message: string } {
  const over = perClip.filter((c) => c.count > MAX_ATTACHMENTS);
  if (!over.length) return { over, message: "" };
  const where = over.map((c) => `${clip ? `clip ${c.index} (${c.start}–${c.end}s)` : "the video"} needs ${c.count}`).join("; ");
  const half = halvedClipLength(duration, clip);
  const advice = half
    ? `Best option: halve the clip duration to ${half}-second clips so each clip needs fewer assets, then regenerate Project information and the director beats.`
    : "The clips cannot be shortened further. Reduce the assets in that clip, for example by combining them into one reference sheet.";
  return { over, message: `Too many assets: ${where}. The video tools accept at most ${MAX_ATTACHMENTS} per generation. ${advice}` };
}
