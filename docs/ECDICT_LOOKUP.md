# ECDICT lookup dictionary

Source commit: bc015ed2e24a7abef49fc6dbbb7fe32c1dadaf8b

CSV SHA256: 1a6947e04785db63613a92e14903cdae7954f7e84860b10e68e5c7cbb3f9c3cf

Used for tap-to-translate and for screening words an AI model proposes. 58226 single-token headwords that carry an upstream frq or bnc rank, an exam tag, or a Collins/Oxford mark, plus 39313 inflected-form links taken from the upstream `exchange` field. Phonetic and translation are copied; a translation is cut at whole sense lines once it passes 160 characters and is never reworded. Each entry keeps the better of the upstream frq and bnc ranks, or none. No examples, CEFR levels or etymologies are added. Upstream aggregates several sources, so entries are not individually verified and the app labels them that way. A looked-up word enters the learning library only as an unreviewed candidate. LICENSE: web/public/ECDICT-LICENSE.txt. Rebuild: put the pinned ecdict.csv and ecdict-version.txt in .test-artifacts, then run python web/scripts/build-lookup-dictionary.py (an optional argument names another folder holding those two files).
