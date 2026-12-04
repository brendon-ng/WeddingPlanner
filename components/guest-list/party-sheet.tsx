"use client";

import { type MergedEntry, describeHeadcount, expectedAttendance, partyHeadcount } from "@/lib/guest-list/counting";
import { AGE_CLASSES, type Party, type Plan, TIERS } from "@/lib/guest-list/model";

import { Modal, SeatBadge, TierChip, btnDanger, btnPrimary, btnSecondary, muted } from "./ui";

/** Details for one party, the seats needed through it, and every way to re-rank it. */
export function PartySheet({
  plan,
  party,
  entry,
  onClose,
  onEdit,
  onRerank,
  onNudge,
  onDelete,
}: {
  plan: Plan;
  party: Party;
  entry: MergedEntry | undefined;
  onClose: () => void;
  onEdit: () => void;
  onRerank: () => void;
  onNudge: (delta: -1 | 1) => void;
  onDelete: () => void;
}) {
  const h = partyHeadcount(party, plan.settings);
  const tier = party.tier ? TIERS[party.tier - 1] : null;
  const list = plan.lists.length > 1 ? plan.lists.find((l) => l.id === party.listId)?.name : null;
  const decline = plan.settings.declinePercent;
  return (
    <Modal
      title={party.name}
      onClose={onClose}
      footer={
        <>
          <button
            className={btnDanger}
            onClick={() => window.confirm(`Delete ${party.name}?`) && onDelete()}
          >
            Delete
          </button>
          <button className={btnSecondary} onClick={onEdit}>
            Edit guests
          </button>
          <button className={btnPrimary} onClick={onRerank}>
            {party.tier ? "Re-rank" : "Place"}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <SeatBadge seats={h.seats} />
          {tier && party.tier && <TierChip tier={party.tier} label={tier.short} />}
          {list && <span className={`text-sm ${muted}`}>{list}</span>}
          {!party.tier && <span className={`text-sm ${muted}`}>Not ranked yet</span>}
        </div>

        {entry && (
          <div className="rounded-xl bg-rose-50 p-4 dark:bg-rose-950/60">
            <p className="text-sm text-rose-900 dark:text-rose-100">
              #{entry.position} overall. To invite everyone through here you need
            </p>
            <p className="mt-1 text-3xl font-semibold tabular-nums text-rose-900 dark:text-rose-50">{entry.cumulative.seats} seats</p>
            <p className="text-sm text-rose-900/80 dark:text-rose-100/80">
              {describeHeadcount(entry.cumulative)}
              {decline > 0 && ` · about ${expectedAttendance(entry.cumulative.seats, decline)} attending at ${decline}% declines`}
            </p>
          </div>
        )}

        <ul className="space-y-1.5">
          {party.guests.map((g) => (
            <li key={g.id} className="flex items-baseline justify-between gap-3 text-sm">
              <span className={g.plusOne ? `italic ${muted}` : ""}>{g.name}</span>
              <span className={`text-xs ${muted}`}>
                {AGE_CLASSES.find((a) => a.value === g.age)?.label}
                {g.plusOne && " · plus-one"}
              </span>
            </li>
          ))}
        </ul>
        {party.guests.length !== h.seats && (
          <p className={`text-xs ${muted}`}>
            {party.guests.length} named, {h.seats} counted with your kids, infant and plus-one settings.
          </p>
        )}
        {party.note && <p className={`text-sm ${muted}`}>{party.note}</p>}

        {party.tier && (
          <div className="flex flex-wrap gap-2">
            <button className={btnSecondary} onClick={() => onNudge(-1)}>
              ↑ Move up
            </button>
            <button className={btnSecondary} onClick={() => onNudge(1)}>
              ↓ Move down
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
