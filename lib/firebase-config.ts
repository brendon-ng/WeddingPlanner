/**
 * Firebase web config for sign-in and shared lists (free Spark plan).
 *
 * These values are public by design: they name the Firebase project, and what
 * anyone can read or write is enforced by `firestore.rules`, not by hiding
 * them. With no config (NEXT_PUBLIC_FIREBASE_CONFIG=off) the app runs
 * browser-only (saved on this device, with export/import).
 *
 * The project's config is committed below. To point a build somewhere else,
 * set NEXT_PUBLIC_FIREBASE_CONFIG to a config object, as JSON or straight from
 * the console snippet (`{ apiKey: "…", … }`); both parse. Optionally GitHub
 * Pages reads it from the repository variable FIREBASE_CONFIG (see deploy.yml).
 * See docs/firebase-setup.md.
 *
 * Optional: NEXT_PUBLIC_FIREBASE_EMULATORS=1 points the app at the local Auth
 * and Firestore emulators (development only).
 */
export type FirebaseWebConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
};

const KEYS = ["apiKey", "authDomain", "projectId", "appId", "storageBucket", "messagingSenderId"] as const;

/** Reads `key: "value"` pairs, so a JSON object and the console's JS snippet both work. */
export function parseFirebaseConfig(raw: string | undefined): FirebaseWebConfig | null {
  if (!raw?.trim()) return null;
  const out: Record<string, string> = {};
  for (const key of KEYS) {
    const m = raw.match(new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`));
    if (m) out[key] = m[1].trim();
  }
  if (!out.apiKey || !out.authDomain || !out.projectId || !out.appId) return null;
  return out as FirebaseWebConfig;
}

/**
 * The live project (brendon-ng's personal Firebase, project wedding-planning-34bd3).
 * Committed so GitHub Pages, Vercel previews and local dev all use it with no
 * extra settings. NEXT_PUBLIC_FIREBASE_CONFIG, when set, wins (e.g. the emulators).
 * Set NEXT_PUBLIC_FIREBASE_CONFIG=off to build browser-only.
 */
const PROJECT_CONFIG: FirebaseWebConfig = {
  apiKey: "AIzaSyCX6aJGAgmjUDGxn-S-T4H8hRilewk2o0o",
  authDomain: "wedding-planning-34bd3.firebaseapp.com",
  projectId: "wedding-planning-34bd3",
  storageBucket: "wedding-planning-34bd3.firebasestorage.app",
  messagingSenderId: "532147663586",
  appId: "1:532147663586:web:9625b900c6563bf90e64bb",
};

const fromEnv = process.env.NEXT_PUBLIC_FIREBASE_CONFIG;

export const firebaseConfig: FirebaseWebConfig | null =
  fromEnv?.trim() === "off" ? null : (parseFirebaseConfig(fromEnv) ?? PROJECT_CONFIG);

export const firebaseEmulators = process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "1";
