"""listen.py - ears for people and agents who cannot hear: it measures a mix and draws it.

Command line (always with -I, from any other folder):
    python -I <music>/listen.py mix.wav                      everything below as text
    python -I <music>/listen.py mix.wav --png out/mix        also out/mix_spec.png, out/mix_roll.png, out/mix_level.png
    options: --from 10 --to 25 (seconds)

In a script (x is a float array [samples, 2] at 48 kHz, as render() returns it, or load('mix.wav')):
    report(x)                    prints all of it and returns a dict
    loudness(x)                  integrated, range, short_max, momentary_max (LUFS) and the curves short / momentary with times
    true_peak(x)                 dBTP, 4 x oversampled
    bands(x)                     dB of each band against the whole; stereo(x) balance, correlation, loss when played in mono
    onsets(x)                    seconds at which something starts
    pitch(x, key=None)           (key, cents) of ONE sounding note; give the expected key (midi number) for short or noisy notes
    clicks(x)                    [(second, how many times above its surroundings)], isolated jumps only, hammer and bow attacks are not listed
    dynamics(x)                  loudness per second, handy against a storyboard
    heard(x, parts)              how clearly each written note stands out of the mix, in dB over the neighbouring semitones
    spectrogram(x, 'a.png')      log frequency picture;  pianoroll(parts, 'b.png', x) the written notes as boxes over what really sounds
    levels(x, 'c.png')           momentary and short-term loudness over time
"""
import sys, os, site
sys.path += [site.getusersitepackages(), os.path.dirname(os.path.abspath(__file__))]
import numpy as np
from numpy.fft import rfft, irfft, rfftfreq
from PIL import Image, ImageDraw
from sampleprep import read_wav, resample, k_weight, db, box, env, measure_pitch, fast_len, clicks
SR = 48000
NAMES = 'C C# D Eb E F F# G Ab A Bb B'.split()
def name(k): return NAMES[int(round(k)) % 12] + str(int(round(k)) // 12 - 1)

def load(path):
    x, sr = read_wav(path); x = np.repeat(x, 2, 1) if x.shape[1] == 1 else x[:, :2]
    return x if sr == SR else resample(x, SR / sr)
def _st(x):
    x = np.asarray(x, float); return np.c_[x, x] if x.ndim == 1 else x

# ---------------------------------------------------------------- level
def loudness(x):
    x = _st(x); y = k_weight(np.vstack([x, np.zeros((SR // 10, 2))])); e = env(y, SR // 10); n = len(e); c = np.r_[0, np.cumsum(e)]
    m = (c[4:] - c[:-4]) / 4 if n >= 4 else np.array([e.mean()]); s = (c[30:] - c[:-30]) / 30 if n >= 30 else np.array([e.mean()])
    lk = lambda p: -0.691 + db(p)
    g = m[lk(m) > -70]; I = -np.inf
    if len(g): g = g[lk(g) > lk(g.mean()) - 10]; I = float(lk(g.mean()))
    q = s[lk(s) > -70]; q = q[lk(q) > lk(q.mean()) - 20] if len(q) else q; lr = float(np.percentile(lk(q), 95) - np.percentile(lk(q), 10)) if len(q) > 5 else 0.
    return dict(integrated=I, range=lr, short_max=float(lk(s.max())), momentary_max=float(lk(m.max())), momentary=lk(m), t_momentary=np.arange(len(m)) * .1 + .2, short=lk(s), t_short=np.arange(len(s)) * .1 + 1.5)

def true_peak(x, block=SR * 8):
    x = _st(x); p = 0.
    for i in range(0, len(x), block):
        s = x[max(0, i - 256):i + block + 256]; n = fast_len(len(s) + 512); X = rfft(s, n, axis=0); Y = np.zeros((2 * n + 1, 2), complex); Y[:len(X)] = X; p = max(p, abs(irfft(Y, 4 * n, axis=0)).max() * 4)
    return float(20 * np.log10(p + 1e-12))

BANDS = (('sub', 20, 60), ('bass', 60, 200), ('warmth', 200, 500), ('body', 500, 1200), ('voice', 1200, 3000), ('presence', 3000, 6000), ('air', 6000, 16000))
def bands(x):
    x = _st(x); n = fast_len(len(x)); P = (abs(rfft(x, n, axis=0))**2).sum(1); f = rfftfreq(n, 1/SR); tot = P[(f > 20) & (f < 16000)].sum() + 1e-30
    return {nm: round(float(db(P[(f >= a) & (f < b)].sum() / tot)), 1) for nm, a, b in BANDS}
def stereo(x):
    x = _st(x); l, r = (x**2).sum(0) + 1e-20; m = ((x.sum(1) / 2)**2).sum()
    return dict(balance_db=round(float(db(l / r)), 2), correlation=round(float((x[:, 0] * x[:, 1]).sum() / np.sqrt(l * r)), 3), mono_loss_db=round(float(db(m / ((l + r) / 2))), 2))
def dynamics(x):
    e = env(k_weight(_st(x)), SR); return np.round(-0.691 + db(e), 1)

# ---------------------------------------------------------------- events
def _stft(m, W, H):
    w = np.hanning(W); F = np.lib.stride_tricks.sliding_window_view(np.pad(m, W // 2), W)[::H]; return np.array([abs(rfft(f * w))**2 for f in F])
def onsets(x, sens=1.):
    m = _st(x).mean(1); H = 480; S = _stft(m, 2048, H); f = rfftfreq(2048, 1/SR); ed = np.r_[0, 60 * 2**(np.arange(0, 33) / 4.)]; B = np.array([S[:, (f >= a) & (f < b)].sum(1) if ((f >= a) & (f < b)).any() else np.zeros(len(S)) for a, b in zip(ed[:-1], ed[1:])]).T
    L = db(B + B.max() * 1e-6); d = np.maximum(L[3:] - L[:-3], 0).mean(1); d = np.r_[0, 0, 0, d]; ref = np.array([np.median(d[max(0, i-40):i+40]) for i in range(len(d))]); z = d - ref; out = []
    for i in range(2, len(z) - 2):
        if z[i] > 1.1 / sens and z[i] == z[max(0, i-6):i+7].max() and (not out or i * .01 - out[-1] > .06): out.append(i * .01)
    return [round(t - .01, 2) for t in out]

def pitch(x, key=None):
    x = _st(x); L = db(env(x, 480)); a = int(np.argmax(L > L.max() - 25)); b = np.where(L > L.max() - 30)[0][-1]; s = x[(a + 4) * 480:max((b - 3) * 480, (a + 24) * 480)]
    m, sure = measure_pitch(s, SR, near=None if key is None else int(round(key))); k = int(round(m)) if key is None else key; return k, round(float(100 * (m - k)), 1)

def salience(x, t0=0., t1=None, hop=.05, lo=24, hi=108):
    """energy per semitone and time step: [steps, keys], dB. Window length follows the register."""
    m = _st(x).mean(1); keys = np.arange(lo, hi + 1); n = int(np.ceil(len(m) / SR / hop)); out = np.zeros((n, len(keys)))
    for W, a, b in ((32768, 0, 55), (16384, 55, 76), (6144, 76, 200)):
        s = (keys >= a) & (keys < b); w = np.hanning(W); p = np.pad(m, W // 2); f = 440 * 2**((keys[s] - 69) / 12); N = W * 2
        for i in range(n):
            c = int(i * hop * SR); P = abs(rfft(p[c:c + W] * w, N))**2 if c + W <= len(p) else np.zeros(N // 2 + 1)
            out[i, s] = [P[int(g * 2**(-.4/12) * N / SR):int(g * 2**(.4/12) * N / SR) + 2].max() for g in f]
        out[:, s] /= w.sum()**2
    return keys, db(out)

def heard(x, parts, worst=12):
    """for each written note: dB of its first three partials over the semitones next to them, just after it starts and in its middle"""
    keys, S = salience(x); rows = []
    for p in parts:
        for n in p.notes:
            v = []
            for u in (.12, min(.5 * n['dur'], .8)):
                i = min(int((n['t'] + u) / .05), len(S) - 1); g = []
                for o in (0, 12, 19):
                    j = int(round(n['key'])) - keys[0] + o
                    if 1 <= j < len(keys) - 1: g.append(S[i, j] - (S[i, j-1] + S[i, j+1]) / 2)
                v.append(max(g) if g else 0)
            rows.append((round(float(max(v)), 1), p.name, round(n['t'], 2), name(n['key'])))
    rows.sort(); return dict(median=round(float(np.median([r[0] for r in rows])), 1), weakest=rows[:worst]) if rows else {}

# ---------------------------------------------------------------- pictures
_CM = np.array([[0, 0, 4], [28, 16, 68], [79, 18, 123], [129, 37, 129], [181, 54, 122], [229, 80, 100], [251, 135, 97], [254, 194, 135], [252, 253, 191]], float)
def _color(v): v = np.clip(v, 0, 1) * 8; i = np.minimum(v.astype(int), 7); return (_CM[i] * (1 - v + i)[..., None] + _CM[i+1] * (v - i)[..., None]).astype(np.uint8)
def _frame(img, T, t0, left=46, bottom=18):
    h, w = img.shape[:2]; im = Image.new('RGB', (w + left, h + bottom), '#111'); im.paste(Image.fromarray(img), (left, 0)); d = ImageDraw.Draw(im); st = next(s for s in (.1, .25, .5, 1, 2, 5, 10, 30) if T / s <= 26)
    for k in range(int(np.ceil(t0 / st)), int((t0 + T) / st) + 1): X = left + (k * st - t0) / T * w; d.line([X, h, X, h + 4], fill='#fff'); d.text((X + 2, h + 4), '%g' % (k * st), fill='#ddd')
    return im, d, left
def spectrogram(x, path, t0=0., t1=None, lo=30., hi=18000., rng=85., size=(1500, 760)):
    x = _st(x); t1 = t1 or len(x) / SR; m = x[int(t0 * SR):int(t1 * SR)]; T = len(m) / SR; w, h = size; H = max(64, len(m) // w); f = np.exp(np.linspace(np.log(hi), np.log(lo), h)); out = np.zeros((h, w)); lf = np.log2(f)
    for W, a, b in ((16384, 0, 300), (6144, 300, 1500), (2048, 1500, 1e9)):       # long windows below, short ones above, faded into each other over an octave
        g = np.clip((lf - np.log2(max(a, 1))) + .5, 0, 1) * np.clip(np.log2(b) - lf + .5, 0, 1); s = g > 0
        if not s.any(): continue
        win = np.hanning(W); p = np.pad(m, ((W // 2, W), (0, 0))); q = f[s] * W / SR; i = q.astype(int); fr = (q - i)[:, None]
        for c in range(0, w, 100):
            F = np.array([p[int((k + .5) * len(m) / w):][:W] for k in range(c, min(c + 100, w))]); P = (abs(rfft(F * win[None, :, None], axis=1))**2).sum(2).T / win.sum()**2; out[s, c:c + F.shape[0]] += g[s][:, None] * np.maximum(db(P[i] * (1 - fr) + P[np.minimum(i + 1, len(P) - 1)] * fr), -200)
    out += 4 * np.log2(np.maximum(f, 100) / 100)[:, None] * .5; top = np.percentile(out, 99.95); im, d, L = _frame(_color((out - top + rng) / rng), T, t0)
    for g in (50, 100, 200, 440, 1000, 2000, 5000, 10000): y = np.log(hi / g) / np.log(hi / lo) * h; d.line([L - 5, y, L, y], fill='#fff'); d.text((4, y - 6), str(g), fill='#ddd')
    im.save(path)
_PC = ('#4cc9f0', '#ffd166', '#06d6a0', '#ff6b6b', '#c77dff', '#f8961e', '#90be6d', '#ffffff')
def pianoroll(parts, path, x=None, t0=0., t1=None, size=(1500, 900)):
    """boxes: the written notes, one colour per part, strength of the line = dyn. Glow behind them: energy that really sounds at that semitone."""
    parts = parts or []; ns = [n for p in parts for n in p.notes]; T1 = t1 or (len(x) / SR if x is not None else max(n['t'] + n['dur'] for n in ns) + 1); lo = int(min([n['key'] for n in ns] + [40])) - 3; hi = int(max([n['key'] for n in ns] + [84])) + 13; w, h = size; ch = max(6, h // (hi - lo + 1)); h = ch * (hi - lo + 1)
    bg = np.zeros((h, w, 3), np.uint8)
    if x is not None:
        x = _st(x)[int(t0 * SR):int(T1 * SR)]; k, S = salience(x, lo=lo, hi=hi, hop=max(.03, (T1 - t0) / w)); top = np.percentile(S, 99.8); v = (S.T[::-1] - top + 60) / 60; c = np.minimum((np.arange(w) * v.shape[1] / w).astype(int), v.shape[1] - 1); bg = _color(np.repeat(v, ch, 0)[:, c] * .8)
    im, d, L = _frame(bg, T1 - t0, t0)
    for k in range(lo, hi + 1):
        y = (hi - k) * ch
        if k % 12 in (0, 4, 7): d.text((6, y + ch / 2 - 6), name(k), fill='#ddd')
        if k % 12 == 0: d.line([L, y + ch, L + w, y + ch], fill='#555')
    for i, p in enumerate(parts):
        c = _PC[i % len(_PC)]; d.text((L + 8 + 130 * i, 2), p.name, fill=c)
        for n in p.notes:
            a, b = [L + (t - t0) / (T1 - t0) * w for t in (n['t'], n['t'] + n['dur'])]; y = (hi - round(n['key'])) * ch
            if b > L and a < L + w: d.rectangle([max(a, L), y, min(b, L + w - 1), y + ch - 1], outline=c, width=1 + int(np.mean(n['dyn']) > .5))
    im.save(path)
def levels(x, path, size=(1500, 320)):
    l = loudness(x); w, h = size; T = len(_st(x)) / SR; im, d, L = _frame(np.full((h, w, 3), 20, np.uint8), T, 0.)
    Y = lambda v: np.clip(-np.asarray(v) - 5, 0, 45) / 45 * h
    for g in range(-10, -51, -10): d.line([L, Y(g), L + w, Y(g)], fill='#444'); d.text((8, Y(g) - 6), str(g), fill='#ddd')
    for t, v, c in ((l['t_momentary'], l['momentary'], '#4cc9f0'), (l['t_short'], l['short'], '#ffd166')):
        if len(v) > 1: d.line([(L + a / T * w, float(Y(b))) for a, b in zip(t, v)], fill=c, width=2)
    d.text((L + 8, 4), 'momentary 0.4 s (blue), short-term 3 s (yellow), LUFS', fill='#ddd'); im.save(path)

def report(x, parts=None, show=True):
    x = _st(x); l = loudness(x); r = dict(seconds=round(len(x) / SR, 2), integrated=round(l['integrated'], 2), range=round(l['range'], 1), short_max=round(l['short_max'], 1), momentary_max=round(l['momentary_max'], 1), true_peak=round(true_peak(x), 2), bands=bands(x), stereo=stereo(x), clicks=clicks(x)[:20], onsets=onsets(x), per_second=dynamics(x).tolist())
    if parts: r['heard'] = heard(x, parts)
    if show:
        for k, v in r.items(): print('%-14s %s' % (k, v))
    return r

if __name__ == '__main__':
    a = sys.argv[1:]; opt = {a[i]: a[i+1] for i in range(len(a) - 1) if a[i].startswith('--')}; x = load(a[0]); T = len(x) / SR; t0, t1 = float(opt.get('--from', 0)), float(opt.get('--to', T)); y = x[int(t0*SR):int(t1*SR)]; report(y)
    if '--png' in opt: spectrogram(x, opt['--png'] + '_spec.png', t0, t1); pianoroll(None, opt['--png'] + '_roll.png', x, t0, t1); levels(y, opt['--png'] + '_level.png'); print('pictures', opt['--png'] + '_*.png')
