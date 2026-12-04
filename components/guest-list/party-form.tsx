"use client";

import { useEffect, useRef, useState } from "react";

import { AGE_CLASSES, type AgeClass, type Guest, type Party, type Plan, newId } from "@/lib/guest-list/model";

import { ICON, Icon, Modal, btnGhost, btnPrimary, btnSecondary, eyebrow, field, iconBtn, input, muted, useIsPhone } from "./ui";

type Draft = { name: string; listId: string; guests: Guest[]; note: string };

function blankGuest(): Guest {
  return { id: newId(), name: "", age: "adult", plusOne: false };
}

/** Add or edit a party: its name, list, and each guest by name with age and plus-one flag. */
export function PartyForm({
  plan,
  party,
  defaultListId,
  onSave,
  onClose,
}: {
  plan: Plan;
  party: Party | null;
  defaultListId: string;
  onSave: (party: Party) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() =>
    party
      ? { name: party.name, listId: party.listId, guests: party.guests, note: party.note ?? "" }
      : { name: "", listId: defaultListId, guests: [blankGuest()], note: "" },
  );
  const [error, setError] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLInputElement>());
  // On phones, don't pop the keyboard while the page is still sliding in; let the person tap a field.
  const phone = useIsPhone();

  // Focus a guest field that was just added.
  useEffect(() => {
    if (!focusId) return;
    refs.current.get(focusId)?.focus();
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

  const cleaned = draft.guests
    .map((g) => ({ ...g, name: g.name.trim() }))
    .filter((g) => g.name || g.plusOne)
    .map((g) => (g.plusOne && !g.name ? { ...g, name: "Plus-one" } : g));

  const save = () => {
    if (cleaned.length === 0) {
      setError("Add at least one guest by name.");
      const first = draft.guests[0];
      if (first) refs.current.get(first.id)?.focus();
      return;
    }
    const name =
      draft.name.trim() ||
      (cleaned.length === 1 ? cleaned[0].name : cleaned.filter((g) => !g.plusOne).map((g) => g.name.split(/\s+/)[0]).join(" & "));
    onSave({
      id: party?.id ?? newId(),
      name,
      listId: draft.listId,
      guests: cleaned,
      ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    });
  };

  return (
    <Modal
      title={party ? "Edit party" : "New party"}
      subtitle={party ? undefined : "Everyone invited together. They're ranked as one."}
      onClose={onClose}
      footer={
        <button className={`${btnGhost} mr-auto`} onClick={onClose}>
          Cancel
        </button>
      }
      action={
        <button className={`${btnPrimary} sm:min-w-36`} onClick={save}>
          {party ? "Save" : cleaned.length > 0 ? <SaveLabel count={cleaned.length} /> : "Save"}
        </button>
      }
    >
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="block">
          <span className={eyebrow}>Party name</span>
          <input
            className={`${input} mt-2`}
            value={draft.name}
            placeholder="The Smith family"
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="next"
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                refs.current.get(draft.guests[0]?.id)?.focus();
              }
            }}
            autoFocus={!party && !phone}
          />
          <span className={`mt-1.5 block text-xs ${muted}`}>Optional. Leave blank to name it after the guests.</span>
        </label>

        {plan.lists.length > 1 && (
          <div>
            <span className={eyebrow}>On which list</span>
            <div className="mt-2 flex flex-wrap gap-2" role="radiogroup">
              {plan.lists.map((l) => (
                <button
                  type="button"
                  key={l.id}
                  role="radio"
                  aria-checked={draft.listId === l.id}
                  onClick={() => setDraft({ ...draft, listId: l.id })}
                  className={`min-h-11 rounded-full border px-4 text-sm font-medium transition active:scale-95 ${
                    draft.listId === l.id ? "border-accent bg-accent-soft text-accent" : "border-line-strong bg-surface text-ink hover:bg-surface-2"
                  }`}
                >
                  {l.name}
                </button>
              ))}
            </div>
            {party && party.listId !== draft.listId && <p className={`mt-1.5 text-xs ${muted}`}>Moving lists means placing this party again on its new list.</p>}
          </div>
        )}

        <fieldset>
          <legend className={eyebrow}>Guests</legend>
          <ul className="mt-2 space-y-2.5">
            {draft.guests.map((g, i) => (
              <li key={g.id} className="animate-rise rounded-2xl border border-line bg-surface-2/50 p-2.5">
                <div className="flex items-center gap-1.5">
                  <input
                    ref={(el) => {
                      if (el) refs.current.set(g.id, el);
                      else refs.current.delete(g.id);
                    }}
                    className={`${field} min-w-0 flex-1 bg-surface`}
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
                      if (next) refs.current.get(next.id)?.focus();
                      else if (g.name.trim()) addGuest(false);
                      else (e.target as HTMLInputElement).blur();
                    }}
                  />
                  <button
                    type="button"
                    className={iconBtn}
                    aria-label={`Remove ${g.name || "guest"}`}
                    onClick={() => setDraft((d) => ({ ...d, guests: d.guests.filter((x) => x.id !== g.id) }))}
                  >
                    <Icon d={ICON.trash} className="h-[18px] w-[18px]" />
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <div className="flex rounded-full border border-line bg-surface p-0.5" role="radiogroup" aria-label={`Age for ${g.name || "guest"}`}>
                    {AGE_CLASSES.map((a) => (
                      <button
                        type="button"
                        key={a.value}
                        role="radio"
                        aria-checked={g.age === a.value}
                        title={a.hint}
                        onClick={() => setGuest(g.id, { age: a.value as AgeClass })}
                        className={`min-h-11 rounded-full px-2.5 text-[13px] font-medium transition active:scale-95 sm:px-3 ${
                          g.age === a.value ? "bg-ink text-paper" : "text-muted hover:text-ink"
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={g.plusOne}
                    onClick={() => setGuest(g.id, { plusOne: !g.plusOne })}
                    className={`inline-flex min-h-12 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition active:scale-95 ${
                      g.plusOne ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-muted hover:text-ink"
                    }`}
                  >
                    {g.plusOne && <Icon d={ICON.check} className="h-3.5 w-3.5" />}
                    Plus-one
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {error && (
            <p role="alert" className="mt-2 text-sm text-danger">
              {error}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btnSecondary} onClick={() => addGuest(false)}>
              <Icon d={ICON.plus} className="h-4 w-4" /> Guest
            </button>
            <button type="button" className={btnSecondary} onClick={() => addGuest(true)}>
              <Icon d={ICON.plus} className="h-4 w-4" /> Plus-one
            </button>
          </div>
        </fieldset>

        <label className="block">
          <span className={eyebrow}>Note</span>
          <input
            className={`${input} mt-2`}
            value={draft.note}
            placeholder="College roommate · went to their wedding"
            autoComplete="off"
            enterKeyHint="done"
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          />
        </label>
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
