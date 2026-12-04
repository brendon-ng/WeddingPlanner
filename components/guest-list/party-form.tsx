"use client";

import { useState } from "react";

import { AGE_CLASSES, type AgeClass, type Guest, type Party, type Plan, newId } from "@/lib/guest-list/model";

import { Modal, btnGhost, btnPrimary, btnSecondary, field, input, muted } from "./ui";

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

  const setGuest = (id: string, patch: Partial<Guest>) =>
    setDraft((d) => ({ ...d, guests: d.guests.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));

  const addPlusOne = () =>
    setDraft((d) => {
      const host = [...d.guests].reverse().find((g) => !g.plusOne && g.name.trim());
      const name = host ? `${host.name.trim().split(/\s+/)[0]}'s plus-one` : "Plus-one";
      return { ...d, guests: [...d.guests, { id: newId(), name, age: "adult", plusOne: true }] };
    });

  const save = () => {
    const guests = draft.guests
      .map((g) => ({ ...g, name: g.name.trim() }))
      .filter((g) => g.name || g.plusOne)
      .map((g) => (g.plusOne && !g.name ? { ...g, name: "Plus-one" } : g));
    if (guests.length === 0) return setError("Add at least one guest.");
    const name =
      draft.name.trim() ||
      (guests.length === 1 ? guests[0].name : guests.filter((g) => !g.plusOne).map((g) => g.name.split(/\s+/)[0]).join(" & "));
    onSave({
      id: party?.id ?? newId(),
      name,
      listId: draft.listId,
      guests,
      tier: party?.tier ?? null,
      ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    });
  };

  const size = draft.guests.filter((g) => g.name.trim() || g.plusOne).length;

  return (
    <Modal
      title={party ? "Edit party" : "Add a party"}
      onClose={onClose}
      footer={
        <>
          <button className={btnSecondary} onClick={onClose}>
            Cancel
          </button>
          <button className={btnPrimary} onClick={save}>
            {party ? "Save" : `Save party of ${size}`}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Party name</span>
          <input
            className={input}
            value={draft.name}
            placeholder="The Smith family"
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            autoFocus={!party}
          />
          <span className={`block text-xs ${muted}`}>Leave blank to name it after the guests.</span>
        </label>

        {plan.lists.length > 1 && (
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Which list?</span>
            <select className={input} value={draft.listId} onChange={(e) => setDraft({ ...draft, listId: e.target.value })}>
              {plan.lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            {party && party.listId !== draft.listId && (
              <span className={`block text-xs ${muted}`}>Moving lists means placing this party again on its new list.</span>
            )}
          </label>
        )}

        <fieldset className="space-y-3">
          <legend className="mb-1.5 text-sm font-medium">Guests invited by name</legend>
          {draft.guests.map((g, i) => (
            <div key={g.id} className="rounded-lg border border-stone-200 p-3 dark:border-stone-800">
              <div className="flex gap-2">
                <input
                  className={input}
                  value={g.name}
                  aria-label={`Guest ${i + 1} name`}
                  placeholder={g.plusOne ? "Plus-one" : i === 0 ? "Joe Smith" : "Name"}
                  onChange={(e) => setGuest(g.id, { name: e.target.value })}
                />
                <button
                  className={`${btnGhost} w-11 shrink-0 px-0`}
                  aria-label={`Remove ${g.name || "guest"}`}
                  onClick={() => setDraft((d) => ({ ...d, guests: d.guests.filter((x) => x.id !== g.id) }))}
                >
                  <span aria-hidden className="text-lg">
                    ×
                  </span>
                </button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select
                  className={`${field} w-auto`}
                  value={g.age}
                  aria-label={`Age for ${g.name || "guest"}`}
                  onChange={(e) => setGuest(g.id, { age: e.target.value as AgeClass })}
                >
                  {AGE_CLASSES.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label} ({a.hint})
                    </option>
                  ))}
                </select>
                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-5 w-5 accent-rose-700"
                    checked={g.plusOne}
                    onChange={(e) => setGuest(g.id, { plusOne: e.target.checked })}
                  />
                  Plus-one
                </label>
              </div>
            </div>
          ))}
          {error && <p className="text-sm text-red-700 dark:text-red-300">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button className={btnSecondary} onClick={() => setDraft((d) => ({ ...d, guests: [...d.guests, blankGuest()] }))}>
              + Guest
            </button>
            <button className={btnSecondary} onClick={addPlusOne}>
              + Plus-one
            </button>
          </div>
        </fieldset>

        <label className="block space-y-1.5">
          <span className="text-sm font-medium">Note (optional)</span>
          <input
            className={input}
            value={draft.note}
            placeholder="College roommate, invited us to theirs"
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          />
        </label>
      </div>
    </Modal>
  );
}
