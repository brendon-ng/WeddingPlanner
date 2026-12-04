import { type GuestListBucket, type Party, type Plan, type Settings, type Tier, rankKey, repairRanks } from "./model";

/** Pure plan updates. Each returns a new Plan; callers stamp `updatedAt`. */

function withoutFromRanks(plan: Plan, id: string): Record<string, string[]> {
  const ranks: Record<string, string[]> = {};
  for (const [key, ids] of Object.entries(plan.ranks)) ranks[key] = ids.filter((x) => x !== id);
  return ranks;
}

export function addParty(plan: Plan, party: Party): Plan {
  return { ...plan, parties: [...plan.parties, { ...party, tier: null }] };
}

export function updateParty(plan: Plan, id: string, patch: Partial<Omit<Party, "id">>): Plan {
  const old = plan.parties.find((p) => p.id === id);
  if (!old) return plan;
  const movedList = patch.listId !== undefined && patch.listId !== old.listId;
  const parties = plan.parties.map((p) => (p.id === id ? { ...p, ...patch, ...(movedList ? { tier: null } : {}) } : p));
  // A party that moves to another list has to be placed again within that list.
  return movedList ? { ...plan, parties, ranks: withoutFromRanks(plan, id) } : { ...plan, parties };
}

export function deleteParty(plan: Plan, id: string): Plan {
  return { ...plan, parties: plan.parties.filter((p) => p.id !== id), ranks: withoutFromRanks(plan, id) };
}

/** Puts a party at `index` within its list's `tier` ranking. */
export function placeParty(plan: Plan, id: string, tier: Tier, index: number): Plan {
  const party = plan.parties.find((p) => p.id === id);
  if (!party) return plan;
  const ranks = withoutFromRanks(plan, id);
  const key = rankKey(party.listId, tier);
  const arr = [...(ranks[key] ?? [])];
  arr.splice(Math.max(0, Math.min(index, arr.length)), 0, id);
  ranks[key] = arr;
  return { ...plan, ranks, parties: plan.parties.map((p) => (p.id === id ? { ...p, tier } : p)) };
}

export function unrankParty(plan: Plan, id: string): Plan {
  return {
    ...plan,
    ranks: withoutFromRanks(plan, id),
    parties: plan.parties.map((p) => (p.id === id ? { ...p, tier: null } : p)),
  };
}

export function unrankAll(plan: Plan): Plan {
  return { ...plan, ranks: {}, parties: plan.parties.map((p) => ({ ...p, tier: null })) };
}

/**
 * Moves a ranked party one place up (-1) or down (+1) within its list. At the
 * edge of a tier it crosses into the neighbouring tier.
 */
export function nudgeParty(plan: Plan, id: string, delta: -1 | 1): Plan {
  const party = plan.parties.find((p) => p.id === id);
  if (!party || party.tier === null) return plan;
  const arr = plan.ranks[rankKey(party.listId, party.tier)] ?? [];
  const i = arr.indexOf(id);
  const j = i + delta;
  if (j >= 0 && j < arr.length) {
    const next = [...arr];
    [next[i], next[j]] = [next[j], next[i]];
    return { ...plan, ranks: { ...plan.ranks, [rankKey(party.listId, party.tier)]: next } };
  }
  const tier = party.tier + delta;
  if (tier < 1 || tier > 3) return plan;
  const target = plan.ranks[rankKey(party.listId, tier as Tier)] ?? [];
  return placeParty(plan, id, tier as Tier, delta < 0 ? target.length : 0);
}

/** Replaces the lists. Parties on a removed list move to the first list, unranked. */
export function setLists(plan: Plan, lists: GuestListBucket[]): Plan {
  if (lists.length === 0) return plan;
  const ids = new Set(lists.map((l) => l.id));
  const parties = plan.parties.map((p) => (ids.has(p.listId) ? p : { ...p, listId: lists[0].id, tier: null }));
  return repairRanks({ ...plan, lists, parties });
}

export function updateSettings(plan: Plan, patch: Partial<Settings>): Plan {
  return { ...plan, settings: { ...plan.settings, ...patch } };
}
