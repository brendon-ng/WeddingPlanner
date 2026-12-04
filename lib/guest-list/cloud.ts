/**
 * Firebase sign-in and shared-plan sync. Imported lazily, and only when a
 * Firebase config is set, so browser-only builds ship none of the SDK.
 *
 * Firestore layout (enforced by firestore.rules):
 *   plans/{planId}   { members: uid[], memberNames: {uid: name}, inviteCode,
 *                      json, rev, updatedAt, updatedBy }
 *   invites/{code}   { planId, invitedBy, title }   readable by anyone holding the code
 *   users/{uid}      { planId }                     which plan this account opens
 *
 * The whole plan is one JSON string (a guest list is a few KB, far under the
 * 1 MB document limit, and one document keeps reads and writes well inside the
 * free quota). `rev` goes up by one per save. A save runs in a transaction: if
 * someone else saved since this device last synced, the two edits are merged
 * (see merge.ts) rather than one overwriting the other.
 */
import { getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  type User,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  sendSignInLinkToEmail,
  signOut as fbSignOut,
  signInWithEmailAndPassword,
  signInWithEmailLink,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from "firebase/auth";
import {
  type DocumentData,
  type Firestore,
  arrayUnion,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";

import { firebaseConfig, firebaseEmulators } from "@/lib/firebase-config";

import { mergePlans } from "./merge";
import { type Plan, newId, normalizePlan } from "./model";

export type CloudUser = {
  uid: string;
  name: string;
  email: string | null;
  photo: string | null;
  /**
   * Signed up with email + password and hasn't confirmed the address yet. Until
   * then, signing in with Google on the same address replaces the password
   * (Firebase trusts Google over an unconfirmed address), so the app nudges.
   */
  needsVerify: boolean;
};

let connected = false;
/**
 * Safari, and every browser on iPhone and iPad, since Safari 26.4: Firestore's
 * streaming connection receives the data at once but WebKit doesn't hand it over
 * until the server's next keep-alive, so reads and live updates stall for 10 to
 * 30 seconds. Long polling avoids it. https://github.com/firebase/firebase-js-sdk/issues/9789
 */
function isWebKit(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  return ios || (/AppleWebKit/.test(ua) && !/Chrome\/|Chromium|Edg\/|Android/.test(ua));
}

function services() {
  if (!firebaseConfig) throw new Error("Firebase is not configured");
  const existing = getApps()[0];
  const app = existing ?? initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = existing ? getFirestore(app) : initializeFirestore(app, isWebKit() ? { experimentalForceLongPolling: true } : {});
  if (firebaseEmulators && !connected) {
    connected = true;
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }
  return { auth, db };
}

/** The name typed when creating an account: the sign-in event fires before the profile update lands. */
let pendingName: string | null = null;

function toUser(u: User): CloudUser {
  const fallback = u.email ? u.email.split("@")[0] : "Partner";
  const passwordOnly = u.providerData.length > 0 && u.providerData.every((p) => p.providerId === "password");
  return {
    uid: u.uid,
    name: u.displayName?.trim() || pendingName || fallback,
    email: u.email,
    photo: u.photoURL,
    needsVerify: passwordOnly && !!u.email && !u.emailVerified,
  };
}

/** Re-reads the signed-in user, e.g. after they confirmed their email in another tab. */
export async function refreshUser(): Promise<CloudUser | null> {
  const u = services().auth.currentUser;
  if (!u) return null;
  await u.reload();
  return toUser(u);
}

/** Emails a link that confirms the signed-in user's address, then returns to this page. */
export async function sendVerification(): Promise<void> {
  const u = services().auth.currentUser;
  if (u) await sendEmailVerification(u, { url: pageUrl() });
}

export function watchUser(cb: (user: CloudUser | null) => void): () => void {
  return onAuthStateChanged(services().auth, (u) => cb(u ? toUser(u) : null));
}

/* ---------- Sign-in ---------- */

/**
 * Google, email + password, and passwordless email link. Apple can be added
 * later (it needs a paid Apple Developer account): enable it in Firebase and
 * add a call like `signInWithGoogle` with `new OAuthProvider("apple.com")`.
 */
export async function signInWithGoogle(): Promise<void> {
  const { auth } = services();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
      await signInWithRedirect(auth, provider);
      return;
    }
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") throw new Cancelled();
    throw err;
  }
}

/** The person closed the Google window: not an error worth showing. */
export class Cancelled extends Error {}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(services().auth, email, password);
}

