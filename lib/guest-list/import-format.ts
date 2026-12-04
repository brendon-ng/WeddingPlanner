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
  { name: "list", what: "Optional. Which list the party goes on, such as Family, Friends or a partner's name. New names become new lists.", example: "Family" },
  { name: "note", what: "Optional. Anything to remember, like how you know them.", example: "College roommate" },
];

export const CSV_EXAMPLE = `party,name,age,plus_one,size,list,note
Mom & Dad,Linda Park,,,,Family,
Mom & Dad,David Park,,,,Family,
The Smith family,Joe Smith,,,,Friends,Neighbors
The Smith family,Jane Smith,,,,Friends,
The Smith family,Josephine Smith,teen,yes,,Friends,
The Smith family,Lily Smith,child,,,Friends,
,Priya Shah,,yes,,Friends,College roommate
Coach Dennis and family,,,,4,Friends,
`;

export const JSON_EXAMPLE = `{
  "parties": [
    {
      "party": "The Smith family",
      "list": "Friends",
      "note": "Neighbors",
      "guests": [
        "Joe Smith",
        "Jane Smith",
        { "name": "Josephine Smith", "age": "teen", "plusOne": true },
        { "name": "Lily Smith", "age": "child" }
      ]
    },
    { "party": "Priya Shah", "plusOne": true, "list": "Friends" },
    { "party": "Coach Dennis and family", "size": 4, "list": "Friends" }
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

/** Instructions for an AI assistant to turn any list into the CSV format. */
export function aiPrompt(listNames: string[] = []): string {
  const lists =
    listNames.length > 1
      ? `- list: use exactly one of these list names: ${listNames.join(", ")}. Pick the one that fits, or leave it blank if you can't tell.`
      : "- list: optional. If my list is split into groups (such as family and friends, or each partner's side), put the group name here. Otherwise leave it blank.";
  return `Convert my wedding guest list (below) into a CSV file for The Cutoff, a guest list ranking app.

Use exactly these columns, with this header row:
party,name,age,plus_one,size,list,note

Rules:
- One row per guest. Every guest invited together (a couple, a family, a household) shares the same "party" value, written the same way on each row.
- party: a short name for the group, like "Mom & Dad", "The Smith family" or "Joe & Jane Smith". For someone invited alone, leave it blank.
- name: the guest's full name. Never invent names. If the list only says something like "the Smiths" or "Dennis and family", write one row for that party with name blank (or with the names you do know), and put the total number of people in size if the list says it. If the number isn't given, leave size blank.
- age: adult, teen (13 to 17), child (2 to 12) or infant (under 2). Leave blank for adults or if unknown.
- plus_one: yes if the guest gets a plus-one whose name isn't known. If the plus-one's name is known, list them as their own row in the same party instead.
- size: total people in the party including plus-ones. Only needed when some names are missing.
${lists}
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
