"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";

import { firebaseConfig } from "@/lib/firebase-config";
import type { CloudUser, Invite, RemotePlan, Synced } from "@/lib/guest-list/cloud";
import { mergePlans } from "@/lib/guest-list/merge";
import { type Party, type Plan, normalizePlan } from "@/lib/guest-list/model";

/**
 * Where the plan lives. The only module that knows.
 *
 * Browser-only (no Firebase config): the plan is saved in localStorage.
 *
 * With Firebase: signed out works exactly like browser-only. Signed in, the
 * plan lives in Firestore and this device keeps a cached copy, so the app
 * opens instantly and edits made offline are kept and synced later. Edits save
 * after a short pause; if a partner saved in the meantime, both sets of edits
 * are merged (lib/guest-list/merge.ts).
 *
 * Components only need `plan`, `update` and `replace`; account and sharing UI
 * reads `cloud`.
 */

type CloudModule = typeof import("@/lib/guest-list/cloud");

const LOCAL_KEY = "the-cutoff:plan:v1";
/** Which account and shared plan the local copy mirrors, the last synced copy, and whether edits are unsaved. */
const META_KEY = "the-cutoff:cloud:v1";
/** This device's own list, kept when signing in opened a different list, until it is added or discarded. */
const DEVICE_KEY = "the-cutoff:device-list:v1";
/** An invite code from a link, kept through sign-in (Google redirect, email link). */
const JOIN_KEY = "the-cutoff:join";

type Meta = { uid: string; planId: string; base: Synced; dirty: boolean };

export type SyncState = "off" | "connecting" | "saving" | "saved" | "offline" | "error";

export type CloudState = {
  /** False when no Firebase config is set: the app is browser-only. */
  available: boolean;
  /** undefined while finding out, null when signed out. */
  user: CloudUser | null | undefined;
  sync: SyncState;
  error: string | null;
  /** The Firebase helpers once loaded, for the sign-in forms. */
  auth: CloudModule | null;
  members: { uid: string; name: string }[];
  inviteLink: string | null;
  /** Unsaved edits on this device. */
  dirty: boolean;
  /** A shared-list invite opened from a link. */
  invite: { code: string; info: Invite | null; loading: boolean; error: string | null } | null;
  /** This device's own list, set aside when signing in opened another one. */
  deviceList: { parties: number } | null;
  /** The page was opened from an email sign-in link in a browser that didn't ask for it. */
  emailLinkPending: boolean;
  /**
   * Opened a sign-in link that another device asked for. "confirm": waiting for
   * the person to match the number that device shows; then it's passed back.
   */
  handoff: null | { stage: "confirm" | "sending" | "done"; id: string; code: string };
  /** One-off confirmation, e.g. after moving the device list into the account. */
  notice: string | null;
};

type Store = {
  /** null until loaded on the client. */
  plan: Plan | null;
  update: (fn: (p: Plan) => Plan) => void;
  /** Replaces everything, e.g. from an import. */
  replace: (p: Plan) => void;
  /** False if the browser blocks storage (some private modes): changes won't survive a reload. */
  persisted: boolean;
  cloud: CloudState;
  actions: {
    signOut: () => Promise<void>;
    joinInvite: () => Promise<void>;
    dismissInvite: () => void;
    addDeviceList: () => void;
    discardDeviceList: () => void;
    resetInvite: () => Promise<void>;
    completeEmailLink: (email: string) => Promise<void>;
    sendEmailLink: (email: string) => Promise<void>;
    sendVerification: () => Promise<void>;
    confirmHandoff: () => Promise<void>;
    signInHereInstead: () => void;
    clearHandoff: () => void;
    clearEmailLinkPending: () => void;
    clearNotice: () => void;
    retry: () => void;
  };
};

