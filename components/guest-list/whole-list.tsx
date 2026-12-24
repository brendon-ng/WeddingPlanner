"use client";

import { useMemo, useState } from "react";

import { Card } from "@/components/ui/card";
import { AnimatedNumber } from "@/components/ui/motion";
import { Segmented } from "@/components/ui/segmented";
import { describeHeadcount, everyone, expectedAttendance, totalOf } from "@/lib/guest-list/counting";
import type { Plan } from "@/lib/guest-list/model";
import { cn } from "@/lib/utils";

import { Breakdowns, anyTagged } from "./breakdown";
import { haptic } from "./ui";

type Which = "all" | "ranked" | "unranked";

/**
 * The size and make-up of the whole list, ranked or not, so the numbers mean
 * something as soon as parties are added. Once some are ranked and some
 * aren't, it can show either group alone.
 */
export function WholeList({ plan, className }: { plan: Plan; className?: string }) {
  const groups = useMemo(() => everyone(plan), [plan]);
  const [picked, setPicked] = useState<Which>("all");
  const mixed = groups.ranked.length > 0 && groups.unranked.length > 0;
  const which = mixed ? picked : "all";
  const shown = groups[which];
  const total = totalOf(shown);
  const decline = plan.settings.declinePercent;
  const tagged = anyTagged(groups.all, "whose") || anyTagged(groups.all, "relation");
  const breaksDown = tagged || plan.lists.length > 1;

  const title = which === "ranked" ? "Ranked so far" : which === "unranked" ? "Not ranked yet" : groups.unranked.length > 0 ? "Whole list, ranked or not" : "Whole list";

  if (groups.all.length === 0) return null;
  return (
    <Card className={cn("p-5", className)}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-xs font-medium text-muted-foreground">{title}</h2>
          <p className="mt-1 text-lg font-semibold tabular-nums">
            <AnimatedNumber value={total.seats} /> {total.seats === 1 ? "seat" : "seats"}
            <span className="font-normal text-muted-foreground">
              {" "}
              · <AnimatedNumber value={shown.length} /> {shown.length === 1 ? "party" : "parties"}
            </span>
          </p>
          <p className="text-sm text-muted-foreground">
            {describeHeadcount(total)}
            {decline > 0 && ` · about ${expectedAttendance(total.seats, decline)} attend`}
          </p>
        </div>
        {mixed && (
          <Segmented
            aria-label="Which parties to count"
            className="w-full sm:w-fit"
            value={which}
            onChange={(v) => {
              haptic(5);
              setPicked(v);
            }}
            options={[
              { value: "all", label: "Everyone" },
              { value: "ranked", label: "Ranked" },
              { value: "unranked", label: "Not ranked" },
            ]}
          />
        )}
      </div>
      {breaksDown && (
        <Breakdowns showParties entries={shown} stableFrom={groups.all} lists={plan.lists} settings={plan.settings} className="mt-5 border-t pt-5" />
      )}
      {!tagged && (
        <p className="mt-4 border-t pt-4 text-sm text-muted-foreground">
          Tag parties with whose guest they are and how you know them to see how the list splits.
        </p>
      )}
    </Card>
  );
}
