"use client";

import { ChevronRight, GripHorizontal, ListFilter, X } from "lucide-react";
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chips } from "@/components/ui/chips";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";

import { type CutoffLine, type MergedEntry, cutoffAt, everyone, expectedAttendance, inviteBudgetFor, mergedOrder, partyHeadcount, rankedForList, switchLine, totalOf } from "@/lib/guest-list/counting";
import { type Plan, TAG_KINDS, type TagKind, optionLabel, partyTags, tagLabel, tagOptions } from "@/lib/guest-list/model";

import { useFlip } from "@/components/ui/motion";
import { Breakdowns, anyTagged } from "./breakdown";
import { PageHeader, PartyLines, SeatBadge, haptic } from "./ui";

/**
 * The ranking. "Overall" merges every list by seat share and shows a running
 * seat total, so any row answers "how big a venue to invite everyone through here?".
 * The line goes at a number of seats or at a spot in the list (typed, dragged,
 * or picked from a party), and shows how the seats above it split.
 */
export function RankingView({
  plan,
  line,
  onLine,
  view,
  onView,
  onOpen,
  highlightId,
}: {
  plan: Plan;
  line: CutoffLine;
  onLine: (line: CutoffLine) => void;
  /** "overall" or a list id. */
  view: string;
  onView: (view: string) => void;
  onOpen: (partyId: string) => void;
  highlightId: string | null;
}) {
  const order = useMemo(() => mergedOrder(plan), [plan]);
  const [filtering, setFiltering] = useState(false);
  const [filter, setFilter] = useState<{ kind: TagKind; id: string } | null>(null);
  const decline = plan.settings.declinePercent;
  const cut = cutoffAt(order, line, decline);
  const bySeats = line.by === "seats";
  const capacity = Number.parseInt(line.seats, 10);
  const flipKey = order.map((e) => e.party.id).join() + "|" + (cut?.included.length ?? "") + "|" + view + "|" + (filter ? `${filter.kind}:${filter.id}` : "");
  const list = useFlip<HTMLOListElement>(flipKey);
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
  // Rows above the line, of the ones showing.
  const above = cut ? shown.filter((e) => e.position <= cut.included.length).length : 0;
  const seatsText = (n: number) => `${n} ${n === 1 ? "seat" : "seats"}`;
  const all = waitingSeats > 0 ? "Everyone ranked" : "Everyone";
  const cutLabel = !cut
    ? ""
    : bySeats
      ? cut.firstOut
        ? seatsText(capacity)
        : `${all} fits in ${capacity}`
      : `${cut.firstOut ? `Top ${cut.included.length}` : all} · ${seatsText(cut.seatsUsed)}`;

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

  const row = (e: MergedEntry, i: number) => (
    <Row
      key={e.party.id}
      entry={e}
      first={i === 0}
      out={!!cut && e.position > cut.included.length}
      flash={e.party.id === highlightId}
      tags={partyTags(plan, e.party)}
      onOpen={onOpen}
    />
  );

  return (
    <div className="space-y-5">
      <PageHeader title="Who makes the cut" description="Everyone ranked, best first, with a running seat total.">
        {activeView === "overall" && (
          <div className="flex items-center gap-2 text-sm">
            <span className="mr-auto font-medium whitespace-nowrap">Draw the line at</span>
            <Segmented
              aria-label="Set the line by"
              className="h-10 sm:h-9"
              value={line.by}
              onChange={(by) => {
                haptic(5);
                onLine(switchLine(order, line, by, decline));
              }}
              options={[
                { value: "seats", label: "Seats", title: "A number of seats" },
                { value: "spot", label: "Spot", title: "A spot in the list" },
              ]}
            />
            <Input
              className="w-18 shrink-0 text-right tabular-nums"
              inputMode="numeric"
              enterKeyHint="done"
              value={line[line.by]}
              placeholder={bySeats ? "120" : String(order.length)}
              aria-label={bySeats ? "Venue seats" : `How many parties make the cut, out of ${order.length}`}
              onChange={(e) => {
                const typed = e.target.value.replace(/\D/g, "").slice(0, 5);
                onLine({ ...line, [line.by]: !bySeats && Number(typed) > order.length ? String(order.length) : typed });
              }}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
            />
          </div>
        )}
      </PageHeader>

      {multi && (
        <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
          <Segmented
            aria-label="Which list"
            value={activeView}
            onChange={onView}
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
              {bySeats && decline > 0 && `At ${decline}% declines you can invite ${inviteBudgetFor(capacity, decline)} for ${capacity} seats. `}
              <span className="font-medium text-foreground">
                {cut.included.length} of {order.length} parties
              </span>{" "}
              make the cut · {seatsText(cut.seatsUsed)}{cut.seatsLeft > 0 && cut.firstOut ? `, ${cut.seatsLeft} spare` : ""}
              {!bySeats && decline > 0 && `, about ${expectedAttendance(cut.seatsUsed, decline)} attend at ${decline}% declines`}
            </p>
          )}
          <Card className="overflow-hidden p-0">
            <ol ref={list} className="[overflow-anchor:none]">
              {shown.slice(0, above).map(row)}
              {/* One keyed element that moves between the rows, so dragging it never recreates it. */}
              {cut && shown.length > 0 && (
                <CutLine
                  key="cut"
                  label={cutLabel}
                  plan={plan}
                  included={cut.included}
                  rows={list}
                  above={above}
                  count={shown.length}
                  onMove={(n) => onLine({ ...line, by: "spot", spot: String(shown[n - 1].position) })}
                />
              )}
              {shown.slice(above).map((e, i) => row(e, above + i))}
              {shown.length === 0 && <li className="p-6 text-center text-sm text-muted-foreground">No one ranked has this tag.</li>}
            </ol>
          </Card>
        </>
      ) : (
        <ListRanking plan={plan} listId={activeView} order={order} onOpen={onOpen} />
      )}
    </div>
  );
}

