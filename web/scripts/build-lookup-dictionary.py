"""Builds the offline tap-to-translate dictionary from the pinned ECDICT CSV.

Input:  .test-artifacts/ecdict.csv + ecdict-version.txt (same pinned files as build-content-pack.py).
Output: web/src/lib/ecdict-lookup.json and docs/ECDICT_LOOKUP.md.

Entries are kept as two tab-separated text blobs instead of a JSON object so the
TypeScript checker sees two strings, not a 58k-key literal type.
"""
import csv, hashlib, json, pathlib, re, sys

root = pathlib.Path(__file__).resolve().parents[2]
artifacts = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / '.test-artifacts'
source = artifacts / 'ecdict.csv'
version = (artifacts / 'ecdict-version.txt').read_text(encoding='utf-8-sig').strip()
TOKEN = re.compile(r"[A-Za-z]+(?:[-'][A-Za-z]+)*")
LIMIT = 160


def shorten(translation: str) -> str:
    """Whole sense lines up to LIMIT characters; never rewrites a line."""
    lines = [line.strip().replace('\t', ' ') for line in translation.replace('\r', '').split('\n') if line.strip()]
    kept, used = [], 0
    for line in lines:
        if kept and used + len(line) > LIMIT:
            break
        kept.append(line if len(line) <= LIMIT else line[:LIMIT] + '…')
        used += len(kept[-1])
    return '\n'.join(kept)


def rank(row) -> int:
    values = [int(row[key] or 0) for key in ('frq', 'bnc')]
    values = [value for value in values if value > 0]
    return min(values) if values else 10 ** 9


entries, ranks, exchanges = {}, {}, []
with source.open(encoding='utf-8-sig', newline='') as file:
    for row in csv.DictReader(file):
        word = row['word']
        if not TOKEN.fullmatch(word) or len(word) > 40 or not row['translation'].strip():
            continue
        if row['exchange']:
            exchanges.append((word, row['exchange']))
        if rank(row) == 10 ** 9 and not (row['tag'] or row['collins'] or row['oxford']):
            continue
        entries[word] = (row['phonetic'].replace('\t', ' ').strip(), shorten(row['translation']))
        ranks[word] = rank(row)

# Inflected form -> lemma, taken only from upstream `exchange` data.
forms = {}


def link(form: str, lemma: str) -> None:
    if not TOKEN.fullmatch(form) or form == lemma or lemma not in entries:
        return
    key = form.lower()
    if key == lemma.lower():
        return
    if key not in forms or ranks[lemma] < ranks[forms[key]]:
        forms[key] = lemma


for word, exchange in exchanges:
    for part in exchange.split('/'):
        kind, _, value = part.partition(':')
        if not value:
            continue
        if kind == '0':
            link(word, value)
        elif kind in 'pdi3rts' and word in entries:
            link(value, word)

pack = {
    'format': 'lexis.lookup-dictionary.v1',
    'name': 'ECDICT 查词词典（未逐条审核）',
    'source_url': 'https://github.com/skywind3000/ECDICT/tree/' + version,
    'license': 'MIT; upstream assembled dictionary, individual entries not independently verified',
    'version': version,
    'count': len(entries),
    # Fourth column: upstream frequency rank, empty when upstream has none.
    'entries': '\n'.join('\t'.join((word, phonetic, text, str(ranks[word]) if ranks[word] < 10 ** 9 else '')) for word, (phonetic, text) in sorted(entries.items())),
    'forms': '\n'.join(form + '\t' + lemma for form, lemma in sorted(forms.items())),
}
output = root / 'web/src/lib/ecdict-lookup.json'
output.write_text(json.dumps(pack, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
(root / 'docs/ECDICT_LOOKUP.md').write_text(
    '# ECDICT lookup dictionary\n\n'
    'Source commit: ' + version + '\n\n'
    'CSV SHA256: ' + hashlib.sha256(source.read_bytes()).hexdigest() + '\n\n'
    'Used for tap-to-translate and for screening words an AI model proposes. ' + str(len(entries)) + ' single-token headwords that carry an upstream frq or bnc rank, '
    'an exam tag, or a Collins/Oxford mark, plus ' + str(len(forms)) + ' inflected-form links taken from the upstream `exchange` field. '
    'Phonetic and translation are copied; a translation is cut at whole sense lines once it passes ' + str(LIMIT) + ' characters and is never reworded. '
    'Each entry keeps the better of the upstream frq and bnc ranks, or none. '
    'No examples, CEFR levels or etymologies are added. Upstream aggregates several sources, so entries are not individually verified '
    'and the app labels them that way. A looked-up word enters the learning library only as an unreviewed candidate. '
    'LICENSE: web/public/ECDICT-LICENSE.txt. '
    'Rebuild: put the pinned ecdict.csv and ecdict-version.txt in .test-artifacts, then run python web/scripts/build-lookup-dictionary.py '
    '(an optional argument names another folder holding those two files).\n', encoding='utf-8')
print('Created', len(entries), 'entries and', len(forms), 'forms; bytes', output.stat().st_size)
