import { type Guest, type Party, type Plan, type Settings, type TagKind, optionLabel, rankedIds, tagOptions } from "./model";

/** Whether this guest is invited at all under the current kids and plus-one rules. */
export function isInvited(guest: Guest, s: Settings): boolean {
  if (guest.plusOne && !s.plusOnes) return false;
  if (s.kids === "adults-only" && guest.age !== "adult") return false;
  if (s.kids === "no-young-kids" && (guest.age === "child" || guest.age === "infant")) return false;
  return true;
}

/** Whether an invited guest needs a seat (counts toward venue capacity). */
export function takesSeat(guest: Guest, s: Settings): boolean {
  if (!isInvited(guest, s)) return false;
  return guest.age !== "infant" || s.infantsTakeSeat;
}

export type Headcount = { seats: number; adults: number; teens: number; children: number; infants: number };

export const ZERO: Headcount = { seats: 0, adults: 0, teens: 0, children: 0, infants: 0 };

export function partyHeadcount(party: Party, s: Settings): Headcount {
  const h = { ...ZERO };
  for (const g of party.guests) {
    if (!isInvited(g, s)) continue;
    if (takesSeat(g, s)) h.seats++;
    if (g.age === "adult") h.adults++;
    else if (g.age === "teen") h.teens++;
    else if (g.age === "child") h.children++;
    else h.infants++;
  }
  return h;
}

export function addHeadcount(a: Headcount, b: Headcount): Headcount {
  return {
    seats: a.seats + b.seats,
    adults: a.adults + b.adults,
    teens: a.teens + b.teens,
    children: a.children + b.children,
    infants: a.infants + b.infants,
  };
}

/** Plain size of a party for comparisons: everyone named, regardless of policy. */
export function partySize(party: Party): number {
  return party.guests.length;
}

/** Ranked parties on one list, best first. */
export function rankedForList(plan: Plan, listId: string): Party[] {
  const byId = new Map(plan.parties.map((p) => [p.id, p]));
  return (plan.ranks[listId] ?? []).flatMap((id) => byId.get(id) ?? []);
}

export function unrankedParties(plan: Plan): Party[] {
  const ranked = rankedIds(plan);
  return plan.parties.filter((p) => !ranked.has(p.id));
}

export type CountedParty = { party: Party; headcount: Headcount };

/** Every party, ranked or not, with its headcount, plus the same split into the two groups. */
export function everyone(plan: Plan): { all: CountedParty[]; ranked: CountedParty[]; unranked: CountedParty[] } {
  const placed = rankedIds(plan);
  const all = plan.parties.map((party) => ({ party, headcount: partyHeadcount(party, plan.settings) }));
  return { all, ranked: all.filter((e) => placed.has(e.party.id)), unranked: all.filter((e) => !placed.has(e.party.id)) };
}

export function totalOf(entries: CountedParty[]): Headcount {
  return entries.reduce((sum, e) => addHeadcount(sum, e.headcount), ZERO);
}

/** Normalised seat shares per list (sum to 1). A single list gets 1. */
export function normalisedShares(plan: Plan): Map<string, number> {
  const total = plan.lists.reduce((sum, l) => sum + Math.max(0, l.share), 0);
  const map = new Map<string, number>();
  for (const l of plan.lists) {
    map.set(l.id, total > 0 ? Math.max(0, l.share) / total : 1 / plan.lists.length);
  }
  return map;
}

export type MergedEntry = {
  party: Party;
  /** 1-based overall position. */
  position: number;
  /** 1-based position within its own list. */
  listPosition: number;
  headcount: Headcount;
  /** Running total through and including this party. */
  cumulative: Headcount;
};

/**
 * One overall order across every list. With one list it is just that list's
 * ranking. With several, each next seat goes to the list furthest below its
 * share (seats taken / share), and that list contributes its best remaining
 * party. This is how per-partner or family/friends quotas turn into one line
 * you can draw for any venue size.
 */
