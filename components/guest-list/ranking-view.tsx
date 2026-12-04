"use client";

import { Fragment, useMemo, useState } from "react";

import { type MergedEntry, cutoffFor, inviteBudgetFor, mergedOrder, partyHeadcount, rankedForList } from "@/lib/guest-list/counting";
import type { Plan } from "@/lib/guest-list/model";

import { ICON, Icon, SeatBadge, card, eyebrow, field, muted } from "./ui";

/**
 * The ranking. "Overall" merges every list by seat share and shows a running
 * seat total, so any row answers "how big a venue to invite everyone through here?".
 * A venue size draws the line.
 */
export function RankingView({ plan, onOpen, highlightId }: { plan: Plan; onOpen: (partyId: string) => void; highlightId: string | null }) {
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
      <div className={`${card} mx-auto max-w-md p-8 text-center`}>
        <p className="font-serif text-2xl font-semibold">Nothing ranked yet</p>
        <p className={`mt-2 text-sm ${muted}`}>Add parties and place them on the Rank tab. They&apos;ll line up here, best first.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className={eyebrow}>The ranking</p>
          <h1 className="mt-1.5 font-serif text-4xl font-semibold">Who makes the cut</h1>
        </div>
        {activeView === "overall" && (
          <label className="flex items-center gap-3 self-start rounded-2xl border border-line bg-surface py-1.5 pr-1.5 pl-4 shadow-card sm:self-auto">
            <span className="text-sm font-medium whitespace-nowrap">Draw the line at</span>
            <input
              className={`${field} w-20 text-right font-semibold tabular-nums`}
              inputMode="numeric"
              enterKeyHint="done"
              value={lineAt}
              placeholder="120"
              aria-label="Venue seats"
              onChange={(e) => setLineAt(e.target.value.replace(/\D/g, "").slice(0, 5))}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            />
            <span className="pr-2 text-sm text-muted">seats</span>
          </label>
        )}
      </div>

      {multi && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label="Which list">
          {[{ id: "overall", name: "Overall" }, ...plan.lists].map((l) => (
            <button
              key={l.id}
              role="tab"
              aria-selected={activeView === l.id}
              onClick={() => setView(l.id)}
              className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-medium transition active:scale-95 ${
                activeView === l.id ? "border-ink bg-ink text-paper" : "border-line-strong bg-surface text-ink hover:bg-surface-2"
              }`}
            >
              {l.name}
            </button>
          ))}
        </div>
      )}

      {activeView === "overall" ? (
        <>
          {cut && (
            <p className={`text-sm ${muted}`}>
              {plan.settings.declinePercent > 0 &&
                `At ${plan.settings.declinePercent}% declines you can invite ${inviteBudgetFor(capacity, plan.settings.declinePercent)} for ${capacity} seats. `}
              <span className="font-medium text-ink">
                {cut.included.length} of {order.length} parties
              </span>{" "}
              make the cut · {cut.seatsUsed} seats{cut.seatsLeft > 0 && cut.firstOut ? `, ${cut.seatsLeft} spare` : ""}
            </p>
          )}
          <ol className={`${card} overflow-hidden`}>
            {order.map((e, i) => (
              <Fragment key={e.party.id}>
                {cut && cut.firstOut?.party.id === e.party.id && <CutLine label={`${capacity} seats`} />}
                <Row
                  entry={e}
                  first={i === 0}
                  out={!!cut && e.position > cut.included.length}
                  flash={e.party.id === highlightId}
                  listName={multi ? listName(e.party.listId) : null}
                  onOpen={onOpen}
                />
              </Fragment>
            ))}
            {cut && !cut.firstOut && <CutLine label={`Everyone fits in ${capacity}`} />}
          </ol>
        </>
      ) : (
        <ListRanking plan={plan} listId={activeView} order={order} onOpen={onOpen} />
      )}
    </div>
  );
}

function CutLine({ label }: { label: string }) {
  return (
    <li className="relative flex items-center gap-3 border-t border-line bg-paper px-4 py-2.5" aria-label={`Cutoff: ${label}`}>
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-gold" aria-hidden />
      <span className="flex items-center gap-1.5 rounded-full border border-gold/50 bg-surface px-3 py-1 text-[11px] font-semibold tracking-[0.12em] text-gold uppercase">
        <Icon d="M4 12h16" className="h-3 w-3" /> {label}
      </span>
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-gold" aria-hidden />
    </li>
  );
}

const rowBtn =
  "flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-[background-color,opacity] duration-150 hover:bg-surface-2/60 active:bg-surface-2 sm:gap-4 sm:px-5";

function Row({
  entry,
  first,
  out,
  flash,
  listName,
  onOpen,
}: {
  entry: MergedEntry;
  first: boolean;
  out: boolean;
  flash: boolean;
  listName: string | null;
  onOpen: (id: string) => void;
}) {
  const { party } = entry;
  return (
    <li className={first ? "" : "border-t border-line"}>
      <button onClick={() => onOpen(party.id)} className={`${rowBtn} ${out ? "opacity-50" : ""} ${flash ? "animate-flash" : ""}`}>
        <span className="w-8 shrink-0 text-right font-serif text-[22px] leading-none font-semibold text-faint tabular-nums">{entry.position}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium">{party.name}</span>
          <span className={`block truncate text-[13px] ${muted}`}>
            {[listName, guestSummary(party.guests)].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <SeatBadge seats={entry.headcount.seats} />
          <span className="text-[11px] text-faint tabular-nums" title="Seats needed through here">
            {entry.cumulative.seats} total
          </span>
        </span>
      </button>
    </li>
  );
}

/** One list's own ranking, with its running seat total and each party's overall position. */
function ListRanking({ plan, listId, order, onOpen }: { plan: Plan; listId: string; order: MergedEntry[]; onOpen: (id: string) => void }) {
  const ranked = rankedForList(plan, listId);
  const pos = new Map(order.map((e) => [e.party.id, e.position]));
  if (ranked.length === 0) return <p className={`${card} p-6 text-center text-sm ${muted}`}>No one ranked on this list yet.</p>;
  const running = new Map<string, { n: number; seats: number; own: number }>();
  ranked.reduce((acc, p, i) => {
    const own = partyHeadcount(p, plan.settings).seats;
    running.set(p.id, { n: i + 1, seats: acc + own, own });
    return acc + own;
  }, 0);
  return (
    <ol className={`${card} overflow-hidden`}>
      {ranked.map((p, i) => {
        const r = running.get(p.id)!;
        return (
          <li key={p.id} className={i === 0 ? "" : "border-t border-line"}>
            <button onClick={() => onOpen(p.id)} className={rowBtn}>
              <span className="w-8 shrink-0 text-right font-serif text-[22px] leading-none font-semibold text-faint tabular-nums">{r.n}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{p.name}</span>
                <span className={`block text-[13px] ${muted}`}>#{pos.get(p.id)} overall</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <SeatBadge seats={r.own} />
                <span className="text-[11px] text-faint tabular-nums">{r.seats} on list</span>
              </span>
              <Icon d={ICON.chevron} className="hidden h-4 w-4 text-faint sm:block" />
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** "Joe, Jane, Josephine +1": first names, with plus-ones counted rather than named. */
function guestSummary(guests: { name: string; plusOne: boolean }[]): string {
  const names = guests.filter((g) => !g.plusOne).map((g) => g.name.split(/\s+/)[0]);
  const plus = guests.length - names.length;
  return [names.join(", "), plus ? `+${plus}` : ""].filter(Boolean).join(" ");
}
