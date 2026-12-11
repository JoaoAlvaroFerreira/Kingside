# Accounts and subscriptions: design

Status: **proposal, 2026-12-11.** Nothing is built. Decisions taken with the maintainer:

- **Licence:** the app is open-sourced under GPLv3 (Stockfish forces the choice). Paid tiers sell a *service*, not code.
- **What tiers gate:** cloud sync and online features. Never the offline app.
- **Backend:** managed (Supabase), no server of our own to run.

## Principles

1. **Offline-first stays true.** The app is fully usable with no account. Nobody hits a login wall on first launch. The local SQLite file remains the source of truth; the server holds a replica.
2. **The paywall is a server.** With GPLv3 source, any client-side lock can be removed by a rebuild. So a tier may only unlock things that need *our* servers: storage, sync, hosted queries. Client checks exist only to show or hide UI.
3. **Least data.** We hold chess data and an email. No analytics SDK, no ad ID. This keeps the Play Data safety form and privacy policy short.
4. **Buy through Google Play.** Digital subscriptions sold in an Android app must use Play Billing; we cannot take cards ourselves.

## Tiers (proposal, names and prices open)

| | Free | Plus | Pro |
|---|---|---|---|
| Everything offline today (repertoires, training, review, engine, import, local backup) | yes | yes | yes |
| Account | optional | required | required |
| Cloud backup and sync across devices (repertoires, training progress, settings) | – | yes | yes |
| Lichess opening explorer and tablebase through our proxy (cached, rate-limited) | – | – | yes |
| Hosted opponent books: build from an account on our server, so the phone does not do the 2 minutes of work | – | – | yes |

Two paid tiers is a guess. If only sync is worth paying for, ship **Free and Plus** and add Pro when an online feature exists. Building an empty tier is YAGNI.

## Architecture

```
App (SQLite, source of truth)
  ├─ AuthService     Supabase Auth: session in SecureStore
  ├─ EntitlementService  reads own row from `entitlements`, caches it locally
  ├─ SyncService     pushes/pulls changed rows, only when entitled and online
  └─ BillingService  Play Billing via RevenueCat SDK
                         │ webhook
Supabase  ◄──────────────┘
  ├─ Auth            email one-time code, Google sign-in
  ├─ Postgres        user data tables + `entitlements`, all under row-level security
  └─ Edge functions  RevenueCat webhook, Lichess proxy (Pro), account deletion
```

**Why RevenueCat rather than verifying Play receipts ourselves:** it validates purchases, handles renewals, grace periods and refunds, and sends one webhook. Verifying Play Developer API purchase tokens by hand is a feature of its own. It is free until a revenue threshold (check current terms before committing). Fallback if we want zero third parties: an edge function calling the Play Developer API directly.

**Why Supabase over Firebase:** Postgres with row-level security gives per-user isolation in a few policy lines, the data is plain SQL we can export, and the stack is open source, which suits a GPL project. Firebase would work; Firestore's document model fits our nested move trees no better.

### Sign-in

- **Email one-time code** (no passwords to store or reset) and **Google sign-in** (expected on Android). No Apple sign-in needed while Android-only; revisit if iOS ships.
- Session tokens go in `expo-secure-store`, never AsyncStorage or SQLite (the SQLite file is exported by Backup).
- The Supabase anon key in the app is public by design. The service-role key lives only in edge-function secrets. Security rests on row-level security, not on hiding the key.

### Entitlements

- Table `entitlements(user_id, tier, expires_at, source, updated_at)`, written **only** by the RevenueCat webhook function (service role). Clients can read their own row, nothing else.
- App caches the row. Offline, a cached entitlement is honoured until `expires_at` plus a grace period (e.g. 7 days), so a subway ride never locks someone out.
- Every server feature (sync write, proxy call) re-checks the tier in SQL or the edge function. The client check is cosmetic.
- Free users with an account (after a lapsed subscription): keep reading and downloading their synced data, stop pushing. Data is never held hostage; deletion is always available.

## Sync

Syncs: repertoires (chapters), `line_stats`, `game_review_statuses`, settings.
Does **not** sync: opening books (large, rebuildable, already excluded from backup), imported games (tens of thousands of rows; revisit as an opt-in), engine cache.

**Model:** per-row last-write-wins with a server-assigned version, not CRDTs. The app has one human with a few devices; simultaneous edits to the same row are rare.

