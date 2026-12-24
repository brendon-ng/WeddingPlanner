/**
 * Reads a guest list someone already has (CSV, JSON or a plain list of names)
 * into draft parties for a preview. Nothing here touches the plan: the import
 * sheet shows the drafts, then `applyImport` adds the chosen ones, unranked.
 *
 * The published format (see `import-format.ts`) is the happy path. Everything
 * else is best effort: common header names, a party per row or a guest per
 * row, names without sizes, sizes without names, and plain lines that may be a
 * person ("Priya Shah") or a party ("Joe & Jane Smith +1", "The Nguyens (3)").
 * Whatever had to be guessed is flagged so the preview can show it.
 */
import { type MatchLevel, findMatches } from "./duplicates";
import {
  type AgeClass,
  type Guest,
  type GuestListBucket,
  type Party,
  type Plan,
  type Settings,
  type TagKind,
  listIdFor,
  newId,
  normalizePlan,
  optionLabel,
  partnerNames,
  repairRanks,
  tagLabel,
  tagOptions,
} from "./model";

/** How to read a line of plain text: decide per line, always one person, or always a party. */
export type LineMode = "auto" | "person" | "party";

export type DraftGuest = { name: string; age: AgeClass; plusOne: boolean; unnamed?: boolean };

export type DraftParty = {
  key: string;
  name: string;
  guests: DraftGuest[];
  /** List name as written in the file. */
  list?: string;
  note?: string;
  /** "Whose guest" as written in the file ("Alex", "Sam's parents", "both"). */
  whoseText?: string;
  /** Relationship as written in the file ("Friend", "cousin", "college roommate"). */
  relationText?: string;
  /** Tag choice ids, once matched against the plan by `resolveDrafts`. */
  whose?: string;
  relation?: string;
  /** The size wasn't given and was guessed. */
  guessed?: boolean;
  /** Built from free text, so the person-or-party choice changes it. */
  fromText?: boolean;
  /** Where it came from, for messages: "row 4", "line 7". */
  where: string;
};

export type ParsedImport = {
  format: "csv" | "json" | "text" | "backup";
  parties: DraftParty[];
  /** Things worth telling the person: skipped rows, ignored columns. */
  notes: string[];
};

export class ImportError extends Error {}

export const MAX_PARTIES = 1500;
export const MAX_PARTY_SIZE = 40;
const GUESSED_SIZE = 2;

/* ---------- Entry point ---------- */

