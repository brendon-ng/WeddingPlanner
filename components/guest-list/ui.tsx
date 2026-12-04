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

/** The visible area (above the keyboard, below any browser bars), as "top,height". */
function viewportBox(): string {
  const vv = window.visualViewport;
  return vv ? `${Math.round(vv.offsetTop)},${Math.round(vv.height)}` : `0,${window.innerHeight}`;
}

/** Top offset and height of the visible area; follows the on-screen keyboard. */
export function useVisualViewport(): { top: number; height: number } | null {
  const box = useSyncExternalStore(subscribeViewport, viewportBox, () => "");
  if (!box) return null;
  const [top, height] = box.split(",").map(Number);
  return { top, height };
}

function subscribeWidth(cb: () => void) {
  const mq = window.matchMedia("(max-width: 639px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** Phone-width layout (below Tailwind's `sm`). */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribeWidth, () => window.matchMedia("(max-width: 639px)").matches, () => false);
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

/**
 * Stops the page behind a sheet from scrolling. `overflow: hidden` on both the
 * root and body works on current iOS without the jump-to-top that the
 * `position: fixed` trick causes when the keyboard opens and closes.
 */
let locks = 0;
function lockScroll(): () => void {
  const html = document.documentElement.style;
  const body = document.body.style;
  if (locks++ === 0) {
    html.overflow = "hidden";
    body.overflow = "hidden";
  }
  return () => {
    if (--locks === 0) {
      html.overflow = "";
      body.overflow = "";
    }
  };
}

/* ---------- Modal ---------- */

/**
 * Bottom sheet on phones, centred dialog on wider screens.
 * - Slides in and out; closes on Escape, backdrop tap or the close button.
 * - With `action` (forms): on phones it becomes a full-screen page with Cancel
 *   and the action in a top bar, sized to the area above the on-screen keyboard,
 *   so nothing important ever sits under the keyboard and only the form scrolls.
 * - The page behind never scrolls while it is open.
 */
export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  action,
}: {
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Primary button for a form. On phones it moves to the top bar. */
  action?: React.ReactNode;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const phone = useIsPhone();
  const vv = useVisualViewport();

  // Keep the latest onClose without re-running the mount effect: parents pass a new
  // function every render, and re-running it would steal focus from the field being typed in.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const close = useCallback(() => {
    setClosing(true);
    setTimeout(() => onCloseRef.current(), 190);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    const unlock = lockScroll();
    const prevFocus = document.activeElement as HTMLElement | null;
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      unlock();
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, [close]);

  // Phone form: a full-screen page pinned to the visible area.
  if (phone && action) {
    return (
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`fixed inset-x-0 top-0 z-50 flex flex-col bg-surface outline-none ${closing ? "animate-sheet-out" : "animate-sheet-in"}`}
        style={vv ? { top: vv.top, height: vv.height } : { bottom: 0 }}
      >
        <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-line px-2 pt-[env(safe-area-inset-top)]">
          <div className="flex h-14 items-center">
            <button onClick={close} className={`${btnGhost} px-3!`}>
              Cancel
            </button>
          </div>
          <h2 id={titleId} className="truncate text-center font-serif text-xl font-semibold">
            {title}
          </h2>
          <div className="flex h-14 items-center justify-end">{action}</div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
          {subtitle && <div className={`-mt-1 mb-5 text-sm ${muted}`}>{subtitle}</div>}
          {children}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <button
        aria-label="Close"
        tabIndex={-1}
        onClick={close}
        className={`absolute inset-0 touch-none bg-[rgb(20_14_11/0.45)] backdrop-blur-[2px] ${closing ? "animate-fade-out" : "animate-fade-in"}`}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`relative flex max-h-[calc(100dvh-env(safe-area-inset-top)-24px)] w-full flex-col rounded-t-[28px] bg-surface shadow-sheet outline-none sm:max-h-[min(720px,calc(100dvh-48px))] sm:max-w-lg sm:rounded-3xl sm:shadow-lift ${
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
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-4 pb-6">{children}</div>
        {(footer || action) && (
          <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:rounded-b-3xl sm:px-6">
            {footer}
            {action}
          </div>
        )}
        {!footer && !action && <div className="shrink-0 pb-[env(safe-area-inset-bottom)]" />}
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