/** How close to the edge of the screen a drag starts scrolling the page, in px. */
const EDGE = 110;

/**
 * Lets the line be dragged by its handle, or moved with the arrow keys. Works
 * from row heights alone, so the line's own height never makes it jitter, and
 * scrolls the page when held near the top or bottom.
 */
function useLineDrag({ rows, above, count, onMove }: { rows: RefObject<HTMLOListElement | null>; above: number; count: number; onMove: (n: number) => void }) {
  const [dragging, setDragging] = useState(false);
  const handle = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef({ above, onMove });
  useEffect(() => {
    latest.current = { above, onMove };
  });
  useEffect(() => () => stop.current?.(), []);

  // Moving the line down the list takes it out of the page for a moment, which drops focus.
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    handle.current?.focus({ preventScroll: true });
    handle.current?.scrollIntoView({ block: "nearest" });
  }, [above]);

  const start = (e: React.PointerEvent) => {
    const root = rows.current;
    if (!root || e.button !== 0 || stop.current) return;
    /** Where the line would sit after each row: tops[n] is below n rows. */
    const tops = () => {
      const out = [0];
      root.querySelectorAll<HTMLElement>('[data-flip]:not([data-flip="cut"])').forEach((el) => out.push(out[out.length - 1] + el.offsetHeight));
      return out;
    };
    const startY = e.clientY;
    const grab = startY - root.getBoundingClientRect().top - tops()[above];
    let y = startY;
    let at = above;
    let moved = false;
    let frame = 0;

    const follow = () => {
      const want = y - grab - root.getBoundingClientRect().top;
      const t = tops();
      let n = 1;
      for (let i = 2; i < t.length; i++) if (Math.abs(t[i] - want) < Math.abs(t[n] - want)) n = i;
      if (n === at) return;
      at = n;
      haptic(4);
      latest.current.onMove(n);
    };
    const tick = () => {
      const up = EDGE - y;
      const down = y - (window.innerHeight - EDGE);
      const by = up > 0 ? -up : down > 0 ? down : 0;
      if (by !== 0) {
        window.scrollBy(0, Math.max(-16, Math.min(16, by / 6)));
        follow();
      }
      frame = requestAnimationFrame(tick);
    };
    const onPointer = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      y = ev.clientY;
      if (!moved) {
        if (Math.abs(y - startY) < 4) return;
        moved = true;
        setDragging(true);
        frame = requestAnimationFrame(tick);
      }
      follow();
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId === e.pointerId) stop.current?.();
    };
    // Captured on the list, not the handle: the handle moves in the page as the line does.
    root.setPointerCapture(e.pointerId);
    root.addEventListener("pointermove", onPointer);
    root.addEventListener("pointerup", end);
    root.addEventListener("pointercancel", end);
    root.addEventListener("lostpointercapture", end);
    stop.current = () => {
      stop.current = null;
      cancelAnimationFrame(frame);
      root.removeEventListener("pointermove", onPointer);
      root.removeEventListener("pointerup", end);
      root.removeEventListener("pointercancel", end);
      root.removeEventListener("lostpointercapture", end);
      setDragging(false);
    };
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const to = { ArrowUp: above - 1, ArrowDown: above + 1, Home: 1, End: count }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const n = Math.min(count, Math.max(1, to));
    if (n === above) return;
    refocus.current = true;
    onMove(n);
  };

  return { dragging, handle, start, onKeyDown };
}