export function parseGuestList(input: string, opts: { fileName?: string; mode?: LineMode } = {}): ParsedImport {
  const mode = opts.mode ?? "auto";
  let text = input.replace(/^﻿/, "");
  if (text.startsWith("PK") || /[\u0000-\u0008]/.test(text.slice(0, 2000))) {
    throw new ImportError("That looks like an Excel or other binary file. In Excel or Google Sheets, save or download it as CSV, then import the CSV.");
  }
  text = unfence(text).trim();
  if (!text) throw new ImportError("There's nothing in it. Choose another file or paste your list.");

  const isJson = /^[[{]/.test(text) || /\.json$/i.test(opts.fileName ?? "");
  const result = isJson ? parseJson(text, mode) : parseDelimitedOrText(text, mode);

  if (result.parties.length === 0) {
    throw new ImportError("No guests found. Check it against the format guide: each row needs a name or a party.");
  }
  if (result.parties.length > MAX_PARTIES) {
    result.notes.push(`Only the first ${MAX_PARTIES} parties are shown. Split the file to import the rest.`);
    result.parties = result.parties.slice(0, MAX_PARTIES);
  }
  for (const p of result.parties) labelUnnamed(p.guests);
  return result;
}

/** AI replies often wrap the file in a ```csv fence with chatter around it. Keep the fenced part. */
function unfence(text: string): string {
  const m = text.match(/```[\w-]*[^\S\n]*\n([\s\S]*?)\n?```/);
  return m ? m[1] : text;
}

/* ---------- Fields and header names ---------- */

type Field =
  | "party"
  | "group"
  | "name"
  | "first"
  | "last"
  | "guests"
  | "size"
  | "adults"
  | "teens"
  | "kids"
  | "infants"
  | "age"
  | "child"
  | "plusOne"
  | "list"
  | "whose"
  | "relation"
  | "note"
  | "address"
  | "rank";

const ALIASES: Record<Field, string[]> = {
  party: ["party", "partyname", "household", "householdname", "invitation", "invitationname", "invite", "invitename", "party/household", "addressedto", "envelopename", "familyunit"],
  group: ["group", "groupname"],
  name: ["name", "guest", "guestname", "fullname", "person", "invitee", "attendee", "guestfullname", "who"],
  first: ["first", "firstname", "givenname", "fname", "forename", "guestfirstname"],
  last: ["last", "lastname", "surname", "familyname", "lname", "guestlastname"],
  guests: ["guests", "members", "people", "names", "guestnames", "attendees", "invitees", "householdmembers", "partymembers"],
  size: ["size", "partysize", "count", "number", "numberofguests", "numguests", "guestcount", "headcount", "seats", "total", "totalguests", "pax", "householdsize", "numberinvited", "invited", "numberofpeople", "people#", "guests#", "#guests", "#ofguests", "#people", "#"],
  adults: ["adults", "numberofadults", "#adults", "adultcount"],
  teens: ["teens", "numberofteens", "#teens"],
  kids: ["kids", "children", "numberofkids", "numberofchildren", "#kids", "#children", "childcount"],
  infants: ["infants", "babies", "numberofinfants", "#infants", "#babies"],
  age: ["age", "agegroup", "ageclass", "agerange", "agecategory", "guesttype", "type", "adultchild", "adultorchild", "adult/child"],
  child: ["child", "ischild", "kid", "minor", "child?", "kid?", "under18"],
  plusOne: ["plusone", "plus1", "+1", "plusones", "plusoneallowed", "allowplusone", "hasplusone", "bringingaguest", "withguest", "andguest", "guestallowed", "+1allowed", "plusone?", "+1?"],
  list: ["list", "bucket", "category", "guestlist", "listname", "circle"],
  // Earlier versions read these two as the list. A value that doesn't match a tag choice still becomes the list.
  whose: ["whose", "whoseguest", "side", "guestof", "invitedby", "whoseside", "whoseguestisthis"],
  // Earlier versions read these as the note. A value that isn't a relationship still goes in the note.
  relation: ["relationship", "relation", "relationshiptype", "relationtype", "connection"],
  note: ["note", "notes", "comment", "comments", "howweknowthem", "howdoweknowthem", "memo", "details"],
  address: ["address", "address1", "addressline1", "street", "streetaddress", "mailingaddress", "homeaddress", "fulladdress"],
  rank: ["rank", "ranking", "priority", "tier", "order", "mustinvite", "alist"],
};

const ALIAS_INDEX = new Map<string, Field>();
for (const [field, names] of Object.entries(ALIASES) as [Field, string[]][]) for (const n of names) ALIAS_INDEX.set(n, field);

/** "Party Size" → "partysize", "# of Guests" → "#ofguests", "Plus-One?" → "plusone?". */
function keyOf(header: string): string {
  return header
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9#+?/]/g, "")
    .replace(/^(guest|party)(?=(size|count|type)$)/, "$1");
}

function fieldFor(header: string): Field | undefined {
  const k = keyOf(header);
  return ALIAS_INDEX.get(k) ?? ALIAS_INDEX.get(k.replace(/\?$/, ""));
}

/* ---------- Values ---------- */

type Value = string | number | boolean | null | undefined | Value[] | { [k: string]: Value };
type Rec = { fields: Partial<Record<Field, Value>>; where: string };

function str(v: Value): string {
  if (v === null || v === undefined || typeof v === "object") return "";
  return String(v).trim();
}

function int(v: Value): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return Math.max(0, Math.round(v));
  const s = str(v);
  if (!/^\d{1,4}(\.0+)?$/.test(s)) return undefined;
  return Number.parseInt(s, 10);
}

function yes(v: Value): number {
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = int(v);
  if (n !== undefined) return Math.min(n, 10);
  const s = str(v).toLowerCase();
  return /^(y|yes|true|x|✓|✔|allowed|ok|plus ?one|\+1|guest)$/.test(s) ? 1 : 0;
}

export function parseAge(v: Value): AgeClass | undefined {
  const n = int(v);
  if (n !== undefined) return n < 2 ? "infant" : n < 13 ? "child" : n < 18 ? "teen" : "adult";
  const s = str(v).toLowerCase();
  if (!s) return undefined;
  if (/infant|baby|babies|newborn|under ?2|0-1|lap|in arms/.test(s)) return "infant";
  if (/teen|youth|adolescent|13|17/.test(s)) return "teen";
  if (/child|kid|minor|toddler|junior|2-12|under ?1[23]/.test(s)) return "child";
  if (/adult|grown|18|21|senior|elder/.test(s)) return "adult";
  return undefined;
}

/* ---------- Free text: "Joe & Jane Smith +1", "The Nguyens (3)", "Priya" ---------- */

const GROUP_WORDS = "family|household|fam|clan|crew|kids|children|cousins|parents|grandparents|friends|team|club|group|coworkers|colleagues|gang|squad|neighbors|neighbours|folks|crowd|roommates|bunch";
const GROUP_TEXT = new RegExp(`^(?:the\\s+)?.*\\b(?:${GROUP_WORDS})$`, "i");
const PLURAL_SURNAME = /^the\s+[a-z][a-z'-]+(?:s|es)$/i;

type TextRead = { name: string; guests: DraftGuest[]; guessed: boolean; note?: string };

function stripBullet(s: string): string {
  return s
    .replace(/^\s*(?:[-*•·–—>]|\[[ xX]?\]|\d{1,4}[.)]|[a-z][.)](?=\s))\s*/, "")
    .replace(/^\*\*(.*)\*\*$/, "$1")
    .trim();
}

/** Pulls a party size off the end: "(4)", "x4", "- 4", ": 4 people", "party of 4". */
function takeCount(s: string): { rest: string; count?: number } {
  const unit = "(?:people|ppl|persons|guests|pax|seats|total|adults)?";
  const patterns = [
    new RegExp(`\\s*[([]\\s*(\\d{1,3})\\s*${unit}\\s*[)\\]]\\s*$`, "i"),
    new RegExp(`\\s*(?:[-–—:=]|\\bx|×)\\s*(\\d{1,3})\\s*${unit}\\s*$`, "i"),
    /\s*,?\s*\bparty of\s+(\d{1,3})\s*$/i,
    /\s+(\d{1,3})\s*(?:people|ppl|persons|guests|pax|seats|total)\s*$/i,
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m && m.index !== undefined && m.index > 0) return { rest: s.slice(0, m.index).trim(), count: Number.parseInt(m[1], 10) };
  }
  return { rest: s };
}

/** "Lily (child)" → Lily, child. "Priya (college roommate)" → Priya, note. */
function takeParens(s: string): { rest: string; age?: AgeClass; note?: string } {
  let age: AgeClass | undefined;
  const notes: string[] = [];
  const rest = s
    .replace(/\s*[([]([^()[\]]*)[)\]]/g, (_, inner: string) => {
      const a = /^\s*(?:age\s*)?\d{1,2}\s*(?:y\/?o|yrs?|years?(?: old)?)?\s*$/i.test(inner) || /^\s*[a-z -]{2,20}\s*$/i.test(inner) ? parseAge(inner.replace(/\D+/g, "") || inner) : undefined;
      if (a && (/\d/.test(inner) || /^\s*(adult|teen|teenager|child|kid|baby|infant|toddler|newborn|minor)\s*$/i.test(inner))) age = a;
      else if (inner.trim()) notes.push(inner.trim());
      return "";
    })
    .trim();
  return { rest, age, note: notes.join("; ") || undefined };
}

function firstWord(name: string): string {
  return name.replace(/^(mr|mrs|ms|miss|mx|dr|prof|rev|aunt|uncle|auntie|cousin|grandma|grandpa|coach)\.?\s+/i, "").split(/\s+/)[0] || name;
}

