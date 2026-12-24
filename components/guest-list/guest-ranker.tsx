"use client";

import { ArrowDownUp, CheckCircle2, ChevronRight, FileUp, Plus, UserPlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import { addParty, deleteParty, knownBounds, nudgeParty, placeParty, updateParty, updateSettings } from "@/lib/guest-list/actions";
import { type CutoffLine, defaultLine, everyone, mergedOrder, partyHeadcount, totalOf, unrankedParties } from "@/lib/guest-list/counting";
import { type Combined, combineParties, markDistinct, separateParties } from "@/lib/guest-list/duplicates";
import { type Party, type Plan, needsPartnerNames, partyTags } from "@/lib/guest-list/model";
import { type Answer, type Placement, type StartHint, answer, insertionIndex, isDone, skip, startPlacement, undo } from "@/lib/guest-list/placement";
import { samplePlan } from "@/lib/guest-list/sample";

import { AccountButton, AccountLayer } from "./account";
import { CompareView, HintPicker } from "./compare";
import { DuplicatesCard, DuplicatesSheet, useLikelyPairs } from "./duplicates";
import { ImportSheet } from "./import-sheet";
import { PartyForm, type SavedParty } from "./party-form";
import { PartnerNamesCard } from "./partner-names";
import { PartySheet } from "./party-sheet";
import { PlanProvider, usePlanStore } from "./plan-store";
import { RankingView } from "./ranking-view";
import { SetupView } from "./setup-view";
import { AnimatedNumber, useFlip, useIndicator } from "@/components/ui/motion";
import { Logo, PageHeader, PartyLines, SeatBadge, TagPills, haptic } from "./ui";
import { VenueView } from "./venue-view";
import { WholeList } from "./whole-list";

type Tab = "rank" | "list" | "venue" | "setup";

const TABS: { id: Tab; label: string }[] = [
  { id: "rank", label: "Rank" },
  { id: "list", label: "List" },
  { id: "venue", label: "Venue" },
  { id: "setup", label: "Setup" },
];

export function GuestRanker() {
  return (
    <PlanProvider>
      <AccountLayer>
        <RankerApp />
      </AccountLayer>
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
  const [tabDir, setTabDir] = useState<1 | -1>(1);
  const [form, setForm] = useState<{ party: Party | null; added: SavedParty[] } | null>(null);
  const [hintFor, setHintFor] = useState<string | null>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [sheet, setSheet] = useState<string | null>(null);
  // The cutoff line and which list shows on the List tab, kept while moving between tabs. No line set yet means the default.
  const [line, setLine] = useState<CutoffLine | null>(null);
  const [listView, setListView] = useState("overall");
  // A "placed" confirmation (id), a count of parties that just arrived unranked (batch), or a new party folded into an old one.
  const [toast, setToast] = useState<{ id: string; key: number; leaving?: boolean; batch?: { count: number; how: "imported" | "added" }; combined?: Combined } | null>(null);
  const [importing, setImporting] = useState(false);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const duplicates = useLikelyPairs(plan);
  const nav = useIndicator<HTMLUListElement>(`${tab}:${plan ? "ready" : "loading"}`);

  const order = useMemo(() => (plan ? mergedOrder(plan) : []), [plan]);

  const setTab = (t: Tab) => {
    if (t === tab) return;
    setTabDir(TABS.findIndex((x) => x.id === t) > TABS.findIndex((x) => x.id === tab) ? 1 : -1);
    setTabState(t);
    window.scrollTo({ top: 0 });
  };

  // The "placed" confirmation fades away on its own.
  useEffect(() => {
    if (!toast) return;
    if (toast.leaving) {
      const t = setTimeout(() => setToast(null), 180);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setToast((x) => x && { ...x, leaving: true }), toast.combined ? 8000 : 5000);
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
      const pl = startPlacement(party.id, plan.ranks[party.listId] ?? [], hint, (others) => knownBounds(plan, party.id, others));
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
        <span className="size-6 animate-spin rounded-full border-2 border-muted border-t-foreground" aria-label="Loading" />
      </div>
    );
  }

  const unranked = unrankedParties(plan);
  const byId = new Map(plan.parties.map((p) => [p.id, p]));
  const sheetParty = sheet ? byId.get(sheet) : undefined;
  const hintParty = hintFor ? byId.get(hintFor) : undefined;
  /** How many ranked parties this one could land among, after any order already decided. */
  const rankedOthers = (party: Party) => {
    const others = (plan.ranks[party.listId] ?? []).filter((id) => id !== party.id);
    const { lo, hi } = knownBounds(plan, party.id, others);
    return hi - lo;
  };
  /** Starts placing a party: a quick "roughly where" pick first once the list is long enough to matter. */
  const place = (party: Party) => (rankedOthers(party) >= 4 ? setHintFor(party.id) : begin(party, "unsure"));
  const toastEntry = toast && !toast.batch && !toast.combined ? order.find((e) => e.party.id === toast.id) : undefined;
  const rankedSeats = order[order.length - 1]?.cumulative.seats ?? 0;
  const comparing = tab === "rank" && placement !== null;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b bg-background/85 pt-[env(safe-area-inset-top)] backdrop-blur-lg supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 px-4 sm:flex-nowrap sm:px-6">
          <button
            onClick={() => setTab("rank")}
            className="-ml-1 flex h-12 items-center gap-2 rounded-md px-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:h-14"
            aria-label="The Cutoff, home"
          >
            <Logo />
            <span className="text-[15px] font-semibold tracking-tight">The Cutoff</span>
          </button>
          <nav aria-label="Sections" className="order-last -mx-4 w-[calc(100%+2rem)] sm:order-none sm:mx-0 sm:w-auto">
            <ul ref={nav} className="relative grid grid-cols-4 sm:flex sm:gap-1">
              <span
                data-indicator
                aria-hidden
                className="pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-foreground transition-[transform,width] duration-300 ease-spring"
              />
              {TABS.map((t) => (
                <li key={t.id}>
                  <button
                    onClick={() => {
                      haptic(5);
                      setTab(t.id);
                    }}
                    aria-current={tab === t.id ? "page" : undefined}
                    className={cn(
                      "group relative flex h-10 w-full items-center justify-center px-3 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:text-foreground sm:h-14",
                      tab === t.id && "text-foreground",
                    )}
                  >
                    <span data-active={tab === t.id} className="inline-block transition-transform duration-150 group-active:scale-95">
                      {t.label}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <AccountButton onOpen={() => setTab("setup")} />
            {plan.parties.length > 0 && !comparing && (
              <Button size="sm" onClick={() => setForm({ party: null, added: [] })} aria-label="Add a party">
                <Plus /> <span className="hidden sm:inline">Add party</span>
                <span className="sm:hidden">Add</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl overflow-x-clip px-4 pt-6 pb-24 sm:px-6 sm:pt-10">
        <div key={comparing ? "compare" : tab} className={comparing ? "animate-rise" : tabDir > 0 ? "animate-from-right" : "animate-from-left"}>
          {tab !== "setup" && !comparing && plan.parties.length > 0 && needsPartnerNames(plan.settings) && <PartnerNamesCard plan={plan} className="mb-6" />}
          {(tab === "rank" || tab === "list") && !comparing && <DuplicatesCard pairs={duplicates} onReview={() => setCheckingDuplicates(true)} className="mb-6" />}
          {tab === "rank" &&
            (placement ? (
              <CompareView
                plan={plan}
                placement={placement}
                onAnswer={onAnswer}
                onUndo={() => setPlacement(undo(placement))}
                onSkip={() => setPlacement(skip(placement))}
                onLater={() => setPlacement(null)}
              />
            ) : plan.parties.length === 0 ? (
              <Welcome onAdd={() => setForm({ party: null, added: [] })} onImport={() => setImporting(true)} onSample={() => replace(samplePlan())} />
            ) : (
              <RankHome
                plan={plan}
                rankedCount={order.length}
                rankedSeats={rankedSeats}
                unranked={unranked}
                onAdd={() => setForm({ party: null, added: [] })}
                onImport={() => setImporting(true)}
                onPlace={place}
                onOpen={setSheet}
                onTab={setTab}
              />
            ))}
          {tab === "list" && (
            <RankingView
              plan={plan}
              line={line ?? defaultLine(plan)}
              onLine={setLine}
              view={listView}
              onView={setListView}
              onOpen={setSheet}
              highlightId={toast?.id ?? null}
            />
          )}
          {tab === "venue" && <VenueView plan={plan} onOpen={setSheet} onSettings={(patch) => update((p) => updateSettings(p, patch))} />}
          {tab === "setup" && <SetupView plan={plan} onImport={() => setImporting(true)} />}
        </div>
      </main>

      {toast && (toastEntry || toast.batch || toast.combined) && !placement && !form && !sheetParty && !hintParty && !importing && !checkingDuplicates && (
        <div
          key={toast.key}
          role="status"
          className={cn(
            "fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 sm:right-6 sm:bottom-6 sm:left-auto sm:w-[380px]",
            toast.leaving ? "animate-out" : "animate-toast-in",
          )}
        >
          <div className="flex items-center gap-3 rounded-lg border bg-popover py-2.5 pr-2.5 pl-3.5 text-sm shadow-lg">
            <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
            {toastEntry ? (
              <p className="min-w-0 flex-1 leading-snug">
                <span className="font-medium">{toastEntry.party.name}</span> placed #{toastEntry.position}
                <span className="block text-xs text-muted-foreground">{toastEntry.cumulative.seats} seats through here</span>
              </p>
            ) : toast.combined ? (
              <p className="min-w-0 flex-1 leading-snug">
                Combined with <span className="font-medium">{toast.combined.keep.name}</span>
              </p>
            ) : (
              <p className="min-w-0 flex-1 leading-snug">
                <span className="font-medium">
                  {toast.batch?.how === "imported" ? "Imported" : "Added"} {toast.batch?.count} {toast.batch?.count === 1 ? "party" : "parties"}
                </span>
                <span className="block text-xs text-muted-foreground">Unranked, waiting to be placed</span>
              </p>
            )}
            {toast.combined ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const c = toast.combined!;
                  update((p) => markDistinct(separateParties(p, c), c.keep.id, [c.drop.id]));
                  setToast(null);
                }}
              >
                Keep both instead
              </Button>
            ) : unranked.length > 0 ? (
              <Button size="sm" onClick={() => place(unranked[0])}>
                {toastEntry ? "Next" : "Start ranking"}
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setTab("list")}>
                View list
              </Button>
            )}
          </div>
        </div>
      )}

      {form && (
        <PartyForm
          plan={plan}
          party={form.party}
          defaultListId={plan.lists[0].id}
          added={form.added}
          onClose={() => {
            const count = form.added.filter((a) => !a.combined).length;
            setForm(null);
            if (count > 0) {
              setTabState("rank");
              setToast({ id: "", key: Date.now(), batch: { count, how: "added" } });
            }
          }}
          onCombine={(existingId, party, another) => {
            const done = combineParties(plan, existingId, party);
            update((p) => combineParties(p, existingId, party)?.plan ?? p);
            if (another) setForm({ party: null, added: [...form.added, { name: done?.combined.keep.name ?? party.name, combined: true }] });
            else {
              setForm(null);
              if (done) setToast({ id: "", key: Date.now(), combined: done.combined });
            }
          }}
          onSave={(party, another, distinctFrom) => {
            if (form.party) {
              update((p) => updateParty(p, party.id, party));
              setForm(null);
            } else if (another) {
              // Batch entry: keep the form open; the party waits unranked.
              update((p) => markDistinct(addParty(p, party), party.id, distinctFrom));
              setForm({ party: null, added: [...form.added, { name: party.name }] });
            } else {
              update((p) => markDistinct(addParty(p, party), party.id, distinctFrom));
              setForm(null);
              place(party);
            }
          }}
        />
      )}
      {importing && (
        <ImportSheet
          plan={plan}
          onClose={() => setImporting(false)}
          onImport={(apply, added) => {
            update(apply);
            setImporting(false);
            setTabState("rank");
            window.scrollTo({ top: 0 });
            setToast({ id: "", key: Date.now(), batch: { count: added, how: "imported" } });
          }}
        />
      )}
      {checkingDuplicates && <DuplicatesSheet plan={plan} pairs={duplicates} onClose={() => setCheckingDuplicates(false)} />}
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
            setForm({ party: sheetParty, added: [] });
          }}
          onRerank={() => {
            setSheet(null);
            place(sheetParty);
          }}
          onLineHere={() => {
            const at = order.find((e) => e.party.id === sheetParty.id);
            if (!at) return;
            setLine({ ...(line ?? defaultLine(plan)), by: "spot", spot: String(at.position) });
            setListView("overall");
            setSheet(null);
            setTab("list");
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

function Welcome({ onAdd, onImport, onSample }: { onAdd: () => void; onImport: () => void; onSample: () => void }) {
  const steps = [
    { t: "Add your parties", d: "Everyone invited together, by name, plus-ones included." },
    { t: "Answer this or that", d: "If only one could come, who? A few taps places each party." },
    { t: "Find your line", d: "See who makes the cut for any venue, and the venue any cut needs." },
  ];
  return (
    <div className="mx-auto max-w-3xl py-6 text-center sm:py-12">
      <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-5xl">Who makes the cut?</h1>
      <p className="mx-auto mt-3 max-w-md text-base text-balance text-muted-foreground">
        Rank everyone you might invite, one quick question at a time, then see exactly where the line falls.
      </p>
      <div className="mt-7 flex flex-col justify-center gap-2 sm:flex-row">
        <Button size="lg" onClick={onAdd}>
          <Plus /> Add your first party
        </Button>
        <Button size="lg" variant="outline" onClick={onImport}>
          <FileUp /> Import a list
        </Button>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        Just looking?{" "}
        <button
          type="button"
          onClick={onSample}
          className="rounded px-1 py-2 font-medium text-foreground underline underline-offset-4 outline-none transition-opacity focus-visible:ring-[3px] focus-visible:ring-ring/50 active:opacity-60"
        >
          Try a sample list
        </button>
      </p>
      <ol className="mt-12 grid gap-3 text-left sm:grid-cols-3">
        {steps.map((s, i) => (
          <Card key={s.t} className="animate-rise p-5" style={{ animationDelay: `${150 + i * 70}ms` }}>
            <span className="grid size-6 place-items-center rounded-full border text-xs font-medium tabular-nums text-muted-foreground">{i + 1}</span>
            <p className="mt-4 text-sm font-medium">{s.t}</p>
            <p className="mt-1 text-sm text-muted-foreground">{s.d}</p>
          </Card>
        ))}
      </ol>
    </div>
  );
}

function RankHome({
  plan,
  rankedCount,
  rankedSeats,
  unranked,
  onAdd,
  onImport,
  onPlace,
  onOpen,
  onTab,
}: {
  plan: Plan;
  rankedCount: number;
  rankedSeats: number;
  unranked: Party[];
  onAdd: () => void;
  onImport: () => void;
  onPlace: (p: Party) => void;
  onOpen: (id: string) => void;
  onTab: (t: Tab) => void;
}) {
  const next = unranked[0];
  const waiting = useFlip<HTMLDivElement>(unranked.map((p) => p.id).join());
  const progress = plan.parties.length ? rankedCount / plan.parties.length : 0;
  return (
    <div className="space-y-6">
      <PageHeader title={plan.title} description="Place each party with a few this-or-that questions.">
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button variant="outline" onClick={onAdd}>
            <UserPlus /> Add guests
          </Button>
          <Button variant="outline" onClick={onImport}>
            <FileUp /> Import
          </Button>
        </div>
      </PageHeader>

      <Card className="overflow-hidden">
        <div className="grid grid-cols-3 divide-x">
          <Stat label="Ranked" value={rankedCount} sub={`of ${plan.parties.length}`} />
          <Stat label="Seats" value={totalOf(everyone(plan).all).seats} sub={unranked.length ? `${rankedSeats} ranked` : "everyone ranked"} />
          <Stat label="To place" value={unranked.length} sub={unranked.length === 1 ? "party" : "parties"} />
        </div>
        <div className="h-1 bg-muted">
          <div className="h-full bg-foreground transition-[width] duration-700 ease-out" style={{ width: `${progress * 100}%` }} />
        </div>
      </Card>

      {next ? (
        <>
          <Card key={next.id} className="flex animate-rise flex-col gap-4 p-5 sm:flex-row sm:items-center">
            <span className="hidden size-10 shrink-0 place-items-center rounded-lg border bg-muted/50 sm:grid">
              <ArrowDownUp className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-muted-foreground">Up next</p>
              <p className="truncate text-lg font-semibold">{next.name}</p>
              <p className="truncate text-sm text-muted-foreground">{guestNames(next)}</p>
              <TagPills tags={partyTags(plan, next)} className="mt-2" />
            </div>
            <Button onClick={() => onPlace(next)} className="sm:w-auto">
              Start ranking <ChevronRight />
            </Button>
          </Card>

          <WholeList plan={plan} />

          {unranked.length > 1 && (
            <section className="space-y-2">
              <h2 className="text-sm font-medium">Waiting to be placed</h2>
              <Card ref={waiting} className="divide-y overflow-hidden">
                {unranked.slice(1).map((p, i) => (
                  <div key={p.id} data-flip={p.id} className="flex animate-rise items-center gap-2 bg-card pr-3" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
                    <button
                      className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 text-left outline-none transition-[background-color,transform] duration-150 hover:bg-muted/50 focus-visible:bg-muted/50 active:scale-[0.99] active:bg-muted"
                      onClick={() => onOpen(p.id)}
                    >
                      <PartyLines name={p.name} detail={guestNames(p)} tags={partyTags(plan, p)} />
                      <SeatBadge seats={partyHeadcount(p, plan.settings).seats} />
                    </button>
                    <Button variant="outline" size="sm" onClick={() => onPlace(p)}>
                      Place
                    </Button>
                  </div>
                ))}
              </Card>
            </section>
          )}
        </>
      ) : (
        <>
          <Card className="flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold">Everyone is placed</p>
              <p className="mt-1 text-sm text-muted-foreground">Add more parties, re-rank anyone from the list, or see where the line falls.</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => onTab("list")}>
                See the list
              </Button>
              <Button onClick={() => onTab("venue")}>Venue sizes</Button>
            </div>
          </Card>
          <WholeList plan={plan} />
        </>
      )}
    </div>
  );
}

function guestNames(p: Party) {
  return p.guests.map((g) => g.name).join(", ");
}

function Stat({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <div className="min-w-0 px-4 py-4 sm:px-5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight">
        <AnimatedNumber value={value} />
      </p>
      <p className="truncate text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}
