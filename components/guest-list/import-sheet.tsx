"use client";

import { AlertCircle, ArrowLeft, Check, Copy, Download, ExternalLink, FileUp, Info, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import {
  type DraftCheck,
  type DraftParty,
  type LineMode,
  type ParsedImport,
  ImportError,
  MAX_PARTY_SIZE,
  applyImport,
  checkDrafts,
  newListNames,
  normName,
  parseGuestList,
  resize,
  resolveDrafts,
  unmatchedWhose,
} from "@/lib/guest-list/import";
import { CSV_EXAMPLE, aiPrompt, downloadText } from "@/lib/guest-list/import-format";
import { Chips } from "@/components/ui/chips";
import { type Plan, TAG_KINDS, type TagKind, listIdFor, needsPartnerNames, optionLabel, readsAsPlaceholder, tagLabel, tagOptions } from "@/lib/guest-list/model";

import { PartnerNamesCard } from "./partner-names";
import { Modal, haptic } from "./ui";

const MAX_FILE_BYTES = 2 * 1024 * 1024;

type Source = { text: string; fileName?: string };

/**
 * Brings in a guest list someone already has: a file (CSV, JSON or plain text)
 * or pasted text. Shows what was understood, flags guesses and duplicates, and
 * adds the chosen parties unranked.
 */
export function ImportSheet({ plan, onClose, onImport }: { plan: Plan; onClose: () => void; onImport: (apply: (p: Plan) => Plan, added: number) => void }) {
  const [source, setSource] = useState<Source | null>(null);
  const [pasted, setPasted] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [mode, setModeState] = useState<LineMode>("auto");
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [createLists, setCreateLists] = useState(true);
  const [fallbackListId, setFallbackListId] = useState(plan.lists[0].id);
  /** Whose-guest values from the file that match no choice, mapped by hand (normalised text → choice id). */
  const [mapped, setMapped] = useState<Record<string, string>>({});
  /** Tags for every party the file didn't tag. */
  const [fill, setFill] = useState<Fill>({});

  const result = useMemo((): { parsed: ParsedImport } | { error: string } | null => {
    if (!source) return null;
    try {
      return { parsed: parseGuestList(source.text, { fileName: source.fileName, mode }) };
    } catch (e) {
      return { error: e instanceof ImportError ? e.message : "Something in this list couldn't be read. Check it against the format guide." };
    }
  }, [source, mode]);
  const parsed = result && "parsed" in result ? result.parsed : null;
  const error = fileError ?? (result && "error" in result ? result.error : null);

  const choose = (s: Source) => {
    setFileError(null);
    setSizes({});
    setPicked({});
    setMapped({});
    setFill({});
    setModeState("auto");
    setSource(s);
  };

  const setMode = (m: LineMode) => {
    setSizes({});
    setPicked({});
    setModeState(m);
  };

  const readFile = async (f: File) => {
    if (f.size > MAX_FILE_BYTES) {
      setSource(null);
      setFileError("That file is over 2 MB. A guest list should be much smaller; check it's the right file.");
      return;
    }
    if (/\.(xlsx|xls|numbers|ods|docx?|pdf)$/i.test(f.name)) {
      setSource(null);
      setFileError(`${f.name} isn't a CSV, JSON or text file. Save or download it as CSV first (File → Download → CSV in Google Sheets, File → Save As → CSV in Excel or Numbers).`);
      return;
    }
    choose({ text: await f.text(), fileName: f.name });
  };

  const back = () => {
    setSource(null);
    setFileError(null);
  };

  const preview = usePreview(plan, parsed, sizes, picked, mapped, fill);
  const body = useRef<HTMLDivElement>(null);
  const step = parsed && source ? "preview" : "choose";
  useEffect(() => {
    body.current?.closest("[data-modal-body]")?.scrollTo({ top: 0 });
  }, [step]);

  const doImport = () => {
    if (!preview) return;
    const chosen = preview.chosen;
    haptic(14);
    onImport((p) => applyImport(p, chosen, { createLists, fallbackListId }).plan, chosen.length);
  };

  // One sheet for both steps, so it stays put while its content changes.
  return (
    <Modal
      title={step === "preview" ? "Check your import" : "Import a guest list"}
      subtitle={
        preview && source ? (
          <span className="flex flex-wrap items-center gap-x-1.5">
            <span className="max-w-full truncate font-medium text-foreground">{source.fileName ?? "Pasted list"}</span>
            <span aria-hidden>·</span>
            <span>
              {preview.drafts.length} {preview.drafts.length === 1 ? "party" : "parties"}, {preview.drafts.reduce((n, d) => n + d.guests.length, 0)} people
            </span>
          </span>
        ) : (
          "Bring in a list you already have. Parties arrive unranked, ready to place."
        )
      }
      onClose={onClose}
      form
      footer={
        preview ? (
          <>
            <Button variant="outline" onClick={back} className="mr-auto">
              <ArrowLeft /> Back
            </Button>
            <Button disabled={preview.chosen.length === 0} onClick={doImport}>
              Import {preview.chosen.length} {preview.chosen.length === 1 ? "party" : "parties"}
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline" onClick={onClose} className="hidden sm:inline-flex">
              Cancel
            </Button>
            <Button disabled={!pasted.trim()} onClick={() => choose({ text: pasted })}>
              Preview
            </Button>
          </>
        )
      }
    >
      <div ref={body} key={step} className="animate-in">
        {preview && parsed ? (
          <PreviewBody
            plan={plan}
            parsed={parsed}
            preview={preview}
            mode={mode}
            setMode={setMode}
            setSizes={setSizes}
            setPicked={setPicked}
            createLists={createLists}
            setCreateLists={setCreateLists}
            fallbackListId={fallbackListId}
            setFallbackListId={setFallbackListId}
            mapped={mapped}
            setMapped={setMapped}
            fill={fill}
            setFill={setFill}
          />
        ) : (
          <ChooseBody
            plan={plan}
            pasted={pasted}
            setPasted={(t) => {
              setPasted(t);
              if (error) back();
            }}
            error={error}
            onFile={readFile}
          />
        )}
      </div>
    </Modal>
  );
}

/* ---------- Step 1: choose a file or paste ---------- */

function ChooseBody({
  plan,
  pasted,
  setPasted,
  error,
  onFile,
}: {
  plan: Plan;
  pasted: string;
  setPasted: (t: string) => void;
  error: string | null;
  onFile: (f: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState(false);

  const copyPrompt = async () => {
    const s = plan.settings;
    const text = aiPrompt({
      lists: s.splitBy === "custom" ? plan.lists.map((l) => l.name) : [],
      named: !needsPartnerNames(s),
      whose: s.whose.filter((o) => !readsAsPlaceholder(s, o)).map((o) => optionLabel(s, o)),
      relations: s.relations.map((o) => optionLabel(s, o)),
    });
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement("textarea");
      t.value = text;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    haptic();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
      <div className="space-y-5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) onFile(f);
          }}
          className={cn(
            "flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-6 text-center transition-[background-color,border-color] duration-150",
            dragging ? "border-foreground bg-muted" : "bg-muted/40",
          )}
        >
          <span className="grid size-10 place-items-center rounded-full border bg-background">
            <FileUp className="size-4" />
          </span>
          <div>
            <p className="text-sm font-medium">
              <span className="hidden sm:inline">Drop a file here, or choose one</span>
              <span className="sm:hidden">Choose a file</span>
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">CSV, JSON or a plain text list</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
            Choose file
          </Button>
          <input
            ref={input}
            type="file"
            accept=".csv,.tsv,.txt,.json,text/csv,text/plain,application/json,text/tab-separated-values"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) onFile(f);
            }}
          />
        </div>

        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          or paste it
          <span className="h-px flex-1 bg-border" />
        </div>

        <div className="space-y-2">
          <label htmlFor="import-paste" className="sr-only">
            Paste your list
          </label>
          <textarea
            id="import-paste"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            rows={6}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder={"Mom & Dad\nJoe & Jane Smith +1\nThe Nguyens (3)\n\nOne per line, or CSV or JSON from a sheet or an AI assistant"}
            className="block min-h-36 w-full resize-y rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:text-sm dark:bg-input/30"
          />
        </div>

        {error && (
          <p role="alert" className="flex animate-in items-start gap-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
          </p>
        )}

        <div className="space-y-3 rounded-xl border p-4">
          <div>
            <p className="text-sm font-medium">Have a messy list?</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Copy these instructions into ChatGPT, Claude or any AI assistant with your list, then paste or upload what it gives back. Or build the CSV yourself from the
              template.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Button variant="outline" size="sm" onClick={copyPrompt} aria-live="polite">
              {copied ? <Check className="text-success" /> : <Copy />}
              {copied ? "Copied" : "Copy AI prompt"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => downloadText("guest-list-template.csv", CSV_EXAMPLE)}>
              <Download /> CSV template
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/import-format" target="_blank" rel="noopener">
                Format guide <ExternalLink />
              </Link>
            </Button>
          </div>
        </div>
      </div>
  );
}