/** A plus-one slot for `host`, or for the party's first named guest. A teen's plus-one is a teen. */
function plusOneFor(guests: DraftGuest[], host?: DraftGuest): DraftGuest {
  const h = host && !host.plusOne && !host.unnamed ? host : guests.find((g) => !g.plusOne && !g.unnamed);
  return { name: h ? `${firstWord(h.name)}'s plus-one` : "Plus-one", age: h?.age === "teen" ? "teen" : "adult", plusOne: true };
}

function unnamed(age: AgeClass = "adult"): DraftGuest {
  return { name: "", age, plusOne: false, unnamed: true };
}

/** Whether a line reads as more than one person. */
function looksLikeParty(s: string): boolean {
  return (
    /&|\+|\/|\band\b|\bplus[\s-]?one\b|\bw\/|\bwith\b/i.test(s) ||
    /,.*,|,.*\b(and|&)\b/i.test(s) ||
    GROUP_TEXT.test(s) ||
    PLURAL_SURNAME.test(s) ||
    takeCount(s).count !== undefined ||
    /^(mr\.?\s*(and|&)\s*mrs|the\s)/i.test(s)
  );
}

/** "Smith, John" → "John Smith". Leaves anything else alone. */
function unflipName(s: string): string {
  const m = s.match(/^([A-Za-z][\w'’-]*),\s*([A-Za-z][\w'’.-]*(?:\s+[A-Za-z]\.?)?)$/);
  return m ? `${m[2]} ${m[1]}` : s.replace(/,\s*$/, "");
}

