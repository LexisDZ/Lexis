"""score1.py - music and sound for the first Lexis film, fifth cut (238 s), in the style of its first cut: warm synthetic pads, a felt piano, plucked runs, a slow beat.
Everything is made from arithmetic, no recordings, so there is nothing to license.
usage: python -I score1.py <cues.json from promo/first/cues.mjs> <out.wav> [music|fx] [--voices=<folder from voices.py>]        needs party.py, foley.py, sampleprep.py, orchestra.py (master only), listen.py beside it

THE GRID.  120 beats a minute and no rubato: the film counts the same beats (promo/first/timeline.js), so whatever lands in the picture lands here. All times are beats, counted from
the word book; the string that opens the film is plucked before that, on the beats -7, -6 and -4.
Before the 56th beat the characters come on for 80 beats (party.py). What is written here keeps its number, and the times beside it are those of the film without them: `film` moves it.
The beats of that part are 1000, 1001 ...
THE TUNE.  D F# A E F#, from the first cut: hinted at 0:10, whole when the phone lights up (0:27), four notes for the four things the Agent does (0:36),
broken in the minor when it looks back (1:52), told by two people at once (2:08), at twice the speed on a pulse wave when the characters come on (0:34 of the film), five new languages take one note each (3:14), and with everything at 3:24.
THE ORDER.  0:56 seven notes of the scale come in disorder; each card that finds its place sounds its own step, until the octave closes. 1:04 every jump of the word is a wider leap.
"""
import sys, os, site, json; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path += [site.getusersitepackages(), HERE]
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import foley as F
import party

SR, BEAT, LENGTH, LEAD = 48000, .5, 238., 8; N = int(SR * LENGTH)
rng = np.random.default_rng(12); hz = F.hz
loudly = np.zeros((N, 2))                                                                  # the characters' part goes past the hall and the slow gain
dry, wet, pads, duck = np.zeros((N, 2)), np.zeros((N, 2)), np.zeros((N, 2)), np.ones(N)       # straight to the mix, into the hall, and what the kick pushes aside
GAP, ROOM = 56, 80
film = lambda beat: beat - 1000 + GAP if beat >= 1000 else beat + ROOM if beat >= GAP - .01 else beat
when = lambda beat: int(round((film(beat) + LEAD) * BEAT * SR))                                # a beat, in samples of the film
def beat_at(sec): b = sec / BEAT - LEAD + .01; return b if b < GAP else 1000 + b - GAP if b < GAP + ROOM else b - ROOM  #                                              # a second of the film, in beats
clock = lambda seconds: np.arange(int(SR * seconds)) / SR
sine = lambda f, t: np.sin(2 * np.pi * f * t)

# ---------------------------------------------------------------- the instruments of the first cut
def fade(y, start=.002, end=.01):
    a, b = max(1, int(SR * start)), max(1, int(SR * end)); shape = np.ones(len(y)); shape[:a] = np.linspace(0, 1, a); shape[-b:] *= np.linspace(1, 0, b); return y * (shape if y.ndim == 1 else shape[:, None])
def band(y, low, high, slope=1.5):
    n = 1 << int(np.ceil(np.log2(len(y) + 64))); f = np.fft.rfftfreq(n, 1 / SR) + 1e-3; g = 1 / (1 + (low / f) ** (2 * slope)) / (1 + (f / high) ** (2 * slope)); return np.fft.irfft(np.fft.rfft(y, n, axis=0) * (g if y.ndim == 1 else g[:, None]), n, axis=0)[:len(y)]
def swept(seconds, start, end, width=1.1):
    """Noise whose colour moves from one frequency to another."""
    size, hop, total = 2048, 512, int(SR * seconds); out, window = np.zeros(total + size), np.hanning(size); f = np.fft.rfftfreq(size, 1 / SR) + 1
    for q in range(0, total, hop): centre = start * (end / start) ** (q / total); out[q:q + size] += np.fft.irfft(np.fft.rfft(rng.standard_normal(size) * window) * np.exp(-(np.log2(f / centre) / width) ** 2), size) * window
    return out[:total] / 14
_felt = {}
def felt(midi, velocity=.6, seconds=5.):
    """A soft upright with felt on the hammers: few overtones, two strings slightly apart, a breath of wood."""
    key = (midi, round(velocity, 1), seconds)
    if key not in _felt:
        t, f0, out = clock(seconds), hz(midi), 0
        for n in range(1, 15):
            f = f0 * n * np.sqrt(1 + .00035 * n * n)
            if f > 9000: break
            level = n ** -1.25 * np.exp(-n * (.62 - .38 * velocity)) * (.75 if n % 7 == 0 else 1); decay = (.55 + .35 * n + f0 / 900) * .62
            for cents in (-.35, .4): out = out + level * np.sin(2 * np.pi * f * 2 ** (cents / 1200) * t + rng.uniform(0, 6.28)) * (.72 * np.exp(-decay * 1.9 * t) + .28 * np.exp(-decay * .42 * t))
        knock = band(rng.standard_normal(len(t)), 120, 900) * np.exp(-t * 60) * .10 * velocity; _felt[key] = fade((out * .55 + knock) * (1 - np.exp(-t * 420)), .001, .4) * velocity
    return _felt[key]
def pluck(midi, seconds=.9, bright=.5):
    t, out = clock(seconds), 0
    for n in range(1, 10): out = out + sine(hz(midi) * n, t) * n ** -1.4 * np.exp(-t * (5.5 + n * (4.6 - 3 * bright)))
    return fade(out * .5, .002, .05)
def silk(midi, seconds=3.4, force=.7):
    """One string of a long zither: a finger's noise, overtones that die one after the other, and the left hand that leans into the note."""
    t, out = clock(seconds), 0; lean = 2 ** ((.35 * np.exp(-t * 26) + .16 * np.sin(2 * np.pi * 4.6 * t) * np.clip((t - .45) / .5, 0, 1) * np.exp(-t * .9)) / 12); turn = np.cumsum(hz(midi) * lean) / SR
    for n in range(1, 13): out = out + np.sin(2 * np.pi * n * turn * np.sqrt(1 + .00012 * n * n)) * abs(np.sin(n * np.pi * .19)) / n ** (1.75 - .5 * force) * np.exp(-t * (.75 + .42 * n))
    return fade(out * .9 + band(rng.standard_normal(len(t)), 700, 3600) * np.exp(-t * 95) * .12, .001, .5)
def bell(midi, seconds=2.6, hard=1.):
    t, f = clock(seconds), hz(midi); return fade((np.sin(2 * np.pi * f * t + 1.1 * hard * np.exp(-t * 7) * sine(f * 3.51, t)) * np.exp(-t * 2.3) + .25 * sine(f * 2.003, t) * np.exp(-t * 4)) * .85, .001, .2)
