# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Lexis is an offline-first mobile English-learning app: a Next.js static export (`web/`) wrapped by a Capacitor Android shell (`android/offline`). Current source targets **0.6.0-learning-workflow / versionCode 7**. Docs are mostly in Chinese. Read `docs/ARCHITECTURE.md` (module/data boundaries; its header version may lag) and `docs/FEATURE_ACCEPTANCE.md` (what is actually done) before larger changes. `docs/FRONTIER_REDESIGN_PROPOSAL.md` is the research goal and is **not** fully implemented. For planner/author/generation contracts and the context-reading UI, read `docs/LEARNING_AGENTS.md`; model routing is in `docs/MODEL_ROUTING.md`.

## Commands

All web commands run from the repo root with `--prefix web` (on Windows PowerShell use `npm.cmd`).

```powershell
npm ci --prefix web
npm run dev --prefix web            # Next dev server
npm run lint --prefix web           # typecheck + offline-runtime (59) + model-router (9) + learning-agents (3) tests
npm run build --prefix web          # next build → web/build, then generates content-hashed sw.js
npm run test:browser --prefix web   # Playwright vs. built web/build (run build first)
npm run test:mobile --prefix web
npm run test:ai-vocabulary --prefix web
node web/scripts/simulate-learning.mjs   # compares round/scheduling rules on a simulated learner (seconds, no network)
npm run build:android --prefix web  # needs JDK21 + SDK36; outputs dist/Lexis-<version>-debug.apk + .sha256
```

- Single unit test: `node --test --test-name-pattern="<name>" web/tests/offline-runtime.test.mjs` (same for `model-router`, `learning-agents`). These tests transpile `web/src/lib/*.ts` with the `typescript` package into a `vm` context with `fake-indexeddb` and a `fetch` that throws — no network.
- `npm run build` can stop with a Next.js `SecurityFatalError` after a complete `next build`, which skips the `sw.js` step and makes `test:mobile` time out at the offline-cache check. `node web/scripts/build-offline-cache.mjs` runs that step on its own.
- Browser/mobile tests use `playwright-core` with a system Chromium; default is Edge at `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`, override with `LEXIS_BROWSER_EXE`.
- `build:android` packages `web/build` minus `dev/` and `cache/` (`next dev` writes into the same distDir; shipping it made an 85 MB APK). If Gradle fails with "Unable to delete directory … .baiduyun.uploading.cfg", the Baidu sync client is holding build files: wait and rerun.
- The emulator cannot open an AVD under a non-ASCII path. Map the main checkout first (`subst L: <repo>`), then run `L:\.android-sdk\emulator\emulator.exe -avd LexisOfflineAscii -no-window -gpu swiftshader -no-audio -no-boot-anim -no-snapshot` with `ANDROID_AVD_HOME=L:\.build-tools\avd`; remove the mapping afterwards (`subst L: /d`).
- Android build env: `JAVA_HOME` from `.build-tools/jdk/*`, `ANDROID_HOME` = `.android-sdk` (see `android/README.md`). Use the tracked `android/offline` project; do not `cap sync` the historical `web/android`.
- Device tests **only on a dedicated emulator** (`emulator-*`): `test:android`, `test:android:models`, `test:android:audio`, `test:android:reminder` (or `node web/tests/android-reminder.test.mjs`). The model test replaces/clears model configs; the audio test records emulator audio; reminder grants notification permission. Never run these against a user's real phone or a normally used emulator.
- `backend/` is a standalone historical FastAPI service (uv + pytest + ruff). The app does not depend on it and there is no sync with it.

## Architecture

```text
LexisApp (composition root) → app/router.ts (history-backed stack) → screens/* (5 tabs: 今日/练习/阅读/词库/我的)
session/useWordSession (queue + recall/compare steps; lives above the router so progress survives leaving)
  api.ts → local-runtime.ts → local-content.ts / local-scheduler.ts / round.ts / spelling.ts
  screens → learning-hub.ts → learning-extension.ts
  local-store.ts → IndexedDB (learning projection + events journal)
  model-connection.ts → model-router.ts → native ModelGateway | browser fetch
  learning-agents.ts / agent-learning-contracts.ts → planner (picks new words) + reading-author agents
  word-top-up.ts → ai-vocabulary.ts (propose → write) ↔ word-screening.ts (offline filter)
lookup/LookupLayer.tsx (document-level tap → word, double tap → sentence) → lookup.ts → ecdict-lookup.json (lazy chunk)
```

