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
- [ ] Play Billing through RevenueCat (`AUTH_DESIGN.md`), then set `RELEASE_TIER` to follow it
- [ ] Show the RevenueCat app user ID in Settings, and grant Pro to friends from the dashboard

## Before launch
- [x] Credits in Settings > About (cburnett pieces are CC BY-SA)
- [ ] Full licence texts and source offer, once licensing is decided
- [x] Hide `.kbook` import (long press on "Opening Book" reveals it)
- [x] First-run explainers on each feature screen
- [ ] Starter repertoires, written by the maintainer, shipped with the app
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
