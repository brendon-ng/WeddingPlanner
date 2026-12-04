"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { AGE_CLASSES, type AgeClass, type Guest, type Party, type Plan, newId } from "@/lib/guest-list/model";

import { Modal, useIsPhone } from "./ui";

const label = "text-sm font-medium";
const help = "text-xs text-muted-foreground";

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
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
      }
      action={
        <Button size={phone ? "sm" : "default"} onClick={save}>
          {party ? "Save" : cleaned.length > 0 ? <SaveLabel count={cleaned.length} /> : "Save"}
        </Button>
      }
    >
      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="space-y-2">
          <label htmlFor="party-name" className={label}>
            Party name
          </label>
          <Input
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
                refs.current.get(draft.guests[0]?.id)?.focus();
              }
            }}
            autoFocus={!party && !phone}
          />
          <p className={help}>Optional. Leave blank to name it after the guests.</p>
        </div>

        {plan.lists.length > 1 && (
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
              <li key={g.id} className="animate-rise space-y-2.5 p-3">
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
                      if (next) refs.current.get(next.id)?.focus();
                      else if (g.name.trim()) addGuest(false);
                      else (e.target as HTMLInputElement).blur();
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
