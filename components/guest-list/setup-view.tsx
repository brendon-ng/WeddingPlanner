"use client";

import { useRef, useState } from "react";

import { setLists, unrankAll, updateSettings } from "@/lib/guest-list/actions";
import { type GuestListBucket, type KidsPolicy, METHOD_PRESETS, type Plan, emptyPlan, newId, normalizePlan } from "@/lib/guest-list/model";

import { usePlanStore } from "./plan-store";
import { btnDanger, btnSecondary, card, field, input, muted } from "./ui";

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

  return (
    <div className="space-y-8">
      <Account />

      <section className="space-y-3">
        <h2 className="font-serif text-2xl">How are you splitting the list?</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {METHOD_PRESETS.map((m) => (
            <button
              key={m.id}
              onClick={() => applyPreset(m.id)}
              className={`${card} min-h-11 p-4 text-left transition hover:border-rose-400 dark:hover:border-rose-500`}
            >
              <span className="block font-medium">{m.name}</span>
              <span className={`mt-1 block text-sm ${muted}`}>{m.description}</span>
            </button>
          ))}
        </div>
        <div className={`${card} space-y-3 p-4`}>
          <h3 className="font-medium">Your lists</h3>
          {plan.lists.length > 1 && (
            <p className={`text-sm ${muted}`}>Shares are relative: 40 / 40 / 20 means the first two lists each get 40% of seats.</p>
          )}
          {plan.lists.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-2">
              <input className={`${field} min-w-0 flex-1 basis-full sm:basis-0`} aria-label="List name" value={l.name} onChange={(e) => setList(l.id, { name: e.target.value })} />
              {plan.lists.length > 1 && (
                <>
                  <label className="flex flex-1 items-center gap-2 text-sm sm:flex-none">
                    <span className={muted}>Share</span>
                    <input
                      className={`${field} w-20`}
                      inputMode="numeric"
                      aria-label={`${l.name} share`}
                      value={String(l.share)}
                      onChange={(e) => setList(l.id, { share: Number.parseInt(e.target.value.replace(/\D/g, "") || "0", 10) })}
                    />
                  </label>
                  <button
                    className={`${btnSecondary} px-3`}
                    aria-label={`Remove ${l.name}`}
                    onClick={() => {
                      const count = plan.parties.filter((p) => p.listId === l.id).length;
                      if (count && !window.confirm(`${count} parties will move to "${plan.lists.find((x) => x.id !== l.id)?.name}" and need placing again. Remove "${l.name}"?`)) return;
                      update((p) => setLists(p, p.lists.filter((x) => x.id !== l.id)));
                    }}
                  >
                    Remove
                  </button>
                </>
              )}
            </div>
          ))}
          <button
            className={btnSecondary}
            onClick={() => update((p) => setLists(p, [...p.lists, { id: newId(), name: `List ${p.lists.length + 1}`, share: p.lists.length === 1 ? 50 : 20 }]))}
          >
            + Add a list
          </button>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-serif text-2xl">Who counts</h2>
        <div className={`${card} space-y-4 p-4`}>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Kids</span>
            <select className={input} value={s.kids} onChange={(e) => update((p) => updateSettings(p, { kids: e.target.value as KidsPolicy }))}>
              <option value="all">Kids welcome</option>
              <option value="no-young-kids">Teens welcome, no children or infants</option>
              <option value="adults-only">Adults only</option>
            </select>
          </label>
          <Toggle
            label="Infants need a seat"
            hint="Many venues count every head; some don't count babies in arms."
            checked={s.infantsTakeSeat}
            onChange={(v) => update((p) => updateSettings(p, { infantsTakeSeat: v }))}
          />
          <Toggle
            label="Include plus-ones"
            hint="Turn off to see how many seats plus-ones are taking."
            checked={s.plusOnes}
            onChange={(v) => update((p) => updateSettings(p, { plusOnes: v }))}
          />
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Expected declines: {s.declinePercent}%</span>
            <input
              type="range"
              min={0}
              max={40}
              step={5}
              value={s.declinePercent}
              onChange={(e) => update((p) => updateSettings(p, { declinePercent: Number(e.target.value) }))}
              className="h-11 w-full accent-rose-700"
            />
            <span className={`block text-xs ${muted}`}>Lets you invite past the venue size. 10–20% is common; 0% is safest.</span>
          </label>
        </div>
      </section>

      <DataSection plan={plan} />
    </div>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3">
      <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-rose-700" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className={`block text-xs ${muted}`}>{hint}</span>
      </span>
    </label>
  );
}

function Account() {
  const { persisted } = usePlanStore();
  return (
    <section className={`${card} p-4`}>
      <h2 className="font-medium">Saved in this browser</h2>
      <p className={`mt-1 text-sm ${muted}`}>
        Your list stays on this device and browser. Use Export backup below to keep a copy or move it to another device. Sign-in and sharing with your partner are coming next.
      </p>
      {!persisted && (
        <p className="mt-2 text-sm text-red-700 dark:text-red-300">This browser is blocking storage (private mode?), so changes will be lost when you close it. Export a backup.</p>
      )}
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
    <section className="space-y-3">
      <h2 className="font-serif text-2xl">Your data</h2>
      <div className={`${card} space-y-3 p-4`}>
        <div className="flex flex-wrap gap-2">
          <button className={btnSecondary} onClick={exportJson}>
            Export backup
          </button>
          <button className={btnSecondary} onClick={() => file.current?.click()}>
            Import backup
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
        {msg && <p className={`text-sm ${muted}`}>{msg}</p>}
        <div className="flex flex-wrap gap-2 border-t border-stone-200 pt-3 dark:border-stone-800">
          <button
            className={btnSecondary}
            disabled={plan.parties.length === 0}
            onClick={() => window.confirm("Clear every ranking? Your parties and guests stay; you'll place each one again.") && update(unrankAll)}
          >
            Re-rank everyone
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