/* ---------- Step 2: preview and confirm ---------- */

type Fill = { whose?: string; relation?: string };

type PreviewState = {
  drafts: DraftParty[];
  /** Parties the file left without each tag (before "for the rest" fills them). */
  untagged: Record<TagKind, number>;
  checks: Map<string, DraftCheck>;
  chosen: DraftParty[];
  isPicked: (d: DraftParty) => boolean;
};

/** The drafts as adjusted in the preview (sizes), duplicate checks, and which are ticked. */
function usePreview(
  plan: Plan,
  parsed: ParsedImport | null,
  sizes: Record<string, number>,
  picked: Record<string, boolean>,
  mapped: Record<string, string>,
  fill: Fill,
): PreviewState | null {
  return useMemo(() => {
    if (!parsed) return null;
    const sized = parsed.parties.map((p): DraftParty => (sizes[p.key] ? { ...p, guests: resize(p.guests, sizes[p.key]), guessed: false } : p));
    const bare = resolveDrafts(sized, plan, { mapped });
    const untagged = { whose: bare.filter((d) => !d.whose).length, relation: bare.filter((d) => !d.relation).length };
    const drafts = resolveDrafts(sized, plan, { mapped, fill });
    const checks = checkDrafts(drafts, plan);
    const isPicked = (d: DraftParty) => picked[d.key] ?? !(checks.get(d.key)?.existing || checks.get(d.key)?.repeat);
    return { drafts, untagged, checks, chosen: drafts.filter(isPicked), isPicked };
  }, [plan, parsed, sizes, picked, mapped, fill]);
}