export async function createAccount(email: string, password: string, name: string): Promise<void> {
  pendingName = name.trim() || null;
  const cred = await createUserWithEmailAndPassword(services().auth, email, password);
  if (pendingName) await updateProfile(cred.user, { displayName: pendingName });
  // Confirming the address keeps the password when the same address later signs in with Google.
  try {
    await sendEmailVerification(cred.user, { url: pageUrl() });
  } catch {
    // The account works without it; Setup offers to resend.
  }
}

export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(services().auth, email);
}

const LINK_KEY = "the-cutoff:link-request";
/** How long a sign-in link request is worth waiting on (Firebase links last about 6 hours). */
const LINK_TTL = 6 * 60 * 60 * 1000;

type LinkRequest = { email: string; handoff: string; at: number };

function pageUrl(): string {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  return url.toString();
}

/**
 * Emails a one-time sign-in link back to this page.
 *
 * People often ask on a computer and open the email on their phone. The link
 * carries a random hand-off id: opened on another device, that device passes
 * the link back through `loginRequests/{id}` and this page, which is listening,
 * finishes signing in by itself (see `watchHandoff`). Opened on this device, it
 * signs in here as usual.
 */
export async function sendEmailLink(email: string): Promise<void> {
  const handoff = newId();
  const url = new URL(pageUrl());
  url.searchParams.set("handoff", handoff);
  await sendSignInLinkToEmail(services().auth, email, { url: url.toString(), handleCodeInApp: true });
  try {
    localStorage.setItem(LINK_KEY, JSON.stringify({ email, handoff, at: Date.now() } satisfies LinkRequest));
  } catch {}
}

/** The sign-in link this browser asked for and is still waiting on, if any. */
export function pendingLinkRequest(): LinkRequest | null {
  try {
    const r = JSON.parse(localStorage.getItem(LINK_KEY) ?? "null") as LinkRequest | null;
    return r && Date.now() - r.at < LINK_TTL ? r : null;
  } catch {
    return null;
  }
}

function clearLinkRequest() {
  try {
    localStorage.removeItem(LINK_KEY);
  } catch {}
}

/**
 * A two-digit number both devices derive from the hand-off id. The asking device
 * shows it and the device that opened the link asks you to match it, so tapping
 * a link someone else requested for your address can't sign in their device.
 */
export function handoffCode(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return String(10 + (h % 90));
}

/** Whether this page was opened from an email sign-in link. */
export function isEmailLink(): boolean {
  return isSignInWithEmailLink(services().auth, window.location.href);
}

/** A query parameter from this page's address, or from the continue URL Firebase wraps it in. */
function linkParam(name: string): string | null {
  const url = new URL(window.location.href);
  const direct = url.searchParams.get(name);
  if (direct) return direct;
  const cont = url.searchParams.get("continueUrl");
  try {
    return cont ? new URL(cont).searchParams.get(name) : null;
  } catch {
    return null;
  }
}

/**
 * What to do with an email link this page was opened from:
 * - "here": this browser asked for it; sign in now with the remembered address.
 * - "handoff": another device asked for it; pass the link back to that device.
 * - "ask": no way to tell; ask which address it was sent to.
 */
export function emailLinkPlan(): { kind: "here"; email: string } | { kind: "handoff"; id: string } | { kind: "ask" } {
  const mine = pendingLinkRequest();
  const handoff = linkParam("handoff");
  if (mine && (!handoff || mine.handoff === handoff)) return { kind: "here", email: mine.email };
  if (handoff) return { kind: "handoff", id: handoff };
  return { kind: "ask" };
}

export async function completeEmailLink(email: string, link = window.location.href): Promise<void> {
  await signInWithEmailLink(services().auth, email, link);
  clearLinkRequest();
  if (link === window.location.href) dropLinkParams();
}

/** Passes this page's sign-in link to the device that asked for it. */
export async function handOffEmailLink(id: string): Promise<void> {
  const { db } = services();
  await setDoc(doc(db, "loginRequests", id), { link: window.location.href, at: serverTimestamp() });
  dropLinkParams();
}

/**
 * Waits for the link to come back from another device, then signs in with it.
 * Returns a function that stops waiting.
 */