export function mergedOrder(plan: Plan): MergedEntry[] {
  const s = plan.settings;
  const shares = normalisedShares(plan);
  const queues = plan.lists.map((l) => ({ id: l.id, parties: rankedForList(plan, l.id), next: 0, seats: 0 }));
  const out: MergedEntry[] = [];
  let cumulative = { ...ZERO };
  for (;;) {
    let pick: (typeof queues)[number] | null = null;
    let best = Infinity;
    for (const q of queues) {
      if (q.next >= q.parties.length) continue;
      const share = shares.get(q.id) ?? 0;
      // Lists with no share go last, in list order.
      const need = share > 0 ? q.seats / share : Number.MAX_SAFE_INTEGER + q.seats;
      if (need < best) {
        best = need;
        pick = q;
      }
    }
    if (!pick) break;
    const party = pick.parties[pick.next++];
    const headcount = partyHeadcount(party, s);
    // Count at least one seat so a party of only uncounted guests still advances its list.
    pick.seats += Math.max(1, headcount.seats);
    cumulative = addHeadcount(cumulative, headcount);
    out.push({ party, position: out.length + 1, listPosition: pick.next, headcount, cumulative });
  }
  return out;
}

export type CutoffResult = {
  capacity: number;
  /** Invites you can send for this capacity once expected declines are allowed for. */
  inviteBudget: number;
  included: MergedEntry[];
  lastIn: MergedEntry | null;
  firstOut: MergedEntry | null;
  seatsUsed: number;
  seatsLeft: number;
  /** Parties below the line small enough to fill the leftover seats, in rank order. */
  couldSqueeze: MergedEntry[];
  perList: Map<string, number>;
  headcount: Headcount;
};

/** Seats you can invite for a venue of `capacity` when `declinePercent` say no. */
export function inviteBudgetFor(capacity: number, declinePercent: number): number {
  const rate = Math.min(Math.max(declinePercent, 0), 90) / 100;
  return Math.floor(capacity / (1 - rate));
}

/** Expected attendees for a given number of invited seats. */
export function expectedAttendance(seats: number, declinePercent: number): number {
  const rate = Math.min(Math.max(declinePercent, 0), 90) / 100;
  return Math.round(seats * (1 - rate));
}

/**
 * Venue size → where the line falls. Walks the overall order and stops at the
 * first party that does not fit whole (parties are never split).
 */
export function cutoffFor(order: MergedEntry[], capacity: number, declinePercent: number): CutoffResult {
  const budget = inviteBudgetFor(capacity, declinePercent);
  let i = 0;
  while (i < order.length && order[i].cumulative.seats <= budget) i++;
  const included = order.slice(0, i);
  const seatsUsed = included.length ? included[included.length - 1].cumulative.seats : 0;
  const seatsLeft = budget - seatsUsed;
  const couldSqueeze: MergedEntry[] = [];
  let left = seatsLeft;
  for (const e of order.slice(i + 1)) {
    if (left <= 0) break;
    if (e.headcount.seats > 0 && e.headcount.seats <= left) {
      couldSqueeze.push(e);
      left -= e.headcount.seats;
    }
  }
  const perList = new Map<string, number>();
  for (const e of included) perList.set(e.party.listId, (perList.get(e.party.listId) ?? 0) + e.headcount.seats);
  return {
    capacity,
    inviteBudget: budget,
    included,
    lastIn: included[included.length - 1] ?? null,
    firstOut: order[i] ?? null,
    seatsUsed,
    seatsLeft,
    couldSqueeze,
    perList,
    headcount: included.length ? included[included.length - 1].cumulative : { ...ZERO },
  };
}

/** Smallest venue whose invites cover `seats`: the reverse of `inviteBudgetFor`. */
export function capacityFor(seats: number, declinePercent: number): number {
  let capacity = expectedAttendance(seats, declinePercent);
  while (inviteBudgetFor(capacity, declinePercent) < seats) capacity++;
  while (capacity > 0 && inviteBudgetFor(capacity - 1, declinePercent) >= seats) capacity--;
  return capacity;
}

