"use client";

import { useRef, useState } from "react";

import { setLists, unrankAll, updateSettings } from "@/lib/guest-list/actions";
import { type GuestListBucket, type KidsPolicy, METHOD_PRESETS, type Plan, emptyPlan, newId, normalizePlan } from "@/lib/guest-list/model";

import { usePlanStore } from "./plan-store";
import { ICON, Icon, btnDanger, btnSecondary, card, cardButton, eyebrow, field, iconBtn, muted } from "./ui";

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
    <div className="space-y-12">
      <div>
        <p className={eyebrow}>Setup</p>
        <h1 className="mt-1.5 font-serif text-4xl font-semibold">How you&apos;re building the list</h1>
      </div>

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
                className={`${cardButton} relative p-5 text-left ${on ? "border-accent ring-4 ring-accent/10" : ""}`}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="font-medium">{m.name}</span>
                  <span
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border transition ${on ? "border-accent bg-accent text-accent-ink" : "border-line-strong"}`}
                    aria-hidden
                  >
                    {on && <Icon d={ICON.check} className="h-3.5 w-3.5" />}
                  </span>
                </span>
                <span className={`mt-1.5 block text-sm leading-relaxed ${muted}`}>{m.description}</span>
              </button>
            );
          })}
        </div>

        <div className={`${card} p-5`}>
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="font-medium">Your lists</h3>
            {plan.lists.length > 1 && <span className="text-xs text-faint">Share of seats</span>}
          </div>
          <ul className="mt-3 space-y-2">
            {plan.lists.map((l) => {
              return (
                <li key={l.id} className="flex items-center gap-2">
                  <input
                    className={`${field} min-w-0 flex-1`}
                    aria-label="List name"
                    value={l.name}
                    enterKeyHint="done"
                    onChange={(e) => setList(l.id, { name: e.target.value })}
                    onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  />
                  {plan.lists.length > 1 && (
                    <>
                      <input
                        className={`${field} w-16 text-right tabular-nums`}
                        inputMode="numeric"
                        enterKeyHint="done"
                        aria-label={`${l.name} share`}
                        value={String(l.share)}
                        onChange={(e) => setList(l.id, { share: Number.parseInt(e.target.value.replace(/\D/g, "").slice(0, 3) || "0", 10) })}
                        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      />
                      <button
                        className={iconBtn}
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
                        <Icon d={ICON.trash} className="h-[18px] w-[18px]" />
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          {plan.lists.length > 1 && (
            <p className="mt-3 text-xs text-faint">Shares are relative. 40 / 40 / 20 gives the first two lists 40% of seats each.</p>
          )}
          <button
            className={`${btnSecondary} mt-4`}
            onClick={() => update((p) => setLists(p, [...p.lists, { id: newId(), name: `List ${p.lists.length + 1}`, share: p.lists.length === 1 ? 50 : 20 }]))}
          >
            <Icon d={ICON.plus} className="h-4 w-4" /> Add a list
          </button>
        </div>
      </section>

      <section className="space-y-4">
        <SectionTitle title="Who counts toward seats" sub="Change these any time. Every total updates instantly." />
        <div className={`${card} divide-y divide-line`}>
          <div className="p-5">
            <p className="font-medium">Kids</p>
            <div className="mt-3 grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1" role="radiogroup" aria-label="Kids">
              {(
                [
                  ["all", "Welcome"],
                  ["no-young-kids", "Teens only"],
                  ["adults-only", "Adults only"],
                ] as [KidsPolicy, string][]
              ).map(([v, label]) => (
                <button
                  key={v}
                  role="radio"
                  aria-checked={s.kids === v}
                  onClick={() => update((p) => updateSettings(p, { kids: v }))}
                  className={`min-h-11 rounded-xl px-2 text-sm font-medium transition active:scale-[0.97] ${
                    s.kids === v ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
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
              <p className="font-medium">Expected declines</p>
              <p className="font-serif text-2xl font-semibold tabular-nums text-accent">{s.declinePercent}%</p>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              step={5}
              value={s.declinePercent}
              aria-label="Expected declines"
              onChange={(e) => update((p) => updateSettings(p, { declinePercent: Number(e.target.value) }))}
              className="mt-2 h-11 w-full cursor-pointer"
            />
            <p className={`text-sm ${muted}`}>Lets you invite past the venue size. 10 to 20% is common; 0% is the safe choice.</p>
          </div>
        </div>
      </section>

      <DataSection plan={plan} />
    </div>
  );
}

function SectionTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <div>
      <h2 className="font-serif text-[28px] leading-tight font-semibold">{title}</h2>
      <p className={`mt-1 text-sm ${muted}`}>{sub}</p>
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center gap-4 p-5 text-left transition-colors active:bg-surface-2"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        <span className={`mt-0.5 block text-sm ${muted}`}>{hint}</span>
      </span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 ${checked ? "bg-accent" : "bg-line-strong"}`} aria-hidden>
        <span
          className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow-card transition-transform duration-200 ease-[var(--ease-out-soft)] ${
            checked ? "translate-x-5" : ""
          }`}
        />
      </span>
    </button>
  );
}

function Account() {
  const { persisted } = usePlanStore();
  return (
    <section className={`${card} flex items-start gap-4 p-5`}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
        <Icon d="M5 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM9 5v4h6V5" />
      </span>
      <div>
        <h2 className="font-medium">Saved in this browser</h2>
        <p className={`mt-1 text-sm leading-relaxed ${muted}`}>
          Your list stays on this device. Export a backup to keep a copy or move it elsewhere. Sign-in and sharing with your partner come next.
        </p>
        {!persisted && (
          <p className="mt-2 text-sm text-danger">This browser is blocking storage (private mode?), so changes will be lost when you close it. Export a backup.</p>
        )}
      </div>
    </section>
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
      <div className={`${card} space-y-4 p-5`}>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <button className={btnSecondary} onClick={exportJson}>
            <Icon d={ICON.download} className="h-4 w-4" /> Export
          </button>
          <button className={btnSecondary} onClick={() => file.current?.click()}>
            <Icon d={ICON.upload} className="h-4 w-4" /> Import
          </button>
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
          <p role="status" className={`text-sm ${muted}`}>
            {msg}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 border-t border-line pt-4 sm:flex">
          <button
            className={btnSecondary}
            disabled={plan.parties.length === 0}
            onClick={() => window.confirm("Clear every ranking? Your parties and guests stay; you'll place each one again.") && update(unrankAll)}
          >
            <Icon d={ICON.refresh} className="h-4 w-4" /> Re-rank all
          </button>
          <button
            className={btnDanger}
            disabled={plan.parties.length === 0}
            onClick={() => window.confirm("Delete every party and start over? Export a backup first if you might want it.") && replace({ ...emptyPlan(), title: plan.title })}
          >
            Start over
          </button>
        </div>
      </div>
    </section>
  );
}
