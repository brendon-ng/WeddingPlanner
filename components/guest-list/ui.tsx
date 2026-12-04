"use client";

import { useEffect, useId, useRef } from "react";

import type { Tier } from "@/lib/guest-list/model";

export const btn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50";
export const btnPrimary = `${btn} bg-rose-700 text-white hover:bg-rose-800 active:bg-rose-900 dark:bg-rose-600 dark:hover:bg-rose-500`;
export const btnSecondary = `${btn} border border-stone-300 bg-white text-stone-800 hover:bg-stone-100 active:bg-stone-200 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800`;
export const btnGhost = `${btn} text-stone-700 hover:bg-stone-100 active:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-800`;
export const btnDanger = `${btn} border border-red-300 bg-white text-red-700 hover:bg-red-50 dark:border-red-900 dark:bg-stone-900 dark:text-red-300 dark:hover:bg-red-950`;
/** Text field styles without a width; `input` adds full width. */
export const field =
  "min-h-11 rounded-lg border border-stone-300 bg-white px-3 text-base text-stone-900 placeholder:text-stone-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-200 sm:text-sm dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:focus:ring-rose-900";
export const input = `${field} w-full`;
export const card = "rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900";
export const muted = "text-stone-600 dark:text-stone-400";

export const tierStyles: Record<Tier, { dot: string; chip: string }> = {
  1: {
    dot: "bg-rose-600",
    chip: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
  },
  2: {
    dot: "bg-amber-500",
    chip: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  },
  3: {
    dot: "bg-sky-500",
    chip: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  },
};

/** Bottom sheet on phones, centred dialog on wider screens. Closes on Escape or backdrop tap. */
export function Modal({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button aria-label="Close" className="absolute inset-0 bg-stone-950/50" onClick={onClose} tabIndex={-1} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-white shadow-xl outline-none sm:max-w-lg sm:rounded-2xl dark:bg-stone-900"
      >
        <div className="flex items-center justify-between gap-2 border-b border-stone-200 py-2 pr-2 pl-5 dark:border-stone-800">
          <h2 id={titleId} className="truncate font-serif text-xl">
            {title}
          </h2>
          <button onClick={onClose} className={`${btnGhost} w-11 px-0`} aria-label="Close">
            <span aria-hidden className="text-xl leading-none">
              ×
            </span>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-stone-200 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-stone-800">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function SeatBadge({ seats, className = "" }: { seats: number; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full bg-stone-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-stone-700 dark:bg-stone-800 dark:text-stone-200 ${className}`}
    >
      {seats} {seats === 1 ? "seat" : "seats"}
    </span>
  );
}

export function TierChip({ tier, label }: { tier: Tier; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${tierStyles[tier].chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${tierStyles[tier].dot}`} aria-hidden />
      {label}
    </span>
  );
}
