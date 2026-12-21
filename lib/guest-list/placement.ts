/**
 * Finds a party's place in a list's ranking by asking "if only one could
 * come, who?" against the middle of the remaining range, halving it each time
 * (binary insertion). Placing among n parties takes about log2(n) answers.
 *
 * An optional starting hint only picks the first party to compare with. It
 * never narrows the range up front, so a wrong guess costs at most one extra
 * question and can't trap a party in the wrong part of the list.
 *
 * Orders the couple already decided (a list's old ranking, kept when lists
 * are combined) can narrow the starting range: that's their own earlier
 * answers, not a guess.
 *
 * Skip swaps the current opponent for the nearest other party still in the
 * range, without narrowing it, so the party still lands exactly where the
 * answers put it.
 */
export type Placement = {
  partyId: string;
  /** Snapshot of the list's ranked ids (best first, without this party) when placement started. */
  ranked: string[];
  /** The party belongs somewhere in ranked[lo..hi] (insertion index range). */
  lo: number;
  hi: number;
  /** Index to compare with first, from the hint; null for the plain middle. */
  firstPivot: number | null;
  /** Parties passed on with Skip during this placement; they're only asked again if no one else is left. */
  skipped: string[];
  /** State before each answer or skip, for undo. */
  history: PlacementStep[];
};

export type PlacementStep = { lo: number; hi: number; skipped: string[]; kind: "answer" | "skip" };
/** Where a new party roughly lands, as a fraction from the top (0) to the bottom (1). */
export type StartHint = "top" | "middle" | "bottom" | "unsure";

export const START_HINTS: { value: StartHint; label: string; fraction: number | null }[] = [
  { value: "top", label: "Near the top", fraction: 0.15 },
  { value: "middle", label: "Somewhere in the middle", fraction: 0.5 },
  { value: "bottom", label: "Near the bottom", fraction: 0.85 },
  { value: "unsure", label: "Not sure", fraction: null },
];

export function startPlacement(
  partyId: string,
  ranked: string[],
  hint: StartHint = "unsure",
  bounds?: (others: string[]) => { lo: number; hi: number },
): Placement {
  const others = ranked.filter((id) => id !== partyId);
  const { lo, hi } = bounds?.(others) ?? { lo: 0, hi: others.length };
  const fraction = START_HINTS.find((h) => h.value === hint)?.fraction ?? null;
  const firstPivot = fraction === null || hi <= lo ? null : Math.min(hi - 1, Math.max(lo, lo + Math.round(fraction * (hi - lo - 1))));
  return { partyId, ranked: others, lo, hi, firstPivot, skipped: [], history: [] };
}

export function isDone(p: Placement): boolean {
  return p.lo >= p.hi;
}

/** Questions answered so far (skips don't count). */
export function answered(p: Placement): number {
  return p.history.filter((s) => s.kind === "answer").length;
}

/** Where binary insertion wants to compare: the hint first, then the middle of the range. */
function idealIndex(p: Placement): number {
  if (answered(p) === 0 && p.firstPivot !== null) return Math.min(p.hi - 1, Math.max(p.lo, p.firstPivot));
  return Math.floor((p.lo + p.hi) / 2);
}

/**
 * Indexes in the range, nearest the ideal pivot first. Any party in the range
 * is a valid comparison; one off the middle just halves the range a little
 * less evenly.
 */
function candidates(p: Placement): number[] {
  const ideal = idealIndex(p);
  const out = [ideal];
  for (let d = 1; out.length < p.hi - p.lo; d++) {
    if (ideal + d < p.hi) out.push(ideal + d);
    if (ideal - d >= p.lo) out.push(ideal - d);
  }
  return out;
}

/** The ranked index to compare against next: the nearest one to the ideal pivot that wasn't skipped. */
export function opponentIndex(p: Placement): number {
  const skipped = new Set(p.skipped);
  const all = candidates(p);
  // If everyone left in the range was skipped, the middle one has to be asked after all.
  return all.find((i) => !skipped.has(p.ranked[i])) ?? all[0];
}

export function opponentId(p: Placement): string | null {
  return isDone(p) ? null : p.ranked[opponentIndex(p)];
}

/** True when the current opponent was skipped before and no one else is left to ask instead. */
export function isRevisit(p: Placement): boolean {
  const id = opponentId(p);
  return id !== null && p.skipped.includes(id);
}

/** Whether Skip can offer someone else: another party in the range that wasn't skipped. */
export function canSkip(p: Placement): boolean {
  if (isDone(p)) return false;
  const current = opponentIndex(p);
  const skipped = new Set(p.skipped);
  return candidates(p).some((i) => i !== current && !skipped.has(p.ranked[i]));
}

/** Questions left in the worst case, if nothing else is skipped. */
export function questionsLeft(p: Placement): number {
  if (isDone(p)) return 0;
  const pivot = opponentIndex(p);
  const bigger = Math.max(pivot - p.lo, p.hi - pivot - 1);
  return 1 + (bigger <= 0 ? 0 : Math.ceil(Math.log2(bigger + 1)));
}

export type Answer = "new" | "existing" | "tie";

function step(p: Placement, kind: PlacementStep["kind"]): PlacementStep[] {
  return [...p.history, { lo: p.lo, hi: p.hi, skipped: p.skipped, kind }];
}

export function answer(p: Placement, a: Answer): Placement {
  const mid = opponentIndex(p);
  const history = step(p, "answer");
  if (a === "new") return { ...p, hi: mid, history };
  if (a === "existing") return { ...p, lo: mid + 1, history };
  // Too close to call: settle right below the one it was compared with.
  return { ...p, lo: mid + 1, hi: mid + 1, history };
}

/**
 * Passes on the current opponent (can't decide, don't know them well) and
 * asks about the nearest other party in the range instead. The range doesn't
 * change, so a skip never moves the party; it may cost one extra question.
 */
export function skip(p: Placement): Placement {
  if (!canSkip(p)) return p;
  const id = p.ranked[opponentIndex(p)];
  return { ...p, skipped: [...p.skipped, id], history: step(p, "skip") };
}

/** Takes back the last answer or skip. */
export function undo(p: Placement): Placement {
  const last = p.history[p.history.length - 1];
  if (!last) return p;
  return { ...p, lo: last.lo, hi: last.hi, skipped: last.skipped, history: p.history.slice(0, -1) };
}

/** Final insertion index into the snapshot (once `isDone`). */
export function insertionIndex(p: Placement): number {
  return p.lo;
}
