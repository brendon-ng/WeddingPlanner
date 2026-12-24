import { deleteParty, placeParty } from "./actions";
import { type Guest, type Party, type Plan, listIdFor, newId } from "./model";

/**
 * Spots parties entered twice, by both partners or by one who forgot, even when
 * the second copy has another party name, a different size, a nickname or a
 * typo. It only ever suggests: the couple decides whether to combine two
 * parties or keep both, and a pair they keep is remembered in `plan.distinct`.
 *
 * Guests are compared first, since they say the most. Two full names that match
 * make a pair "likely"; a lone first name, or only the party name, makes it
 * "possible".
 */

export type MatchLevel = "likely" | "possible";

/** `a` and `b` are guest indexes in the two parties compared. */
type GuestPair = { a: number; b: number; sure: boolean };

export type PartyMatch = { level: MatchLevel; pairs: GuestPair[]; sameName: boolean; score: number };

/** The parts of a party that matter here, so import drafts can be checked too. */
export type Comparable = { name: string; whose?: string; guests: { name: string; plusOne: boolean; unnamed?: boolean }[] };

/* ---------- Reading names ---------- */

const PLAIN: Record<string, string> = { ø: "o", ł: "l", đ: "d", ß: "ss", æ: "ae", œ: "oe", ı: "i" };

