"use client";

import { partyHeadcount } from "@/lib/guest-list/counting";
import { AGE_CLASSES, type Party, type Plan, TIERS, type Tier } from "@/lib/guest-list/model";
import { type Answer, type Placement, opponentId, questionsLeft } from "@/lib/guest-list/placement";

import { Modal, SeatBadge, TierChip, btnGhost, btnSecondary, card, muted, tierStyles } from "./ui";

/** First question for a party: a gut-feel tier, so comparisons stay among similar parties. */
export function TierPicker({
  party,
  onPick,
  onClose,
}: {
  party: Party;
  onPick: (tier: Tier) => void;
  onClose: () => void;
}) {
  return (
    <Modal title={`How do you feel about ${party.name}?`} onClose={onClose}>
      <p className={`mb-4 text-sm ${muted}`}>Pick a gut-feel group first. Then you&apos;ll compare them with others in that group.</p>
      <div className="grid gap-3">
        {TIERS.map((t) => (
          <button
            key={t.value}
            onClick={() => onPick(t.value)}
            className={`${card} flex min-h-16 items-center gap-3 px-4 py-3 text-left transition hover:border-rose-400 active:bg-stone-50 dark:hover:border-rose-500 dark:active:bg-stone-800`}
          >
            <span className={`h-3 w-3 shrink-0 rounded-full ${tierStyles[t.value].dot}`} aria-hidden />
            <span className="font-medium">{t.label}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

function PartyCard({ party, plan, onChoose, label }: { party: Party; plan: Plan; onChoose: () => void; label: string }) {
  const h = partyHeadcount(party, plan.settings);
  const list = plan.lists.length > 1 ? plan.lists.find((l) => l.id === party.listId)?.name : null;
  return (
    <button
      onClick={onChoose}
      aria-label={`${label}: ${party.name}`}
      className={`${card} group flex h-full w-full flex-col gap-3 p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-rose-400 hover:shadow-md active:translate-y-0 active:bg-rose-50 sm:p-5 dark:hover:border-rose-500 dark:active:bg-rose-950`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-serif text-xl leading-tight sm:text-2xl">{party.name}</span>
        <SeatBadge seats={h.seats} />
      </div>
      <ul className="space-y-1 text-sm">
        {party.guests.map((g) => (
          <li key={g.id} className="flex flex-wrap items-baseline gap-x-2">
            <span className={g.plusOne ? `italic ${muted}` : ""}>{g.name}</span>
            {g.age !== "adult" && (
              <span className={`text-xs ${muted}`}>{AGE_CLASSES.find((a) => a.value === g.age)?.label}</span>
            )}
          </li>
        ))}
      </ul>
      {(list || party.note) && (
        <p className={`text-xs ${muted}`}>{[list, party.note].filter(Boolean).join(" · ")}</p>
      )}
      <span className="mt-auto pt-1 text-sm font-medium text-rose-700 dark:text-rose-300">Pick them</span>
    </button>
  );
}

/** One head-to-head question in a placement. */
export function CompareView({
  plan,
  placement,
  onAnswer,
  onUndo,
  onSkip,
}: {
  plan: Plan;
  placement: Placement;
  onAnswer: (a: Answer) => void;
  onUndo: () => void;
  onSkip: () => void;
}) {
  const byId = new Map(plan.parties.map((p) => [p.id, p]));
  const subject = byId.get(placement.partyId);
  const otherId = opponentId(placement);
  const other = otherId ? byId.get(otherId) : null;
  if (!subject || !other) return null;
  const left = questionsLeft(placement);
  const tier = TIERS.find((t) => t.value === placement.tier)!;
  return (
    <section aria-labelledby="compare-q" className="space-y-4">
      <div className="space-y-1 text-center">
        <div className="flex justify-center">
          <TierChip tier={placement.tier} label={tier.short} />
        </div>
        <h2 id="compare-q" className="font-serif text-2xl sm:text-3xl">
          If only one could come, who?
        </h2>
        <p className={`text-sm ${muted}`}>
          Placing {subject.name} · {left <= 1 ? "last question" : `at most ${left} more questions`}
        </p>
      </div>
      <div className="grid items-stretch gap-3 sm:grid-cols-[1fr_auto_1fr]">
        <PartyCard party={subject} plan={plan} label="Prefer" onChoose={() => onAnswer("new")} />
        <div className={`flex items-center justify-center text-sm font-medium ${muted}`} aria-hidden>
          or
        </div>
        <PartyCard party={other} plan={plan} label="Prefer" onChoose={() => onAnswer("existing")} />
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <button className={btnSecondary} onClick={() => onAnswer("tie")}>
          Too close to call
        </button>
        <button className={btnGhost} onClick={onUndo} disabled={placement.history.length === 0}>
          Undo
        </button>
        <button className={btnGhost} onClick={onSkip}>
          Skip for now
        </button>
      </div>
    </section>
  );
}
