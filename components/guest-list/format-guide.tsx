"use client";

import { ArrowLeft, Check, Copy, Download, FileSpreadsheet, ListTodo, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CSV_COLUMNS, CSV_EXAMPLE, JSON_EXAMPLE, TEXT_EXAMPLE, aiPrompt, downloadText } from "@/lib/guest-list/import-format";

import { Logo, haptic } from "./ui";

/** The published guest list format, with the AI prompt and templates. Linked from the import sheet. */
export function FormatGuide() {
  const prompt = aiPrompt();
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b bg-background/85 pt-[env(safe-area-inset-top)] backdrop-blur-lg supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-12 max-w-3xl items-center justify-between gap-4 px-4 sm:h-14 sm:px-6">
          <Link href="/" className="-ml-1 flex h-11 items-center gap-2 rounded-md px-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <Logo />
            <span className="text-[15px] font-semibold tracking-tight">The Cutoff</span>
          </Link>
          <Button variant="outline" size="sm" asChild>
            <Link href="/">
              <ArrowLeft /> Back to the app
            </Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-12 px-4 pt-8 pb-24 sm:px-6 sm:pt-12">
        <div className="animate-rise space-y-3">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Guest list format</h1>
          <p className="max-w-2xl text-base text-muted-foreground">
            Import a list you already have as a CSV from any spreadsheet, a JSON file, or a plain list of names. Every party arrives unranked, ready to place
            with a few this-or-that questions. You&apos;ll see a preview before anything is added.
          </p>
        </div>

        <section className="grid animate-rise gap-3 sm:grid-cols-3" style={{ animationDelay: "60ms" }}>
          <Way icon={<Sparkles />} title="Ask an AI" body="Give ChatGPT, Claude or another assistant the prompt below plus your list, in any shape. Upload or paste what it returns." href="#ai" />
          <Way icon={<FileSpreadsheet />} title="Fill in a spreadsheet" body="Start from the CSV template: one row per guest. Export it as CSV from Excel, Numbers or Google Sheets." href="#csv" />
          <Way icon={<ListTodo />} title="Paste a plain list" body="One person or party per line. Good enough for a quick start; check the preview for guessed sizes." href="#text" />
        </section>

        <Section id="ai" title="Prompt for an AI assistant" sub="Copy this, replace the last line with your list (a spreadsheet, notes, a photo of a handwritten list), and send it.">
          <CodeBlock text={prompt} label="AI prompt" fileName="guest-list-ai-prompt.txt" type="text/plain" prose />
          <p className="text-sm text-muted-foreground">
            In the app, the same prompt is under <span className="font-medium text-foreground">Import → Copy AI prompt</span>, already filled in with your
            names and tag choices.
          </p>
        </Section>

        <Section id="csv" title="CSV" sub="One row per guest, with a header row. Only party or name is required; every other column is optional.">
          <Card className="divide-y">
            {CSV_COLUMNS.map((c) => (
              <div key={c.name} className="grid gap-1 p-4 sm:grid-cols-[8rem_1fr] sm:gap-4">
                <code className="font-mono text-sm font-medium">{c.name}</code>
                <div className="min-w-0 space-y-1">
                  <p className="text-sm">{c.what}</p>
                  <p className="text-xs text-muted-foreground">
                    e.g. <span className="font-mono">{c.example}</span>
                  </p>
                </div>
              </div>
            ))}
          </Card>
          <CodeBlock text={CSV_EXAMPLE} label="Example CSV" fileName="guest-list-template.csv" type="text/csv" />
          <Rules
            items={[
              "Rows with the same party (written the same way) are one party. A row with no party is a party of one.",
              "No names? Give the party a size, like Coach Dennis and family with size 4. Seats you didn't name show up as Guest 1, Guest 2 and so on, which you can rename later.",
              "No names and no size? We guess 2 and mark it so you can fix it in the preview.",
              "Header names are flexible. First name and Last name, Household, Party size, # of guests, Adults and Kids counts, Adult/Child, Plus one?, Side, Whose guest, Relationship and Notes all work.",
              "whose and relationship match your tag choices by name, ignoring case. Common wordings work too: mutual or shared for both, Alex's family for Alex's parents, cousin or aunt for family, colleague for coworker. A whose value that matches nothing can be matched by hand in the preview.",
              "Other columns (email, address, phone, RSVP) are ignored. Rankings or priorities are ignored too: you rank in the app.",
            ]}
          />
        </Section>

        <Section id="json" title="JSON" sub="A list of parties. Each one has a party name and its guests, or just a size.">
          <CodeBlock text={JSON_EXAMPLE} label="Example JSON" fileName="guest-list-example.json" type="application/json" />
          <Rules
            items={[
              'A guest is a name ("Joe Smith") or an object with name, and optionally age and plusOne.',
              "whose, relationship, list and note work as in the CSV.",
              "size is the total number of people, plus-ones included. Unnamed seats are filled in.",
              'Also accepted: a bare array of parties, an array of names, or groups keyed by list, like { "Family": [ ... ], "Friends": [ ... ] }.',
              "A full backup from this app works too: its parties come in unranked.",
            ]}
          />
        </Section>

        <Section id="text" title="Plain list" sub="Paste straight into the import box, or upload a .txt file. One person or party per line.">
          <CodeBlock text={TEXT_EXAMPLE} label="Example list" fileName="guest-list-example.txt" type="text/plain" />
          <Rules
            items={[
              "A line with &, and, +1, family or a number in brackets is a party. Anything else is one person.",
              "Joe & Jane Smith becomes Joe Smith and Jane Smith. (3) or x3 sets the party size.",
              "A line ending in a colon, like Family:, starts a group, and the lines below it go on that list. A group named after a tag choice, like Family or Alex, tags them too.",
              "If the guess is wrong, switch Each line is to One person or A party in the preview.",
            ]}
          />
        </Section>

        <Section id="checks" title="Before anything is added" sub="The preview shows every party and what was understood.">
          <Rules
            items={[
              "Parties already on your list, or repeated in the file, are unticked. Tick them to add them anyway.",
              "Parties that look like another one, with a typo, a nickname or a different size, are marked Duplicate? You can combine the two after importing.",
              "Guessed sizes are marked Size? with a stepper to fix them.",
              "You can set whose guest and relationship for every party the file didn't tag, in one tap.",
              "List names that don't exist yet become new lists, or you can send those parties to a list you have.",
              "Nothing is added until you tap Import. Afterwards, edit or delete any party as usual.",
            ]}
          />
        </Section>
      </main>
    </div>
  );
}

