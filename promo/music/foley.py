"""foley.py - what things sound like when they are hit, roll, slide or fly by. numpy only, 48 kHz, stereo arrays [samples, 2].

A thing that is struck rings in its modes: strike() adds up decaying partials. Three facts of the material decide how they sound, and they are
given in MATTER with values as they are measured on real pieces:
    loss     loss factor: a partial of f Hz dies away as exp(-pi f loss t), so wood is dead at once above 2 kHz and steel goes on for seconds
    rest     what the ground or the hand takes away on top, the same for all partials (1/s)
    touch    how long the two surfaces stay together, in ms: 0.08 for steel on steel, 5 for a finger. Nothing much above 1/touch is excited
and three facts of the piece: its lowest partial f1, its shape (how the other partials lie) and how hard it is hit (harder = shorter touch = brighter).
Every call draws new numbers from the Generator it is given, so no two hits are ever the same, and the same score gives the same sound again.
Every sound comes back at one loudness (0 dB = K-weighted level 1 in its loudest 50 ms), so a level in dB in the score means what is heard.
"""
import sys, os, site
sys.path += [site.getusersitepackages(), os.path.dirname(os.path.abspath(__file__))]
import numpy as np
from sampleprep import k_weight
SR = 48000
hz = lambda midi: 440 * 2 ** ((midi - 69) / 12)
gain = lambda d: 10 ** (d / 20)
#             loss   rest  touch  hiss  tilt     hiss: noise of the touch in dB against the ringing; tilt: how well the high partials are given off
MATTER = {
    'wood':      (.014,   16,   .55,   -8,  .15), 'block':     (.010,   20,   .40,   -9,  .20), 'walnut':  (.009,  12,  .38, -10, .20), 'lacquer': (.013,  13,  .26, -10, .35),
    'card':      (.050,   45,  1.10,    0,  .00), 'plastic':   (.032,   24,   .36,   -6,  .20), 'phone':   (.030,  30,  .28,  -5, .30), 'rubber':  (.150,  26, 2.60, -12, .00),
    'steel':     (.0011,  2.6,  .10,  -16,  .45), 'chrome':    (.0010,  2.4,  .08,  -17,  .50), 'brass':   (.0015, 1.7,  .14, -19, .40), 'gold':    (.0022, 2.6,  .17, -20, .30),
    'copper':    (.0021,  3.0,  .16,  -18,  .35), 'glass':     (.0021,  4.2,  .07,  -17,  .45), 'porcelain': (.0034, 6., .08, -14, .45), 'jade':  (.0046, 9.,  .09, -13, .40),
    'marble':    (.0070,  15,   .08,  -10,  .35), 'clay':      (.0180,  17,   .55,  -13,  .00), 'concrete': (.022,  42,  .15,  -4, .10), 'felt':   (.220,  40, 6.00,  -9, .00),
    'velvet':    (.260,   48,  7.00,   -8,  .00), 'cloth':     (.120,   30,  2.60,   -3,  .00), 'finger':  (.060,  60, 3.20, -14, .00)}

def loud(y):
    """K-weighted level (rms over the loudest 50 ms, both ears)"""
    if y.ndim == 1: y = np.c_[y, y]
    n = 2400; p = (k_weight(np.vstack([y, np.zeros((n, 2))])) ** 2).mean(1); c = np.r_[0, np.cumsum(p)]; return float(np.sqrt(max((c[n:] - c[:-n]).max() / n, 1e-20)))
def level(y, d=0.0): y = y if y.ndim == 2 else np.c_[y, y]; return y * (gain(d) / loud(y))
def tame(y, crest=4.2):
    """a knock whose first millisecond stands ten times above the rest is only a click in a mix: the top is rounded off, the body stays"""
    a = abs(y) / crest; return np.where(a < .5, y, np.sign(y) * crest * (.5 + .5 * np.tanh((a - .5) / .5)))
def fade(y, a=.0004, b=.012):
    y = np.array(y, float); m, n = max(1, int(a * SR)), min(len(y), max(1, int(b * SR))); y[:m] *= (np.arange(m) / m if y.ndim == 1 else (np.arange(m) / m)[:, None]); s = .5 + .5 * np.cos(np.pi * (np.arange(n) + 1) / n); y[-n:] *= s if y.ndim == 1 else s[:, None]; return y