export function readText(raw: string, mode: LineMode): TextRead | null {
  const line = stripBullet(raw).replace(/\s+/g, " ");
  if (!line || /^(grand\s+)?totals?:?$/i.test(line)) return null;

  const { rest: noCount, count } = takeCount(line);
  // A trailing note in brackets applies to the party: "Joe & Jane (neighbors)".
  const trailing = noCount.match(/\s*[([]([^()[\]]*)[)\]]\s*$/);
  const trailingAge = trailing ? parseAge(trailing[1]) : undefined;
  const isNote = trailing && !trailingAge && !/^\d+$/.test(trailing[1].trim());
  const base = isNote ? noCount.slice(0, trailing!.index).trim() : noCount;
  const note = isNote ? trailing![1].trim() : undefined;
  if (!base) return null;

  const party = mode === "party" || (mode === "auto" && looksLikeParty(base));

  if (!party) {
    // One person, possibly with "+1" and an age.
    let plusOnes = 0;
    const named = base
      .replace(/\s*(?:\+\s*(\d)|\bplus[\s-]?one\b|\b(?:and|&|w\/|with)\s+(?:a\s+)?(?:guest|date|partner))\s*$/i, (_, n) => {
        plusOnes = n ? Number.parseInt(n, 10) : 1;
        return "";
      })
      .trim();
    const { rest, age, note: n2 } = takeParens(named);
    const name = unflipName(rest) || rest || base;
    const guests: DraftGuest[] = [{ name, age: age ?? "adult", plusOne: false }];
    for (let i = 0; i < plusOnes; i++) guests.push(plusOneFor(guests));
    if (count && count > guests.length) for (let i = guests.length; i < Math.min(count, MAX_PARTY_SIZE); i++) guests.push(unnamed());
    return { name, guests, guessed: false, note: [note, n2].filter(Boolean).join("; ") || undefined };
  }

  // A party. A whole-group name ("The Smiths", "Smith family", "Book club") has no individual names.
  if (/^[^,&+/]+,[^,&+/]+$/.test(base) && unflipName(base) !== base && !/\band\b/i.test(base)) return { name: base, guests: [{ name: unflipName(base), age: "adult", plusOne: false }], guessed: mode === "party", note };
  const wholeGroup = PLURAL_SURNAME.test(base) || (GROUP_TEXT.test(base) && !/&|\+|\/|,|\band\b|\bwith\b/i.test(base));
  const named: DraftGuest[] = [];
  let plusOnes = 0;
  let extraKids = false;
  let extraOthers = false;
  let infants = 0;

  if (!wholeGroup) {
    const parts = base
      .replace(/\bplus[\s-]?one\b/gi, "+ guest")
      .replace(/\bw\//gi, " & ")
      .replace(/\bwith\b/gi, " & ")
      .replace(/^mr\.?\s*(?:and|&)\s*mrs\.?\s+(.+)$/i, "Mr. $1 & Mrs. $1")
      .split(/\s*(?:&|\+|\/|,|;|\band\b)\s*/i)
      .map((p) => p.trim())
      .filter(Boolean);
    const people: { name: string; age?: AgeClass }[] = [];
    for (const part of parts) {
      const word = part.toLowerCase().replace(/^(?:the|his|her|their|our|a|an)\s+/, "");
      if (/^\d$/.test(word)) plusOnes += Number.parseInt(word, 10);
      else if (/^(guest|date|partner|so|s\.o\.|significant other|plus-?one|\+1|1)$/.test(word)) plusOnes++;
      else if (/^(baby|infant|newborn)$/.test(word)) infants++;
      else if (/^(kids|children|child|boys|girls|little ones)$/.test(word)) extraKids = true;
      else if (new RegExp(`^(${GROUP_WORDS})$`).test(word)) extraOthers = true;
      else {
        const { rest, age } = takeParens(part);
        if (rest) people.push({ name: rest, age });
      }
    }
    // "Joe & Jane Smith" → Joe Smith, Jane Smith. "Mom & Dad" stays as is.
    const last = people[people.length - 1];
    const lastWords = last ? last.name.split(/\s+/) : [];
    const surname = lastWords.length >= 2 && /^[A-Z][\w'’-]+$/.test(lastWords[lastWords.length - 1]) ? lastWords[lastWords.length - 1] : null;
    for (const p of people) {
      const single = p.name.split(/\s+/).length === 1 || /^(mr|mrs|ms|mx|dr)\.?$/i.test(p.name);
      named.push({ name: surname && single && p !== last ? `${p.name} ${surname}` : p.name, age: p.age ?? "adult", plusOne: false });
    }
  }

  const guests = [...named];
  for (let i = 0; i < infants; i++) guests.push(unnamed("infant"));
  for (let i = 0; i < plusOnes; i++) guests.push(plusOneFor(guests));
  let guessed = false;
  if (count !== undefined) {
    const target = Math.min(Math.max(count, 1), MAX_PARTY_SIZE);
    for (let i = guests.length; i < target; i++) guests.push(unnamed(extraKids && !extraOthers ? "child" : "adult"));
  } else if (wholeGroup || extraKids || extraOthers || (mode === "party" && guests.length <= 1)) {
    guessed = true;
    if (extraKids) guests.push(unnamed("child"), unnamed("child"));
    if (extraOthers) guests.push(unnamed(), unnamed());
    while (guests.length < GUESSED_SIZE) guests.push(unnamed());
  }
  if (guests.length === 0) guests.push(unnamed());
  const name = base.replace(/\s*(?:\+\s*\d|\bplus[\s-]?one|\b(?:and|&|w\/|with)\s+(?:a\s+)?(?:guest|date|partner))\s*$/i, "").trim() || base;
  return { name, guests, guessed, note };
}

/** Names unnamed guests "Guest 1", "Child 2", "Baby" so they read well and can be renamed later. */
export function labelUnnamed(guests: DraftGuest[]): DraftGuest[] {
  const label = (g: DraftGuest) => (g.age === "infant" ? "Baby" : g.age === "child" ? "Child" : "Guest");
  const totals = new Map<string, number>();
  for (const g of guests) if (g.unnamed) totals.set(label(g), (totals.get(label(g)) ?? 0) + 1);
  const seen = new Map<string, number>();
  for (const g of guests) {
    if (!g.unnamed) continue;
    const l = label(g);
    const n = (seen.get(l) ?? 0) + 1;
    seen.set(l, n);
    g.name = totals.get(l) === 1 && l !== "Guest" ? l : `${l} ${n}`;
  }
  return guests;
}

/** A party name from its guests, the way the party form does it. */
export function nameFromGuests(guests: DraftGuest[]): string {
  const people = guests.filter((g) => !g.plusOne && !g.unnamed).map((g) => g.name);
  if (people.length === 0) return "Unnamed party";
  if (people.length === 1) return people[0];
  const surnames = people.map((n) => n.split(/\s+/).slice(1).join(" "));
  const shared = surnames[0] && surnames.every((s) => s === surnames[0]) ? surnames[0] : null;
  const firsts = people.map((n) => (shared ? n.split(/\s+/)[0] : n));
  if (shared && firsts.length > 3) return `The ${shared} family`;
  const joined = firsts.length > 3 ? `${firsts.slice(0, 2).join(", ")} & ${firsts.length - 2} more` : `${firsts.slice(0, -1).join(", ")} & ${firsts[firsts.length - 1]}`;
  return shared ? `${joined} ${shared}` : joined;
}

/* ---------- Records (CSV rows and JSON objects) ---------- */

function guestsFromValue(v: Value): DraftGuest[] {
  const items: Value[] = Array.isArray(v) ? v : str(v) ? str(v).split(/\s*(?:;|\n|\|)\s*/) : [];
  const guests: DraftGuest[] = [];
  for (const item of items) {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const f = mapKeys(item as Record<string, Value>);
      const name = [str(f.first), str(f.last)].filter(Boolean).join(" ") || str(f.name) || str(f.party);
      const isPlus = !name && yes(f.plusOne) > 0;
      if (isPlus) {
        guests.push(plusOneFor(guests));
        continue;
      }
      const g: DraftGuest = name ? { name, age: guestAge(f) ?? "adult", plusOne: false } : unnamed(guestAge(f) ?? "adult");
      guests.push(g);
      for (let i = 0; i < yes(f.plusOne ?? null); i++) guests.push(plusOneFor(guests, g));
      continue;
    }
    const s = stripBullet(str(item));
    if (!s) continue;
    if (/^(\+1|plus[\s-]?one|guest|date|partner)$/i.test(s)) {
      guests.push(plusOneFor(guests));
      continue;
    }
    const { rest, age } = takeParens(s);
    guests.push({ name: unflipName(rest), age: age ?? "adult", plusOne: false });
  }
  return guests;
}

function guestAge(f: Rec["fields"]): AgeClass | undefined {
  const a = parseAge(f.age ?? null);
  if (a) return a;
  if (f.child !== undefined && yes(f.child)) return "child";
  return undefined;
}

function mapKeys(obj: Record<string, Value>): Rec["fields"] {
  const out: Rec["fields"] = {};
  for (const [k, v] of Object.entries(obj)) {
    const f = fieldFor(k);
    if (f && out[f] === undefined) out[f] = v;
  }
  return out;
}

/** Sets the party to `size` seats: pads with unnamed guests, or trims unnamed ones. Named guests always stay. */
export function resize(guests: DraftGuest[], size: number, age: AgeClass = "adult"): DraftGuest[] {
  const target = Math.min(Math.max(size, 1), MAX_PARTY_SIZE);
  const out = [...guests];
  while (out.length < target) out.push(unnamed(age));
  for (let i = out.length - 1; i >= 0 && out.length > target; i--) if (out[i].unnamed) out.splice(i, 1);
  return labelUnnamed(out.map((g) => ({ ...g })));
}

/** Applies size, age-count, plus-one, list and note columns to a party. */
function applyExtras(p: DraftParty, f: Rec["fields"], notes: string[]) {
  const counts: [AgeClass, number | undefined][] = [
    ["adult", int(f.adults ?? null)],
    ["teen", int(f.teens ?? null)],
    ["child", int(f.kids ?? null)],
    ["infant", int(f.infants ?? null)],
  ];
  const hasCounts = counts.some(([, n]) => n !== undefined);
  const plusOnes = yes(f.plusOne ?? null);
  const named = p.guests.filter((g) => !g.unnamed);
  if (named.length === 1 && !named[0].plusOne) {
    const a = guestAge(f);
    if (a) named[0].age = a;
  }
  for (let i = 0; i < plusOnes; i++) p.guests.push(plusOneFor(p.guests));

  let size = int(f.size ?? null);
  if (hasCounts) size = counts.reduce((s, [, n]) => s + (n ?? 0), 0) || size;
  if (size !== undefined && size > 0) {
    if (size > MAX_PARTY_SIZE) notes.push(`${p.name} (${p.where}) says ${size} people; capped at ${MAX_PARTY_SIZE}.`);
    const keep = p.guests.filter((g) => !g.unnamed || g.age === "infant");
    if (keep.length > size) notes.push(`${p.name} (${p.where}) lists ${keep.length} people but a size of ${size}. Kept all ${keep.length}.`);
    // Fill the gap with the age mix from count columns, after the named guests take theirs.
    const left = new Map(counts.map(([a, n]) => [a, n ?? 0]));
    for (const g of keep) if ((left.get(g.age) ?? 0) > 0) left.set(g.age, left.get(g.age)! - 1);
    p.guests = keep;
    for (const [a] of counts) while (hasCounts && (left.get(a) ?? 0) > 0 && p.guests.length < size) {
      p.guests.push(unnamed(a));
      left.set(a, left.get(a)! - 1);
    }
    p.guests = resize(p.guests, size);
    p.guessed = false;
  }
  const list = str(f.list ?? null);
  if (list) p.list = list;
  const whose = str(f.whose ?? null);
  if (whose) p.whoseText = whose;
  const relation = str(f.relation ?? null);
  if (relation) p.relationText = relation;
  const note = str(f.note ?? null);
  if (note) p.note = p.note ? `${p.note}; ${note}` : note;
}

function fromRecords(recs: Rec[], mode: LineMode, notes: string[]): DraftParty[] {
  const has = (f: Field) => recs.some((r) => str(r.fields[f] ?? null) !== "" || Array.isArray(r.fields[f]));
  const personName = (r: Rec) => [str(r.fields.first ?? null), str(r.fields.last ?? null)].filter(Boolean).join(" ") || str(r.fields.name ?? null);

  // "Group" is either a household or a category like Family / Friends: few values over many rows means a category.
  if (has("group")) {
    const values = recs.map((r) => str(r.fields.group ?? null).toLowerCase()).filter(Boolean);
    const distinct = new Set(values).size;
    const asList = values.length >= 8 && values.length / distinct >= 5;
    for (const r of recs) {
      if (asList) r.fields.list ??= r.fields.group;
      else r.fields.party ??= r.fields.group;
    }
  }
  if (has("rank")) notes.push("Rankings in the file were ignored. Everyone arrives unranked, ready to place.");

  // One row per guest when some row names both a person and their party (or address).
  const perGuest = recs.some((r) => personName(r) && (str(r.fields.party ?? null) || str(r.fields.address ?? null)));
  const parties: DraftParty[] = [];
  let skipped: string[] = [];

  if (perGuest) {
    // One row per guest, grouped by party (or by address when there's no party column).
    const groupBy: Field = has("party") ? "party" : "address";
    const groups = new Map<string, { name: string; rows: Rec[] }>();
    recs.forEach((r, i) => {
      const label = str(r.fields[groupBy] ?? null);
      const key = label ? label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() : `#${i}`;
      const g = groups.get(key) ?? { name: groupBy === "party" ? label : "", rows: [] };
      g.rows.push(r);
      groups.set(key, g);
    });
    for (const [key, g] of groups) {
      const guests: DraftGuest[] = [];
      const extras: Rec["fields"] = {};
      let named = false;
      for (const r of g.rows) {
        const n = personName(r);
        const listed = r.fields.guests !== undefined && int(r.fields.guests) === undefined ? guestsFromValue(r.fields.guests) : [];
        if (n) {
          const { rest, age } = takeParens(n);
          const g: DraftGuest = { name: rest || n, age: guestAge(r.fields) ?? age ?? "adult", plusOne: false };
          guests.push(g);
          for (let i = 0; i < yes(r.fields.plusOne ?? null); i++) guests.push(plusOneFor(guests, g));
          named = true;
        } else if (listed.length) {
          guests.push(...listed);
          named = true;
        } else if (yes(r.fields.plusOne ?? null)) {
          if (guests.length) guests.push(plusOneFor(guests));
          else extras.plusOne = Math.max(yes(r.fields.plusOne ?? null), yes(extras.plusOne ?? null));
        }
        if (!n && !listed.length && !str(r.fields.party ?? null) && !str(r.fields.address ?? null)) skipped.push(r.where);
        // Party-level columns: the largest size, the first list, every distinct note.
        const size = int(r.fields.size ?? (int(r.fields.guests ?? null) !== undefined ? r.fields.guests : null));
        if (size !== undefined) extras.size = Math.max(size, int(extras.size ?? null) ?? 0);
        for (const f of ["adults", "teens", "kids", "infants"] as const) if (int(r.fields[f] ?? null) !== undefined) extras[f] = Math.max(int(r.fields[f] ?? null)!, int(extras[f] ?? null) ?? 0);
        if (!extras.list && str(r.fields.list ?? null)) extras.list = r.fields.list;
        if (!extras.whose && str(r.fields.whose ?? null)) extras.whose = r.fields.whose;
        if (!extras.relation && str(r.fields.relation ?? null)) extras.relation = r.fields.relation;
        const note = str(r.fields.note ?? null);
        if (note && !str(extras.note ?? null).includes(note)) extras.note = [str(extras.note ?? null), note].filter(Boolean).join("; ");
      }
      if (!named && !g.name) continue;
      const where = g.rows.length > 1 ? `${g.rows[0].where}–${g.rows[g.rows.length - 1].where.replace(/^\D+/, "")}` : g.rows[0].where;
      let party: DraftParty;
      if (named) {
        party = { key, name: (groupBy === "party" && g.name) || nameFromGuests(guests), guests, where };
      } else {
        const t = readText(g.name, "auto");
        if (!t) continue;
        party = { key, name: g.name, guests: t.guests, guessed: t.guessed, note: t.note, where };
      }
      applyExtras(party, named ? { ...extras, plusOne: undefined } : extras, notes);
      parties.push(party);
    }
  } else {
    // One row per party (or per line of names).
    recs.forEach((r, i) => {
      const guestsField = r.fields.guests;
      const listed = guestsField !== undefined && int(guestsField) === undefined ? guestsFromValue(guestsField) : [];
      const fields = { ...r.fields };
      if (guestsField !== undefined && int(guestsField) !== undefined && fields.size === undefined) fields.size = guestsField;
      const label = str(r.fields.party ?? null) || personName(r);
      let party: DraftParty;
      if (listed.length) {
        party = { key: `r${i}`, name: label || nameFromGuests(listed), guests: listed, where: r.where };
      } else {
        // Only a name, maybe with a size. Read it as a person or a party.
        const t = label ? readText(label, mode) : null;
        if (!t) {
          const size = int(fields.size ?? null);
          if (!size) {
            skipped.push(r.where);
            return;
          }
          party = { key: `r${i}`, name: "Unnamed party", guests: [], where: r.where };
        } else {
          party = { key: `r${i}`, name: t.name, guests: t.guests, guessed: t.guessed, note: t.note, fromText: true, where: r.where };
        }
      }
      applyExtras(party, fields, notes);
      if (party.guests.length === 0) party.guests.push(unnamed());
      parties.push(party);
    });
  }

  if (skipped.length) {
    const shown = skipped.slice(0, 6).join(", ") + (skipped.length > 6 ? ` and ${skipped.length - 6} more` : "");
    notes.push(`Skipped ${skipped.length} ${skipped.length === 1 ? "row" : "rows"} with no name or party (${shown}).`);
    skipped = [];
  }
  return parties;
}

/* ---------- CSV, pasted spreadsheets and plain lists ---------- */

/** RFC 4180 CSV (quotes, doubled quotes, newlines inside quotes) with any one-character delimiter. */
export function parseCsv(text: string, delim = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field.trim() === "") {
      quoted = true;
      field = "";
    } else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.map((r) => r.map((f) => f.trim()));
}

