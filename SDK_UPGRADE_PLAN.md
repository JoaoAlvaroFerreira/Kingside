# Expo SDK 52 → 54 upgrade

Goal: target API 36 and 16 KB page size support (Play requirements).

SDK 54, not latest: it reaches API 36 and is the last SDK with the legacy architecture,
which the Stockfish wrapper was written for. A further upgrade will be needed later.

Branch: `release` (merged into `master` for v1.0.0-beta.11)

## Where we left off (2026-12-11)

**The priority is now the public release.** Work on `release`; it was level with `master` at
v1.0.0-beta.12, which has this upgrade and the new PGN import.

**Start here:** "Next session" below.

- Release build works. The APK targets API 36, 64-bit libraries are 16 KB aligned, signed with the release key.
- Emulator checks of the upgrade (API 36.1, 4 KB pages, x86_64 debug) pass.
- 2026-12-11: release (R8) build run on a 16 KB-page emulator: engine, import, restart, drill pass.

Known issue: a restore can log one "Query failed for book" warning; it recovers on the next search.

## Progress

- [ ] **0. Baseline** — branch ✅, `tsc` ✅ and 537/537 tests ✅; **still to do (manual): export a DB backup from the phone**
- [x] **1. Engine spike** — 16 KB linker flags in the wrapper's `CMakeLists.txt` via `patch-package`; build on SDK 52.
      Done when `arm64-v8a` and `x86_64` `libstockfish.so` are 16 KB aligned
- [x] **2. JS upgrade** — `expo@54`, `expo install --fix` (RN 0.81, React 19); `newArchEnabled=false`; stay on Reanimated 3
- [x] **3. Code changes** — `expo-file-system/legacy` imports (6 files); React 19 type errors;
      remove `react-native-paper` and `@react-navigation/bottom-tabs` if confirmed unused
- [x] **4. Native project** — generate a fresh SDK 54 template outside the repo, merge into `android/` by hand.
      Never run `prebuild` on the real folder
- [x] **5. Edge-to-edge** — insets added (root, headerless screens, chapter picker); checked; phone-landscape layout issues listed above predate it
- [ ] **6. Verify** — API 36 emulator with 16 KB pages, then phone

## Keep during the native merge

Release signing, ABI filters, `StockfishChessEngine_*SdkVersion` overrides (set to 36),
`org.gradle.java.home`, manifest, icons and splash, `file_paths.xml`. Set `targetSdk` explicitly.

## Verification checklist

- [x] Engine starts, analyses, stops, restarts
- [x] Install over the current version keeps all data
- [x] Backup, restore, PGN import, `.kbook` import
- [x] Back button / gesture in modals and mid-drill
- [ ] Startup with a large repertoire still fast
- [x] Nothing under system bars, portrait and landscape

## Next session

The import destination drop-down and phone-landscape layout are done (v1.0.0-beta.13).

Needs the user:

1. Phone feedback: **export a database backup first**; check startup time with a large repertoire,
   a drill on newly imported lines, and how long import and save take
2. **Decide licensing** (Stockfish is GPLv3, `LICENSE` is MIT). It bears on paid subscriptions
3. First-run experience: sample repertoire or guided import
4. Design accounts and subscription levels (wanted in the first store release)

Then: privacy policy, Data safety form, content rating, store listing (after the auth design,
which decides what data is collected); accessibility labels; crash reporting.

Left over, not blockers: Settings shows a second header with "← Back"; the drill's line list
shows each line's moves even with guidance "None"; separate model games tab; "train this
alternative too"; indexing only changed chapters; "(position N)" chapters.

## Testing on a 16 KB-page image

AVD `Kingside_16KB` (android-36 `google_apis_ps16k`, x86_64). A release APK there needs
`x86_64` added to the release `abiFilters` for the test build only: with arm libraries under
translation, React Native's loader fails to find `libreactnative.so`.

## Risks / open points

- SDK 54 uses NDK 27.1, so the engine linker patch stays necessary
- Reanimated 3.19 and the legacy architecture end here: the next SDK upgrade needs both replaced
- Out of scope: app sends `Use NNUE value false` yet embeds the network (see `StockfishBridge.ts`)

## Log

- 2026-11-26, phase 0: on SDK 52, `tsc --noEmit` clean, 34 suites / 537 tests pass.
- 2026-11-26, phase 1: patch in `patches/`, applied by `postinstall`. `assembleDebug` succeeds;
  `libstockfish.so` went from `0x1000` to `0x4000`. Engine not yet run on a device.
  Still 4 KB in the APK, to recheck after phase 4: `libc++_shared`, `libcrsqlite`, `libexpo-*`,
  Hermes, RN, Fresco, Reanimated/worklets, screens, JSI. Check with `llvm-readelf -lW`
  (`LOAD` alignment); `zipalign -P 16` passed even with these, so it is not sufficient.
- 2026-11-26, phases 2–4: Expo 54, RN 0.81.5, React 19.1, Reanimated held at 3.19 (legacy arch,
  listed in `expo.install.exclude`). `tsc` clean, 537/537 tests. Native files merged from
  `expo-template-bare-minimum@54.0.55`; Gradle 8.14.3, NDK 27.1. Debug APK: target/compile 36,
  all 38 64-bit libraries 16 KB aligned. Release (R8) build and device run not yet verified.
- 2026-11-26: added `babel-preset-expo` (no longer hoisted; bundling failed without it).
  Phase 5: bottom/side inset at the navigator root, top inset on the headerless screens and the
  chapter picker. Emulator (API 36.1, 4 KB pages, x86_64 debug): installs over beta.2 keeping
  data, loads, engine reaches ready, training header and move arrows clear the system bars.
  Not yet checked: landscape, chapter picker, game review, other modals, import, backup/restore,
  eval correctness, a 16 KB-page image, a physical phone.
  Seen once: Master tab read 0 for a while after leaving a training session, then correct
  (2,000). Not compared with SDK 52.
- 2026-11-26: `assembleRelease` failed (Metaspace); not fixed yet. The `app-release.apk` on disk
  dated 22 Nov is a stale SDK 52 build (targets 34) — do not install or publish it.
  After the doc updates: `tsc` clean, 537/537 tests.
- 2026-12-10: release build fixed (`-Xmx4096m -XX:MaxMetaspaceSize=1024m`). Phase 6 emulator checks
  run. Fixed: after the Analysis Board's focus reset, game counts stayed at 0 until the position
  changed (`useGameSearch`). 537/537 tests.
- 2026-12-11: release readiness pass. Unused permissions removed (release manifest now asks for
  internet, vibrate, network state). `bundleRelease` succeeds; arm64 download is about 80 MB.
  576/576 tests.
