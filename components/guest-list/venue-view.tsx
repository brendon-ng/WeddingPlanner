"use client";

import { useMemo, useState } from "react";

import { cutoffFor, describeHeadcount, expectedAttendance, mergedOrder, normalisedShares } from "@/lib/guest-list/counting";
import { type Plan, type Settings, TIERS } from "@/lib/guest-list/model";

import { TierChip, btnSecondary, card, field, muted, tierStyles } from "./ui";

/** Venue size → where the line falls, and tier totals → what size venue you need. */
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

  // Seats needed to invite everyone through the end of each tier (in the overall order).
  const tierNeeds = TIERS.map((t) => {
    let last = -1;
    order.forEach((e, i) => {
      if ((e.party.tier ?? 4) <= t.value) last = i;
    });
    return { tier: t, through: last >= 0 ? order[last] : null };
  });

  const addSize = () => {
    const n = Number.parseInt(newSize, 10);
    if (n > 0 && !sizes.includes(n)) onSettings({ venueSizes: [...sizes, n].sort((a, b) => a - b) });
    setNewSize("");
  };

  if (order.length === 0) {
    return (
      <div className={`${card} p-6 text-center`}>
        <p className="font-medium">Rank a few parties first.</p>
        <p className={`mt-1 text-sm ${muted}`}>Then this page shows where the line falls for each venue size.</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="font-serif text-2xl">What size venue do we need?</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {tierNeeds.map(({ tier, through }) => (
            <div key={tier.value} className={`${card} p-4`}>
              <TierChip tier={tier.value} label={tier.value === 1 ? "Essentials only" : `Through ${tier.short.toLowerCase()}`} />
              <p className="mt-2 text-3xl font-semibold tabular-nums">{through?.cumulative.seats ?? 0}</p>
              <p className={`text-sm ${muted}`}>
                seats{through ? ` · ${through.position} parties` : ""}
                {decline > 0 && through ? ` · ~${expectedAttendance(through.cumulative.seats, decline)} attend` : ""}
              </p>
            </div>
          ))}
        </div>
        {total && <p className={`text-sm ${muted}`}>Everyone ranked: {describeHeadcount(total)}. Tap any party on the List tab for the seats needed through that point.</p>}
      </section>

      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="font-serif text-2xl">Where&apos;s the line for each venue?</h2>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addSize();
            }}
          >
            <input
              className={`${field} min-w-0 flex-1 sm:w-28 sm:flex-none`}
              inputMode="numeric"
              placeholder="Seats"
              aria-label="Add a venue size"
              value={newSize}
              onChange={(e) => setNewSize(e.target.value.replace(/\D/g, ""))}
            />
            <button className={`${btnSecondary} whitespace-nowrap`} type="submit">
              Add size
            </button>
          </form>
        </div>
        {decline > 0 && <p className={`text-sm ${muted}`}>Assuming {decline}% of invitees decline (change on the Setup tab).</p>}
        <div className="grid gap-3 md:grid-cols-2">
          {sizes.map((size) => {
            const c = cutoffFor(order, size, decline);
            const fill = total && total.seats > 0 ? Math.min(1, c.seatsUsed / total.seats) : 0;
            return (
              <article key={size} className={`${card} space-y-3 p-4`}>
                <header className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-semibold">{size} seats</h3>
                    <p className={`text-sm ${muted}`}>
                      {c.included.length} of {order.length} parties · {c.seatsUsed} invited
                      {decline > 0 ? ` (up to ${c.inviteBudget})` : ""}
                      {c.seatsLeft > 0 && c.firstOut ? ` · ${c.seatsLeft} spare` : ""}
                    </p>
                  </div>
                  <button
                    className="-mt-2 -mr-2 min-h-11 min-w-11 rounded-lg text-sm text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
                    aria-label={`Remove ${size} seats`}
                    onClick={() => onSettings({ venueSizes: sizes.filter((s) => s !== size) })}
                  >
                    ×
                  </button>
                </header>
                <div className="flex h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800" aria-hidden>
                  {TIERS.map((t) => {
                    const seats = c.included.filter((e) => e.party.tier === t.value).reduce((s, e) => s + e.headcount.seats, 0);
                    return <span key={t.value} className={tierStyles[t.value].dot} style={{ width: `${total?.seats ? (seats / total.seats) * 100 : 0}%` }} />;
                  })}
                </div>
                <p className={`text-xs ${muted}`}>{Math.round(fill * 100)}% of everyone ranked</p>
                {c.firstOut ? (
                  <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                    <dt className={muted}>Last in</dt>
                    <dd>{c.lastIn ? <PartyLink entry={c.lastIn} onOpen={onOpen} /> : "No one"}</dd>
                    <dt className={muted}>First out</dt>
                    <dd>
                      <PartyLink entry={c.firstOut} onOpen={onOpen} /> ({c.firstOut.headcount.seats} seats)
                    </dd>
                  </dl>
                ) : (
                  <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">Everyone fits, with {c.seatsLeft} seats to spare.</p>
                )}
                {c.couldSqueeze.length > 0 && (
                  <p className={`text-sm ${muted}`}>
                    Spare seats could fit:{" "}
                    {c.couldSqueeze.slice(0, 3).map((e, i) => (
                      <span key={e.party.id}>
                        {i > 0 && ", "}
                        <PartyLink entry={e} onOpen={onOpen} />
                      </span>
                    ))}
                    {c.couldSqueeze.length > 3 && ` and ${c.couldSqueeze.length - 3} more`}
                  </p>
                )}
                {multi && (
                  <ul className="space-y-1 border-t border-stone-200 pt-2 text-sm dark:border-stone-800">
                    {plan.lists.map((l) => (
                      <li key={l.id} className="flex justify-between gap-2">
                        <span>{l.name}</span>
                        <span className={`tabular-nums ${muted}`}>
                          {c.perList.get(l.id) ?? 0} seats · target {Math.round((shares.get(l.id) ?? 0) * 100)}%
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
    <button className="text-left font-medium text-rose-700 underline-offset-2 hover:underline dark:text-rose-300" onClick={() => onOpen(entry.party.id)}>
      #{entry.position} {entry.party.name}
    </button>
  );
}