function detectDelimiter(text: string): string {
  const head = text.split(/\r?\n/).slice(0, 5).join("\n");
  const count = (c: string) => head.split(c).length - 1;
  if (count("\t") > 0) return "\t";
  return count(";") > count(",") ? ";" : ",";
}

function headerIndex(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 6); i++) {
    const cells = rows[i].filter(Boolean);
    const fields = cells.map(fieldFor);
    const strong = fields.filter((f) => f === "party" || f === "name" || f === "first" || f === "last" || f === "guests" || f === "group").length;
    const mapped = fields.filter(Boolean).length;
    if (strong >= 1 && mapped >= Math.ceil(cells.length / 3)) return i;
  }
  return -1;
}

function parseDelimitedOrText(text: string, mode: LineMode): ParsedImport {
  const notes: string[] = [];
  const delim = detectDelimiter(text);
  const rows = parseCsv(text, delim);
  const h = headerIndex(rows);

  if (h >= 0) {
    const header = rows[h];
    const fields = header.map(fieldFor);
    const ignored = header.filter((c, i) => c && !fields[i]);
    if (ignored.length) notes.push(`Ignored ${ignored.length === 1 ? "column" : "columns"}: ${ignored.slice(0, 8).join(", ")}${ignored.length > 8 ? "…" : ""}.`);
    const recs: Rec[] = [];
    for (let r = h + 1; r < rows.length; r++) {
      const cells = rows[r];
      if (cells.every((c) => !c)) continue;
      if (cells.join("|").toLowerCase() === header.join("|").toLowerCase()) continue;
      const rec: Rec = { fields: {}, where: `row ${r + 1}` };
      cells.forEach((c, i) => {
        const f = fields[i];
        if (f && c && rec.fields[f] === undefined) rec.fields[f] = c;
      });
      const label = str(rec.fields.party ?? null) || str(rec.fields.name ?? null) || str(rec.fields.first ?? null);
      if (/^(grand\s+)?(sub)?totals?:?$/i.test(label)) continue;
      recs.push(rec);
    }
    return { format: "csv", parties: fromRecords(recs, mode, notes), notes };
  }

  // No header. A two-column sheet of "name, number" is a party and its size.
  const filled = rows.filter((r) => r.some(Boolean));
  const numericSecond = filled.filter((r) => r.filter(Boolean).length === 2 && int(r[1]) !== undefined).length;
  if (delim !== "," || numericSecond >= Math.max(1, filled.length * 0.6)) {
    if (numericSecond >= Math.max(1, filled.length * 0.6)) {
      const recs: Rec[] = rows.flatMap((r, i) => (r.some(Boolean) ? [{ fields: { party: r[0], size: r[1] }, where: `line ${i + 1}` }] : []));
      return { format: "csv", parties: fromRecords(recs, mode, notes).map((p) => ({ ...p, fromText: true })), notes };
    }
    if (delim === "\t") {
      notes.push("No header row found, so the first column was read as names.");
      const recs: Rec[] = rows.flatMap((r, i) => (r[0] ? [{ fields: { name: r[0] }, where: `line ${i + 1}` }] : []));
      return { format: "csv", parties: fromRecords(recs, mode, notes), notes };
    }
  }

  // A plain list, one person or party per line. "Family:" or "# Family" starts a section, used as the list.
  const parties: DraftParty[] = [];
  let section: string | undefined;
  text.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (!t) return;
    const heading = t.match(/^#{1,6}\s+(.+?)\s*:?$/) ?? t.match(/^\**([^:*]{1,40}?)\**\s*:\s*\**$/);
    if (heading) {
      section = heading[1].trim();
      return;
    }
    const read = readText(t.replace(/^"(.*)"$/, "$1"), mode);
    if (!read) return;
    parties.push({ key: `l${i}`, name: read.name, guests: read.guests, guessed: read.guessed, note: read.note, list: section, fromText: true, where: `line ${i + 1}` });
  });
  return { format: "text", parties, notes };
}

