"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

/* ---------- Shared class strings ---------- */

const press = "transition-[transform,background-color,border-color,color,box-shadow,opacity] duration-150 active:scale-[0.97] active:duration-75";

export const btn = `inline-flex min-h-11 select-none items-center justify-center gap-2 rounded-full px-5 text-[15px] font-medium ${press} disabled:pointer-events-none disabled:opacity-40`;
export const btnPrimary = `${btn} bg-accent text-accent-ink shadow-[0_1px_0_rgb(255_255_255/0.15)_inset,0_6px_16px_-8px_var(--color-accent)] hover:bg-accent-hover active:bg-accent-press`;
export const btnSecondary = `${btn} border border-line-strong bg-surface text-ink hover:border-ink/30 hover:bg-surface-2 active:bg-surface-2`;
export const btnGhost = `${btn} text-muted hover:bg-surface-2 hover:text-ink active:bg-line`;
export const btnDanger = `${btn} border border-danger/30 bg-surface text-danger hover:bg-danger-soft active:bg-danger-soft`;
export const iconBtn = `inline-flex h-11 w-11 shrink-0 select-none items-center justify-center rounded-full text-muted ${press} hover:bg-surface-2 hover:text-ink active:bg-line disabled:pointer-events-none disabled:opacity-30`;

/** Text field styles without a width; `input` adds full width. 16px text on phones stops iOS zooming in. */
export const field =
  "min-h-12 rounded-xl border border-line-strong bg-surface px-3.5 text-base text-ink placeholder:text-faint transition-[border-color,box-shadow] duration-150 focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15 sm:min-h-11 sm:text-[15px]";
export const input = `${field} w-full`;
export const card = "rounded-2xl border border-line bg-surface shadow-card";
/** A card that is itself a button: lifts on hover, sinks on press. */
export const cardButton = `${card} ${press} hover:border-line-strong hover:shadow-lift active:shadow-card`;
export const muted = "text-muted";
export const eyebrow = "text-[11px] font-semibold uppercase tracking-[0.14em] text-gold";

/* ---------- Device helpers ---------- */

/** A light tap on phones that support it (most Android). Silent elsewhere. */
export function haptic(ms = 8) {
  try {
    navigator.vibrate?.(ms);
  } catch {}
}

function subscribeViewport(cb: () => void) {
  const vv = window.visualViewport;
  vv?.addEventListener("resize", cb);
  vv?.addEventListener("scroll", cb);
  window.addEventListener("resize", cb);
  return () => {
    vv?.removeEventListener("resize", cb);
    vv?.removeEventListener("scroll", cb);
    window.removeEventListener("resize", cb);
  };
}

/** Height of the on-screen keyboard (or anything covering the bottom of the layout viewport), in px. */
function keyboardInset(): number {
  const vv = window.visualViewport;
  if (!vv) return 0;
  return Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
}

export function useKeyboardInset(): number {
  return useSyncExternalStore(subscribeViewport, keyboardInset, () => 0);
}

/** True while a text field has focus and the visible area has shrunk, i.e. the keyboard is up. */
export function useKeyboardOpen(): boolean {
  const height = useSyncExternalStore(
    subscribeViewport,
    () => window.visualViewport?.height ?? window.innerHeight,
    () => 0,
  );
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    const update = () => {
      const el = document.activeElement as HTMLElement | null;
      setFocused(!!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT") && (el as HTMLInputElement).type !== "range" && (el as HTMLInputElement).type !== "checkbox");
    };
    const later = () => setTimeout(update, 0);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", later);
    };
  }, []);
  return focused && height > 0 && typeof window !== "undefined" && height < window.screen.height * 0.75;
}

/** Locks page scroll behind a sheet without the iOS jump-to-top (body position trick). */
function lockScroll(): () => void {
  const y = window.scrollY;
  const body = document.body.style;
  const prev = { position: body.position, top: body.top, width: body.width, overflow: body.overflow };
  body.position = "fixed";
  body.top = `-${y}px`;
  body.width = "100%";
  body.overflow = "hidden";
  return () => {
    body.position = prev.position;
    body.top = prev.top;
    body.width = prev.width;
    body.overflow = prev.overflow;
    window.scrollTo(0, y);
  };
}