/** Lower-case words without accents or punctuation, in any script. "O'Brien" stays one word and "Mark's" loses its 's. */
function words(s: string): string[] {
  return s
    .replace(/\([^)]*\)/g, " ")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/(?<=\p{Script=Latin})\p{M}+/gu, "")
    .replace(/[øłđßæœı]/g, (c) => PLAIN[c])
    .replace(/['’‘`]s(?![\p{L}\p{N}])/gu, "")
    .replace(/['’‘`.]/g, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

const set = (s: string) => new Set(s.split(" "));
const TITLES = set("mr mrs ms miss mx dr prof professor rev reverend sir coach");
const KIN_TITLES = set("aunt auntie aunty uncle cousin grandma grandpa granny gran nana papa great grand big little");
const KIN: Record<string, string> = Object.fromEntries(
  [
    "mom mum mommy mama mother ma",
    "dad daddy papa father pa pop",
    "grandma granny gran nana grandmother",
    "grandpa granddad grandad grandfather",
    "brother bro",
    "sister sis",
  ].flatMap((g) => g.split(" ").map((w) => [w, g.split(" ")[0]])),
);
const SUFFIXES = set("jr sr junior senior ii iii iv");
const FAMILY_WORDS = set("family fam families household clan");
const FILLER = set("the and of plus party guest guests kids children one");

/** First names that are often the same person. A name may be in several groups ("Chris"). */
const NICKNAMES = `
abigail abby abbie abi|albert al bert|alexander alex alec xander sasha|alexandra alex alexa lexi sasha sandra|alfred al alfie fred|allison alison allie ally|amanda mandy
andrew andy drew|angela angie|ann anne annie anna|anthony antony tony ant|arthur art artie|barbara barb barbie|benjamin ben benny benji|bernard bernie|beth elizabeth liz lizzie lizzy eliza betty betsy libby elisabeth
bradley brad|cameron cam|carolyn caroline carol carrie|catherine katherine kathryn katharine kate katie cathy kathy kat cate kit kitty|charles charlie chuck chas charley|charlotte charlie lottie char|christina christine kristina kristine chris tina chrissy kristin kristen
christopher chris kris topher kit cristopher|clifford cliff|cynthia cindy|daniel dan danny|danielle dani danny|david dave davey|deborah debra deb debbie|dennis denis denny|dominic dom nick|donald don donnie|dorothy dot dottie|douglas doug
edward ed eddie ted ned|eleanor ellie nora elle|emily em emmy|emma em emmy|eric erik erick|eugene gene|evelyn evie eve|florence flo|frances fran frannie|francis frank fran|franklin frank|frederick fred freddie freddy fredrick
gabriel gabe|gabrielle gabriella gabby gabi|geoffrey jeffrey jeff geoff jeffery|george georgie|gerald gerry jerry|gregory greg gregg|harold harry hal|harrison harry|henry harry hank hal|isaac ike|isabel isabella isabelle izzy bella belle
jacob jake|jacqueline jackie|james jim jimmy jamie jimbo|janet jan|jason jay|jennifer jen jenny jenn|jeremy jerry jem|jessica jess jessie|joan joanie|joanna joanne jo|john jon johnny jack johnnie|jonathan jon jonny johnathan nathan jonathon
joseph joe joey|josephine jo josie|joshua josh|judith judy|julia julie jules|julian jules|kenneth ken kenny|kimberly kim kimmy|lawrence laurence larry|leonard leo len lenny|leonardo leo|lillian lily lilly|louis lou louie lewis|louise lou|lucas luke lukas|lucy lucille
margaret maggie meg peggy marge margie greta|maria mary marie|mark marc|marcus marc|martin marty|matthew matt matty mathew|maxwell max|maximilian max|megan meg meghan|melissa mel missy|melanie mel|michael mike mikey mick micheal mitch|michelle shelly michele
mitchell mitch|mohammed mohammad muhammad mohamed mo|nancy nan|natalie nat|nathaniel nathan nate nat|nicholas nick nicky nicolas nico|nicole nicky nikki nicki|oliver ollie|olivia liv livvy|pamela pam|patricia pat patty trish tricia|patrick pat paddy
penelope penny|peter pete|philip phillip phil|phyllis phil|rachel rachael rach|raymond ray|rebecca becky becca bec rebekah|richard rick dick rich ricky richie|robert rob bob bobby robbie bert|roberta bobbie|ronald ron ronnie|rosemary rose rosie|russell russ
samantha sam sammy|samuel sam sammy|sarah sara sadie|sean shawn shaun|sophia sofia sophie|stephanie steph stefanie|stephen steven steve stevie stefan|susan sue susie suzanne suzy|sydney sidney syd sid|terence terry terrence|teresa theresa terry tess tessa
theodore theo ted teddy|thomas tom tommy|timothy tim timmy|valerie val|vanessa nessa|veronica ronnie|victor vic|victoria vicky tori vicki|vincent vince vinny|virginia ginny|walter walt wally|wendy wendi|william will bill billy willy liam|zachary zach zack zachery zak
`;
const NICK = new Map<string, number[]>();
NICKNAMES.trim()
  .split(/[|\n]/)
  .forEach((group, i) => {
    for (const n of group.trim().split(" ")) NICK.set(n, [...(NICK.get(n) ?? []), i]);
  });

type Person = {
  index: number;
  first: string;
  /** Everything after the first name: middle names and surnames. */
  rest: string[];
  suffix: string | null;
  /** Set for "Mom", "Grandpa" and the like with no name: whose guest they are decides who that is. */
  kin: string | null;
  sorted: string;
  joined: string;
};

/** Slots with no real name: "Guest 2", "Plus-one", "Priya's plus-one". */
const PLACEHOLDER = /^(guest|child|kid|baby|infant|teen|adult|plus one|.*\bplus one|unnamed party|unnamed|tbd|tba)( \d+)?$/;

function readPerson(raw: string, index: number): Person | null {
  // "Smith, Joe" is "Joe Smith".
  const flipped = raw.replace(/^([^,]+),\s*([^,]+)$/, (m, last: string, first: string) => (SUFFIXES.has(words(first)[0] ?? "") ? m : `${first} ${last}`));
  let w = words(flipped);
  if (w.length === 0 || PLACEHOLDER.test(w.join(" "))) return null;
  const suffix = w.length > 1 && SUFFIXES.has(w[w.length - 1]) ? w[w.length - 1].replace(/^junior$/, "jr").replace(/^senior$/, "sr") : null;
  if (suffix) w = w.slice(0, -1);
  while (w.length > 1 && (TITLES.has(w[0]) || KIN_TITLES.has(w[0]))) w = w.slice(1);
  return { index, first: w[0], rest: w.slice(1), suffix, kin: w.length === 1 ? (KIN[w[0]] ?? null) : null, sorted: [...w].sort().join(" "), joined: w.join("") };
}

/** Drops a plural, so "the Joneses", "the Smiths" and "Smith" compare equal. */
function stem(w: string): string {
  if (w.length < 4) return w;
  return w.replace(/(?<=s|x|z|ch|sh)es$/, "").replace(/(?<!s)s$/, "");
}

type Profile = {
  whose?: string;
  people: Person[];
  /** The party name's telling words ("The Smith family" → "smith"), sorted. */
  core: string[];
  coreKey: string;
  /** The name reads as a surname: "The Smiths", "Smith family". */
  family: boolean;
  /** Surnames a guest entered by first name only may have: the party name's words and the other guests' surnames. */
  surnames: Set<string>;
};

function buildProfile(p: Comparable): Profile {
  const people = p.guests.flatMap((g, i) => (g.plusOne || g.unnamed ? [] : (readPerson(g.name, i) ?? [])));
  const all = words(p.name);
  const kinTitle = all.some((w) => KIN_TITLES.has(w) || KIN[w]);
  const meaty = all.filter((w) => !FILLER.has(w) && !FAMILY_WORDS.has(w) && !/^\d+$/.test(w));
  const named = meaty.filter((w) => !TITLES.has(w) && !KIN_TITLES.has(w));
  const core = [...new Set((named.length ? named : meaty).map((w) => KIN[w] ?? stem(w)))].sort();
  const firsts = new Set(people.map((x) => stem(x.first)));
  const familyShape = all.some((w) => FAMILY_WORDS.has(w)) || (all[0] === "the" && core.length === 1 && stem(all[all.length - 1]) !== all[all.length - 1]);
  const surnames = new Set(core.filter((w) => !firsts.has(w)));
  for (const x of people) for (const r of x.rest) if (r.length > 1) surnames.add(stem(r));
  return { whose: p.whose, people, core, coreKey: core.join(" "), family: familyShape && !kinTitle && core.length > 0 && core.every((w) => !firsts.has(w)), surnames };
}

const profiles = new WeakMap<object, Profile>();
function profile(p: Comparable): Profile {
  let x = profiles.get(p);
  if (!x) profiles.set(p, (x = buildProfile(p)));
  return x;
}

/* ---------- Comparing names ---------- */

/** Whether `a` becomes `b` within `max` single-letter slips (add, drop, swap for another, or trade places). */
function within(a: string, b: string, max: number): boolean {
  // Slips rarely hit the first letter, and skipping those keeps long lists quick to check.
  if (a[0] !== b[0] || Math.abs(a.length - b.length) > max) return false;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2] + 1);
      row.push(d);
    }
    before = prev;
    prev = row;
  }
  return prev[b.length] <= max;
}

