"use client";

import { type MergedEntry, describeHeadcount, expectedAttendance, partyHeadcount } from "@/lib/guest-list/counting";
import { AGE_CLASSES, type Party, type Plan } from "@/lib/guest-list/model";

import { ICON, Icon, Modal, SeatBadge, btnPrimary, btnSecondary, eyebrow, haptic, iconBtn, muted } from "./ui";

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
  const ranked = entry !== undefined;
  const list = plan.lists.length > 1 ? plan.lists.find((l) => l.id === party.listId)?.name : null;
  const decline = plan.settings.declinePercent;
  const listIds = plan.ranks[party.listId] ?? [];
  const listPos = listIds.indexOf(party.id);
  return (
    <Modal
      title={party.name}
      subtitle={
        <span className="flex flex-wrap items-center gap-2">
          <SeatBadge seats={h.seats} />
          {list && <span>{list}</span>}
          {!ranked && <span>Not placed yet</span>}
        </span>
      }
      onClose={onClose}
      footer={
        <>
          <button
            className={`${iconBtn} mr-auto border border-danger/30 text-danger! hover:bg-danger-soft! hover:text-danger!`}
            aria-label={`Delete ${party.name}`}
            onClick={() => window.confirm(`Delete ${party.name}?`) && onDelete()}
          >
            <Icon d={ICON.trash} className="h-[18px] w-[18px]" />
          </button>
          <button className={btnSecondary} onClick={onEdit}>
            <Icon d={ICON.edit} className="h-4 w-4" /> Edit
          </button>
          <button className={btnPrimary} onClick={onRerank}>
            {ranked ? "Re-rank" : "Place"}
          </button>
        </>
      }
    >
      <div className="space-y-6">
        {entry && (
          <div className="rounded-2xl bg-accent-soft p-5">
            <p className={eyebrow}>
              #{entry.position}
              {plan.lists.length > 1 ? " overall" : ""} · seats through here
            </p>
            <p className="mt-2 font-serif text-5xl leading-none font-semibold tabular-nums text-accent">{entry.cumulative.seats}</p>
            <p className="mt-2 text-sm text-ink/80">
              {describeHeadcount(entry.cumulative)}
              {decline > 0 && ` · about ${expectedAttendance(entry.cumulative.seats, decline)} attend at ${decline}% declines`}
            </p>
          </div>
        )}

        <div>
          <p className={eyebrow}>Guests</p>
          <ul className="mt-2 divide-y divide-line">
            {party.guests.map((g) => (
              <li key={g.id} className="flex items-baseline justify-between gap-3 py-2.5 text-[15px]">
                <span className={g.plusOne ? `italic ${muted}` : ""}>{g.name}</span>
                <span className="text-xs text-faint">
                  {AGE_CLASSES.find((a) => a.value === g.age)?.label}
                  {g.plusOne && " · plus-one"}
                </span>
              </li>
            ))}
          </ul>
          {party.guests.length !== h.seats && (
            <p className={`mt-2 text-xs ${muted}`}>
              {party.guests.length} named, {h.seats} counted with your kids, infant and plus-one settings.
            </p>
          )}
          {party.note && <p className={`mt-3 text-sm ${muted}`}>{party.note}</p>}
        </div>

        {ranked && (
          <div>
            <p className={eyebrow}>Fine-tune</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                className={btnSecondary}
                disabled={listPos <= 0}
                onClick={() => {
                  haptic();
                  onNudge(-1);
                }}
              >
                <Icon d={ICON.up} className="h-4 w-4" /> Move up
              </button>
              <button
                className={btnSecondary}
                disabled={listPos < 0 || listPos >= listIds.length - 1}
                onClick={() => {
                  haptic();
                  onNudge(1);
                }}
              >
                <Icon d={ICON.down} className="h-4 w-4" /> Move down
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
