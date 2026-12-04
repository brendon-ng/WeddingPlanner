/**
 * Data model for the guest list ranker.
 *
 * The unit of ranking is a *party*: a group of named guests (and plus-ones) who
 * are invited together and take that many seats. Each party sits on one *list*
 * ("Ours", "Alex's", "Family", ...). Each list keeps one continuous ranking,
 * built only from pairwise comparisons; the overall order merges the lists by
 * their seat shares.
 */

export type AgeClass = "adult" | "teen" | "child" | "infant";

export const AGE_CLASSES: { value: AgeClass; label: string; hint: string }[] = [
  { value: "adult", label: "Adult", hint: "18+" },
  { value: "teen", label: "Teen", hint: "13–17" },
  { value: "child", label: "Child", hint: "2–12" },
  { value: "infant", label: "Infant", hint: "under 2" },
];

export type Guest = {
  id: string;
  name: string;
  age: AgeClass;
  /** An unnamed "plus one" slot. `name` holds a label like "Josephine's plus-one". */
  plusOne: boolean;
};

export type Party = {
  id: string;
  name: string;
  listId: string;
  guests: Guest[];
  note?: string;
};

export type GuestListBucket = {
  id: string;
  name: string;
  /** Relative weight of seats this list gets. Normalised against the other lists. */
  share: number;
};

export type KidsPolicy = "all" | "no-young-kids" | "adults-only";

export type Settings = {
  kids: KidsPolicy;
  /** Whether infants count toward venue capacity (many venues count every head). */
  infantsTakeSeat: boolean;
  plusOnes: boolean;
  /** Percent of invited guests expected to decline, 0–50. */
  declinePercent: number;
  venueSizes: number[];
};

export type Plan = {
  version: 1;
  title: string;
  lists: GuestListBucket[];
  parties: Party[];
  /** Ranked party ids per list id, best first. A party not in its list's ranking is unplaced. */
  ranks: Record<string, string[]>;
  settings: Settings;
  updatedAt: number;
};

export type MethodPreset = {
  id: string;
  name: string;
  description: string;
  lists: { name: string; share: number }[];
};

export const METHOD_PRESETS: MethodPreset[] = [
  {
    id: "combined",
    name: "One combined list",
    description: "Rank everyone together as a couple.",
    lists: [{ name: "Our list", share: 1 }],
  },
  {
    id: "partners",
    name: "Each partner gets a share",
    description: "Each of you ranks your own people, plus a shared list for mutual friends.",
    lists: [
      { name: "Partner 1", share: 40 },
      { name: "Partner 2", share: 40 },
      { name: "Shared", share: 20 },
    ],
  },
  {
    id: "family-friends",
    name: "Family and friends",
    description: "Separate family and friends lists, each with its own seat share.",
    lists: [
      { name: "Family", share: 50 },
      { name: "Friends", share: 50 },
    ],
  },
  {
    id: "parents",
    name: "Couple plus parents' allotments",
    description: "You rank your list; each set of parents ranks theirs within a set share.",
    lists: [
      { name: "Couple", share: 50 },
      { name: "Parents (side 1)", share: 25 },
      { name: "Parents (side 2)", share: 25 },
    ],
  },
];

export const DEFAULT_SETTINGS: Settings = {
  kids: "all",
  infantsTakeSeat: false,
  plusOnes: true,
  declinePercent: 0,
  venueSizes: [50, 100, 150, 200],
};

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptyPlan(): Plan {
  return {
    version: 1,
    title: "Our wedding",
    lists: [{ id: "main", name: "Our list", share: 1 }],
    parties: [],
    ranks: {},
    settings: { ...DEFAULT_SETTINGS },
    updatedAt: 0,
  };
}

/** Fills in fields missing from older or hand-edited data so the app never crashes on load. */
export function normalizePlan(raw: unknown): Plan {
  const base = emptyPlan();
  if (!raw || typeof raw !== "object") return base;
  const p = raw as Partial<Plan>;
  const lists = Array.isArray(p.lists) && p.lists.length > 0 ? p.lists : base.lists;
  const listIds = new Set(lists.map((l) => l.id));
  const parties: Party[] = (Array.isArray(p.parties) ? p.parties : []).map((party) => {
    const { id, name, listId, guests, note } = party;
    return {
      id,
      name,
      listId: listIds.has(listId) ? listId : lists[0].id,
      guests: Array.isArray(guests) ? guests : [],
      ...(note ? { note } : {}),
    };
  });
  // Early versions ranked within three tiers, keyed `${listId}:1|2|3`. Join them in order.
  const rawRanks = p.ranks && typeof p.ranks === "object" ? p.ranks : {};
  const ranks: Record<string, string[]> = {};
  for (const l of lists) {
    ranks[l.id] = [
      ...(rawRanks[l.id] ?? []),
      ...(rawRanks[`${l.id}:1`] ?? []),
      ...(rawRanks[`${l.id}:2`] ?? []),
      ...(rawRanks[`${l.id}:3`] ?? []),
    ];
  }
  const plan: Plan = {
    version: 1,
    title: typeof p.title === "string" ? p.title : base.title,
    lists,
    parties,
    ranks,
    settings: { ...DEFAULT_SETTINGS, ...(p.settings ?? {}) },
    updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : 0,
  };
  return repairRanks(plan);
}

/** Makes `ranks` agree with the parties: each id once, on its own list, and only ids that exist. */
export function repairRanks(plan: Plan): Plan {
  const ranks: Record<string, string[]> = {};
  const seen = new Set<string>();
  const byId = new Map(plan.parties.map((p) => [p.id, p]));
  for (const list of plan.lists) {
    ranks[list.id] = (plan.ranks[list.id] ?? []).filter((id) => {
      const party = byId.get(id);
      if (!party || seen.has(id) || party.listId !== list.id) return false;
      seen.add(id);
      return true;
    });
  }
  return { ...plan, ranks };
}

/** Ids of every party that has a place in its list's ranking. */
export function rankedIds(plan: Plan): Set<string> {
  return new Set(Object.values(plan.ranks).flat());
}
