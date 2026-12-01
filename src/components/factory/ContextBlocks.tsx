"use client";
import { BLOCKS, PLAN_LABEL, TODAY_LABEL, manifestFor, type BlockKey, type ManifestEntry, type TodayState } from "@/lib/factory/context-blocks";

// The blocks an AI step can be given (CHG-0142). Shown in the AI agent box so the prompt can be written against them.
// Insert puts a block reference into the prompt text being edited. It does not change what the step is sent: saving a prompt that holds one is refused until blocks are resolved at run time.
const TONE: Record<TodayState, string> = { full: "green", cut: "stale", partial: "stale", summary: "light", none: "red" };

function Chip({ e, onInsert }: { e: ManifestEntry; onInsert?: (key: BlockKey) => void }) {
  const b = BLOCKS[e.key];
  const id = `blk-${e.key.replace(/\./g, "-")}`;
  return (
    <li className="w-block" tabIndex={0} aria-describedby={id}>
      <code>{e.key}</code>
      {e.plan && <span className="f-tag light">{PLAN_LABEL[e.plan]}</span>}
      <span className={"f-tag " + TONE[e.today.state]}>{TODAY_LABEL[e.today.state]}</span>
      {onInsert && <button type="button" className="f-button secondary w-block-insert" aria-label={`Insert block ${e.key} into the prompt`} onClick={() => onInsert(e.key)}>Insert</button>}
      <span role="tooltip" id={id} className="w-block-tip">
        <strong>{b.label}</strong>
        <span>{b.what}</span>
        <span>Edit it in: {b.where}.</span>
        <span>Plan: {e.plan ? PLAN_LABEL[e.plan] : "not in the plan"}. Today: {TODAY_LABEL[e.today.state]}{e.today.note ? `, ${e.today.note}` : ""}.</span>
      </span>
    </li>
  );
}

export function ContextBlocks({ slot, onInsert }: { slot: string; onInsert?: (key: BlockKey) => void }) {
  const m = manifestFor(slot);
  if (!m) return null;
  const planned = m.entries.filter((e) => e.plan);
  const other = m.entries.filter((e) => !e.plan);
  const folded = planned.some((e) => e.key === "rules.locked");
  const otherLabel = planned.length === 0 ? "Sent today:" : folded
    ? "Sent today but not listed separately in the plan (the locked rules block takes over red lines, guardrails and rules):"
    : "Sent today but not in the plan:";
  return (
    <div className="w-blockbox">
      <h5>Blocks for this prompt</h5>
      <p className="f-small">
        Hover or focus a block to see what it holds and where you edit it. The first tag is the plan for this step. The second is what the code sends today.
        Insert adds a block reference to the prompt text at the cursor. References are for drafting only: they are not filled in at run time yet, so a prompt that holds one cannot be saved.{m.note ? ` ${m.note}` : ""}
      </p>
      {planned.length > 0 && <ul className="w-blocks" aria-label="Blocks planned for this step">{planned.map((e) => <Chip key={e.key} e={e} onInsert={onInsert} />)}</ul>}
      {other.length > 0 && (
        <>
          <p className="f-small">{otherLabel}</p>
          <ul className="w-blocks" aria-label="Blocks sent today but not planned">{other.map((e) => <Chip key={e.key} e={e} onInsert={onInsert} />)}</ul>
        </>
      )}
    </div>
  );
}