def lay(*layers):
    """layers: (sound, dB, seconds later). They are added up as they are given: each at its own loudness."""
    n = max(int((q[2] if len(q) > 2 else 0) * SR) + len(q[0]) for q in layers); out = np.zeros((n, 2))
    for q in layers: y = q[0] if q[0].ndim == 2 else np.c_[q[0], q[0]]; s = int((q[2] if len(q) > 2 else 0) * SR); out[s:s + len(y)] += y * gain(q[1])
    return out
def color(y, points):
    """a gentle equaliser: [(Hz, dB), ...]"""
    n = 1 << int(np.ceil(np.log2(len(y) + 512))); f = np.fft.rfftfreq(n, 1 / SR); g = 10 ** (np.interp(np.log2(np.maximum(f, 5)), [np.log2(p[0]) for p in points], [p[1] for p in points]) / 20); return np.fft.irfft(np.fft.rfft(y, n, axis=0) * (g if y.ndim == 1 else g[:, None]), n, axis=0)[:len(y)]
def band(y, low, high, order=2):
    n = 1 << int(np.ceil(np.log2(len(y) + 512))); f = np.fft.rfftfreq(n, 1 / SR) + 1e-3; g = 1 / np.sqrt((1 + (low / f) ** (2 * order)) * (1 + (f / high) ** (2 * order))); return np.fft.irfft(np.fft.rfft(y, n, axis=0) * (g if y.ndim == 1 else g[:, None]), n, axis=0)[:len(y)]

def partials(shape, n, ratio=1.6):
    """how the partials of a piece lie over its lowest one"""
    if shape == 'bar': b = np.array([4.7300, 7.8532, 10.9956] + [(2 * k + 1) * np.pi / 2 for k in range(4, n + 1)]) ** 2; return (b / b[0])[:n]          # a free bar: 1, 2.76, 5.40, 8.93 ...
    if shape == 'plate': q = sorted((m * m / ratio + k * k * ratio) for m in range(0, 12) for k in range(0, 12) if m + k > 1 or m * k); q = np.array(q[:n]); return q / q[0]
    if shape == 'box': k = np.arange(1, n + 1); return np.r_[1, 1.0 + .62 * k[1:] ** .93]                                                                 # a hollow body: many partials close together
    if shape == 'block': k = np.arange(n); return (1 + k * .55) ** .62                                                                                     # a solid lump: they get denser and denser
    if shape == 'cup': k = np.arange(2, n + 2.); r = k * (k * k - 1) / np.sqrt(k * k + 1); return r / r[0]                                                 # a bowl, a pan, a rim
    if shape == 'major': return np.array([.5, 1, 1.25, 1.5, 2, 2.5, 3.0, 4.0, 5.02, 6.05, 7.1, 8.2][:n])                                                  # a bell that was turned until its third is a major one
    if shape == 'bell': return np.array([.5, 1, 1.2, 1.5, 2, 2.51, 2.66, 3.01, 4.17, 5.43, 6.8, 8.21][:n])                                                 # hum, prime, minor third, fifth, octave ...
    raise ValueError(shape)