const slips = (a: string, b: string) => (Math.min(a.length, b.length) >= 8 ? 2 : 1);

type Closeness = "same" | "typo" | null;

function compareFirst(a: string, b: string): Closeness {
  if (a === b) return "same";
  const ga = NICK.get(a);
  const gb = NICK.get(b);
  // Two names from the table that aren't forms of each other are different names: Alexander and Alexandra.
  if (ga && gb) return gb.some((g) => ga.includes(g)) ? "same" : null;
  const short = Math.min(a.length, b.length);
  if (short < 4) return null;
  // One letter often tells two real names apart, mostly at the end: Paul and Paula, Mario and Maria.
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  if (l === `${s}a` || (a.length === b.length && a.slice(0, -1) === b.slice(0, -1))) return null;
  // Same-length slips in a short name are usually another name: Jane and Jake.
  const traded = a.length === b.length && [...a].sort().join("") === [...b].sort().join("");
  if (short === 4 && a.length === b.length && !traded) return null;
  return within(a, b, slips(a, b)) ? "typo" : null;
}

/** "initial": one is only the other's first letter ("Charlie T"). "cut": its first two or three ("Charlie Tsu"), which could also be a short surname. */
function compareSurnames(a: string[], b: string[]): Closeness | "initial" | "cut" {
  const la = a[a.length - 1];
  const lb = b[b.length - 1];
  const [short, long] = la.length < lb.length ? [la, lb] : [lb, la];
  if (short.length < long.length && short.length <= 3 && long.startsWith(short)) return short.length === 1 ? "initial" : "cut";
  // Either's last name anywhere in the other covers double-barrelled and added married names.
  if (la === lb || (la.length > 2 && b.includes(la)) || (lb.length > 2 && a.includes(lb))) return "same";
  return Math.min(la.length, lb.length) >= 4 && within(la, lb, slips(la, lb)) ? "typo" : null;
}

