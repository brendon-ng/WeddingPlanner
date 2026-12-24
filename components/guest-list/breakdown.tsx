"use client";

import { type BreakdownRow, type CountedParty, breakdownBy, breakdownByList } from "@/lib/guest-list/counting";
import { type GuestListBucket, type Settings, TAG_KINDS, type TagKind, tagOptions } from "@/lib/guest-list/model";
import { cn } from "@/lib/utils";

/** A choice keeps its color wherever it appears: its slot in the choice list, never its size. */
function colorFor(choices: { id: string }[], id: string | null): string {
  const i = choices.findIndex((c) => c.id === id);
  return i >= 0 && i < 8 ? `var(--series-${i + 1})` : "var(--series-none)";
}

const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

/** Whether any of these parties has this tag set, so an unused tag shows nothing. */
export function anyTagged(entries: CountedParty[], kind: TagKind): boolean {
  return entries.some((e) => (kind === "whose" ? e.party.whose : e.party.relation));
}

type Group = { key: string; title: string; choices: { id: string }[]; rows: (entries: CountedParty[]) => BreakdownRow[] };

/**
 * Seats by whose guest and by relationship (and by list, given `lists`) for a
 * set of parties. Each gets a thin segmented bar; the rows below it are its
 * legend and its numbers, so nothing relies on color alone.
 */
export function Breakdowns({
  entries,
  settings,
  lists,
  compact = false,
  showParties = false,
  stableFrom,
  className,
}: {
  entries: CountedParty[];
  settings: Settings;
  /** Also break down by list, when there is more than one. */
  lists?: GuestListBucket[];
  compact?: boolean;
  /** Show how many parties each row has next to its seats. */
  showParties?: boolean;
  /** Keep a row for every choice used anywhere in these (at 0%), so changing which parties count never adds or drops rows. */
  stableFrom?: CountedParty[];
  className?: string;
}) {
  const groups: Group[] = TAG_KINDS.filter((k) => anyTagged(stableFrom ?? entries, k.kind)).map((k) => ({
    key: k.kind,
    title: k.label,
    choices: tagOptions(settings, k.kind),
    rows: (e) => breakdownBy(e, settings, k.kind),
  }));
  if (lists && lists.length > 1) groups.unshift({ key: "list", title: "List", choices: lists, rows: (e) => breakdownByList(e, lists) });
  if (groups.length === 0) return null;
  return (
    <div className={cn("grid gap-5", !compact && groups.length > 1 && "sm:grid-cols-2 sm:gap-8", !compact && groups.length > 2 && "lg:grid-cols-3", className)}>
      {groups.map((g) => (
        <Breakdown key={g.key} title={g.title} choices={g.choices} rows={rowsFor(g, entries, stableFrom)} compact={compact} showParties={showParties} />
      ))}
    </div>
  );
}

function rowsFor(g: Group, entries: CountedParty[], stableFrom: CountedParty[] | undefined): BreakdownRow[] {
  const rows = g.rows(entries);
  if (!stableFrom) return rows;
  const have = new Map(rows.map((r) => [r.id, r]));
  return g.rows(stableFrom).map((r) => have.get(r.id) ?? { ...r, seats: 0, parties: 0 });
}

function Breakdown({ title, choices, rows, compact, showParties }: { title: string; choices: { id: string }[]; rows: BreakdownRow[]; compact: boolean; showParties: boolean }) {
  const total = rows.reduce((n, r) => n + r.seats, 0);
  const summary = rows.map((r) => `${r.label} ${pct(r.seats, total)}%`).join(", ");
  return (
    <div className="min-w-0">
      <p className="flex text-xs font-medium text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {showParties && (
          <span className="flex shrink-0 font-normal" aria-hidden>
            <span className="w-14 text-right">Parties</span>
            <span className="w-12 text-right">Seats</span>
            <span className="w-12" />
          </span>
        )}
      </p>
      <div className="mt-2 flex h-2 gap-0.5" role="img" aria-label={`${title}: ${summary}`}>
        {rows.map((r) => (
          <span
            key={r.id ?? "none"}
            title={`${r.label}: ${r.seats} ${r.seats === 1 ? "seat" : "seats"}, ${pct(r.seats, total)}%`}
            className={cn("h-full rounded-full transition-[flex-grow] duration-500 ease-spring", r.seats > 0 && "min-w-1")}
            style={{ flexGrow: r.seats, flexBasis: 0, background: colorFor(choices, r.id) }}
          />
        ))}
      </div>
      {compact ? (
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {rows.map((r) => (
            <li key={r.id ?? "none"} className="flex min-w-0 items-center gap-1.5">
              <Dot color={colorFor(choices, r.id)} />
              <span className="truncate">{r.label}</span>
              <span className="font-medium text-foreground tabular-nums">{pct(r.seats, total)}%</span>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="mt-3 space-y-1.5 text-sm">
          {rows.map((r) => (
            <li key={r.id ?? "none"} className="flex items-center">
              <Dot color={colorFor(choices, r.id)} />
              <span className={cn("ml-2 min-w-0 flex-1 truncate", !r.id && "text-muted-foreground")}>{r.label}</span>
              {showParties && (
                <span className="w-10 shrink-0 text-right text-muted-foreground tabular-nums">
                  {r.parties}
                  <span className="sr-only"> {r.parties === 1 ? "party" : "parties"},</span>
                </span>
              )}
              <span className={cn("shrink-0 text-right text-muted-foreground tabular-nums", showParties ? "w-12" : "pl-2")}>
                {r.seats}
                <span className="sr-only"> {r.seats === 1 ? "seat" : "seats"},</span>
              </span>
              <span className="w-12 shrink-0 text-right font-medium tabular-nums">{pct(r.seats, total)}%</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Dot({ color }: { color: string }) {
  return <span className="size-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />;
}
