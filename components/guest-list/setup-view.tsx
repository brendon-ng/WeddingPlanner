"use client";

import { Check, Download, HardDrive, Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

import { setLists, unrankAll, updateSettings } from "@/lib/guest-list/actions";
import { type GuestListBucket, type KidsPolicy, METHOD_PRESETS, type Plan, emptyPlan, newId, normalizePlan } from "@/lib/guest-list/model";

import { usePlanStore } from "./plan-store";
import { AnimatedNumber } from "@/components/ui/motion";

import { PageHeader } from "./ui";

export function SetupView({ plan }: { plan: Plan }) {
  const store = usePlanStore();
  const { update } = store;
  const s = plan.settings;

  const applyPreset = (id: string) => {
    const preset = METHOD_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    // Reuse existing list ids in order so parties stay put where lists line up.
    const lists: GuestListBucket[] = preset.lists.map((l, i) => ({
      id: plan.lists[i]?.id ?? newId(),
      name: l.name,
      share: l.share,
    }));
    const dropping = plan.lists.length > lists.length && plan.parties.some((p) => !lists.some((l) => l.id === p.listId));
    if (dropping && !window.confirm("Parties on removed lists will move to the first list and need placing again. Continue?")) return;
    update((p) => setLists(p, lists));
  };

  const setList = (id: string, patch: Partial<GuestListBucket>) =>
    update((p) => setLists(p, p.lists.map((l) => (l.id === id ? { ...l, ...patch } : l))));

  const currentPreset = METHOD_PRESETS.find(
    (m) => m.lists.length === plan.lists.length && m.lists.every((l, i) => l.name === plan.lists[i]?.name),
  )?.id;

  return (
    <div className="space-y-10">
      <PageHeader title="Setup" description="How you're building the list, and who counts toward seats." />

      <Account />

      <section className="space-y-4">
        <SectionTitle title="Splitting the list" sub="Rank everyone together, or give each person or side their own list and a share of the seats." />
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
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-medium">Your lists</h3>
            {plan.lists.length > 1 && <span className="text-xs text-muted-foreground">Share of seats</span>}
          </div>
          <ul className="mt-3 space-y-2">
            {plan.lists.map((l) => (
              <li key={l.id} className="flex items-center gap-2">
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
                        if (
                          count &&
                          !window.confirm(`${count} parties will move to "${plan.lists.find((x) => x.id !== l.id)?.name}" and need placing again. Remove "${l.name}"?`)
                        )
                          return;
                        update((p) => setLists(p, p.lists.filter((x) => x.id !== l.id)));
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {plan.lists.length > 1 && <p className="mt-3 text-xs text-muted-foreground">Shares are relative. 40 / 40 / 20 gives the first two lists 40% of seats each.</p>}
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => update((p) => setLists(p, [...p.lists, { id: newId(), name: `List ${p.lists.length + 1}`, share: p.lists.length === 1 ? 50 : 20 }]))}
          >
            <Plus /> Add a list
          </Button>
        </Card>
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

      <DataSection plan={plan} />
    </div>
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

function Account() {
  const { persisted } = usePlanStore();
  return (
    <Card className="flex items-start gap-4 p-5">
      <span className="grid size-9 shrink-0 place-items-center rounded-md border bg-muted/50 text-muted-foreground">
        <HardDrive className="size-4" />
      </span>
      <div>
        <h2 className="text-sm font-medium">Saved in this browser</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your list stays on this device. Export a backup to keep a copy or move it elsewhere. Sign-in and sharing with your partner come next.
        </p>
        {!persisted && (
          <p className="mt-2 text-sm text-destructive">This browser is blocking storage (private mode?), so changes will be lost when you close it. Export a backup.</p>
        )}
      </div>
    </Card>
  );
}

function DataSection({ plan }: { plan: Plan }) {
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
      <SectionTitle title="Your data" sub="Backups are plain JSON files you can keep or move to another device." />
      <Card className="space-y-4 p-5">
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button variant="outline" onClick={exportJson}>
            <Download /> Export
          </Button>
          <Button variant="outline" onClick={() => file.current?.click()}>
            <Upload /> Import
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
                const next = normalizePlan(JSON.parse(await f.text()));
                if (!window.confirm(`Replace your current list with ${next.parties.length} parties from ${f.name}?`)) return;
                replace(next);
                setMsg(`Imported ${next.parties.length} parties.`);
              } catch {
                setMsg("That file isn't a guest list backup.");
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
