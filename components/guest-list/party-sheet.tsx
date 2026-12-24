"use client";

import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type MergedEntry, describeHeadcount, expectedAttendance, partyHeadcount } from "@/lib/guest-list/counting";
import { AGE_CLASSES, type Party, type Plan, tagLabel } from "@/lib/guest-list/model";

import { AnimatedNumber } from "@/components/ui/motion";

import { Modal, SeatBadge, haptic } from "./ui";

/** Details for one party, the seats needed through it, and every way to re-rank it. */
export function PartySheet({
  plan,
  party,
  entry,
  onClose,
  onEdit,
  onRerank,
  onNudge,
  onLineHere,
  onDelete,
}: {
  plan: Plan;
  party: Party;
  entry: MergedEntry | undefined;
  onClose: () => void;
  onEdit: () => void;
  onRerank: () => void;
  onNudge: (delta: -1 | 1) => void;
  /** Draws the cutoff line right below this party. */
  onLineHere: () => void;
  onDelete: () => void;
}) {
  const h = partyHeadcount(party, plan.settings);
  const ranked = entry !== undefined;
  const list = plan.lists.length > 1 ? plan.lists.find((l) => l.id === party.listId)?.name : null;
  const decline = plan.settings.declinePercent;
  const listIds = plan.ranks[party.listId] ?? [];
  const listPos = listIds.indexOf(party.id);
  const whose = tagLabel(plan.settings, "whose", party.whose);
  const relation = tagLabel(plan.settings, "relation", party.relation);
  return (
    <Modal
      title={party.name}
      subtitle={
        <span className="flex flex-wrap items-center gap-1.5">
          <SeatBadge seats={h.seats} />
          {list && <Badge variant="outline">{list}</Badge>}
          {whose && whose !== list && <Badge variant="outline">{whose}</Badge>}
          {relation && relation !== list && <Badge variant="outline">{relation}</Badge>}
          {!ranked && <Badge variant="outline">Not placed yet</Badge>}
        </span>
      }
      onClose={onClose}
      footer={
        <>
          <Button
            variant="ghost"
            size="icon"
            className="mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
            aria-label={`Delete ${party.name}`}
            onClick={() => window.confirm(`Delete ${party.name}?`) && onDelete()}
          >
            <Trash2 />
          </Button>
          <Button variant="outline" onClick={onEdit}>
            <Pencil /> Edit
          </Button>
          <Button onClick={onRerank}>{ranked ? "Re-rank" : "Place"}</Button>
        </>
      }
    >
      <div className="space-y-6">
        {entry && (
          <div className="rounded-lg border bg-muted/40 p-4">
            <p key={entry.position} className="animate-in text-xs font-medium text-muted-foreground">
              #{entry.position}
              {plan.lists.length > 1 ? " overall" : ""} · seats needed through here
            </p>
            <div className="mt-1 flex items-center justify-between gap-3">
              <p className="text-3xl font-semibold tracking-tight tabular-nums">
                <AnimatedNumber value={entry.cumulative.seats} />
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  haptic();
                  onLineHere();
                }}
              >
                Draw the line here
              </Button>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {describeHeadcount(entry.cumulative)}
              {decline > 0 && ` · about ${expectedAttendance(entry.cumulative.seats, decline)} attend at ${decline}% declines`}
            </p>
          </div>
        )}

        <div>
          <p className="text-sm font-medium">Guests</p>
          <ul className="mt-1 divide-y">
            {party.guests.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className={g.plusOne ? "text-muted-foreground" : ""}>{g.name}</span>
                <span className="text-xs text-muted-foreground">
                  {AGE_CLASSES.find((a) => a.value === g.age)?.label}
                  {g.plusOne && " · plus-one"}
                </span>
              </li>
            ))}
          </ul>
          {party.guests.length !== h.seats && (
            <p className="mt-2 text-xs text-muted-foreground">
              {party.guests.length} named, {h.seats} counted with your kids, infant and plus-one settings.
            </p>
          )}
          {party.note && <p className="mt-3 text-sm text-muted-foreground">{party.note}</p>}
        </div>

        {ranked && (
          <div>
            <p className="text-sm font-medium">Fine-tune</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                disabled={listPos <= 0}
                onClick={() => {
                  haptic();
                  onNudge(-1);
                }}
              >
                <ArrowUp /> Move up
              </Button>
              <Button
                variant="outline"
                disabled={listPos < 0 || listPos >= listIds.length - 1}
                onClick={() => {
                  haptic();
                  onNudge(1);
                }}
              >
                <ArrowDown /> Move down
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
