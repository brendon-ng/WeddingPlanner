"use client";

import { XIcon } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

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
 * - With `form`: on phones it becomes a full-screen page with Cancel in a top
 *   bar and the footer pinned along the bottom, sized to the area above the
 *   on-screen keyboard, so the primary button never sits under the keyboard
 *   and only the form scrolls.
 * - The page behind never scrolls while it is open.
 */
export function Modal({
  title,
  subtitle,
  onClose,
  children,
  notice,
  footer,
  form,
  closeLabel = "Cancel",
}: {
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  /** A strip pinned between the content and the footer, so it stays in view above the keyboard. */
  notice?: React.ReactNode;
  footer?: React.ReactNode;
  /** A form: on phones, a full-screen page that stays above the keyboard, footer pinned at the bottom. */
  form?: boolean;
  /** Label of the phone form page's top-left button. */
  closeLabel?: string;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const phone = useIsPhone();
  const vv = useVisualViewport();
  const keyboard = useKeyboardOpen();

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
  if (phone && form) {
    return (
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          "fixed inset-x-0 top-0 z-50 flex flex-col bg-background outline-none",
          // The page is sized to the visible area, but iOS can leave a strip between that
          // area and the keyboard (behind its floating autofill bar) and shows the layout
          // viewport there. Extend the background past both edges so the app behind never shows.
          "before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-[100lvh] before:bg-background",
          "after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-[100lvh] after:bg-background",
          closing ? "animate-sheet-out" : "animate-sheet-in",
        )}
        style={vv ? { top: vv.top, height: vv.height } : { bottom: 0 }}
      >
        <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b px-2 pt-[env(safe-area-inset-top)]">
          <div className="flex h-12 items-center">
            <Button variant="ghost" size="sm" onClick={close}>
              {closeLabel}
            </Button>
          </div>
          <h2 id={titleId} className="truncate text-center text-base font-semibold">
            {title}
          </h2>
          <div aria-hidden />
        </div>
        <div data-modal-body className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
          {subtitle && <div className="mb-5 text-sm text-muted-foreground">{subtitle}</div>}
          {children}
        </div>
        <div role="status" className="shrink-0">
          {notice}
        </div>
        {/* A `form` page keeps its footer buttons in a bar along the bottom, above the keyboard. */}
        {/* Slim (48px) so it takes little room above the keyboard; the home-indicator inset only applies when the keyboard is down. */}
        {footer && (
          <div
            className={cn(
              "flex shrink-0 items-center justify-end gap-2 border-t bg-background px-4 pt-1.5",
              keyboard ? "pb-1.5" : "pb-[max(6px,env(safe-area-inset-bottom))]",
            )}
          >
            {footer}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <button
        aria-label="Close"
        tabIndex={-1}
        onClick={close}
        className={cn("absolute inset-0 touch-none bg-black/50", closing ? "animate-fade-out" : "animate-fade-in")}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          "relative flex max-h-[calc(100dvh-env(safe-area-inset-top)-24px)] w-full flex-col rounded-t-xl border bg-background shadow-lg outline-none sm:max-h-[min(720px,calc(100dvh-48px))] sm:max-w-lg sm:rounded-xl",
          closing ? "animate-sheet-out sm:animate-dialog-out" : "animate-sheet-in sm:animate-dialog-in",
        )}
      >
        <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-muted sm:hidden" aria-hidden />
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-3 sm:px-6 sm:pt-6">
          <div className="min-w-0 space-y-1.5">
            <h2 id={titleId} className="text-lg leading-tight font-semibold text-balance">
              {title}
            </h2>
            {subtitle && <div className="text-sm text-muted-foreground">{subtitle}</div>}
          </div>
          <Button variant="ghost" size="icon-sm" className="-mt-1 -mr-2 text-muted-foreground" onClick={close} aria-label="Close">
            <XIcon />
          </Button>
        </div>
        <div data-modal-body className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-5 sm:px-6 sm:pb-6">{children}</div>
        <div role="status" className="shrink-0">
          {notice}
        </div>
        {footer && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6 sm:pb-4">
            {footer}
          </div>
        )}
        {!footer && <div className="shrink-0 pb-[env(safe-area-inset-bottom)]" />}
      </div>
    </div>
  );
}

/**
 * Call from a form's onFocus: once the on-screen keyboard has opened, scrolls the
 * dialog just enough to show `button` under the focused field, without pushing
 * the field itself out of view.
 */
