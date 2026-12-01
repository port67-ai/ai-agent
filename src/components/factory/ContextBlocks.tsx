"use client";
import { BLOCKS, PLAN_LABEL, TODAY_LABEL, manifestFor, type ManifestEntry, type TodayState } from "@/lib/factory/context-blocks";
import { variablesForBlock, type VarInfo } from "@/lib/factory/prompt-variables";

// The information an AI step can be given (CHG-0142), shown in the AI agent box so the prompt can be written against it.
// Each chip is a variable such as {{company}}. Insert puts it in the prompt text; the app fills it in with the stored information when the step runs.
// Steps whose prompts are not templates (the video steps) list what they receive but cannot take variables yet.
const TONE: Record<TodayState, string> = { full: "green", cut: "stale", partial: "stale", summary: "light", none: "red" };
type Props = { slot: string; available?: string[]; used?: string[]; onInsert?: (name: string) => void };

function Chip({ e, v, ok, used, onInsert }: { e: ManifestEntry; v?: VarInfo; ok: boolean; used: boolean; onInsert?: (name: string) => void }) {
  const b = BLOCKS[e.key];
  const id = `blk-${(v?.name ?? e.key).replace(/[._]/g, "-")}`;
  return (
    <li className="w-block" tabIndex={0} aria-describedby={id}>
      <code>{v ? `{{${v.name}}}` : b.label}</code>
      {e.plan && <span className="f-tag light">{PLAN_LABEL[e.plan]}</span>}
      <span className={"f-tag " + TONE[e.today.state]}>{TODAY_LABEL[e.today.state]}</span>
      {used && <span className="f-tag green">in your prompt</span>}
      {v && onInsert && (
        <button type="button" className="f-button secondary w-block-insert" disabled={!ok} aria-label={`Insert {{${v.name}}} into the prompt`} onClick={() => onInsert(v.name)}>Insert</button>
      )}
      <span role="tooltip" id={id} className="w-block-tip">
        <strong>{v ? v.label : b.label}</strong>
        <span>{v ? v.what : b.what}</span>
        <span>Edit it in: {v ? v.from : b.where}.</span>
        <span>{v ? (ok ? "Filled in automatically when this step runs." : "Cannot be used in this step's prompt yet.") : "Built by code for this step. It has no variable."}</span>
        <span>Plan: {e.plan ? PLAN_LABEL[e.plan] : "not in the plan"}. Sent today by default: {TODAY_LABEL[e.today.state]}{e.today.note ? `, ${e.today.note}` : ""}.</span>
      </span>
    </li>
  );
}

export function ContextBlocks({ slot, available = [], used = [], onInsert }: Props) {
  const m = manifestFor(slot);
  if (!m) return null;
  const ok = new Set(available);
  const inUse = new Set(used);
  const planned = m.entries.filter((e) => e.plan);
  const other = m.entries.filter((e) => !e.plan);
  const folded = planned.some((e) => e.key === "rules.locked");
  const otherLabel = planned.length === 0 ? "Sent today:" : folded
    ? "Sent today but not listed separately in the plan (the locked rules block takes over red lines, guardrails and rules):"
    : "Sent today but not in the plan:";
  const live = available.length > 0;
  const chips = (list: ManifestEntry[]) => list.flatMap((e) => {
    const vars = variablesForBlock(e.key);
    return live && vars.length
      ? vars.map((v) => <Chip key={v.name} e={e} v={v} ok={ok.has(v.name)} used={inUse.has(v.name)} onInsert={onInsert} />)
      : [<Chip key={e.key} e={e} ok={false} used={false} />];
  });
  return (
    <div className="w-blockbox">
      <h5>Information for this prompt</h5>
      <p className="f-small">
        {live
          ? "Insert adds a variable to the prompt at the cursor. When the step runs, the app replaces it with the stored information it names, for example {{company}} becomes the company name."
          : "This step builds its own context in code, so its prompt cannot take variables yet. The list shows what it receives."}
        {" "}Hover or focus an item to see what it holds and where you edit it. The first tag is the plan for this step. The second is what the code sends by default today.{m.note ? ` ${m.note}` : ""}
      </p>
      {planned.length > 0 && <ul className="w-blocks" aria-label="Information planned for this step">{chips(planned)}</ul>}
      {other.length > 0 && (
        <>
          <p className="f-small">{otherLabel}</p>
          <ul className="w-blocks" aria-label="Information sent today but not planned">{chips(other)}</ul>
        </>
      )}
    </div>
  );
}
