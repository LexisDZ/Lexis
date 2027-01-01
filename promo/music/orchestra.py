"""orchestra.py - a small chamber orchestra made of recorded samples (VSCO 2 CE, CC0). numpy only, 48 kHz stereo, times in seconds.

    import sys, site; sys.path += [site.getusersitepackages(), r'<this folder>']        (run scripts with python -I)
    from orchestra import Part, render, write_wav
    A complete piece to start from: example.py.  To measure and draw the result: listen.py.

Part(instrument, name=None, pan=None, dist=None, gain=0, pedal=None, expr=None, human=1, art=None, tone=0)
    instrument   range (midi)  art (first = default)      what it is
    'piano'      21..108       hit                        upright piano, 3 layers, soft and dark by nature
    'violin'     55..98        arco spic pizz             one player, 2 layers (pizz has no C6, C#6)
    'violins'    55..88        arco spic                  section
    'violas'     48..88        arco                       section
    'cello'      36..79        arco spic pizz             arco: section brought close to one player; spic, pizz: as recorded
    'celli'      36..79        arco                       the same section as recorded
    'bass'       28..61        arco                       one player
    'harp'       26..103       pluck                      rings on by itself
    name   seeds the human variation: give two parts of one instrument different names
    pan -1..1, dist 2..15 metres (default: a usual seating), gain dB, human 0..2 (timing, level and tuning variation, same every run)
    pedal  piano only: [0, 4, 8, 16] = down at 0, changed at 4 and 8, up at 16
    tone   -1 veiled .. 1 bright, on top of what dyn does by itself
    expr   [(second, dyn change), ...] a curve added to dyn while notes sound, for hairpins over whole phrases (arco only)
part.note(t, dur, pitch, dyn=.5, art=None, legato=False, slide=0, ring=None)
    pitch  as it sounds: 'A4', 'F#3', 'Bb5', a midi number (60 = C4 = middle C; decimals allowed), or several: 'C3 G3 E4' or [48, 55, 64]
    dyn    0..1: .15 ppp .25 pp .37 p .5 mp .62 mf .77 f .9 ff (.1 = 3 dB). Arco also takes a shape spread over the note:
           [.3, .6] crescendo, [.3, .65, .35] messa di voce, [(0, .3), (.8, .7), (1, .4)] with places 0..1
    legato arco: joined to the note before it in this part, without a new bow stroke; the two must touch (gap under .2 s) and differ in pitch
    slide  arco, with legato: seconds of audible glide into this note (.05 discreet, .15 romantic)
    ring   piano: seconds the note goes on after the key is let go, whatever the pedal does; harp/pizz/spic: False = damped after dur
part.line([(t, dur, pitch, dyn), ...], legato=True)     a melody in one breath; each tuple may end with a dict of note options
render(parts, seconds, lufs=-16, peak=-1.2, room=1, fade=1.5, raw=False) -> float array [samples, 2]
    room scales the hall (0 dry .. 1 normal .. 2 distant); raw=True skips loudness and limiter (for tests); prints one line of facts
write_wav(path, x, bits=24)

Notes are placed so that they SPEAK at t (slow bow attacks start a little earlier): leave .25 s before the first note, and
2.5 s after the last one for the hall. A note is loudest where dyn says so; the player adds only a faint swell of its own.
The same dyn is about equally loud on every instrument and key. A note out of range raises ValueError.
"""
import sys, os, site
sys.path += [site.getusersitepackages(), os.path.dirname(os.path.abspath(__file__))]
import numpy as np, json, struct, re, zlib, threading
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from numpy.fft import rfft, irfft, rfftfreq
import sampleprep as sp
from sampleprep import SR, CACHE, db, box, env, ramp, fast_len, k_response, k_weight

# ---------------------------------------------------------------- score
_N = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
def key(p):
    if not isinstance(p, str): return float(p)
    m = re.fullmatch(r'([A-Ga-g])([#b]*)(-?\d)', p.strip())
    if not m: raise ValueError('not a pitch: %r' % p)
    return float(12 * (int(m[3]) + 1) + _N[m[1].upper()] + m[2].count('#') - m[2].count('b'))
def _keys(p):
    if isinstance(p, str): return [key(q) for q in p.split()]
    return [key(q) for q in p] if isinstance(p, (list, tuple, np.ndarray)) else [key(p)]

