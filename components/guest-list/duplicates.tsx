"use client";

import { CheckCircle2, ChevronRight, CopyCheck, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { mergedOrder, partyHeadcount } from "@/lib/guest-list/counting";
import { type Combined, combineGuests, combineParties, compareParties, likelyPairs, markDistinct, matchReason, separateParties } from "@/lib/guest-list/duplicates";
import { type Party, type Plan, tagLabel } from "@/lib/guest-list/model";

import { usePlanStore } from "./plan-store";
import { Modal, SeatBadge, haptic } from "./ui";

/** Likely duplicates on the list. Only looks again when the parties change, not on every ranking tap. */
export function useLikelyPairs(plan: Plan | null): [Party, Party][] {
  const parties = plan?.parties;
  const distinct = plan?.distinct;
  return useMemo(() => (parties ? likelyPairs(parties, distinct) : []), [parties, distinct]);
}

/* ---------- Comparing two parties ---------- */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const listNames = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** One party's facts, with the guests that match the other party standing out. */
function PartyFacts({ plan, party, label, matched, className }: { plan: Plan; party: Party; label: string; matched: Set<number>; className?: string }) {
  const tags = [tagLabel(plan.settings, "whose", party.whose), tagLabel(plan.settings, "relation", party.relation)].filter(Boolean);
  return (
    <div className={cn("min-w-0 rounded-lg border bg-card p-3.5", className)}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="mt-1 flex items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold break-words">{party.name}</p>
        <SeatBadge seats={partyHeadcount(party, plan.settings).seats} />
      </div>
      <p className="mt-1.5 text-sm break-words text-muted-foreground">
        {party.guests.map((g, i) => (
          <span key={g.id}>
            {i > 0 && ", "}
            <span className={matched.has(i) ? "font-medium text-foreground" : undefined}>{g.name}</span>
          </span>
        ))}
      </p>
      {(tags.length > 0 || party.note) && <p className="mt-1.5 text-xs break-words text-muted-foreground">{[...tags, party.note].filter(Boolean).join(" · ")}</p>}
    </div>
  );
}

/**
 * Two look-alike parties next to each other, and what combining them would do.
 * `keep` is the one on the list that stays; `other` folds into it.
 */
export function CompareParties({ plan, keep, other, otherLabel }: { plan: Plan; keep: Party; other: Party; otherLabel?: string }) {
  const position = useMemo(() => new Map(mergedOrder(plan).map((e) => [e.party.id, e.position])), [plan]);
  const pairs = compareParties(other, keep)?.pairs ?? [];
  const at = (p: Party) => (position.has(p.id) ? `On your list · #${position.get(p.id)}` : "On your list · not placed");

  const guests = combineGuests(keep, other);
  const before = new Map(keep.guests.map((g) => [g.id, g.name]));
  const added = guests.filter((g) => !before.has(g.id)).map((g) => g.name);
  const renamed = guests.filter((g) => before.has(g.id) && before.get(g.id) !== g.name).map((g) => `${before.get(g.id)} becomes ${g.name}`);
  const effects = [...renamed, ...(added.length > 0 ? [`${keep.name} gets ${listNames(added)}, making ${plural(guests.length, "guest", "guests")}`] : [])];
  const place = position.get(keep.id);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <PartyFacts plan={plan} party={keep} label={at(keep)} matched={new Set(pairs.map((p) => p.b))} />
        <PartyFacts plan={plan} party={other} label={otherLabel ?? at(other)} matched={new Set(pairs.map((p) => p.a))} />
      </div>
      <p className="rounded-lg bg-muted/60 px-3.5 py-3 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">If you combine them,</span>{" "}
        {effects.length > 0 ? listNames(effects) : `${keep.name} already has everyone, so its guests don't change`}.{place ? ` It stays at #${place}.` : ""}
      </p>
    </div>
  );
}

/* ---------- On the list ---------- */