export function revealSubmit(field: EventTarget, button: HTMLElement | null) {
  if (!(field instanceof HTMLElement) || !button) return;
  setTimeout(() => {
    const box = button.closest<HTMLElement>("[data-modal-body]");
    if (!box || document.activeElement !== field) return;
    const c = box.getBoundingClientRect();
    const need = button.getBoundingClientRect().bottom + 16 - c.bottom;
    const room = field.getBoundingClientRect().top - c.top - 8;
    if (need > 0 && room > 0) box.scrollBy({ top: Math.min(need, room), behavior: "smooth" });
  }, 350);
}

/**
 * Call from a form's onFocus: scrolls the dialog so the whole group around the
 * focused field (marked `data-group`, e.g. a guest's name plus their age and
 * plus-one controls) sits in view above the footer and keyboard, not just the
 * field itself. Runs again once the keyboard has finished opening.
 */
export function revealGroup(field: EventTarget) {
  if (!(field instanceof HTMLElement)) return;
  const group = field.closest<HTMLElement>("[data-group]");
  const box = field.closest<HTMLElement>("[data-modal-body]");
  if (!group || !box) return;
  // Layout offsets, not getBoundingClientRect: a row that was just added is still
  // sliding in, and its transform would make it look lower than it will land.
  const topIn = (el: HTMLElement) => {
    let y = 0;
    for (let n: HTMLElement | null = el; n && n !== box; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
    return y - box.scrollTop;
  };
  const run = () => {
    if (document.activeElement !== field) return;
    const pad = 12;
    const gTop = topIn(group);
    const gBottom = gTop + group.offsetHeight;
    const fTop = topIn(field);
    if (gBottom + pad > box.clientHeight) {
      // Bring the group's bottom into view, but never push the field itself off the top.
      const by = Math.min(gBottom + pad - box.clientHeight, fTop - pad);
      if (by > 0) box.scrollBy({ top: by, behavior: "smooth" });
    } else if (gTop - pad < 0) {
      box.scrollBy({ top: gTop - pad, behavior: "smooth" });
    }
  };
  requestAnimationFrame(run);
  // Again once the keyboard has finished opening and the visible area has shrunk.
  setTimeout(run, 400);
}

/* ---------- Small pieces ---------- */

export function SeatBadge({ seats, className }: { seats: number; className?: string }) {
  return (
    <Badge variant="secondary" className={className}>
      {seats} {seats === 1 ? "seat" : "seats"}
    </Badge>
  );
}

/** A party's tags as small, quiet pills, so they never read as guest names. */
export function TagPills({ tags, className }: { tags: string[]; className?: string }) {
  if (tags.length === 0) return null;
  return (
    <span className={cn("flex flex-wrap gap-1", className)}>
      {tags.map((t) => (
        <span key={t} className="max-w-40 truncate rounded-full border bg-muted/60 px-2 text-[11px] leading-[18px] font-medium text-muted-foreground">
          {t}
        </span>
      ))}
    </span>
  );
}

/**
 * The text of a party's row: name, a detail line and tag pills. The pills
 * follow the name on wider screens and sit on their own line on phones, where
 * a name and two pills don't fit side by side.
 */
export function PartyLines({ name, detail, tags }: { name: string; detail: React.ReactNode; tags: string[] }) {
  return (
    <span className="grid min-w-0 flex-1 items-center sm:grid-cols-[minmax(0,auto)_minmax(min-content,1fr)] sm:gap-x-2">
      <span className="truncate text-sm font-medium">{name}</span>
      <span className="truncate text-xs text-muted-foreground sm:col-span-2 sm:row-start-2">{detail}</span>
      <TagPills tags={tags} className="mt-1.5 sm:col-start-2 sm:row-start-1 sm:mt-0 sm:flex-nowrap" />
    </span>
  );
}

/** Small uppercase label above a heading or group. */
export const eyebrow = "text-xs font-medium text-muted-foreground";

/** A page heading block: title plus an optional one-line description. */
export function PageHeader({ title, description, children }: { title: string; description?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </div>
  );
}

/** Two interlocking rings. */
export function Logo() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
      <circle cx="9" cy="12" r="5.75" fill="none" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="15" cy="12" r="5.75" fill="none" stroke="var(--color-brand)" strokeWidth="1.75" />
    </svg>
  );
}