/** "sure": the same person, give or take a typo. "maybe": could well be. */
function comparePeople(a: Person, b: Person, pa: Profile, pb: Profile): "sure" | "maybe" | null {
  if (a.kin || b.kin) {
    // Both partners have a mom: only the same side's mom is the same person.
    const otherSide = !!pa.whose && !!pb.whose && pa.whose !== pb.whose;
    return a.kin === b.kin && !otherSide ? "maybe" : null;
  }
  if (a.suffix && b.suffix && a.suffix !== b.suffix) return null;
  const generations = a.suffix !== b.suffix;
  const full = a.rest.length > 0 && b.rest.length > 0;
  // Same words in another order, or spaced differently ("Mary Anne" and "Maryanne").
  if (full && (a.sorted === b.sorted || (a.rest.length !== b.rest.length && a.joined === b.joined))) return generations ? "maybe" : "sure";
  if (full) {
    const last = compareSurnames(a.rest, b.rest);
    if (!last) return null;
    const first = compareFirst(a.first, b.first);
    if (!first) return last === "same" && (a.first.length === 1 || b.first.length === 1) && a.first[0] === b.first[0] ? "maybe" : null;
    return generations || last === "cut" || (first === "typo" && last !== "same") ? "maybe" : "sure";
  }
  const first = compareFirst(a.first, b.first);
  if (!first || (first === "typo" && Math.min(a.first.length, b.first.length) < 6)) return null;
  // At least one has only a first name: see whether their party says the surname.
  const known = a.rest.length ? a.rest.map(stem) : b.rest.length ? b.rest.map(stem) : null;
  const bareParty = a.rest.length ? pb : pa;
  if (known) {
    if (known.some((k) => bareParty.surnames.has(k) || (k.length === 1 && [...bareParty.surnames].some((n) => n.startsWith(k))))) return "sure";
    return bareParty.family ? null : "maybe";
  }
  const shared = [...pa.surnames].some((s) => pb.surnames.has(s));
  if (shared) return "sure";
  return pa.family && pb.family ? null : "maybe";
}

/** How `a` and `b` look like the same party, or null when they don't. */
export function compareParties(a: Comparable, b: Comparable): PartyMatch | null {
  const pa = profile(a);
  const pb = profile(b);
  const found: { x: Person; y: Person; sure: boolean }[] = [];
  for (const x of pa.people) {
    for (const y of pb.people) {
      const m = comparePeople(x, y, pa, pb);
      if (m) found.push({ x, y, sure: m === "sure" });
    }
  }
  // Each guest pairs with one other, surest first.
  found.sort((m, n) => Number(n.sure) - Number(m.sure) || Number(n.x.sorted === n.y.sorted) - Number(m.x.sorted === m.y.sorted));
  const usedA = new Set<number>();
  const usedB = new Set<number>();
  const pairs: GuestPair[] = [];
  for (const { x, y, sure } of found) {
    if (usedA.has(x.index) || usedB.has(y.index)) continue;
    usedA.add(x.index);
    usedB.add(y.index);
    pairs.push({ a: x.index, b: y.index, sure });
  }
  pairs.sort((m, n) => m.b - n.b);

  const sure = pairs.filter((p) => p.sure).length;
  const unnamed = pa.people.length === 0 || pb.people.length === 0;
  const sameName = matchingName(pa, pb, pairs.length > 0);
  // "The Nguyens (3)" with nobody named, and a party of Nguyens.
  const surnameOnly = (x: Profile, y: Profile) => x.people.length === 0 && x.family && x.core.every((w) => y.surnames.has(w));
  const familyOnly = !sameName && (surnameOnly(pa, pb) || surnameOnly(pb, pa));
  if (pairs.length === 0 && !sameName && !familyOnly) return null;

  const everyone = pairs.length >= Math.min(pa.people.length, pb.people.length);
  const likely = sure > 0 || (pairs.length >= 2 && everyone) || (sameName && (pairs.length > 0 || unnamed));
  return { level: likely ? "likely" : "possible", pairs, sameName, score: (likely ? 100 : 0) + sure * 3 + pairs.length + (sameName ? 2 : 0) };
}

