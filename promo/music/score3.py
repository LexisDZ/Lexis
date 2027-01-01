"""score3.py - the third film: a palace on electric current. Drums, gongs, wood blocks and a plucked zither over a deep bass and claps; the tune is the one of the other two films, D F# A E F#.
Music and noises are arithmetic, the voices come from voices.py. Everything is counted in beats, 120 a minute, as in promo/court/write.py.
usage: python -P score3.py --timing <voices> <said.json>       how long and how loud each chosen line is, for the picture
       python -P score3.py <out.wav> --voices=<voices>"""
import json, sys
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
import foley as F
import party
from party import BEAT, SR, band, clap, clock, fade, hat, horns, hz, kick, noise, pulse, read, slap

SCRIPT = json.loads((HERE.parent / 'court' / 'script.json').read_text('utf-8')); BEATS, LINES = SCRIPT['beats'], SCRIPT['lines']; LENGTH = BEATS * BEAT; N = int(SR * LENGTH); WHO = 'deepseek claude gpt qwen kimi glm gemini grok'.split()
rng = np.random.default_rng(21)

# ---------------------------------------------------------------- the instruments of the palace
def drum(midi=38, seconds=1.1, hard=1.):
    """A barrel drum: a skin that falls in pitch, its first uneven overtones, and the stick."""
    t, out = clock(seconds), 0
    for ratio, level, die in ((1, 1, 5.5), (1.59, .45, 9), (2.14, .3, 12), (2.65, .18, 16)): f = hz(midi) * ratio; out = out + level * np.sin(2 * np.pi * (f * t + f * .10 * (1 - np.exp(-t * 26)) / 26 * 10)) * np.exp(-t * die)
    return fade(np.tanh(out * 1.2 * hard) + band(rng.standard_normal(len(t)), 300, 3200) * np.exp(-t * 60) * .5 * hard, .001, .1) * .8
def gong(seconds=5., bend=-.10):
    """A big opera gong: uneven partials that swell and sag."""
    t, out = clock(seconds), 0
    for n, ratio in enumerate((1, 1.21, 1.48, 1.92, 2.13, 2.61, 3.07, 3.72, 4.46, 5.31, 6.2, 7.4)): f = 96 * ratio; out = out + np.sin(2 * np.pi * (f * t + f * bend * (1 - np.exp(-t * 2.2)) / 2.2) + n) / (1 + n * .28) * np.exp(-t * (.7 + n * .32)) * (1 - np.exp(-t * (60 if n < 3 else 14)))
    return fade(out * .5 + band(rng.standard_normal(len(t)), 900, 7000) * np.exp(-t * 7) * .25, .001, .6)
def small_gong(up=True):
    """The little gong that answers an actor: its note bends."""
    t = clock(.9); f = 560 * (1 + (.16 if up else -.12) * (1 - np.exp(-t * 7))); turn = np.cumsum(f) / SR; return fade((np.sin(2 * np.pi * turn) + .5 * np.sin(2 * np.pi * turn * 2.76) + .3 * np.sin(2 * np.pi * turn * 4.1)) * np.exp(-t * 4.6), .001, .1) * .6
def cymbals(seconds=.7): t = clock(seconds); return fade(band(rng.standard_normal(len(t)), 3000, 11000) * (np.exp(-t * 8) + .3 * np.exp(-t * 3)), .001, .1) * .7
def block(pitch=880): t = clock(.13); return fade((np.sin(2 * np.pi * pitch * t) + .5 * np.sin(2 * np.pi * pitch * 2.42 * t)) * np.exp(-t * 48), .0005, .01) * .8
_z = {}
def zither(midi, seconds=1.6, force=.7, lean=.35):
    """A string of the long zither, plucked, with the left hand leaning into it."""
    key = (midi, seconds, force, lean)
    if key not in _z:
        t, out = clock(seconds), 0; bend = 2 ** ((lean * np.exp(-t * 24) + .13 * np.sin(2 * np.pi * 5 * t) * np.clip((t - .3) / .4, 0, 1)) / 12); turn = np.cumsum(hz(midi) * bend) / SR
        for n in range(1, 12): out = out + np.sin(2 * np.pi * n * turn) * abs(np.sin(n * np.pi * .19)) / n ** (1.7 - .5 * force) * np.exp(-t * (1.6 + .6 * n))
        _z[key] = fade(out * .9 + band(rng.standard_normal(len(t)), 900, 4200) * np.exp(-t * 110) * .12, .001, .2)
    return _z[key]
