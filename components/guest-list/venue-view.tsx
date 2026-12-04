"use client";

import { useMemo, useState } from "react";

import { cutoffFor, describeHeadcount, expectedAttendance, mergedOrder, normalisedShares } from "@/lib/guest-list/counting";
import type { Plan, Settings } from "@/lib/guest-list/model";

import { ICON, Icon, btnSecondary, card, eyebrow, field, haptic, iconBtn, muted } from "./ui";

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
  const [newSize, setNewSize] = useState("");
  const sizes = [...plan.settings.venueSizes].sort((a, b) => a - b);
  const total = order[order.length - 1]?.cumulative;
  const decline = plan.settings.declinePercent;
  const shares = normalisedShares(plan);
  const multi = plan.lists.length > 1;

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
      <div className={`${card} mx-auto max-w-md p-8 text-center`}>
        <p className="font-serif text-2xl font-semibold">Rank a few parties first</p>
        <p className={`mt-2 text-sm ${muted}`}>Then this page shows where the line falls for each venue size.</p>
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
        <div>
          <p className={eyebrow}>From your cutoff</p>
          <h1 className="mt-1.5 font-serif text-4xl font-semibold">What size venue do we need?</h1>
        </div>
        <div className={`${card} p-5 sm:p-7`}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-serif text-[64px] leading-none font-semibold tabular-nums text-accent sm:text-7xl">
                {at?.cumulative.seats ?? 0}
                <span className="ml-2 font-sans text-lg font-medium text-muted">seats</span>
              </p>
              {at && (
                <p className={`mt-2 text-sm ${muted}`}>
                  {describeHeadcount(at.cumulative)}
                  {decline > 0 && ` · about ${expectedAttendance(at.cumulative.seats, decline)} attend`}
                </p>
              )}
            </div>
            {at && (
              <p className="text-sm sm:max-w-[45%] sm:text-right">
                <span className={muted}>
                  Top {through} of {order.length} parties, through
                </span>{" "}
                <PartyLink entry={at} onOpen={onOpen} />
              </p>
            )}
          </div>
          <div className="mt-6 flex items-center gap-2">
            <button className={`${iconBtn} border border-line`} aria-label="Move the line up one party" disabled={through <= 1} onClick={() => step(-1)}>
              <Icon d={ICON.minus} />
            </button>
            <input
              type="range"
              min={1}
              max={order.length}
              value={through}
              onChange={(e) => setThroughPick(Number(e.target.value))}
              aria-label="Cutoff position"
              aria-valuetext={at ? `Through number ${through}, ${at.party.name}` : undefined}
              className="h-11 min-w-0 flex-1 cursor-pointer"
            />
            <button className={`${iconBtn} border border-line`} aria-label="Move the line down one party" disabled={through >= order.length} onClick={() => step(1)}>
              <Icon d={ICON.plus} />
            </button>
          </div>
          <p className="mt-1 text-center text-xs text-faint">Drag to where you&apos;d draw the line</p>
        </div>
        {total && <p className={`text-sm ${muted}`}>Everyone ranked comes to {total.seats} seats: {describeHeadcount(total)}.</p>}
      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className={eyebrow}>From your venue</p>
            <h2 className="mt-1.5 font-serif text-4xl font-semibold">Where&apos;s the line?</h2>
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addSize();
              (document.activeElement as HTMLElement | null)?.blur();
            }}
          >
            <input
              className={`${field} min-w-0 flex-1 sm:w-32 sm:flex-none`}
              inputMode="numeric"
              enterKeyHint="done"
              placeholder="Venue seats"
              aria-label="Add a venue size"
              value={newSize}
              onChange={(e) => setNewSize(e.target.value.replace(/\D/g, "").slice(0, 5))}
            />
            <button className={`${btnSecondary} whitespace-nowrap`} type="submit" disabled={!newSize}>
              <Icon d={ICON.plus} className="h-4 w-4" /> Add
            </button>
          </form>
        </div>
        {decline > 0 && <p className={`text-sm ${muted}`}>Assuming {decline}% of invitees decline. Change it on the Setup tab.</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {sizes.map((size, i) => {
            const c = cutoffFor(order, size, decline);
            const fill = total && total.seats > 0 ? Math.min(1, c.seatsUsed / total.seats) : 0;
            return (
              <article key={size} className={`${card} animate-rise space-y-4 p-5`} style={{ animationDelay: `${i * 50}ms` }}>
                <header className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-serif text-3xl leading-none font-semibold tabular-nums">
                      {size}
                      <span className="ml-1.5 font-sans text-sm font-medium text-muted">seats</span>
                    </h3>
                    <p className={`mt-1.5 text-sm ${muted}`}>
                      {c.included.length} of {order.length} parties · {c.seatsUsed} invited
                      {decline > 0 ? ` of ${c.inviteBudget}` : ""}
                    </p>
                  </div>
                  <button
                    className={`${iconBtn} -mt-2 -mr-2`}
                    aria-label={`Remove ${size} seats`}
                    onClick={() => onSettings({ venueSizes: sizes.filter((s) => s !== size) })}
                  >
                    <Icon d="M6 6l12 12M18 6 6 18" className="h-4 w-4" />
                  </button>
                </header>
                <div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                    <div className="h-full rounded-full bg-accent transition-[width] duration-700 ease-[var(--ease-out-soft)]" style={{ width: `${fill * 100}%` }} />
                  </div>
                  <p className="mt-1.5 text-xs text-faint">{Math.round(fill * 100)}% of everyone ranked</p>
                </div>
                {c.firstOut ? (
                  <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-1.5 text-sm">
                    <dt className="text-faint">Last in</dt>
                    <dd className="min-w-0">{c.lastIn ? <PartyLink entry={c.lastIn} onOpen={onOpen} /> : "No one"}</dd>
                    <dt className="text-faint">First out</dt>
                    <dd className="min-w-0">
                      <PartyLink entry={c.firstOut} onOpen={onOpen} /> <span className="text-faint">· {c.firstOut.headcount.seats} seats</span>
                    </dd>
                    {c.seatsLeft > 0 && (
                      <>
                        <dt className="text-faint">Spare</dt>
                        <dd>
                          {c.seatsLeft} {c.seatsLeft === 1 ? "seat" : "seats"}
                          {c.couldSqueeze.length > 0 && (
                            <span className={muted}>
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
                  <p className="flex items-center gap-2 rounded-xl bg-success-soft px-3 py-2 text-sm font-medium text-success">
                    <Icon d={ICON.check} className="h-4 w-4" /> Everyone fits, {c.seatsLeft} seats to spare
                  </p>
                )}
                {multi && (
                  <ul className="space-y-1.5 border-t border-line pt-3 text-sm">
                    {plan.lists.map((l) => (
                      <li key={l.id} className="flex justify-between gap-2">
                        <span>{l.name}</span>
                        <span className="text-faint tabular-nums">
                          {c.perList.get(l.id) ?? 0} seats · aim {Math.round((shares.get(l.id) ?? 0) * 100)}%
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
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
      className="-my-2 inline py-2 text-left font-medium text-accent decoration-accent/40 underline-offset-4 transition-opacity hover:underline active:opacity-60"
      onClick={() => onOpen(entry.party.id)}
    >
      #{entry.position} {entry.party.name}
    </button>
  );
}