function Way({ icon, title, body, href }: { icon: React.ReactNode; title: string; body: string; href: string }) {
  return (
    <a
      href={href}
      className="group block rounded-xl border bg-card p-5 shadow-xs outline-none transition-[border-color,transform] duration-150 hover:border-foreground/20 focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.99] [&_svg]:size-4"
    >
      <span className="grid size-8 place-items-center rounded-lg border bg-muted/50">{icon}</span>
      <p className="mt-4 text-sm font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
    </a>
  );
}

function Section({ id, title, sub, children }: { id: string; title: string; sub: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-4">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        <p className="text-sm text-muted-foreground">{sub}</p>
      </div>
      {children}
    </section>
  );
}

function Rules({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2 text-sm">
      {items.map((t) => (
        <li key={t} className="flex gap-3">
          <span className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground" aria-hidden />
          <span className="min-w-0">{t}</span>
        </li>
      ))}
    </ul>
  );
}

function CodeBlock({ text, label, fileName, type, prose }: { text: string; label: string; fileName: string; type: string; prose?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      haptic();
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      downloadText(fileName, text, type);
    }
  };
  return (
    <div className="overflow-hidden rounded-xl border bg-muted/40">
      <div className="flex items-center justify-between gap-2 border-b bg-background/60 py-1.5 pr-1.5 pl-4">
        <span className="truncate text-xs font-medium text-muted-foreground">{label}</span>
        <div className="flex shrink-0 gap-1">
          <Button variant="ghost" size="sm" onClick={() => downloadText(fileName, text, type)} aria-label={`Download ${label}`}>
            <Download /> <span className="hidden sm:inline">Download</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={copy} aria-live="polite">
            {copied ? <Check className="text-success" /> : <Copy />} {copied ? "Copied" : "Copy"}
          </Button>
        </div>
      </div>
      <pre className={`overflow-auto p-4 font-mono text-xs leading-relaxed ${prose ? "max-h-96 whitespace-pre-wrap" : ""}`}>{text}</pre>
    </div>
  );
}