function matchingName(a: Profile, b: Profile, guestsMatch: boolean): boolean {
  if (!a.core.length || !b.core.length) return false;
  const typo = a.family && b.family && a.core.length === 1 && b.core.length === 1 && a.coreKey.length >= 5 && b.coreKey.length >= 5 && within(a.coreKey, b.coreKey, 1);
  if (a.coreKey !== b.coreKey && !typo) return false;
  if (guestsMatch) return true;
  const kinOnly = a.core.every((w) => KIN[w]);
  if (kinOnly && a.whose && b.whose && a.whose !== b.whose) return false;
  // A name made of the guests' first names ("Joe & Jane") says nothing the guests didn't.
  const fromGuests = (p: Profile) => p.people.length > 0 && p.core.every((w) => p.people.some((x) => stem(x.first) === w));
  return !(fromGuests(a) && fromGuests(b));
}

/* ---------- Looking through the list ---------- */

export type FoundMatch<T> = { party: T; match: PartyMatch };

/** Parties that `party` may repeat, closest first. In each match, `a` is `party` and `b` the one found. */
export function findMatches<T extends Comparable>(party: Comparable, among: T[]): FoundMatch<T>[] {
  const out: FoundMatch<T>[] = [];
  for (const other of among) {
    const match = other === party ? null : compareParties(party, other);
    if (match) out.push({ party: other, match });
  }
  return out.sort((x, y) => y.match.score - x.match.score);
}

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Likely duplicates already on the list, leaving out pairs the couple said are
 * different. This catches what the form can't: both partners adding someone at
 * the same time, imports, and lists joined together.
 */
export function likelyPairs(parties: Party[], distinct: string[] = []): [Party, Party][] {
  const settled = new Set(distinct);
  const out: { pair: [Party, Party]; score: number }[] = [];
  for (let i = 0; i < parties.length; i++) {
    for (let j = i + 1; j < parties.length; j++) {
      const match = compareParties(parties[i], parties[j]);
      if (match?.level !== "likely" || settled.has(pairKey(parties[i].id, parties[j].id))) continue;
      out.push({ pair: [parties[i], parties[j]], score: match.score });
    }
  }
  return out.sort((x, y) => y.score - x.score).map((x) => x.pair);
}

/** Remembers that these parties are different, so the app stops asking. */
export function markDistinct(plan: Plan, id: string, others: string[]): Plan {
  if (others.length === 0) return plan;
  const have = new Set(plan.parties.map((p) => p.id));
  const known = (plan.distinct ?? []).filter((k) => k.split("|").every((x) => have.has(x)));
  return { ...plan, distinct: [...new Set([...known, ...others.map((o) => pairKey(id, o))])] };
}

/* ---------- Combining ---------- */

const isSlot = (g: Guest) => g.plusOne || readPerson(g.name, 0) === null;

/**
 * The guests of both parties, each person once. Someone in both keeps the
 * fuller name; a new name takes an open plus-one or "Guest 2" slot when the
 * other copy had fewer of those, but not "Josephine's plus-one" unless
 * Josephine is in both; leftover plus-ones only fill up to the larger party's
 * size.
 */
