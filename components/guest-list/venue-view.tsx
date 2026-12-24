"use client";

import { CheckCircle2, Minus, Plus, X } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";

import { cutoffFor, describeHeadcount, everyone, expectedAttendance, mergedOrder, normalisedShares, totalOf } from "@/lib/guest-list/counting";
import type { Plan, Settings } from "@/lib/guest-list/model";

import { AnimatedNumber, useFlip } from "@/components/ui/motion";
import { cn } from "@/lib/utils";

import { Breakdowns, anyTagged } from "./breakdown";
import { PageHeader, haptic } from "./ui";
import { WholeList } from "./whole-list";

/** Venue size → where the line falls, and a draggable cutoff → what size venue you need. */
export function VenueView({
  plan,
  onSettings,
  onOpen,
}: {
  plan: Plan;
  onSettings: (patch: Partial<Settings>) => void;
  onOpen: (partyId: string) => void;
}) {
  const order = useMemo(() => mergedOrder(plan), [plan]);
  const waiting = useMemo(() => everyone(plan).unranked, [plan]);
  const waitingSeats = totalOf(waiting).seats;
  const [newSize, setNewSize] = useState("");
  const [removing, setRemoving] = useState<number[]>([]);
  const sizes = [...plan.settings.venueSizes].sort((a, b) => a - b);
  const grid = useFlip<HTMLDivElement>(sizes.join(), { enter: false });
  // Let a card fade out before it leaves, so the rest glide into its place.
  const removeSize = (size: number) => {
    setRemoving((r) => [...r, size]);
    setTimeout(() => {
      onSettings({ venueSizes: plan.settings.venueSizes.filter((s) => s !== size) });
      setRemoving((r) => r.filter((s) => s !== size));
    }, 170);
  };
  const total = order[order.length - 1]?.cumulative;
  const decline = plan.settings.declinePercent;
  const shares = normalisedShares(plan);
  const multi = plan.lists.length > 1;
  const tagged = anyTagged(order, "whose") || anyTagged(order, "relation");

  // Cutoff → venue: how far down the ranking the line sits (1-based position). Null means "everyone".
  const [throughPick, setThroughPick] = useState<number | null>(null);
  const through = Math.min(Math.max(throughPick ?? order.length, 1), Math.max(order.length, 1));
  const at = order[through - 1];

  const addSize = () => {
    const n = Number.parseInt(newSize, 10);
    if (n > 0 && !sizes.includes(n)) onSettings({ venueSizes: [...sizes, n].sort((a, b) => a - b) });
    setNewSize("");
  };

  if (order.length === 0) {
    return (
      <div className="space-y-6">
        <WholeList plan={plan} />
        <Card className="mx-auto max-w-md p-8 text-center">
          <p className="font-semibold">Rank a few parties {waiting.length > 0 ? "next" : "first"}</p>
          <p className="mt-1 text-sm text-muted-foreground">Then this page shows where the line falls for each venue size.</p>
        </Card>
      </div>
    );
  }

  const step = (d: number) => {
    haptic(5);
    setThroughPick(Math.min(order.length, Math.max(1, through + d)));
  };

  return (
    <div className="space-y-12">
      <section className="space-y-4">
        <PageHeader title="What size venue do we need?" description="Drag to where you'd draw the line." />
        <Card className="p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">
                <AnimatedNumber value={at?.cumulative.seats ?? 0} />
                <span className="ml-1.5 text-base font-normal tracking-normal text-muted-foreground">seats</span>
              </p>
              {/* Fixed two-line boxes, so dragging the slider never changes the card's height. */}
              <p className="mt-1.5 line-clamp-2 min-h-10 text-sm text-muted-foreground">
                {at && describeHeadcount(at.cumulative)}
                {at && decline > 0 && ` · about ${expectedAttendance(at.cumulative.seats, decline)} attend`}
              </p>
            </div>
            {at && (
              <p className="line-clamp-2 min-h-10 text-sm sm:max-w-[45%] sm:text-right">
                <span className="text-muted-foreground">
                  Top {through} of {order.length} parties, through
                </span>{" "}
                <PartyLink entry={at} onOpen={onOpen} />
              </p>
            )}
          </div>
          <div className="mt-5 flex items-center gap-3">
            <Button variant="outline" size="icon" aria-label="Move the line up one party" disabled={through <= 1} onClick={() => step(-1)}>
              <Minus />
            </Button>
            <Slider
              min={1}
              max={order.length}
              step={1}
              value={[through]}
              onValueChange={([v]) => setThroughPick(v)}
              aria-label="Cutoff position"
              className="min-w-0 flex-1"
            />
            <Button variant="outline" size="icon" aria-label="Move the line down one party" disabled={through >= order.length} onClick={() => step(1)}>
              <Plus />
            </Button>
          </div>
          {tagged ? (
            <Breakdowns entries={order.slice(0, through)} stableFrom={order} settings={plan.settings} className="mt-6 border-t pt-5" />
          ) : (
            <p className="mt-5 border-t pt-4 text-sm text-muted-foreground">
              Tag parties with whose guest they are and how you know them to see the split above the line.
            </p>
          )}
        </Card>
        {total && (
          <p className="text-sm text-muted-foreground">
            Everyone ranked comes to {total.seats} seats: {describeHeadcount(total)}.
            {waiting.length > 0 && (
              <>
                {" "}
                With the {waiting.length} {waiting.length === 1 ? "party" : "parties"} not ranked yet, the whole list is{" "}
                <span className="font-medium text-foreground">{total.seats + waitingSeats} seats</span>.
              </>
            )}
          </p>
        )}
      </section>

      <section className="space-y-4">
        <PageHeader
          title="Where's the line?"
          description={decline > 0 ? `For each venue size, assuming ${decline}% of invitees decline.` : "For each venue size you're considering."}
        >
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addSize();
              (document.activeElement as HTMLElement | null)?.blur();
            }}
          >
            <Input
              className="flex-1 sm:w-32 sm:flex-none"
              inputMode="numeric"
              enterKeyHint="done"
              placeholder="Venue seats"
              aria-label="Add a venue size"
              value={newSize}
              onChange={(e) => setNewSize(e.target.value.replace(/\D/g, "").slice(0, 5))}
            />
            <Button variant="outline" className="h-10 sm:h-9" type="submit" disabled={!newSize}>
              <Plus /> Add
            </Button>
          </form>
        </PageHeader>
        <div ref={grid} className="grid gap-3 md:grid-cols-2">
          {sizes.map((size, i) => {
            const c = cutoffFor(order, size, decline);
            const fill = total && total.seats > 0 ? Math.min(1, c.seatsUsed / total.seats) : 0;
            return (
              <Card
                key={size}
                data-flip={size}
                className={cn("space-y-4 p-5", removing.includes(size) ? "pointer-events-none animate-out" : "animate-rise")}
                style={removing.includes(size) ? undefined : { animationDelay: `${Math.min(i, 6) * 40}ms` }}
              >
                <header className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-2xl font-semibold tracking-tight tabular-nums">
                      {size}
                      <span className="ml-1.5 text-sm font-normal tracking-normal text-muted-foreground">seats</span>
                    </h3>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {c.included.length} of {order.length} parties · {c.seatsUsed} invited
                      {decline > 0 ? ` of ${c.inviteBudget}` : ""}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="-mt-1 -mr-2 text-muted-foreground"
                    aria-label={`Remove ${size} seats`}
                    onClick={() => removeSize(size)}
                  >
                    <X />
                  </Button>
                </header>
                <div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-foreground transition-[width] duration-700 ease-out" style={{ width: `${fill * 100}%` }} />
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">{Math.round(fill * 100)}% of everyone ranked</p>
                </div>
                {c.firstOut ? (
                  <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-1.5 text-sm">
                    <dt className="text-muted-foreground">Last in</dt>
                    <dd className="min-w-0">{c.lastIn ? <PartyLink entry={c.lastIn} onOpen={onOpen} /> : "No one"}</dd>
                    <dt className="text-muted-foreground">First out</dt>
                    <dd className="min-w-0">
                      <PartyLink entry={c.firstOut} onOpen={onOpen} /> <span className="text-muted-foreground">· {c.firstOut.headcount.seats} seats</span>
                    </dd>
                    {c.seatsLeft > 0 && (
                      <>
                        <dt className="text-muted-foreground">Spare</dt>
                        <dd>
                          {c.seatsLeft} {c.seatsLeft === 1 ? "seat" : "seats"}
                          {c.couldSqueeze.length > 0 && (
                            <span className="text-muted-foreground">
                              {" "}
                              · could fit{" "}
                              {c.couldSqueeze.slice(0, 2).map((e, j) => (
                                <span key={e.party.id}>
                                  {j > 0 && ", "}
                                  <PartyLink entry={e} onOpen={onOpen} />
                                </span>
                              ))}
                              {c.couldSqueeze.length > 2 && ` +${c.couldSqueeze.length - 2}`}
                            </span>
                          )}
                        </dd>
                      </>
                    )}
                  </dl>
                ) : (
                  <p className="flex items-center gap-2 rounded-md bg-success/10 px-3 py-2 text-sm font-medium text-success">
                    <CheckCircle2 className="size-4 shrink-0" />
                    <span>
                      Everyone {waitingSeats > 0 ? "ranked " : ""}fits, {c.seatsLeft} {c.seatsLeft === 1 ? "seat" : "seats"} to spare
                      {waitingSeats > 0 && <span className="font-normal"> · {waitingSeats} more not ranked yet</span>}
                    </span>
                  </p>
                )}
                {tagged && c.included.length > 0 && <Breakdowns compact entries={c.included} settings={plan.settings} className="border-t pt-3" />}
                {multi && (
                  <ul className="space-y-1.5 border-t pt-3 text-sm">
                    {plan.lists.map((l) => (
                      <li key={l.id} className="flex justify-between gap-2">
                        <span>{l.name}</span>
                        <span className="text-muted-foreground tabular-nums">
                          {c.perList.get(l.id) ?? 0} seats · aim {Math.round((shares.get(l.id) ?? 0) * 100)}%
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function PartyLink({ entry, onOpen }: { entry: { party: { id: string; name: string }; position: number }; onOpen: (id: string) => void }) {
  return (
    <button
      className="-my-2 inline py-2 text-left font-medium underline decoration-foreground/25 underline-offset-4 transition-colors hover:decoration-foreground active:opacity-60"
      onClick={() => onOpen(entry.party.id)}
    >
      #{entry.position} {entry.party.name}
    </button>
  );
}