def strike(rng, matter, f1, shape='plate', n=16, force=.6, secs=None, ratio=1.6, wide=.35, rest=1.0, twin=0.0, hiss=0.0, spread=.02, touch=1.0, prime=0.0, amps=None):
    """One hit. prime: the lowest partial is at least so many times as strong as the next strongest; amps: strength of every partial, where chance shall not decide it. force 0..1; rest >1 = held or lying on something soft; twin: share of partials that come in close pairs (they beat); wide: how far the partials are spread between the ears."""
    loss, hold, ms, noise, tilt = MATTER[matter]; tc = ms * touch / 1000 * (.55 + .9 * (1 - np.clip(force, 0, 1))) * rng.uniform(.9, 1.12)
    f = f1 * partials(shape, n, ratio) * (1 + rng.normal(0, spread, len(partials(shape, n, ratio)))); f[0] = f1 * (1 + rng.normal(0, spread * .25)); f = f[f < 17000]; r = np.pi * f * loss * rng.uniform(.8, 1.25, len(f)) + hold * rest
    a = np.exp(rng.normal(0, .38, len(f))) * (.35 + .65 * abs(np.sin(np.pi * (np.arange(len(f)) + 1) * rng.uniform(.17, .43)))) * (f / f1) ** tilt / np.sqrt(1 + (2 * f * tc) ** 4)
    if amps is not None: a = np.asarray(amps, float)[:len(f)] * np.exp(rng.normal(0, .06, len(f))) / np.sqrt(1 + (2 * f * tc) ** 4)
    if prime: a[0] = max(a[0], prime * a[1:].max())
    if twin: k = rng.random(len(f)) < twin; f, a, r = np.r_[f, f[k] * (1 + rng.uniform(.0012, .0045, k.sum()))], np.r_[a, a[k] * rng.uniform(.5, .9, k.sum())], np.r_[r, r[k]]
    secs = secs or float(np.clip(5.2 / r.min(), .05, 6)); m = int(secs * SR); t = np.arange(m) / SR; out = np.zeros((m, 2)); side = rng.uniform(-1, 1, len(f)) * wide
    for q, amp, rate, s in zip(f, a, r, side):
        stop = min(m, int(8.5 / rate * SR) + 64); y = amp * np.exp(-rate * t[:stop]) * np.sin(2 * np.pi * q * t[:stop]); out[:stop, 0] += y * (1 - s); out[:stop, 1] += y * (1 + s)
    d = max(tc * 1.6, .0004); w = int(min(secs, d * 9 + .004) * SR); e = np.zeros((m, 2)); e[:w] = band(rng.standard_normal((w, 2)) * .5 + rng.standard_normal((w, 1)), max(120, f1 * .7), min(16000, 1.1 / tc)) * (np.minimum(1, t[:w] / (tc * .5)) * np.exp(-t[:w] / d))[:, None]
    return level(fade(level(out) + e * gain(noise + hiss) / max(1e-9, loud(e)), .00025, min(.05, secs * .3)))
def thump(rng, f=80, secs=.32, drop=.35, soft=.003, dull=1.0):
    """What the floor says: a few low partials of a large board, a little higher while it is pressed."""
    t = np.arange(int(secs * SR)) / SR; out = 0
    f = f * rng.uniform(.95, 1.05); quick = rng.uniform(.85, 1.25)
    for q, a, r in ((1, 1, 17 * quick), (1.58, .55, 23 * quick), (2.24, .34, 31), (3.1, .16 / dull, 46)): g = f * q * rng.uniform(.97, 1.03); out = out + a * rng.uniform(.8, 1.2) * np.sin(2 * np.pi * (g * t + g * drop * .016 * (1 - np.exp(-t / .016)))) * np.exp(-r * t)
    return level(fade(out * np.minimum(1, t / soft) ** 1.5, .0005, .08))
def crumbs(rng, matter, f1, count, over, force=.35, thin=2.0, **more):
    """small pieces that go on clicking for a while: denser first, then fewer and softer"""
    m = int((over + .4) * SR); out = np.zeros((m, 2))
    for u in np.sort(rng.random(count) ** thin): y = strike(rng, matter, f1 * rng.uniform(.75, 1.6), **{'n': 8, 'shape': 'plate'}, force=force * rng.uniform(.5, 1), wide=0, **more) * gain(rng.uniform(-12, 0) - 14 * u); s = int(u * over * SR); p = rng.uniform(-.6, .6); y = y[:m - s] * [1 - p, 1 + p]; out[s:s + len(y)] += y
    return level(out)

