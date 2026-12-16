import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DependencyLinks } from "../src/components/factory/BlenderProduction";
import type { BlenderReturn } from "../src/lib/factory/blender-handoff";
import type { LibraryImage } from "../src/components/factory/ImageLibrary";

// "Resolve dependency" is a selector over the project's existing Project Assets, not an upload.
const image = (id: string, name: string, title: string, category: string) =>
  ({id, name, title, category, commissionId: "c1", mime: "image/png", bytes: 1, description: "", uploadedAt: "", uploadedBy: ""}) as unknown as LibraryImage;
const images = [image("img-natasha", "Natasha", "Natasha", "Person"), image("img-rose", "Rose", "Rose", "Person")];
const returned = (extra: Partial<BlenderReturn> = {}) => ({files: {}, manifest: {dependencies: [
  {assetId: "img-natasha", status: "missing", detail: "Descriptor only"},
  {assetId: "img-gone", status: "missing", detail: "Deleted from the library"},
  {assetId: "img-ok", status: "available", detail: "Inspected"}]}, ...extra}) as unknown as BlenderReturn;
const render = (r: BlenderReturn, editable = true) => renderToStaticMarkup(
  <DependencyLinks r={r} images={images} cid="cust1" editable={editable} locked={false} onResolve={() => {}}/>);

const html = render(returned());
assert.match(html, /Dependencies to resolve/);
assert.match(html, /Choose a project asset/);
assert.match(html, /Natasha · Person · @Natasha/);
assert.match(html, /Rose · Person · @Rose/);
assert.match(html, /Not used in this scene/);
assert.match(html, /Link asset/);
assert.doesNotMatch(html, /type="file"/, "nothing is uploaded again");
assert.doesNotMatch(html, /img-ok/, "available dependencies are not listed");
assert.match(html, /<option value="img-natasha" selected="">/, "the matching Project Asset is preselected");
assert.match(html, /\/api\/factory\/video-images\/cust1\/c1\/file\/img-natasha/, "a preview of the chosen asset");
assert.match(html, /img-gone/, "a dependency whose asset is no longer in the library still shows its id");

const linked = render(returned({resolutions: {"img-natasha": {kind: "asset", imageId: "img-rose", resolvedAt: "2026-12-16T10:00:00Z", resolvedBy: "a"},
  "img-gone": {kind: "not-used", resolvedAt: "2026-12-16T10:00:00Z", resolvedBy: "a"}}}));
assert.match(linked, /Linked to Rose\./);
assert.match(linked, /Marked not used in this scene\./);
assert.match(linked, /Update link/);
assert.match(linked, /<option value="img-rose" selected="">/, "the saved choice is shown");

assert.match(render(returned(), false), /<button[^>]*disabled=""[^>]*>Link asset/, "locked once the handoff is no longer awaiting approval");
assert.equal(renderToStaticMarkup(<DependencyLinks r={{files: {}, manifest: {dependencies: []}} as unknown as BlenderReturn} images={images} cid="c" editable locked={false} onResolve={() => {}}/>), "");

console.log("Blender dependency picker: lists Project Assets, preselects the match, previews, shows saved links, no upload field.");