def kick(seconds=.5): t = clock(seconds); return fade(np.sin(2 * np.pi * (46 * t + 74 / 34 * (1 - np.exp(-t * 34)))) * np.exp(-t * 8.5) + band(rng.standard_normal(len(t)), 900, 4500) * np.exp(-t * 170) * .22, .001, .05)
def boom(seconds=4.5): t = clock(seconds); return fade(np.sin(2 * np.pi * (34 * t + 52 / 5.5 * (1 - np.exp(-t * 5.5)))) * np.exp(-t * 1.9) * .5 + band(rng.standard_normal(len(t)), 50, 900) * np.exp(-t * 5) * 1.2, .002, .6)
def snap(seconds=.22):
    t, out = clock(seconds), 0
    for late, level in ((0, .7), (.011, .55), (.022, 1)): s = np.clip(t - late, 0, None); out = out + (t >= late) * np.exp(-s * 55) * level
    return fade(band(rng.standard_normal(len(t)), 1100, 5200) * out, .0005, .03) * .8
def hat(seconds=.07, soft=70): t = clock(seconds); return fade(band(rng.standard_normal(len(t)), 6500, 13000) * np.exp(-t * soft), .001, .01) * .5
def bass(midi, seconds=.42):
    t, out = clock(seconds), 0
    for n in range(1, 13): out = out + sine(hz(midi) * n, t) / n * np.exp(-t * (3 + n * 2.6))
    return fade(np.tanh(out * 1.3) * .55, .003, .06)
def whoosh(seconds=.9, start=300, end=2600, peak=.6): t = clock(seconds) / seconds; return fade(swept(seconds, start, end, 1.)[:len(t)] * np.where(t < peak, (t / peak) ** 2.2, ((1 - t) / (1 - peak + 1e-9)) ** 1.5), .01, .03)

# ---------------------------------------------------------------- harmony: first beat, beats, chord, how loud, how bright, seconds until it is there
CHORDS = {'D': [50, 57, 62, 66, 69, 76], 'A': [49, 57, 61, 64, 69, 76], 'Bm': [47, 54, 62, 66, 69, 73], 'G': [43, 50, 59, 66, 69, 74], 'Em': [40, 52, 59, 62, 66, 71], 'F#': [42, 54, 59, 61, 66, 73], 'fog': [47, 53, 60, 61, 66, 72]}
ROOT = {'D': 38, 'A': 33, 'Bm': 35, 'G': 31, 'Em': 28, 'F#': 30, 'fog': 35}
PARTY = ('G A F#m Bm G A D Bm G A F#m Bm Em A G A ' + 'G A F#m Bm Em A D A ' + 'Bm G D A Bm G ' + 'G A F#m Bm Em A ' + 'D D').split()               # the way half of all anime songs go
HARMONY = [(-8, 4, 'D', .26, .12, 1.8), (-4, 3.75, 'G', .46, .30, .10),                                                                                                                      # 0:00 the string
    (0, 4, 'Bm', .46, .10, 1.), (4, 4, 'F#', .60, .30, .06), (8, 4, 'G', .85, .50, .06), (12, 4, 'Em', .62, .40, .3), (16, 4, 'A', .74, .62, .4), (20, 4, 'D', 1., .80, .05),              # 0:04 what it is
    (24, 4, 'Bm', .52, .16, .5), (28, 4, 'G', .52, .18, .5), (32, 4, 'Em', .52, .16, .5), (36, 3.75, 'F#', .62, .34, .5),                                                                      # 0:16 forgetting
    (40, 5, 'G', .55, .22, .8), (45, 7, 'D', 1., .80, .05), (52, 4, 'A', .74, .55, .4),                                                                                                        # 0:24 the phone
    (56, 4, 'Bm', .60, .46, .2), (60, 4, 'G', .62, .50, .3), (64, 4, 'D', .66, .54, .2), (68, 4, 'A', .62, .50, .3), (72, 4, 'Bm', .60, .50, .3), (76, 4, 'G', .62, .50, .3),                  # 0:32 it acts
    (80, 4, 'Em', .58, .40, .3), (84, 4, 'Bm', .60, .46, .3), (88, 4, 'G', .62, .50, .3), (92, 4, 'A', .66, .56, .3),                                                                          # 0:44 choosing
    (96, 2, 'D', .64, .50, .1), (98, 2, 'Bm', .58, .46, .2), (100, 2, 'G', .60, .48, .2), (102, 2, 'A', .62, .52, .2),                                                                           # 0:52 a new word
    (104, 4, 'G', .60, .42, .3), (108, 4, 'D', .64, .50, .3), (112, 4, 'G', .64, .52, .3), (116, 2, 'A', .66, .56, .2), (118, 2, 'D', .74, .60, .1), (120, 4, 'Bm', .66, .54, .2), (124, 4, 'A', .74, .66, .3),   # 0:56 order
    (128, 4, 'Bm', .46, .24, .3), (132, 4, 'F#', .54, .34, .2), (136, 4, 'G', .56, .42, .3), (140, 2, 'A', .60, .50, .2), (142, 2, 'D', .80, .66, .1),                                         # 1:08 the cards
    (144, 4, 'G', .66, .40, .5), (148, 4, 'A', .64, .45, .4), (152, 4, 'Bm', .62, .40, .4), (156, 4, 'D', .56, .34, .4),                                                                       # 1:16 the story
    (160, 5, 'Bm', .46, .18, .5), (165, 4.75, 'fog', .62, .55, .4), (170, 4, 'G', .92, .66, .04), (174, 4, 'D', .66, .50, .2), (178, 3, 'A', .72, .58, .3), (181, 3, 'D', .92, .74, .06),       # 1:24 the sentence
    (184, 4, 'G', .82, .60, .06), (188, 4, 'D', .86, .70, .06), (192, 4, 'A', .84, .70, .1), (196, 4, 'Bm', .82, .68, .1), (200, 2, 'G', .86, .72, .1), (202, 2, 'A', .92, .82, .1), (204, 4, 'D', 1., .84, .05),   # 1:36 by hand
    (208, 4, 'Bm', .58, .28, .3), (212, 3.75, 'F#', .66, .44, .4), (216, 4, 'Em', .80, .42, .05), (220, 4, 'G', .64, .42, .3), (224, 4, 'D', .76, .56, .1), (228, 4, 'A', .74, .60, .3),        # 1:48 it looks back
    (232, 4, 'D', .86, .68, .06), (236, 4, 'A', .82, .68, .1), (240, 4, 'Bm', .80, .64, .1), (244, 4, 'G', .90, .76, .1),                                                                      # 2:00 it changes
    (248, 4, 'Bm', .84, .60, .06), (252, 4, 'G', .84, .66, .1), (256, 4, 'D', .86, .70, .1), (260, 4, 'A', .84, .70, .1), (264, 2, 'G', .88, .76, .1), (266, 2, 'A', .96, .86, .1), (268, 4, 'D', 1.05, .88, .05),   # 2:08 two paths
    (272, 4, 'G', .72, .54, .3), (276, 4, 'A', .76, .62, .3),                                                                                                                                  # 2:20 two phones
    (280, 4, 'Bm', .60, .46, .2), (284, 4, 'G', .62, .48, .3), (288, 4, 'D', .66, .54, .2), (292, 3.75, 'A', .70, .62, .3),                                                                    # 2:24 a model of one's own
    (315, 5, 'A', .48, .40, 1.2),                                                                                                                                                               # 2:32 evidence: dry
    (320, 4, 'Bm', .64, .38, .1), (324, 4, 'G', .64, .42, .4), (328, 4, 'Em', .60, .38, .4), (332, 4, 'A', .62, .42, .4),                                                                       # 3:06 yours
    (336, 4, 'G', .66, .46, .3), (340, 4, 'D', .76, .58, .08), (344, 2, 'Bm', .76, .60, .1), (346, 2, 'A', .74, .60, .1), (348, 1, 'G', .62, .50, .1), (349, 4, 'D', 1., .82, .05), (353, 3, 'G', .74, .56, .3),                 # 3:14 other languages
    (356, 3.75, 'A', .70, .72, 1.6), (360, 4, 'D', 1.08, .88, .04), (364, 4, 'Bm', .84, .62, .2), (368, 4, 'G', .78, .54, .4),                                                                  # 3:24 home
    (372, 4, 'D', .54, .32, .5), (376, 4, 'G', .48, .26, .6), (380, 7, 'D', .46, .22, .7),
    (1000, 3, 'A', .10, .10, .5)] + [(1000 + b, 2, c, .20, .55, .05) for b, c in zip(range(4, 80, 2), PARTY)]                                                                                                      # 3:32 the names
