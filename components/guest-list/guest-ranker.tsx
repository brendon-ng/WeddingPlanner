"use client";

import { useCallback, useMemo, useState } from "react";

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
import { SeatBadge, btnPrimary, btnSecondary, card, muted } from "./ui";
import { VenueView } from "./venue-view";

type Tab = "rank" | "list" | "venue" | "setup";

const ICONS: Record<Tab, React.ReactNode> = {
  rank: <path d="M7 4v16M7 4 3 8M7 4l4 4M17 20V4m0 16-4-4m4 4 4-4" />,
  list: <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  venue: <path d="M3 21h18M5 21V10l7-6 7 6v11M10 21v-6h4v6" />,
  setup: <path d="M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6" />,
};

const TABS: { id: Tab; label: string }[] = [
  { id: "rank", label: "Rank" },
  { id: "list", label: "List" },
  { id: "venue", label: "Venue" },
  { id: "setup", label: "Setup" },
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
  const [tab, setTab] = useState<Tab>("rank");
  const [form, setForm] = useState<{ party: Party | null } | null>(null);
  const [hintFor, setHintFor] = useState<string | null>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  const [justPlaced, setJustPlaced] = useState<string | null>(null);

  const order = useMemo(() => (plan ? mergedOrder(plan) : []), [plan]);

  const begin = useCallback(
    (party: Party, hint: StartHint) => {
      if (!plan) return;
      const partyId = party.id;
      const pl = startPlacement(partyId, plan.ranks[party.listId] ?? [], hint);
      setHintFor(null);
      setSheet(null);
      setTab("rank");
      if (isDone(pl)) {
        update((p) => commitPlacement(p, pl));
        setJustPlaced(partyId);
        setPlacement(null);
      } else {
        setJustPlaced(null);
        setPlacement(pl);
      }
    },
    [plan, update],
  );

  const onAnswer = (a: Answer) => {
    if (!placement) return;
    const next = answer(placement, a);
    if (isDone(next)) {
      update((p) => commitPlacement(p, next));
      setJustPlaced(next.partyId);
      setPlacement(null);
    } else {
      setPlacement(next);
    }
  };

  if (!plan) {
    return <p className={`py-16 text-center ${muted}`}>Loading your list…</p>;
  }

  const unranked = unrankedParties(plan);
  const byId = new Map(plan.parties.map((p) => [p.id, p]));
  const sheetParty = sheet ? byId.get(sheet) : undefined;
  const hintParty = hintFor ? byId.get(hintFor) : undefined;
  const rankedOthers = (party: Party) => (plan.ranks[party.listId] ?? []).filter((id) => id !== party.id).length;
  /** Starts placing a party: a quick "roughly where" pick first once the list is long enough to matter. */
  const place = (party: Party) => (rankedOthers(party) >= 4 ? setHintFor(party.id) : begin(party, "unsure"));
  const placedEntry = justPlaced ? order.find((e) => e.party.id === justPlaced) : undefined;
  const totalSeats = order[order.length - 1]?.cumulative.seats ?? 0;

  return (
    <div className="pb-24 sm:pb-0">
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:static sm:mb-6 sm:border-0 sm:bg-transparent sm:pb-0 dark:border-stone-800 dark:bg-stone-950/95 sm:dark:bg-transparent"
      >
        <ul className="mx-auto grid max-w-4xl grid-cols-4 sm:flex sm:gap-1 sm:rounded-xl sm:bg-stone-200/60 sm:p-1 sm:dark:bg-stone-900">
          {TABS.map((t) => (
            <li key={t.id} className="sm:flex-1">
              <button
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? "page" : undefined}
                className={`flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-xs font-medium transition sm:min-h-11 sm:flex-row sm:gap-2 sm:rounded-lg sm:text-sm ${
                  tab === t.id
                    ? "text-rose-700 sm:bg-white sm:shadow-sm dark:text-rose-300 sm:dark:bg-stone-800"
                    : "text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200"
                }`}
              >
                <svg
                  aria-hidden
                  viewBox="0 0 24 24"
                  className="h-5 w-5 sm:h-4 sm:w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {ICONS[t.id]}
                </svg>
                {t.label}
              </button>
            </li>
          ))}
        </ul>
      </nav>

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
          <div className={`${card} space-y-4 p-6 text-center sm:p-10`}>
            <h1 className="font-serif text-3xl">Who makes the cut?</h1>
            <p className={`mx-auto max-w-md ${muted}`}>
              Add the parties you might invite, then answer quick &ldquo;if only one could come&rdquo; questions. You&apos;ll end up with a ranked guest list and know exactly where the line falls for any venue size.
            </p>
            <div className="flex flex-col justify-center gap-2 sm:flex-row">
              <button className={btnPrimary} onClick={() => setForm({ party: null })}>
                Add your first party
              </button>
              <button className={btnSecondary} onClick={() => replace(samplePlan())}>
                Try a sample list
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h1 className="font-serif text-3xl">{plan.title}</h1>
                <p className={`text-sm ${muted}`}>
                  {order.length} of {plan.parties.length} parties ranked · {totalSeats} seats ranked so far
                </p>
              </div>
              <button className={btnPrimary} onClick={() => setForm({ party: null })}>
                + Add a party
              </button>
            </div>

            {placedEntry && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950/60">
                <p className="text-sm">
                  <span className="font-medium">{placedEntry.party.name}</span> is #{placedEntry.position} overall. Everyone through them needs{" "}
                  <span className="font-medium">{placedEntry.cumulative.seats} seats</span>.
                </p>
                {unranked.length > 0 && (
                  <button className={btnSecondary} onClick={() => place(unranked[0])}>
                    Next: {unranked[0].name}
                  </button>
                )}
              </div>
            )}

            {unranked.length > 0 ? (
              <section className="space-y-2">
                <h2 className="font-medium">Waiting to be placed ({unranked.length})</h2>
                <ul className={`${card} divide-y divide-stone-200 dark:divide-stone-800`}>
                  {unranked.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 px-4 py-2">
                      <button className="min-h-11 min-w-0 flex-1 text-left" onClick={() => setSheet(p.id)}>
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className={`block truncate text-xs ${muted}`}>{p.guests.map((g) => g.name).join(", ")}</span>
                      </button>
                      <SeatBadge seats={partyHeadcount(p, plan.settings).seats} />
                      <button className={btnSecondary} onClick={() => place(p)}>
                        Place
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <p className={`${card} p-4 text-sm ${muted}`}>
                Everyone is placed. Add more parties, re-rank anyone from the List tab, or see where the line falls on the Venue tab.
              </p>
            )}
          </div>
        ))}

      {tab === "list" && <RankingView plan={plan} onOpen={setSheet} />}
      {tab === "venue" && <VenueView plan={plan} onOpen={setSheet} onSettings={(patch) => update((p) => updateSettings(p, patch))} />}
      {tab === "setup" && <SetupView plan={plan} />}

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
        <HintPicker
          party={hintParty}
          rankedCount={rankedOthers(hintParty)}
          onPick={(hint) => begin(hintParty, hint)}
          onClose={() => setHintFor(null)}
        />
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
