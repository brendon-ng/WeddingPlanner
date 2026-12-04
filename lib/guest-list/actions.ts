import { type GuestListBucket, type Party, type Plan, type Settings, repairRanks } from "./model";

/** Pure plan updates. Each returns a new Plan; the store stamps `updatedAt`. */

function withoutFromRanks(plan: Plan, id: string): Record<string, string[]> {
  const ranks: Record<string, string[]> = {};
  for (const [key, ids] of Object.entries(plan.ranks)) ranks[key] = ids.filter((x) => x !== id);
  return ranks;
}

/** Adds a party, unplaced. */
export function addParty(plan: Plan, party: Party): Plan {
  return { ...plan, parties: [...plan.parties, party] };
}

export function updateParty(plan: Plan, id: string, patch: Partial<Omit<Party, "id">>): Plan {
  const old = plan.parties.find((p) => p.id === id);
  if (!old) return plan;
  const movedList = patch.listId !== undefined && patch.listId !== old.listId;
  const parties = plan.parties.map((p) => (p.id === id ? { ...p, ...patch } : p));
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

/** Replaces the lists. Parties on a removed list move to the first list, unplaced. */
export function setLists(plan: Plan, lists: GuestListBucket[]): Plan {
  if (lists.length === 0) return plan;
  const ids = new Set(lists.map((l) => l.id));
  const parties = plan.parties.map((p) => (ids.has(p.listId) ? p : { ...p, listId: lists[0].id }));
  return repairRanks({ ...plan, lists, parties });
}

export function updateSettings(plan: Plan, patch: Partial<Settings>): Plan {
  return { ...plan, settings: { ...plan.settings, ...patch } };
}
