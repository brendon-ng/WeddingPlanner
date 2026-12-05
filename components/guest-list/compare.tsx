"use client";

import { Check, ChevronLeft, ChevronRight, Equal, SkipForward, Undo2 } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { partyHeadcount } from "@/lib/guest-list/counting";
import { AGE_CLASSES, type Party, type Plan } from "@/lib/guest-list/model";
import { type Answer, type Placement, START_HINTS, type StartHint, answered, canSkip, isRevisit, opponentId, questionsLeft } from "@/lib/guest-list/placement";
import { cn } from "@/lib/utils";

import { Modal, SeatBadge, haptic } from "./ui";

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
      <div className="divide-y overflow-hidden rounded-lg border">
        {START_HINTS.map((h, i) => (
          <button
            key={h.value}
            style={{ animationDelay: `${80 + i * 40}ms` }}
            onClick={() => {
              haptic();
              onPick(h.value);
            }}
            className="group flex min-h-12 w-full animate-rise items-center gap-3 px-4 py-3 text-left text-sm font-medium outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 active:bg-muted"
          >
            <HintGlyph fraction={h.fraction} />
            <span className="flex-1">{h.label}</span>
            <ChevronRight className="size-4 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 group-active:translate-x-1" />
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
    <span className="flex w-5 shrink-0 flex-col gap-[3px]" aria-hidden>
      {[0, 1, 2, 3, 4].map((r) => (
        <span key={r} className={cn("h-[2px] rounded-full", r === at ? "bg-brand" : "bg-border")} />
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
  state: "idle" | "picked" | "other" | "leaving";
  onChoose: () => void;
}) {
  const h = partyHeadcount(party, plan.settings);
  const list = plan.lists.length > 1 ? plan.lists.find((l) => l.id === party.listId)?.name : null;
  return (
    <button
      onClick={onChoose}
      aria-label={`Prefer: ${party.name}`}
      disabled={state !== "idle"}
      className={cn(
        "group relative flex h-full w-full flex-col gap-4 rounded-xl border bg-card p-5 text-left shadow-xs outline-none transition-[transform,border-color,box-shadow,opacity] duration-200 ease-spring hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-0 active:scale-[0.98] active:duration-75 sm:min-h-56 sm:p-6",
        state === "picked" && "animate-pick border-foreground ring-1 ring-foreground",
        state === "other" && "scale-[0.98] opacity-40",
        state === "leaving" && "translate-y-1 scale-[0.96] opacity-0 sm:translate-x-3 sm:translate-y-0",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          {list && <p className="text-xs font-medium text-muted-foreground">{list}</p>}
          <p className="text-xl leading-tight font-semibold tracking-tight text-balance sm:text-2xl">{party.name}</p>
        </div>
        <SeatBadge seats={h.seats} />
      </div>
      <ul className="space-y-1 text-sm">
        {party.guests.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center gap-x-2">
            <span className={g.plusOne ? "text-muted-foreground" : ""}>{g.name}</span>
            {g.age !== "adult" && (
              <Badge variant="outline" className="px-1.5 py-0 text-[11px] font-normal text-muted-foreground">
                {AGE_CLASSES.find((a) => a.value === g.age)?.label}
              </Badge>
            )}
          </li>
        ))}
      </ul>
      {party.note && <p className="text-sm text-muted-foreground">{party.note}</p>}
      <span
        className={cn(
          "mt-auto inline-flex h-8 items-center gap-1.5 self-start rounded-md border px-3 text-sm font-medium transition-colors",
          state === "picked" ? "border-primary bg-primary text-primary-foreground" : "bg-background group-hover:bg-accent",
        )}
      >
        {state === "picked" && <Check className="size-4" />}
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
  onLater,
}: {
  plan: Plan;
  placement: Placement;
  onAnswer: (a: Answer) => void;
  onUndo: () => void;
  /** Swap this opponent for someone else nearby in the list. */
  onSkip: () => void;
  /** Stop placing this party for now. */
  onLater: () => void;
}) {
  const [picked, setPicked] = useState<Answer | "skip" | null>(null);
  const byId = new Map(plan.parties.map((p) => [p.id, p]));
  const subject = byId.get(placement.partyId);
  const otherId = opponentId(placement);
  const other = otherId ? byId.get(otherId) : null;
  if (!subject || !other) return null;
  const left = questionsLeft(placement);
  const asked = answered(placement);
  const skippable = canSkip(placement);
  const revisit = isRevisit(placement);
  const total = asked + left;

  // Show the choice land for a beat before the next pair comes in.
  const choose = (a: Answer) => {
    if (picked) return;
    haptic(10);
    setPicked(a);
    setTimeout(() => {
      setPicked(null);
      onAnswer(a);
    }, 240);
  };

  // Let the skipped party slip out before the next one comes in.
  const skip = () => {
    if (picked || !skippable) return;
    haptic(5);
    setPicked("skip");
    setTimeout(() => {
      setPicked(null);
      onSkip();
    }, 160);
  };

  const stateFor = (a: "new" | "existing") => {
    if (picked === "skip") return a === "existing" ? "leaving" : "idle";
    return picked === null || picked === "tie" ? "idle" : picked === a ? "picked" : "other";
  };

  return (
    <section aria-labelledby="compare-q" className="mx-auto max-w-3xl">
      <div className="mb-6 flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" className="-ml-2.5 text-muted-foreground" onClick={onLater}>
          <ChevronLeft /> Later
        </Button>
        <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
          <span>
            Question {asked + 1} of {total}
          </span>
          <span className="flex gap-1" aria-hidden>
            {Array.from({ length: total }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "h-1 rounded-full transition-[width,background-color] duration-500 ease-spring",
                  i === asked ? "w-6 bg-foreground" : i < asked ? "w-3 bg-foreground" : "w-3 bg-border",
                )}
              />
            ))}
          </span>
        </div>
      </div>

      <div className="mb-6 space-y-1 text-center sm:mb-8">
        <p className="text-sm text-muted-foreground">Placing {subject.name}</p>
        <h1 id="compare-q" className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          If only one could come, who?
        </h1>
      </div>

      <div className="relative grid items-stretch gap-3 sm:grid-cols-2 sm:gap-4">
        <div className="animate-rise sm:animate-from-left">
          <PartyCard party={subject} plan={plan} state={stateFor("new")} onChoose={() => choose("new")} />
        </div>
        <div aria-hidden className="pointer-events-none relative z-10 -my-5 flex justify-center sm:absolute sm:inset-0 sm:my-0 sm:items-center">
          <span key={otherId} className="grid size-8 animate-in place-items-center rounded-full border bg-background text-xs font-medium text-muted-foreground shadow-xs">
            or
          </span>
        </div>
        {/* Only the opponent changes between questions, so only it slides in. */}
        <div key={otherId} className="animate-rise [animation-delay:40ms] sm:animate-from-right">
          <PartyCard party={other} plan={plan} state={stateFor("existing")} onChoose={() => choose("existing")} />
        </div>
      </div>

      {revisit && (
        <p key={`revisit-${otherId}`} className="mt-4 animate-in text-center text-sm text-balance text-muted-foreground">
          You skipped {other.name} earlier, but they&apos;re the only one left to compare with.
        </p>
      )}

      <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <Button
          variant="ghost"
          className="justify-self-start text-muted-foreground"
          onClick={onUndo}
          disabled={placement.history.length === 0 || picked !== null}
        >
          <Undo2 /> Undo
        </Button>
        <Button variant="outline" onClick={() => choose("tie")} disabled={picked !== null}>
          <Equal /> Too close to call
        </Button>
        <Button
          variant="ghost"
          className="justify-self-end text-muted-foreground"
          onClick={skip}
          disabled={!skippable || picked !== null}
          aria-label={skippable ? `Skip ${other.name} and compare with someone else` : "Skip (no one else left to compare with)"}
        >
          Skip <SkipForward />
        </Button>
      </div>
    </section>
  );
}