export function watchHandoff(onError: (e: unknown) => void): () => void {
  const req = pendingLinkRequest();
  if (!req) return () => {};
  const { db } = services();
  const ref = doc(db, "loginRequests", req.handoff);
  let done = false;
  const stop = onSnapshot(
    ref,
    (snap) => {
      const link = snap.exists() ? (snap.data().link as string | undefined) : undefined;
      if (!link || done) return;
      done = true;
      stop();
      completeEmailLink(req.email, link)
        .then(() => deleteDoc(ref).catch(() => {}))
        .catch(onError);
    },
    () => {
      // Offline or not allowed: the person can still open the link on this device.
    },
  );
  return () => {
    done = true;
    stop();
  };
}

/** Removes the one-time code from the address bar so a reload or share doesn't reuse it. */
export function dropLinkParams() {
  const url = new URL(window.location.href);
  for (const k of ["apiKey", "oobCode", "mode", "lang", "continueUrl", "tenantId", "handoff"]) url.searchParams.delete(k);
  window.history.replaceState(null, "", url.toString());
}

export async function signOut(): Promise<void> {
  await fbSignOut(services().auth);
}

/** Turns Firebase error codes into plain sentences. */
export function authErrorMessage(err: unknown): string {
  const code = (err as { code?: string }).code ?? "";
  const map: Record<string, string> = {
    "auth/invalid-email": "That email address doesn't look right.",
    "auth/missing-email": "Enter your email address.",
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/invalid-login-credentials": "Email or password is incorrect.",
    "auth/wrong-password": "Email or password is incorrect.",
    "auth/user-not-found": "No account with that email. Create one instead?",
    "auth/email-already-in-use": "There's already an account with that email. Sign in instead.",
    "auth/account-exists-with-different-credential": "That email already signs in another way. Try Google or email.",
    "auth/weak-password": "Use a password of at least 6 characters.",
    "auth/missing-password": "Enter your password.",
    "auth/too-many-requests": "Too many tries. Wait a few minutes and try again.",
    "auth/quota-exceeded": "Sign-in emails are used up for today. Use Google or a password instead.",
    "auth/invalid-action-code": "That sign-in link has expired or was already used. Send a new one.",
    "auth/expired-action-code": "That sign-in link has expired. Send a new one.",
    "auth/unauthorized-domain": "This site isn't on the Firebase authorized domains list yet.",
    "auth/unauthorized-continue-uri": "This site isn't on the Firebase authorized domains list yet.",
    "auth/operation-not-allowed": "That sign-in method isn't turned on in Firebase yet.",
    "auth/network-request-failed": "Network problem. Check your connection and try again.",
    "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups and try again.",
    "permission-denied": "You don't have access to that list.",
    unavailable: "You're offline. Changes are saved on this device and sync when you're back.",
  };
  return map[code] ?? (err instanceof Error && err.message ? err.message : "Something went wrong. Try again.");
}

/* ---------- Plans ---------- */

const plansCol = (db: Firestore) => collection(db, "plans");

/** The plan this account opens: the one it last joined or created, else any it belongs to. */
export async function findPlanId(uid: string): Promise<string | null> {
  const { db } = services();
  const me = await getDoc(doc(db, "users", uid));
  const saved = me.exists() ? (me.data().planId as string | undefined) : undefined;
  if (saved) {
    try {
      const plan = await getDoc(doc(db, "plans", saved));
      if (plan.exists()) return saved;
    } catch {
      // Removed from it: fall through.
    }
  }
  const snap = await getDocs(query(plansCol(db), where("members", "array-contains", uid)));
  const newest = snap.docs.sort((a, b) => (b.data().updatedAt ?? 0) - (a.data().updatedAt ?? 0))[0];
  return newest?.id ?? null;
}

export type Synced = { plan: Plan; rev: number };

export async function createPlan(user: CloudUser, plan: Plan): Promise<string> {
  const { db } = services();
  const id = newId();
  const code = newId();
  const batch = writeBatch(db);
  batch.set(doc(db, "plans", id), {
    members: [user.uid],
    memberNames: { [user.uid]: user.name },
    inviteCode: code,
    json: JSON.stringify(plan),
    rev: 1,
    updatedAt: plan.updatedAt,
    updatedBy: user.uid,
  });
  batch.set(doc(db, "invites", code), { planId: id, invitedBy: user.name, title: plan.title });
  batch.set(doc(db, "users", user.uid), { planId: id });
  await batch.commit();
  return id;
}

export type RemotePlan = Synced & {
  inviteCode: string;
  members: string[];
  memberNames: Record<string, string>;
  /** True while this device's own write hasn't reached the server yet. */
  pending: boolean;
};

function parsePlan(json: unknown): Plan {
  try {
    return normalizePlan(JSON.parse(typeof json === "string" ? json : "null"));
  } catch {
    return normalizePlan(null);
  }
}