#            pan   dist  width  level    default seating as the listener sees it; width of the recorded stereo picture that is kept
SEATS = {'piano': (-.06, 5.0, .75, 1.5), 'violin': (-.30, 4.2, .35, 0.), 'violins': (-.42, 6.0, .85, 0.), 'violas': (.16, 6.4, .85, -.5), 'cello': (.32, 4.6, .35, .5),
         'celli': (.38, 6.2, .8, 0.), 'bass': (.46, 6.8, .5, 0.), 'harp': (-.52, 6.4, .7, -2.)}
RANGE = {'piano': (21, 108), 'violin': (55, 98), 'violins': (55, 88), 'violas': (48, 88), 'cello': (36, 79), 'celli': (36, 79), 'bass': (28, 61), 'harp': (26, 103)}
SOLO = ('violin', 'cello', 'bass')
# lasting colour: the solo violin was recorded close and sharp, the upright with its lid shut
# {instrument: {key: [dB at 300, 600, 1200, 2400, 4800, 8500 Hz]}}, in between by interpolation
COLOR = {'violin': {62: [0, 0, 0, -2, -5, -6], 76: [0, 0, 0, -3, -7.5, -7], 84: [0, 0, 0, -3.5, -8, -8]}, 'piano': {60: [0, 0, 1, 3.5, 6, 4]},
         'cello': {40: [0, .5, 2.5, 4.5, 6, 4], 52: [0, .5, 2, 3.5, 4.5, 3], 64: [0, 0, 0, 1, 1, 1]}, 'celli': {40: [0, .5, 2, 3.5, 4, 3], 60: [0, 0, 0, 0, 0, 0]}, 'bass': {36: [0, 1, 2.5, 4, 4, 2]}}

class Part:
    def __init__(self, instrument, name=None, pan=None, dist=None, gain=0., pedal=None, expr=None, human=1., art=None, tone=0.):
        if instrument not in SEATS: raise ValueError('instruments: ' + ', '.join(SEATS))
        self.instrument, self.name = instrument, name or instrument; s = SEATS[instrument]; self.pan = s[0] if pan is None else pan; self.dist = s[1] if dist is None else dist
        self.gain, self.pedal, self.expr, self.human = gain, sorted(pedal or []), sorted(expr or []), human; self.tone = float(tone); self.art = art or {'piano': 'hit', 'harp': 'pluck'}.get(instrument, 'arco'); self.notes = []
    def note(self, t, dur, pitch, dyn=.5, art=None, legato=False, slide=0., ring=None):
        art = art or self.art
        if self.instrument + '.' + art not in index(): raise ValueError('%s has no %r; it has %s' % (self.instrument, art, [k.split('.')[1] for k in index() if k.split('.')[0] == self.instrument]))
        can = playable(self.instrument, art); ks = _keys(pitch); prev = self.notes[-1]['group'] if self.notes else []; g = []
        for i, k in enumerate(ks):
            if round(k) not in can: raise ValueError('%s %s cannot play %s at %.2f s (it has %d..%d%s)' % (self.instrument, art, pitch, t, min(can), max(can), ''.join(' without %d' % q for q in range(min(can), max(can)) if q not in can)))
            n = dict(t=float(t), dur=max(.03, float(dur)), key=k, dyn=dyn, art=art, slide=float(slide), ring=ring, before=None, after=None, group=g, place=i, of=len(ks))
            if legato and art == 'arco' and prev:
                b = min((q for q in prev if q['after'] is None), key=lambda q: abs(q['key'] - k), default=None)
                if b is not None and b['art'] == 'arco' and abs(b['key'] - k) > .3 and -.6 < t - b['t'] - b['dur'] < .2 and t > b['t'] + .06: b['after'] = n; n['before'] = b
            g.append(n)
        self.notes += g; return self
    def line(self, notes, legato=True, **opts):
        for i, n in enumerate(notes):
            o = dict(opts); n = list(n)
            if isinstance(n[-1], dict): o.update(n.pop())
            o.setdefault('legato', legato and i > 0); self.note(*n, **o)
        return self

_IX, _LOCK = {}, threading.Lock()
def index():
    with _LOCK:
        if not _IX:
            p = os.path.join(CACHE, 'index.json')
            if not os.path.exists(p) or json.load(open(p)).get('version') != sp.VERSION: raise RuntimeError('sample cache missing: run  python -I "%s"' % os.path.join(sp.HERE, 'sampleprep.py'))
            _IX.update(json.load(open(p))['sets'])
    return _IX
