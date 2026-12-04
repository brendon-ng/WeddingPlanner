"use client";

import { AlertCircle, Check, CloudOff, Copy, HardDrive, Link2, Loader2, LogIn, LogOut, Mail, RefreshCw, Share, Users } from "lucide-react";
import { cloneElement, createContext, useContext, useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";

import { type CloudState, type SyncState, usePlanStore } from "./plan-store";
import { Modal, haptic, revealSubmit } from "./ui";

/* ---------- Opening the sign-in dialog from anywhere ---------- */

const OpenSignIn = createContext<() => void>(() => {});
export const useOpenSignIn = () => useContext(OpenSignIn);

/**
 * Account dialogs that can appear over any tab: sign in, an invite from a
 * link, finishing an email-link sign-in, and short confirmations.
 */
export function AccountLayer({ children }: { children: React.ReactNode }) {
  const { cloud } = usePlanStore();
  const [signIn, setSignIn] = useState(false);
  const user = cloud.user;
  const invite = cloud.invite;
  // Signed in (here, or by opening the email link on another device): the dialog's job is done.
  if (signIn && user) setSignIn(false);

  return (
    <OpenSignIn.Provider value={() => setSignIn(true)}>
      {children}
      {cloud.available &&
        (signIn && !user ? (
          <SignInDialog
            onClose={() => setSignIn(false)}
            reason={invite?.info ? `Sign in to join ${invite.info.invitedBy}'s guest list.` : undefined}
          />
        ) : cloud.handoff ? (
          <HandoffDialog onSignInHere={() => setSignIn(true)} />
        ) : cloud.emailLinkPending ? (
          <EmailLinkDialog />
        ) : invite && user !== undefined ? (
          <InviteDialog onSignIn={() => setSignIn(true)} />
        ) : null)}
      <CloudNotice />
    </OpenSignIn.Provider>
  );
}

/* ---------- Sign in ---------- */

type Mode = "password" | "create" | "link";

function SignInDialog({ onClose, reason }: { onClose: () => void; reason?: string }) {
  const { cloud, actions } = usePlanStore();
  const auth = cloud.auth;
  const submitRef = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<null | "google" | "form" | "reset">(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [linkSent, setLinkSent] = useState<string | null>(null);

  const run = async (which: "google" | "form" | "reset", fn: () => Promise<void>, done?: () => void) => {
    if (!auth) return;
    setBusy(which);
    setError(null);
    setInfo(null);
    try {
      await fn();
      haptic(10);
      done?.();
    } catch (e) {
      if (!(e instanceof auth.Cancelled)) setError(auth.authErrorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const addr = email.trim();
    if (mode === "password") void run("form", () => auth!.signInWithPassword(addr, password), onClose);
    else if (mode === "create") void run("form", () => auth!.createAccount(addr, password, name), onClose);
    else void run("form", () => actions.sendEmailLink(addr), () => setLinkSent(addr));
  };

  const actionLabel = mode === "password" ? "Sign in" : mode === "create" ? "Create account" : "Send link";

  const linkRequest = linkSent ? auth?.pendingLinkRequest() : null;
  const linkCode = linkRequest && auth ? auth.handoffCode(linkRequest.handoff) : null;

  if (linkSent) {
    return (
      <Modal title="Check your email" onClose={onClose}>
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <span className="grid size-12 animate-rise place-items-center rounded-full bg-brand-soft text-brand">
            <Mail className="size-5" />
          </span>
          <p className="text-sm">
            We sent a sign-in link to <span className="font-medium">{linkSent}</span>.
          </p>
          <p className="text-sm text-muted-foreground">
            Open it on this device or any other, like your phone. Either way, this page signs you in by itself. It can take a minute to arrive, and may land in spam.
          </p>
          {linkCode && (
            <div className="mt-1 w-full rounded-lg border bg-muted/40 px-4 py-3">
              <p className="text-xs text-muted-foreground">Opening it on another device? It will ask you to match</p>
              <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{linkCode}</p>
            </div>
          )}
          <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground" role="status">
            <Loader2 className="size-3.5 animate-spin" /> Waiting for you to open the link
          </p>
          <Button variant="outline" className="mt-2" onClick={() => setLinkSent(null)}>
            Use a different email
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title={mode === "create" ? "Create account" : "Sign in"}
      subtitle={reason ?? "Keep your list in your account, open it on any device, and plan it together with your partner."}
      onClose={onClose}
      form
    >
      <div className="space-y-5">
        <Button
          variant="outline"
          className="h-11 w-full text-[15px] sm:h-10 sm:text-sm"
          disabled={!auth || busy !== null}
          onClick={() => void run("google", () => auth!.signInWithGoogle(), onClose)}
        >
          {busy === "google" ? <Loader2 className="animate-spin" /> : <GoogleMark />}
          Continue with Google
        </Button>

        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          or with email
          <span className="h-px flex-1 bg-border" />
        </div>

        <Segmented
          aria-label="Email sign-in method"
          value={mode === "link" ? "link" : "password"}
          onChange={(v) => {
            setMode(v === "link" ? "link" : "password");
            setError(null);
            setInfo(null);
          }}
          options={[
            { value: "password", label: "Password" },
            { value: "link", label: "Email me a link" },
          ]}
          className="w-full"
        />

        <form onSubmit={submit} onFocus={(e) => revealSubmit(e.target, submitRef.current)} className="space-y-3">
          {mode === "create" && (
            <Field label="Your name" hint="Shown to your partner.">
              <Input autoComplete="name" enterKeyHint="next" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          )}
          <Field label="Email">
            <Input
              type="email"
              required
              autoComplete={mode === "create" ? "username" : "email"}
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint={mode === "link" ? "send" : "next"}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          {mode !== "link" && (
            <Field
              label="Password"
              hint={mode === "create" ? "At least 6 characters." : undefined}
              extra={
                mode === "password" && (
                  <button
                    type="button"
                    className="-my-2 rounded px-1 py-2 text-xs font-medium text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    disabled={busy !== null}
                    onClick={() =>
                      email.trim()
                        ? void run("reset", () => auth!.resetPassword(email.trim()), () => setInfo(`Password reset email sent to ${email.trim()}.`))
                        : setError("Enter your email first, then tap Forgot password.")
                    }
                  >
                    Forgot password?
                  </button>
                )
              }
            >
              <Input
                type="password"
                required
                minLength={6}
                autoComplete={mode === "create" ? "new-password" : "current-password"}
                enterKeyHint="go"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          )}
          {mode === "link" && <p className="text-xs text-muted-foreground">No password needed. We&apos;ll email you a one-time link.</p>}

          {error && (
            <p role="alert" className="flex animate-in items-start gap-2 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
            </p>
          )}
          {info && (
            <p role="status" className="flex animate-in items-start gap-2 text-sm text-success">
              <Check className="mt-0.5 size-4 shrink-0" /> {info}
            </p>
          )}
          <Button ref={submitRef} type="submit" disabled={!auth || busy !== null} className="mt-2 h-11 w-full text-[15px] sm:h-10 sm:text-sm">
            {busy === "form" && <Loader2 className="animate-spin" />}
            {actionLabel}
          </Button>
        </form>

        {mode !== "link" && (
          <p className="text-center text-sm text-muted-foreground">
            {mode === "password" ? "New here? " : "Already have an account? "}
            <button
              type="button"
              className="rounded px-1 py-2 font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={() => {
                setMode(mode === "password" ? "create" : "password");
                setError(null);
                setInfo(null);
              }}
            >
              {mode === "password" ? "Create an account" : "Sign in"}
            </button>
          </p>
        )}
      </div>
    </Modal>
  );
}

function Field({ label, hint, extra, children }: { label: string; hint?: string; extra?: React.ReactNode; children: React.ReactElement }) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {extra}
      </div>
      {cloneElement(children as React.ReactElement<{ id?: string }>, { id })}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * Opened a sign-in link on a different device from the one that asked for it.
 * First the person matches the number the other device shows (so a link someone
 * else requested for their address can't sign in that someone), then it's passed back.
 */
function HandoffDialog({ onSignInHere }: { onSignInHere: () => void }) {
  const { cloud, actions } = usePlanStore();
  const h = cloud.handoff!;

  if (h.stage === "confirm") {
    return (
      <Modal
        title="Sign in your other device?"
        onClose={actions.clearHandoff}
        footer={
          <>
            <Button variant="ghost" onClick={actions.signInHereInstead}>
              Sign in here instead
            </Button>
            <Button onClick={() => void actions.confirmHandoff()}>Yes, sign it in</Button>
          </>
        }
      >
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <p className="text-sm text-muted-foreground">The device where you asked for this link should be showing:</p>
          <p className="animate-pick text-5xl font-semibold tracking-tight tabular-nums" aria-label={`Number ${h.code}`}>
            {h.code}
          </p>
          <p className="text-sm text-muted-foreground">Only say yes if you asked for a sign-in link just now and the numbers match.</p>
        </div>
      </Modal>
    );
  }

  const done = h.stage === "done";
  return (
    <Modal
      title={done ? "You're signed in" : "Signing you in"}
      onClose={actions.clearHandoff}
      footer={
        done ? (
          <>
            <Button
              variant="ghost"
              onClick={() => {
                actions.clearHandoff();
                onSignInHere();
              }}
            >
              Sign in here too
            </Button>
            <Button onClick={actions.clearHandoff}>Done</Button>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col items-center gap-3 py-4 text-center">
        <span className={cn("grid size-12 place-items-center rounded-full", done ? "animate-pick bg-success/10 text-success" : "bg-muted text-muted-foreground")}>
          {done ? <Check className="size-5" /> : <Loader2 className="size-5 animate-spin" />}
        </span>
        <p className="text-sm">{done ? "Go back to the device where you asked for the link. It's signed in now." : "Passing the sign-in to the device where you asked for it…"}</p>
        {done && <p className="text-sm text-muted-foreground">You can close this page. To use the app on this device too, sign in here.</p>}
      </div>
    </Modal>
  );
}

/** Opened an email link in a browser that didn't request it: confirm the address. */
function EmailLinkDialog() {
  const { cloud, actions } = usePlanStore();
  const submitRef = useRef<HTMLButtonElement>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Finish signing in"
      subtitle="For security, confirm the email address the sign-in link was sent to."
      onClose={actions.clearEmailLinkPending}
      form
    >
      <form
        className="space-y-3"
        onFocus={(e) => revealSubmit(e.target, submitRef.current)}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await actions.completeEmailLink(email.trim());
          } catch (err) {
            setError(cloud.auth?.authErrorMessage(err) ?? "Something went wrong.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Email">
          <Input type="email" required autoComplete="email" inputMode="email" autoCapitalize="none" enterKeyHint="go" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        {error && (
          <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
          </p>
        )}
        <Button ref={submitRef} type="submit" className="mt-2 h-11 w-full text-[15px] sm:h-10 sm:text-sm" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />}
          Sign in
        </Button>
      </form>
    </Modal>
  );
}

/* ---------- Invites ---------- */

function InviteDialog({ onSignIn }: { onSignIn: () => void }) {
  const { cloud, actions } = usePlanStore();
  const invite = cloud.invite!;
  const info = invite.info;
  const from = info?.invitedBy ?? "Your partner";
  const signedIn = !!cloud.user;
  return (
    <Modal
      title={info ? `${from} invited you` : invite.loading ? "Opening invite" : "Invite not found"}
      onClose={actions.dismissInvite}
      footer={
        info ? (
          <>
            <Button variant="ghost" onClick={actions.dismissInvite}>
              Not now
            </Button>
            {signedIn ? (
              <Button onClick={() => void actions.joinInvite()} disabled={invite.loading}>
                {invite.loading && <Loader2 className="animate-spin" />}
                Join the list
              </Button>
            ) : (
              <Button onClick={onSignIn}>
                <LogIn /> Sign in to join
              </Button>
            )}
          </>
        ) : (
          <Button variant="outline" onClick={actions.dismissInvite}>
            Close
          </Button>
        )
      }
    >
      {info ? (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-lg border bg-muted/40 p-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
              <Users className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium">{info.title || "Guest list"}</p>
              <p className="text-sm text-muted-foreground">Shared by {from}</p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            You&apos;ll both see the same list and every change syncs between you.
            {signedIn && " Anything already on this device can be added to it after you join."}
          </p>
          {invite.error && (
            <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" /> {invite.error}
            </p>
          )}
        </div>
      ) : invite.loading ? (
        <div className="grid place-items-center py-8">
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading" />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{invite.error}</p>
      )}
    </Modal>
  );
}

/* ---------- Status in the header ---------- */

const STATUS: Record<SyncState, string> = {
  off: "Not syncing",
  connecting: "Connecting…",
  saving: "Saving…",
  saved: "All changes saved",
  offline: "Offline. Changes are kept on this device",
  error: "Couldn't sync",
};

/** Sign-in button, or the account avatar with a sync dot. Hidden in browser-only builds. */
export function AccountButton({ onOpen }: { onOpen: () => void }) {
  const { cloud } = usePlanStore();
  const openSignIn = useOpenSignIn();
  if (!cloud.available || cloud.user === undefined) return null;
  if (!cloud.user) {
    return (
      <Button variant="ghost" size="sm" onClick={openSignIn} className="animate-in">
        <LogIn /> Sign in
      </Button>
    );
  }
  const status = cloud.sync === "saved" && cloud.dirty ? "saving" : cloud.sync;
  return (
    <Button variant="ghost" size="icon" onClick={onOpen} aria-label={`Account and sharing. ${STATUS[status]}`} title={STATUS[status]} className="animate-in rounded-full">
      <span className="relative">
        <Avatar name={cloud.user.name} photo={cloud.user.photo} className="size-7" />
        <StatusDot state={status} className="absolute -right-0.5 -bottom-0.5 ring-2 ring-background" />
      </span>
    </Button>
  );
}

function StatusDot({ state, className }: { state: SyncState; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "block size-2.5 rounded-full transition-colors duration-300",
        state === "saved" && "bg-success",
        (state === "saving" || state === "connecting") && "animate-pulse bg-muted-foreground",
        state === "offline" && "bg-amber-500",
        state === "error" && "bg-destructive",
        state === "off" && "bg-muted-foreground/40",
        className,
      )}
    />
  );
}

function Avatar({ name, photo, className }: { name: string; photo?: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-secondary text-xs font-semibold text-secondary-foreground uppercase", className)}>
      {photo && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote avatar; next/image needs a server here.
        <img src={photo} alt="" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setFailed(true)} />
      ) : (
        name.trim().charAt(0) || "?"
      )}
    </span>
  );
}

/* ---------- Setup page card ---------- */

export function AccountCard() {
  const { cloud, persisted } = usePlanStore();
  const openSignIn = useOpenSignIn();

  if (!cloud.available || !cloud.user) {
    return (
      <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
        <span className="hidden size-9 shrink-0 place-items-center rounded-md border bg-muted/50 text-muted-foreground sm:grid">
          <HardDrive className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium">Saved in this browser</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {cloud.available
              ? "Sign in to keep your list in your account, open it on any device, and plan it together with your partner. What's here comes with you."
              : "Your list stays on this device. Export a backup to keep a copy or move it elsewhere."}
          </p>
          {!persisted && (
            <p className="mt-2 text-sm text-destructive">This browser is blocking storage (private mode?), so changes will be lost when you close it. Export a backup.</p>
          )}
          {cloud.error && <p className="mt-2 text-sm text-destructive">{cloud.error}</p>}
        </div>
        {cloud.available && (
          <Button onClick={openSignIn} disabled={cloud.user === undefined} className="w-full sm:w-auto">
            <LogIn /> Sign in
          </Button>
        )}
      </Card>
    );
  }

  return <SignedInCard state={cloud} />;
}

