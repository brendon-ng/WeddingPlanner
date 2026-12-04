"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const SPRING = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Animates children of `ref` that carry `data-flip` from where they were to
 * where they are now whenever `key` changes (FLIP), so reordered rows glide
 * into place instead of jumping.
 */
export function useFlip<T extends HTMLElement>(key: unknown) {
  const ref = useRef<T>(null);
  const prev = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const items = root.querySelectorAll<HTMLElement>("[data-flip]");
    const next = new Map<string, number>();
    items.forEach((el) => next.set(el.dataset.flip!, el.getBoundingClientRect().top));
    if (!reducedMotion() && prev.current.size) {
      items.forEach((el) => {
        const before = prev.current.get(el.dataset.flip!);
        const after = next.get(el.dataset.flip!)!;
        if (before === undefined) {
          el.animate([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: SPRING });
        } else if (Math.abs(before - after) > 1) {
          el.animate([{ transform: `translateY(${before - after}px)` }, { transform: "none" }], { duration: 380, easing: SPRING });
        }
      });
    }
    prev.current = next;
  }, [key]);
  return ref;
}

/**
 * Slides an indicator element (`[data-indicator]` inside `ref`) under the
 * element matching `[data-active="true"]`. Positioned directly on the DOM, so
 * it never causes a re-render and follows resizes.
 */
export function useIndicator<T extends HTMLElement>(key: unknown) {
  const ref = useRef<T>(null);
  const placed = useRef(false);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const place = () => {
      const bar = root.querySelector<HTMLElement>("[data-indicator]");
      const active = root.querySelector<HTMLElement>('[data-active="true"]');
      if (!bar) return;
      if (!active) {
        bar.style.opacity = "0";
        return;
      }
      const r = root.getBoundingClientRect();
      const a = active.getBoundingClientRect();
      if (!placed.current) bar.style.transition = "none";
      bar.style.opacity = "1";
      bar.style.width = `${a.width}px`;
      bar.style.transform = `translateX(${a.left - r.left}px)`;
      if (!placed.current) {
        void bar.offsetWidth;
        bar.style.transition = "";
        placed.current = true;
      }
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(root);
    return () => ro.disconnect();
  }, [key]);
  return ref;
}

/** A number that counts to its new value instead of snapping. */
export function AnimatedNumber({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  // React renders the first value only; after that the effect owns the text.
  const [initial] = useState(value);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = shown.current;
    if (from === value || reducedMotion()) {
      shown.current = value;
      el.textContent = String(value);
      return;
    }
    const start = performance.now();
    const dur = Math.min(600, 250 + Math.abs(value - from) * 12);
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      const v = Math.round(from + (value - from) * eased);
      shown.current = v;
      el.textContent = String(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <span ref={ref} className={className}>
      {initial}
    </span>
  );
}