/** Points out parties that look like they're on the list twice. */
export function DuplicatesCard({ pairs, onReview, className }: { pairs: [Party, Party][]; onReview: () => void; className?: string }) {
  if (pairs.length === 0) return null;
  const [a, b] = pairs[0];
  return (
    <Card role="group" aria-label="Possible duplicates" className={cn("flex animate-rise items-center gap-3 p-4 sm:gap-4 sm:px-5", className)}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
        <CopyCheck className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{plural(pairs.length, "possible duplicate", "possible duplicates")}</p>
        <p className="line-clamp-2 text-sm text-muted-foreground">
          {pairs.length > 1 ? "Some parties may be on your list twice." : a.name === b.name ? `${a.name} may be on your list twice.` : `${a.name} and ${b.name} may be the same party.`}
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={onReview}>
        Review
      </Button>
    </Card>
  );
}

/** Goes through the likely duplicates one pair at a time: combine them, or keep both and don't ask again. */
export function DuplicatesSheet({ plan, pairs, onClose }: { plan: Plan; pairs: [Party, Party][]; onClose: () => void }) {
  const { update } = usePlanStore();
  const [last, setLast] = useState<Combined | null>(null);
  const place = useMemo(() => new Map(mergedOrder(plan).map((e) => [e.party.id, e.position])), [plan]);

  const pair = pairs[0];
  // The one placed higher stays, or the one added first when neither is placed.
  const at = (p: Party) => place.get(p.id) ?? Infinity;
  const [keep, drop] = !pair ? [] : at(pair[1]) < at(pair[0]) ? [pair[1], pair[0]] : pair;
  const match = keep && drop ? compareParties(drop, keep) : null;

  const combine = () => {
    if (!keep || !drop) return;
    haptic(14);
    setLast(combineParties(plan, keep.id, drop)?.combined ?? null);
    update((p) => combineParties(p, keep.id, drop)?.plan ?? p);
  };
  const keepBoth = () => {
    if (!keep || !drop) return;
    haptic();
    setLast(null);
    update((p) => markDistinct(p, keep.id, [drop.id]));
  };

  return (
    <Modal
      title={pair ? "Is this the same party?" : "No duplicates left"}
      subtitle={keep && drop && match ? matchReason(drop, keep, match) : "Every party on your list looks different."}
      onClose={onClose}
      footer={
        pair ? (
          <>
            {pairs.length > 1 && <span className="mr-auto text-sm text-muted-foreground tabular-nums">{pairs.length} to check</span>}
            <Button variant="outline" onClick={keepBoth}>
              Keep both
            </Button>
            <Button onClick={combine}>Combine</Button>
          </>
        ) : (
          <Button onClick={onClose}>Done</Button>
        )
      }
    >
      <div className="space-y-4">
        {last && (
          <div key={last.drop.id} role="status" className="flex animate-in items-center gap-2.5 rounded-lg border bg-muted/40 py-2 pr-2 pl-3 text-sm">
            <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
            <p className="min-w-0 flex-1 truncate">
              Combined into <span className="font-medium">{last.keep.name}</span>
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                update((p) => separateParties(p, last));
                setLast(null);
              }}
            >
              <Undo2 /> Undo
            </Button>
          </div>
        )}
        {keep && drop && (
          <div key={`${keep.id}|${drop.id}`} className="animate-rise">
            <CompareParties plan={plan} keep={keep} other={drop} />
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ---------- While adding ---------- */

/** A slim strip above the form's buttons, in view with the keyboard up, naming the party this one looks like. */
export function DuplicateStrip({ party, likely, more, onReview }: { party: Party; likely: boolean; more: number; onReview: () => void }) {
  return (
    <button
      type="button"
      onClick={onReview}
      className="flex min-h-11 w-full animate-in items-center gap-2.5 border-t bg-brand-soft px-4 py-2 text-left text-sm outline-none transition-[background-color,opacity] duration-150 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset active:opacity-70 sm:px-6"
    >
      <CopyCheck className="size-4 shrink-0 text-brand" aria-hidden />
      <span className="min-w-0 flex-1 truncate">
        {likely ? "Already on your list?" : "Could this be"} <span className="font-medium">{party.name}</span>
        {!likely && "?"}
      </span>
      {more > 0 && <Badge variant="outline">+{more}</Badge>}
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}
