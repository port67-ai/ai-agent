import type { BlenderHandoff, Manifest } from "../src/lib/factory/blender-handoff";
import { requiredOutputs, timeline } from "../src/lib/factory/blender-prompt";

export const blenderSettings = {mode: "animated" as const, fps: 24, handles: 0, overlap: 0, camera: "Track the optical sensor", continuity: "Continue the dolly at matching velocity", depth: false, mask: false};
export const connectedBeats = `SEGMENT 01 [0-10s]
OPENING: An optical sensor sits on a test bench.
CLOSING: The dolly is tracking right as the actuator reaches its datum.
TRANSITION: Continue screen right at matching velocity.
LENS: 35mm
CAMERA HEIGHT: 0.9m
TIMING: Actuator moves from 3s to 7s.
SEGMENT 02 [10-20s]
OPENING: Match the actuator position and dolly velocity of clip 1.
CLOSING: The camera reveals the illuminated calibration mark.
TRANSITION: Hard cut at the end.
LENS: 35mm`;

export function blenderReturn(h: BlenderHandoff, returnedRevision = 1): Manifest {
  const {projectId, sceneId, shotId, sourceRevision, duration, aspectRatio} = h.source;
  return {schemaVersion: 1, projectId, sceneId, shotId, sourceRevision, handoffId: h.id,
    returnedRevision, templateVersion: h.templateVersion, createdAt: "2026-12-09T12:00:00Z", blenderVersion: "4.5",
    targetDuration: duration, renderedDuration: timeline(h.source, h.settings).rendered, fps: h.settings.fps,
    resolution: [1920, 1080], aspectRatio, outputs: requiredOutputs(h.settings).map(role => ({role, assetId: role,
      filename: role + "." + ({blend: "blend", build: "py", blockout: "mp4"}[role as "blend" | "build" | "blockout"] ?? "png")})),
    shot: {...h.original, lens: "50mm", cameraHeight: "1.1m", cameraMovement: "Ease in for 12 frames, match outgoing velocity", timing: "Actuator moves from 4s to 8s. Total 10s."},
    beats: [{startSeconds: 0, endSeconds: duration, startFrame: timeline(h.source, h.settings).visibleStartFrame, endFrame: timeline(h.source, h.settings).visibleEndFrame,
      subjectAction: "Actuator moves from 4s to 8s", cameraAction: "Dolly right", objectAction: "Subject reaches datum",
      composition: "Sensor centred", endState: "Continue the dolly at matching velocity", nextBeat: "Clip 2 picks up motion"}],
    revisedPrompt: "# Revised optical sensor dolly\nUse a 50mm lens and a 1.1m camera height.", changeLog: "35mm to 50mm. Review Clip 2 framing and the Director’s Beat Script.",
    assets: [{assetId: "optical-track-rig", kind: "camera-rig", purpose: "spatial", name: "Optical tracking rig", detail: "Rig in fixture.blend", outputAssetId: "blend", appearanceAssetId: ""}],
    dependencies: [], continuity: {status: "review", opening: "Actuator at rest", closing: "Actuator on datum and dolly moving right", next: "Clip 2 needs 50mm and matching camera velocity"},
    limitations: "", learnings: "Use a datum marker on the rig", resume: "Open the saved scene on frame 1."};
}

// Synthetic container headers for boundary validation. No video decoder is involved.
const png = Buffer.from("89504e470d0a1a0a0000000d494844520000078000000438", "hex");
function box(name: string, ...parts: Buffer[]) {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(8 + parts.reduce((total, b) => total + b.length, 0));
  return Buffer.concat([size, Buffer.from(name), ...parts]);
}
const track = Buffer.alloc(84);
track.writeUInt32BE(65536, 40);
track.writeUInt32BE(65536, 56);
track.writeUInt32BE(1920 * 65536, 76);
track.writeUInt32BE(1080 * 65536, 80);
const movie = Buffer.alloc(20);
movie.writeUInt32BE(24, 12);
movie.writeUInt32BE(240, 16);
const blockout = Buffer.concat([box("ftyp", Buffer.from("isom0000")), box("moov", box("mvhd", movie), box("trak", box("tkhd", track)))]);
export const blenderBytes = {blend: Buffer.from("BLENDER-v450"), build: Buffer.from("# Reproduction fixture"), blockout, first: png, last: png};