/**
 * Where the couple draws the line on the list: at a number of seats, or at a
 * spot (after the top N parties). Both hold what's typed, so a field can be
 * empty, and the one not in use is kept for switching back.
 */
export type CutoffLine = { by: "seats" | "spot"; seats: string; spot: string };

export function defaultLine(plan: Plan): CutoffLine {
  const sizes = plan.settings.venueSizes;
  return { by: "seats", seats: String(sizes[1] ?? sizes[0] ?? ""), spot: "" };
}

export type LineResult = Pick<CutoffResult, "included" | "firstOut" | "seatsUsed" | "seatsLeft">;

/** Who is above the line, or null while its field is empty. A spot past the end means everyone. */
export function cutoffAt(order: MergedEntry[], line: CutoffLine, declinePercent: number): LineResult | null {
  const n = Number.parseInt(line[line.by], 10);
  if (!(n > 0)) return null;
  if (line.by === "seats") return cutoffFor(order, n, declinePercent);
  const included = order.slice(0, n);
  return { included, firstOut: order[n] ?? null, seatsUsed: included[included.length - 1]?.cumulative.seats ?? 0, seatsLeft: 0 };
}

/** Switches how the line is set without moving it. A seat number that still gives the same line is kept. */
export function switchLine(order: MergedEntry[], line: CutoffLine, by: CutoffLine["by"], declinePercent: number): CutoffLine {
  const cut = cutoffAt(order, line, declinePercent);
  if (by === line.by || !cut) return { ...line, by };
  if (by === "spot") return { ...line, by, spot: String(Math.max(1, cut.included.length)) };
  const same = cutoffAt(order, { ...line, by }, declinePercent)?.included.length === cut.included.length;
  return { ...line, by, seats: same ? line.seats : String(capacityFor(cut.seatsUsed, declinePercent)) };
}

/** Cutoff → venue: seats needed to invite everyone through `position` (1-based). */
export function seatsThrough(order: MergedEntry[], position: number): Headcount {
  return order[position - 1]?.cumulative ?? { ...ZERO };
}

export function describeHeadcount(h: Headcount): string {
  const parts = [`${h.adults} adult${h.adults === 1 ? "" : "s"}`];
  if (h.teens) parts.push(`${h.teens} teen${h.teens === 1 ? "" : "s"}`);
  if (h.children) parts.push(`${h.children} child${h.children === 1 ? "" : "ren"}`);
  if (h.infants) parts.push(`${h.infants} infant${h.infants === 1 ? "" : "s"}`);
  return parts.join(", ");
}

export type BreakdownRow = {
  /** Tag option or list id, or null for parties without this tag. */
  id: string | null;
  label: string;
  seats: number;
  parties: number;
};

/**
 * Seats by tag for a set of parties (usually everyone above a line), in the
 * order the choices are listed, with untagged parties last. Rows with no seats
 * are left out.
 */
export function breakdownBy(entries: CountedParty[], s: Settings, kind: TagKind): BreakdownRow[] {
  const options = tagOptions(s, kind).map((o) => ({ id: o.id, label: optionLabel(s, o) }));
  return tally(entries, options, (p) => (kind === "whose" ? p.whose : p.relation));
}

/** Seats by the list each party is on, in list order. Unranked parties already know their list, so they count too. */
export function breakdownByList(entries: CountedParty[], lists: Plan["lists"]): BreakdownRow[] {
  return tally(entries, lists.map((l) => ({ id: l.id, label: l.name })), (p) => p.listId);
}

function tally(entries: CountedParty[], options: { id: string; label: string }[], idOf: (p: Party) => string | undefined): BreakdownRow[] {
  const rows = new Map<string | null, BreakdownRow>();
  for (const o of options) rows.set(o.id, { ...o, seats: 0, parties: 0 });
  const none: BreakdownRow = { id: null, label: "Not set", seats: 0, parties: 0 };
  for (const e of entries) {
    const id = idOf(e.party);
    const row = (id && rows.get(id)) || none;
    row.seats += e.headcount.seats;
    row.parties++;
  }
  return [...rows.values(), none].filter((r) => r.seats > 0);
}
