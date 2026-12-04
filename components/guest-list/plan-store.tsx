"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { type Plan, normalizePlan } from "@/lib/guest-list/model";

/**
 * Where the plan lives. For now it is saved in this browser's localStorage.
 * A synced backend (Firebase, planned next) slots in here: load the shared
 * plan after sign-in, subscribe to remote changes, and save on `replace`.
 * Components only use `plan`, `update` and `replace`, so they don't change.
 */
const LOCAL_KEY = "the-cutoff:plan:v1";

type Store = {
  /** null until loaded from storage on the client. */
  plan: Plan | null;
  update: (fn: (p: Plan) => Plan) => void;
  /** Replaces everything, e.g. from an import. */
  replace: (p: Plan) => void;
  /** False if the browser blocks storage (some private modes): changes won't survive a reload. */
  persisted: boolean;
};

const Ctx = createContext<Store | null>(null);

export function usePlanStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("usePlanStore outside PlanProvider");
  return s;
}

function readLocal(): Plan {
  try {
    return normalizePlan(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "null"));
  } catch {
    return normalizePlan(null);
  }
}

function writeLocal(plan: Plan): boolean {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(plan));
    return true;
  } catch {
    return false;
  }
}

export function PlanProvider({ children }: { children: React.ReactNode }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [persisted, setPersisted] = useState(true);
  const planRef = useRef<Plan | null>(null);

  // Read after mount (not during render) so the static HTML and first client render match.
  useEffect(() => {
    void Promise.resolve().then(() => {
      const local = readLocal();
      planRef.current = local;
      setPlan(local);
    });
    // Another tab edited the list: pick up its copy.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== LOCAL_KEY) return;
      const next = readLocal();
      planRef.current = next;
      setPlan(next);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const replace = useCallback((next: Plan) => {
    const stamped = { ...next, updatedAt: Date.now() };
    planRef.current = stamped;
    setPlan(stamped);
    setPersisted(writeLocal(stamped));
  }, []);

  const update = useCallback(
    (fn: (p: Plan) => Plan) => {
      const current = planRef.current;
      if (current) replace(fn(current));
    },
    [replace],
  );

  return <Ctx.Provider value={{ plan, update, replace, persisted }}>{children}</Ctx.Provider>;
}
