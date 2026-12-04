/**
 * Firebase web config for sign-in and shared lists (free Spark plan).
 *
 * These values are public by design: they name the Firebase project, and what
 * anyone can read or write is enforced by `firestore.rules`, not by hiding
 * them. Until a config is set, the app runs browser-only (saved on this device,
 * with export/import), exactly as before.
 *
 * Set it at build time with one variable, NEXT_PUBLIC_FIREBASE_CONFIG, holding
 * the config object from Firebase console → Project settings → Your apps. Paste
 * it as JSON or straight from the console snippet (`{ apiKey: "…", … }`); both
 * parse. GitHub Pages gets it from the repository variable FIREBASE_CONFIG (see
 * deploy.yml), Vercel previews from its project environment variables, and
 * local dev from `.env.local`. See docs/firebase-setup.md.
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

export const firebaseConfig: FirebaseWebConfig | null = parseFirebaseConfig(process.env.NEXT_PUBLIC_FIREBASE_CONFIG);

export const firebaseEmulators = process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === "1";
