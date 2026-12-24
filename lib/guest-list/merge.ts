import { type Plan, type Settings, repairRanks } from "./model";

/**
 * Three-way merge of a shared plan, so two people editing at once both keep
 * their changes. `base` is the last copy both sides agreed on, `mine` has this
 * device's unsaved edits, `theirs` is what the server holds now.
 *
 * - Parties and lists merge by id: each side's adds, edits and deletes apply.
 *   If both sides edited the same party, this device's edit wins; an edit beats
 *   a delete, so nothing anyone just worked on disappears.
 * - Each list's ranking keeps the server's order and replays only the parties
 *   this device placed, moved or removed, each next to the neighbour it was
 *   placed after. Partners ranking different lists never collide.
 * - Settings merge per field; the title is this device's if it changed it.
 */
export function mergePlans(base: Plan, mine: Plan, theirs: Plan): Plan {
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;

  const parties = mergeById(base.parties, mine.parties, theirs.parties);
  const lists = mergeById(base.lists, mine.lists, theirs.lists);
  const safeLists = lists.length > 0 ? lists : theirs.lists;
  const listIds = new Set(safeLists.map((l) => l.id));

  const ranks: Record<string, string[]> = {};
  for (const l of safeLists) {
    ranks[l.id] = mergeRanking(base.ranks[l.id] ?? [], mine.ranks[l.id] ?? [], theirs.ranks[l.id] ?? []);
  }

  const settings = { ...theirs.settings };
  for (const key of Object.keys(mine.settings) as (keyof Settings)[]) {
    if (!same(mine.settings[key], base.settings[key])) (settings as Record<string, unknown>)[key] = mine.settings[key];
  }

  return repairRanks({
    version: 1,
    title: mine.title !== base.title ? mine.title : theirs.title,
    lists: safeLists,
    // A party whose list was removed on the other side falls back to the first list, unplaced.
    parties: parties.map((p) => (listIds.has(p.listId) ? p : { ...p, listId: safeLists[0].id })),
    ranks,
    // Orders kept from combined lists: this device's if it changed them, else the server's.
    ...((same(mine.known, base.known) ? theirs.known : mine.known) ? { known: same(mine.known, base.known) ? theirs.known : mine.known } : {}),
    // Pairs either partner said are different parties.
    ...(mine.distinct || theirs.distinct ? { distinct: [...new Set([...(theirs.distinct ?? []), ...(mine.distinct ?? [])])] } : {}),
    settings,
    updatedAt: Math.max(mine.updatedAt, theirs.updatedAt),
  });
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Merges two edited copies of an id-keyed array, in the server's order with this device's additions slotted in. */
function mergeById<T extends { id: string }>(base: T[], mine: T[], theirs: T[]): T[] {
  const b = new Map(base.map((x) => [x.id, x]));
  const m = new Map(mine.map((x) => [x.id, x]));
  const keep = (id: string): T | null => {
    const bx = b.get(id);
    const mx = m.get(id);
    const tx = theirs.find((x) => x.id === id);
    if (mx && tx) return bx && same(mx, bx) ? tx : mx;
    if (mx && !tx) return bx && same(mx, bx) ? null : mx; // they deleted it: gone unless I edited it
    if (!mx && tx) return bx && same(tx, bx) ? null : tx; // I deleted it: gone unless they edited it
    return null;
  };
  const out: T[] = [];
  for (const t of theirs) {
    const x = keep(t.id);
    if (x) out.push(x);
  }
  // My additions (and my edits to items they deleted), each after the item it followed on my side.
  mine.forEach((x, i) => {
    if (theirs.some((t) => t.id === x.id) || !keep(x.id)) return;
    const prev = mine.slice(0, i).reverse().find((p) => out.some((o) => o.id === p.id));
    const at = prev ? out.findIndex((o) => o.id === prev.id) + 1 : out.length;
    out.splice(at, 0, x);
  });
  return out;
}

/** Ids of `b` that keep their relative order in `m` (longest common subsequence). */
function stableIds(b: string[], m: string[]): Set<string> {
  const n = b.length;
  const k = m.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(k + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = k - 1; j >= 0; j--) dp[i][j] = b[i] === m[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const out = new Set<string>();
  let i = 0;
  let j = 0;
  while (i < n && j < k) {
    if (b[i] === m[j]) {
      out.add(b[i]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return out;
}

export function mergeRanking(base: string[], mine: string[], theirs: string[]): string[] {
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  const stable = stableIds(base, mine);
  const mineSet = new Set(mine);
  const removedByMe = new Set(base.filter((id) => !mineSet.has(id)));
  const movedByMe = new Set(mine.filter((id) => !stable.has(id)));
  const out = theirs.filter((id) => !removedByMe.has(id) && !movedByMe.has(id));
  mine.forEach((id, i) => {
    if (!movedByMe.has(id)) return;
    // Place it right after the nearest party above it on my side that is still in the list.
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const idx = out.indexOf(mine[j]);
      if (idx >= 0) {
        at = idx + 1;
        break;
      }
    }
    out.splice(at, 0, id);
  });
  return out;
}