CHORDS['F#m'], ROOT['F#m'] = [42, 54, 57, 61, 66, 73], 30
def chord_at(beat): return next((h[2] for h in reversed(HARMONY) if h[0] - 1e-6 <= beat), 'Bm')
def pad(job):
    """Six voices, each three slightly mistuned saws a side, behind a filter that breathes."""
    b, beats, name, level, bright, attack = job; rng = np.random.default_rng(abs(int(b * 1000))); at, until, release = b * BEAT, (b + beats) * BEAT, 1.1
    t = clock(until - at + release); shape = np.minimum(1, t / attack) ** 1.4 * np.clip((until - at + release - t) / release, 0, 1) ** 1.4; out = np.zeros((len(t), 2)); breathe = 1 + .18 * np.sin(2 * np.pi * .19 * (t + at))
    for i, midi in enumerate(CHORDS[name]):
        for side in (0, 1):
            for cents in (-6.5, .8, 7.2):
                f, phase = hz(midi) * 2 ** ((cents + side * 1.7) / 1200), rng.uniform(0, 6.28)
                for n in range(1, 13):
                    if f * n > 7000: break
                    out[:, side] += np.sin(2 * np.pi * f * n * t + phase * n) * np.exp(-(f * n / (760 + 4200 * bright)) ** 1.1) / n ** 1.05 * (.9 if i else .7)
    return b, out * (shape * breathe)[:, None], level * .040

# ---------------------------------------------------------------- playing: beats, not seconds
def put(bus, beat, y, gain=1., pan=0., later=0.):
    s = when(beat) + int(round(later * BEAT * SR))
    if y.ndim == 1: y = np.stack([y * np.cos((pan + 1) * np.pi / 4), y * np.sin((pan + 1) * np.pi / 4)], 1) * 1.414
    if 0 <= s < N: y = y[:N - s]; bus[s:s + len(y)] += y * gain
def both(beat, y, gain=1., pan=0., hall=.3, later=0.): put(dry, beat, y, gain, pan, later); put(wet, beat, y, gain * hall, pan, later)
def play(notes, level=.34, hall=.55):
    """felt piano: (beat, note, how firmly)"""
    for b, midi, v in notes: both(b, felt(midi, v), level * 1.5, (midi - 66) / 60, hall)
def echo(b, y, gain, pan, hall=.35, times=3):
    """what is plucked comes back three sixteenths later, on the other side, three times"""
    both(b, y, gain, pan, hall); [both(b, y, gain * .36 ** k, -pan if k % 2 else pan, .5, k * .75) for k in range(1, times + 1)]
def beat(first, last, full, quiet=1.):
    """A slow beat in halves: kick on one and before the two, snap on three. Its weight pushes the pads aside."""
    for b in np.arange(first, last):
        place = int(b) % 4
        for off, level in {0: [(0, 1)], 1: [(.5, .72)], 2: [], 3: [(.5, .45)] if full else []}[place]:
            put(dry, b + off, kick(), .52 * level * (1 if full else .78) * quiet); s, n = when(b + off), int(.34 * SR); duck[s:s + n] = np.minimum(duck[s:s + n], 1 - .42 * level * quiet * np.linspace(1, 0, n)[:max(0, N - s)] ** 1.6)
        for off in {0: [0], 1: [.5], 2: [.5], 3: [.5, .75] if full else [.5]}[place]: root = ROOT[chord_at(b + off + .01)] + 12; put(dry, b + off, bass(root + (12 if off == .75 else 0)), (.24 if full else .17) * quiet)
        if place == 2: both(b, snap(), (.34 if full else .24) * quiet, .05, .7)
        for k in range(4 if full else 2): both(b + k / (4 if full else 2), hat(), (.24 if k % 2 else .13) * (1 if full else .75) * quiet, .35 if k % 2 else -.3, .25)
def fill(b, level=.2):
    """the last half beat before something new"""
    for k in range(4): both(b - .5 + k / 8, snap(.12), level * (.45 + .18 * k), -.3 + .2 * k, .4)
WALK = [0, 2, 4, 3, 1, 4, 2, 5, 0, 3, 5, 2, 4, 1, 3, 2]
def run(first, last, level, bright, octave=12, step=.25, side=None):
    """A plucked run through the chord, in sixteenths."""
    for i in range(int(round((last - first) / step))):
        b = first + i * step; swell = .72 + .28 * np.sin(2 * np.pi * (b - first) / 8 - 1.2); echo(b, pluck(CHORDS[chord_at(b + .01)][1:][WALK[i % 16] % 5] + octave, .8, bright), level * swell * (1 if i % 4 == 0 else .68), .5 * np.sin(i * 2.1) if side is None else side)
def lead(notes, level=.2, bright=.7, hall=.6, pan=0.):
    """the plucked voice in front, with a small bell on top"""
    for b, midi, v in notes: echo(b, pluck(midi, 1.1, bright), level * v, pan, hall, 2); both(b, bell(midi + 12, 1.6, .35), level * .22 * v, -pan * .5, .9)