/* ---------- JSON ---------- */

function parseJson(text: string, mode: LineMode): ParsedImport {
  let data: Value;
  try {
    data = JSON.parse(text.replace(/,\s*([}\]])/g, "$1")) as Value;
  } catch (e) {
    const msg = e instanceof Error ? e.message.replace(/^JSON\.parse: /, "") : "";
    throw new ImportError(`This looks like JSON but has a mistake in it${msg ? ` (${msg})` : ""}. Check for a missing comma or quote, or use CSV instead.`);
  }
  const notes: string[] = [];

  // A full backup from this app: keep each party's guests exactly, drop the rankings.
  if (data && typeof data === "object" && !Array.isArray(data) && Array.isArray(data.parties) && Array.isArray(data.lists) && data.ranks) {
    const listName = new Map((data.lists as { id?: string; name?: string }[]).map((l) => [l.id, l.name]));
    // Tags travel by their label, since a custom choice's id only means something in its own list.
    const backupSettings = normalizePlan(data).settings;
    const parties = (data.parties as unknown as Party[]).flatMap((p, i): DraftParty[] =>
      p && Array.isArray(p.guests) && p.guests.length
        ? [
            {
              key: `b${i}`,
              name: String(p.name || "Unnamed party"),
              guests: p.guests.map((g) => ({ name: String(g.name || "Guest"), age: parseAge(g.age) ?? "adult", plusOne: !!g.plusOne })),
              list: listName.get(p.listId),
              note: p.note,
              whoseText: tagLabel(backupSettings, "whose", p.whose) ?? undefined,
              relationText: tagLabel(backupSettings, "relation", p.relation) ?? undefined,
              where: `party ${i + 1}`,
            },
          ]
        : [],
    );
    notes.push("This is a full backup. Its parties come in unranked. To bring back its rankings too, use Restore backup in Setup instead.");
    return { format: "backup", parties, notes };
  }

  // Find the parties: a top-level array, an array under a likely key, or { "Family": [...], "Friends": [...] }.
  let items: { item: Value; list?: string }[] = [];
  if (Array.isArray(data)) items = data.map((item) => ({ item }));
  else if (data && typeof data === "object") {
    const obj = data as Record<string, Value>;
    const key = Object.keys(obj).find((k) => /^(parties|guests|households|invitations|invites|list|guestlist|people|data|items|rows|entries)$/i.test(k.replace(/[\s_-]/g, "")) && Array.isArray(obj[k]));
    if (key) items = (obj[key] as Value[]).map((item) => ({ item }));
    else {
      const groups = Object.entries(obj).filter(([, v]) => Array.isArray(v));
      if (groups.length) items = groups.flatMap(([list, v]) => (v as Value[]).map((item) => ({ item, list })));
      else if (Object.keys(mapKeys(obj)).length) items = [{ item: obj }];
    }
  }
  if (!items.length) throw new ImportError("This JSON has no list of parties. Put them in a \"parties\" array, as in the format guide.");

  const recs: Rec[] = items.map(({ item, list }, i) => {
    const where = `item ${i + 1}`;
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const fields = mapKeys(item as Record<string, Value>);
      if (list && !str(fields.list ?? null)) fields.list = list;
      return { fields, where };
    }
    if (Array.isArray(item)) return { fields: { guests: item, list }, where };
    return { fields: { name: str(item), list }, where };
  });
  return { format: "json", parties: fromRecords(recs, mode, notes), notes };
}