function PreviewBody({
  plan,
  parsed,
  preview,
  mode,
  setMode,
  setSizes,
  setPicked,
  createLists,
  setCreateLists,
  fallbackListId,
  setFallbackListId,
  mapped,
  setMapped,
  fill,
  setFill,
}: {
  plan: Plan;
  parsed: ParsedImport;
  preview: PreviewState;
  mode: LineMode;
  setMode: (m: LineMode) => void;
  setSizes: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setPicked: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  createLists: boolean;
  setCreateLists: (v: boolean) => void;
  fallbackListId: string;
  setFallbackListId: (v: string) => void;
  mapped: Record<string, string>;
  setMapped: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  fill: Fill;
  setFill: React.Dispatch<React.SetStateAction<Fill>>;
}) {
  const { drafts, checks, chosen, isPicked, untagged } = preview;
  const unmatched = unmatchedWhose(parsed.parties, plan);
  const whoseChoices = tagOptions(plan.settings, "whose").map((o) => ({ value: o.id, label: optionLabel(plan.settings, o) }));
  const people = chosen.reduce((n, d) => n + d.guests.length, 0);
  const newLists = newListNames(drafts, plan);
  const knownLists = new Map(plan.lists.map((l) => [normName(l.name), l.name]));
  const guessed = drafts.filter((d) => d.guessed).length;
  const dupes = drafts.filter((d) => checks.get(d.key)?.existing || checks.get(d.key)?.repeat).length;
  const alike = drafts.filter((d) => checks.get(d.key)?.similar?.level === "likely").length;
  const textual = drafts.some((d) => d.fromText);
  const split = plan.settings.splitBy !== "custom";
  const needsFallback = !split && plan.lists.length > 1 && drafts.some((d) => !d.list || (!createLists && !knownLists.has(normName(d.list))));
  const allOn = chosen.length === drafts.length;

  const listLabel = (d: DraftParty) => {
    if (split) return plan.lists.find((l) => l.id === listIdFor(plan, { id: "", name: "", listId: "", guests: [], whose: d.whose, relation: d.relation }))?.name;
    if (d.list && knownLists.has(normName(d.list))) return knownLists.get(normName(d.list));
    if (d.list && createLists) return d.list;
    return plan.lists.length > 1 || newLists.length ? plan.lists.find((l) => l.id === fallbackListId)?.name : null;
  };

  return (
      <div className="space-y-5">
        {(parsed.notes.length > 0 || guessed > 0 || dupes > 0 || alike > 0) && (
          <ul className="space-y-1.5 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
            {dupes > 0 && (
              <Note>
                {dupes} {dupes === 1 ? "party is" : "parties are"} already on your list or repeated, so {dupes === 1 ? "it's" : "they're"} unticked.
              </Note>
            )}
            {alike > 0 && (
              <Note>
                {alike} {alike === 1 ? "party looks" : "parties look"} like another one. Untick any you don&apos;t want, or import {alike === 1 ? "it" : "them"} and combine the two after.
              </Note>
            )}
            {guessed > 0 && (
              <Note>
                {guessed} {guessed === 1 ? "party has" : "parties have"} no size, so we guessed. Check the ones marked <span className="font-medium text-foreground">Size?</span>
              </Note>
            )}
            {parsed.notes.map((n) => (
              <Note key={n}>{n}</Note>
            ))}
          </ul>
        )}

        {textual && (
          <div className="space-y-2">
            <p className="text-sm font-medium">Each line is</p>
            <Segmented
              aria-label="Each line is"
              value={mode}
              onChange={setMode}
              options={[
                { value: "auto", label: "Auto" },
                { value: "person", label: "One person" },
                { value: "party", label: "A party" },
              ]}
              className="w-full sm:w-auto"
            />
            <p className="text-xs text-muted-foreground">
              {mode === "auto"
                ? "Lines with “&”, “+1”, “family” or a number are read as parties; the rest as one person."
                : mode === "person"
                  ? "Every line is one guest, and becomes a party of one."
                  : "Every line is a household. Names joined with & are split; unknown sizes are guessed."}
            </p>
          </div>
        )}

        {(unmatched.length > 0 || untagged.whose > 0) && needsPartnerNames(plan.settings) && <PartnerNamesCard plan={plan} compact />}

        {(unmatched.length > 0 || untagged.whose > 0 || untagged.relation > 0) && (
          <div className="divide-y rounded-lg border">
            {unmatched.map((u) => (
              <div key={u.text} className="space-y-2 p-3">
                <p className="text-sm">
                  <span className="font-medium">Whose guest is “{u.text}”?</span>{" "}
                  <span className="text-muted-foreground">
                    {u.count} {u.count === 1 ? "party" : "parties"}
                  </span>
                </p>
                <Chips
                  aria-label={`Whose guest “${u.text}” means`}
                  value={mapped[normName(u.text)]}
                  onChange={(v) =>
                    setMapped((m) => {
                      const next = { ...m };
                      if (v) next[normName(u.text)] = v;
                      else delete next[normName(u.text)];
                      return next;
                    })
                  }
                  options={whoseChoices}
                />
              </div>
            ))}
            {TAG_KINDS.filter((k) => untagged[k.kind] > 0).map((k) => (
              <div key={k.kind} className="space-y-2 p-3">
                <p className="text-sm">
                  <span className="font-medium">{k.label} for the rest</span>{" "}
                  <span className="text-muted-foreground">
                    {untagged[k.kind]} {untagged[k.kind] === 1 ? "party" : "parties"} without one · optional
                  </span>
                </p>
                <Chips
                  aria-label={`${k.label} for parties without one`}
                  value={fill[k.kind]}
                  onChange={(v) => setFill((f) => ({ ...f, [k.kind]: v }))}
                  options={tagOptions(plan.settings, k.kind).map((o) => ({ value: o.id, label: optionLabel(plan.settings, o) }))}
                />
              </div>
            ))}
          </div>
        )}

        {(newLists.length > 0 || needsFallback) && (
          <div className="divide-y rounded-lg border">
            {newLists.length > 0 && (
              <label className="flex cursor-pointer items-center gap-4 p-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">
                    Create {newLists.length === 1 ? "a list" : `${newLists.length} lists`}: {newLists.join(", ")}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">Set each list&apos;s share of seats in Setup.</span>
                </span>
                <Switch checked={createLists} onCheckedChange={setCreateLists} aria-label="Create new lists" />
              </label>
            )}
            {needsFallback && (
              <div className="space-y-2 p-3">
                <p className="text-sm font-medium">Parties without a list go on</p>
                <Segmented
                  aria-label="List for parties without one"
                  value={fallbackListId}
                  onChange={setFallbackListId}
                  options={plan.lists.map((l) => ({ value: l.id, label: l.name }))}
                  className="flex w-full overflow-x-auto"
                />
              </div>
            )}
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium">
              {chosen.length} of {drafts.length} selected · {people} {people === 1 ? "person" : "people"}
            </p>
            <Button
              variant="ghost"
              size="sm"
              className="-mr-2 text-muted-foreground"
              onClick={() => setPicked(Object.fromEntries(drafts.map((d) => [d.key, !allOn])))}
            >
              {allOn ? "Select none" : "Select all"}
            </Button>
          </div>
          <ul className="divide-y overflow-hidden rounded-lg border">
            {drafts.map((d, i) => (
              <DraftRow
                key={d.key}
                draft={d}
                index={i}
                on={isPicked(d)}
                list={listLabel(d)}
                tags={TAG_KINDS.map((k) => tagLabel(plan.settings, k.kind, k.kind === "whose" ? d.whose : d.relation))}
                check={checks.get(d.key)}
                onToggle={(v) => setPicked((p) => ({ ...p, [d.key]: v }))}
                onSize={(n) => setSizes((s) => ({ ...s, [d.key]: n }))}
              />
            ))}
          </ul>
          <p className="pt-1 text-xs text-muted-foreground">You can edit any party after importing. Names like “Guest 2” are placeholders you can rename.</p>
        </div>
      </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0">{children}</span>
    </li>
  );
}

function DraftRow({
  draft: d,
  index,
  on,
  list,
  tags,
  check,
  onToggle,
  onSize,
}: {
  draft: DraftParty;
  index: number;
  on: boolean;
  list: string | null | undefined;
  tags: (string | null)[];
  check: DraftCheck | undefined;
  onToggle: (v: boolean) => void;
  onSize: (n: number) => void;
}) {
  const id = `draft-${d.key}`;
  const named = d.guests.filter((g) => !g.unnamed).length;
  const adjustable = d.guessed || d.guests.some((g) => g.unnamed);
  const size = d.guests.length;
  return (
    <li
      className={cn("flex animate-rise items-start gap-3 bg-card py-3 pr-3 pl-4 transition-opacity duration-150", !on && "opacity-55")}
      style={{ animationDelay: `${Math.min(index, 10) * 25}ms` }}
    >
      <Checkbox id={id} checked={on} onCheckedChange={(v) => onToggle(v === true)} className="mt-0.5" aria-label={`Import ${d.name}`} />
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 truncate text-sm font-medium">{d.name}</span>
          {d.guessed && (
            <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-400">
              Size?
            </Badge>
          )}
          {check?.existing && <Badge variant="outline">Already on your list</Badge>}
          {check?.repeat && <Badge variant="outline">Repeated</Badge>}
          {check?.similar?.level === "likely" && <Badge variant="brand">Duplicate?</Badge>}
          {list && <Badge variant="secondary">{list}</Badge>}
          {tags.map((t) => t && t !== list && (
            <Badge key={t} variant="outline">
              {t}
            </Badge>
          ))}
        </label>
        <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">
          {d.guests.map((g, i) => (
            <span key={i}>
              {i > 0 && ", "}
              <span className={g.unnamed || g.plusOne ? "italic" : undefined}>{g.name}</span>
              {g.age !== "adult" && !g.plusOne && <span className="text-xs"> ({g.age})</span>}
            </span>
          ))}
        </p>
        {check?.similar && (
          <p className="mt-1 text-xs text-muted-foreground">
            {check.similar.level === "likely" ? "Looks like" : "Could be"} <span className="font-medium text-foreground">{check.similar.name}</span>{" "}
            {check.similar.inFile ? "in this import" : "on your list"}
          </p>
        )}
        {d.note && <p className="mt-1 truncate text-xs text-muted-foreground">{d.note}</p>}
      </div>
      {adjustable ? (
        <div className="flex shrink-0 items-center rounded-md border" role="group" aria-label={`Size of ${d.name}`}>
          <Button variant="ghost" size="icon-sm" disabled={size <= Math.max(1, named)} onClick={() => onSize(size - 1)} aria-label="One fewer">
            <Minus />
          </Button>
          <span className="w-6 text-center text-sm font-medium tabular-nums" aria-live="polite">
            {size}
          </span>
          <Button variant="ghost" size="icon-sm" disabled={size >= MAX_PARTY_SIZE} onClick={() => onSize(size + 1)} aria-label="One more">
            <Plus />
          </Button>
        </div>
      ) : (
        <span className="shrink-0 pt-0.5 text-sm text-muted-foreground tabular-nums">{size}</span>
      )}
    </li>
  );
}