function toRemote(d: DocumentData, pending: boolean): RemotePlan {
  return {
    plan: parsePlan(d.json),
    rev: typeof d.rev === "number" ? d.rev : 0,
    inviteCode: d.inviteCode ?? "",
    members: d.members ?? [],
    memberNames: d.memberNames ?? {},
    pending,
  };
}

export function watchPlan(planId: string, cb: (p: RemotePlan | null) => void, onError: (e: Error) => void): () => void {
  const { db } = services();
  return onSnapshot(
    doc(db, "plans", planId),
    (snap) => {
      if (snap.exists()) return cb(toRemote(snap.data(), snap.metadata.hasPendingWrites));
      // "Missing" from the local cache only means it isn't cached yet (e.g. a list
      // just joined): wait for the server's answer.
      if (!snap.metadata.fromCache) cb(null);
    },
    onError,
  );
}

/** Reads a plan straight from the server, so a list just joined or opened shows at once. */
export async function loadPlan(planId: string): Promise<RemotePlan | null> {
  const { db } = services();
  const ref = doc(db, "plans", planId);
  const snap = await getDocFromServer(ref).catch(() => getDoc(ref));
  return snap.exists() ? toRemote(snap.data(), false) : null;
}

/**
 * Saves `local`, which was edited on top of `base`. If the server moved on since
 * `base`, the edits are merged. Returns what is now on the server.
 */
export async function savePlan(planId: string, user: CloudUser, base: Synced, local: Plan): Promise<Synced> {
  const { db } = services();
  const ref = doc(db, "plans", planId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw Object.assign(new Error("This shared list no longer exists."), { code: "not-found" });
    const d = snap.data();
    const rev = typeof d.rev === "number" ? d.rev : 0;
    const merged = rev === base.rev ? local : mergePlans(base.plan, local, parsePlan(d.json));
    const next = { ...merged, updatedAt: Math.max(Date.now(), merged.updatedAt) };
    tx.update(ref, {
      json: JSON.stringify(next),
      rev: rev + 1,
      updatedAt: next.updatedAt,
      updatedBy: user.uid,
      [`memberNames.${user.uid}`]: user.name,
    });
    return { plan: next, rev: rev + 1 };
  });
}

/* ---------- Sharing ---------- */

export type Invite = { planId: string; invitedBy: string; title: string };

export async function readInvite(code: string): Promise<Invite | null> {
  const { db } = services();
  try {
    const snap = await getDoc(doc(db, "invites", code));
    if (!snap.exists()) return null;
    const d = snap.data();
    return { planId: d.planId, invitedBy: d.invitedBy ?? "Your partner", title: d.title ?? "" };
  } catch {
    return null;
  }
}

/** Joins the plan an invite code points to, and makes it the one this account opens. */
export async function joinPlan(code: string, user: CloudUser): Promise<string> {
  const { db } = services();
  const invite = await readInvite(code);
  if (!invite) throw Object.assign(new Error("That invite link has expired. Ask for a new one."), { code: "invite/expired" });
  const batch = writeBatch(db);
  batch.update(doc(db, "plans", invite.planId), {
    members: arrayUnion(user.uid),
    [`memberNames.${user.uid}`]: user.name,
    joinCode: code,
  });
  batch.set(doc(db, "users", user.uid), { planId: invite.planId });
  try {
    await batch.commit();
  } catch (e) {
    // Already a member (the join rule only admits newcomers): just switch to it.
    if ((e as { code?: string }).code !== "permission-denied") throw e;
    const plan = await getDoc(doc(db, "plans", invite.planId));
    if (!plan.exists()) throw e;
    const only = writeBatch(db);
    only.set(doc(db, "users", user.uid), { planId: invite.planId });
    await only.commit();
  }
  return invite.planId;
}

/** Replaces the invite link. The old link stops working; people who already joined stay. */
export async function resetInvite(planId: string, oldCode: string, user: CloudUser, title: string): Promise<void> {
  const { db } = services();
  const code = newId();
  const batch = writeBatch(db);
  batch.set(doc(db, "invites", code), { planId, invitedBy: user.name, title });
  if (oldCode) batch.delete(doc(db, "invites", oldCode));
  batch.update(doc(db, "plans", planId), { inviteCode: code });
  await batch.commit();
}

export function inviteUrl(code: string): string {
  const url = new URL(pageUrl());
  url.searchParams.set("join", code);
  return url.toString();
}