@lru_cache(None)
def playable(inst, art):
    """keys with a recording at most 2 semitones away"""
    lo, hi = RANGE[inst]; return frozenset(k for k in range(lo, hi + 1) if any(abs(k - q['key']) <= 2 for q in index()[inst + '.' + art]['samples']))
@lru_cache(None)
def _load(i): return np.load(os.path.join(CACHE, i + '.npy'), mmap_mode='r')

def level(d): return 30. * (np.asarray(d, float) - 1)            # dyn -> dB: ff to pp is about 20 dB, as in a small room
def _curve(d, n):
    """the shape of dyn over a note as (places, values)"""
    if np.ndim(d) == 0: return np.array([0., 1.]), np.array([d, d], float)
    d = list(d)
    if np.ndim(d[0]) == 0: return (np.linspace(0, 1, len(d)), np.array(d, float)) if len(d) > 1 else (np.array([0., 1.]), np.array(d * 2, float))
    return np.array([q[0] for q in d], float), np.array([q[1] for q in d], float)

# ---------------------------------------------------------------- one note
def _eq(x, r, colors):
    """x played r times as long, once per color (dB at the six frequencies of sp.COLORS), all equally loud by K weighting"""
    n = len(x); pad = 1024; c = sp.SMOOTH[np.searchsorted(sp.SMOOTH, n + pad):][:400]; o = sp.SMOOTH[np.clip(np.searchsorted(sp.SMOOTH, c * r), 1, len(sp.SMOOTH) - 1)]
    ok = np.where(abs(o / c / r - 1) < 3e-5)[0]; Ni, No = (int(c[ok[0]]), int(o[ok[0]])) if len(ok) else (int(c[0]), 2 * int(round(c[0] * r / 2)))
    X = rfft(x, Ni, axis=0); m = min(len(X), No // 2 + 1); Y = np.zeros((No // 2 + 1, 2), complex); Y[:m] = X[:m]
    if No > Ni: Y[m-1] = 0
    f = np.arange(No // 2 + 1) * (SR / No); P = (abs(Y)**2).sum(1) * abs(k_response(np.maximum(f, 1)))**2; lf = np.log2(np.maximum(f, 1)); L = int(np.ceil(n * r)); out = []
    for c in colors:
        g = 10**(np.interp(lf, np.log2(sp.COLORS), c) / 20); g *= np.sqrt(P.sum() / ((P * g * g).sum() + 1e-30)); y = irfft(Y * g[:, None], No, axis=0)[:L] * (No / Ni); y[:24] *= ramp(24)[:, None]; m = min(480, L // 4); y[L - m:] *= ramp(m)[::-1][:, None]; out.append(y)      # the filter rings a hair over both ends
    return out

def _color(inst, S, s, k, d, tone):
    """dB in six bands: the instrument's lasting colour, this sample's own correction, and what dyn d adds to or takes from the layer it was recorded in"""
    st = sp.STEPS[S['layers']]; ri = np.array(S['rise'][int(np.clip(round(k), 0, 111))]); own = st[s['layer']]; e = [-9.] + st[1:-1] + [9.] if len(st) > 1 else [-9., 9.]
    def climb(a, b): return sum(ri[i] * max(0., min(b, e[i + 1]) - max(a, e[i])) for i in range(len(ri)))
    c = climb(own, d) if d > own else -climb(d, own); lo, hi = min(0., d - st[0]), max(0., d - st[-1]); c = c - .5 * (ri[0] * lo + ri[-1] * hi)      # beyond the outer layers it changes half as fast
    c = np.clip(c, -12, 9) + s['eq'] + tone * np.array([0, 0, 1.5, 3.5, 5.5, 6])
    if inst in COLOR: ks = sorted(COLOR[inst]); c = c + [np.interp(k, ks, [COLOR[inst][q][i] for q in ks]) for i in range(len(c))]
    return c

def _join(a, b_src, at, X, lag):
    """crossfade the end of a (X samples) into b_src around index `at`, shifted within +-lag so that the waves agree"""
    X = min(X, len(a)); at = max(lag, min(at, len(b_src) - X - lag - 1)); lag = min(lag, at); u = np.asarray(a[-X:]).sum(1); v = np.asarray(b_src[at - lag:at + lag + X], float).sum(1)
    n = fast_len(len(v) + X); c = irfft(np.conj(rfft(u, n)) * rfft(v, n), n)[:2 * lag + 1]; e = np.r_[0, np.cumsum(v * v)]; e = e[X:X + 2 * lag + 1] - e[:2 * lag + 1]; m = min(len(c), len(e)); rho = c[:m] / np.sqrt(e[:m] * (u @ u) + 1e-20)
    k = int(np.argmax(rho)); q = float(np.clip(rho[k], -.2, 1)); s = at - lag + k; w = ramp(X); f, g = np.cos(w * np.pi / 2), np.sin(w * np.pi / 2); z = 1 / np.sqrt(1 + 2 * q * f * g)
    return np.concatenate([a[:-X], a[-X:] * (f * z)[:, None] + b_src[s:s + X] * (g * z)[:, None]]), s + X

def _stream(x, segs, pos, need, rng, solo):
    """`need` samples of steady bowing from pos on: runs through the recording, jumps from clean stretch to clean stretch
    (never over a bow change) and so lasts as long as wanted"""
    S = [(int(a * SR), int(b * SR)) for a, b in segs]; i = next((k for k, (a, b) in enumerate(S) if pos < b - 2400), len(S) - 1); end = S[i][1]; out = np.asarray(x[pos:min(end, pos + need)], float); pos += len(out)
    while len(out) < need:
        X = min(int((.22 if solo else .45) * SR), len(out) // 2, (S[i][1] - S[i][0]) // 3); L = [k for k in range(len(S)) if k != i and S[k][1] - S[k][0] > 1.2 * SR] or [i]; long = max(L, key=lambda k: S[k][1] - S[k][0]); i = long if rng.random() < .6 else L[rng.integers(len(L))]
        a, b = S[i]; at = a + int(rng.uniform(.1, .25) * (b - a)); lag = min(int(.1 * SR), (b - a) // 6); out, pos = _join(out, x, at, X, lag); m = min(need - len(out), b - pos)
        if m <= 0 and b - pos <= 0: pos = a; continue
        if m > 0: out = np.concatenate([out, np.asarray(x[pos:pos + m], float)]); pos += m
    return out[:need]

def _glide(y, a, b, cents):
    """bend y smoothly by `cents` between samples a and b"""
    u = np.clip((np.arange(len(y)) - a) / max(1, b - a), 0, 1); return sp.warp(y, cents * u * u * (3 - 2 * u))

def _pick(S, layer, k, n, rng, rr):
    """the sample for key k: nearest pitch within 2 semitones in the wanted layer (or the next louder one); repeated notes take turns"""
    for l in [layer] + [q for q in range(layer + 1, S['layers'])] + list(range(layer - 1, -1, -1)):
        c = [s for s in S['samples'] if s['layer'] == l and abs(s['key'] - round(k)) <= 2]
        if c: break
    else: raise ValueError('no sample within 2 semitones of %s' % k)
    c.sort(key=lambda s: (abs(s['key'] - k), s['rr'])); near = [s for s in c if abs(abs(s['key'] - k) - abs(c[0]['key'] - k)) < .6]
    pool = near if len(near) > 1 else c[:2] if S['kind'] != 'struck' else c[:1]
    return pool[rr % len(pool)] if rr else c[0]

def _voice(part, n, rr, off, seed):
    """-> (first sample, stereo array) of one note, dry and in place in time"""
    inst = part.instrument; S = index()[inst + '.' + n['art']]; solo = inst in SOLO; k = n['key']; H = part.human
    rng = np.random.default_rng([seed, zlib.crc32(part.name.encode()), int(n['t'] * 1000), int(k * 10)]); gs = lambda s: float(np.clip(rng.normal(0, s), -2 * s, 2 * s)) * H
    pl, dv = _curve(n['dyn'], n); dv = np.clip(dv + gs(.014), .02, 1.05); dur = n['dur']; arco = S['kind'] == 'arco'
    t = n['t'] + gs(.004 if S['kind'] == 'struck' else .006 if not arco else .007 if n['before'] is None else .005)
    if n['of'] > 1: t += (n['place'] - (n['of'] - 1) / 2) * (.004 if S['kind'] == 'struck' else .016 if S['kind'] == 'pluck' else .003) * H   # chords are never quite together
    f0 = 440 * 2**((k - 69) / 12); base = SEATS[inst][3] + part.gain; u = np.linspace(0, 1, 65); d = np.interp(u, pl, dv)
    if arco and part.expr: d = np.clip(d + np.interp(n['t'] + u * dur, [e[0] for e in part.expr], [e[1] for e in part.expr]), .02, 1.05)
    if arco and dur > .5 and np.ndim(n['dyn']) == 0: d = d + H * (.028 * np.sin(np.pi * u) - .012 * u) * min(1, dur / 1.5)
    mean = float(d.mean()); steps = sp.STEPS[S['layers']]; layer = int(np.argmin([abs(mean - s) for s in steps])); s = _pick(S, layer, k, n, rng, rr); x = _load(s['id']);
    r = 2**((s['key'] - k - gs(.03 if solo and arco else .012 if arco else 0)) / 12)                                      # length factor; players are a few cents apart
    color = lambda q: _color(inst, S, s, k, float(q), part.tone); g0 = 10**((s['gain'] + base) / 20)
    if not arco:
        q = float(d[0]); hit = s['hit'] * r; end = None if off is None else off - t + hit; tail = {'struck': 1.4, 'pluck': .5, 'short': .3}[S['kind']]
        need = len(x) if end is None else min(len(x), int((end + tail) / r * SR) + 64); y = np.asarray(x[:need], float)
        if need < len(x): m = min(960, need); y[-m:] *= ramp(m)[::-1][:, None]
        y = _eq(y, r, [color(q)])[0] * g0 * 10**(level(q) / 20)
        if end is not None:                                       # damper: the string stops quickly, its low end a little later
            a = np.arange(len(y)) / SR - end; T = .06 + .10 * np.clip((62 - k) / 36, 0, 1); e = np.where(a > 0, .86 * np.exp(-np.maximum(a, 0) / T) + .14 * np.exp(-np.maximum(a, 0) / (3.2 * T)), 1.); y *= e[:, None]
        return int(round((t - hit) * SR)), y
    # bowed
    bef, aft = n['before'], n['after']; X = .075 if solo else .12; join = min(X, .5 * dur, .5 * bef['dur']) if bef else 0
    if aft: X2 = min(X, .5 * dur, .5 * aft['dur']); T_end = aft['t'] + X2 / 2
    else: X2 = 0; T_end = t + dur
    if bef: lead = join / 2; att = join
    else: att = float(np.interp(mean, [.15, .35, .6, .85], [.22, .14, .07, .035])) * (1 if solo else 1.25) * min(1, dur / .5 + .15); lead = min(.16, s['hit'] * r + att * .42)
    out = int((T_end - t + lead) * SR); src = int(out / r) + 8; bend = 0.
    if aft and aft['slide'] > 0: bend = float(np.clip(100 * (aft['key'] - k), -700, 700)); sl = min(aft['slide'], .6 * dur); src += int(max(0., 2**(bend / 1200) - 1) * (sl + X2) * SR) + 480
    if bef:
        segs = [q for q in s['segs'] if q[1] - q[0] > src / SR + .05] or [max(s['segs'], key=lambda q: q[1] - q[0])]; a, b = segs[rng.integers(len(segs))]; pos = int((a + rng.uniform(0, max(0, b - a - src / SR - .05))) * SR)
    else: pos = 0
    y = _stream(x, s['segs'], pos, src, rng, solo); held = len(y)
    if bend: b = (out - .4 * X2 * SR) / r; y = _glide(y, b - sl * SR / r, b, bend)
    if not aft and held > 1200:                                  # let go: the bow leaves the string where the player left it
        y, p = _join(y, x, int(s['off'] * SR) - 1200, min(2400, held // 2), min(int(1.2 * SR / f0) + 40, 1500)); rest = np.asarray(x[p:], float); y = np.concatenate([y, rest])
    lo, hi = float(d.min()), float(d.max()); z = _eq(y, r, [color(lo)] + ([color(hi)] if hi - lo > .03 else [])); N = len(z[0]); tt = np.arange(N) / SR - lead; dd = np.interp(np.clip(tt / max(dur, 1e-3), 0, 1), u, d)
    if len(z) > 1: w = ((dd - lo) / (hi - lo))[:, None]; y = z[0] * (1 - w) + z[1] * w
    else: y = z[0]
    drift = np.interp(tt, np.arange(-.5, tt[-1] + 1.2, .6), rng.normal(0, .35 * H, len(np.arange(-.5, tt[-1] + 1.2, .6)))); g = g0 * 10**((level(dd) + drift) / 20)
    if not aft and N > out + 4800:                               # some players let the bow die away for half a second: bring every ending to the same length
        e = db(box(env(y[max(0, out - 1200):], 240), 5)); low = np.where(e < e[:6].max() - 10)[0]; T = max(.02, (low[0] if len(low) else len(e)) * .005 - .025); want = .16 if solo else .24
        if T > want: g *= 10**(-10 * (1 / want - 1 / T) * np.maximum(np.arange(N) - out, 0) / SR / 20)
    m = min(N, int(att * SR))
    if m > 1: g[:m] *= np.sin(ramp(m) * np.pi / 2) if bef else ramp(m)**.8
    if aft: m = min(N, int(X2 * SR)); e = min(N, out); g[e - m:e] *= np.cos(ramp(m) * np.pi / 2); g[e:] = 0; y = y[:e]; g = g[:e]
    y = y * g[:, None]
    if not bef:                                                   # speak on time: the moment the note has reached half its strength belongs to t
        e = db(box(env(y[:int((lead + 1) * SR)], 240), 3)); w = e[int((lead + .06) / .005):int((lead + min(.9, max(.12, dur))) / .005)]
        if len(w) > 4: lead = float(np.clip(int(np.argmax(e > np.median(w) - 6)) * .005 + .002, 0, .3))
    return int(round((t - lead) * SR)), y

def _offs(part):
    """when each struck or plucked string is stopped (None = never)"""
    ped = part.pedal; res = {}; ns = sorted(part.notes, key=lambda n: n['t']); nxt = {}
    for n in reversed(ns):
        kind = index()[part.instrument + '.' + n['art']]['kind']
        if kind == 'arco': continue
        e = n['t'] + n['dur']; k = int(round(n['key'])); o = None
        if kind == 'struck':
            if len(ped) > 1:
                for a, b, first in zip(ped[:-1], ped[1:], [1] + [0] * len(ped)):
                    if a + (0 if first else .13) <= e < b + .03: e = b + .03; break
            if n['ring'] is not None and n['ring'] is not False: e = max(e, n['t'] + n['dur'] + float(n['ring']))
            o = None if k >= 90 else e
        elif n['ring'] is False: o = e
        again = nxt.get(k); 
        if again is not None and kind != 'short': o = again if o is None else min(o, again)
        nxt[k] = n['t']; res[id(n)] = o
    return res

# ---------------------------------------------------------------- the hall
@lru_cache(None)
def _hall_tail(seconds=3.2):
    """late field: noise whose bands die away one by one: warm below, soft above. RT60 in seconds per band."""
    rng = np.random.default_rng(11); n = int(seconds * SR); N = fast_len(n * 2); f = rfftfreq(N, 1/SR); t = np.arange(n) / SR; out = np.zeros((n, 2))
    c = np.array([31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]); rt = np.array([2.0, 2.2, 2.35, 2.3, 2.2, 2.05, 1.8, 1.45, .95, .6]); lv = np.array([-9, -3, 0, 0, -.3, -1.2, -2.8, -5.5, -10, -18.])
    A, B, C = (rfft(rng.normal(0, 1, N)) for _ in range(3)); lf = np.log2(np.maximum(f, 1)); mix = np.sqrt(np.clip(1 - (f / 420)**1.5, 0, .75)); keep = np.sqrt(1 - mix**2)      # the bass is shared by both ears, the rest is wide
    for i in range(len(c)):
        d = lf - np.log2(c[i]); w = np.where(abs(d) < 1, np.cos(d * np.pi / 2), 0.)
        if i == 0: w = np.where(d < 0, np.clip(1 + d / 1.2, 0, 1), w)
        if i == len(c) - 1: w = np.where(d > 0, 1., w)
        e = np.exp(-6.91 * t / rt[i]) * (1 - np.exp(-np.maximum(t - .012, 0) / .028))
        for ch, Q in enumerate((A, B)): out[:, ch] += irfft((Q * keep + C * mix) * w, N)[:n] * e * 10**(lv[i] / 20)
    out[-4800:] *= ramp(4800)[::-1][:, None]; return out / np.sqrt((out**2).sum(0).mean())

@lru_cache(64)
def _early(pan, dist):
    """first reflections of a 32 x 21 x 14 m hall for one seat: image sources up to the third order, each a little scattered"""
    room = np.array([21., 32., 14.]); ear = np.array([10.5, 15.5, 2.2]); ang = pan * np.radians(52); src = ear + np.array([dist * np.sin(ang), dist * np.cos(ang), -.9]); src = np.minimum(np.maximum(src, .6), room - .6); N = 16384; f = rfftfreq(N, 1/SR); H = np.zeros((len(f), 2), complex); rng = np.random.default_rng(int(1000 * (pan + 2)) * 100 + int(dist * 10)); d0 = np.linalg.norm(src - ear)
    for a in range(-2, 3):
        for b in range(-2, 3):
            for c in range(-2, 3):
                o = abs(a) + abs(b) + abs(c)
                if not 1 <= o <= 3: continue
                im = np.array([q * L + (s if q % 2 == 0 else L - s) for q, L, s in zip((a, b, c), room, src)]); v = im - ear; r = np.linalg.norm(v) * (1 + rng.uniform(-.02, .02)); dt = (r - d0) / 343
                if dt > .11 or dt < .0015: continue
                az = np.arctan2(v[0], v[1]); lat = np.sin(az) * np.hypot(v[0], v[1]) / r; amp = 1 / r * .80**o * (.82 if c < 0 else 1); damp = np.exp(-(f / (9000 / (.5 + o * .5)))**1.1) * np.exp(-r * f * 1.1e-6); lowcut = f / np.hypot(f, 90)
                for ch, sg in ((0, -1), (1, 1)):
                    side = np.sqrt(.5 * (1 + .75 * sg * lat)); dl = dt - sg * lat * .00028; scat = np.exp(1j * np.interp(f, np.linspace(0, 24000, 90), np.cumsum(rng.normal(0, .55, 90)))) if o > 1 else 1; H[:, ch] += amp * side * damp * lowcut * np.exp(-2j * np.pi * f * dl) * scat
    h = irfft(H, N, axis=0); h[:24] *= ramp(24)[:, None]; h[-2000:] *= ramp(2000)[::-1][:, None]; return h * 5.                                       # against a direct sound of 1 at 5 m

def _conv(x, h):
    n = fast_len(len(x) + len(h)); return irfft(rfft(x, n, axis=0) * rfft(h, n, axis=0), n, axis=0)[:len(x)]

def _strings_ring(n):
    """what the undamped strings of a piano answer: every string of the instrument, faint and long"""
    rng = np.random.default_rng(3); t = np.arange(int(2.6 * SR)) / SR; h = np.zeros((len(t), 2))
    for k in range(24, 90):
        f = 440 * 2**((k - 69) / 12)
        for p in (1, 2, 3):
            if f * p > 5000: break
            a = np.exp(-t * (1.1 + (f * p / 900)**.8)) / p / (1 + (f * p / 1500)**1.5); h += a[:, None] * np.cos(2 * np.pi * f * p * t[:, None] + rng.uniform(0, 6.28, 2))
    h *= (1 - np.exp(-t / .02))[:, None]; return h / np.sqrt((h**2).sum(0).mean())

def _place(part, y, room):
    """dry stereo bus of one part -> (direct + first reflections, send to the hall)"""
    w = SEATS[part.instrument][2]; m = y.sum(1) / 2; s = (y[:, 0] - y[:, 1]) / 2; near = (5. / part.dist)**.6; p = np.clip(part.pan, -1, 1); th = (p * .72 + 1) * np.pi / 4; gl, gr = np.cos(th) * np.sqrt(2), np.sin(th) * np.sqrt(2)
    air = part.dist > 5.5; out = np.c_[m * gl + s * w, m * gr - s * w] * near
    if air: n = fast_len(len(out) + 512); f = rfftfreq(n, 1/SR); out = irfft(rfft(out, n, axis=0) * np.exp(-(f / 16000)**2 * (part.dist - 5.5) * .12)[:, None], n, axis=0)[:len(out)]      # distance takes a little brilliance
    if room > 0: out = out + _conv(np.c_[m, m], _early(round(float(p), 2), round(float(part.dist), 1))) * 1.5 * room
    return out, np.c_[m + s * w * .6, m - s * w * .6]

# ---------------------------------------------------------------- mix
def _bus(part, n, seed, pool):
    off = _offs(part); seen, jobs = {}, []
    for q in sorted(part.notes, key=lambda q: q['t']): kk = (q['art'], round(q['key'])); jobs.append((q, seen.get(kk, 0))); seen[kk] = seen.get(kk, 0) + 1
    bus = np.zeros((n, 2))
    for f in [pool.submit(_voice, part, q, rr, off.get(id(q)), seed) for q, rr in jobs]:
        a, y = f.result(); cut = max(0, -a); b = min(n, a + len(y)); 
        if cut: y = y[cut:]; m = min(480, len(y)); y[:m] *= ramp(m)[:, None]; a = 0
        if b > a: bus[a:b] += y[:b - a]
    if part.instrument == 'piano' and len(part.pedal) > 1:       # sympathetic strings while the dampers are up
        t = np.arange(n) / SR; g = np.zeros(n)
        for i, (a, b) in enumerate(zip(part.pedal[:-1], part.pedal[1:])): a = a + (.0 if i == 0 else .13); g = np.maximum(g, np.clip((t - a) / .06, 0, 1) * np.where(t < b + .03, 1, np.exp(-np.maximum(t - b - .03, 0) / .15)))
        bus += _conv(bus * g[:, None], _strings_ring(0)) * g[:, None] * 10**(-27 / 20)
    return bus

def master(x, lufs=-16., peak=-1.2):
    """high-pass at 24 Hz, bring to loudness, then a look-ahead limiter that touches single peaks only. -> (x, largest reduction in dB)"""
    import listen
    n = fast_len(len(x) + 9600); f = rfftfreq(n, 1/SR); x = irfft(rfft(x, n, axis=0) * (1 / np.sqrt(1 + (24 / np.maximum(f, 1e-3))**8))[:, None], n, axis=0)[:len(x)]; worst = 0.
    for _ in range(3):
        L = listen.loudness(x)['integrated']
        if not np.isfinite(L): return x, 0.
        x = x * 10**((lufs - L) / 20); N = fast_len(len(x) + 512); X = rfft(x, N, axis=0); Y = np.zeros((2 * N + 1, 2), complex); Y[:len(X)] = X; h = 48; up = abs(irfft(Y, 4 * N, axis=0)[:len(x) // h * h * 4]).max(1) * 4; p = up.reshape(-1, h * 4).max(1); red = np.minimum(0, peak - 20 * np.log10(p + 1e-12))
        if red.min() > -.01: break
        W = 6; q = np.lib.stride_tricks.sliding_window_view(np.pad(red, W, mode='edge'), 2 * W + 1).min(1); s = np.empty_like(q); c = 0.; a = np.exp(-1 / 220.)       # 6 ms ahead, 0.22 s to let go
        for i, v in enumerate(q): c = min(v, c * a); s[i] = c
        s = np.convolve(np.pad(s, W, mode='edge'), np.hanning(2 * W + 3)[1:-1] / np.hanning(2 * W + 3).sum(), 'valid'); worst = min(worst, float(s.min())); x = x * 10**(np.interp(np.arange(len(x)), (np.arange(len(s)) + .5) * h, s) / 20)[:, None]
    return x, worst

def render(parts, seconds, lufs=-16., peak=-1.2, room=1., fade=1.5, raw=False, seed=1, workers=None, quiet=False):
    parts = [parts] if isinstance(parts, Part) else list(parts); n = int(round(seconds * SR)); mix, send = np.zeros((n, 2)), np.zeros((n, 2))
    with ThreadPoolExecutor(workers or min(16, os.cpu_count() or 4)) as pool:
        for p in parts:
            if p.notes: a, b = _place(p, _bus(p, n, seed, pool), room); mix += a; send += b
    if room > 0: mix += _conv(send, _hall_tail()) * .50 * room
    if fade > 0: m = min(n, int(fade * SR)); mix[n - m:] *= (ramp(m)[::-1]**.7)[:, None]
    red = 0.
    if not raw: mix, red = master(mix, lufs, peak)
    if not quiet: import listen; print('render: %d notes, %.1f s, %.1f LUFS, true peak %.1f dB, limiter at most %.1f dB' % (sum(len(p.notes) for p in parts), seconds, listen.loudness(mix)['integrated'], listen.true_peak(mix), -red))
    return mix

def write_wav(path, x, bits=24):
    """16 bit (dithered), 24 bit or 32 bit float"""
    x = np.asarray(x, float); x = np.c_[x, x] if x.ndim == 1 else x; ch = x.shape[1]
    if bits == 32: d = x.astype('<f4').tobytes()
    elif bits == 16: r = np.random.default_rng(0); d = np.clip(np.round(x * 32767 + r.uniform(-.5, .5, x.shape) + r.uniform(-.5, .5, x.shape)), -32768, 32767).astype('<i2').tobytes()
    else: d = np.clip(np.round(x * 8388607), -8388608, 8388607).astype('<i4').reshape(-1, 1).view(np.uint8).reshape(-1, 4)[:, :3].tobytes()
    with open(path, 'wb') as f: f.write(b'RIFF' + struct.pack('<I', 36 + len(d)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 3 if bits == 32 else 1, ch, SR, SR * ch * bits // 8, ch * bits // 8, bits) + b'data' + struct.pack('<I', len(d)) + d)