def bop(rng, midi, force=.6, surface=('wood', 900), big=1.0, dry=False):
    """The Agent touches down: a hollow, springy ball. It has a pitch, so that its steps can hum a tune."""
    f0 = hz(midi) / big * 2 ** (rng.normal(0, 5) / 1200); t = np.arange(int(.34 * SR)) / SR; out = 0; snap, slow = rng.uniform(.7, 1.35), rng.uniform(.85, 1.2)
    for q, a, r in ((1, 1, 21), (1.593, .30, 48), (2.136, .22, 60), (2.92, .10, 85)): g = f0 * q * (1 + rng.normal(0, .004 if q > 1 else 0)); bend = (.20 + .16 * force) * snap; r = r * slow; out = out + a * rng.uniform(.6, 1.5) ** (q > 1) * np.sin(2 * np.pi * (g * t + g * bend * .011 * (1 - np.exp(-t / .011)))) * np.exp(-r * t / big ** .5)
    ball = level(fade(out * np.minimum(1, t / .0016), .0004, .08)); return ball if dry else level(lay((ball, 0), (strike(rng, surface[0], surface[1] * rng.uniform(.93, 1.07), n=9, force=force * .7, wide=.2), -9), (thump(rng, 120, .14), -15 + 5 * force)))
def tap(rng, force=.6):
    """A finger tip on glass: the soft pad first, the little body of the phone, a trace of nail."""
    pad = strike(rng, 'finger', rng.uniform(205, 240), 'box', 7, force, secs=.11, wide=.15); body = strike(rng, 'phone', rng.uniform(560, 640), 'plate', 10, force * .7, secs=.10, ratio=2.0, touch=2.2, wide=.3); nail = strike(rng, 'glass', rng.uniform(2700, 3300), 'plate', 5, .5, secs=.035, rest=14, wide=.1); return level(lay((pad, 0), (body, -4), (nail, -13)))
def key(rng, up=0.0):
    """A key on a screen: hardly more than the tick of the motor behind the glass."""
    t = np.arange(int(.03 * SR)) / SR; buzz = level(fade(np.sin(2 * np.pi * rng.uniform(215, 245) * t) * np.exp(-t * 150), .001, .008)); return level(lay((strike(rng, 'phone', rng.uniform(1900, 2450) * 2 ** up, 'plate', 4, .55, secs=.04, ratio=2, rest=3.0, wide=.2, touch=.8, hiss=-6, prime=1.6), 0), (buzz, -8)))

def _follow(a, times):
    """values given per frame, read at any time in seconds (frame 0 = 0 s)"""
    return np.interp(times * 30, np.arange(len(a)), a)
