"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { addParty, deleteParty, nudgeParty, placeParty, updateParty, updateSettings } from "@/lib/guest-list/actions";
import { mergedOrder, partyHeadcount, unrankedParties } from "@/lib/guest-list/counting";
import { type Party, type Plan } from "@/lib/guest-list/model";
import { type Answer, type Placement, type StartHint, answer, insertionIndex, isDone, startPlacement, undo } from "@/lib/guest-list/placement";
import { samplePlan } from "@/lib/guest-list/sample";

import { CompareView, HintPicker } from "./compare";
import { PartyForm } from "./party-form";
import { PartySheet } from "./party-sheet";
import { PlanProvider, usePlanStore } from "./plan-store";
import { RankingView } from "./ranking-view";
import { SetupView } from "./setup-view";
import { ICON, Icon, SeatBadge, btnPrimary, btnSecondary, card, cardButton, eyebrow, haptic, iconBtn, muted, useKeyboardOpen } from "./ui";
import { VenueView } from "./venue-view";

type Tab = "rank" | "list" | "venue" | "setup";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "rank", label: "Rank", icon: "M7 4v16M7 4 3 8M7 4l4 4M17 20V4m0 16-4-4m4 4 4-4" },
  { id: "list", label: "List", icon: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" },
  { id: "venue", label: "Venue", icon: "M3 21h18M5 21V10l7-6 7 6v11M10 21v-6h4v6" },
  { id: "setup", label: "Setup", icon: "M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6" },
];

export function GuestRanker() {
  return (
    <PlanProvider>
      <RankerApp />
    </PlanProvider>
  );
}

/** Commits a finished placement into the live ranking, anchored on its neighbour in case the list changed meanwhile. */
function commitPlacement(plan: Plan, pl: Placement): Plan {
  const party = plan.parties.find((p) => p.id === pl.partyId);
  if (!party) return plan;
  const current = (plan.ranks[party.listId] ?? []).filter((id) => id !== pl.partyId);
  const anchor = pl.ranked[insertionIndex(pl)];
  let index = anchor ? current.indexOf(anchor) : current.length;
  if (index < 0) index = current.length;
  return placeParty(plan, pl.partyId, index);
}

