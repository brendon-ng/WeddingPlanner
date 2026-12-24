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
  /** Whose guest they are: a `TagOption` id from `settings.whose`. Unset means not sorted yet. */
  whose?: string;
  /** How you know them: a `TagOption` id from `settings.relations`. */
  relation?: string;
};

/** The two ways to classify a party. Neither affects the ranking itself. */
export type TagKind = "whose" | "relation";

/**
 * One choice for a tag. Built-in choices keep a fixed id and an empty `name`,
 * so their label follows the partners' names ("Alex's parents"); a name the
 * couple types replaces it.
 */
export type TagOption = { id: string; name: string };

export const TAG_KINDS: { kind: TagKind; label: string; key: "whose" | "relations" }[] = [
  { kind: "whose", label: "Whose guest", key: "whose" },
  { kind: "relation", label: "Relationship", key: "relations" },
];

export const DEFAULT_WHOSE: TagOption[] = ["p1", "p2", "both", "p1-parents", "p2-parents", "other"].map((id) => ({ id, name: "" }));
export const DEFAULT_RELATIONS: TagOption[] = ["family", "friend", "family-friend", "coworker", "other"].map((id) => ({ id, name: "" }));

const BUILT_IN_LABELS: Record<string, (p1: string, p2: string) => string> = {
  p1: (a) => a,
  p2: (_, b) => b,
  both: () => "Both",
  "p1-parents": (a) => `${a}'s parents`,
  "p2-parents": (_, b) => `${b}'s parents`,
  other: () => "Other",
  family: () => "Family",
  friend: () => "Friend",
  "family-friend": () => "Family friend",
  coworker: () => "Coworker",
};

export function partnerNames(s: Settings): [string, string] {
  return [s.partners[0]?.trim() || "Partner 1", s.partners[1]?.trim() || "Partner 2"];
}

/** Whether a choice still reads "Partner 1" or "Partner 2": that partner has no name yet and the choice wasn't renamed. */
export function readsAsPlaceholder(s: Settings, o: TagOption): boolean {
  const i = o.id === "p1" || o.id === "p1-parents" ? 0 : o.id === "p2" || o.id === "p2-parents" ? 1 : null;
  return i !== null && !o.name.trim() && !s.partners[i].trim();
}

/** Whether to ask for the couple's names, because some choice still reads "Partner 1". */
export function needsPartnerNames(s: Settings): boolean {
  return s.whose.some((o) => readsAsPlaceholder(s, o));
}

/**
 * Best guesses for the partners' first names, to confirm rather than apply:
 * what's already set, then a renamed "Partner 1" choice, then the names on the
 * accounts sharing the list. An unknown name is "".
 */