function SignedInCard({ state }: { state: CloudState }) {
  const { actions } = usePlanStore();
  const user = state.user!;
  const status = state.sync === "saved" && state.dirty ? "saving" : state.sync;
  const [signingOut, setSigningOut] = useState(false);

  return (
    <Card className="divide-y">
      <div className="flex items-center gap-3 p-5">
        <Avatar name={user.name} photo={user.photo} className="size-10" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <StatusDot state={status} className="size-2" />
            <span key={status} className="truncate animate-in">
              {STATUS[status]}
            </span>
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={signingOut}
          onClick={async () => {
            const warn = state.dirty
              ? "Some changes haven't synced yet and will be lost. Sign out anyway?"
              : "Sign out? Your list stays in your account; this device will be cleared.";
            if (!window.confirm(warn)) return;
            setSigningOut(true);
            try {
              await actions.signOut();
            } finally {
              setSigningOut(false);
            }
          }}
        >
          <LogOut /> Sign out
        </Button>
      </div>

      {(status === "error" || status === "offline") && (
        <div className="flex items-start gap-3 bg-muted/40 p-5">
          {status === "offline" ? <CloudOff className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> : <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />}
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            {status === "offline" ? "You're offline. Changes are kept on this device and sync when you reconnect." : (state.error ?? "Couldn't reach the server.")}
          </p>
          <Button variant="outline" size="sm" onClick={actions.retry}>
            <RefreshCw /> Retry
          </Button>
        </div>
      )}

      {user.needsVerify && <ConfirmEmail email={user.email ?? ""} />}

      {state.deviceList && (
        <div className="flex animate-in flex-col gap-3 p-5 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">
              {state.deviceList.parties} {state.deviceList.parties === 1 ? "party" : "parties"} from this device
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">They aren&apos;t on this list yet. Add them, then place each one with a few comparisons.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button variant="outline" onClick={() => window.confirm("Discard the parties from this device? This can't be undone.") && actions.discardDeviceList()}>
              Discard
            </Button>
            <Button onClick={actions.addDeviceList}>Add to list</Button>
          </div>
        </div>
      )}

      <Sharing state={state} />
    </Card>
  );
}

