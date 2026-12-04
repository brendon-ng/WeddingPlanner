# Firebase setup (sign-in and shared lists)

These steps set up the Firebase project behind accounts and partner sharing.
They're done for the live project (`wedding-planning-34bd3`); keep them for
reference or for a new project. Everything here is on Firebase's free **Spark** plan; never add
a billing account and it can't charge anything.

About 10 minutes, all in the browser.

## 1. Create the project

1. Go to <https://console.firebase.google.com> signed in with your **personal**
   Google account, and click **Create a project**. Any name works, e.g.
   `the-cutoff`. Turn **Google Analytics off** (not needed).
2. On the project overview, click the **Web** icon (`</>`) to add a web app.
   Nickname: `The Cutoff`. Leave **Firebase Hosting unchecked**.
3. Firebase shows a snippet with `const firebaseConfig = { apiKey: …, … }`.
   Copy that object (from `{` to `}`). You can find it again later under
   **Project settings → General → Your apps**.

The config is not a secret: it only names the project. What protects the data
is the security rules in step 4.

## 2. Turn on sign-in methods

**Build → Authentication → Get started → Sign-in method**:

- **Email/Password**: enable it, and also enable **Email link (passwordless
  sign-in)** in the same dialog. Save.
- **Google**: enable it, pick your email as the support email. Save.

Optional: **Authentication → Templates**, edit any template and set the
**public-facing name** to `The Cutoff`, so sign-in emails don't show the raw
project id.

## 3. Allow the site's domains

**Authentication → Settings → Authorized domains → Add domain**:

- `brendon-ng.github.io` (production)
- Vercel previews, if you want Google sign-in and email links there. Firebase
  has no wildcards, so add the preview domain you're testing, e.g. a PR's branch
  URL like `wedding-planner-git-<branch>-brendon-personal.vercel.app`.
  Email + password works on any preview without this.

`localhost` is already on the list.

## 4. Create the database and publish the rules

1. **Build → Firestore Database → Create database**. Choose the **Standard**
   edition if asked, pick a location near you (e.g. `nam5 (United States)`;
   it can't be changed later), and start in **production mode**.
2. Open the **Rules** tab, replace everything with the contents of
   [`firestore.rules`](../firestore.rules) from this repo, and click **Publish**.

Re-publish the rules whenever `firestore.rules` changes in a later PR.

## 5. The config in the app

The project's web config is committed in `lib/firebase-config.ts`, so GitHub
Pages, Vercel previews and local dev all use it with no settings to manage. If
you ever make a new Firebase project, replace `PROJECT_CONFIG` there.

To point one build elsewhere, set `NEXT_PUBLIC_FIREBASE_CONFIG` (e.g. in
`.env.local`; the console snippet or JSON both parse), or set it to `off` for
a browser-only build. On GitHub Pages the optional repository variable
`FIREBASE_CONFIG` does the same.

## Free-plan limits

Comfortably above what two people planning a wedding use:

| What | Spark limit |
| --- | --- |
| Firestore reads / writes | 50,000 / 20,000 per day |
| Firestore storage | 1 GiB (a guest list is a few KB) |
| Email-link sign-in emails | **5 per day** (Google and password sign-in are unlimited) |
| Password reset emails | 150 per day |

## One account, three ways in

Google, email link and email + password all reach the same account for the
same address. Password sign-ups get a confirmation email: until it's confirmed,
signing in with Google on that address would replace the password (Firebase
trusts Google over an unconfirmed address), so Setup shows a reminder with a
Resend button. Email-link and Google sign-ins are confirmed already.

Links work across devices. Ask for a sign-in link on a computer and open the
email on a phone: the phone passes the link back (through `loginRequests` in
Firestore) and the computer signs in by itself. Confirming an address on the
phone shows up on the computer within a few seconds too.

## How sharing works

- The first time someone signs in, whatever is on that device becomes their
  account's list.
- **Setup → Plan it together** shows an invite link. Whoever opens it and signs
  in joins the same list. Anything already on their device can be added to the
  shared list (it comes in unplaced, ready to rank).
- **New link** replaces the invite link; the old one stops working, and people
  who already joined stay.
- Both partners can edit at once. Saves merge instead of overwriting: different
  parties, rankings and settings all combine; if both edit the same party, the
  later save wins for that party.

## Emulators (development)

To try accounts locally without touching the real project:

```bash
npx firebase-tools emulators:start --only auth,firestore --project demo-cutoff
```

and in `.env.local`:

```
NEXT_PUBLIC_FIREBASE_CONFIG={"apiKey":"demo","authDomain":"demo-cutoff.firebaseapp.com","projectId":"demo-cutoff","appId":"demo"}
NEXT_PUBLIC_FIREBASE_EMULATORS=1
```

The emulators use `firebase.json` and `firestore.rules` from the repo. Email
links appear in the emulator's terminal output instead of being sent.
