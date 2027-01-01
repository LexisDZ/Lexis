"""party.py - for the characters' part of both films: the same tune as everywhere else, twice as fast, on a pulse wave with claps and a slapped bass; the silly noises; and the voices.
Music and noises are arithmetic. The voices come from voices.py (Qwen3-TTS, Apache-2.0): each is designed from a description and copies nobody."""
import json, wave
from pathlib import Path
import numpy as np
SR, BEAT = 48000, .5
hz = lambda midi: 440 * 2 ** ((midi - 69) / 12)
clock = lambda seconds: np.arange(int(SR * seconds)) / SR
def fade(y, start=.002, end=.01): a, b = max(1, int(SR * start)), max(1, int(SR * end)); y = y.copy(); y[:a] *= np.linspace(0, 1, a); y[-b:] *= np.linspace(1, 0, b); return y
def band(y, low, high, slope=1.5):
    n = 1 << int(np.ceil(np.log2(len(y) + 64))); f = np.fft.rfftfreq(n, 1 / SR) + 1e-3; return np.fft.irfft(np.fft.rfft(y, n) / (1 + (low / f) ** (2 * slope)) / (1 + (f / high) ** (2 * slope)), n)[:len(y)]

# ---------------------------------------------------------------- the band
def pulse(midi, seconds, duty=.25, bright=6500, shake=.0):
    """A pulse wave without the harsh top, as old game machines had it."""
    t = clock(seconds); f = hz(midi); turn = f * t + shake * f * .006 * np.sin(2 * np.pi * 6 * t) / 6; out = 0
    for n in range(1, int(bright // f) + 1): out = out + np.sin(np.pi * n * duty) / n * np.cos(2 * np.pi * n * turn) * np.exp(-(n * f / bright) ** 2)
    return fade(out * np.exp(-t * 2.2) * .6, .003, .03)
def slap(midi, seconds=.24):
    t, out = clock(seconds), 0
    for n in range(1, 16): out = out + np.sin(2 * np.pi * hz(midi) * n * t) / n ** .9 * np.exp(-t * (5 + n * 1.8))
    return fade(np.tanh(out * 1.5) * .6 + band(np.random.default_rng(midi).standard_normal(len(t)), 1800, 5200) * np.exp(-t * 190) * .22, .001, .03)
def kick(): t = clock(.34); return fade(np.sin(2 * np.pi * (50 * t + 3.2 * (1 - np.exp(-t * 32)))) * np.exp(-t * 11), .0008, .03)
def clap(rng):
    t, out = clock(.24), 0
    for late, level in ((0, .7), (.010, .6), (.021, 1)): s = np.clip(t - late, 0, None); out = out + (t >= late) * np.exp(-s * 34) * level
    return fade(band(rng.standard_normal(len(t)), 900, 6200) * out, .0005, .03) * .8
def hat(rng, open_=False): t = clock(.16 if open_ else .05); return fade(band(rng.standard_normal(len(t)), 7000, 14000) * np.exp(-t * (18 if open_ else 80)), .001, .01) * .5
def horns(notes, seconds=.3):
    t, out = clock(seconds), 0
    for midi in notes:
        for cents in (-7, 6):
            f = hz(midi) * 2 ** (cents / 1200)
            for n in range(1, 14): out = out + np.sin(2 * np.pi * f * n * t + n) / n * np.exp(-(f * n / (900 + 5200 * np.exp(-t * 9))) ** 1.4)
    return fade(out / len(notes) * np.exp(-t * 3.4) * .5, .006, .05)
CHORDS = {'G': (43, [59, 62, 66, 69]), 'A': (45, [57, 61, 64, 69]), 'F#m': (42, [57, 61, 66, 69]), 'Bm': (47, [59, 62, 66, 69]), 'D': (38, [57, 62, 66, 69]), 'Em': (40, [59, 62, 64, 67]), 'C': (48, [60, 64, 67, 71])}
TUNE = [(0, 74), (.5, 78), (1, 81), (1.5, 76), (2, 78)]                      # D F# A E F#
ANSWERS = [[(2.5, 81), (2.75, 83), (3, 85), (3.25, 83), (3.5, 81)], [(2.5, 78), (3, 76), (3.25, 78), (3.5, 74)], [(2.5, 83), (2.75, 81), (3, 78), (3.5, 86)]]
class Mix:
    def __init__(self, beats, rng=5): self.x = np.zeros((int(SR * (beats * BEAT + 2)), 2)); self.rng = np.random.default_rng(rng)
    def put(self, b, y, gain=1., pan=0.):
        s = int(round(b * BEAT * SR)); y = np.stack([y * np.cos((pan + 1) * np.pi / 4), y * np.sin((pan + 1) * np.pi / 4)], 1) * 1.414 if y.ndim == 1 else y
        if s < 0: y, s = y[-s:], 0
        y = y[:len(self.x) - s]; self.x[s:s + len(y)] += y * gain
def groove(beats, chords, stops=(), tune=TUNE, answers=ANSWERS, end=True):
    """`chords`: (name, beats) one after another. `stops`: beats where the band leaves the last half beat empty, before somebody comes on."""
    m = Mix(beats); at = 0
    for name, length in chords:
        root, notes = CHORDS[name]
        for i in range(int(length * 2)): b = at + i / 2; m.put(b, slap(root + (12 if i % 2 else 0) - (0 if root > 40 else 0)), .30 if i % 2 == 0 else .20); i % 2 and m.put(b, horns(notes, .16), .10, .25)
        for i, n in enumerate((0, 1, 2, 3, 2, 1, 2, 3)[:int(length * 4)]): m.put(at + i / 4, pulse(notes[n] + 12, .13, .125, 5000), .055, -.45)
        at += length
    for q in range(int(beats * 4)):
        b = q / 4; quiet = any(s - .5 <= b < s for s in stops); on = q % 4 == 0
        if quiet: q % 4 in (2, 3) and m.put(b, clap(m.rng), .16 + .1 * (q % 2)); continue
        if on: m.put(b, kick(), .55)
        if q % 8 == 4: m.put(b, clap(m.rng), .36)
        m.put(b, hat(m.rng, q % 4 == 2), .22 if q % 4 == 2 else .12, .3)
    if tune:
        for k in range(int(beats // 4)):
            for b, midi in list(tune) + answers[k % 3]: m.put(4 * k + b, pulse(midi, .30, .25, 7000, 1), .13, .1); m.put(4 * k + b + .75, pulse(midi, .22, .25, 4000), .035, -.5)
    for s in stops: m.put(s, horns(CHORDS['D'][1] if s in (beats,) else [62, 66, 69, 74], .5), .30)
    if end: m.put(beats, horns([50, 57, 62, 66, 69], .7), .34); m.put(beats, kick(), .5)
    peak = np.convolve(abs(m.x).max(1), np.ones(480) / 480, 'same'); return m.x * (np.clip(peak / .55, 1, None) ** -.6)[:, None]

# ---------------------------------------------------------------- the silly noises: lists of (sound, seconds late, decibels)
def slide(points, seconds, shape=(1, .35, .15)): t = clock(seconds); f = np.interp(t / seconds, *zip(*points)); turn = np.cumsum(f) / SR; return fade(sum(a * np.sin(2 * np.pi * (n + 1) * turn) for n, a in enumerate(shape)), .004, .03)
KINDS = 'scratch slam pop scribble catch reel slap coin pounce swap cheer button'.split()
def noise(kind, rng, s=1.):
    n = lambda seconds: rng.standard_normal(int(SR * seconds))
    if kind == 'scratch':                                    # a needle pulled back over a record
        t = clock(.42); f = np.interp(t, [0, .10, .16, .24, .30, .42], [900, 260, 1500, 500, 1900, 90]); turn = np.cumsum(f) / SR; y = band(np.tanh(3 * np.sin(2 * np.pi * turn) + 1.4 * n(.42)[:len(t)] * np.interp(t, [0, .16, .42], [.8, 1, .3])), 260, 5200); return [(fade(y * np.interp(t, [0, .02, .12, .15, .26, .29, .42], [0, 1, .7, .2, 1, .4, 0]), .004, .04), 0, 0)]
    if kind == 'slam': t = clock(.9); return [(fade(np.sin(2 * np.pi * (44 * t + 5 * (1 - np.exp(-t * 14)))) * np.exp(-t * 5), .001, .1), 0, 2), (clap(rng), 0, -5), (fade(band(n(.5), 300, 7000) * np.exp(-clock(.5) * 9), .001, .05), 0, -7)]
    if kind == 'button': t = clock(.5); return [(fade(np.sin(2 * np.pi * (70 * t + 3 * (1 - np.exp(-t * 30)))) * np.exp(-t * 12), .001, .05), 0, 2), (fade(band(n(.06), 900, 5200) * np.exp(-clock(.06) * 90), .0005, .01), 0, -2), (fade(band(n(.05), 1500, 7000) * np.exp(-clock(.05) * 110), .0005, .01), .09, -7)]
    if kind == 'pop': return [(slide([(0, 380), (.5, 900), (1, 1250)], .085), 0, 0), (pulse(86, .18, .5, 4000), .05, -8)]
    if kind == 'scribble': t = clock(.26); return [(fade(band(n(.26)[:len(t)], 1800, 6500) * (.35 + abs(np.sin(2 * np.pi * 11 * t))), .01, .03), 0, 0)]
    if kind == 'catch': return [(slide([(0, 520), (1, 240)], .10), 0, 0), (fade(band(n(.10), 500, 2600) * np.exp(-clock(.10) * 60), .001, .02), 0, -4)]
    if kind == 'reel': out = [(fade(band(n(.028), 1200, 6000) * np.exp(-clock(.028) * 160), .0005, .005), 1.1 * (i / 42) ** .72, -4 + 5 * np.sin(np.pi * i / 42)) for i in range(42)]; return out
    if kind == 'slap': t = clock(.3); return [(fade(np.sin(2 * np.pi * 96 * t) * np.exp(-t * 20), .001, .03), 0, 0), (fade(band(n(.10), 700, 5000) * np.exp(-clock(.10) * 70), .0005, .02), 0, -1)]
    if kind == 'coin': return [(pulse(83, .10, .5, 9000), 0, 0), (pulse(88, .55, .5, 9000), .085, 0), (fade(band(n(.18), 5000, 12000) * np.exp(-clock(.18) * 30), .001, .04), .02, -10)]
    if kind == 'pounce': return [(slide([(0, 340), (.45, 1180), (1, 620)], .26, (1, .6, .4, .2)), -.24, -2), (fade(np.sin(2 * np.pi * 120 * clock(.2)) * np.exp(-clock(.2) * 22), .001, .03), 0, 1), (clap(rng), 0, -6)]
    if kind == 'swap': return [(pulse(74 + int(rng.integers(0, 5)) * 2, .12, .25, 7000), 0, 0), (fade(band(n(.09), 1200, 8000) * np.exp(-clock(.09) * 55), .002, .02), 0, -5)]
    if kind == 'cheer': return [(fade(band(n(1.9), 700, 4200) * np.interp(clock(1.9), [0, .15, .8, 1.9], [.2, 1, .7, 0]), .02, .2), 0, -7)] + [(clap(rng), .06 + i * .115 + rng.uniform(0, .03), -8) for i in range(13)] + [(pulse(m, .4, .5, 8000), i * .0625, -8 - i) for i, m in enumerate((74, 78, 81, 86, 90, 93))]
    raise ValueError(kind)

# ---------------------------------------------------------------- the voices
def read(path):
    with wave.open(str(path)) as w: x = np.frombuffer(w.readframes(w.getnframes()), '<i2').astype(float) / 32768; assert w.getframerate() == SR and w.getnchannels() == 1
    return x
def loud(x, to=-17.):
    """Speech at one level, whoever speaks: the loud half of it counts."""
    e = np.sqrt(np.convolve(x ** 2, np.ones(4800) / 4800, 'same')); y = x * 10 ** ((to - 20 * np.log10(np.sort(e)[int(len(e) * .7):].mean() + 1e-9)) / 20)
    n = 240; top = np.array([abs(y[max(0, i - n):i + 2 * n]).max() for i in range(0, len(y), n)]); give = np.minimum(1, (.36 / (top + 1e-9)) ** .8)      # a short shout is all peak: take the tip off, or the whole mix ducks under it
    return y * np.interp(np.arange(len(y)), np.arange(len(give)) * n + n / 2, np.convolve(np.pad(give, 1, 'edge'), [.25, .5, .25], 'valid'))
def choir(folder, lines, length):
    """`lines`: (seconds, file, where from -1 to 1, decibels). Returns the voices, and by how much the music has to step back under them."""
    out = np.zeros((int(SR * length), 2)); under = np.zeros(int(SR * length) // 480 + 1)
    until = 0.
    for at, name, pan, d in lines:
        y = band(loud(read(Path(folder) / f'{name}.wav')), 110, 15000) * 10 ** (d / 20); s = int(round(at * SR)); y = y[:len(out) - s]; chorus = name.endswith('-all'); assert chorus or at >= until, f'{name} starts at {at:.2f} s, the line before ends at {until:.2f} s'; until = max(until, at + len(y) / SR); out[s:s + len(y)] += np.stack([y * np.cos((pan * .45 + 1) * np.pi / 4), y * np.sin((pan * .45 + 1) * np.pi / 4)], 1) * 1.414
        a, b = s // 480, (s + len(y)) // 480; under[a:b] = 1
    soft = np.convolve(np.r_[np.zeros(8), under, np.zeros(8)], np.hanning(17) / np.hanning(17).sum(), 'same')[8:-8]; return out, np.interp(np.arange(len(out)), np.arange(len(soft)) * 480, soft)
