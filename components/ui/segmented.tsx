"use client";

import { ToggleGroup } from "radix-ui";

import { useIndicator } from "./motion";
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
  // The white "thumb" slides between options instead of jumping.
  const ref = useIndicator<HTMLDivElement>(value);
  return (
    <ToggleGroup.Root
      type="single"
      value={value}
      onValueChange={(v) => v && onChange(v as T)}
      aria-label={ariaLabel}
      ref={ref}
      className={cn("relative inline-flex w-fit items-center rounded-lg bg-muted p-[3px] text-muted-foreground", size === "sm" ? "h-8" : "h-9", className)}
    >
      <span
        data-indicator
        aria-hidden
        className="pointer-events-none absolute top-[3px] bottom-[3px] left-0 rounded-md bg-background opacity-0 shadow-sm transition-[transform,width] duration-300 ease-spring dark:bg-input/30"
      />
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          title={o.title}
          data-active={o.value === value}
          className={cn(
            "relative z-10 inline-flex h-full flex-1 items-center justify-center whitespace-nowrap rounded-md font-medium outline-none transition-[color,box-shadow,transform] after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-[''] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 active:scale-95 data-[state=on]:text-foreground",
            size === "sm" ? "px-2 text-xs" : "px-2.5 text-sm",
          )}
        >
          {o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