/* ---------- Checking against the plan, and importing ---------- */

export function normName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const GENERIC = /^(guest|child|baby|plus one|.* s plus one|unnamed party)( \d+)?$/;

export type DraftCheck = {
  /** Name of the party already on the list that this one repeats. */
  existing?: string;
  /** Repeats an earlier party in the same file. */
  repeat?: boolean;
  /** Another party this one looks like without being an exact repeat: a typo, a nickname, a different size. */
  similar?: { name: string; level: MatchLevel; inFile: boolean };
};

/** Finds parties that are already on the list or repeated in the file, exactly or nearly. */
export function checkDrafts(drafts: DraftParty[], plan: Plan): Map<string, DraftCheck> {
  const partyByName = new Map<string, string>();
  const guestHome = new Map<string, string>();
  for (const p of plan.parties) {
    partyByName.set(normName(p.name), p.name);
    for (const g of p.guests) if (!g.plusOne) guestHome.set(normName(g.name), p.name);
  }
  const seenParty = new Set<string>();
  const earlier: DraftParty[] = [];
  const out = new Map<string, DraftCheck>();
  for (const d of drafts) {
    const people = d.guests.filter((g) => !g.plusOne && !g.unnamed).map((g) => normName(g.name)).filter((n) => n && !GENERIC.test(n));
    const pn = normName(d.name);
    let existing = partyByName.get(pn);
    if (!existing && people.length) {
      const homes = people.map((n) => guestHome.get(n));
      if (homes.every((h) => h && h === homes[0])) existing = homes[0];
    }
    const repeat = !existing && seenParty.has(pn + "|" + people.join(","));
    seenParty.add(pn + "|" + people.join(","));
    let similar: DraftCheck["similar"];
    if (!existing && !repeat) {
      const onList = findMatches(d, plan.parties)[0];
      const inFile = findMatches(d, earlier)[0];
      const best = inFile && inFile.match.score > (onList?.match.score ?? 0) ? inFile : onList;
      if (best) similar = { name: best.party.name, level: best.match.level, inFile: best === inFile };
    }
    earlier.push(d);
    out.set(d.key, { existing, repeat, similar });
  }
  return out;
}

/* ---------- Tags ---------- */

const RELATION_WORDS: Record<string, string[]> = {
  family: ["family", "relative", "relatives", "cousin", "cousins", "aunt", "uncle", "niece", "nephew", "grandma", "grandpa", "grandmother", "grandfather", "grandparent", "grandparents", "sister", "brother", "sibling", "siblings", "in law", "in laws", "mom", "dad", "mother", "father", "parents"],
  friend: ["friend", "friends", "close friend", "close friends", "bff"],
  "family-friend": ["family friend", "family friends", "friend of the family", "friends of the family", "parents friend", "parents friends"],
  coworker: ["coworker", "coworkers", "co worker", "co workers", "colleague", "colleagues", "work", "work friend", "work friends", "boss"],
  other: ["other"],
};

/**
 * Matches a tag as written in a file to one of the plan's choices: by its
 * label, or by a common way of saying it ("mutual", "Alex's family",
 * "cousin"). Returns the choice id and whether the text said more than the
 * label (worth keeping as a note).
 */
