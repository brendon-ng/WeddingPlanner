"use client";

import { Check, Download, FileUp, Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import { MultiChips } from "@/components/ui/chips";
import { setLists, setPartners, setTagOptions, unrankAll, updateSettings } from "@/lib/guest-list/actions";
import {
  type GuestListBucket,
  type KidsPolicy,
  METHOD_PRESETS,
  type Plan,
  type SplitBy,
  TAG_KINDS,
  type TagKind,
  emptyPlan,
  newId,
  normalizePlan,
  optionLabel,
  presetListName,
  tagOptions,
} from "@/lib/guest-list/model";

import { AccountCard } from "./account";
import { usePlanStore } from "./plan-store";
import { AnimatedNumber } from "@/components/ui/motion";

import { PageHeader } from "./ui";

export function SetupView({ plan, onImport }: { plan: Plan; onImport: () => void }) {
  const store = usePlanStore();
  const { update } = store;
  const s = plan.settings;
  const split = s.splitBy;
  const splitKind = TAG_KINDS.find((k) => k.kind === split);

  const applyPreset = (id: string) => {
    const preset = METHOD_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    // Reuse existing list ids in order so parties stay put where lists line up.
    const lists: GuestListBucket[] = preset.lists.map((l, i) => ({
      id: plan.lists[i]?.id ?? newId(),
      name: presetListName(s, l.name),
      share: l.share,
      ...(l.values ? { values: l.values } : {}),
    }));
    update((p) => setLists(p, lists, preset.splitBy));
  };

  const setList = (id: string, patch: Partial<GuestListBucket>) =>
    update((p) => setLists(p, p.lists.map((l) => (l.id === id ? { ...l, ...patch } : l))));

  /** A tag choice sits on one list at a time: turning it on here takes it off the others. */
  const setValues = (id: string, values: string[]) =>
    update((p) =>
      setLists(
        p,
        p.lists.map((l) => (l.id === id ? { ...l, values } : { ...l, values: (l.values ?? []).filter((v) => !values.includes(v)) })),
      ),
    );

  const currentPreset = METHOD_PRESETS.find(
    (m) =>
      m.splitBy === split &&
      m.lists.length === plan.lists.length &&
      m.lists.every((l, i) => presetListName(s, l.name) === plan.lists[i]?.name && (l.values ?? []).join() === (plan.lists[i]?.values ?? []).join()),
  )?.id;
  const untagged = splitKind ? plan.parties.filter((p) => !(split === "whose" ? p.whose : p.relation)).length : 0;

  return (
    <div className="space-y-10">
      <PageHeader title="Setup" description="How you're building the list, and who counts toward seats." />

      <AccountCard />

      <section className="space-y-4">
        <SectionTitle title="The couple" sub="Your first names label whose guest each party is." />
        <Card className="grid gap-3 p-5 sm:grid-cols-2">
          {([0, 1] as const).map((i) => (
            <label key={i} className="space-y-2">
              <span className="block text-sm font-medium">{i === 0 ? "One partner" : "The other partner"}</span>
              <CommitInput
                value={s.partners[i]}
                placeholder="First name"
                autoComplete="off"
                autoCapitalize="words"
                onCommit={(v) => update((p) => setPartners(p, i === 0 ? [v, p.settings.partners[1]] : [p.settings.partners[0], v]))}
              />
            </label>
          ))}
        </Card>
      </section>

      <section className="space-y-4">
        <SectionTitle
          title="Splitting the list"
          sub="Rank everyone together, or give each side its own list and a share of the seats. Switch any time: rankings carry over."
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {METHOD_PRESETS.map((m) => {
            const on = currentPreset === m.id;
            return (
              <button
                key={m.id}
                onClick={() => !on && applyPreset(m.id)}
                aria-pressed={on}
                className={cn(
                  "relative rounded-xl border bg-card p-4 text-left shadow-xs outline-none transition-[border-color,box-shadow,transform] hover:border-foreground/20 focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-[0.99]",
                  on && "border-foreground ring-1 ring-foreground hover:border-foreground",
                )}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="text-sm font-medium">{m.name}</span>
                  <span
                    className={cn("grid size-4 shrink-0 place-items-center rounded-full border transition-colors", on && "border-primary bg-primary text-primary-foreground")}
                    aria-hidden
                  >
                    {on && <Check className="size-3" strokeWidth={3} />}
                  </span>
                </span>
                <span className="mt-1 block text-sm text-muted-foreground">{m.description}</span>
              </button>
            );
          })}
        </div>

        <Card className="p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-sm font-medium">Your lists</h3>
            {plan.lists.length > 1 && (
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
              <span className="text-xs text-muted-foreground">Parties go on a list by</span>
              <Segmented
                aria-label="Parties go on a list by"
                value={split}
                onChange={(v) => {
                  const kind = v as SplitBy;
                  // Starting a split by a tag: every choice on the first list until it's sorted.
                  const options = kind === "custom" ? [] : tagOptions(s, kind).map((o) => o.id);
                  update((p) =>
                    setLists(
                      p,
                      p.lists.map((l, i) => (kind === "custom" ? l : { ...l, values: i === 0 ? options : [] })),
                      kind,
                    ),
                  );
                }}
                options={[
                  { value: "custom", label: "Your pick" },
                  { value: "whose", label: "Whose guest" },
                  { value: "relation", label: "Relationship" },
                ]}
                className="w-full sm:w-auto"
              />
              </div>
            )}
          </div>
          <ul className="mt-4 space-y-4">
            {plan.lists.map((l) => (
              <li key={l.id} className={cn("space-y-3", splitKind && "rounded-lg border p-3")}>
                <div className="flex items-center gap-2">
                  <Input
                    className="flex-1"
                    aria-label="List name"
                    value={l.name}
                    enterKeyHint="done"
                    onChange={(e) => setList(l.id, { name: e.target.value })}
                    onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  />
                  {plan.lists.length > 1 && (
                    <>
                      <Input
                        className="w-16 text-right tabular-nums"
                        inputMode="numeric"
                        enterKeyHint="done"
                        aria-label={`${l.name} share`}
                        value={String(l.share)}
                        onChange={(e) => setList(l.id, { share: Number.parseInt(e.target.value.replace(/\D/g, "").slice(0, 3) || "0", 10) })}
                        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground"
                        aria-label={`Remove ${l.name}`}
                        onClick={() => {
                          const count = plan.parties.filter((p) => p.listId === l.id).length;
                          const to = plan.lists.find((x) => x.id !== l.id)?.name;
                          if (count && !window.confirm(`${count} ${count === 1 ? "party moves" : "parties move"} to "${to}" and wait to be placed there. Remove "${l.name}"?`)) return;
                          update((p) => {
                            const rest = p.lists.filter((x) => x.id !== l.id);
                            // Its tag choices go to the first remaining list.
                            const freed = l.values ?? [];
                            return setLists(p, rest.map((x, i) => (i === 0 && freed.length ? { ...x, values: [...(x.values ?? []), ...freed] } : x)));
                          });
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </>
                  )}
                </div>
                {splitKind && (
                  <MultiChips
                    aria-label={`${splitKind.label} on ${l.name}`}
                    value={l.values ?? []}
                    onChange={(v) => setValues(l.id, v)}
                    options={tagOptions(s, splitKind.kind).map((o) => ({ value: o.id, label: optionLabel(s, o) }))}
                  />
                )}
              </li>
            ))}
          </ul>
          <div className="mt-3 space-y-1 text-xs text-muted-foreground">
            {plan.lists.length > 1 && <p>Shares are relative. 40 / 40 / 20 gives the first two lists 40% of seats each.</p>}
            {splitKind && <p>Tap the {splitKind.label.toLowerCase()} choices each list holds. Untagged parties go on the first list.</p>}
            {untagged > 0 && (
              <p className="font-medium text-foreground">
                {untagged} {untagged === 1 ? "party has" : "parties have"} no {splitKind?.label.toLowerCase()} tag yet, so {untagged === 1 ? "it's" : "they're"} on{" "}
                {plan.lists[0].name}.
              </p>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => update((p) => setLists(p, [...p.lists, { id: newId(), name: `List ${p.lists.length + 1}`, share: p.lists.length === 1 ? 50 : 20, ...(splitKind ? { values: [] } : {}) }]))}
          >
            <Plus /> Add a list
          </Button>
        </Card>
      </section>

      <section className="space-y-4">
        <SectionTitle title="Tags" sub="Optional on every party. They never change the ranking; they show who makes up the list at any cutoff." />
        <div className="grid gap-3 md:grid-cols-2">
          {TAG_KINDS.map(({ kind, label }) => (
            <TagEditor key={kind} plan={plan} kind={kind} title={label} />
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <SectionTitle title="Who counts toward seats" sub="Change these any time. Every total updates instantly." />
        <Card className="divide-y">
          <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium">Kids</p>
              <p className="text-sm text-muted-foreground">Who under 18 gets a seat.</p>
            </div>
            <Segmented
              aria-label="Kids"
              value={s.kids}
              onChange={(v) => update((p) => updateSettings(p, { kids: v as KidsPolicy }))}
              options={[
                { value: "all", label: "Welcome" },
                { value: "no-young-kids", label: "Teens only" },
                { value: "adults-only", label: "Adults only" },
              ]}
              className="w-full sm:w-auto"
            />
          </div>
          <Toggle
            label="Infants need a seat"
            hint="Many venues count every head. Some don't count babies in arms."
            checked={s.infantsTakeSeat}
            onChange={(v) => update((p) => updateSettings(p, { infantsTakeSeat: v }))}
          />
          <Toggle
            label="Include plus-ones"
            hint="Turn off to see how many seats plus-ones are taking."
            checked={s.plusOnes}
            onChange={(v) => update((p) => updateSettings(p, { plusOnes: v }))}
          />
          <div className="p-5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-medium">Expected declines</p>
              <p className="text-sm font-medium tabular-nums">
                <AnimatedNumber value={s.declinePercent} />%
              </p>
            </div>
            <Slider
              min={0}
              max={40}
              step={5}
              value={[s.declinePercent]}
              aria-label="Expected declines"
              onValueChange={([v]) => update((p) => updateSettings(p, { declinePercent: v }))}
              className="mt-1"
            />
            <p className="text-sm text-muted-foreground">Lets you invite past the venue size. 10 to 20% is common; 0% is the safe choice.</p>
          </div>
        </Card>
      </section>

      <DataSection plan={plan} onImport={onImport} />
    </div>
  );
}

/** A text field that saves on blur or Enter, so a half-typed name never relabels everything mid-word. */
function CommitInput({
  value,
  onCommit,
  ...props
}: { value: string; onCommit: (v: string) => void } & Omit<React.ComponentProps<typeof Input>, "value" | "onChange">) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== value) onCommit(draft.trim());
    setDraft(null);
  };
  return (
    <Input
      {...props}
      value={draft ?? value}
      enterKeyHint="done"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

/** Rename, add or remove the choices for one tag. Built-in choices follow the partners' names until renamed. */
function TagEditor({ plan, kind, title }: { plan: Plan; kind: TagKind; title: string }) {
  const { update } = usePlanStore();
  const s = plan.settings;
  const options = tagOptions(s, kind);
  const counts = new Map<string, number>();
  for (const p of plan.parties) {
    const v = kind === "whose" ? p.whose : p.relation;
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const set = (next: typeof options) => update((p) => setTagOptions(p, kind, next));
  return (
    <Card className="p-5">
      <h3 className="text-sm font-medium">{title}</h3>
      <ul className="mt-3 space-y-2">
        {options.map((o) => (
          <li key={o.id} className="flex items-center gap-2">
            <CommitInput
              className="flex-1"
              aria-label={`${title} choice`}
              value={optionLabel(s, o)}
              onCommit={(v) => {
                // Typing a built-in's own label back (or clearing it) restores the automatic name.
                const auto = optionLabel(s, { ...o, name: "" });
                set(options.map((x) => (x.id === o.id ? { ...x, name: !v || v === auto ? "" : v } : x)));
              }}
            />
            <span className="w-8 shrink-0 text-right text-xs text-muted-foreground tabular-nums" title="Parties with this tag">
              {counts.get(o.id) ?? ""}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground"
              aria-label={`Remove ${optionLabel(s, o)}`}
              disabled={options.length <= 1}
              onClick={() => {
                const n = counts.get(o.id) ?? 0;
                if (n && !window.confirm(`${n} ${n === 1 ? "party loses" : "parties lose"} the "${optionLabel(s, o)}" tag. Remove it?`)) return;
                set(options.filter((x) => x.id !== o.id));
              }}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="outline" size="sm" className="mt-4" onClick={() => set([...options, { id: newId(), name: `New ${kind === "whose" ? "group" : "type"}` }])}>
        <Plus /> Add a choice
      </Button>
    </Card>
  );
}

function SectionTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="space-y-1">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="text-sm text-muted-foreground">{sub}</p>
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = label.toLowerCase().replace(/\W+/g, "-");
  return (
    <div className="flex items-center gap-4 p-5">
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="block text-sm font-medium">{label}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{hint}</span>
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function DataSection({ plan, onImport }: { plan: Plan; onImport: () => void }) {
  const { update, replace } = usePlanStore();
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `guest-list-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-4">
      <SectionTitle title="Your data" sub="Bring in a guest list you already have, or keep a backup of everything here." />
      <Card className="space-y-4 p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium">Import a guest list</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              CSV, JSON or a plain list. Adds parties unranked.{" "}
              <Link href="/import-format" className="font-medium text-foreground underline underline-offset-4">
                Format guide
              </Link>
            </p>
          </div>
          <Button variant="outline" onClick={onImport} className="sm:w-auto">
            <FileUp /> Import list
          </Button>
        </div>
        <div className="border-t pt-4">
          <p className="text-sm font-medium">Backup</p>
          <p className="mt-0.5 text-sm text-muted-foreground">A JSON file of everything, rankings included. Restoring replaces your current list.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button variant="outline" onClick={exportJson}>
            <Download /> Export backup
          </Button>
          <Button variant="outline" onClick={() => file.current?.click()}>
            <Upload /> Restore backup
          </Button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const raw = JSON.parse(await f.text());
                if (!raw || !Array.isArray(raw.parties) || !Array.isArray(raw.lists)) throw new Error("not a backup");
                const next = normalizePlan(raw);
                if (!window.confirm(`Replace your current list with ${next.parties.length} parties from ${f.name}?`)) return;
                replace(next);
                setMsg(`Imported ${next.parties.length} parties.`);
              } catch {
                setMsg("That file isn't a backup from this app. To bring in a guest list, use Import list above.");
              }
            }}
          />
        </div>
        {msg && (
          <p role="status" className="text-sm text-muted-foreground">
            {msg}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 border-t pt-4 sm:flex">
          <Button
            variant="outline"
            disabled={plan.parties.length === 0}
            onClick={() => window.confirm("Clear every ranking? Your parties and guests stay; you'll place each one again.") && update(unrankAll)}
          >
            <RotateCcw /> Re-rank all
          </Button>
          <Button
            variant="outline"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={plan.parties.length === 0}
            onClick={() => window.confirm("Delete every party and start over? Export a backup first if you might want it.") && replace({ ...emptyPlan(), title: plan.title })}
          >
            Start over
          </Button>
        </div>
      </Card>
    </section>
  );
}