/* ---------- Modal ---------- */

/**
 * Bottom sheet on phones, centred dialog on wider screens.
 * - Slides in and out; closes on Escape, backdrop tap or the close button.
 * - Sits on top of the on-screen keyboard and shrinks to the visible area, so
 *   the footer buttons and the focused field are never hidden behind it.
 * - Locks the page behind it so scrolling the sheet never scrolls the page.
 */
export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const kb = useKeyboardInset();

  const close = useCallback(() => {
    setClosing(true);
    setTimeout(onClose, 190);
  }, [onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    const unlock = lockScroll();
    const prevFocus = document.activeElement as HTMLElement | null;
    // Focus the panel, unless a field inside asked for autofocus.
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      unlock();
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, [close]);

  // Keep a focused field in view once the keyboard has finished opening.
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const onFocus = (e: FocusEvent) => {
      const t = e.target as HTMLElement;
      if (!t.matches("input:not([type=checkbox]):not([type=range]),select,textarea")) return;
      setTimeout(() => t.scrollIntoView({ block: "nearest", behavior: "smooth" }), 280);
    };
    el.addEventListener("focusin", onFocus);
    return () => el.removeEventListener("focusin", onFocus);
  }, []);

  return (
    <div className="fixed inset-x-0 top-0 z-50 flex items-end justify-center sm:items-center sm:p-6" style={{ bottom: kb }}>
      <button
        aria-label="Close"
        tabIndex={-1}
        onClick={close}
        className={`absolute inset-0 bg-[rgb(20_14_11/0.45)] backdrop-blur-[2px] ${closing ? "animate-fade-out" : "animate-fade-in"}`}
        style={{ bottom: -kb }}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`relative flex max-h-[calc(100%-env(safe-area-inset-top)-12px)] w-full flex-col rounded-t-[28px] bg-surface shadow-sheet outline-none sm:max-h-[min(720px,100%)] sm:max-w-lg sm:rounded-3xl sm:shadow-lift ${
          closing ? "animate-sheet-out sm:animate-dialog-out" : "animate-sheet-in sm:animate-dialog-in"
        }`}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line-strong sm:hidden" aria-hidden />
        <div className="flex shrink-0 items-start justify-between gap-3 pt-3 pr-3 pl-6 sm:pt-5">
          <div className="min-w-0 pt-1.5">
            <h2 id={titleId} className="font-serif text-[26px] leading-tight font-semibold text-balance">
              {title}
            </h2>
            {subtitle && <div className={`mt-1 text-sm ${muted}`}>{subtitle}</div>}
          </div>
          <button onClick={close} className={iconBtn} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        <div ref={body} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-4 pb-6">
          {children}
        </div>
        {footer && (
          <div
            className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line bg-surface/95 px-4 pt-3 backdrop-blur sm:rounded-b-3xl sm:px-6"
            style={{ paddingBottom: kb > 0 ? 12 : "max(12px, env(safe-area-inset-bottom))" }}
          >
            {footer}
          </div>
        )}
        {!footer && <div className="shrink-0" style={{ height: kb > 0 ? 0 : "env(safe-area-inset-bottom)" }} />}
      </div>
    </div>
  );
}

/* ---------- Small pieces ---------- */

export function SeatBadge({ seats, className = "" }: { seats: number; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-baseline gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium tabular-nums text-ink ${className}`}>
      <span className="font-semibold">{seats}</span>
      <span className="text-muted">{seats === 1 ? "seat" : "seats"}</span>
    </span>
  );
}

export function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function Icon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export const ICON = {
  plus: "M12 5v14M5 12h14",
  up: "M12 19V5M5 12l7-7 7 7",
  down: "M12 5v14M19 12l-7 7-7-7",
  minus: "M5 12h14",
  edit: "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  skip: "M5 5l7 7-7 7M13 5l7 7-7 7",
  equal: "M5 9h14M5 15h14",
  check: "M5 12l5 5L20 7",
  chevron: "M9 6l6 6-6 6",
  sparkle: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6",
  download: "M12 4v12M6 10l6 6 6-6M5 20h14",
  upload: "M12 20V8M6 14l6-6 6 6M5 4h14",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7",
} as const;
