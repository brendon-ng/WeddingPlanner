import { type Guest, type Party, type Plan, emptyPlan, newId } from "./model";

type G = [name: string, age?: Guest["age"], plusOne?: boolean];

/** `rank` orders the sample's starting ranking; null leaves a party unplaced. */
const SAMPLE: { name: string; whose: string; relation: string; rank: number | null; guests: G[]; note?: string }[] = [
  { name: "Mom & Dad", whose: "p1", relation: "family", rank: 1, guests: [["Linda Park"], ["David Park"]] },
  { name: "Grandma Rose", whose: "p1", relation: "family", rank: 1, guests: [["Rose Park"]] },
  { name: "Maya & Theo", whose: "both", relation: "friend", rank: 1, guests: [["Maya Chen"], ["Theo Chen"]], note: "Maid of honor" },
  { name: "Aunt Becky & Uncle Sam", whose: "p2", relation: "family", rank: 2, guests: [["Becky Reyes"], ["Sam Reyes"]] },
  {
    name: "The Smith family", whose: "p1-parents", relation: "family-friend",
    rank: 2,
    guests: [["Joe Smith"], ["Jane Smith"], ["Josephine Smith", "teen"], ["Josephine's plus-one", "teen", true]],
  },
  { name: "Priya", whose: "p2", relation: "friend", rank: 2, guests: [["Priya Shah"], ["Priya's plus-one", "adult", true]], note: "College roommate" },
  {
    name: "Cousin Mark's family", whose: "p1", relation: "family",
    rank: 3,
    guests: [["Mark Park"], ["Erin Park"], ["Lily Park", "child"], ["Ben Park", "infant"]],
  },
  { name: "The Okafors", whose: "p2-parents", relation: "family-friend", rank: 3, guests: [["Chidi Okafor"], ["Ada Okafor"]], note: "Neighbors" },
  { name: "Work: design team", whose: "p1", relation: "coworker", rank: 3, guests: [["Sasha Lee"], ["Omar Haddad"], ["Kim Novak"]] },
  { name: "Uncle Ray's family", whose: "p1", relation: "family", rank: 2, guests: [["Ray Park"], ["Dana Park"], ["Noah Park", "teen"], ["Ella Park", "child"]] },
  { name: "Sophie & Max", whose: "p2", relation: "friend", rank: 2, guests: [["Sophie Grant"], ["Max Grant"]], note: "High school friends" },
  { name: "The Nguyens", whose: "p2-parents", relation: "family-friend", rank: 2, guests: [["Tuan Nguyen"], ["Mai Nguyen"], ["Kevin Nguyen"]] },
  { name: "Aunt Joyce", whose: "p2", relation: "family", rank: 2, guests: [["Joyce Reyes"], ["Joyce's plus-one", "adult", true]] },
  { name: "Book club", whose: "p2", relation: "friend", rank: 3, guests: [["Hannah Wu"], ["Rachel Kim"], ["Leah Stone"], ["Ivy Moss"]] },
  { name: "Second cousins (Reyes)", whose: "p2-parents", relation: "family", rank: 3, guests: [["Carlos Reyes"], ["Ana Reyes"], ["Mateo Reyes", "child"], ["Lucia Reyes", "child"]] },
  { name: "Coach Dennis", whose: "p1-parents", relation: "family-friend", rank: 3, guests: [["Dennis Hall"], ["Pat Hall"]] },
  { name: "Ben & Ari", whose: "both", relation: "friend", rank: 3, guests: [["Ben Cole"], ["Ari Cole"], ["Baby Cole", "infant"]] },
  { name: "Jordan", whose: "p1", relation: "friend", rank: null, guests: [["Jordan Blake"], ["Jordan's plus-one", "adult", true]], note: "Gym friend" },
  { name: "Great-uncle Walt", whose: "p1-parents", relation: "family", rank: null, guests: [["Walter Park"]] },
];

/** A small made-up list for trying the app. Two parties are left unranked to try comparisons. */
export function samplePlan(): Plan {
  const plan = emptyPlan();
  const listId = plan.lists[0].id;
  const parties: Party[] = SAMPLE.map((s) => ({
    id: newId(),
    name: s.name,
    listId,
    guests: s.guests.map(([name, age = "adult", plusOne = false]) => ({ id: newId(), name, age, plusOne })),
    ...(s.note ? { note: s.note } : {}),
    whose: s.whose,
    relation: s.relation,
  }));
  // Stable sort by the rough group each sample party was written in.
  const ranked = parties
    .map((p, i) => ({ id: p.id, group: SAMPLE[i].rank, i }))
    .filter((x) => x.group !== null)
    .sort((a, b) => a.group! - b.group! || a.i - b.i)
    .map((x) => x.id);
  const ranks = { [listId]: ranked };
  return {
    ...plan,
    title: "Sample wedding",
    parties,
    ranks,
    settings: { ...plan.settings, partners: ["Alex", "Sam"], venueSizes: [25, 35, 45] },
  };
}