- UI uses local `api.ts`/runtime only; no FastAPI dependency.
- **Lookup**: every English word in the app is tappable with no per-screen wiring, because `LookupProvider` listens on `document` and resolves the word from the caret position. A prompt that tests recall must opt out with `data-no-lookup` (a non-empty value is shown as the reason), or the tap gives the answer away. Word lookups are offline dictionary reads; only a double tap (sentence → `translation` agent) or the explicit AI buttons send text. Load local data with `import()`, never `fetch`: the offline tests replace `fetch` with a function that throws.
- **Navigation**: depth 0 is always Today and tab roots sit at depth 1, so top-bar back, browser back and Android system back agree. On Android that holds only because `MainActivity` registers an `OnBackPressedCallback`: it first calls `window.lexisHandleBack()` (closes an open lookup sheet), then `webView.goBack()`, and leaves the app only from Today. History entries count for back only when a real user gesture created them, so test this with `adb shell input tap`, not scripted clicks. Reload restarts at Today. Screens with their own route instead of in-page state keep this working, so add a route rather than a local "active item" state.
- **Storage**: IndexedDB `lexis-offline-v1`, version 2. `learning/state` is the schema-1 projection (kept for old backups) with `extension.version=1` (profile, catalog, practice events/audio, personal hooks, readings, tutor candidates). The `events` store journals Attempts/PracticeEvents; projection and journal are written in the **same transaction**. Keep `expected_reviews` and restore-epoch protection against stale/duplicate submits.
- **Backup** (`lexis.offline-backup.v1`, 20 MiB cap, excludes model keys): replacement validates the full snapshot then clears/rebuilds both stores; manual merge (`backup-merge.ts`) previews, dedupes by ID, rejects same-ID-different-content, and asks the user to resolve progress conflicts.
- **Scheduling**: `evidence-v3` heuristic (not FSRS): stability grows only by the days a memory survived, so same-day repeats earn nothing. Golden vectors (whole review histories) in `web/tests/fixtures/scheduler-evidence-v3.json`; bump the version for any rule change, including the hint mapping. A missed card is re-inserted into the running round by `useWordSession` (`lib/relearning.ts`), 10 cards later when there is room. Other task types of a word wait until its form was recalled on a later day. Add data to attempts as optional fields, not new enum values: older installs reject unknown enums and with them the whole backup. Due reviews rank by elapsed days ÷ interval, and a word is asked in only one task type per day (another type would show the answer). `lib/round.ts` fills a round by time (`dailyMinutes` and the learner's own pace), not by a fixed count, in this order: missed today, due form/meaning, new words, then sentences with whatever time is left. A meaning check is stretched to 4× its interval while the form, the harder direction, holds. Reviews are chosen and ordered on the device; with AI enabled the planner only picks the new words from `items` + `new_candidates`, in the background, and `placeNewWords` changes only cards not reached yet. Never make practice wait for a model. The simulation behind these choices is `web/scripts/simulate-learning.mjs`; rerun it before changing them. A look-alike or synonym of a word that is not yet firm (`firmWords`: recalled unaided after 7+ days) is held back, then shown with `contrasts`; a meaning→form prompt must name known synonyms ("不是 …") or a right answer gets marked wrong.
- **AI**: five API formats (Chat, Responses, Anthropic, Gemini, Ollama), per-agent profile, at most two requests (dedicated model fails → main model once). No built-in LLM. Android `ModelGateway` seals keys with Keystore AES-GCM and never returns them to the WebView; browser keys are session-only. Legacy routing configs upgrade new agents to main; never delete old mappings.
- **Native plugins** (`android/offline/app/src/main/java/com/lexis/ai`): ModelGateway, LearningAudio (TTS + ≤60s recording), LearningReminder (one-shot inexact AlarmManager notifications), LearningFiles (system document import/export).
- Browser: theme in localStorage; optional static-only service worker generated by `web/scripts/build-offline-cache.mjs` (never caches keys or AI responses).

## Domain invariants (do not break)

- Preserve source/licence/version for all content. ECDICT 1000 words (`web/src/lib/ecdict-common.json`) are candidates, not authority-reviewed; see `docs/ECDICT_SOURCE.md` and `web/public/ECDICT-LICENSE.txt`. User review gates activation. Do not invent CEFR, examples, or etymologies.
- The tap-to-translate dictionary (`web/src/lib/ecdict-lookup.json`, rebuilt by `web/scripts/build-lookup-dictionary.py`, see `docs/ECDICT_LOOKUP.md`) comes from the same pinned ECDICT CSV and is equally unverified. A looked-up word enters the catalog as an unreviewed candidate; the word agent may write it up and activate it.
- Retrieval, reconstruction, delayed checks (1/7/30-day), and rubric self-reports must remain distinct event types.
- Target-word presence in a collocation is `unknown`, not correct. Hint-assisted recall does not count as unassisted success.
- Words chosen by the word agent are the one exception to user review (owner's decision, 2026-12-21): `ai-vocabulary.ts` lets the model propose, `word-screening.ts` filters on the device by dictionary, library, frequency band and confusable words, meanings must match ECDICT senses, and the words then enter learning directly. They carry `reviewed_by: 'agent'` and `quality_status: 'unverified'`; never present them as checked by a person. The agent may also take over untouched ECDICT candidates (looked-up words first). Other imported packs and candidates the user edited still need the user's review.
- Other AI output is always a candidate: it never writes grades, `due`, or reviewed vocabulary. Structured-feedback quote validation does not prove facts.

## Commits

Do not commit SDK/JDK, generated assets/build/APK, `local.properties`, keys, recordings, or `.test-artifacts`. Restore generated `tsconfig.tsbuildinfo` noise before committing. Do commit source, docs, tests, and pinned content/licence files.
