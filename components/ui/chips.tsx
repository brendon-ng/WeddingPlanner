"use client";

import { ToggleGroup } from "radix-ui";

import { cn } from "@/lib/utils";

/**
 * A wrapping row of single-choice chips (Radix toggle group). Unlike
 * `Segmented`, it wraps onto more lines on a phone instead of scrolling, and
 * tapping the chosen chip again clears it, so the choice stays optional.
 */
const chip = cn(
  "relative inline-flex h-8 max-w-full select-none items-center rounded-full border bg-background px-3 text-sm font-medium text-muted-foreground shadow-xs outline-none",
  "transition-[color,background-color,border-color,transform] duration-150 after:absolute after:-inset-y-1.5 after:-inset-x-1 after:content-['']",
  "hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-95 active:duration-75",
  "data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground dark:bg-input/30",
);

export function Chips({
  value,
  onChange,
  options,
  className,
  "aria-label": ariaLabel,
}: {
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  options: { value: string; label: React.ReactNode }[];
  className?: string;
  "aria-label": string;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value ?? ""}
      onValueChange={(v) => onChange(v || undefined)}
      aria-label={ariaLabel}
      className={cn("flex flex-wrap gap-2", className)}
    >
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          className={chip}
        >
          {o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

/** The same chips, any number on at once. */
export function MultiChips({
  value,
  onChange,
  options,
  className,
  "aria-label": ariaLabel,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  options: { value: string; label: React.ReactNode }[];
  className?: string;
  "aria-label": string;
}) {
  return (
    <ToggleGroup.Root type="multiple" value={value} onValueChange={onChange} aria-label={ariaLabel} className={cn("flex flex-wrap gap-2", className)}>
      {options.map((o) => (
        <ToggleGroup.Item key={o.value} value={o.value} className={chip}>
          {o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