def deep(midi, seconds=.42):
    t = clock(seconds); return fade(np.tanh((np.sin(2 * np.pi * hz(midi) * t) + .35 * np.sin(4 * np.pi * hz(midi) * t)) * 1.6) * np.exp(-t * 3.2) * .7, .004, .05)
def reed(notes, seconds=.42):
    """A bright double reed over the tune, thin and a little rude."""
    t, out = clock(seconds), 0; wave_ = 1 + .006 * np.sin(2 * np.pi * 6.2 * t) * np.clip(t * 6, 0, 1)
    for midi in notes:
        turn = np.cumsum(hz(midi) * wave_ * (1 - .05 * np.exp(-t * 40))) / SR
        for n in range(1, 15): f = hz(midi) * n; out = out + np.sin(2 * np.pi * n * turn) * np.exp(-((np.log2(f / 1900)) / 1.25) ** 2) * .7
    return fade(out / len(notes) * np.interp(t / seconds, [0, .05, .8, 1], [0, 1, .8, 0]), .004, .04) * .5
def pad(notes, seconds):
    t, out = clock(seconds), 0
    for midi in notes:
        for cents in (-6, 5): f = hz(midi) * 2 ** (cents / 1200); out = out + sum(np.sin(2 * np.pi * f * n * t + n + midi) / n ** 1.6 for n in range(1, 7))
    return fade(out / len(notes) * .22, .5, .8)

# ---------------------------------------------------------------- the piece
mixed = np.zeros((N + 4 * SR, 2)); FIFTHS = {'D': (38, [62, 66, 69, 74]), 'Bm': (35, [62, 66, 71, 74]), 'G': (43, [62, 67, 71, 74]), 'A': (45, [61, 64, 69, 73]), 'Em': (40, [59, 64, 67, 71]), 'F#m': (42, [61, 66, 69, 73])}
SCALE = [50, 52, 54, 57, 59, 62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86, 88, 90, 93]
def put(b, y, gain=1., pan=0., where=None):
    where = mixed if where is None else where; s = int(round(b * BEAT * SR)); y = np.stack([y * np.cos((pan + 1) * np.pi / 4), y * np.sin((pan + 1) * np.pi / 4)], 1) * 1.414 if y.ndim == 1 else y
    if s < 0: y, s = y[-s:], 0
    y = y[:len(where) - s]; where[s:s + len(y)] += y * gain
TUNE = [(0, 74), (.5, 78), (1, 81), (1.5, 76), (2, 78)]; ANSWERS = [[(2.75, 81), (3, 83), (3.5, 81)], [(2.5, 76), (3, 74), (3.5, 71)], [(2.75, 83), (3, 86), (3.5, 81)], [(2.5, 81), (3, 78), (3.5, 74)]]
def glide(b, up=True, count=12, gain=.10):
    notes = SCALE[4:4 + count]; [put(b + i * .07, zither(m, 1.2, .5, 0), gain, -.5 + i / count) for i, m in enumerate(notes if up else notes[::-1])]
