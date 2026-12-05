"use client";

import { type BreakdownRow, type Headcount, breakdownBy } from "@/lib/guest-list/counting";
import { type Party, type Settings, TAG_KINDS, type TagKind, tagOptions } from "@/lib/guest-list/model";
import { cn } from "@/lib/utils";

type Entry = { party: Party; headcount: Headcount };

/** A tag choice keeps its color wherever it appears: its slot in the choice list, never its size. */
function colorFor(s: Settings, kind: TagKind, id: string | null): string {
  if (!id) return "var(--series-none)";
  const i = tagOptions(s, kind).findIndex((o) => o.id === id);
  return i >= 0 && i < 8 ? `var(--series-${i + 1})` : "var(--series-none)";
}

const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

/** Whether any of these parties has this tag set, so an unused tag shows nothing. */
export function anyTagged(entries: Entry[], kind: TagKind): boolean {
  return entries.some((e) => (kind === "whose" ? e.party.whose : e.party.relation));
}

/**
 * Seats by whose guest and by relationship, for everyone above a line. Each
 * tag gets a thin segmented bar; the rows below it are its legend and its
 * numbers, so nothing relies on color alone.
 */
export function Breakdowns({
  entries,
  settings,
  compact = false,
  stableFrom,
  className,
}: {
  entries: Entry[];
  settings: Settings;
  compact?: boolean;
  /** Keep a row for every choice used anywhere in these (at 0%), so dragging a line never adds or drops rows. */
  stableFrom?: Entry[];
  className?: string;
}) {
  const kinds = TAG_KINDS.filter((k) => anyTagged(stableFrom ?? entries, k.kind));
  if (kinds.length === 0) return null;
  return (
    <div className={cn("grid gap-5", !compact && kinds.length > 1 && "sm:grid-cols-2 sm:gap-8", className)}>
      {kinds.map((k) => (
        <Breakdown key={k.kind} title={k.label} kind={k.kind} rows={rowsFor(entries, stableFrom, settings, k.kind)} settings={settings} compact={compact} />
      ))}
    </div>
  );
}

function rowsFor(entries: Entry[], stableFrom: Entry[] | undefined, s: Settings, kind: TagKind): BreakdownRow[] {
  const rows = breakdownBy(entries, s, kind);
  if (!stableFrom) return rows;
  const have = new Map(rows.map((r) => [r.id, r]));
  return breakdownBy(stableFrom, s, kind).map((r) => have.get(r.id) ?? { ...r, seats: 0, parties: 0 });
}

function Breakdown({ title, kind, rows, settings, compact }: { title: string; kind: TagKind; rows: BreakdownRow[]; settings: Settings; compact: boolean }) {
  const total = rows.reduce((n, r) => n + r.seats, 0);
  const summary = rows.map((r) => `${r.label} ${pct(r.seats, total)}%`).join(", ");
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <div className="mt-2 flex h-2 gap-0.5" role="img" aria-label={`${title}: ${summary}`}>
        {rows.map((r) => (
          <span
            key={r.id ?? "none"}
            title={`${r.label}: ${r.seats} ${r.seats === 1 ? "seat" : "seats"}, ${pct(r.seats, total)}%`}
            className="h-full min-w-1 rounded-full transition-[flex-grow] duration-500 ease-spring"
            style={{ flexGrow: r.seats, flexBasis: 0, background: colorFor(settings, kind, r.id) }}
          />
        ))}
      </div>
      {compact ? (
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {rows.map((r) => (
            <li key={r.id ?? "none"} className="flex min-w-0 items-center gap-1.5">
              <Dot color={colorFor(settings, kind, r.id)} />
              <span className="truncate">{r.label}</span>
              <span className="font-medium text-foreground tabular-nums">{pct(r.seats, total)}%</span>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="mt-3 space-y-1.5 text-sm">
          {rows.map((r) => (
            <li key={r.id ?? "none"} className="flex items-center gap-2">
              <Dot color={colorFor(settings, kind, r.id)} />
              <span className={cn("min-w-0 flex-1 truncate", !r.id && "text-muted-foreground")}>{r.label}</span>
              <span className="text-muted-foreground tabular-nums">{r.seats}</span>
              <span className="w-10 text-right font-medium tabular-nums">{pct(r.seats, total)}%</span>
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