/* ---------- Storage helpers ---------- */

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function readRaw(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function readMeta(): Meta | null {
  const m = readJson<Meta>(META_KEY);
  if (!m || typeof m.uid !== "string" || typeof m.planId !== "string" || !m.base) return null;
  return { ...m, base: { plan: normalizePlan(m.base.plan), rev: m.base.rev ?? 0 } };
}

/** Adds the parties of `device` that `plan` doesn't have, unplaced, on the list with the same name (else the first). */
export function addPartiesFrom(plan: Plan, device: Plan): Plan {
  const have = new Set(plan.parties.map((p) => p.id));
  const listName = new Map(device.lists.map((l) => [l.id, l.name.trim().toLowerCase()]));
  const added: Party[] = device.parties
    .filter((p) => !have.has(p.id))
    .map((p) => {
      const name = listName.get(p.listId);
      const list = plan.lists.find((l) => l.name.trim().toLowerCase() === name) ?? plan.lists[0];
      return { ...p, listId: list.id };
    });
  return { ...plan, parties: [...plan.parties, ...added] };
}

function errorCode(e: unknown): string {
  return (e as { code?: string })?.code ?? "";
}

/* ---------- The sync engine ---------- */

type Snapshot = Omit<Store, "update" | "replace" | "actions">;

class PlanSync {
  snap: Snapshot;
  private listeners = new Set<() => void>();
  private cloud: CloudModule | null = null;
  private planId: string | null = null;
  private synced: Synced | null = null;
  private saving = false;
  private saveAgain = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelay = 2000;
  private unsubPlan: (() => void) | null = null;
  private stopped = false;
  private cleanups: (() => void)[] = [];
  private inviteCode = "";
  private heldRemote: { id: string; remote: RemotePlan } | null = null;

  constructor() {
    this.snap = {
      plan: null,
      persisted: true,
      cloud: {
        available: firebaseConfig !== null,
        user: firebaseConfig ? undefined : null,
        sync: "off",
        error: null,
        auth: null,
        members: [],
        inviteLink: null,
        dirty: false,
        invite: null,
        deviceList: null,
        emailLinkPending: false,
        handoff: null,
        notice: null,
      },
    };
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private set(patch: Partial<Snapshot>, cloud?: Partial<CloudState>) {
    this.snap = { ...this.snap, ...patch, cloud: cloud ? { ...this.snap.cloud, ...cloud } : this.snap.cloud };
    for (const fn of this.listeners) fn();
  }

  private get plan(): Plan | null {
    return this.snap.plan;
  }

  private get user(): CloudUser | null {
    return this.snap.cloud.user ?? null;
  }

  /* ----- Lifecycle ----- */

  start() {
    this.stopped = false;
    const local = normalizePlan(readJson(LOCAL_KEY));
    const device = readJson<Plan>(DEVICE_KEY);
    this.set({ plan: local }, { deviceList: device ? { parties: device.parties?.length ?? 0 } : null });

    // Another tab edited the list in browser-only mode: pick up its copy.
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_KEY && !this.user) this.set({ plan: normalizePlan(readJson(LOCAL_KEY)) });
    };
    const onOnline = () => this.retry();
    // Back from confirming their email in another tab or the mail app: pick it up.
    const onVisible = () => {
      if (document.visibilityState === "visible" && this.snap.cloud.user?.needsVerify) void this.refreshUser();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    this.cleanups.push(() => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    });

    if (!firebaseConfig) return;

    const join = new URLSearchParams(window.location.search).get("join");
    if (join) {
      write(JOIN_KEY, join);
      const url = new URL(window.location.href);
      url.searchParams.delete("join");
      window.history.replaceState(null, "", url.toString());
    }

    // React may start, stop and start again (dev strict mode): only the latest run sets things up.
    const run = ++this.run;
    import("@/lib/guest-list/cloud")
      .then((cloud) => {
        if (this.stopped || run !== this.run) return;
        this.cloud = cloud;
        this.set({}, { auth: cloud });
        if (cloud.isEmailLink()) {
          const plan = cloud.emailLinkPlan();
          if (plan.kind === "here") cloud.completeEmailLink(plan.email).catch((e) => this.fail(cloud.authErrorMessage(e)));
          else if (plan.kind === "handoff") this.set({}, { handoff: { stage: "confirm", id: plan.id, code: cloud.handoffCode(plan.id) } });
          else this.set({}, { emailLinkPending: true });
        }
        this.watchLink();
        const code = readRaw(JOIN_KEY);
        if (code) void this.loadInvite(code);
        this.cleanups.push(cloud.watchUser((u) => void this.onUser(u)));
      })
      .catch(() => this.set({}, { user: null, error: "Couldn't load sign-in. Check your connection and reload." }));
  }

  stop() {
    this.stopped = true;
    this.unsubPlan?.();
    this.unsubPlan = null;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.verifyTimer) clearInterval(this.verifyTimer);
    this.verifyTimer = null;
    if (this.watchdog) clearTimeout(this.watchdog);
    this.stopLinkWatch?.();
    this.stopLinkWatch = null;
    for (const c of this.cleanups.splice(0)) c();
  }

  private run = 0;
  private lastRelookup = 0;
  private watchdog: ReturnType<typeof setTimeout> | null = null;
  private stopLinkWatch: (() => void) | null = null;
  private verifyTimer: ReturnType<typeof setInterval> | null = null;

  /** While signed out with a sign-in link out, listen for it to be opened on another device. */
  private watchLink() {
    this.stopLinkWatch?.();
    this.stopLinkWatch = null;
    if (!this.cloud || this.user) return;
    this.stopLinkWatch = this.cloud.watchHandoff((e) => this.fail(this.cloud?.authErrorMessage(e) ?? "Couldn't sign in."));
  }

  /** While the address is unconfirmed, check every few seconds so confirming on a phone shows up here. */
  private pollVerify() {
    const needs = !!this.snap.cloud.user?.needsVerify;
    if (!needs || this.stopped) {
      if (this.verifyTimer) clearInterval(this.verifyTimer);
      this.verifyTimer = null;
      return;
    }
    if (this.verifyTimer) return;
    const until = Date.now() + 30 * 60 * 1000;
    this.verifyTimer = setInterval(() => {
      if (Date.now() > until) {
        if (this.verifyTimer) clearInterval(this.verifyTimer);
        this.verifyTimer = null;
        return;
      }
      if (document.visibilityState === "visible") void this.refreshUser();
    }, 4000);
  }

  private fail(message: string) {
    this.set({}, { error: message });
  }

  /* ----- Signing in and out ----- */

  private async onUser(u: CloudUser | null) {
    const prev = this.user;
    this.set({}, { user: u });
    this.pollVerify();
    if (u) {
      this.stopLinkWatch?.();
      this.stopLinkWatch = null;
    }
    if (!u) {
      this.detach();
      this.set({}, { sync: "off", members: [], inviteLink: null, dirty: false });
      return;
    }
    if (prev?.uid === u.uid && this.planId) return;
    await this.connect(u);
  }

  /** Opens the account's plan, creating one from this device's list the first time. */
  private async connect(u: CloudUser, preferId?: string) {
    const cloud = this.cloud;
    if (!cloud) return;
    this.set({}, { sync: "connecting", error: null });
    try {
      const meta = readMeta();
      const cached = meta && meta.uid === u.uid ? meta : null;
      let id = preferId ?? cached?.planId ?? (await cloud.findPlanId(u.uid));
      if (this.stopped) return;
      if (!id && this.snap.cloud.invite) {
        // First sign-in, from an invite: wait to see whether they join it before making a list of their own.
        this.set({}, { sync: "off" });
        return;
      }
      if (!id) {
        // First sign-in: this device's list becomes the account's list.
        const start = { ...(this.plan ?? normalizePlan(null)), updatedAt: Date.now() };
        id = await cloud.createPlan(u, start);
        this.adopt(id, { plan: start, rev: 1 }, start, false);
        if (start.parties.length > 0) this.set({}, { notice: `Your ${start.parties.length} parties are now saved to your account.` });
      } else if (cached && cached.planId === id) {
        // Same account and list as last time: keep the cached copy and any unsaved edits.
        this.adopt(id, cached.base, this.plan ?? cached.base.plan, cached.dirty);
      } else {
        // Opening a list this device didn't have: set the device's own list aside, then
        // load it straight from the server so it shows at once, and listen for changes.
        this.setAsideDeviceList();
        this.set({ plan: null });
        const first = await cloud.loadPlan(id).catch(() => null);
        if (this.stopped || this.user?.uid !== u.uid) return;
        this.adopt(id, null, null, false);
        if (first) this.onRemote(id, first);
      }
    } catch (e) {
      if (this.stopped) return;
      const code = errorCode(e);
      this.set({}, { sync: code === "unavailable" ? "offline" : "error", error: cloud.authErrorMessage(e) });
    }
  }

  private setAsideDeviceList() {
    const local = this.plan;
    if (!local || local.parties.length === 0) return;
    const existing = readJson<Plan>(DEVICE_KEY);
    // Keep an earlier set-aside list too, so nothing is ever silently dropped.
    const keep = existing ? addPartiesFrom(normalizePlan(existing), local) : local;
    write(DEVICE_KEY, keep);
    this.set({}, { deviceList: { parties: keep.parties.length } });
  }

  /** Starts mirroring plan `id`. `base` is the last synced copy, if known. */
  private adopt(id: string, base: Synced | null, local: Plan | null, dirty: boolean) {
    this.detach();
    this.planId = id;
    this.synced = base;
    if (local) this.set({ plan: local }, { dirty });
    this.persistMeta();
    const cloud = this.cloud!;
    let heard = false;
    const listen = () =>
      cloud.watchPlan(
        id,
        (remote) => {
          heard = true;
          this.onRemote(id, remote);
        },
        (e) => onError(e),
      );
    const onError = (e: Error) => {
      if (this.planId !== id) return;
      const u = this.user;
      // Removed from this list, or the cache is stale: look the plan up again (not in a loop).
      if (errorCode(e) === "permission-denied" && u && Date.now() - this.lastRelookup > 15000) {
        this.lastRelookup = Date.now();
        write(META_KEY, null);
        this.detach();
        void this.connect(u);
        return;
      }
      this.set({}, { sync: "error", error: cloud.authErrorMessage(e) });
    };
    this.unsubPlan = listen();
    // Safety net: if the live listener hasn't delivered in a few seconds, fetch the
    // list directly so nobody is left looking at a spinner, and start listening afresh.
    if (this.watchdog) clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => {
      if (heard || this.planId !== id) return;
      this.unsubPlan?.();
      this.unsubPlan = listen();
      cloud
        .loadPlan(id)
        .then((remote) => remote && this.onRemote(id, remote))
        .catch(() => {});
    }, 4000);
    if (dirty) this.scheduleSave(0);
  }

  private detach() {
    this.unsubPlan?.();
    this.unsubPlan = null;
    this.planId = null;
    this.synced = null;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
  }

  private onRemote(id: string, remote: RemotePlan | null) {
    if (this.planId !== id) return;
    if (this.saving && remote) {
      // Our own save is in flight; its result says what the server holds. Look
      // at this snapshot again afterwards in case a partner saved after us.
      this.heldRemote = { id, remote };
      return;
    }
    if (!remote) {
      this.set({}, { sync: "error", error: "This shared list no longer exists." });
      return;
    }
    this.inviteCode = remote.inviteCode;
    const members = remote.members.map((uid) => ({ uid, name: remote.memberNames[uid] ?? "Partner" }));
    const inviteLink = remote.inviteCode && this.cloud ? this.cloud.inviteUrl(remote.inviteCode) : null;
    this.set({}, { members, inviteLink });

    const synced = this.synced;
    if (synced && remote.rev <= synced.rev) {
      if (!this.snap.cloud.dirty && !this.saving) this.set({}, { sync: "saved" });
      return;
    }
    const incoming: Synced = { plan: remote.plan, rev: remote.rev };
    const local = this.plan;
    if (this.snap.cloud.dirty && local && synced) {
      // A partner saved while we have unsaved edits: fold theirs in now, save ours on top.
      this.synced = incoming;
      const merged = mergePlans(synced.plan, local, incoming.plan);
      const nothingLeft = JSON.stringify({ ...merged, updatedAt: 0 }) === JSON.stringify({ ...incoming.plan, updatedAt: 0 });
      this.set({ plan: nothingLeft ? incoming.plan : merged }, nothingLeft ? { dirty: false, sync: "saved" } : undefined);
      this.persistLocal();
      if (!nothingLeft) this.scheduleSave();
      return;
    }
    this.synced = incoming;
    if (!synced && this.snap.cloud.dirty && local) {
      // Replaced (e.g. imported) before the list first loaded: that replacement wins.
      this.set({ plan: local });
      this.scheduleSave();
      return;
    }
    // A brand-new or empty account list and a device list waiting: bring it in without asking.
    const device = readJson<Plan>(DEVICE_KEY);
    if (!synced && device && incoming.plan.parties.length === 0 && (device.parties?.length ?? 0) > 0) {
      const dev = normalizePlan(device);
      write(DEVICE_KEY, null);
      this.set({ plan: { ...dev, updatedAt: Date.now() } }, { deviceList: null, dirty: true, notice: `Your ${dev.parties.length} parties are now in your shared list.` });
      this.persistLocal();
      this.scheduleSave(0);
      return;
    }
    this.set({ plan: incoming.plan }, { sync: this.saving ? "saving" : "saved", error: null, dirty: false });
    this.persistLocal();
  }

  /* ----- Saving ----- */

  private persistLocal() {
    const ok = this.plan ? write(LOCAL_KEY, this.plan) : true;
    this.persistMeta();
    if (ok !== this.snap.persisted) this.set({ persisted: ok });
  }

  private persistMeta() {
    const u = this.user;
    if (!u || !this.planId) return;
    const base = this.synced ?? { plan: this.plan ?? normalizePlan(null), rev: 0 };
    write(META_KEY, { uid: u.uid, planId: this.planId, base, dirty: this.snap.cloud.dirty } satisfies Meta);
  }

  replace = (next: Plan) => {
    const stamped = { ...next, updatedAt: Date.now() };
    const signedIn = !!this.user && !!this.planId;
    this.set({ plan: stamped }, signedIn ? { dirty: true } : undefined);
    this.persistLocal();
    if (signedIn) this.scheduleSave();
  };

  update = (fn: (p: Plan) => Plan) => {
    if (this.plan) this.replace(fn(this.plan));
  };

  private scheduleSave(delay = 600) {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.set({}, { sync: "saving" });
    this.saveTimer = setTimeout(() => void this.save(), delay);
  }

  private async save() {
    this.saveTimer = null;
    const cloud = this.cloud;
    const u = this.user;
    const id = this.planId;
    const base = this.synced;
    const sent = this.plan;
    if (!cloud || !u || !id || !sent || !this.snap.cloud.dirty) return;
    if (!base) return; // Waiting for the first snapshot; onRemote saves after.
    if (this.saving) {
      this.saveAgain = true;
      return;
    }
    this.saving = true;
    try {
      const result = await cloud.savePlan(id, u, base, sent);
      if (this.planId !== id) return;
      this.retryDelay = 2000;
      this.synced = result;
      const now = this.plan;
      if (now === sent) {
        this.set({ plan: result.plan }, { dirty: false, sync: "saved", error: null });
      } else if (now) {
        // Edited while saving: keep those edits on top of what was saved.
        this.set({ plan: mergePlans(sent, now, result.plan) });
        this.saveAgain = true;
      }
      this.persistLocal();
    } catch (e) {
      if (this.planId !== id) return;
      const code = errorCode(e);
      const offline = code === "unavailable" || code === "deadline-exceeded" || (typeof navigator !== "undefined" && !navigator.onLine);
      this.set({}, { sync: offline ? "offline" : "error", error: offline ? null : cloud.authErrorMessage(e) });
      if (this.retryTimer) clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => this.retry(), this.retryDelay);
      this.retryDelay = Math.min(this.retryDelay * 2, 60000);
    } finally {
      this.saving = false;
      const held = this.heldRemote;
      this.heldRemote = null;
      if (held) this.onRemote(held.id, held.remote);
      if (this.saveAgain) {
        this.saveAgain = false;
        this.scheduleSave(0);
      }
    }
  }

  retry = () => {
    if (this.snap.cloud.dirty && this.planId) this.scheduleSave(0);
    else if (this.user && !this.planId) void this.connect(this.user);
  };

  /* ----- Account actions ----- */

  signOut = async () => {
    await this.cloud?.signOut();
    this.detach();
    // The list belongs to the account now: clear this device's copy. Bring back
    // anything that was set aside from before signing in.
    write(META_KEY, null);
    const device = readJson<Plan>(DEVICE_KEY);
    write(DEVICE_KEY, null);
    const plan = device ? normalizePlan(device) : normalizePlan(null);
    write(LOCAL_KEY, device ? plan : null);
    this.set({ plan }, { deviceList: null, members: [], inviteLink: null, dirty: false, sync: "off", error: null, notice: null });
  };

  private async loadInvite(code: string) {
    this.set({}, { invite: { code, info: null, loading: true, error: null } });
    const info = (await this.cloud?.readInvite(code)) ?? null;
    if (this.snap.cloud.invite?.code !== code) return;
    this.set({}, { invite: { code, info, loading: false, error: info ? null : "This invite link has expired or was replaced. Ask for a new one." } });
  }

  joinInvite = async () => {
    const cloud = this.cloud;
    const u = this.user;
    const invite = this.snap.cloud.invite;
    if (!cloud || !u || !invite) return;
    this.set({}, { invite: { ...invite, loading: true, error: null } });
    try {
      const id = await cloud.joinPlan(invite.code, u);
      write(JOIN_KEY, null);
      this.set({}, { invite: null });
      if (id !== this.planId) {
        write(META_KEY, null);
        this.detach();
        await this.connect(u, id);
      }
      this.set({}, { notice: `You're on ${invite.info?.invitedBy ?? "your partner"}'s list now. Changes sync between you.` });
    } catch (e) {
      this.set({}, { invite: { ...invite, loading: false, error: cloud.authErrorMessage(e) } });
    }
  };

  dismissInvite = () => {
    write(JOIN_KEY, null);
    this.set({}, { invite: null });
    // Signed in but held back for the invite: open (or start) their own list now.
    if (this.user && !this.planId) void this.connect(this.user);
  };

  addDeviceList = () => {
    const device = readJson<Plan>(DEVICE_KEY);
    if (device && this.plan) {
      const dev = normalizePlan(device);
      const before = this.plan.parties.length;
      this.update((p) => addPartiesFrom(p, dev));
      const added = (this.plan?.parties.length ?? before) - before;
      this.set({}, { notice: added > 0 ? `Added ${added} parties. Place them from the Rank tab.` : "Those parties are already on this list." });
    }
    write(DEVICE_KEY, null);
    this.set({}, { deviceList: null });
  };

  discardDeviceList = () => {
    write(DEVICE_KEY, null);
    this.set({}, { deviceList: null });
  };

  resetInvite = async () => {
    const cloud = this.cloud;
    const u = this.user;
    if (!cloud || !u || !this.planId) return;
    await cloud.resetInvite(this.planId, this.inviteCode, u, this.plan?.title ?? "");
  };

  private async refreshUser() {
    try {
      const u = await this.cloud?.refreshUser();
      if (u && u.uid === this.user?.uid) {
        this.set({}, { user: u });
        this.pollVerify();
      }
    } catch {
      // Offline: try again next time the page comes back into view.
    }
  }

  sendVerification = async () => {
    await this.cloud?.sendVerification();
  };

  sendEmailLink = async (email: string) => {
    await this.cloud?.sendEmailLink(email);
    this.watchLink();
  };

  confirmHandoff = async () => {
    const h = this.snap.cloud.handoff;
    if (!h || !this.cloud) return;
    this.set({}, { handoff: { ...h, stage: "sending" } });
    try {
      await this.cloud.handOffEmailLink(h.id);
      this.set({}, { handoff: { ...h, stage: "done" } });
    } catch {
      // Couldn't reach the other device: sign in here instead.
      this.set({}, { handoff: null, emailLinkPending: true });
    }
  };

  /** Use the link on this device instead (asks which address it was sent to). */
  signInHereInstead = () => this.set({}, { handoff: null, emailLinkPending: true });

  clearHandoff = () => {
    if (this.snap.cloud.handoff?.stage === "confirm") this.cloud?.dropLinkParams();
    this.set({}, { handoff: null });
  };

  completeEmailLink = async (email: string) => {
    await this.cloud?.completeEmailLink(email);
    this.set({}, { emailLinkPending: false });
  };

  clearEmailLinkPending = () => {
    this.cloud?.dropLinkParams();
    this.set({}, { emailLinkPending: false });
  };

  clearNotice = () => this.set({}, { notice: null });
}