def part(start, beats, chords, style='court', tune=True, stops=()):
    """One stretch of the film: `chords` two bars each. Before a `stop` the band leaves room."""
    at = start; k = 0
    while at < start + beats - 1e-6:
        root, notes = FIFTHS[chords[k % len(chords)]]; span = min(8, start + beats - at); put(at, pad([n - 12 for n in notes[:3]], span * BEAT + .6), .16)
        for q in range(int(span * 4)):
            b = at + q / 4; quiet = any(s - .5 <= b < s for s in stops) or any(s <= b < e for s, e in SILENCE); beat = q % 4
            if quiet: continue
            if style != 'soft':
                if beat == 0 and (q // 4) % 2 == 0 or q % 16 in (6, 11): put(b, kick(), .50)
                if q % 8 == 4: put(b, clap(rng), .30)
                if q % 2 == 0: put(b, hat(rng, q % 4 == 2), .15 if q % 4 == 2 else .08, .3)
                if q % 16 in (0, 3, 6, 10, 13): put(b, deep(root - (12 if root > 40 else 0) + (12 if q % 16 in (6, 13) else 0)), .34)
                if style == 'court' and q % 16 in (2, 7, 12, 14, 15): put(b, block(880 if q % 16 != 12 else 660), .12, -.5)
            elif q % 16 in (0, 8): put(b, deep(root - (12 if root > 40 else 0), .9), .30)
            if q % 2 == 0 or style == 'fast': put(b, zither(notes[(q // 2 * 3 + k) % 4] + (12 if q % 8 == 6 else 0), .7, .45, .1), .075, -.35 + .1 * (q % 7))
        if tune:
            for bar in range(int(span // 4)):
                here = at + 4 * bar
                if any(s < here + 4 and e > here for s, e in SILENCE): continue
                for b, m in TUNE + ANSWERS[(k * 2 + bar) % 4]: put(here + b, zither(m, 1.3, .8), .17, .15); style == 'big' and put(here + b, reed([m], .30), .10, -.1); put(here + b + .75, zither(m, .8, .4), .04, -.6)
        at += span; k += 1
SILENCE = [(289.6, 295), (260.3, 260.6), (393.2, 396.2)]
def compose():
    # outside the doors: three blows on the drum, a rising roll, and the gong when they open
    for b, g in ((0, .7), (1, .5), (1.5, .35), (4, .5), (4.5, .4), (5, .5), (5.25, .4), (5.5, .55), (5.75, .6)): put(b, drum(34, 1.6), g)
    [put(4 + i / 8, drum(43, .4, .5), .06 + .02 * i, .3) for i in range(16)]; put(6, gong(6.), .62); put(6, drum(29, 2.4), .8); glide(5.2, True, 16, .09)
    put(6, pad([50, 57, 62], 5.4), .30); put(10, pad([47, 54, 62], 3.6), .24)
    for b, notes in ((10, (62, 74)), (11.5, (66, 78)), (13, (69, 81, 86))): [put(b + i * .05, zither(m, 2.6, .9), .26, -.3 + .3 * i) for i, m in enumerate(notes)]; put(b, drum(36, .9), .35)
    for b in (16, 17, 17.5): put(b, drum(38), .6)
    put(18, gong(4.), .5); put(18, drum(31, 2.), .8); [put(18 + i * .0, horns([50, 57, 62, 66], .8), .3) for i in range(1)]; glide(19.1, True, 13)
    part(20, 20, ['D', 'Bm', 'G'], stops=(31, 36)); part(40, 11, ['D', 'A'], 'soft', False); put(40, small_gong(), .3); put(49.7, drum(33, 1.4), .6); part(51.5, 8.5, ['D'], 'big'); glide(50.4)
    part(60, 10, ['G', 'A'], 'court'); part(70, 10, ['Bm', 'F#m'], 'fast', False); part(80, 22, ['G', 'D', 'Em'], 'court', stops=(85.5, 90)); part(102, 10, ['A', 'D'], 'big')
    part(112, 24, ['D', 'G', 'A'], 'court'); part(136, 16, ['Bm', 'Em'], 'soft', False); part(152, 11, ['G', 'D'], 'court'); part(163, 11, ['Bm', 'A'], 'fast', stops=(168.5,)); part(174, 14, ['G', 'F#m'], 'court')
    part(188, 13, ['D', 'Bm'], 'soft'); part(201, 15, ['G', 'D'], 'big'); part(216, 32, ['Bm', 'G', 'D', 'A'], 'court', stops=(224.5, 231.8, 238)); part(248, 8, ['D'], 'court'); part(256, 8, ['Bm'], 'fast', False); part(264, 12, ['G', 'A'], 'soft')
    part(276, 14, ['D', 'G'], 'big'); part(295, 9, ['Bm'], 'fast', False); part(304, 24, ['Em', 'G', 'A'], 'court'); part(328, 12, ['Bm', 'G'], 'court', False); part(340.5, 7.5, ['Bm'], 'soft', False)
    part(348, 14, ['D', 'A'], 'court'); part(362, 16, ['D', 'G'], 'big'); part(378, 6, ['Bm'], 'soft'); part(384, 9, ['G'], 'court', False); part(396.4, 7.6, ['Bm'], 'court', False); part(404, 20, ['G', 'D', 'A'], 'soft'); part(424, 5, ['A'], 'fast', False); part(429, 11, ['D', 'G'], 'big')
    for i, m in enumerate((74, 78, 81, 76, 78)): put(406 + [0, 1.2, 2.4, 3.6, 6][i], zither(m + 12, 2.6, .8), .20, -.4 + .2 * i)       # a lantern, a note of the tune
    for b in (136,): put(b, drum(28, 2.2), .8)
    put(429, gong(4.), .42); put(429, cymbals(), .35); put(440, drum(36), .4); [put(440 + i / 4, drum(40, .4, .6), .10 + .05 * i) for i in range(8)]; put(442, drum(27, 3.), 1.); put(442, gong(6.), .40)
    for b, notes in ((443, (50, 62, 74)), (444, (66, 78)), (445, (69, 81)), (446.5, (64, 76)), (448, (62, 66, 78))): [put(b + i * .04, zither(m, 3.2, .8), .17, -.3 + .3 * i) for i, m in enumerate(notes)]
    put(443, pad([50, 57, 62, 66], 4.2), .30)

# ---------------------------------------------------------------- what the picture does: (beat, noise, side, decibels)
CUES = [(16, 'slam', 0, -4), (18, 'stamp', 0, -2), (20, 'slam', -.3, -6), (25, 'swoosh', .4, -6), (28.9, 'clang', .3, -4), (30.6, 'swoosh', -.4, -6), (35.6, 'swoosh', .4, -6), (38.3, 'clang', .3, -4), (46.1, 'pop', .5, -4), (51.2, 'swoosh', .4, -8), (51.6, 'coin', -.3, -8), *[(57 + i * .5, 'pop', -.6 + i * .2, -8) for i in range(4)], (59, 'stamp', 0, 0),
    *[(61.6 + i * .5, 'block', -.6 + i * .24, -4) for i in range(6)], (67.4, 'slap', .1, -2), (68, 'swoosh', .6, -4), (70, 'scratch', .3, -1), *[(72.6 + i * .4, 'tick', -.6 + i * .3, -4) for i in range(4)], (77, 'stamp', .1, 1), (78.4, 'swoosh', .2, -6), *[(80.4 + i * .16, 'block', -.7 + i * .16, -7) for i in range(7)], *[(85.8 + i * .5, 'pounce', -.5, -5) for i in range(2)], *[(92.4 + i * .9, 'flip', -.4 + i * .15, -4) for i in range(3)], *[(98 + i * .7, 'flip', 0, -5) for i in range(2)], (99.9, 'swoosh', -.5, -6), (100.6, 'swoosh', -.5, -6),
    (104.4, 'tick', -.3, -5), *[(108.4 + i * .3, 'pop', -.7 + i * .3, -5) for i in range(3)], (111, 'stamp', 0, 0), *[(118.2 + i * 1.25, 'paper', -.5 + i * .2, -2) for i in range(4)], (124.8, 'paper', -.4, -4), *[(127 + i * .45, 'paper', -.5, -7 + i * .3) for i in range(10)], (133, 'stamp', -.1, -2), (136, 'wrong', 0, 0), (137, 'wrong', 0, -5), (140.8, 'pop', .1, -4), (143.5, 'clang', -.2, 0), (147, 'clang', -.4, 1), (152, 'open', -.3, -1), (159, 'flip', .4, -3), (160.6, 'flip', .4, -3), (163.2, 'pop', .5, -4), (168.9, 'clang', .4, 3), (168.95, 'boing', .5, -1), (174, 'swoosh', 0, -3), (176, 'tick', -.4, -5), (176.8, 'tick', .4, -5),
    (190.2, 'tick', .4, -2), (196.3, 'tick', .4, -2), (196.8, 'tick', .4, 0), (199.9, 'tick', .4, -2), *[(202 + i, 'pop', -.4, -8) for i in range(4)], (206.8, 'paper', .4, -3), (218.2, 'paper', 0, -1), *[(219.3 + i * .4, 'key', 0, -8) for i in range(8)], (223.7, 'swoosh', -.3, -5), *[(224.6 + i * 1.2, 'coin', -.4 + i * .1, -17) for i in range(3)], (234, 'tick', -.4, -1), (234.2, 'scratch', -.3, -10), (238, 'pop', -.4, -4), (244, 'stamp', 0, 0), (248.1, 'bell', -.4, -2), (251.6, 'pop', .4, -6), (260.4, 'slash', -.3, 1), (262, 'pop', -.4, -8), (270.8, 'pop', .5, -6), *[(277 + i, 'coin', .3 + i * .12, -16) for i in range(3)], (282, 'slam', 0, -9), (284.6, 'coin', .2, -13), (287.2, 'pop', .5, -4), (295, 'slam', 0, -6), *[(296.6 + i * .5, 'block', .1, -5) for i in range(5)], (300, 'stamp', .1, 0), *[(305 + i * .45, 'thud', 0, -7 + i * .3) for i in range(10)], (316, 'swoosh', 0, -6), (322, 'stamp', 0, 2),
    (329.8, 'clang', .4, 1), (336.4, 'tick', .4, 0), (337, 'coin', .4, -7), (340.5, 'down', 0, -1), *[(353.3 + i * .07, 'pop', -.8 + i * .23, -7) for i in range(8)], (356.3, 'swoosh', -.3, -6), *[(361.9 + 2 * i, 'flip', -.7 + i * .2, -5) for i in range(8)], *[(378.5 + i, 'pat', 0, -5) for i in range(4)], *[(387.7 + i * .43, 'key', .4, -7) for i in range(7)], (391.8, 'tick', .4, -1), (396.4, 'clang', .4, 0), (399.7, 'pop', .5, -4), (418, 'stamp', .2, 1), (424, 'smallgong', 0, -2), (429, 'cheer', 0, -3), (430.7, 'coin', 0, -5), (432.6, 'stamp', 0, -2), (433.5, 'pop', .5, -4), (442, 'shut', 0, 1), (6, 'open', 0, 0)]
def sound(kind):
    n = lambda s: rng.standard_normal(int(SR * s))
    if kind in ('slam', 'pop', 'scratch', 'slap', 'coin', 'pounce', 'cheer'): return noise(kind, rng)
    if kind == 'stamp': return [(drum(33, .6, 1.2), 0, 2), (F.strike(rng, 'wood', 260, 'box', 9, .9, secs=.2), 0, 0), (fade(band(n(.12), 500, 3800) * np.exp(-clock(.12) * 40), .0005, .02), 0, -3)]
    if kind == 'swoosh': t = clock(.42); return [(fade(band(n(.42)[:len(t)], 500, 5200) * np.sin(np.pi * t / .42) ** 2, .01, .05), -.12, 0)]
    if kind == 'clang': t = clock(1.1); return [(fade(sum(np.sin(2 * np.pi * f * t) * a * np.exp(-t * d) for f, a, d in ((523, 1, 5), (1244, .6, 7), (2110, .5, 9), (3310, .3, 13), (4620, .2, 18))), .0008, .1), 0, 0), (drum(41, .3), 0, -3), (fade(band(n(.05), 2000, 9000) * np.exp(-clock(.05) * 90), .0005, .01), 0, -2)]
    if kind == 'block': return [(block(rng.uniform(700, 1050)), 0, 0)]
    if kind == 'tick': return [(F.tap(rng, .7), 0, 0), (block(1320), .004, -9)]
    if kind == 'flip': t = clock(.16); return [(fade(band(n(.16)[:len(t)], 900, 6000) * np.sin(np.pi * t / .16), .004, .02), -.05, -4), (block(620), .10, 0)]
    if kind == 'paper': return [(F.sheet(rng, 7, .30), -.03, 0), (fade(band(n(.05), 700, 4000) * np.exp(-clock(.05) * 90), .0005, .01), .1, -5)]
    if kind == 'wrong': return [(pulse(47, .34, .5, 2600), 0, 0), (pulse(48, .34, .5, 2600), 0, -2)]
    if kind == 'open': t = clock(1.6); return [(fade(band(n(1.6)[:len(t)], 90, 900) * np.interp(t, [0, .3, 1.6], [.2, 1, 0]), .01, .3), 0, -2), (fade(np.sin(2 * np.pi * np.cumsum(np.interp(t, [0, 1.6], [70, 180]) * (1 + .3 * np.sin(2 * np.pi * 23 * t))) / SR) * np.interp(t, [0, .2, 1.2, 1.6], [0, .4, .2, 0]), .01, .2), 0, -8)]
    if kind == 'shut': return [(drum(26, 2.4, 1.4), 0, 3), (F.strike(rng, 'wood', 120, 'box', 12, .9, secs=.7), 0, 0), (gong(3.), .01, -10)]
    if kind == 'boing': t = clock(.6); return [(fade(np.sin(2 * np.pi * np.cumsum(300 + 160 * np.sin(2 * np.pi * 11 * t) * np.exp(-t * 4)) / SR) * np.exp(-t * 5), .002, .1), 0, 0)]
    if kind == 'key': return [(F.key(rng, .15), 0, 0)]
    if kind == 'bell': t = clock(1.4); return [(fade(sum(np.sin(2 * np.pi * f * t) * a * np.exp(-t * d) for f, a, d in ((2093, 1, 4), (4180, .4, 7), (6300, .2, 11))), .0006, .2), 0, 0)]
    if kind == 'slash': t = clock(.5); return [(fade(band(n(.5)[:len(t)], 2500, 11000) * np.exp(-((t - .09) / .05) ** 2), .004, .05), -.08, 0), (fade(sum(np.sin(2 * np.pi * f * t) * np.exp(-t * 9) for f in (2900, 4150, 5230)) / 3, .001, .1), .03, -4)]
    if kind == 'thud': return [(F.strike(rng, 'card', 300, 'plate', 9, .9, secs=.14), 0, 0), (drum(38, .3), 0, -3)]
    if kind == 'down': t = clock(1.); return [(fade(np.sin(2 * np.pi * np.cumsum(np.interp(t, [0, 1], [420, 50])) / SR) * np.exp(-t * 2.4), .003, .2), 0, 0), (drum(30, 1.2), 0, 0)]
    if kind == 'pat': t = clock(.14); return [(fade(band(n(.14)[:len(t)], 160, 1200) * np.exp(-t * 36), .003, .03), 0, 0)]
    if kind == 'smallgong': return [(small_gong(), 0, 0)]
    raise ValueError(kind)
SMALL = 'tick paper flip key block pat pop swoosh coin bell thud'.split()                # over in a moment: they need a higher peak to be heard at all
def effects():
    out = np.zeros((N + 4 * SR, 2))
    for b, kind, pan, d in CUES:
        for y, late, more in sound(kind): e = np.sqrt((y ** 2).max() + 1e-9); put(b + late / BEAT, y / e * (.42 if kind in SMALL else .24) * 10 ** ((d + more) / 20), 1., pan * .7, out)
    return out[:N]
def file(line, who=None): return f"{who or line['who']}-{line['key']}"
def voices(folder):
    alone = [(line['at'] * BEAT, file(line), line['from'], 0) for line in LINES if line['who'] != 'all']; crowd = [(line['at'] * BEAT + (.0 if who == 'gemini' else (i % 4) * .018), file(line, who), (i - 3.5) / 4, -7) for line in LINES if line['who'] == 'all' for i, who in enumerate(WHO)]
    a, under = party.choir(folder, sorted(alone), LENGTH); out = a.copy()
    for at, name, pan, d in crowd:                                    # everybody at once: party.choir would refuse them
        y = band(party.loud(read(Path(folder) / f'{name}.wav')), 110, 15000) * 10 ** (d / 20); s = int(round(at * SR)); y = y[:len(out) - s]; out[s:s + len(y)] += np.stack([y * np.cos((pan * .6 + 1) * np.pi / 4), y * np.sin((pan * .6 + 1) * np.pi / 4)], 1) * 1.414; under[s:s + len(y)] = np.maximum(under[s:s + len(y)], .8)
    return out[:N], under[:N]
def timing(folder, to):
    """seconds, and the loudness of every sixtieth of a second from 0 to 1"""
    said = {}
    for line in LINES:
        for who in (WHO if line['who'] == 'all' else [line['who']]):
            x = read(Path(folder) / f'{file(line, who)}.wav'); e = np.array([np.sqrt((x[i:i + 800] ** 2).mean()) for i in range(0, len(x), 800)]); e = np.convolve(np.r_[0, e, 0], [.25, .5, .25], 'valid'); said[file(line, who)] = {'seconds': round(len(x) / SR, 3), 'loud': [round(float(v), 3) for v in np.clip(e / (np.sort(e)[int(len(e) * .92)] + 1e-9), 0, 1)]}
    Path(to).write_text(json.dumps(said)); at = -9.
    for line in LINES:
        if line['who'] == 'all': continue
        if line['at'] * BEAT < at + .04: print(f"{file(line)} starts {at - line['at'] * BEAT:.2f} s too early")
        at = line['at'] * BEAT + said[file(line)]['seconds']
    print(len(said), 'lines')

if __name__ == '__main__':
    if sys.argv[1] == '--timing': timing(sys.argv[2], sys.argv[3]); raise SystemExit
    import orchestra, listen
    compose(); music = mixed[:N]; folder = next((a[9:] for a in sys.argv if a.startswith('--voices=')), None); music = band(music, 28, 15500) if music.ndim == 1 else np.stack([band(music[:, i], 28, 15500) for i in (0, 1)], 1)
    level = np.sqrt(np.convolve((music ** 2).mean(1), np.ones(9600) / 9600, 'same')); music = music * (np.clip(level / .10, 1, None) ** -.45)[:, None]; music *= F.gain(-20 - 10 * np.log10((F.k_weight(music) ** 2).sum(1).mean()))
    room = F.room(1.4, 1.8, 5, bright=6000); music = music + F.convolve(music, room)[:N] * F.gain(-15); fx = effects(); fx = fx + F.convolve(fx, room)[:N] * F.gain(-14); speech = np.zeros((N, 2))
    if folder: speech, under = voices(folder); music *= (1 - .58 * under)[:, None]; fx *= (1 - .25 * under)[:, None]; speech = (speech + F.convolve(speech, F.room(.5, .6, 3, bright=7000))[:N] * F.gain(-17)) * F.gain(4)
    x = music + fx + speech; end = int(1.2 * SR); x[-end:] *= np.linspace(1, 0, end)[:, None] ** 1.5; x[:96] *= np.linspace(0, 1, 96)[:, None]
    base = Path(sys.argv[1]).with_suffix(''); [np.save(f'{base}-{name}.npy', part_.astype('f4')) for name, part_ in (('music', music), ('fx', fx), ('voices', speech))]
    x, red = orchestra.master(x, -14.5, -1.2); orchestra.write_wav(sys.argv[1], x); L = listen.loudness(x); print('%.3f s, %.1f LUFS, range %.1f, true peak %.2f dB, limiter at most %.1f dB' % (len(x) / SR, L['integrated'], L.get('range', 0), listen.true_peak(x), -red))
