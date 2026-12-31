# Play Store readiness

Assessed 2026-11-26 from a config check, not a full audit. Account and cloud system are separate.

## Blockers
- [x] Target API 36 and 16 KB pages — see `SDK_UPGRADE_PLAN.md`
- [x] Licensing: GPLv3-or-later (LICENSE, package.json, About). cburnett pieces are the Lichess GPLv2+ files, so compatible
- [x] Build an App Bundle (AAB), check download size (`gradlew bundleRelease`; about 80 MB on arm64)
- [ ] Enrol in Play App Signing
- [x] Remove `SYSTEM_ALERT_WINDOW` (main manifest) and `READ`/`WRITE_EXTERNAL_STORAGE`
- [ ] Privacy policy, Data safety form, content rating, store listing assets
- [ ] With accounts (1.1): in-app and web account deletion
- [ ] Declare the `dataSync` foreground service in the Play Console
- [x] Pro subscription: local limits and paywall screen
- [ ] Google Play Billing directly, not RevenueCat (decided 2026-12-31; look again for iOS), then set `RELEASE_TIER` to follow it
- [ ] Free Pro for friends: promo codes for a one-time "Pro forever" product (check the rules first)

## Before launch
- [x] Credits in Settings > About (cburnett pieces are CC BY-SA)
- [ ] Full licence texts and source offer, once licensing is decided
- [x] Hide `.kbook` import (long press on "Opening Book" reveals it)
- [x] First-run explainers on each feature screen
- [x] Starter repertoires, written by the maintainer, shipped with the app
- [ ] Lichess "restricted resource" error (`issues.txt`; need exact wording)
- [ ] Verify on device: Stockfish, move-history arrows, startup time
- [ ] Crash reporting (Play Vitals may be enough at first)
- [ ] Accessibility labels
- [x] Name: Chessfolio (2026-12-31)
- [ ] House of Staunton has a pending US application for CHESSFOLIO (class 28, chess sets): ask them or a US lawyer before marketing there
- [x] Package id stays `com.kingside.app`, so a forced rename would only touch the name

## Process
- [ ] New personal accounts (after 13 Nov 2023): closed test, 12 testers, 14 consecutive days
- [ ] Check developer identity verification in Play Console (unconfirmed third-party claim)

## After release
- [ ] Take the APKs off GitHub releases (keep the version tags)

## Later
- [ ] `Use NNUE value false` while the network ships: enable it, or drop it to shrink the APK

## Launch steps

1. Release beta.25, which also builds the App Bundle, and publish `docs/privacy.html` with GitHub Pages (branch `release`, folder `/docs`).
2. Play Console > Create app: Chessfolio: Chess Preparation, English, app, free. Category: Education.
3. Play app signing > Change key: give Play a copy of the existing release key, **before any open testing or production
   release**. Then an installed APK updates to the Play version without being uninstalled.
4. App content: the answers below. Store listing: the text below, the icon, a banner and at least two phone screenshots.
5. Closed testing: upload the bundle, add the testers' Google e-mails, send the opt-in link. 12 testers opted in for 14 days
   in a row; invite 15 to 20.
6. During the test: Play Billing, prices, and Pro locked. Before selling anything, add purchases to the privacy policy and Data
   safety, declare trader status, and settle the piece sets' licences (Classic, Merida and MP Chess are GPL).
7. Apply for production access.

## Store listing

**Title** (30 at most): Chessfolio: Chess Preparation

**Short description** (80 at most): Advanced chess training: your repertoire, your games, your next opponent.

**Full description:**

> Chessfolio is preparation for players who already have a repertoire and want to know it when it counts.
>
> TRAIN YOUR OWN LINES
> Import your files as PGN, with chapters, variations and comments intact. Lines come back for review just before you
> would forget them. Drill by depth or breadth, only what is new, only what you keep missing, or from any position on the board.
>
> LEARN FROM YOUR GAMES
> See how many book moves you played in your latest online games, where you left your preparation, and which lines to repeat.
> Analyse any game with Stockfish on your phone.
>
> PREPARE FOR AN OPPONENT
> Look up a player's public games and see what they play as White and as Black, next to your own lines against it.
>
> PLAY IT OUT
> Continue any position against a computer opponent trained on human games, at the rating you choose.
>
> TRAIN WITHOUT A BOARD
> Drill or play blindfold, say your moves out loud, or just listen to your repertoire.
>
> YOUR DATA STAYS WITH YOU
> No account, no sign-up, no ads. Your repertoires, games and training history are stored only on your device, and training
> works offline. You can back them up to a file whenever you like.

## App content answers

- **Privacy policy:** https://joaoalvaroferreira.github.io/Kingside/privacy.html
- **Terms of service** (asked of traders): https://joaoalvaroferreira.github.io/Kingside/terms.html. Add payments when Pro goes on sale.
- **App access:** everything is available without a login. **Ads:** none. **Target age:** 13 and over.
- **Content rating:** no violence, gambling, user chat or shared content.
- **Data safety:** collects data, yes, because Google counts anything that leaves the device. Encrypted in transit, yes. No
  accounts; no way to request deletion, because the developer holds nothing.
  - Personal info > User IDs (chess usernames): collected, optional, app functionality.
  - Audio > Voice recordings (speech service, only where the phone cannot recognise speech itself): collected, processed
    ephemerally, optional, app functionality.
- **Foreground service, dataSync:** the user starts an import, a game download or a game review, and can leave the app while a
  notification shows its progress. If interrupted, the import or review stops and has to be started again. Needs a link to
  a short video: start an import, press Home, show the notification, return to the finished import.
