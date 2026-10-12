# Lexis handoff

Read docs/LEARNING_AGENTS.md for actual planner/author/generation contracts and context reading UI. Legacy routing configs upgrade new agents to main; never delete old mappings.

Current source targets 0.6.0-learning-workflow / versionCode 7. Read docs/ARCHITECTURE.md and docs/FEATURE_ACCEPTANCE.md; the research proposal is not fully implemented.

Web: npm ci --prefix web; npm run lint --prefix web (30 runtime + 9 model + 3 learning-agent tests); npm run build --prefix web; npm run test:browser --prefix web; npm run test:mobile --prefix web.
Android: JDK21 + SDK36, npm run build:android --prefix web. Use tracked android/offline; do not cap sync historical web/android.
Tests only on dedicated emulator: test:android, test:android:models, test:android:audio; node web/tests/android-reminder.test.mjs. Model test replaces/clears model configs; audio test records emulator audio. Never run these against a user's real phone.

UI uses local api.ts/runtime, no FastAPI dependency. IndexedDB name lexis-offline-v1, version 2, learning/state schema 1 projection and events journal in same transaction. Extension includes profile, catalog, practice events/audio, personal hooks, readings, tutor candidates. Backup replacement clears/rebuilds both stores; manual merge has explicit progress policy. Retain restore epoch protection.

ModelGateway seals keys with Keystore AES-GCM. LearningAudio is native TTS/recording, LearningReminder one-shot notifications, LearningFiles system documents. No built-in LLM. Browser theme localStorage, optional static-only service worker; browser model keys are session-only.

Preserve source/licence/version for content. ECDICT 1000 words are candidates, not authority-reviewed; see ECDICT_SOURCE.md and bundled MIT notice. User review gates activation. Do not invent CEFR, examples, etymologies.

Retrieval, reconstruction, delayed checks, and rubric self-reports must remain distinct. Target-word presence is unknown, not collocation correctness. Hint-assisted recall doesn't count as unassisted success. AI never writes grades/due; structured feedback quote validation does not prove facts.

Do not commit SDK/JDK, generated assets/build/APK, local.properties, keys, recordings or .test-artifacts. Restore generated tsconfig.tsbuildinfo noise. Commit source, docs, tests and pinned content/license.
