# Accounts and subscriptions: design

Status: **revised 2026-12-12.** Built so far: the local Free limits and the paywall screen. **1.0 ships Free and Pro with no accounts; accounts, sync and Premium are 1.1.** Sections on Supabase, sign-in, entitlement rows and sync describe 1.1. Decisions taken with the maintainer:

- **Licence:** GPLv3-or-later (done: `LICENSE`, About). Stockfish forces the choice; cburnett pieces are the Lichess GPLv2+ files, so they are compatible. **The repo will be public.**
- **What tiers gate:** online features (sync, backup) *and* some offline features and limits. The offline gates are a convenience for non-technical users, not protection: anyone can rebuild the app without them.
- **Backend:** managed (Supabase), no server of our own to run.
- **Sign-in:** Google first, email code as fallback. No Facebook (Meta app review and business verification for little gain).

## Principles

1. **Offline-first stays true.** The app is fully usable with no account. Nobody hits a login wall on first launch. The local SQLite file remains the source of truth; the server holds a replica.
2. **Two kinds of gate, honestly labelled.** *Server gates* (sync, backup) are real: they need our servers and are re-checked there. *Local gates* (limits, advanced drill modes) are soft: with the source public, a rebuild removes them. We accept that; most users will not rebuild, and those who do were not going to pay.
   Local gates never touch the user's own data: a lapsed subscriber keeps, can open and can export everything they made. A limit stops *adding*, never *reading*.
3. **Least data.** We hold chess data and an email. No analytics SDK, no ad ID. This keeps the Play Data safety form and privacy policy short.
4. **Buy through Google Play.** Digital subscriptions sold in an Android app must use Play Billing; we cannot take cards ourselves.

## 1.0: what ships

- **Free and Pro only.** Pro is a Google Play subscription, checked and restored through RevenueCat with anonymous users. Play ties it to the Google account, so a new phone gets it back with no account of ours. RevenueCat can alias the purchase to a Supabase user in 1.1, so nobody pays twice.
- **Prepare Against is in Pro**, so Premium later adds only sync and backup and no subscriber loses a feature.
- **Free access for the maintainer and friends** is a RevenueCat granted entitlement, given in its dashboard to the app user ID that Settings will show (with a copy button). No code to redeem, nothing secret in the APK, revocable. The anonymous ID changes on reinstall, so a grant is then repeated, until 1.1 ties it to an account. Play promo codes do not do this job: for subscriptions they are only a 3 to 90 day trial.
- Until billing exists a release build treats everyone as Pro (`RELEASE_TIER` in the store); debug builds start Free, with a switch under Settings > Developer.
- Build order: local gating and paywall (done); Play products and RevenueCat with the one-month trial; privacy policy, Data safety, closed test.
- After release: take the APKs off GitHub releases. It only adds a step for someone avoiding Pro, since the source stays public (and each shipped version must stay tagged, for the GPL).

## Tiers (names fixed, prices open)

| | Free | Pro | Premium | VIP |
|---|---|---|---|---|
| Repertoires | 2 per colour | unlimited | unlimited | unlimited |
| Find Position | until the 5th ply | full | full | full |
| Drill guidance `semi-learn`, order `width-first` | – | yes | yes | yes |
| Alternatives (mid-drill detour) | – | yes | yes | yes |
| Opening books (import, Build From Account) | – | yes | yes | yes |
| Ads | yes | – | – | – |
| Cloud backup and sync across devices | – | – | yes | yes |
| Prepare Against | – | yes | yes | yes |
| Account (from 1.1) | optional | optional | required | required |

- **Pro** is deliberately very cheap: it removes limits and ads. **Premium** is Pro plus everything that costs us server money or is the headline feature. Premium therefore includes Pro's entitlements.
- **VIP** is a row in `entitlements` with `source = 'manual'` and the Premium tier, written by the maintainer in the Supabase dashboard. No code path of its own, no payment, no expiry unless set.
- Everything not listed stays free and unlimited: import, the board, the engine, game review, drilling in the other modes, local backup/restore.
- **Find Position limit (decided):** the tab works for positions reached in 4 plies or fewer and locks from the 5th ply on (1. e4 e5 2. Nf3 Nc6 3. Bb5 is locked). The tab then shows the upgrade prompt. Stateless, no counter.
- **Pro needs no account** (reversed for 1.0): Play restores it. Subscriptions only, no one-time purchase.
- **At the Free cap** a third repertoire shows the paywall. No replace-one flow.
- **Prices:** Pro about 30 EUR a year (decided in principle); Premium not set, see Costs.
- Implementation: one `canUse(feature)` function and a `useEntitlement` hook, with the feature list and limits as data in one file, so changing what a tier gets is a one-line edit. Limits are checked where something is *created* (add repertoire, start drill), never on read.

### Ads (deferred; decide after the tiers work)