def pan_law(x): a = (np.clip(x, -1.25, 1.25) * .64 + 1) * np.pi / 4; return np.cos(a) * np.sqrt(2), np.sin(a) * np.sqrt(2)
def air(rng, speed, x=0.0, low=180, high=1800, width=.9, steep=32, near=None, flutter=0.0, body=.35):
    """Something moves through the air. speed: one number a frame; it alone makes the sound: faster is higher and much louder, as with a real wing or stick.
    x: where it is (-1 left edge of the picture .. 1 right edge), near: how close (1 = usual). Loudness 0 dB at top speed."""
    speed = np.asarray(speed, float); T = len(speed) / 30; x = np.broadcast_to(np.asarray(x, float), speed.shape); near = np.ones(len(speed)) if near is None else np.asarray(near, float); v = speed / speed.max(); W, H = 2048, 512; m = int(T * SR); out = np.zeros((m + W, 2)); w = np.hanning(W + 1)[:-1] ** .5; lf = np.log2(np.fft.rfftfreq(W, 1 / SR) + 10)
    wob = np.convolve(rng.standard_normal(m // H + 40), np.hanning(7) / 3.5, 'same')
    for i, s in enumerate(range(0, m, H)):
        sec = max(0, (s + W / 2) / SR); u = float(_follow(v, sec)); c = np.log2(low * (high / low) ** (u ** .8)); d = lf - c; g = np.exp(-(d / np.where(d > 0, width, width * 1.25)) ** 2) + body * np.exp(-((lf - np.log2(low * .8)) / .9) ** 2) * u; a = 10 ** ((steep * np.log10(max(u, .02)) + 1.4 * wob[i % len(wob)]) / 20) * float(_follow(near, sec)); q = float(_follow(x, sec)); l, r = pan_law(np.array(q))
        z = np.fft.rfft(np.r_[rng.standard_normal((W, 2)).T] * w, axis=1); both = z[0] * .8; y = np.fft.irfft(np.stack([both + z[1] * .45, both - z[1] * .45]) * g / np.sqrt((g ** 2).sum()), W, axis=1) * w * a; out[s:s + W, 0] += y[0] * l; out[s:s + W, 1] += y[1] * r
    out = out[:m]
    if flutter: t = np.arange(m) / SR; ph = np.cumsum(_follow(v, t) * flutter + 6) / SR; out *= (.35 + .65 * np.clip(np.sin(2 * np.pi * ph) + .3 * np.sin(2 * np.pi * 2.03 * ph + 1), 0, 1.3) ** 2)[:, None]
    return level(fade(out, .012, .03))
def rolling(rng, turn, matter='wood', f1=210, x=0.0, near=None, notch=(0.0, .62), grit=170, rumble=-4):
    """A wheel on the floor. turn: how far it has turned, in radians, frame by frame. Its roughness is heard as many small knocks, more and stronger the faster it goes;
    notch: angles at which its rim is broken (the mouth of an e): one knock each time they come round."""
    turn = np.asarray(turn, float); T = len(turn) / 30; m = int(T * SR); t = np.arange(m) / SR; a = _follow(turn, t); om = np.gradient(turn) * 30; w = np.clip(_follow(om, t), 0, None); top = max(om.max(), 1e-6); u = w / top; hits = np.zeros(m); p = rng.random(m) < grit * u / SR; hits[p] = np.exp(rng.normal(0, .55, p.sum())) * u[p] ** 1.3 * .5
    for q in notch:
        n = np.floor((a - q) / (2 * np.pi)); i = np.where(np.diff(n) > 0)[0]; hits[i] += 3.4 * u[i] ** 1.1 * rng.uniform(.8, 1.2, len(i))
    body = strike(rng, matter, f1, 'box', 18, .5, secs=.35, wide=.45)[:, 0:2]; N = 1 << int(np.ceil(np.log2(m + len(body)))); y = np.fft.irfft(np.fft.rfft(hits, N)[:, None] * np.fft.rfft(body, N, axis=0), N, axis=0)[:m]
    low = band(rng.standard_normal((m, 2)) * .3 + rng.standard_normal((m, 1)), 60, 240) * (u ** 1.2 * (1 + .35 * np.sin(a)))[:, None]; y = level(band(y, 40, 3600, 1)) + level(low, rumble); l, r = pan_law(_follow(np.broadcast_to(np.asarray(x, float), turn.shape), t)); y *= np.c_[l, r]
    if near is not None: y *= _follow(np.asarray(near, float), t)[:, None]
    return level(fade(y, .01, .03))
def rub(rng, speed, matter='wood', f1=260, x=0.0, rise=0.0, grain=900):
    """Something slides along something else: noise in the grip of the body; rise: octaves its partials move while it slides."""
    speed = np.asarray(speed, float); T = len(speed) / 30; m = int(T * SR); t = np.arange(m) / SR; u = _follow(speed / speed.max(), t); hits = rng.standard_normal(m) * (rng.random(m) < grain * (.15 + u) / SR) * u ** 1.1; body = strike(rng, matter, f1, 'box', 20, .4, secs=.2, wide=.4); N = 1 << int(np.ceil(np.log2(m + len(body)))); drive = hits + rng.standard_normal(m) * u * .04; y = np.fft.irfft(np.fft.rfft(drive, N)[:, None] * np.fft.rfft(body, N, axis=0), N, axis=0)[:m]
    if rise: ph = np.cumsum(2 ** (rise * (t / T))) / 2 ** (rise * .5); ph = np.clip(ph, 0, m - 2); i = ph.astype(int); y = y[i] * (1 - (ph - i))[:, None] + y[i + 1] * (ph - i)[:, None]
    l, r = pan_law(_follow(np.broadcast_to(np.asarray(x, float), speed.shape), t)); return level(fade(y * np.c_[l, r], .01, .03))
def creak(rng, speed, matter='wood', f1=1000, x=0.0, rate=55, shape='plate', n=7, rest=1.5, touch=1.0):
    """A joint that moves under load sticks and lets go, many times a second: the faster it moves, the quicker and the louder. speed: one number a frame."""
    speed = np.asarray(speed, float); m = int(len(speed) / 30 * SR); t = np.arange(m) / SR; u = _follow(speed / speed.max(), t); drift = np.interp(t, np.linspace(0, t[-1], 9), rng.uniform(.8, 1.25, 9)); ph = np.cumsum(rate * (.3 + .7 * u) * drift * (u > .05)) / SR; i = np.where(np.diff(np.floor(ph)) > 0)[0]; i = np.clip(i + rng.normal(0, .0016 * SR, len(i)).astype(int), 0, m - 1); hits = np.zeros(m); hits[i] += u[i] ** 1.3 * np.exp(rng.normal(0, .35, len(i)))
    body = strike(rng, matter, f1, shape, n, .6, secs=.16, wide=.35, rest=rest, touch=touch, prime=1.2); N = 1 << int(np.ceil(np.log2(m + len(body)))); y = np.fft.irfft(np.fft.rfft(hits, N)[:, None] * np.fft.rfft(body, N, axis=0), N, axis=0)[:m]; l, r = pan_law(_follow(np.broadcast_to(np.asarray(x, float), speed.shape), t)); return level(fade(y * np.c_[l, r], .01, .03))
def sheet(rng, turn_rate, secs, x=0.0, stiff=1.0):
    """Paper in the air: it crackles and flaps as often as it turns over."""
    m = int(secs * SR); t = np.arange(m) / SR; drift = np.interp(t, np.linspace(0, secs, 12), rng.uniform(.55, 1.45, 12)); flap = 2 * np.pi * np.cumsum(np.broadcast_to(np.resize(turn_rate, m) if np.ndim(turn_rate) else turn_rate, m) * drift) / SR; e = np.clip(np.sin(flap + 1.2 * np.sin(flap * .37 + 1)), 0, 1) ** 3 + .12; click = rng.standard_normal((m, 2)) * (rng.random((m, 1)) < 900 / SR) * 6 + rng.standard_normal((m, 2)) * .5
    return level(fade(band(click, 700 * stiff, 6500) * (e * np.exp(-t / secs * 1.6))[:, None] * np.stack(pan_law(np.interp(t, np.linspace(0, secs, len(np.atleast_1d(x))), np.atleast_1d(x)) if np.ndim(x) else np.full(m, float(x))), 1), .004, .06))

def room(rt, seconds, seed, bright=6500, early=((.007, .5, -.4), (.011, .42, .5), (.017, .33, -.1), (.023, .26, .7), (.031, .2, -.7)), start=.02):
    """An impulse response: a few first echoes (seconds, strength, side), then a tail that loses its brilliance first."""
    rng = np.random.default_rng(seed); m = int(seconds * SR); t = np.arange(m) / SR; out = np.zeros((m, 2)); centres = 60 * 2 ** (np.arange(17) / 2); n = 1 << int(np.ceil(np.log2(m * 2))); lf = np.log2(np.fft.rfftfreq(n, 1 / SR) + 1e-3); Z = np.fft.rfft(rng.standard_normal((m, 2)), n, axis=0)
    for i, c in enumerate(centres):
        x = (lf - np.log2(c)) * 2; w = np.where(abs(x) < 1, np.cos(x * np.pi / 2), 0) if i < len(centres) - 1 else np.where(x < 0, np.where(x > -1, np.cos(x * np.pi / 2), 0), 1); T = rt * np.interp(np.log2(c), np.log2([90, 300, 900, 1900, 4200, 9500]), [1.12, 1.1, 1.0, .88, .66, .40]); g = 1 / np.sqrt(1 + (c / bright) ** 2)
        out += np.fft.irfft(Z * w[:, None], n, axis=0)[:m] * (np.exp(-6.91 * t / T) * (1 - np.exp(-np.maximum(t - start, 0) / .012)))[:, None] * g
    out /= np.sqrt((out ** 2).sum(0).mean())
    for at, a, side in early: l, r = pan_law(np.array(side)); i = int(at * SR); k = np.hanning(9) / 4; out[i:i + 9, 0] += k * a * l; out[i:i + 9, 1] += k * a * r
    return out
def convolve(y, h):
    n = 1 << int(np.ceil(np.log2(len(y) + len(h)))); return np.fft.irfft(np.fft.rfft(y, n, axis=0) * np.fft.rfft(h, n, axis=0), n, axis=0)[:len(y)]
