// Attachment rules for video generation (CHG-0149). Pure and client-safe.
// 1. The video tools (Artlist, Higgsfield) accept at most 10 attachments per generation, images or video.
// 2. Assets are numbered in selection order: the prompt calls them @Image1, @Image2 ..., the downloaded files carry the same number,
//    and they must be uploaded in that order.
// 3. The only reason to shorten the clip duration is a clip that needs more than 10 assets; then the advice is to halve it.
import { CLIP_LENGTHS } from "./video-segments";

export const MAX_ATTACHMENTS = 10;
export const alias = (n: number) => `@Image${n}`;
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "video/mp4": "mp4" };
/** The downloaded file for attachment n: sorts in upload order and carries the alias, e.g. 01-Image1.png. */
export const attachmentFilename = (n: number, mime: string) => `${String(n).padStart(2, "0")}-Image${n}.${EXT[mime] || mime.split("/")[1] || "bin"}`;

type Named = { name: string; title?: string };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Rewrite every reference to a selected asset into its @ImageN alias: @name, @Full Title, the markdown form @[Title](x),
 * and loose spellings of the alias itself (@image 2, @Image_2, @[Image 2](image_2)). Returns any @ reference left unresolved.
 */
export function withAliases(text: string, assets: Named[]): { text: string; unresolved: string[] } {
  const n = assets.length;
  let out = text;
  // Markdown mentions: @[label](target)
  out = out.replace(/@\[([^\]\n]{1,80})\]\([^)\n]{0,80}\)/g, (m, label: string) => {
    const num = label.match(/^\s*image[\s_-]*(\d{1,2})\s*$/i);
    if (num && Number(num[1]) >= 1 && Number(num[1]) <= n) return alias(Number(num[1]));
    const k = assets.findIndex((a) => [a.name, a.title || ""].some((x) => x && x.toLowerCase() === label.trim().toLowerCase()));
    return k >= 0 ? alias(k + 1) : m;
  });
  // Loose alias spellings: @image 2, @Image_2, @IMAGE-2
  out = out.replace(/@image[\s_-]*(\d{1,2})\b/gi, (m, d: string) => (Number(d) >= 1 && Number(d) <= n ? alias(Number(d)) : m));
  // Names and full titles, longest first, so "@Raw Travertine Plinth" is not cut short by "@Raw".
  const keys = assets.flatMap((a, i) => [a.name, a.title || ""].filter(Boolean).map((k) => ({ k, i })))
    .filter((x) => !/^image\d+$/i.test(x.k)).sort((a, b) => b.k.length - a.k.length);
  for (const { k, i } of keys) out = out.replace(new RegExp(`(^|[\\s(,;:"'])@${esc(k)}(?![A-Za-z0-9_-])`, "gi"), (_m, pre: string) => `${pre}${alias(i + 1)}`);
  const unresolved = [...new Set([...out.matchAll(/(^|[\s(,;:"'])@(\[[^\]\n]*\]|[A-Za-z0-9_-]+)/g)].map((m) => m[2]).filter((x) => {
    const d = x.match(/^Image(\d{1,2})$/);
    return !(d && Number(d[1]) >= 1 && Number(d[1]) <= n);
  }))];
  return { text: out, unresolved };
}

/** The upload instructions written into every ordered download. */
export function uploadOrder(assets: (Named & { mime: string; description?: string })[]): string {
  return [
    `UPLOAD ORDER: upload these ${assets.length} file${assets.length === 1 ? "" : "s"} to the video tool in exactly this order. The prompt refers to them as @Image1, @Image2 and so on. Maximum ${MAX_ATTACHMENTS}.`,
    ...assets.map((a, i) => `${i + 1}. ${attachmentFilename(i + 1, a.mime)} = ${alias(i + 1)} = @${a.name}${a.title && a.title !== a.name ? ` (${a.title})` : ""}${a.description ? ` | ${a.description}` : ""}`),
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
