import { type Guest, type Party, type Plan, type Tier, emptyPlan, newId, rankKey } from "./model";

type G = [name: string, age?: Guest["age"], plusOne?: boolean];

const SAMPLE: { name: string; tier: Tier | null; guests: G[]; note?: string }[] = [
  { name: "Mom & Dad", tier: 1, guests: [["Linda Park"], ["David Park"]] },
  { name: "Grandma Rose", tier: 1, guests: [["Rose Park"]] },
  { name: "Maya & Theo", tier: 1, guests: [["Maya Chen"], ["Theo Chen"]], note: "Maid of honor" },
  { name: "Aunt Becky & Uncle Sam", tier: 2, guests: [["Becky Reyes"], ["Sam Reyes"]] },
  {
    name: "The Smith family",
    tier: 2,
    guests: [["Joe Smith"], ["Jane Smith"], ["Josephine Smith", "teen"], ["Josephine's plus-one", "teen", true]],
  },
  { name: "Priya", tier: 2, guests: [["Priya Shah"], ["Priya's plus-one", "adult", true]], note: "College roommate" },
  {
    name: "Cousin Mark's family",
    tier: 3,
    guests: [["Mark Park"], ["Erin Park"], ["Lily Park", "child"], ["Ben Park", "infant"]],
  },
  { name: "The Okafors", tier: 3, guests: [["Chidi Okafor"], ["Ada Okafor"]], note: "Neighbors" },
  { name: "Work: design team", tier: 3, guests: [["Sasha Lee"], ["Omar Haddad"], ["Kim Novak"]] },
  { name: "Uncle Ray's family", tier: 2, guests: [["Ray Park"], ["Dana Park"], ["Noah Park", "teen"], ["Ella Park", "child"]] },
  { name: "Sophie & Max", tier: 2, guests: [["Sophie Grant"], ["Max Grant"]], note: "High school friends" },
  { name: "The Nguyens", tier: 2, guests: [["Tuan Nguyen"], ["Mai Nguyen"], ["Kevin Nguyen"]] },
  { name: "Aunt Joyce", tier: 2, guests: [["Joyce Reyes"], ["Joyce's plus-one", "adult", true]] },
  { name: "Book club", tier: 3, guests: [["Hannah Wu"], ["Rachel Kim"], ["Leah Stone"], ["Ivy Moss"]] },
  { name: "Second cousins (Reyes)", tier: 3, guests: [["Carlos Reyes"], ["Ana Reyes"], ["Mateo Reyes", "child"], ["Lucia Reyes", "child"]] },
  { name: "Coach Dennis", tier: 3, guests: [["Dennis Hall"], ["Pat Hall"]] },
  { name: "Ben & Ari", tier: 3, guests: [["Ben Cole"], ["Ari Cole"], ["Baby Cole", "infant"]] },
  { name: "Jordan", tier: null, guests: [["Jordan Blake"], ["Jordan's plus-one", "adult", true]], note: "Gym friend" },
  { name: "Great-uncle Walt", tier: null, guests: [["Walter Park"]] },
];

/** A small made-up list for trying the app. Two parties are left unranked to try comparisons. */
export function samplePlan(): Plan {
  const plan = emptyPlan();
  const listId = plan.lists[0].id;
  const parties: Party[] = SAMPLE.map((s) => ({
    id: newId(),
    name: s.name,
    listId,
    tier: s.tier,
    guests: s.guests.map(([name, age = "adult", plusOne = false]) => ({ id: newId(), name, age, plusOne })),
    ...(s.note ? { note: s.note } : {}),
  }));
  const ranks: Record<string, string[]> = {};
  for (const p of parties) {
    if (p.tier === null) continue;
    (ranks[rankKey(listId, p.tier)] ??= []).push(p.id);
  }
  return {
    ...plan,
    title: "Sample wedding",
    parties,
    ranks,
    settings: { ...plan.settings, venueSizes: [25, 35, 45] },
  };
}
