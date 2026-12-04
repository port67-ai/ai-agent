import assert from "node:assert/strict";
import { MAX_ATTACHMENTS, alias, attachmentBudget, attachmentFilename, halvedClipLength, uploadOrder, withAliases } from "../src/lib/factory/attachments";
import { prepareDownload } from "../src/components/factory/asset-downloads";

// Attachment rules for video generation (CHG-0149): at most 10, numbered @Image1.. in selection order, files renamed to match,
// and halving the clip duration is advised only when a clip needs more than 10 assets.
assert.equal(MAX_ATTACHMENTS, 10);
assert.equal(alias(3), "@Image3");
assert.equal(attachmentFilename(1, "image/png"), "01-Image1.png");
assert.equal(attachmentFilename(10, "image/jpeg"), "10-Image10.jpg", "files sort in upload order");

const assets = [
  { name: "fragrance", title: "Fragrance Flacon", mime: "image/png", description: "Clear glass" },
  { name: "raw-travertine-plinth", title: "Raw Travertine Plinth", mime: "image/jpeg" },
  { name: "Raw", title: "Raw", mime: "image/webp" },
];
const r = withAliases("Open on @fragrance resting on @Raw Travertine Plinth, beside @Raw. Then @[Fragrance Flacon](image_6) and @[Image 2](image_2), @image 3, @Image_1 and @IMAGE1. Mail a@b.com.", assets);
assert.equal(r.text, "Open on @Image1 resting on @Image2, beside @Image3. Then @Image1 and @Image2, @Image3, @Image1 and @Image1. Mail a@b.com.");
assert.deepEqual(r.unresolved, []);
const bad = withAliases("Use @[Image 6](image_6), @ghost and @Image4.", assets);
assert.equal(bad.text, "Use @[Image 6](image_6), @ghost and @Image4.", "references outside the selection are left for the producer to fix");
assert.deepEqual(bad.unresolved, ["[Image 6]", "ghost", "Image4"]);
assert.equal(withAliases("@Fragrance and @FRAGRANCE-x", assets).text, "@Image1 and @FRAGRANCE-x", "whole names only");

assert.match(uploadOrder(assets), /^UPLOAD ORDER: upload these 3 files to the video tool in exactly this order\. The prompt refers to them as @Image1, @Image2 and so on\. Maximum 10\.\n1\. 01-Image1\.png = @Image1 = @fragrance \(Fragrance Flacon\) \| Clear glass\n2\. 02-Image2\.jpg = @Image2 = @raw-travertine-plinth \(Raw Travertine Plinth\)\n3\. 03-Image3\.webp = @Image3 = @Raw$/);

// Halve the clip duration, to an allowed length that divides the total.
assert.equal(halvedClipLength(30, 15), 5, "15s clips halve to 7.5, so 5s");
assert.equal(halvedClipLength(30, 10), 5);
assert.equal(halvedClipLength(30, 5), 0, "no shorter clip exists");
assert.equal(halvedClipLength(30, 0), 15, "one 30s prompt halves to 15s clips");
assert.equal(halvedClipLength(20, 0), 10);
assert.equal(halvedClipLength(45, 15), 5);

const ok = attachmentBudget(30, 15, [{ index: 1, start: 0, end: 15, count: 10 }, { index: 2, start: 15, end: 30, count: 4 }]);
assert.deepEqual([ok.over.length, ok.message], [0, ""], "exactly 10 is allowed");
const over = attachmentBudget(30, 15, [{ index: 1, start: 0, end: 15, count: 20 }, { index: 2, start: 15, end: 30, count: 3 }]);
assert.equal(over.over.length, 1);
assert.equal(over.message, "Too many assets: clip 1 (0–15s) needs 20. The video tools accept at most 10 per generation. Best option: halve the clip duration to 5-second clips so each clip needs fewer assets, then regenerate Project information and the director beats.");
assert.match(attachmentBudget(30, 0, [{ index: 1, start: 0, end: 30, count: 14 }]).message, /the video needs 14\. .*halve the clip duration to 15-second clips/);
assert.match(attachmentBudget(30, 5, [{ index: 3, start: 10, end: 15, count: 11 }]).message, /cannot be shortened further\. Reduce the assets in that clip/);

// The download: files renamed in order, prompts rewritten to the aliases, upload order written out, more than 10 refused.
const lib = assets.map((a, i) => ({ ...a, id: "i" + i, commissionId: "p", description: a.description || "", bytes: 1, uploadedAt: "t", uploadedBy: "a" })) as never as Parameters<typeof prepareDownload>[0];
const plan = prepareDownload(lib, [{ name: "technical-prompt.txt", text: "ASSETS: @fragrance on @Raw Travertine Plinth; also @ghost" }], true);
assert.deepEqual(plan.filenames, ["assets/01-Image1.png", "assets/02-Image2.jpg", "assets/03-Image3.webp"]);
assert.equal(plan.texts[0].text, "ASSETS: @Image1 on @Image2; also @ghost");
assert.match(plan.manifest, /^UPLOAD ORDER:/);
assert.match(plan.manifest, /CHECK: these references in the prompt are not among the selected assets: @ghost\./);
const loose = prepareDownload(lib, [{ name: "notes.txt", text: "@fragrance" }], false);
assert.equal(loose.texts[0].text, "@fragrance", "library downloads are not renamed");
assert.match(loose.filenames[0], /^assets\/Uncategorised\/fragrance\.png$/);
const eleven = Array.from({ length: 11 }, (_, i) => ({ ...(lib as unknown as object[])[0], id: "x" + i, name: "a" + i })) as never as Parameters<typeof prepareDownload>[0];
assert.throws(() => prepareDownload(eleven, [], true), /at most 10 attachments/);
// CHG-0150: Seedance 2.5 reads @img1, @img2; MAGI-2 reads @Image1, @Image2. Either form, or a loose spelling, becomes the chosen model's.
assert.equal(alias(2, "seedance-2.5"), "@img2");
assert.equal(alias(2, "magi-2"), "@Image2");
assert.equal(attachmentFilename(3, "image/png", "seedance-2.5"), "03-img3.png");
const sd = withAliases("Open on @fragrance, then @Image2, @image 3, @[Image 1](image_1) and @Img2.", assets, "seedance-2.5");
assert.equal(sd.text, "Open on @img1, then @img2, @img3, @img1 and @img2.");
assert.deepEqual(sd.unresolved, []);
assert.equal(withAliases("@img1 and @fragrance", assets, "magi-2").text, "@Image1 and @Image1", "a Seedance prompt switched to MAGI-2 is converted back");
assert.deepEqual(withAliases("@img4", assets, "seedance-2.5").unresolved, ["img4"], "out of range is flagged");
assert.match(uploadOrder(assets, "seedance-2.5"), /^UPLOAD ORDER: [^\n]*refers to them as @img1, @img2 and so on \(Seedance 2\.5 format\)\. Maximum 10\.\n1\. 01-img1\.png = @img1 = @fragrance/);
const sdPlan = prepareDownload(lib, [{ name: "technical-prompt.txt", text: "@Image1 beside @Raw Travertine Plinth" }], true, "seedance-2.5");
assert.deepEqual(sdPlan.filenames, ["assets/01-img1.png", "assets/02-img2.jpg", "assets/03-img3.webp"]);
assert.equal(sdPlan.texts[0].text, "@img1 beside @img2");
assert.doesNotMatch(sdPlan.manifest, /CHECK:/);
console.log("attachments: aliases, renamed files, upload order and the 10-asset rule passed");
