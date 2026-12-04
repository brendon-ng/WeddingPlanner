"use client";

import { Fragment, useMemo, useState } from "react";

import { type MergedEntry, cutoffFor, inviteBudgetFor, mergedOrder, partyHeadcount, rankedForList } from "@/lib/guest-list/counting";
import { type Plan, TIERS } from "@/lib/guest-list/model";

import { SeatBadge, TierChip, card, field, muted, tierStyles } from "./ui";

/**
 * The ranking. "Overall" merges every list by seat share and shows a running
 * seat total, so any row answers "how big a venue to invite everyone through here?".
 * A venue size draws the line.
 */
export function RankingView({ plan, onOpen }: { plan: Plan; onOpen: (partyId: string) => void }) {
  const [view, setView] = useState<string>("overall");
  const [lineAt, setLineAt] = useState<string>(String(plan.settings.venueSizes[1] ?? plan.settings.venueSizes[0] ?? ""));
  const order = useMemo(() => mergedOrder(plan), [plan]);
  const capacity = Number.parseInt(lineAt, 10);
  const cut = Number.isFinite(capacity) && capacity > 0 ? cutoffFor(order, capacity, plan.settings.declinePercent) : null;
  const listName = (id: string) => plan.lists.find((l) => l.id === id)?.name ?? "";
  const multi = plan.lists.length > 1;
  const activeView = view !== "overall" && !plan.lists.some((l) => l.id === view) ? "overall" : view;

  if (order.length === 0) {
    return (
      <div className={`${card} p-6 text-center`}>
        <p className="font-medium">Nothing ranked yet.</p>
        <p className={`mt-1 text-sm ${muted}`}>Add parties and place them on the Rank tab. They&apos;ll show up here in order.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        {multi ? (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label="Which list">
            {[{ id: "overall", name: "Overall" }, ...plan.lists].map((l) => (
              <button
                key={l.id}
                role="tab"
                aria-selected={activeView === l.id}
                onClick={() => setView(l.id)}
                className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-medium transition ${
                  activeView === l.id
                    ? "border-rose-700 bg-rose-700 text-white dark:border-rose-500 dark:bg-rose-600"
                    : "border-stone-300 bg-white hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:hover:bg-stone-800"
                }`}
              >
                {l.name}
              </button>
            ))}
          </div>
        ) : (
          <div />
        )}
        {activeView === "overall" && (
          <label className="flex items-center gap-2 text-sm">
            <span className="shrink-0 font-medium">Venue seats</span>
            <input
              className={`${field} w-28`}
              inputMode="numeric"
              value={lineAt}
              placeholder="e.g. 120"
              onChange={(e) => setLineAt(e.target.value.replace(/\D/g, ""))}
            />
          </label>
        )}
      </div>

      {activeView === "overall" ? (
        <>
          {cut && (
            <p className={`text-sm ${muted}`}>
              {plan.settings.declinePercent > 0 &&
                `Expecting ${plan.settings.declinePercent}% to decline, you can invite ${inviteBudgetFor(capacity, plan.settings.declinePercent)} for ${capacity} seats. `}
              {cut.included.length} of {order.length} parties make the cut ({cut.seatsUsed} seats
              {cut.seatsLeft > 0 ? `, ${cut.seatsLeft} spare` : ""}).
            </p>
          )}
          <ol className={`${card} divide-y divide-stone-200 overflow-hidden dark:divide-stone-800`}>
            {order.map((e) => (
              <Fragment key={e.party.id}>
                {cut && cut.firstOut?.party.id === e.party.id && <CutLine capacity={capacity} />}
                <Row entry={e} dim={!!cut && e.position > cut.included.length} listName={multi ? listName(e.party.listId) : null} onOpen={onOpen} />
              </Fragment>
            ))}
            {cut && !cut.firstOut && <CutLine capacity={capacity} note="Everyone fits" />}
          </ol>
        </>
      ) : (
        <ListTiers plan={plan} listId={activeView} order={order} onOpen={onOpen} />
      )}
    </div>
  );
}

function CutLine({ capacity, note }: { capacity: number; note?: string }) {
  return (
    <li className="flex items-center gap-3 bg-rose-50 px-4 py-2 text-xs font-semibold tracking-wide text-rose-800 uppercase dark:bg-rose-950 dark:text-rose-200">
      <span className="h-px flex-1 bg-rose-300 dark:bg-rose-800" aria-hidden />
      {note ?? `Cutoff at ${capacity} seats`}
      <span className="h-px flex-1 bg-rose-300 dark:bg-rose-800" aria-hidden />
    </li>
  );
}

function Row({
  entry,
  dim,
  listName,
  onOpen,
}: {
  entry: MergedEntry;
  dim: boolean;
  listName: string | null;
  onOpen: (id: string) => void;
}) {
  const { party } = entry;
  const tier = party.tier!;
  return (
    <li>
      <button
        onClick={() => onOpen(party.id)}
        className={`flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-stone-50 active:bg-stone-100 dark:hover:bg-stone-800/60 ${dim ? "opacity-55" : ""}`}
      >
        <span className={`w-7 shrink-0 text-right text-sm tabular-nums ${muted}`}>{entry.position}</span>
        <span className={`h-2 w-2 shrink-0 rounded-full ${tierStyles[tier].dot}`} aria-label={TIERS[tier - 1].short} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{party.name}</span>
          <span className={`block truncate text-xs ${muted}`}>
            {[listName, `${party.guests.length} ${party.guests.length === 1 ? "guest" : "guests"}`].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <SeatBadge seats={entry.headcount.seats} />
          <span className={`text-xs tabular-nums ${muted}`} title="Seats needed through here">
            {entry.cumulative.seats} total
          </span>
        </span>
      </button>
    </li>
  );
}

function ListTiers({ plan, listId, order, onOpen }: { plan: Plan; listId: string; order: MergedEntry[]; onOpen: (id: string) => void }) {
  const ranked = rankedForList(plan, listId);
  const pos = new Map(order.map((e) => [e.party.id, e.position]));
  if (ranked.length === 0) return <p className={`text-sm ${muted}`}>No one ranked on this list yet.</p>;
  // Position and running seat total within this list, precomputed for each party.
  const running = new Map<string, { n: number; seats: number; own: number }>();
  ranked.reduce((acc, p, i) => {
    const own = partyHeadcount(p, plan.settings).seats;
    running.set(p.id, { n: i + 1, seats: acc + own, own });
    return acc + own;
  }, 0);
  return (
    <div className="space-y-4">
      {TIERS.map((t) => {
        const parties = ranked.filter((p) => p.tier === t.value);
        if (parties.length === 0) return null;
        return (
          <section key={t.value} className="space-y-2">
            <h3 className="flex items-center gap-2">
              <TierChip tier={t.value} label={t.label} />
            </h3>
            <ol className={`${card} divide-y divide-stone-200 overflow-hidden dark:divide-stone-800`}>
              {parties.map((p) => {
                const r = running.get(p.id)!;
                return (
                  <li key={p.id}>
                    <button
                      onClick={() => onOpen(p.id)}
                      className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-stone-50 active:bg-stone-100 dark:hover:bg-stone-800/60"
                    >
                      <span className={`w-7 shrink-0 text-right text-sm tabular-nums ${muted}`}>{r.n}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className={`block text-xs ${muted}`}>#{pos.get(p.id)} overall</span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-0.5">
                        <SeatBadge seats={r.own} />
                        <span className={`text-xs tabular-nums ${muted}`}>{r.seats} on list</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
