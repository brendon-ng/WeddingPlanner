import { type GuestListBucket, type Party, type Plan, type Settings, type SplitBy, type TagKind, type TagOption, listIdFor, partnerNames, repairRanks } from "./model";

/** Pure plan updates. Each returns a new Plan; the store stamps `updatedAt`. */

function withoutFromRanks(plan: Plan, id: string): Record<string, string[]> {
  const ranks: Record<string, string[]> = {};
  for (const [key, ids] of Object.entries(plan.ranks)) ranks[key] = ids.filter((x) => x !== id);
  return ranks;
}

/** Adds a party, unplaced. When lists follow a tag, its tag decides its list. */
export function addParty(plan: Plan, party: Party): Plan {
  return { ...plan, parties: [...plan.parties, { ...party, listId: listIdFor(plan, party) }] };
}

export function updateParty(plan: Plan, id: string, patch: Partial<Omit<Party, "id">>): Plan {
  const old = plan.parties.find((p) => p.id === id);
  if (!old) return plan;
  const next = { ...old, ...patch };
  next.listId = listIdFor(plan, next);
  const movedList = next.listId !== old.listId;
  const parties = plan.parties.map((p) => (p.id === id ? next : p));
  // A party that moves to another list has to be placed again within that list.
  return movedList ? { ...plan, parties, ranks: withoutFromRanks(plan, id) } : { ...plan, parties };
}

export function deleteParty(plan: Plan, id: string): Plan {
  return { ...plan, parties: plan.parties.filter((p) => p.id !== id), ranks: withoutFromRanks(plan, id) };
}

/** Puts a party at `index` in its list's ranking (removing it from wherever it was). */
export function placeParty(plan: Plan, id: string, index: number): Plan {
  const party = plan.parties.find((p) => p.id === id);
  if (!party) return plan;
  const ranks = withoutFromRanks(plan, id);
  const arr = [...(ranks[party.listId] ?? [])];
  arr.splice(Math.max(0, Math.min(index, arr.length)), 0, id);
  ranks[party.listId] = arr;
  return { ...plan, ranks };
}

export function unrankAll(plan: Plan): Plan {
  return { ...plan, ranks: Object.fromEntries(plan.lists.map((l) => [l.id, []])) };
}

/** Moves a ranked party one place up (-1) or down (+1) within its list. */
export function nudgeParty(plan: Plan, id: string, delta: -1 | 1): Plan {
  const party = plan.parties.find((p) => p.id === id);
  if (!party) return plan;
  const arr = plan.ranks[party.listId] ?? [];
  const i = arr.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= arr.length) return plan;
  const next = [...arr];
  [next[i], next[j]] = [next[j], next[i]];
  return { ...plan, ranks: { ...plan.ranks, [party.listId]: next } };
}

/**
 * Replaces the lists, and with `splitBy` how parties land on them. Nothing
 * already decided is thrown away:
 *
 * - A new list made of parties from one old list keeps their order as it was,
 *   so splitting a combined list into sides costs no questions.
 * - When a new list draws on several old lists, it keeps the longest of their
 *   orders, and the others wait unplaced as known orders. Placing one of those
 *   parties then only searches between its old neighbours.
 *
 * In custom mode, parties on a removed list move to the first list, unplaced.
 */
export function setLists(plan: Plan, lists: GuestListBucket[], splitBy: SplitBy = plan.settings.splitBy): Plan {
  if (lists.length === 0) return plan;
  const settings = { ...plan.settings, splitBy };
  const shape = { lists, settings };
  const parties = plan.parties.map((p) => ({ ...p, listId: listIdFor(shape, p) }));
  const newList = new Map(parties.map((p) => [p.id, p.listId]));
  const ranks: Record<string, string[]> = {};
  const known = [...(plan.known ?? [])];
  for (const list of lists) {
    // Each old list's order, cut down to the parties now on this list.
    const pieces = Object.values(plan.ranks)
      .map((ids) => ids.filter((id) => newList.get(id) === list.id))
      .filter((ids) => ids.length > 0)
      .sort((a, b) => b.length - a.length);
    ranks[list.id] = pieces[0] ?? [];
    for (const piece of pieces.slice(1)) if (piece.length > 1) known.push(piece);
  }
  return repairRanks({ ...plan, lists, parties, ranks, known, settings });
}

/**
 * Where a party could go on its list given orders already decided: below its
 * nearest ranked known-better party and above its nearest ranked known-worse
 * one. Returns insertion bounds into `ranked`.
 */
export function knownBounds(plan: Plan, partyId: string, ranked: string[]): { lo: number; hi: number } {
  let lo = 0;
  let hi = ranked.length;
  for (const chain of plan.known ?? []) {
    const at = chain.indexOf(partyId);
    if (at < 0) continue;
    for (let i = at - 1; i >= 0; i--) {
      const k = ranked.indexOf(chain[i]);
      if (k >= 0) {
        lo = Math.max(lo, k + 1);
        break;
      }
    }
    for (let i = at + 1; i < chain.length; i++) {
      const k = ranked.indexOf(chain[i]);
      if (k >= 0) {
        hi = Math.min(hi, k);
        break;
      }
    }
  }
  // Orders from different lists could disagree; fall back to the whole list rather than trap a party.
  return lo <= hi ? { lo, hi } : { lo: 0, hi: ranked.length };
}

/**
 * Renames the partners. List names that used the old names ("Alex's side")
 * follow along, so a preset's lists never keep a stale name.
 */
export function setPartners(plan: Plan, partners: [string, string]): Plan {
  const before = partnerNames(plan.settings);
  const settings = { ...plan.settings, partners };
  const after = partnerNames(settings);
  // One pass, so trading the two names doesn't turn both lists into the same one.
  const escape = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const old = new RegExp(`(?:(${escape(before[0])})|${escape(before[1])})(?='s)`, "g");
  const lists = plan.lists.map((l) => {
    const name = l.name.replace(old, (_, first?: string) => (first ? after[0] : after[1]));
    return name === l.name ? l : { ...l, name };
  });
  return { ...plan, settings, lists };
}

/** Replaces the choices for a tag. Parties tagged with a removed choice lose that tag. */
export function setTagOptions(plan: Plan, kind: TagKind, options: TagOption[]): Plan {
  const ids = new Set(options.map((o) => o.id));
  const key = kind === "whose" ? "whose" : "relation";
  const parties = plan.parties.map((p) => {
    const v = p[key];
    if (!v || ids.has(v)) return p;
    const next = { ...p };
    delete next[key];
    return next;
  });
  const lists = plan.lists.map((l) => (l.values && plan.settings.splitBy === kind ? { ...l, values: l.values.filter((v) => ids.has(v)) } : l));
  const settings = { ...plan.settings, [kind === "whose" ? "whose" : "relations"]: options };
  return repairRanks({ ...plan, parties, lists, settings });
}

export function updateSettings(plan: Plan, patch: Partial<Settings>): Plan {
  return { ...plan, settings: { ...plan.settings, ...patch } };
}
