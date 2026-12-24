"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { setPartners } from "@/lib/guest-list/actions";
import { type Plan, suggestPartnerNames } from "@/lib/guest-list/model";

import { usePlanStore } from "./plan-store";
import { haptic } from "./ui";

/**
 * Asks for the couple's first names while any label still reads "Partner 1".
 * Filled in with what the accounts sharing the list already say, so it is
 * often a single tap. It never applies a guess by itself: parties may already
 * be tagged, and only the couple knows who they meant. Not a <form>, because
 * it also sits inside the party form.
 */
export function PartnerNamesCard({ plan, compact = false, className }: { plan: Plan; compact?: boolean; className?: string }) {
  const { update, cloud } = usePlanStore();
  const [draft, setDraft] = useState<[string | null, string | null]>([null, null]);

  const accounts = cloud.members.length > 0 ? cloud.members.map((m) => m.name) : cloud.user ? [cloud.user.name] : [];
  const suggested = suggestPartnerNames(plan.settings, accounts);
  const names: [string, string] = [draft[0] ?? suggested[0], draft[1] ?? suggested[1]];
  const ready = names.every((n) => n.trim());

  /** Who is already tagged with each partner, so the names go the right way round. */
  const tagged = [0, 1].map((i) => plan.parties.filter((p) => p.whose === `p${i + 1}` || p.whose === `p${i + 1}-parents`).map((p) => p.name));

  const save = () => {
    if (!ready) return;
    haptic();
    update((p) => setPartners(p, [names[0].trim(), names[1].trim()]));
  };

  return (
    <div
      role="group"
      aria-label="Your names"
      className={cn("rounded-xl border bg-card text-card-foreground", compact ? "rounded-lg p-3" : "p-5 shadow-xs", className)}
    >
      <p className="text-sm font-medium">What are your names?</p>
      <p className={cn("mt-0.5 text-muted-foreground", compact ? "text-xs" : "text-sm")}>We&apos;ll use them to show whose guest each party is.</p>
      <div className={cn("mt-3 grid grid-cols-2 gap-2", !compact && "sm:grid-cols-[1fr_1fr_auto] sm:gap-3")}>
        {([0, 1] as const).map((i) => (
          <div key={i} className="min-w-0 space-y-1.5">
            <Input
              aria-label={i === 0 ? "One partner's first name" : "The other partner's first name"}
              placeholder="First name"
              value={names[i]}
              autoCapitalize="words"
              autoComplete="off"
              enterKeyHint={ready ? "done" : "next"}
              onChange={(e) => {
                const v = e.target.value;
                setDraft((d) => (i === 0 ? [v, d[1]] : [d[0], v]));
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (ready) save();
                else e.currentTarget.closest("[role=group]")?.querySelectorAll("input")[i === 0 ? 1 : 0]?.focus();
              }}
            />
            {tagged[i].length > 0 && (
              <p className="line-clamp-2 text-xs text-muted-foreground">
                Guests: {tagged[i].slice(0, 2).join(", ")}
                {tagged[i].length > 2 && ` and ${tagged[i].length - 2} more`}
              </p>
            )}
          </div>
        ))}
        <Button type="button" onClick={save} disabled={!ready} className={cn("col-span-2 h-10 sm:h-9", !compact && "sm:col-span-1")}>
          Save names
        </Button>
      </div>
    </div>
  );
}