/* ---------- React ---------- */

const Ctx = createContext<Store | null>(null);

export function usePlanStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("usePlanStore outside PlanProvider");
  return s;
}

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const [sync] = useState(() => new PlanSync());
  const snap = useSyncExternalStore(sync.subscribe, () => sync.snap, () => sync.snap);

  // Load after mount (not during render) so the static HTML and first client render match.
  useEffect(() => {
    sync.start();
    return () => sync.stop();
  }, [sync]);

  const [actions] = useState<Store["actions"]>(() => ({
    signOut: sync.signOut,
    joinInvite: sync.joinInvite,
    dismissInvite: sync.dismissInvite,
    addDeviceList: sync.addDeviceList,
    discardDeviceList: sync.discardDeviceList,
    resetInvite: sync.resetInvite,
    completeEmailLink: sync.completeEmailLink,
    sendEmailLink: sync.sendEmailLink,
    sendVerification: sync.sendVerification,
    confirmHandoff: sync.confirmHandoff,
    signInHereInstead: sync.signInHereInstead,
    clearHandoff: sync.clearHandoff,
    clearEmailLinkPending: sync.clearEmailLinkPending,
    clearNotice: sync.clearNotice,
    retry: sync.retry,
  }));

  return <Ctx.Provider value={{ ...snap, update: sync.update, replace: sync.replace, actions }}>{children}</Ctx.Provider>;
}