Banners earn little. A video or interstitial shown *between* sessions earns more per view, and the training flow has a natural gap: before a session starts, or after it ends, never mid-line. Rewarded video ("watch to unlock one extra repertoire for a day") earns best per view and annoys least, because it is opt-in.

Costs to weigh before building:
- **GPL and the ad SDK.** AdMob's SDK is proprietary and would sit in the same app as GPL Stockfish. Many GPL apps do ship ads, but the combination is legally contested and F-Droid refuses it. Needs a decision, ideally legal advice, before any ad SDK is added.
- **Consent and data.** An EU user base (the maintainer is in Portugal) needs Google's consent form, the `AD_ID` permission, and a longer Data safety form. This undoes principle 3.
- **Scale.** Ad income is per active user per day. A niche chess-training app may earn little; a cheap Pro subscription may out-earn it. Measure with real numbers from the closed test before committing.

Recommendation: launch Free/Pro/Premium with **no ads**, and add one ad format later only if the numbers justify the SDK.

## Costs (estimates, verify current terms before launch)

Fixed costs, per year: Play developer account 25 USD once. A domain for the privacy-policy page, account-deletion page and sign-in email sender, about 10-15 EUR (GitHub Pages hosts the pages free). Google OAuth, RevenueCat (free below roughly 2,500 USD/month tracked revenue) and Supabase's free tier cost nothing.

**Supabase Pro (about 25 USD a month, roughly 275 EUR a year) is the cost to plan around.** The free tier pauses a project after about a week without activity, which is unacceptable once people pay for sync. So: stay on free while only you and VIP friends use it, and upgrade the day the first Premium subscriber is expected.

Net per subscription: price includes VAT (Portugal 23%, Play collects and remits it as merchant of record), then Play takes about 15%.

| Price / year | after 23% VAT | after Play 15% |
|---|---|---|
| Pro 30 EUR | 24.4 | **about 20.7** |
| Premium 45 EUR | 36.6 | **about 31.1** |
| Premium 60 EUR | 48.8 | **about 41.5** |

Break-even, counting income tax separately:
- Year one with no Premium users: about 40 EUR (account plus domain) = **2 Pro subscribers**.
- Once Supabase Pro is needed (about 275 EUR plus 40): **about 10 Premium subscribers at 45 EUR, or 8 at 60 EUR**, or a mix with Pro.
- Free users cost almost nothing: they never touch the server.

Premium should be priced to cover Supabase, because it is the only tier that causes server cost. Pro is nearly pure margin. Not modelled: income tax and self-employment registration for selling an app; ask an accountant before the first payout.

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

- Done: `LICENSE` is GPLv3, About links the source repo. The repo must be public by the time the store build ships, and each released version needs a tag (the release script already tags).
- Every contributor's code must be licensable under GPLv3. Today it is one author, which is the easy case.
- **Asset licences:** resolved. The cburnett SVGs are the Lichess files, distributed as GPLv2+. Fallback if that ever changes: Lichess's `chessnut` set (Apache 2.0).
- **Proprietary SDKs beside GPL Stockfish are the open licensing question.** This covers an ad SDK (see Ads) and also the Play Billing library that Pro needs in 1.0. Worth settling before billing is built.
- A GPL app can charge money and sell subscriptions. Anyone may rebuild the client; they still cannot use our servers without an entitlement. That is the model working as intended.
- Our **server** code (edge functions) is not distributed to users, so GPL does not force publishing it, but nothing in it needs to be secret, and publishing it reassures sync users.

## Build order

1. **Licence and repo:** GPLv3 done; make the repo public.
2. **Tier gating, local only:** `canUse`/`useEntitlement` with the tier hard-wired from a debug setting, limits and locks in place. Testable with no server at all, and the gating UI (paywall prompt where a locked thing is tapped) gets designed before billing exists.
3. **Supabase project + schema + RLS**, with tests that user A cannot read user B's rows.
4. **AuthService + Settings > Account** (Google, email code, sign out, delete account).
5. **Sync v1:** `line_stats` and settings first (small, exercises the merge rule), then repertoires. Premium only.
6. **Billing:** Play Console products for Pro and Premium, RevenueCat, webhook function, real `EntitlementService`. VIP rows by hand.
7. Privacy policy, Data safety, closed test.
8. Ads, only if the numbers justify them.

Steps 4 and 5 can ship in a beta behind a hidden toggle, as `.kbook` import did, so sync is tried on real devices before billing exists.

## Open questions for the maintainer

- Price points for Pro and Premium, trial length, annual plan. Needs the cost math: Play takes about 15% of subscription revenue, so a very cheap Pro nets little. Check current RevenueCat and Supabase terms before fixing numbers.
- Final prices. Monthly and yearly billing are both wanted; Pro gets a one-month free trial (a Play offer on the base plan, one trial per Google account).
- Should imported games ever sync (storage cost grows with every user)?
- "Reset my cloud data" button as the only sync support tool?
- Email sender identity and domain for sign-in codes (Supabase's default sender is rate-limited).
