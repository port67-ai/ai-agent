"use client";
import { ASPECT_RATIOS, clipLengthsFor, clipRanges } from "@/lib/factory/video-segments";
import { HAPPYWAN_MAX_SECONDS, videoEngineFit } from "@/lib/factory/video-prompt-skills";

// Production settings for Project information (CHG-0148): total duration, clip length and aspect ratio in one compact row of fields,
// with one line underneath confirming the clips or explaining what to fix.
export type ClipChoice = number;
export const validSettings = (duration: number, clip: ClipChoice) =>
  Number.isInteger(duration) && duration >= 3 && duration <= 120 && (!clip || (duration >= clip && duration % 5 === 0));

export function ProductionSettings({ duration, clip, aspectRatio, disabled, onDuration, onClip, onRatio }: {
  duration: number; clip: ClipChoice; aspectRatio: string; disabled: boolean;
  onDuration: (n: number) => void; onClip: (c: ClipChoice) => void; onRatio: (r: string) => void;
}) {
  const valid = validSettings(duration, clip);
  const ratio = ASPECT_RATIOS.find((a) => a.ratio === aspectRatio);
  const fit = valid ? videoEngineFit(duration, clip, aspectRatio) : [];
  const fits = fit.filter((f) => f.fits).map((f) => f.name);
  const misses = fit.filter((f) => !f.fits);
  const longTake = valid && !!clip && duration > clip && duration <= HAPPYWAN_MAX_SECONDS && videoEngineFit(duration, 0, aspectRatio)[0].fits;
  return (
    <div className="w-prodset">
      <div className="w-prodset-row">
        <label className="f-field w-prodset-duration"><span>Total duration (seconds)</span>
          <input type="number" min={3} max={120} step={1} value={duration} disabled={disabled} onChange={(e) => onDuration(Number(e.target.value))} /></label>
        <label className="f-field w-prodset-clip"><span>Clip duration</span>
          <select aria-label="Clip duration" value={clip} disabled={disabled} onChange={(e) => onClip(Number(e.target.value) as ClipChoice)}>
            <option value={0}>Total duration (one prompt)</option>
            {clipLengthsFor(Number.isInteger(duration) ? duration : 0).map((n) => <option key={n} value={n}>{n === duration ? `${n} seconds (one clip)` : `${n}-second clips`}</option>)}
          </select></label>
        <label className="f-field w-prodset-ratio"><span>Aspect ratio</span>
          <select aria-label="Aspect ratio" value={aspectRatio} disabled={disabled} onChange={(e) => onRatio(e.target.value)}>
            {ASPECT_RATIOS.map((a) => <option key={a.ratio} value={a.ratio}>{a.ratio} {a.name}: {a.best}</option>)}
          </select></label>
      </div>
      {!valid ? <p className="f-small" role="alert">{clip ? `${clip}-second clips need a total duration divisible by 5, from ${clip} to 120 seconds.` : "Choose a whole number of seconds from 3 to 120."}</p>
        : <p className="f-small">{clip ? `${Math.ceil(duration / clip)} clip${Math.ceil(duration / clip) === 1 ? "" : "s"}: ${clipRanges(duration, clip).map((r) => `${r.start}–${r.end}s`).join(" · ")}` : `One prompt for the full ${duration} seconds`}{ratio ? `. ${ratio.ratio} ${ratio.name}, best for ${ratio.best}.` : "."}</p>}
      {valid && <p className="f-small" data-testid="engine-fit">{fits.length ? `Video agents that fit: ${fits.join(", ")}.` : "No video agent fits these settings."}{misses.map((m) => ` ${m.name} ${m.reason}.`).join("")}{longTake ? ` To use HappyWan's single long prompt, choose Total duration (one prompt).` : ""} You choose the agent at the technical prompt.</p>}
    </div>
  );
}