export function suggestPartnerNames(s: Settings, accountNames: string[] = []): [string, string] {
  const out = [0, 1].map((i) => s.partners[i].trim() || s.whose.find((o) => o.id === `p${i + 1}`)?.name.trim() || "") as [string, string];
  for (const full of accountNames) {
    const first = full.trim().split(/\s+/)[0] ?? "";
    // Accounts with no name fall back to an email's first half or "Partner"; neither is worth suggesting.
    if (!/^\p{L}[\p{L}'’-]*$/u.test(first) || first === "Partner") continue;
    if (out.some((n) => n.toLowerCase() === first.toLowerCase())) continue;
    const free = out.indexOf("");
    if (free < 0) break;
    out[free] = first;
  }
  return out;
}

export function tagOptions(s: Settings, kind: TagKind): TagOption[] {
  return kind === "whose" ? s.whose : s.relations;
}

export function optionLabel(s: Settings, o: TagOption): string {
  if (o.name.trim()) return o.name.trim();
  const [a, b] = partnerNames(s);
  return BUILT_IN_LABELS[o.id]?.(a, b) ?? "Untitled";
}

/** The label for a party's tag, or null when it has none (or its choice was removed). */
export function tagLabel(s: Settings, kind: TagKind, id: string | undefined): string | null {
  if (!id) return null;
  const o = tagOptions(s, kind).find((x) => x.id === id);
  return o ? optionLabel(s, o) : null;
}

/**
 * The labels to show on a party: its list, then its tags, each label once. The
 * list only shows when the couple picks it by hand; when a tag decides the
 * list, the tag already says it.
 */
export function partyTags(plan: Pick<Plan, "lists" | "settings">, party: Party, { list = true }: { list?: boolean } = {}): string[] {
  const labels = [
    list && plan.lists.length > 1 && plan.settings.splitBy === "custom" ? plan.lists.find((l) => l.id === party.listId)?.name : null,
    tagLabel(plan.settings, "whose", party.whose),
    tagLabel(plan.settings, "relation", party.relation),
  ];
  return [...new Set(labels.filter((l): l is string => !!l))];
}

export type GuestListBucket = {
  id: string;
  name: string;
  /** Relative weight of seats this list gets. Normalised against the other lists. */
  share: number;
  /**
   * When lists are split by a tag (`settings.splitBy`), the tag choices whose
   * parties go on this list. A choice on no list, and an untagged party, go
   * on the first list.
   */
  values?: string[];
};

/**
 * How parties land on lists. "custom": each party names its list (one list
 * means one combined ranking). "whose" / "relation": a party's tag picks its
 * list, so tagging a party is all the sorting there is.
 */
export type SplitBy = "custom" | TagKind;

export type KidsPolicy = "all" | "no-young-kids" | "adults-only";

export type Settings = {
  kids: KidsPolicy;
  /** Whether infants count toward venue capacity (many venues count every head). */
  infantsTakeSeat: boolean;
  plusOnes: boolean;
  /** Percent of invited guests expected to decline, 0–50. */
  declinePercent: number;
  venueSizes: number[];
  /** The couple's first names, used to label whose guest a party is. Blank shows "Partner 1/2" and the app asks (`needsPartnerNames`). */
  partners: [string, string];
  /** Choices for "whose guest", in display order. */
  whose: TagOption[];
  /** Choices for "relationship", in display order. */
  relations: TagOption[];
  splitBy: SplitBy;
};

export type Plan = {
  version: 1;
  title: string;
  lists: GuestListBucket[];
  parties: Party[];
  /** Ranked party ids per list id, best first. A party not in its list's ranking is unplaced. */
  ranks: Record<string, string[]>;
  /**
   * Orders already decided but not yet on a list's ranking, best first. Left
   * behind when lists are combined: each old list's order still holds, so
   * placing one of these parties only searches between its known neighbours.
   */
  known?: string[][];
  /**
   * Pairs of party ids ("a|b", sorted) that look alike but the couple said are
   * different, so duplicate checks stop asking (`lib/guest-list/duplicates.ts`).
   */
  distinct?: string[];
  settings: Settings;
  updatedAt: number;
};

export type MethodPreset = {
  id: string;
  name: string;
  description: string;
  splitBy: SplitBy;
  /** List names may use {1} and {2} for the partners' names. */
  lists: { name: string; share: number; values?: string[] }[];
};

export const METHOD_PRESETS: MethodPreset[] = [
  {
    id: "combined",
    name: "One combined list",
    description: "Rank everyone together as a couple. Tags still show the split.",
    splitBy: "custom",
    lists: [{ name: "Our list", share: 1 }],
  },
  {
    id: "partners",
    name: "Each partner gets a share",
    description: "Each of you ranks your side, parents' guests included, plus a list for mutual guests.",
    splitBy: "whose",
    lists: [
      { name: "{1}'s side", share: 40, values: ["p1", "p1-parents"] },
      { name: "{2}'s side", share: 40, values: ["p2", "p2-parents"] },
      { name: "Both of us", share: 20, values: ["both", "other"] },
    ],
  },
  {
    id: "thirds",
    name: "Couple and each set of parents",
    description: "The classic thirds: your list, and an allotment each set of parents ranks.",
    splitBy: "whose",
    lists: [
      { name: "Couple", share: 34, values: ["p1", "p2", "both", "other"] },
      { name: "{1}'s parents", share: 33, values: ["p1-parents"] },
      { name: "{2}'s parents", share: 33, values: ["p2-parents"] },
    ],
  },
  {
    id: "family-friends",
    name: "Family and friends",
    description: "Family and everyone else ranked separately, each with a seat share.",
    splitBy: "relation",
    lists: [
      { name: "Family", share: 50, values: ["family"] },
      { name: "Friends", share: 50, values: ["friend", "family-friend", "coworker", "other"] },
    ],
  },
];

export function presetListName(s: Settings, name: string): string {
  const [a, b] = partnerNames(s);
  return name.replace("{1}", a).replace("{2}", b);
}

export const DEFAULT_SETTINGS: Settings = {
  kids: "all",
  infantsTakeSeat: false,
  plusOnes: true,
  declinePercent: 0,
  venueSizes: [50, 100, 150, 200],
  partners: ["", ""],
  whose: DEFAULT_WHOSE,
  relations: DEFAULT_RELATIONS,
  splitBy: "custom",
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
  const lists = (Array.isArray(p.lists) && p.lists.length > 0 ? p.lists : base.lists).map((l) => ({
    id: l.id,
    name: typeof l.name === "string" ? l.name : "List",
    share: typeof l.share === "number" ? l.share : 1,
    ...(Array.isArray(l.values) ? { values: l.values.filter((v): v is string => typeof v === "string") } : {}),
  }));
  const listIds = new Set(lists.map((l) => l.id));
  const parties: Party[] = (Array.isArray(p.parties) ? p.parties : []).map((party) => {
    const { id, name, listId, guests, note, whose, relation } = party;
    return {
      id,
      name,
      listId: listIds.has(listId) ? listId : lists[0].id,
      guests: Array.isArray(guests) ? guests : [],
      ...(note ? { note } : {}),
      ...(typeof whose === "string" && whose ? { whose } : {}),
      ...(typeof relation === "string" && relation ? { relation } : {}),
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
    ...(Array.isArray(p.known) ? { known: p.known.filter((c) => Array.isArray(c)).map((c) => c.filter((id) => typeof id === "string")) } : {}),
    ...(Array.isArray(p.distinct) && p.distinct.length ? { distinct: p.distinct.filter((k) => typeof k === "string") } : {}),
    settings: normalizeSettings(p.settings),
    updatedAt: typeof p.updatedAt === "number" ? p.updatedAt : 0,
  };
  return repairRanks(plan);
}

function normalizeSettings(raw: Partial<Settings> | undefined): Settings {
  const s = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  const names = Array.isArray(s.partners) ? s.partners : [];
  const options = (list: unknown, fallback: TagOption[]) => {
    const ok = Array.isArray(list)
      ? list.filter((o): o is TagOption => !!o && typeof o === "object" && typeof o.id === "string" && o.id !== "").map((o) => ({ id: o.id, name: typeof o.name === "string" ? o.name : "" }))
      : [];
    return ok.length > 0 ? ok : fallback;
  };
  return {
    ...s,
    splitBy: s.splitBy === "whose" || s.splitBy === "relation" ? s.splitBy : "custom",
    partners: [typeof names[0] === "string" ? names[0] : "", typeof names[1] === "string" ? names[1] : ""],
    whose: options(s.whose, DEFAULT_WHOSE),
    relations: options(s.relations, DEFAULT_RELATIONS),
  };
}

/** The list a party belongs on: its own pick, or the list holding its tag when lists are split by a tag. */
export function listIdFor(plan: Pick<Plan, "lists" | "settings">, party: Party): string {
  const kind = plan.settings.splitBy;
  if (kind === "custom") return plan.lists.some((l) => l.id === party.listId) ? party.listId : plan.lists[0].id;
  const value = kind === "whose" ? party.whose : party.relation;
  return (value && plan.lists.find((l) => l.values?.includes(value))?.id) || plan.lists[0].id;
}

/**
 * Makes the plan agree with itself: each party on the list its tag (or pick)
 * says, each ranked id once, on its own list, and only ids that exist. A party
 * whose list changed drops out of the ranking, to be placed on its new list.
 * Known orders keep only parties still waiting to be placed.
 */
export function repairRanks(plan: Plan): Plan {
  const ranks: Record<string, string[]> = {};
  const seen = new Set<string>();
  const parties = plan.parties.map((p) => {
    const listId = listIdFor(plan, p);
    return listId === p.listId ? p : { ...p, listId };
  });
  plan = { ...plan, parties };
  const byId = new Map(plan.parties.map((p) => [p.id, p]));
  for (const list of plan.lists) {
    ranks[list.id] = (plan.ranks[list.id] ?? []).filter((id) => {
      const party = byId.get(id);
      if (!party || seen.has(id) || party.listId !== list.id) return false;
      seen.add(id);
      return true;
    });
  }
  const known = (plan.known ?? []).map((chain) => chain.filter((id) => byId.has(id))).filter((chain) => chain.filter((id) => !seen.has(id)).length > 0 && chain.length > 1);
  const { known: _drop, ...rest } = plan;
  void _drop;
  return known.length ? { ...rest, ranks, known } : { ...rest, ranks };
}

/** Ids of every party that has a place in its list's ranking. */
export function rankedIds(plan: Plan): Set<string> {
  return new Set(Object.values(plan.ranks).flat());
}
