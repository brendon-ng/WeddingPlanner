"use client";

import { ToggleGroup } from "radix-ui";

import { cn } from "@/lib/utils";

/** A single-choice segmented control (Radix toggle group) in the shadcn tabs-list style. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = "default",
  "aria-label": ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; title?: string }[];
  className?: string;
  size?: "default" | "sm";
  "aria-label": string;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={(v) => v && onChange(v as T)}
      aria-label={ariaLabel}
      className={cn("inline-flex w-fit items-center rounded-lg bg-muted p-[3px] text-muted-foreground", size === "sm" ? "h-8" : "h-9", className)}
    >
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          title={o.title}
          className={cn(
            "relative inline-flex h-full flex-1 items-center justify-center whitespace-nowrap rounded-md font-medium outline-none transition-[color,box-shadow,background-color] after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-[''] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm dark:data-[state=on]:bg-input/30",
            size === "sm" ? "px-2 text-xs" : "px-2.5 text-sm",
          )}
        >
          {o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
