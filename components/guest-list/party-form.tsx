"use client";

import { ArrowLeft, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { Chips } from "@/components/ui/chips";
import { findMatches, matchReason } from "@/lib/guest-list/duplicates";
import { AGE_CLASSES, type AgeClass, type Guest, type Party, type Plan, type Settings, TAG_KINDS, listIdFor, needsPartnerNames, newId, optionLabel, tagOptions } from "@/lib/guest-list/model";

import { CompareParties, DuplicateStrip } from "./duplicates";
import { PartnerNamesCard } from "./partner-names";
import { Modal, haptic, revealGroup, useIsPhone } from "./ui";

const label = "text-sm font-medium";
const help = "text-xs text-muted-foreground";

type Draft = { name: string; listId: string; guests: Guest[]; note: string; whose?: string; relation?: string };
type Tags = Pick<Draft, "whose" | "relation">;

function blankGuest(): Guest {
  return { id: newId(), name: "", age: "adult", plusOne: false };
}

function blankDraft(listId: string, tags: Tags = {}): Draft {
  return { name: "", listId, guests: [blankGuest()], note: "", ...tags };
}

/**
 * The tags on the last party added, so the next new party starts with them:
 * entering a run of one partner's college friends is just names.
 */
const TAGS_KEY = "cutoff:last-tags";
function readTags(s: Settings): Tags {
  try {
    const raw = JSON.parse(localStorage.getItem(TAGS_KEY) ?? "{}") as Tags;
    return {
      whose: s.whose.some((o) => o.id === raw.whose) ? raw.whose : undefined,
      relation: s.relations.some((o) => o.id === raw.relation) ? raw.relation : undefined,
    };
  } catch {
    return {};
  }
}
function writeTags(tags: Tags) {
  try {
    localStorage.setItem(TAGS_KEY, JSON.stringify(tags));
  } catch {}
}

/** Remembers the "Add another" switch between visits, so batch entry is one flip, once. */
const ANOTHER_KEY = "cutoff:add-another";
function readAnother(): boolean {
  try {
    return localStorage.getItem(ANOTHER_KEY) === "1";
  } catch {
    return false;
  }
}

/** Stops a tap from taking focus, so the field being typed in (and the phone keyboard) stays put. */
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

/** How long typing has to pause before looking for duplicates, so half a name doesn't flash a match. */
const CHECK_DELAY = 450;

/** What the form made of its fields: guests with names, and a party name if it was left blank. */
function readDraft(draft: Draft, id: string): Party {
  const guests = draft.guests
    .map((g) => ({ ...g, name: g.name.trim() }))
    .filter((g) => g.name || g.plusOne)
    .map((g) => (g.plusOne && !g.name ? { ...g, name: "Plus-one" } : g));
  const name =
    draft.name.trim() ||
    (guests.length === 1
      ? guests[0].name
      : guests
          .filter((g) => !g.plusOne)
          .map((g) => g.name.split(/\s+/)[0])
          .join(" & "));
  return {
    id,
    name,
    listId: draft.listId,
    guests,
    ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    ...(draft.whose ? { whose: draft.whose } : {}),
    ...(draft.relation ? { relation: draft.relation } : {}),
  };
}

/** A party saved in this sitting: added to the list, or combined into one already there. */
export type SavedParty = { name: string; combined?: boolean };

/**
 * Add or edit a party: its name, list, and each guest by name with age and plus-one flag.
 * With "Add another" on, saving keeps the form open and empties it for the next party;
 * those parties wait unranked until the person places them.
 *
 * A new party that looks like one already on the list shows a strip above the
 * buttons while typing, and saving it asks first: combine the two, or keep both.
 */
export function PartyForm({
  plan,
  party,
  defaultListId,
  added = [],
  onSave,
  onCombine,
  onClose,
}: {
  plan: Plan;
  party: Party | null;
  defaultListId: string;
  /** Parties already saved in this sitting, newest last. */
  added?: SavedParty[];
  /** `distinctFrom` holds look-alikes on the list that the person said are different parties. */
  onSave: (party: Party, another: boolean, distinctFrom: string[]) => void;
  /** Folds the new party into one already on the list. */
  onCombine: (existingId: string, party: Party, another: boolean) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() =>
    party
      ? { name: party.name, listId: party.listId, guests: party.guests, note: party.note ?? "", whose: party.whose, relation: party.relation }
      : blankDraft(defaultListId, readTags(plan.settings)),
  );
  const [error, setError] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [another, setAnotherState] = useState(() => !party && readAnother());
  const refs = useRef(new Map<string, HTMLInputElement>());
  const nameRef = useRef<HTMLInputElement>(null);
  // On phones, don't pop the keyboard while the page is still sliding in; let the person tap a field.
  const phone = useIsPhone();

  const setAnother = (v: boolean) => {
    setAnotherState(v);
    try {
      localStorage.setItem(ANOTHER_KEY, v ? "1" : "0");
    } catch {}
  };

  // Focus a guest field that was just added.
  useEffect(() => {
    if (!focusId) return;
    refs.current.get(focusId)?.focus({ preventScroll: true });
  }, [focusId]);

  const setGuest = (id: string, patch: Partial<Guest>) =>
    setDraft((d) => ({ ...d, guests: d.guests.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));

  const addGuest = (plusOne: boolean) => {
    const g = blankGuest();
    if (plusOne) {
      const host = [...draft.guests].reverse().find((x) => !x.plusOne && x.name.trim());
      g.plusOne = true;
      g.name = host ? `${host.name.trim().split(/\s+/)[0]}'s plus-one` : "Plus-one";
    }
    setDraft((d) => ({ ...d, guests: [...d.guests, g] }));
    if (!plusOne) setFocusId(g.id);
  };

  const draftParty: Party = { id: party?.id ?? "", name: draft.name, listId: draft.listId, guests: [], whose: draft.whose, relation: draft.relation };

  const cleaned = useMemo(() => readDraft(draft, ""), [draft]);

  // Look for duplicates once typing pauses. Editing a party skips this; the list's own check covers it.
  const [settled, setSettled] = useState(cleaned);
  useEffect(() => {
    const t = setTimeout(() => setSettled(cleaned), CHECK_DELAY);
    return () => clearTimeout(t);
  }, [cleaned]);
  // Checked against the live fields too, so a party just saved doesn't match itself while the form empties.
  const typed = cleaned.guests.length > 0 || cleaned.name !== "";
  const hints = useMemo(() => (party || !typed ? [] : findMatches(settled, plan.parties)), [party, typed, settled, plan.parties]);

  // The strip takes room above the keyboard; keep the guest being typed in view.
  const hinting = hints.length > 0;
  useEffect(() => {
    const field = document.activeElement;
    if (hinting && field && formRef.current?.contains(field)) revealGroup(field);
  }, [hinting]);

  /** The party being asked about, and which look-alike on the list is picked. */
  const [review, setReview] = useState<{ party: Party; existingId: string } | null>(null);
  const reviewMatches = useMemo(() => (review ? findMatches(review.party, plan.parties) : []), [review, plan.parties]);
  // A partner could delete the look-alike meanwhile; then there's nothing left to ask.
  const picked = reviewMatches.find((m) => m.party.id === review?.existingId) ?? reviewMatches[0];
  const reviewing = review !== null && picked !== undefined;

  const openReview = (p: Party, existingId: string) => {
    haptic();
    setReview({ party: p, existingId });
  };

  // The question replaces the fields, so start it from the top.
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (reviewing) formRef.current?.closest("[data-modal-body]")?.scrollTo({ top: 0 });
  }, [reviewing]);

  const batch = another && !party;

  /** After a save: remember the tags and, when adding another, empty the form for the next party. */
  const next = () => {
    const tags = { whose: draft.whose, relation: draft.relation };
    if (!party) writeTags(tags);
    if (!batch) return;
    // Same list, empty fields, back at the top. The fields are put back right away so focus
    // moves within this tap and the phone keyboard stays up.
    haptic(10);
    flushSync(() => {
      setReview(null);
      setDraft(blankDraft(draft.listId, tags));
      setError(null);
      setFocusId(null);
    });
    formRef.current?.closest("[data-modal-body]")?.scrollTo({ top: 0, behavior: "smooth" });
    nameRef.current?.focus({ preventScroll: true });
  };

  const save = () => {
    if (cleaned.guests.length === 0) {
      setError(added.length > 0 ? "Add a guest by name, or tap Done to finish." : "Add at least one guest by name.");
      const first = draft.guests[0];
      if (first) refs.current.get(first.id)?.focus();
      return;
    }
    const ready = { ...cleaned, id: party?.id ?? newId() };
    const match = party ? undefined : findMatches(ready, plan.parties)[0];
    if (match) {
      openReview(ready, match.party.id);
      return;
    }
    onSave(ready, batch, []);
    next();
  };

  const keepBoth = () => {
    if (!review) return;
    onSave(
      review.party,
      batch,
      reviewMatches.map((m) => m.party.id),
    );
    next();
  };

  const combine = () => {
    if (!review || !picked) return;
    onCombine(picked.party.id, review.party, batch);
    next();
  };

  const saveButton = (
    <Button type="button" onMouseDown={keepFocus} onClick={save}>
      {party ? "Save" : cleaned.guests.length > 0 ? <SaveLabel count={cleaned.guests.length} /> : "Save"}
    </Button>
  );
  const closeLabel = added.length > 0 ? "Done" : "Cancel";
  const last = added[added.length - 1];
  const addedCount = added.filter((a) => !a.combined).length;

  return (
    <Modal
      title={party ? "Edit party" : reviewing ? "Is this the same party?" : "New party"}
      subtitle={party ? undefined : reviewing ? matchReason(review.party, picked.party, picked.match) : "Everyone invited together. They're ranked as one."}
      onClose={onClose}
      form
      closeLabel={closeLabel}
      notice={
        !reviewing &&
        hints.length > 0 && (
          <DuplicateStrip
            key={hints[0].party.id}
            party={hints[0].party}
            likely={hints[0].match.level === "likely"}
            more={hints.length - 1}
            onReview={() => openReview({ ...settled, id: newId() }, hints[0].party.id)}
          />
        )
      }
      footer={
        reviewing ? (
          <>
            <Button variant="ghost" className="mr-auto -ml-2" onClick={() => setReview(null)}>
              <ArrowLeft /> Back
            </Button>
            <Button variant="outline" disabled={review.party.guests.length === 0} onMouseDown={keepFocus} onClick={keepBoth}>
              Keep both
            </Button>
            <Button onMouseDown={keepFocus} onClick={combine}>
              Combine
            </Button>
          </>
        ) : (
          <>
            {!party && (
              <label className="mr-auto flex h-9 cursor-pointer items-center gap-2.5 text-sm select-none" onMouseDown={keepFocus}>
                <Switch checked={another} onCheckedChange={setAnother} onMouseDown={keepFocus} />
                Add another
              </label>
            )}
            {!phone && (
              <Button variant="outline" onClick={onClose}>
                {closeLabel}
              </Button>
            )}
            {saveButton}
          </>
        )
      }
    >
      {last && !reviewing && (
        <div
          key={added.length}
          role="status"
          className="mb-5 flex animate-in items-center gap-2.5 rounded-lg border bg-muted/40 py-2 pr-2 pl-3 text-sm"
        >
          <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden />
          <p className="min-w-0 flex-1 truncate">
            {last.combined ? "Combined with" : "Added"} <span className="font-medium">{last.name}</span>
          </p>
          {addedCount > 0 && (
            <Badge variant="secondary" className="tabular-nums">
              {addedCount} added
            </Badge>
          )}
        </div>
      )}
      {reviewing && (
        <div className="animate-rise space-y-4">
          {reviewMatches.length > 1 && (
            <div className="space-y-2">
              <p className={label}>It looks like {reviewMatches.length} parties</p>
              <Chips
                aria-label="Which party on your list"
                value={picked.party.id}
                onChange={(id) => id && setReview({ ...review, existingId: id })}
                options={reviewMatches.slice(0, 6).map((m) => ({ value: m.party.id, label: <span className="truncate">{m.party.name}</span> }))}
              />
            </div>
          )}
          <CompareParties plan={plan} keep={picked.party} other={review.party} otherLabel="You're adding" />
        </div>
      )}
      <form
        ref={formRef}
        className="space-y-6"
        hidden={reviewing}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        onFocus={(e) => revealGroup(e.target)}
        onKeyDownCapture={(e) => {
          // Cmd/Ctrl+Enter saves from any field.
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            e.stopPropagation();
            save();
          }
        }}
      >
        <div data-group className="space-y-2">
          <label htmlFor="party-name" className={label}>
            Party name
          </label>
          <Input
            ref={nameRef}
            id="party-name"
            value={draft.name}
            placeholder="The Smith family"
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="next"
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                refs.current.get(draft.guests[0]?.id)?.focus({ preventScroll: true });
              }
            }}
            autoFocus={!party && !phone}
          />
          <p className={help}>Optional. Leave blank to name it after the guests.</p>
        </div>

        {plan.lists.length > 1 && plan.settings.splitBy === "custom" && (
          <div className="space-y-2">
            <p className={label}>List</p>
            <Segmented
              aria-label="Which list"
              value={draft.listId}
              onChange={(v) => setDraft({ ...draft, listId: v })}
              options={plan.lists.map((l) => ({ value: l.id, label: l.name }))}
              className="flex w-full overflow-x-auto"
            />
            {party && party.listId !== draft.listId && <p className={help}>Moving lists means placing this party again on its new list.</p>}
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className={`${label} mb-2`}>Guests</legend>
          <ul className="divide-y rounded-lg border">
            {draft.guests.map((g, i) => (
              <li key={g.id} data-group className="animate-rise space-y-2.5 p-3">
                <div className="flex items-center gap-1.5">
                  <Input
                    ref={(el) => {
                      if (el) refs.current.set(g.id, el);
                      else refs.current.delete(g.id);
                    }}
                    className="flex-1"
                    value={g.name}
                    aria-label={`Guest ${i + 1} name`}
                    placeholder={g.plusOne ? "Plus-one" : i === 0 ? "Joe Smith" : "Full name"}
                    autoComplete="off"
                    autoCapitalize="words"
                    enterKeyHint={i === draft.guests.length - 1 ? "done" : "next"}
                    onChange={(e) => {
                      setError(null);
                      setGuest(g.id, { name: e.target.value });
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      const next = draft.guests[i + 1];
                      if (next) refs.current.get(next.id)?.focus({ preventScroll: true });
                      else if (g.name.trim()) addGuest(false);
                      // Enter on an empty last row: the guests are done, so save.
                      else save();
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground"
                    aria-label={`Remove ${g.name || "guest"}`}
                    onClick={() => setDraft((d) => ({ ...d, guests: d.guests.filter((x) => x.id !== g.id) }))}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
                  <Segmented
                    size="sm"
                    aria-label={`Age for ${g.name || "guest"}`}
                    value={g.age}
                    onChange={(v) => setGuest(g.id, { age: v as AgeClass })}
                    options={AGE_CLASSES.map((a) => ({ value: a.value, label: a.label, title: a.hint }))}
                  />
                  <label className="flex items-center gap-2 text-sm">
                    <Switch checked={g.plusOne} onCheckedChange={(v) => setGuest(g.id, { plusOne: v })} aria-label={`${g.name || "Guest"} is a plus-one`} />
                    Plus-one
                  </label>
                </div>
              </li>
            ))}
          </ul>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="button" variant="outline" size="sm" onClick={() => addGuest(false)}>
              <Plus /> Guest
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => addGuest(true)}>
              <Plus /> Plus-one
            </Button>
          </div>
        </fieldset>

        {TAG_KINDS.map(({ kind, label: title }) => {
          // When lists are split by this tag, it's the list choice too.
          const picksList = plan.lists.length > 1 && plan.settings.splitBy === kind;
          const listName = picksList ? plan.lists.find((l) => l.id === listIdFor(plan, draftParty))?.name : null;
          return (
            <div key={kind} className="space-y-2">
              <p className={label}>
                {title} {!picksList && <span className="font-normal text-muted-foreground">· optional</span>}
              </p>
              {kind === "whose" && needsPartnerNames(plan.settings) && <PartnerNamesCard plan={plan} compact />}
              <Chips
                aria-label={title}
                value={kind === "whose" ? draft.whose : draft.relation}
                onChange={(v) => setDraft((d) => ({ ...d, [kind]: v }))}
                options={tagOptions(plan.settings, kind).map((o) => ({ value: o.id, label: optionLabel(plan.settings, o) }))}
              />
              {listName && (
                <p className={help}>
                  Ranked on <span className="font-medium text-foreground">{listName}</span>.
                  {party && party.listId !== listIdFor(plan, draftParty) && " Moving lists means placing this party again."}
                </p>
              )}
            </div>
          );
        })}

        <div className="space-y-2">
          <label htmlFor="party-note" className={label}>
            Note
          </label>
          <Input
            id="party-note"
            value={draft.note}
            placeholder="College roommate, went to their wedding"
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          />
        </div>
        {/* Lets the keyboard's Go/Done key submit. */}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}

/** "Save" on phones (tight top bar), "Save · party of 3" with room to spare. */
function SaveLabel({ count }: { count: number }) {
  return (
    <span>
      Save<span className="hidden sm:inline"> · party of {count}</span>
    </span>
  );
}