export function matchTag(s: Settings, kind: TagKind, text: string | undefined): { id: string; exact: boolean } | null {
  const t = normName(text ?? "");
  if (!t) return null;
  const options = tagOptions(s, kind);
  const byLabel = options.find((o) => normName(optionLabel(s, o)) === t);
  if (byLabel) return { id: byLabel.id, exact: true };
  const has = (id: string) => options.some((o) => o.id === id);
  const hit = (id: string) => (has(id) ? { id, exact: false } : null);
  if (kind === "relation") {
    for (const [id, words] of Object.entries(RELATION_WORDS)) if (words.includes(t)) return hit(id);
    return null;
  }
  const [a, b] = partnerNames(s).map(normName);
  const names: [string, string][] = [
    [a, "p1"],
    [b, "p2"],
    ["partner 1", "p1"],
    ["partner 2", "p2"],
    ["p1", "p1"],
    ["p2", "p2"],
  ];
  for (const [n, id] of names) {
    if (t === n || t === `${n} s side` || t === `${n} s friends` || t === `${n} s guests` || t === `${n} s`) return hit(id);
    if (new RegExp(`^${n} s (parents|family|mom|dad|mother|father|folks|parents guests|family s guests)$`).test(t)) return hit(`${id}-parents`);
  }
  if (["both", "mutual", "shared", "ours", "us", "couple", "both of us", "joint", "our friends", "mutual friends"].includes(t)) return hit("both");
  if (t === "other") return hit("other");
  return null;
}

/**
 * Matches each draft's tags against the plan. A whose-guest value that matches
 * no choice can be matched by hand (`mapped`); one that names a list on the
 * plan also sends the party to that list, as a "side" column always did. A relationship that isn't
 * a choice stays in the note, as it always did. When lists follow a tag, the
 * file's list names only hint at tags.
 */
export function resolveDrafts(
  drafts: DraftParty[],
  plan: Plan,
  opts: { mapped?: Record<string, string>; fill?: { whose?: string; relation?: string } } = {},
): DraftParty[] {
  const s = plan.settings;
  return drafts.map((d) => {
    const whoseHit = matchTag(s, "whose", d.whoseText);
    const mappedWhose = d.whoseText ? opts.mapped?.[normName(d.whoseText)] : undefined;
    const relHit = matchTag(s, "relation", d.relationText);
    const fromList = (kind: TagKind) => matchTag(s, kind, d.list)?.id;
    const whose = whoseHit?.id ?? mappedWhose ?? fromList("whose") ?? opts.fill?.whose;
    const relation = relHit?.id ?? fromList("relation") ?? opts.fill?.relation;
    const keepNote = d.relationText && !relHit?.exact ? d.relationText : undefined;
    const note = [d.note, keepNote].filter((n, i, all) => n && all.indexOf(n) === i).join("; ") || undefined;
    // A side that names one of the plan's lists (kept by hand) still sends the party there.
    const sideList = d.whoseText && plan.lists.some((l) => normName(l.name) === normName(d.whoseText!)) ? d.whoseText : undefined;
    let list = d.list ?? sideList;
    if (s.splitBy !== "custom") list = undefined;
    return { ...d, list, note, whose, relation };
  });
}

/** Whose-guest values in the drafts that match no choice, with how many parties say each. */
export function unmatchedWhose(drafts: DraftParty[], plan: Plan): { text: string; count: number }[] {
  const out = new Map<string, { text: string; count: number }>();
  for (const d of drafts) {
    if (!d.whoseText || matchTag(plan.settings, "whose", d.whoseText)) continue;
    const k = normName(d.whoseText);
    const row = out.get(k) ?? { text: d.whoseText, count: 0 };
    row.count++;
    out.set(k, row);
  }
  return [...out.values()];
}

/** List names in the drafts that don't match a list on the plan (case and spacing ignored). */
export function newListNames(drafts: DraftParty[], plan: Plan): string[] {
  const have = new Set(plan.lists.map((l) => normName(l.name)));
  const out = new Map<string, string>();
  for (const d of drafts) if (d.list && !have.has(normName(d.list)) && !out.has(normName(d.list))) out.set(normName(d.list), d.list);
  return [...out.values()];
}

/** True when the plan is untouched: no parties and only the starting list. */
function isFreshPlan(plan: Plan): boolean {
  return plan.parties.length === 0 && plan.lists.length === 1;
}

/**
 * Adds the drafts (after `resolveDrafts`) to the plan as new, unranked parties. Lists named in the file
 * are matched by name; unknown ones are created (with `createLists`) or the
 * party goes to `fallbackListId`. A brand-new plan's starting list is replaced
 * when every party names its own list, so no empty list is left behind.
 */
export function applyImport(plan: Plan, drafts: DraftParty[], opts: { createLists: boolean; fallbackListId: string }): { plan: Plan; added: number } {
  let lists: GuestListBucket[] = [...plan.lists];
  const created = opts.createLists ? newListNames(drafts, plan) : [];
  if (created.length) {
    const replaceStart = isFreshPlan(plan) && drafts.every((d) => d.list);
    const share = replaceStart ? 1 : Math.max(1, Math.round(lists.reduce((s, l) => s + l.share, 0) / lists.length));
    const fresh = created.map((name) => ({ id: newId(), name, share }));
    lists = replaceStart ? fresh : [...lists, ...fresh];
  }
  const byName = new Map(lists.map((l) => [normName(l.name), l.id]));
  const fallback = lists.some((l) => l.id === opts.fallbackListId) ? opts.fallbackListId : lists[0].id;
  const parties: Party[] = drafts.map((d) => {
    const guests: Guest[] = d.guests.map((g) => ({ id: newId(), name: g.name || "Guest", age: g.age, plusOne: g.plusOne }));
    const party: Party = {
      id: newId(),
      name: d.name.trim() || nameFromGuests(d.guests),
      listId: (d.list && byName.get(normName(d.list))) || fallback,
      guests,
      ...(d.note ? { note: d.note } : {}),
      ...(d.whose ? { whose: d.whose } : {}),
      ...(d.relation ? { relation: d.relation } : {}),
    };
    return { ...party, listId: listIdFor({ lists, settings: plan.settings }, party) };
  });
  const next = repairRanks({ ...plan, lists, parties: [...plan.parties, ...parties] });
  return { plan: next, added: parties.length };
}