export function combineGuests(keep: Party, extra: Party): Guest[] {
  const match = compareParties(extra, keep);
  const out = keep.guests.map((g) => ({ ...g }));
  const matched = new Set<number>();
  const hosts = new Set((match?.pairs ?? []).map((p) => words(keep.guests[p.b].name)[0]));
  const free = (g: Guest) => {
    const host = isSlot(g) && g.name.match(/^(.+)['’]s plus-one$/i);
    return isSlot(g) && (!host || hosts.has(words(host[1])[0]));
  };
  for (const { a, b } of match?.pairs ?? []) {
    matched.add(a);
    const fuller = extra.guests[a].name.trim();
    const [now, then] = [words(out[b].name), words(fuller)];
    // "Priya" becomes "Priya Shah", and "Charlie T" becomes "Charlie Tsunoda".
    const cutShort = now.length === 1 ? then.length > 1 : now[now.length - 1].length === 1 && then.length > 1 && then[then.length - 1].length > 1;
    if (cutShort) out[b].name = fuller;
  }
  const slots = extra.guests.filter(isSlot);
  let open = out.filter(isSlot).length - slots.length;
  for (const [i, g] of extra.guests.entries()) {
    if (matched.has(i) || isSlot(g)) continue;
    const at = open > 0 ? out.findIndex(free) : -1;
    if (at >= 0) {
      out[at] = { ...out[at], name: g.name, age: g.age, plusOne: false };
      open--;
    } else out.push({ ...g, id: newId() });
  }
  const size = Math.max(keep.guests.length, extra.guests.length);
  let have = out.filter(isSlot).length;
  for (const g of slots.slice(have)) {
    if (out.length >= size) break;
    out.push({ ...g, id: newId() });
    have++;
  }
  return out;
}

/** What combining changed, so it can be taken back. Positions are -1 when unplaced. */
export type Combined = { keep: Party; keepAt: number; drop: Party; dropAt: number };

const rankOf = (plan: Plan, p: Party) => (plan.ranks[p.listId] ?? []).indexOf(p.id);

/**
 * Folds `drop` into the party `keepId`, which keeps its name (or a fuller
 * spelling of it) and its place in the ranking. `drop` may already be on the list or just be on its way in.
 * Empty details (tags, note) are filled from `drop`, except a tag that would
 * move a placed party to another list.
 */
export function combineParties(plan: Plan, keepId: string, drop: Party): { plan: Plan; combined: Combined } | null {
  const keep = plan.parties.find((p) => p.id === keepId);
  if (!keep || keep.id === drop.id) return null;
  const combined = { keep, keepAt: rankOf(plan, keep), drop, dropAt: rankOf(plan, drop) };
  const guests = combineGuests(keep, drop);
  // A party named after a guest whose name just got fuller follows it.
  const namesake = keep.guests.findIndex((g) => words(g.name).join(" ") === words(keep.name).join(" "));
  let next: Party = { ...keep, name: namesake >= 0 && !isSlot(guests[namesake]) ? guests[namesake].name : keep.name, guests };
  for (const tag of ["whose", "relation"] as const) {
    if (next[tag] || !drop[tag]) continue;
    const tagged = { ...next, [tag]: drop[tag] };
    const listId = listIdFor(plan, tagged);
    if (combined.keepAt < 0 || listId === keep.listId) next = { ...tagged, listId };
  }
  if (!next.note && drop.note) next.note = drop.note;
  const without = deleteParty(plan, drop.id);
  return { plan: { ...without, parties: without.parties.map((p) => (p.id === keepId ? next : p)) }, combined };
}

/** Takes combining back: both parties as they were, each in its old place. */
export function separateParties(plan: Plan, { keep, keepAt, drop, dropAt }: Combined): Plan {
  const parties = plan.parties.filter((p) => p.id !== drop.id).map((p) => (p.id === keep.id ? keep : p));
  let next: Plan = { ...plan, parties: [...(parties.some((p) => p.id === keep.id) ? parties : [...parties, keep]), drop] };
  if (keepAt >= 0 && rankOf(next, keep) < 0) next = placeParty(next, keep.id, keepAt);
  if (dropAt >= 0) next = placeParty(next, drop.id, dropAt);
  return next;
}

/** One line on why two parties look alike, naming who is on both. */
export function matchReason(a: Comparable, b: Comparable, match: PartyMatch): string {
  const names = match.pairs.map(({ a: i, b: j }) => [a.guests[i].name.trim(), b.guests[j].name.trim()] as const);
  if (names.length === 0) return match.sameName ? "The party names match, but no guests do." : "They may be the same family.";
  const differs = names.find(([x, y]) => words(x).join(" ") !== words(y).join(" "));
  if (names.length === 1 && differs) return `“${differs[0]}” may be “${differs[1]}”.`;
  const list = names.map(([, y]) => y);
  const shown = list.length > 3 ? [...list.slice(0, 2), `${list.length - 2} others`] : list;
  const joined = shown.length === 1 ? shown[0] : `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
  return differs ? `Both seem to include ${joined}.` : `Both include ${joined}.`;
}