/**
 * The line itself, with how the seats above it split by list and tag. The
 * split always covers everyone above the line, even while filtering.
 */
function CutLine({
  label,
  plan,
  included,
  rows,
  above,
  count,
  onMove,
}: {
  label: string;
  plan: Plan;
  included: MergedEntry[];
  rows: RefObject<HTMLOListElement | null>;
  /** Rows showing above the line, and in all. */
  above: number;
  count: number;
  /** Puts the line below the nth row showing. */
  onMove: (n: number) => void;
}) {
  const seats = totalOf(included).seats;
  const splits = seats > 0 && (plan.lists.length > 1 || anyTagged(included, "whose") || anyTagged(included, "relation"));
  const { dragging, handle, start, onKeyDown } = useLineDrag({ rows, above, count, onMove });
  return (
    <li data-flip="cut" className={cn("relative z-10 border-t border-brand/40 bg-card transition-shadow duration-200", dragging && "shadow-lg")}>
      <div className="flex items-center gap-2 bg-brand-soft px-4 sm:px-5">
        <span className="h-px flex-1 bg-brand/50" aria-hidden />
        <button
          ref={handle}
          type="button"
          role="slider"
          aria-orientation="vertical"
          aria-label="Cutoff line"
          aria-valuemin={1}
          aria-valuemax={count}
          aria-valuenow={above}
          aria-valuetext={label}
          title="Drag to move the line"
          onPointerDown={start}
          onKeyDown={onKeyDown}
          className={cn(
            "relative my-1 inline-flex h-8 touch-none items-center gap-1.5 rounded-full px-3 text-xs font-medium text-brand tabular-nums outline-none select-none",
            "transition-[background-color,box-shadow,transform] duration-150 after:absolute after:-inset-x-2 after:-inset-y-1.5 after:content-[''] hover:bg-brand/10 focus-visible:ring-[3px] focus-visible:ring-brand/40",
            dragging ? "scale-105 cursor-grabbing bg-background shadow-sm hover:bg-background" : "cursor-grab active:scale-95 active:bg-brand/15",
          )}
        >
          <GripHorizontal className="size-4 opacity-70" aria-hidden />
          Cutoff · {label}
        </button>
        <span className="h-px flex-1 bg-brand/50" aria-hidden />
      </div>
      {splits && (
        <div className="px-4 py-4 sm:px-5">
          <p className="text-sm font-medium tabular-nums">
            Who fills the {seats} {seats === 1 ? "seat" : "seats"} above the line
          </p>
          <Breakdowns compact entries={included} lists={plan.lists} settings={plan.settings} className="mt-3 sm:auto-cols-fr sm:grid-flow-col sm:gap-8" />
        </div>
      )}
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
  tags,
  onOpen,
}: {
  entry: MergedEntry;
  first: boolean;
  out: boolean;
  flash: boolean;
  tags: string[];
  onOpen: (id: string) => void;
}) {
  const { party } = entry;
  return (
    <li data-flip={party.id} className={cn("bg-card", !first && "border-t")}>
      <button onClick={() => onOpen(party.id)} className={cn(rowBtn, out && "opacity-45", flash && "animate-flash")}>
        <span className={posCls}>{entry.position}</span>
        <PartyLines name={party.name} detail={guestSummary(party.guests)} tags={tags} />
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
              <PartyLines name={p.name} detail={`#${pos.get(p.id)} overall`} tags={partyTags(plan, p, { list: false })} />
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