/** Password sign-ups confirm their address so a later Google sign-in on it doesn't replace the password. */
function ConfirmEmail({ email }: { email: string }) {
  const { actions } = usePlanStore();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  return (
    <div className="flex animate-in flex-col gap-3 p-5 sm:flex-row sm:items-center">
      <span className="hidden size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand sm:grid">
        <Mail className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">Confirm your email</p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Open the link we sent to <span className="font-medium text-foreground">{email}</span>, on any device. Then your password keeps working if you also sign in with Google.
        </p>
        {state === "error" && <p className="mt-1 text-sm text-destructive">Couldn&apos;t send it. Wait a minute and try again.</p>}
      </div>
      <Button
        variant="outline"
        disabled={state === "sending" || state === "sent"}
        onClick={async () => {
          setState("sending");
          try {
            await actions.sendVerification();
            setState("sent");
          } catch {
            setState("error");
          }
        }}
        className="w-full sm:w-auto"
      >
        {state === "sending" ? <Loader2 className="animate-spin" /> : state === "sent" ? <Check className="text-success" /> : <RefreshCw />}
        {state === "sent" ? "Sent" : "Resend"}
      </Button>
    </div>
  );
}

function Sharing({ state }: { state: CloudState }) {
  const { actions } = usePlanStore();
  const [copied, setCopied] = useState(false);
  const [resetting, setResetting] = useState(false);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const others = state.members.filter((m) => m.uid !== state.user?.uid);
  const link = state.inviteLink;

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const el = document.getElementById("invite-link") as HTMLInputElement | null;
      el?.select();
      document.execCommand?.("copy");
    }
    haptic(8);
    setCopied(true);
  };

  return (
    <div className="space-y-4 p-5">
      <div>
        <p className="text-sm font-medium">{others.length ? "Shared with" : "Plan it together"}</p>
        {others.length ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {others.map((m) => (
              <li key={m.uid} className="flex animate-in items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm">
                <Avatar name={m.name} className="size-6 text-[10px]" />
                {m.name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-0.5 text-sm text-muted-foreground">Send your partner this link. Once they sign in, you&apos;ll both edit the same list.</p>
        )}
      </div>
      {link ? (
        <div className="space-y-2">
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Link2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="invite-link" readOnly value={link} aria-label="Invite link" className="pl-9 text-muted-foreground" onFocus={(e) => e.currentTarget.select()} />
            </div>
            <Button variant="outline" onClick={copy} className="w-[5.5rem] sm:h-9" aria-live="polite">
              {copied ? <Check className="animate-pick text-success" /> : <Copy />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {canShare && (
              <Button
                variant="link"
                size="sm"
                className="px-0"
                onClick={() => void navigator.share({ title: "Plan our guest list together", url: link }).catch(() => {})}
              >
                <Share /> Share…
              </Button>
            )}
            <Button
              variant="link"
              size="sm"
              className="px-0 text-muted-foreground"
              disabled={resetting}
              onClick={async () => {
                if (!window.confirm("Make a new link? The current one stops working. Anyone who already joined stays.")) return;
                setResetting(true);
                try {
                  await actions.resetInvite();
                } finally {
                  setResetting(false);
                }
              }}
            >
              <RefreshCw className={cn(resetting && "animate-spin")} /> New link
            </Button>
          </div>
        </div>
      ) : (
        <div className="h-9 animate-pulse rounded-md bg-muted" />
      )}
    </div>
  );
}

/* ---------- Confirmations ---------- */

function CloudNotice() {
  const { cloud, actions } = usePlanStore();
  const notice = cloud.notice;
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const t1 = setTimeout(() => setLeaving(true), 4500);
    const t2 = setTimeout(() => {
      setLeaving(false);
      actions.clearNotice();
    }, 4700);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [notice, actions]);

  if (!notice) return null;
  return (
    <div
      key={notice}
      role="status"
      className={cn(
        "fixed inset-x-4 top-[calc(env(safe-area-inset-top)+5.5rem)] z-40 sm:top-auto sm:right-6 sm:bottom-6 sm:left-auto sm:w-[380px]",
        leaving ? "animate-out" : "animate-toast-in",
      )}
    >
      <div className="flex items-center gap-3 rounded-lg border bg-popover py-3 pr-3 pl-3.5 text-sm shadow-lg">
        <Check className="size-4 shrink-0 text-success" aria-hidden />
        <p className="min-w-0 flex-1 leading-snug">{notice}</p>
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
