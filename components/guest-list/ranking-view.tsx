"use client";

import { ChevronRight, ListFilter, X } from "lucide-react";
import { Fragment, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chips } from "@/components/ui/chips";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";

import { type MergedEntry, cutoffFor, everyone, inviteBudgetFor, mergedOrder, partyHeadcount, rankedForList, totalOf } from "@/lib/guest-list/counting";
import { type Plan, TAG_KINDS, type TagKind, optionLabel, tagLabel, tagOptions } from "@/lib/guest-list/model";

import { useFlip } from "@/components/ui/motion";
import { PageHeader, SeatBadge } from "./ui";

/**
 * The ranking. "Overall" merges every list by seat share and shows a running
 * seat total, so any row answers "how big a venue to invite everyone through here?".
 * A venue size draws the line.
 */
export function RankingView({ plan, onOpen, highlightId }: { plan: Plan; onOpen: (partyId: string) => void; highlightId: string | null }) {
  const [view, setView] = useState<string>("overall");
  const [lineAt, setLineAt] = useState<string>(String(plan.settings.venueSizes[1] ?? plan.settings.venueSizes[0] ?? ""));
  const order = useMemo(() => mergedOrder(plan), [plan]);
  const [filtering, setFiltering] = useState(false);
  const [filter, setFilter] = useState<{ kind: TagKind; id: string } | null>(null);
  const flipKey = order.map((e) => e.party.id).join() + "|" + lineAt + "|" + view + "|" + (filter ? `${filter.kind}:${filter.id}` : "");
  const list = useFlip<HTMLOListElement>(flipKey);
  const capacity = Number.parseInt(lineAt, 10);
  const cut = Number.isFinite(capacity) && capacity > 0 ? cutoffFor(order, capacity, plan.settings.declinePercent) : null;
  const listName = (id: string) => plan.lists.find((l) => l.id === id)?.name ?? "";
  const multi = plan.lists.length > 1;
  const activeView = view !== "overall" && !plan.lists.some((l) => l.id === view) ? "overall" : view;
  const tagOf = (kind: TagKind, p: { whose?: string; relation?: string }) => (kind === "whose" ? p.whose : p.relation);
  const usedKinds = TAG_KINDS.filter((k) => plan.parties.some((p) => tagOf(k.kind, p)));
  const shown = filter ? order.filter((e) => tagOf(filter.kind, e.party) === filter.id) : order;
  const shownSeats = shown.reduce((n, e) => n + e.headcount.seats, 0);
  // Parties with the filtered tag that aren't in the ranking below, so the count never quietly leaves them out.
  const waiting = everyone(plan).unranked.filter((e) => !filter || tagOf(filter.kind, e.party) === filter.id);
  const waitingSeats = totalOf(waiting).seats;
  const shownIn = cut ? shown.filter((e) => e.position <= cut.included.length).reduce((n, e) => n + e.headcount.seats, 0) : 0;
  const firstOutShown = cut ? shown.find((e) => e.position > cut.included.length) : undefined;

  if (order.length === 0) {
    return (
      <Card className="mx-auto max-w-md p-8 text-center">
        <p className="font-semibold">Nothing ranked yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {waiting.length > 0
            ? `${waiting.length} ${waiting.length === 1 ? "party is" : "parties are"} waiting (${waitingSeats} seats). Place them on the Rank tab and they'll line up here, best first.`
            : "Add parties and place them on the Rank tab. They'll line up here, best first."}
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Who makes the cut" description="Everyone ranked, best first, with a running seat total.">
        {activeView === "overall" && (
          <label className="flex items-center gap-2 text-sm">
            <span className="font-medium whitespace-nowrap">Draw the line at</span>
            <Input
              className="w-20 text-right tabular-nums"
              inputMode="numeric"
              enterKeyHint="done"
              value={lineAt}
              placeholder="120"
              aria-label="Venue seats"
              onChange={(e) => setLineAt(e.target.value.replace(/\D/g, "").slice(0, 5))}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            />
            <span className="text-muted-foreground">seats</span>
          </label>
        )}
      </PageHeader>

      {multi && (
        <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
          <Segmented
            aria-label="Which list"
            value={activeView}
            onChange={setView}
            options={[{ id: "overall", name: "Overall" }, ...plan.lists].map((l) => ({ value: l.id, label: l.name }))}
          />
        </div>
      )}

      {activeView === "overall" && usedKinds.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" aria-expanded={filtering} onClick={() => setFiltering((v) => !v)}>
              <ListFilter /> Filter
            </Button>
            {filter && (
              <Button variant="secondary" size="sm" onClick={() => setFilter(null)} aria-label="Clear filter" className="animate-in">
                {tagLabel(plan.settings, filter.kind, filter.id)} <X />
              </Button>
            )}
          </div>
          {filtering && (
            <Card className="animate-in space-y-4 p-4">
              {usedKinds.map((k) => (
                <div key={k.kind} className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">{k.label}</p>
                  <Chips
                    aria-label={`Show only ${k.label.toLowerCase()}`}
                    value={filter?.kind === k.kind ? filter.id : undefined}
                    onChange={(id) => setFilter(id ? { kind: k.kind, id } : null)}
                    options={tagOptions(plan.settings, k.kind).map((o) => ({ value: o.id, label: optionLabel(plan.settings, o) }))}
                  />
                </div>
              ))}
            </Card>
          )}
        </div>
      )}

      {activeView === "overall" ? (
        <>
          {filter && (
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">
                {shown.length + waiting.length} {shown.length + waiting.length === 1 ? "party" : "parties"}
              </span>{" "}
              · {shownSeats + waitingSeats} seats{cut ? `, ${shownIn} above the line` : ""}
              {waiting.length > 0 && ` · ${waiting.length} not ranked yet (${waitingSeats} seats)`}
            </p>
          )}
          {cut && !filter && (
            <p className="text-sm text-muted-foreground">
              {plan.settings.declinePercent > 0 &&
                `At ${plan.settings.declinePercent}% declines you can invite ${inviteBudgetFor(capacity, plan.settings.declinePercent)} for ${capacity} seats. `}
              <span className="font-medium text-foreground">
                {cut.included.length} of {order.length} parties
              </span>{" "}
              make the cut · {cut.seatsUsed} seats{cut.seatsLeft > 0 && cut.firstOut ? `, ${cut.seatsLeft} spare` : ""}
            </p>
          )}
          <Card className="overflow-hidden p-0">
            <ol ref={list}>
            {shown.map((e, i) => (
              <Fragment key={e.party.id}>
                {cut && firstOutShown?.party.id === e.party.id && <CutLine label={`${capacity} seats`} />}
                <Row
                  entry={e}
                  first={i === 0}
                  out={!!cut && e.position > cut.included.length}
                  flash={e.party.id === highlightId}
                  detail={[multi ? listName(e.party.listId) : null, tagLabel(plan.settings, "whose", e.party.whose)]}
                  onOpen={onOpen}
                />
              </Fragment>
            ))}
            {shown.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">No one ranked has this tag.</li>}
            {cut && !firstOutShown && shown.length > 0 && <CutLine label={cut.firstOut ? `${capacity} seats` : `Everyone ${waitingSeats > 0 ? "ranked " : ""}fits in ${capacity}`} />}
            </ol>
          </Card>
        </>
      ) : (
        <ListRanking plan={plan} listId={activeView} order={order} onOpen={onOpen} />
      )}
    </div>
  );
}

function CutLine({ label }: { label: string }) {
  return (
    <li data-flip="cut" className="relative z-10 flex items-center gap-3 border-t border-brand/40 bg-brand-soft px-4 py-2" aria-label={`Cutoff: ${label}`}>
      <span className="h-px flex-1 bg-brand/50" aria-hidden />
      <span className="text-xs font-medium text-brand tabular-nums">Cutoff · {label}</span>
      <span className="h-px flex-1 bg-brand/50" aria-hidden />
    </li>
  );
}

const rowBtn =
  "flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left outline-none transition-[background-color,opacity,transform] duration-200 hover:bg-muted/50 focus-visible:bg-muted/50 active:scale-[0.99] active:bg-muted sm:gap-4 sm:px-5";
const posCls = "w-6 shrink-0 text-right text-sm font-medium text-muted-foreground tabular-nums";

function Row({
  entry,
  first,
  out,
  flash,
  detail,
  onOpen,
}: {
  entry: MergedEntry;
  first: boolean;
  out: boolean;
  flash: boolean;
  /** List and tag labels shown before the guests, when there are any. */
  detail: (string | null)[];
  onOpen: (id: string) => void;
}) {
  const { party } = entry;
  return (
    <li data-flip={party.id} className={cn("bg-card", !first && "border-t")}>
      <button onClick={() => onOpen(party.id)} className={cn(rowBtn, out && "opacity-45", flash && "animate-flash")}>
        <span className={posCls}>{entry.position}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{party.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{[...new Set(detail.filter(Boolean))].concat(guestSummary(party.guests)).join(" · ")}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <SeatBadge seats={entry.headcount.seats} />
          <span className="text-[11px] text-muted-foreground tabular-nums" title="Seats needed through here">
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
  const ref = useFlip<HTMLOListElement>(ranked.map((p) => p.id).join());
  const pos = new Map(order.map((e) => [e.party.id, e.position]));
  if (ranked.length === 0) return <Card className="p-6 text-center text-sm text-muted-foreground">No one ranked on this list yet.</Card>;
  const running = new Map<string, { n: number; seats: number; own: number }>();
  ranked.reduce((acc, p, i) => {
    const own = partyHeadcount(p, plan.settings).seats;
    running.set(p.id, { n: i + 1, seats: acc + own, own });
    return acc + own;
  }, 0);
  return (
    <Card className="overflow-hidden p-0">
      <ol ref={ref}>
      {ranked.map((p, i) => {
        const r = running.get(p.id)!;
        return (
          <li key={p.id} data-flip={p.id} className={cn("bg-card", i !== 0 && "border-t")}>
            <button onClick={() => onOpen(p.id)} className={rowBtn}>
              <span className={posCls}>{r.n}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{p.name}</span>
                <span className="block text-xs text-muted-foreground">#{pos.get(p.id)} overall</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-0.5">
                <SeatBadge seats={r.own} />
                <span className="text-[11px] text-muted-foreground tabular-nums">{r.seats} on list</span>
              </span>
              <ChevronRight className="hidden size-4 text-muted-foreground sm:block" />
            </button>
          </li>
        );
      })}
      </ol>
    </Card>
  );
}

/** "Joe, Jane, Josephine +1": first names, with plus-ones counted rather than named. */
function guestSummary(guests: { name: string; plusOne: boolean }[]): string {
  const names = guests.filter((g) => !g.plusOne).map((g) => g.name.split(/\s+/)[0]);
  const plus = guests.length - names.length;
  return [names.join(", "), plus ? `+${plus}` : ""].filter(Boolean).join(" ");
}