TUNE = [(0, 74, .7), (1, 78, .62), (2, 81, .75), (3, 76, .6), (4, 78, .6)]
def tune(b, up=0, more=0.): return [(b + at, midi + up, v + more) for at, midi, v in TUNE]

def compose():
    # 0:00 the string: the first three notes of the tune, a hand's breadth apart
    for b, midi, low, level, pan in ((-7, 62, 50, .34, -.35), (-6, 66, 54, .34, .2), (-4, 69, 45, .44, 0)): both(b, silk(midi, 3.6), level, pan, .8); both(b + .02, silk(low, 3.8, .5), level * .8, pan * .6, .7)
    both(-4, silk(38, 4.2, .5), .34, 0, .6); both(-4, bell(81, 3., .3), .045, .2, 1.)
    for b, beats, name, level, bright, _ in HARMONY:                                    # the floor
        t = clock(beats * BEAT); f = hz(ROOT[name] + (12 if ROOT[name] < 31 else 0)); put(dry, b, fade((sine(f, t) + .18 * sine(2 * f, t)) * (1 - np.exp(-t * 14)) * (.45 + .55 * np.exp(-t * 1.6)), .01, .12), (.75 if bright > .4 else .45) * .125 * (b >= 4))
    # 0:04 a heartbeat, a light, four people, one Agent
    for b in (0, 1, 2, 3): t = clock(.3); put(dry, b, fade(sine(52, t) * np.exp(-t * 17), .004, .05), .34 if b % 2 == 0 else .22)
    play([(1, 71, .5), (2, 66, .4), (4, 54, .55), (4, 61, .5), (5, 73, .45), (6, 66, .4), (8, 43, .75), (8, 55, .7), (8, 62, .6), (9, 71, .45), (10, 66, .4), (16.5, 73, .5), (17.5, 76, .5), (18.5, 81, .55)], .36)
    play([(12, 74, .6), (13, 78, .58), (14, 81, .65), (15, 76, .55), (16, 78, .5)], .36); run(12, 20, .085, .35); run(20, 23.5, .12, .55); beat(16, 20, False, .7); fill(20, .16); beat(20, 23, False)
    play([(20, 38, .85), (20, 50, .8), (20, 57, .7), (20, 81, .6), (21, 86, .55), (22, 78, .45), (23, 74, .4)], .40)
    # 0:16 a word is lost: the piano is alone, and plays fewer and fewer notes
    play([(24, 47, .5), (25, 62, .45), (26, 59, .4), (28, 54, .45), (28, 66, .4), (30, 69, .45), (31, 74, .4), (32, 71, .4), (34, 66, .35), (36, 73, .5), (37, 66, .4), (38, 61, .45)], .36)
    for i in range(44): both(28 + rng.beta(1.3, 1.6) * 8, bell(int(rng.choice([86, 90, 93, 95, 98])), 1.4, .5), rng.uniform(.005, .018), rng.uniform(-.8, .8), .9)
    # 0:24 the phone, the tune
    play([(40, 55, .4), (42, 62, .4), (43, 66, .4), (45, 38, .8), (45, 50, .8), (45, 57, .7)] + tune(46) + [(52, 57, .5), (53, 73, .45), (54, 76, .45), (55, 69, .4)], .40); both(45, bell(86, 3, .6), .06, .2, 1.); run(48, 56, .06, .35)
    # 0:32 it acts: the beat begins
    beat(56, 80, False); run(56, 80, .115, .45); lead([(62, 74, .6), (64, 74, .9), (65, 78, .9), (66, 81, 1.), (67, 76, .9), (68, 78, .8), (72, 78, .5), (73, 81, .7), (74, 83, .6), (76, 81, .5), (77, 78, .5), (78, 74, .5)], .17)
    # 0:44 choosing
    beat(80, 96, False); run(80, 95, .11, .45); play([(80, 52, .5), (80, 71, .45), (82, 74, .45), (91, 78, .5), (92, 76, .5), (93, 73, .45), (94, 69, .45)], .32); lead([(b, m, .5) for b, m in zip((86.7, 87.4, 88.1, 88.8, 89.5), (74, 78, 78, 81, 83))], .12)
    # 0:52 a new word: it comes down five times, and every time it is the next note of the tune
    beat(96, 104, False, .85); run(96, 104, .085, .45); play([(96, 50, .5), (96, 74, .6), (98, 78, .52), (99, 81, .6), (100, 76, .5), (101, 78, .56), (103, 73, .35)], .28); lead([(96, 74, .8), (98, 78, .75), (99, 81, .85), (100, 76, .75), (101, 78, .95)], .085)
    # 0:56 order out of disorder, then wider and wider leaps
    beat(105, 127.5, False, .9); run(112, 120, .07, .3); run(120, 128, .10, .5)
    steps = [74, 76, 78, 79, 81, 83, 85]; lead([(104 + i * .5, steps[q], .55) for i, q in enumerate((4, 1, 6, 0, 3, 5, 2))], .15, .4); lead([(b, m, .95) for b, m in zip((109, 110, 111, 113, 114, 115, 116), steps)] + [(118, 86, 1.1)], .19); play([(118, 50, .6), (118, 62, .5), (118, 74, .5)], .34)
    lead([(121, 71, .8), (122, 74, .85), (123.5, 78, .9), (125, 81, .95), (127, 88, 1.)], .20)
    # 1:08 the cards: only a pulse, until the answer is right
    for b in range(128, 142): both(b, hat(.04, 130), .10, .25, .1); b % 2 or put(dry, b, bass(ROOT[chord_at(b + .01)] + 12, .3), .13)
    play([(128, 47, .5), (128, 66, .45), (130, 62, .4), (132, 54, .5), (134, 61, .35), (135, 59, .35)], .32); lead([(136.25 + i * .25, m, .45 + .04 * i) for i, m in enumerate((62, 66, 67, 69, 71, 74, 76, 78, 79, 81))], .13, .3); play([(142.5, 50, .7), (142.5, 62, .6), (142.5, 78, .5)], .36); beat(136, 142, False, .6)
    # 1:16 the story: no beat
    play([(144, 43, .5), (144, 59, .45), (145, 71, .5), (146, 74, .5), (147, 78, .55), (148, 57, .5), (148, 81, .62), (149, 83, .6), (150, 85, .62), (151, 81, .5), (152, 47, .5), (152, 78, .55), (153, 74, .5), (154, 73, .45), (155, 69, .45), (156, 50, .5), (156, 66, .45), (157, 69, .45), (158, 74, .4)], .36); run(148, 158, .06, .25)
    # 1:24 the sentence: fog, a cut, and one part after the other
    play([(160, 47, .4), (160.5, 66, .4), (162, 69, .4), (163, 73, .35)], .30)
    for i in range(44): both(165 + 4.6 * (i / 44) ** .75, pluck(int(rng.choice([65, 66, 71, 72, 77, 78, 83, 84])), .24, .5), .018 + .0009 * i, rng.uniform(-.9, .9), .35)
    play([(170, 43, .85), (170, 55, .8), (170, 62, .7), (171, 74, .55), (172, 78, .55), (173, 81, .55), (181, 50, .7), (181, 81, .6), (182, 78, .5)], .38); lead([(174 + i, m, .9) for i, m in enumerate((74, 78, 81, 85, 88, 88))][:5] + [(179, 81, .9)], .18)
    beat(174, 184, False); run(174, 183.5, .10, .5); run(181, 183.5, .05, .7, 24); fill(184, .2)
    # 1:36 by hand: a new screen every two beats
    beat(184, 204, True); fill(188); run(184, 204, .135, .6); run(196, 204, .06, .8, 24)
    lead([(188, 78, 1.), (188.75, 81, .7), (189.5, 86, .9), (190.5, 81, .7), (191, 78, .7), (192, 76, 1.), (192.75, 81, .7), (193.5, 85, .9), (194.5, 81, .7), (195, 76, .7), (196, 78, 1.), (196.75, 83, .7), (197.5, 86, .9), (198.5, 85, .7), (199, 83, .7), (200, 86, 1.), (200.75, 83, .7), (201.5, 81, .8), (202, 85, 1.), (202.75, 88, .8), (203.5, 85, .8)], .20)
    beat(204, 207, False); run(204, 208, .12, .6); play([(204, 38, .9), (204, 50, .8), (204, 57, .7)] + tune(204), .40)
    # 1:48 it looks back: the tune in the minor, with a hole in it, then mended
    play([(208, 47, .6), (209, 62, .5), (210, 66, .5), (211, 69, .5), (212, 54, .5), (213, 73, .5), (214, 78, .45), (216, 40, .85), (216, 52, .75), (217, 71, .55), (218, 74, .55), (220, 43, .6), (220, 71, .5), (221, 74, .5), (222, 78, .5)], .36)
    for i in range(36): both(208.3 + rng.beta(1.2, 2.4) * 5, pluck(int(rng.choice([74, 78, 81, 85, 86])), .3, .15), rng.uniform(.010, .026), rng.uniform(-.95, .95), .6)
    beat(218, 224, False, .8); beat(224, 231.5, False); run(220, 232, .09, .45); play([(225, 50, .75), (225, 62, .7)] + tune(225), .38); fill(232)
    # 2:00 it changes
    beat(232, 248, True); run(232, 248, .15, .65); run(240, 248, .07, .8, 24); lead([(234 + i * .5, m, .9) for i, m in enumerate((74, 78, 81, 86, 88))], .19); play([(232, 74, .6), (233, 69, .5)] + tune(236, 7) + [(241, 78, .6), (242, 74, .5), (244, 83, .7), (245, 81, .7), (246, 86, .6), (247, 78, .5)], .34); fill(248)
    # 2:08 two paths: the same beat, two people, one on the left and one on the right
    beat(248, 268, True, .95); run(248, 260, .085, .5, 0, .5, -.75); run(248.25, 260, .075, .7, 12, .5, .75); run(260, 268, .14, .65)
    LEFT = [(252, 71), (253, 74), (254, 78), (255, 74), (256, 69), (257, 74), (258, 78), (259, 74), (260, 73), (261, 76), (262, 73), (263, 69), (264, 74), (265, 79), (266, 76), (267, 81)]; RIGHT = [(252.5, 83), (253.5, 86), (254.5, 81), (255.5, 79), (256.5, 81), (257.5, 78), (258.5, 86), (259.5, 81), (260.5, 85), (261.5, 81), (262.5, 88), (263.5, 85), (264.5, 83), (265.5, 86), (266.5, 85), (267.5, 88)]
    for b, m in LEFT: both(b, felt(m, .6, 3.), .52, -.75, .5)
    for b, m in RIGHT: echo(b, pluck(m, 1., .75), .17, .75, .5, 1); both(b, bell(m + 12, 1.4, .3), .035, .75, .8)
    fill(268, .24); play([(268, 38, .95), (268, 50, .9), (268, 57, .8)] + tune(268, 0, .1), .42); run(268, 272, .10, .6)
    # 2:20 two phones
    beat(272, 280, False, .85); run(272, 280, .10, .5); play([(273, 74, .55), (274, 78, .55), (275, 81, .6), (276, 76, .5), (277, 73, .5), (278, 69, .45)], .34)
    # 2:24 a model of one's own
    beat(280, 295.5, False); run(280, 295.5, .105, .5); lead([(282, 78, .7), (282.5, 81, .7), (283, 83, .75), (283.5, 85, .75), (284, 86, .8), (291, 86, 1.), (293, 85, .6), (294, 81, .6), (295, 76, .6)], .16)
    # 2:32 evidence: everything stops, and what is left is exact
    both(296, felt(62, .75), .40, 0, .25)
    for b in range(298, 316): low = [38, 45, 38, 47, 38, 45, 40, 45][b % 8]; both(b, pluck(low + 12, .32, .2), .26, -.1, .08); both(b + .5, pluck(low + 24, .2, .1), .12, .2, .1); both(b, hat(.03, 160), .10, .25, .05); both(b + .5, hat(.03, 200), .06, -.25, .05); b % 2 and both(b, snap(), .13, .08, .22)
    for i, m in enumerate((62, 66, 69)): both(306.5 + i * .5, pluck(m + 12, .7, .5), .24, -.4 + i * .2, .3)
    for i in range(12): both(313 + i / 6, pluck(62 + [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26][i], .3, .2), .08, -.5 + i * .07, .2)
    play([(316, 45, .8), (316, 57, .7), (317, 69, .55), (318, 73, .45)], .30, .4)
    # 2:44 not so serious: one last careful note, and then the tune at twice the speed
    play([(1000, 57, .35), (1000.75, 73, .35)], .22)
    at = 0
    for beats, stops, tuned_ in ((32, range(4, 33, 4), True), (16, (8, 16), True), (12, (12,), False), (12, (12,), True), (4, (), True)):       # eight entrances; what follows her about; one question; her words; everybody
        y = party.groove(beats, [(c, 2) for c in PARTY[at // 2:(at + beats) // 2]], stops=tuple(stops), end=False, **({} if tuned_ else {'tune': []})); s = when(1004 + at); y = y[:int(beats * BEAT * SR) + SR // 4]; y[-SR // 4:] *= np.linspace(1, 0, SR // 4)[:, None] ** 2; loudly[s:s + len(y)] += y; at += beats
    # 3:06 yours
    play([(320, 47, .75), (320, 59, .6), (320, 66, .5), (321, 50, .75), (321, 62, .6), (321, 69, .5), (322, 54, .85), (322, 66, .7), (322, 74, .6), (324, 43, .5), (326, 71, .4), (329, 78, .5), (330, 76, .45), (331, 74, .4), (332, 73, .4), (334, 69, .4), (335, 64, .35)], .38)
    for b in (320, 321, 322): both(b, boom(1.8), .22, 0, .3)
    # 3:14 later, other languages: one word, and each of the five takes the next note of the tune
    fill(336, .14); play([(336, 43, .6), (336, 59, .5), (336, 66, .5), (337, 71, .4), (338, 69, .4), (339, 66, .4)], .36); run(336, 353, .10, .5); beat(340, 348, False, .9)
    for k, (b, m, low) in enumerate(((340, 74, 50), (342, 78, 50), (344, 81, 47), (346, 76, 45), (349, 78, 38))): play([(b, m, .68 + .04 * k), (b, m - 12, .5), (b, low, .6 + .06 * k)], .40); lead([(b, m, .95), (b + .75, m + 12, .5)], .17); both(b, bell(m + 12, 2.4, .4), .06, (k - 2) * .3, 1.)
    play([(349, 50, .8), (349, 57, .7)], .40); beat(349, 353, True, .9); run(349, 353, .05, .8, 24); play([(353, 43, .55), (353, 59, .5), (354, 74, .45), (355, 71, .4)], .34)
    # 3:24 home
    run(356, 359.75, .09, .55); run(358, 359.75, .06, .8, 24); play([(360, 38, .95), (360, 50, .9), (360, 57, .8)] + tune(361, 0, .12) + [(366, 83, .6), (367, 81, .55), (368, 43, .5), (368, 78, .5), (369, 76, .45), (370, 74, .45)], .44); lead(tune(361), .13); beat(361, 368, False, .85); run(360, 371, .10, .5); run(360, 364, .05, .8, 24)
    for i, m in enumerate((74, 81, 86, 90, 93, 98)): both(360 + i * .125, bell(m, 3., .4), .05, -.6 + i * .24, 1.)
    # 3:32 the names
    play([(372, 50, .5), (372, 74, .5), (373, 69, .42), (374, 66, .42), (376, 43, .4), (376, 71, .45), (377, 66, .4), (378, 62, .4), (380, 38, .5), (380, 50, .5), (380, 62, .48), (381, 69, .35), (382, 74, .3), (384, 78, .25)], .36)

def music():
    compose()
    with ProcessPoolExecutor() as pool: [put(pads, b, y, g) for b, y, g in pool.map(pad, HARMONY)]
    t = clock(3.6); tail = np.random.default_rng(5).standard_normal((len(t), 2)); early, late = band(tail, 220, 7500) * np.exp(-t * 2.1)[:, None], band(tail, 220, 2600) * np.exp(-t * 1.35)[:, None]; impulse = (early * .55 + late * .6) * np.minimum(1, t / .018)[:, None]; impulse /= np.sqrt((impulse ** 2).sum(0))
    p = pads * duck[:, None]; x = dry + band(p, 90, 9000) + F.convolve(wet + p * .35, impulse) * .62
    hush = np.ones(N); soft = int(.03 * SR)
    for b, beats in ((-.25, .25), (39.75, .25), (169.75, .25), (215.75, .25), (295.75, .25), (1002.9, 1.1), (1079.8, .2), (359.75, .25)): a, z = when(b), when(b + beats); hush[a:z] = .06; hush[a - soft:a] = np.linspace(1, .06, soft); hush[z - 240:z] = np.linspace(.06, 1, 240)       # a breath of silence before what lands
    x *= hush[:, None]; n = 1 << int(np.ceil(np.log2(N))); f = np.fft.rfftfreq(n, 1 / SR); lift = np.clip(f / 260, 1, 30) ** .20 * np.where(f < 90, .8, 1) * (1 - .26 * np.exp(-(np.log2((f + 1) / 720) / .8) ** 2)); x = np.fft.irfft(np.fft.rfft(x, n, axis=0) * lift[:, None], n, axis=0)[:N]
    b = np.arange(N) / SR / BEAT - LEAD; x *= np.interp(b, [film(q) for q in (295.9, 296.1, 315, 316)], [1, 2., 2., 1])[:, None]; x += loudly * 1.55                                                                                                             # the dry part sits closer
    reach = int(.2 * SR); c = np.cumsum(np.r_[np.zeros(1), np.pad((x ** 2).mean(1), (reach // 2, reach - reach // 2 - 1), 'edge')]); level = np.sqrt((c[reach:] - c[:-reach]) / reach + 1e-9); return x * (np.clip(level / .16, 1, None) ** -.38)[:, None]

# ---------------------------------------------------------------- what the picture does
def tuned(sec, near):
    """the note of the harmony that is nearest to this height"""
    here = {m % 12 for m in CHORDS[chord_at(beat_at(sec))]}; return min((k for k in range(48, 108) if k % 12 in here), key=lambda k: abs(k - near))
# how far a sound stands over the music in its best half octave (dB), and between which peaks it stays
STAND = {**dict.fromkeys('text word air light dust lost fall'.split(), (3, -34, -21)), 'draw': (4, -30, -11), **dict.fromkeys('key card pass plate gate count roll off glass'.split(), (7, -27, -10)), **dict.fromkeys('page slide swipe flip'.split(), (7, -27, -5)), **dict.fromkeys('tap send stamp reject wrong bar lock cut blank'.split(), (10, -22, -7)), **dict.fromkeys('hop right'.split(), (8, -24, -11)), **dict.fromkeys('crash land bloom on split gather'.split(), (8, -18, -5)), **dict.fromkeys('rise mess'.split(), (5, -28, -14)),
    **dict.fromkeys('slam scratch'.split(), (11, -14, -3)), **dict.fromkeys('pop catch slap coin pounce swap'.split(), (10, -20, -6)), **dict.fromkeys('scribble reel'.split(), (8, -24, -9)), 'cheer': (7, -20, -8)}
# Who says what, on which beat of the characters' part, where from and how loud beside the others.
SAID = [(.6, 'claude-calm', 0, -4), (2.92, 'deepseek-drop', 0, 1), (4.37, 'deepseek-joke', .4, 0), (8.25, 'claude-joke', -.4, 0), (12.25, 'gpt-joke', .4, 2.5), (16.2, 'qwen-joke', -.4, 0), (20.3, 'kimi-joke', .4, 0), (24.25, 'glm-joke', -.4, 0), (28.2, 'gemini-joke', .4, 0), (32.1, 'grok-joke', -.4, 0), (36.75, 'deepseek-come', -.2, 0), (54.2, 'deepseek-tell', -.6, 0), (57.41, 'gpt-tell', 0, 0), (60.95, 'grok-tell', .6, 0), (71.3, 'deepseek-tsun', -.3, 0), *[(77 + i * .03, who + '-all', (i - 3.5) / 3.5, -7.5) for i, who in enumerate('deepseek claude gpt qwen kimi glm gemini grok'.split())]]
LATE = {'rise': None, 'gather': None, 'mess': 1.2, 'fall': .3}                       # these are loudest later than their cue
def stand_out(cues, log, music):
    """Every effect is set against the music as it is at that moment: no louder than needed, never lost."""
    n = 4320; f = np.fft.rfftfreq(8192, 1 / SR); edges = 100 * 2 ** (np.arange(15) / 2); w = np.r_[np.linspace(0, 1, 48), np.ones(n - 528), np.linspace(1, 0, 480)][:, None]; out = np.zeros((N + SR * 6, 2)); facts = []
    def bands(x): q = (abs(np.fft.rfft(x * w, 8192, axis=0)) ** 2).sum(1); return 10 * np.log10(np.array([q[(f >= a) & (f < c)].sum() for a, c in zip(edges, edges[1:])]) + 1e-9)
    for i, c in enumerate(cues):
        mine = [(s, y) for k, s, y in log if k == i]; first = min(s for s, _ in mine); whole = np.zeros((max(s + len(y) for s, y in mine) - first, 2))
        for s, y in mine: whole[s - first:s - first + len(y)] += y
        kind = c['kind']; at = int(round((c['t'] + (LATE.get(kind, 0) or 0)) * SR)) if LATE.get(kind, 0) is not None else first + int(np.argmax(np.convolve((whole ** 2).sum(1), np.ones(n), 'valid')))
        a = max(0, at - (n // 2 if LATE.get(kind) else 0)); cut = lambda x, o: np.vstack([np.zeros((max(0, o - a), 2)), x[max(0, a - o):max(0, a - o) + n], np.zeros((n, 2))])[:n]; have = bands(cut(whole, first)); d = have - bands(cut(music, 0)); d = d[have > have.max() - 14].max()
        want, low, high = STAND[kind]; want += 5 * np.log10(max(c['strong'], .1)) + 1; peak = 20 * np.log10(abs(whole).max() + 1e-9); g = float(np.clip(want - d, low - peak, high - peak)); whole = whole[:len(out) - first]; out[first:first + len(whole)] += whole * F.gain(g); facts.append((kind, c['t'], round(float(d + g), 1), round(float(peak + g), 1)))
    return out, facts
def effects(cues, over):
    """Every cue is a small sound of its own. A sound begins exactly at its cue; what moves towards it (air, gathering light) ends on a beat."""
    global rng; rng = np.random.default_rng(7); log, now = [], [0]
    def hit(y, sec, d, pan=0., peak=0.):
        """peak: seconds into the sound that have to fall on the cue. d: how loud against the other parts of the same cue"""
        y = F.level(y); s = int(round((sec - peak) * SR)); y = y * np.array(F.pan_law(pan * .8)) * F.gain(d)
        if s < 0: y, s = y[-s:], 0
        log.append((now[0], s, y))
    def breath(sec, secs, d, low=300, high=3000, pan=0., after=.35, width=.9): v = np.r_[np.linspace(.02, 1, max(2, int(secs * 30))) ** 1.6, np.linspace(1, .02, max(2, int(after * 30))) ** 2.2]; hit(F.air(rng, v, x=pan * .6, low=low, high=high, width=width, steep=26), sec, d, peak=secs)
    def ring(sec, near, d, hard=.45, pan=0., secs=1.6): hit(bell(tuned(sec, near), secs, hard), sec, d, pan)
    def spray(sec, d, count=6, low=74): notes = [k for k in range(low, 100) if k % 12 in {m % 12 for m in CHORDS[chord_at(beat_at(sec))][1:]}]; [hit(bell(k, 2.6, .4), sec + i * .0625, d - i * .7, -.6 + i * 1.2 / count) for i, k in enumerate(notes[::max(1, len(notes) // count)][:count])]
    for now[0], c in enumerate(cues):
        t, kind, pan, s = c['t'], c['kind'], c['pan'], c['strong']
        if kind == 'text': breath(t, .10, 0, 700, 4200, pan, .30, .7)
        elif kind == 'word': breath(t, .06, 0, 900, 4500, pan, .2)
        elif kind == 'key': hit(F.key(rng, .15), t, 0, pan); hit(F.strike(rng, 'plastic', rng.uniform(300, 380), 'plate', 4, .5, secs=.05), t, -5, pan)
        elif kind in ('tap', 'send'): hit(F.tap(rng, .55 + .3 * s), t, 0, pan); kind == 'send' and breath(t + .16, .14, -4, 500, 3800, pan, .4)
        elif kind == 'glass': ring(t, 84 + int(6 * s), 0, .5, pan, 2.); breath(t, .05, -9, 500, 1800, pan, .4)
        elif kind == 'plate': ring(t, 79, 0, .45, pan, 1.4); hit(F.thump(rng, 120, .2), t, -5, pan); breath(t, .05, -8, 500, 1600, pan, .35)
        elif kind == 'gate': hit(pluck(tuned(t, 72), .5, .4), t, 0, pan); breath(t, .10, -5, 500, 2400, pan)
        elif kind == 'pass': hit(pluck(tuned(t, 84), .9, .5), t, 0, pan)
        elif kind == 'reject': hit(bell(50, .7, 1.6), t, 0, pan); hit(bell(51, .7, 1.6), t, -4, pan); hit(F.lay((F.strike(rng, 'wood', 190, 'box', 10, .8, secs=.25), 0), (F.thump(rng, 90, .3), -3)), t, 0, pan)
        elif kind == 'slide': breath(t, .20, -3, 350, 3000, pan, .10); hit(F.strike(rng, 'plastic', 760, 'plate', 10, .6, secs=.2, rest=2), t, 0, pan)
        elif kind == 'hop': ring(t, 74 + int(20 * (s - .6)), 0, .5, pan, 2.); hit(F.thump(rng, 95, .28), t, 0, pan)
        elif kind == 'card': hit(F.strike(rng, 'card', rng.uniform(1300, 1700), 'plate', 8, .5 + .3 * s, secs=.06), t, 0, pan)
        elif kind == 'page': hit(F.sheet(rng, 7, .34), t, 0, pan, .03); hit(F.strike(rng, 'card', 640, 'plate', 8, .5, secs=.09), t, -1, pan)
        elif kind == 'stamp': hit(F.lay((F.strike(rng, 'rubber', 210, 'box', 8, .9, secs=.14), 0), (F.strike(rng, 'wood', 330, 'box', 9, .7, secs=.16), -5), (F.thump(rng, 78, .24), -2)), t, 0, pan)
        elif kind == 'bar': hit(pluck(tuned(t, 74 + int(12 * s)), .7, .5), t, 0, pan); hit(F.strike(rng, 'block', 300 + 160 * s, 'bar', 6, .6, secs=.3), t, -3, pan)
        elif kind in ('dust', 'lost'): ring(t, 93 + int(rng.integers(-5, 6)), 0, .5, pan, .7)
        elif kind == 'crash': hit(boom(3.), t, 3); hit(F.crumbs(rng, 'glass', 2300, 46, .9, .5), t, -4, pan); hit(whoosh(1.3, 5200, 500, .03), t, 0, pan)
        elif kind == 'land': hit(boom(5.), t, 3); hit(whoosh(1.6, 5600, 600, .03), t, 0); spray(t, -8)
        elif kind == 'bloom': hit(boom(3.4), t, 2); hit(whoosh(1.4, 5200, 700, .03), t, 0); spray(t, -6)
        elif kind == 'on': hit(boom(5.), t, 2); hit(whoosh(1.4, 5200, 700, .03), t, 0, .2); ring(t, 86, -8, .5, .2, 3.)
        elif kind == 'rise': m = 1.98 if c['scene'] != 'learning' else .98; hit(whoosh(m, 160, 4600, .96), t, 0)
        elif kind == 'gather': m = {'prologue': 1.98, 'forgetting': .73}.get(c['scene'], .9); hit(whoosh(m, 240, 5200, .95), t, 0); [hit(bell(tuned(t, 80 + 3 * i), .8, .4), t + m * (i / 8) ** .7, -14 + i, np.sin(i * 2.4) * .8 * (1 - i / 8)) for i in range(8)]
        elif kind == 'fall': breath(t + .3, .25, 0, 260, 1800, pan, .5)
        elif kind in ('air', 'light'): breath(t + .1, .35, 0, 260, 2400, pan, .6)
        elif kind == 'swipe': breath(t, .22, 0, 700, 6500, 0, .16); hit(F.strike(rng, 'phone', 1450, 'plate', 9, .7, secs=.10), t, 1); hit(F.thump(rng, 105, .16), t, -5)
        elif kind == 'wrong': [hit(bell(k, .9, 2.), t, d, pan) for k, d in ((53, 0), (54, -3))]; hit(F.thump(rng, 110, .2), t, -2, pan)
        elif kind == 'right': notes = [k for k in range(74, 100) if k % 12 in {m % 12 for m in CHORDS[chord_at(beat_at(t))][:4]}][:4]; [hit(bell(k, 1.8, .5), t + i * .0625, -i, pan + i * .08) for i, k in enumerate(notes)]
        elif kind == 'mess': breath(t + 1.2, 1.2, 0, 300, 3800, 0, .12)
        elif kind == 'cut': hit(F.strike(rng, 'steel', 2600, 'plate', 12, .7, secs=.5, rest=9), t, -3); hit(boom(3.), t, 3); breath(t, .10, 0, 900, 6000, 0, .25)
        elif kind == 'lock': hit(F.lay((F.strike(rng, 'steel', 1150, 'plate', 9, .6, secs=.12, rest=16), 0), (F.strike(rng, 'steel', 820, 'plate', 9, .7, secs=.16, rest=14), 0, .045), (F.thump(rng, 90, .24), 0)), t, 0, pan)
        elif kind == 'count': [hit(F.strike(rng, 'plastic', 1500, 'plate', 5, .4, secs=.04), t + .42 * (i / 12) ** .8, -4 + i * .3, pan) for i in range(13)]
        elif kind == 'roll': [hit(F.strike(rng, 'plastic', 1200, 'plate', 5, .4, secs=.05), t + i * .0625, 0, pan) for i in range(6)]
        elif kind == 'flip': breath(t, .16, -2, 400, 2800, pan, .12); hit(F.strike(rng, 'plastic', 540, 'plate', 9, .6, secs=.16), t, 0, pan)
        elif kind == 'split': hit(boom(3.), t, 3); breath(t, .05, 0, 400, 4000, -.7, .9); breath(t, .05, 0, 400, 4000, .7, .9)
        elif kind == 'draw': hit(F.rub(rng, np.r_[np.linspace(.2, 1, 14), np.linspace(1, .3, 22)], 'card', 900), t, 0)
        elif kind == 'blank': hit(F.strike(rng, 'card', 420, 'plate', 9, .8, secs=.12), t, 0); breath(t, .04, 0, 900, 6500, 0, .5)
        elif kind == 'off': hit(pluck(tuned(t, 78), .6, .4), t, 0); hit(F.key(rng), t, 2)
        elif kind in party.KINDS: [hit(y, t + late, d, pan) for y, late, d in party.noise(kind, rng, s)]
        else: raise ValueError(kind)
    out, facts = stand_out(cues, log, over); return (out + F.convolve(out, F.room(1.9, 2.4, 5, bright=5600)) * F.gain(-15))[:N], facts

if __name__ == '__main__':
    import orchestra, listen
    cues = json.load(open(sys.argv[1], encoding='utf-8'))['cues']; what = next((a for a in sys.argv[3:] if a in ('music', 'fx')), 'all'); base = os.path.splitext(sys.argv[2])[0]
    if '--keep-music' in sys.argv: tune_ = np.load(base + '-music.npy').astype(float)
    else: tune_ = music(); tune_ *= F.gain(-19 - 10 * np.log10((F.k_weight(tune_) ** 2).sum(1).mean())); np.save(base + '-music.npy', tune_.astype('f4'))
    said = next((a[9:] for a in sys.argv if a.startswith('--voices=')), None); speech = np.zeros((N, 2))
    if said: speech, under = party.choir(said, [((film(1000 + b) + LEAD) * BEAT, name, pan, d) for b, name, pan, d in SAID], LENGTH); tune_ = tune_ * (1 - .5 * under)[:N, None]; speech = F.convolve(speech[:N], F.room(.35, .5, 3, bright=7000))[:N] * F.gain(-19) + speech[:N]
    fx, facts = effects(cues, tune_); np.save(base + '-fx.npy', fx.astype('f4')); json.dump(facts, open(base + '-fx.json', 'w'))
    x = {'music': tune_, 'fx': fx}.get(what, tune_ + fx + speech * F.gain(2.5)); m = int(1.2 * SR); x[-m:] *= np.linspace(1, 0, m)[:, None] ** 1.5; x[:96] *= np.linspace(0, 1, 96)[:, None]; x, red = orchestra.master(x, -15., -1.2); orchestra.write_wav(sys.argv[2], x)
    L = listen.loudness(x); print('%.3f s, %.1f LUFS, range %.1f, true peak %.2f dB, limiter at most %.1f dB' % (len(x) / SR, L['integrated'], L.get('range', 0), listen.true_peak(x), -red))
