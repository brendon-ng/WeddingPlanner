"use client";

import { useState } from "react";

import { partyHeadcount } from "@/lib/guest-list/counting";
import { AGE_CLASSES, type Party, type Plan } from "@/lib/guest-list/model";
import { type Answer, type Placement, START_HINTS, type StartHint, opponentId, questionsLeft } from "@/lib/guest-list/placement";

import { ICON, Icon, Modal, SeatBadge, btnGhost, btnSecondary, cardButton, eyebrow, haptic, muted } from "./ui";

/**
 * Optional head start before comparisons. It only picks who the party is
 * compared with first; the search still covers the whole list.
 */
export function HintPicker({
  party,
  rankedCount,
  onPick,
  onClose,
}: {
  party: Party;
  rankedCount: number;
  onPick: (hint: StartHint) => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title={`Where might ${party.name} land?`}
      subtitle={`A rough guess picks the first comparison. Your answers decide the final spot among ${rankedCount} parties.`}
      onClose={onClose}
    >
      <div className="grid gap-2.5">
        {START_HINTS.map((h, i) => (
          <button
            key={h.value}
            onClick={() => {
              haptic();
              onPick(h.value);
            }}
            className={`${cardButton} flex min-h-15 animate-rise items-center gap-4 px-4 py-3.5 text-left`}
            style={{ animationDelay: `${60 + i * 40}ms` }}
          >
            <HintGlyph fraction={h.fraction} />
            <span className="flex-1 font-medium">{h.label}</span>
            <Icon d={ICON.chevron} className="h-4 w-4 text-faint" />
          </button>
        ))}
      </div>
    </Modal>
  );
}

/** A mini list with a marker showing where the hint starts. */
function HintGlyph({ fraction }: { fraction: number | null }) {
  const at = fraction === null ? -1 : Math.round(fraction * 4);
  return (
    <span className="flex w-7 shrink-0 flex-col gap-[3px]" aria-hidden>
      {[0, 1, 2, 3, 4].map((r) => (
        <span key={r} className={`h-[3px] rounded-full transition-colors ${r === at ? "bg-accent" : fraction === null ? "bg-line-strong" : "bg-line"}`} />
      ))}
    </span>
  );
}

function PartyCard({
  party,
  plan,
  state,
  onChoose,
}: {
  party: Party;
  plan: Plan;
  state: "idle" | "picked" | "other";
  onChoose: () => void;
}) {
  const h = partyHeadcount(party, plan.settings);
  const list = plan.lists.length > 1 ? plan.lists.find((l) => l.id === party.listId)?.name : null;
  return (
    <button
      onClick={onChoose}
      aria-label={`Prefer: ${party.name}`}
      disabled={state !== "idle"}
      className={`${cardButton} group relative flex h-full w-full flex-col gap-4 p-5 text-left sm:min-h-64 sm:p-7 ${
        state === "picked" ? "scale-[1.02] border-accent shadow-lift ring-4 ring-accent/15" : state === "other" ? "scale-[0.98] opacity-45" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {list && <p className={`mb-1 ${eyebrow}`}>{list}</p>}
          <p className="font-serif text-[28px] leading-[1.1] font-semibold text-balance sm:text-[32px]">{party.name}</p>
        </div>
        <SeatBadge seats={h.seats} className="mt-1" />
      </div>
      <ul className="space-y-1.5 text-[15px]">
        {party.guests.map((g) => (
          <li key={g.id} className="flex flex-wrap items-baseline gap-x-2">
            <span className={g.plusOne ? `italic ${muted}` : ""}>{g.name}</span>
            {g.age !== "adult" && <span className="text-xs text-faint">{AGE_CLASSES.find((a) => a.value === g.age)?.label}</span>}
          </li>
        ))}
      </ul>
      {party.note && <p className={`text-sm ${muted}`}>{party.note}</p>}
      <span
        className={`mt-auto inline-flex items-center gap-1.5 self-start rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${
          state === "picked" ? "bg-accent text-accent-ink" : "bg-accent-soft text-accent group-hover:bg-accent group-hover:text-accent-ink"
        }`}
      >
        {state === "picked" ? <Icon d={ICON.check} className="h-4 w-4" /> : null}
        {state === "picked" ? "Chosen" : "Choose"}
      </span>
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
  const [picked, setPicked] = useState<Answer | null>(null);
  const byId = new Map(plan.parties.map((p) => [p.id, p]));
  const subject = byId.get(placement.partyId);
  const otherId = opponentId(placement);
  const other = otherId ? byId.get(otherId) : null;
  if (!subject || !other) return null;
  const left = questionsLeft(placement);
  const asked = placement.history.length;
  const total = asked + left;

  // Show the choice land for a beat before the next pair slides in.
  const choose = (a: Answer) => {
    if (picked) return;
    haptic(10);
    setPicked(a);
    setTimeout(() => {
      setPicked(null);
      onAnswer(a);
    }, 260);
  };

  const stateFor = (a: "new" | "existing") => (picked === null ? "idle" : picked === a ? "picked" : picked === "tie" ? "idle" : "other");

  return (
    <section aria-labelledby="compare-q" className="mx-auto max-w-4xl">
      <div className="mb-5 flex items-center justify-between gap-3 sm:mb-8">
        <button className={`${btnGhost} -ml-3 px-3!`} onClick={onSkip}>
          <Icon d="M15 6l-6 6 6 6" className="h-4 w-4" /> Later
        </button>
        <div className="flex items-center gap-1.5" aria-label={`Question ${asked + 1} of at most ${total}`}>
          {Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all duration-300 ${i < asked ? "w-1.5 bg-accent" : i === asked ? "w-5 bg-accent" : "w-1.5 bg-line-strong"}`}
            />
          ))}
        </div>
      </div>

      <div className="mb-6 text-center sm:mb-10">
        <p className={eyebrow}>Placing {subject.name}</p>
        <h1 id="compare-q" className="mt-2 font-serif text-[34px] leading-tight font-semibold text-balance sm:text-5xl">
          If only one could come, who?
        </h1>
      </div>

      <div key={otherId} className="relative grid animate-rise items-stretch gap-3 sm:grid-cols-2 sm:gap-5">
        <PartyCard party={subject} plan={plan} state={stateFor("new")} onChoose={() => choose("new")} />
        <div aria-hidden className="pointer-events-none relative z-10 -my-6 flex justify-center sm:absolute sm:inset-0 sm:my-0 sm:items-center">
          <span className="grid h-11 w-11 place-items-center rounded-full border border-line bg-paper font-serif text-lg text-muted italic shadow-card">or</span>
        </div>
        <PartyCard party={other} plan={plan} state={stateFor("existing")} onChoose={() => choose("existing")} />
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2 sm:mt-8">
        <button className={btnSecondary} onClick={() => choose("tie")} disabled={picked !== null}>
          <Icon d={ICON.equal} className="h-4 w-4" /> Too close to call
        </button>
        <button className={btnGhost} onClick={onUndo} disabled={asked === 0 || picked !== null}>
          <Icon d={ICON.undo} className="h-4 w-4" /> Undo
        </button>
      </div>
    </section>
  );
}