function RankerApp() {
  const { plan, update, replace } = usePlanStore();
  const [tab, setTabState] = useState<Tab>("rank");
  const [form, setForm] = useState<{ party: Party | null } | null>(null);
  const [hintFor, setHintFor] = useState<string | null>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const [toast, setToast] = useState<{ id: string; key: number } | null>(null);
  const keyboardOpen = useKeyboardOpen();

  const order = useMemo(() => (plan ? mergedOrder(plan) : []), [plan]);

  const setTab = (t: Tab) => {
    setTabState(t);
    window.scrollTo({ top: 0 });
  };

  // The "placed" confirmation fades away on its own.
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const finish = useCallback(
    (pl: Placement) => {
      update((p) => commitPlacement(p, pl));
      setPlacement(null);
      setToast({ id: pl.partyId, key: Date.now() });
      haptic(14);
    },
    [update],
  );

  const begin = useCallback(
    (party: Party, hint: StartHint) => {
      if (!plan) return;
      const pl = startPlacement(party.id, plan.ranks[party.listId] ?? [], hint);
      setHintFor(null);
      setSheet(null);
      setTabState("rank");
      window.scrollTo({ top: 0 });
      if (isDone(pl)) finish(pl);
      else {
        setToast(null);
        setPlacement(pl);
      }
    },
    [plan, finish],
  );

  const onAnswer = (a: Answer) => {
    if (!placement) return;
    const next = answer(placement, a);
    if (isDone(next)) finish(next);
    else setPlacement(next);
  };

  if (!plan) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent" aria-label="Loading" />
      </div>
    );
  }

  const unranked = unrankedParties(plan);
  const byId = new Map(plan.parties.map((p) => [p.id, p]));
  const sheetParty = sheet ? byId.get(sheet) : undefined;
  const hintParty = hintFor ? byId.get(hintFor) : undefined;
  const rankedOthers = (party: Party) => (plan.ranks[party.listId] ?? []).filter((id) => id !== party.id).length;
  /** Starts placing a party: a quick "roughly where" pick first once the list is long enough to matter. */
  const place = (party: Party) => (rankedOthers(party) >= 4 ? setHintFor(party.id) : begin(party, "unsure"));
  const toastEntry = toast ? order.find((e) => e.party.id === toast.id) : undefined;
  const totalSeats = order[order.length - 1]?.cumulative.seats ?? 0;
  const tabIndex = TABS.findIndex((t) => t.id === tab);
  const comparing = tab === "rank" && placement !== null;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-paper/85 pt-[env(safe-area-inset-top)] backdrop-blur-md supports-[backdrop-filter]:bg-paper/70">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:h-16 sm:px-6">
          <button
            onClick={() => setTab("rank")}
            className="-ml-1 flex min-h-11 items-center gap-2.5 rounded-full pr-2 pl-1 transition active:scale-[0.98]"
            aria-label="The Cutoff, home"
          >
            <Monogram />
            <span className="font-serif text-[22px] leading-none font-semibold tracking-tight">The Cutoff</span>
          </button>
          <nav aria-label="Sections" className="relative hidden rounded-full border border-line bg-surface-2/80 p-1 sm:block">
            <span
              aria-hidden
              className="absolute top-1 bottom-1 left-1 w-[calc((100%-0.5rem)/4)] rounded-full bg-surface shadow-card transition-transform duration-300 ease-[var(--ease-out-soft)]"
              style={{ transform: `translateX(${tabIndex * 100}%)` }}
            />
            <ul className="relative grid grid-cols-4">
              {TABS.map((t) => (
                <li key={t.id}>
                  <button
                    onClick={() => setTab(t.id)}
                    aria-current={tab === t.id ? "page" : undefined}
                    className={`flex h-9 w-24 items-center justify-center gap-1.5 rounded-full text-sm font-medium transition-colors active:scale-[0.97] ${
                      tab === t.id ? "text-ink" : "text-muted hover:text-ink"
                    }`}
                  >
                    <Icon d={t.icon} className="h-4 w-4" />
                    {t.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          {(tab === "rank" || tab === "list") && plan.parties.length > 0 && !comparing ? (
            <button className={`${iconBtn} border border-line bg-surface text-ink! sm:hidden`} onClick={() => setForm({ party: null })} aria-label="Add a party">
              <Icon d={ICON.plus} />
            </button>
          ) : (
            <span className="w-11 sm:hidden" />
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-5 pb-[calc(96px+env(safe-area-inset-bottom))] sm:px-6 sm:pt-10 sm:pb-20">
        <div key={comparing ? "compare" : tab} className="animate-rise">
          {tab === "rank" &&
            (placement ? (
              <CompareView
                plan={plan}
                placement={placement}
                onAnswer={onAnswer}
                onUndo={() => setPlacement(undo(placement))}
                onSkip={() => setPlacement(null)}
              />
            ) : plan.parties.length === 0 ? (
              <Welcome onAdd={() => setForm({ party: null })} onSample={() => replace(samplePlan())} />
            ) : (
              <RankHome
                plan={plan}
                rankedCount={order.length}
                totalSeats={totalSeats}
                unranked={unranked}
                onAdd={() => setForm({ party: null })}
                onPlace={place}
                onOpen={setSheet}
                onTab={setTab}
              />
            ))}
          {tab === "list" && <RankingView plan={plan} onOpen={setSheet} highlightId={toast?.id ?? null} />}
          {tab === "venue" && <VenueView plan={plan} onOpen={setSheet} onSettings={(patch) => update((p) => updateSettings(p, patch))} />}
          {tab === "setup" && <SetupView plan={plan} />}
        </div>
      </main>

      {/* Phone tab bar. Slides away while the keyboard is up so it never floats over a field. */}
      <nav
        aria-label="Sections"
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-line/80 bg-paper/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md transition-transform duration-300 ease-[var(--ease-out-soft)] sm:hidden ${
          keyboardOpen ? "translate-y-full" : ""
        }`}
      >
        <span
          aria-hidden
          className="absolute top-0 left-0 h-0.5 w-1/4 transition-transform duration-300 ease-[var(--ease-out-soft)]"
          style={{ transform: `translateX(${tabIndex * 100}%)` }}
        >
          <span className="mx-auto block h-full w-8 rounded-full bg-accent" />
        </span>
        <ul className="grid grid-cols-4">
          {TABS.map((t) => (
            <li key={t.id}>
              <button
                onClick={() => {
                  haptic(5);
                  setTab(t.id);
                }}
                aria-current={tab === t.id ? "page" : undefined}
                className={`flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium tracking-wide transition-[color,transform] active:scale-90 ${
                  tab === t.id ? "text-accent" : "text-muted"
                }`}
              >
                <Icon d={t.icon} className="h-[22px] w-[22px]" />
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {toast && toastEntry && !placement && !form && !sheetParty && !hintParty && (
        <div
          key={toast.key}
          role="status"
          className={`fixed inset-x-3 z-40 mx-auto max-w-md animate-pop sm:bottom-8 ${keyboardOpen ? "bottom-3" : "bottom-[calc(76px+env(safe-area-inset-bottom))]"}`}
        >
          <div className="flex items-center gap-3 rounded-2xl bg-ink py-2.5 pr-2.5 pl-4 text-paper shadow-lift">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-paper/15">
              <Icon d={ICON.check} className="h-4 w-4" />
            </span>
            <p className="min-w-0 flex-1 text-sm leading-snug">
              <span className="font-semibold">{toastEntry.party.name}</span> placed #{toastEntry.position}.{" "}
              <span className="opacity-75">{toastEntry.cumulative.seats} seats through here.</span>
            </p>
            {unranked.length > 0 ? (
              <button
                className="min-h-11 shrink-0 rounded-full bg-paper px-4 text-sm font-semibold text-ink transition active:scale-95"
                onClick={() => place(unranked[0])}
              >
                Next
              </button>
            ) : (
              <button className="min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold transition active:scale-95" onClick={() => setTab("list")}>
                View
              </button>
            )}
          </div>
        </div>
      )}

      {form && (
        <PartyForm
          plan={plan}
          party={form.party}
          defaultListId={plan.lists[0].id}
          onClose={() => setForm(null)}
          onSave={(party) => {
            if (form.party) {
              update((p) => updateParty(p, party.id, party));
              setForm(null);
            } else {
              update((p) => addParty(p, party));
              setForm(null);
              place(party);
            }
          }}
        />
      )}
      {hintParty && (
        <HintPicker party={hintParty} rankedCount={rankedOthers(hintParty)} onPick={(hint) => begin(hintParty, hint)} onClose={() => setHintFor(null)} />
      )}
      {sheetParty && (
        <PartySheet
          plan={plan}
          party={sheetParty}
          entry={order.find((e) => e.party.id === sheetParty.id)}
          onClose={() => setSheet(null)}
          onEdit={() => {
            setSheet(null);
            setForm({ party: sheetParty });
          }}
          onRerank={() => {
            setSheet(null);
            place(sheetParty);
          }}
          onNudge={(d) => update((p) => nudgeParty(p, sheetParty.id, d))}
          onDelete={() => {
            update((p) => deleteParty(p, sheetParty.id));
            setSheet(null);
            if (placement?.partyId === sheetParty.id) setPlacement(null);
          }}
        />
      )}
    </div>
  );
}

/** Two interlocking rings, drawn in the accent and gold. */
function Monogram() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
      <circle cx="12.5" cy="16" r="7.5" fill="none" stroke="var(--color-gold)" strokeWidth="2" />
      <circle cx="19.5" cy="16" r="7.5" fill="none" stroke="var(--color-accent)" strokeWidth="2" />
    </svg>
  );
}

function Welcome({ onAdd, onSample }: { onAdd: () => void; onSample: () => void }) {
  const steps = [
    { n: "1", t: "Add your parties", d: "Everyone invited together, by name, plus-ones included." },
    { n: "2", t: "This or that", d: "If only one could come, who? A few taps places each party." },
    { n: "3", t: "Find your line", d: "See who makes the cut for any venue, and the venue any cut needs." },
  ];
  return (
    <div className="mx-auto max-w-2xl py-4 text-center sm:py-10">
      <p className={eyebrow}>Guest list ranker</p>
      <h1 className="mt-3 font-serif text-[44px] leading-[1.05] font-semibold text-balance sm:text-6xl">Who makes the cut?</h1>
      <p className={`mx-auto mt-4 max-w-md text-[17px] leading-relaxed text-balance ${muted}`}>
        Rank everyone you might invite, one easy question at a time, then see exactly where the line falls.
      </p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <button className={`${btnPrimary} min-h-12! px-7! text-base!`} onClick={onAdd}>
          <Icon d={ICON.plus} className="h-4 w-4" /> Add your first party
        </button>
        <button className={`${btnSecondary} min-h-12! px-7! text-base!`} onClick={onSample}>
          Try a sample list
        </button>
      </div>
      <ol className="mt-12 grid gap-3 text-left sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.n} className={`${card} animate-rise p-5`} style={{ animationDelay: `${120 + i * 80}ms` }}>
            <span className="font-serif text-3xl leading-none text-gold">{s.n}</span>
            <p className="mt-3 font-medium">{s.t}</p>
            <p className={`mt-1 text-sm leading-relaxed ${muted}`}>{s.d}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function RankHome({
  plan,
  rankedCount,
  totalSeats,
  unranked,
  onAdd,
  onPlace,
  onOpen,
  onTab,
}: {
  plan: Plan;
  rankedCount: number;
  totalSeats: number;
  unranked: Party[];
  onAdd: () => void;
  onPlace: (p: Party) => void;
  onOpen: (id: string) => void;
  onTab: (t: Tab) => void;
}) {
  const next = unranked[0];
  const progress = plan.parties.length ? rankedCount / plan.parties.length : 0;
  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className={eyebrow}>Your guest list</p>
          <h1 className="mt-1.5 font-serif text-4xl leading-tight font-semibold sm:text-5xl">{plan.title}</h1>
        </div>
        <div className="hidden sm:block">
          <button className={btnPrimary} onClick={onAdd}>
            <Icon d={ICON.plus} className="h-4 w-4" /> Add a party
          </button>
        </div>
      </section>

      <section className={`${card} overflow-hidden`}>
        <div className="grid grid-cols-3 divide-x divide-line">
          <Stat label="Ranked" value={`${rankedCount}`} sub={`of ${plan.parties.length} parties`} />
          <Stat label="Seats" value={`${totalSeats}`} sub="ranked so far" />
          <Stat label="To place" value={`${unranked.length}`} sub={unranked.length === 1 ? "party" : "parties"} />
        </div>
        <div className="h-1 bg-surface-2">
          <div className="h-full bg-accent transition-[width] duration-700 ease-[var(--ease-out-soft)]" style={{ width: `${progress * 100}%` }} />
        </div>
      </section>

      {next ? (
        <section className="space-y-3">
          <button onClick={() => onPlace(next)} className={`${cardButton} group flex w-full items-center gap-4 p-5 text-left sm:p-6`}>
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent-soft text-accent">
              <Icon d="M7 4v16M7 4 3 8M7 4l4 4M17 20V4m0 16-4-4m4 4 4-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className={`block ${eyebrow}`}>Up next</span>
              <span className="mt-0.5 block truncate font-serif text-2xl font-semibold">{next.name}</span>
              <span className={`block text-sm ${muted}`}>Tap to start comparing</span>
            </span>
            <Icon d={ICON.chevron} className="h-5 w-5 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" />
          </button>

          {unranked.length > 1 && (
            <>
              <h2 className={`px-1 pt-3 ${eyebrow}`}>Waiting to be placed</h2>
              <ul className={`${card} divide-y divide-line overflow-hidden`}>
                {unranked.slice(1).map((p) => (
                  <li key={p.id} className="flex items-center gap-2 pr-2">
                    <button className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left transition-colors active:bg-surface-2" onClick={() => onOpen(p.id)}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className={`block truncate text-[13px] ${muted}`}>{p.guests.map((g) => g.name).join(", ")}</span>
                      </span>
                      <SeatBadge seats={partyHeadcount(p, plan.settings).seats} />
                    </button>
                    <button className={`${btnSecondary} min-h-10! px-4! text-sm!`} onClick={() => onPlace(p)}>
                      Place
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ) : (
        <section className={`${card} flex flex-col items-start gap-4 p-6 sm:flex-row sm:items-center sm:justify-between`}>
          <div>
            <p className="font-serif text-2xl font-semibold">Everyone is placed</p>
            <p className={`mt-1 text-sm ${muted}`}>Add more parties, re-rank anyone from the list, or see where the line falls.</p>
          </div>
          <div className="flex gap-2">
            <button className={btnSecondary} onClick={() => onTab("list")}>
              See the list
            </button>
            <button className={btnPrimary} onClick={() => onTab("venue")}>
              Venue sizes
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="px-4 py-4 sm:px-6 sm:py-5">
      <p className="text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">{label}</p>
      <p className="mt-1 font-serif text-[34px] leading-none font-semibold tabular-nums">{value}</p>
      <p className={`mt-1 truncate text-xs ${muted}`}>{sub}</p>
    </div>
  );
}
