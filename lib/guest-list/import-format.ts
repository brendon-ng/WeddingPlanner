/**
 * The published guest list format: what the format guide page shows, what the
 * CSV template contains, and the prompt people paste into an AI assistant along
 * with their own list. `import.ts` reads this format (and much looser input).
 */

export const CSV_COLUMNS: { name: string; what: string; example: string }[] = [
  { name: "party", what: "Who's invited together. Rows with the same party become one party. Leave it blank and the guest is a party of one.", example: "The Smith family" },
  { name: "name", what: "One guest's full name. Leave it blank when you don't know the names, and give a size instead.", example: "Joe Smith" },
  { name: "age", what: "adult, teen (13–17), child (2–12) or infant (under 2). Blank means adult. A number like 7 works too.", example: "child" },
  { name: "plus_one", what: "yes to give this guest a plus-one. It adds one seat.", example: "yes" },
  { name: "size", what: "Total people in the party, plus-ones included. Only needed when names are missing. Put it on any row of the party.", example: "4" },
  { name: "whose", what: "Optional. Whose guest the party is: a partner's first name, both, either partner's parents (like Alex's parents) or other. Put it on any row of the party.", example: "Alex" },
  { name: "relationship", what: "Optional. How you know them: family, friend, family friend, coworker or other. Anything else, like college roommate, is kept as a note.", example: "friend" },
  { name: "list", what: "Optional. Only if you rank separate lists you name yourself. Which list the party goes on; new names become new lists.", example: "Family" },
  { name: "note", what: "Optional. Anything to remember, like how you know them.", example: "College roommate" },
];

/** Columns in the order the template and the AI prompt use. */
export const CSV_HEADER = "party,name,age,plus_one,size,whose,relationship,list,note";

export const CSV_EXAMPLE = `party,name,age,plus_one,size,whose,relationship,list,note
Mom & Dad,Linda Park,,,,Alex,family,,
Mom & Dad,David Park,,,,Alex,family,,
The Smith family,Joe Smith,,,,Alex's parents,family friend,,Neighbors
The Smith family,Jane Smith,,,,,,,
The Smith family,Josephine Smith,teen,yes,,,,,
The Smith family,Lily Smith,child,,,,,,
,Priya Shah,,yes,,Sam,friend,,College roommate
Coach Dennis and family,,,,4,both,friend,,
`;

export const JSON_EXAMPLE = `{
  "parties": [
    {
      "party": "The Smith family",
      "whose": "Alex's parents",
      "relationship": "family friend",
      "note": "Neighbors",
      "guests": [
        "Joe Smith",
        "Jane Smith",
        { "name": "Josephine Smith", "age": "teen", "plusOne": true },
        { "name": "Lily Smith", "age": "child" }
      ]
    },
    { "party": "Priya Shah", "plusOne": true, "whose": "Sam", "relationship": "friend" },
    { "party": "Coach Dennis and family", "size": 4, "whose": "both", "relationship": "friend" }
  ]
}
`;

export const TEXT_EXAMPLE = `Family:
Mom & Dad
Grandma Rose
The Nguyens (3)

Friends:
Joe & Jane Smith +1
Priya Shah
Coach Dennis and family`;

export type PromptContext = {
  /** Names of the couple's lists, when they keep separate lists by hand. */
  lists?: string[];
  /**
   * The plan's whose-guest and relationship choices, as labels. Until the
   * couple's names are known (`named` is false), leave their own choices out:
   * the prompt describes them instead.
   */
  named?: boolean;
  whose?: string[];
  relations?: string[];
};

const DEFAULT_WHOSE_TEXT = "both, other";
const DEFAULT_RELATION_TEXT = "family, friend, family friend, coworker, other";

/** Instructions for an AI assistant to turn any list into the CSV format. */
export function aiPrompt(ctx: PromptContext = {}): string {
  const lists = ctx.lists ?? [];
  const list =
    lists.length > 1
      ? `- list: use exactly one of these list names: ${lists.join(", ")}. Pick the one that fits, or leave it blank if you can't tell.`
      : "- list: leave blank.";
  const whoseList = ctx.whose?.length ? ctx.whose.join(", ") : DEFAULT_WHOSE_TEXT;
  const whose = ctx.named
    ? `Use exactly one of: ${whoseList}.`
    : `Use the first name of whichever of us invited them, that name's parents (like Alex's parents), or one of: ${whoseList}.`;
  const relations = ctx.relations?.length ? ctx.relations.join(", ") : DEFAULT_RELATION_TEXT;
  return `Convert my wedding guest list (below) into a CSV file for The Cutoff, a guest list ranking app.

Use exactly these columns, with this header row:
${CSV_HEADER}

Rules:
- One row per guest. Every guest invited together (a couple, a family, a household) shares the same "party" value, written the same way on each row.
- party: a short name for the group, like "Mom & Dad", "The Smith family" or "Joe & Jane Smith". For someone invited alone, leave it blank.
- name: the guest's full name. Never invent names. If the list only says something like "the Smiths" or "Dennis and family", write one row for that party with name blank (or with the names you do know), and put the total number of people in size if the list says it. If the number isn't given, leave size blank.
- age: adult, teen (13 to 17), child (2 to 12) or infant (under 2). Leave blank for adults or if unknown.
- plus_one: yes if the guest gets a plus-one whose name isn't known. If the plus-one's name is known, list them as their own row in the same party instead.
- size: total people in the party including plus-ones. Only needed when some names are missing.
- whose: whose guest the party is. ${whose} Use "both" for mutual guests, and a parent choice for guests the parents asked for. If my list says bride or groom (or similar), map it to the right name if you can tell, otherwise write it as it is. Leave blank if you can't tell.
- relationship: how we know them. Use exactly one of: ${relations}. Leave blank if you can't tell.
${list}
- note: optional, short (how we know them, for example).
- Keep everyone from my list, once each, in the order they appear. Don't rank, sort or drop anyone.
- Put any value containing a comma in double quotes.
- Reply with only the CSV in one code block, nothing else. If something was unclear, list it after the code block.

My guest list:
[paste your list here]`;
}

/** Saves text as a file from the browser. */
export function downloadText(fileName: string, text: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