- Local rows gain `updated_at` (epoch ms), `deleted` (tombstone), `dirty`. Writes set `dirty`; the sync pass pushes dirty rows and clears the flag on ack.
- Pull asks for rows with `server_version > lastPulledVersion`.
- **`line_stats` merge is not plain LWW.** Two devices drilling the same line offline each advance its SM-2 state. Rule: keep the row with the later `lastReviewDate`; on a tie, the one with more repetitions. Cheap, and the failure mode is one repeated review, not lost history.
- **Repertoires** are stored as one row per repertoire, chapters inside, matching the current SQLite shape. LWW per repertoire; the loser's chapters are kept in a "conflicted copy" repertoire rather than silently dropped. Per-chapter rows would merge better but multiply the work; defer until a real conflict is reported.
- Deletes are tombstones for 30 days, then purged.
- Sync is a **foreground pass** (on launch, on resume, after a save, manual button) with a size cap per request. No background service: it adds a permission, a battery cost and a class of bugs for a hobby-scale benefit.
- First sign-in on a device with existing local data: ask *merge*, *replace local with cloud* or *replace cloud with local*. Never decide silently.

Schema impact: a new SQLite schema version adds the three columns to the synced tables; `MigrationService` handles it, *without* a startup-time table rewrite (see the startup-performance rules in `CLAUDE.md`: new columns default null, nothing is backfilled at launch).

## Compliance and store

- **Account deletion** is required by Play: an in-app button *and* a public web page (URL entered in the Play Console). Deletion removes the auth user and all rows (`on delete cascade`), via an edge function, then the app wipes its session.
- **Privacy policy and Data safety form:** declare email address, user-generated content (chess data) and purchase history; data encrypted in transit; deletion supported. Written after this design is settled, since it decides the answers.
- **Content rating, listing, closed test:** unchanged from `PLAYSTORE_TODO.md` (12 testers for 14 days for new personal accounts).
- **Region and tax:** Play handles VAT/sales tax for subscriptions as merchant of record. We still need a payments profile in the Play Console.

## GPLv3 consequences to settle (not legal advice)

- Publish the full source, including the build scripts, and put the GPLv3 text in the repo and the app. `LICENSE` is currently MIT and must change. Stockfish's own licence and a source offer belong in Settings > About (credits already there; add the texts).
- Every contributor's code must be licensable under GPLv3. Today it is one author, which is the easy case.
- **Check the asset licences.** cburnett pieces are **CC BY-SA 3.0**, which is *not* listed as compatible with GPLv3 (BY-SA 4.0 is, one way). Pieces shipped as separate image assets are usually treated as an aggregate rather than part of the program, but this is exactly what a lawyer, or the Lichess project's own handling of the same set, should confirm. Alternative: swap to a CC0/GPL-compatible set.
- A GPL app can charge money and sell subscriptions. Anyone may rebuild the client; they still cannot use our servers without an entitlement. That is the model working as intended.
- Our **server** code (edge functions) is not distributed to users, so GPL does not force publishing it, but nothing in it needs to be secret, and publishing it reassures sync users.

## Build order

1. **Licence and repo:** switch to GPLv3, add texts, resolve the piece-set question. Needed before any paid launch, independent of auth.
2. **Supabase project + schema + RLS**, with tests that user A cannot read user B's rows.
3. **AuthService + Settings > Account** screen (sign in, sign out, delete account). App still works with no account.
4. **Sync v1:** `line_stats` and settings first (small, exercises the merge rule), then repertoires.
5. **Billing:** Play Console subscription products, RevenueCat, webhook function, `EntitlementService`, paywall screen shown only where a gated feature is tapped.
6. **Pro features** (explorer proxy, hosted book building), only once someone wants them.
7. Privacy policy, Data safety, closed test.

Steps 3 and 4 can ship in a beta behind a hidden toggle, as `.kbook` import did, so the sync model is tried on real devices before billing exists.

## Open questions for the maintainer

- Price points, trial length, and whether to offer an annual plan.
- Is a Pro tier wanted in launch 1.0, or Free and Plus only?
- Should imported games ever sync (storage cost grows with every user)?
- Who owns support for sync problems: is a "reset my cloud data" button enough?
- Email sender identity and domain for sign-in codes (Supabase's default sender is rate-limited; a custom SMTP is needed for real use).
