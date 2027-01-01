"""Fetches the recorded instruments the scores use into samples/ here. usage: python promo/music/fetch.py
VSCO 2 Community Edition (Versilian Studios, CC0 1.0), about 650 MB, https://github.com/sgossner/VSCO-2-CE
Only the second film's score (score2.py) needs them. The list of files is pinned to one state of the repository, and every file is checked against its git hash."""
import hashlib, json, os, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

NAME, TREE = 'sgossner/VSCO-2-CE', '440300901dfe9275fd84e0b7763af1f8443ae62e'
WANT = ['LICENSE', 'Keys/Upright Piano', 'Strings/Harp', 'Strings/Solo Contrabass/SusVib', 'Strings/Viola Section/susvib',
        'Strings/Solo Violin/Arco Vib', 'Strings/Solo Violin/Pizz', 'Strings/Solo Violin/spic', 'Strings/Violin Section/susVib', 'Strings/Violin Section/Spic',
        'Strings/Cello Section/susvib', 'Strings/Cello Section/pizzT', 'Strings/Cello Section/spic']
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'samples')


def load(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'generic-client'}), timeout=120).read()


def right(data, blob):
    return hashlib.sha1(b'blob %d\0' % len(data) + data).hexdigest() == blob['sha']


def wanted(tree):
    return [b for b in tree if b['type'] == 'blob' and any(b['path'].startswith(w) for w in WANT)]


def get(blob):
    path = os.path.join(OUT, *blob['path'].split('/'))
    if os.path.exists(path):
        with open(path, 'rb') as f:
            if right(f.read(), blob): return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for _ in range(5):
        try: data = load('https://raw.githubusercontent.com/' + NAME + '/master/' + urllib.parse.quote(blob['path']))
        except OSError: continue
        if right(data, blob):
            with open(path, 'wb') as f: f.write(data)
            return
    raise RuntimeError('could not fetch ' + blob['path'])


if __name__ == '__main__':
    files = wanted(json.loads(load(f'https://api.github.com/repos/{NAME}/git/trees/{TREE}?recursive=1'))['tree'])
    print(len(files), 'files,', round(sum(b['size'] for b in files) / 1e6), 'MB', flush=True)
    with ThreadPoolExecutor(8) as pool: list(pool.map(get, files))
    print('done')
