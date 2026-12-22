"""The score and every sound of the film, made from nothing but arithmetic, so there is nothing to license.
120 beats a minute, so a beat is 15 frames. The word evaluate is a tune of eight notes: the tune loses a note whenever the word loses a letter.
usage: score.py <out.wav>"""
import sys, wave
import numpy as np

SR, LENGTH, BEAT = 48000, 168.0, 0.5
N = int(SR * LENGTH)
rng = np.random.default_rng(12)
dry, wet = np.zeros((N, 2)), np.zeros((N, 2))      # straight to the mix, and into the hall
duck = np.ones(N)
hz = lambda midi: 440 * 2 ** ((midi - 69) / 12)
db = lambda x: 10 ** (x / 20)
clock = lambda seconds: np.arange(int(SR * seconds)) / SR

def put(bus, at, sound, gain=1.0, pan=0.0):
    start = int(round(at * SR))
    if start >= N or start < 0: return
    if sound.ndim == 1: sound = np.stack([sound * np.cos((pan + 1) * np.pi / 4), sound * np.sin((pan + 1) * np.pi / 4)], 1) * 1.414
    piece = sound[:N - start]; bus[start:start + len(piece)] += piece * gain
def both(at, sound, gain=1.0, pan=0.0, hall=0.3): put(dry, at, sound, gain, pan); put(wet, at, sound, gain * hall, pan)
def fade(sound, start=0.002, end=0.01):
    a, b = int(SR * start), int(SR * end); shape = np.ones(len(sound)); shape[:a] = np.linspace(0, 1, a); shape[-b:] *= np.linspace(1, 0, b)
    return sound * (shape if sound.ndim == 1 else shape[:, None])
def band(sound, low, high, slope=1.5):
    size = 1 << int(np.ceil(np.log2(len(sound) + 64))); spectrum, f = np.fft.rfft(sound, size, axis=0), np.fft.rfftfreq(size, 1 / SR) + 1e-3
    shape = 1 / (1 + (low / f) ** (2 * slope)) / (1 + (f / high) ** (2 * slope))
    return np.fft.irfft(spectrum * (shape if sound.ndim == 1 else shape[:, None]), size, axis=0)[:len(sound)]
def swept(seconds, start, end, width=1.1, power=1.0):
    """Noise whose colour moves from one frequency to another."""
    size, hop, total = 2048, 512, int(SR * seconds); out, window = np.zeros(total + 2048), np.hanning(2048); f = np.fft.rfftfreq(size, 1 / SR) + 1
    for at in range(0, total, hop):
        x = (at / total) ** power; centre = start * (end / start) ** x
        out[at:at + size] += np.fft.irfft(np.fft.rfft(rng.standard_normal(size) * window) * np.exp(-(np.log2(f / centre) / width) ** 2), size) * window
    return out[:total] / 14

cache = {}
def piano(midi, velocity=0.6, seconds=5.0):
    """A soft upright with felt on the hammers: few overtones, two strings slightly apart, a breath of wood."""
    key = (midi, round(velocity, 1), seconds)
    if key in cache: return cache[key]
    t, f0, out = clock(seconds), hz(midi), 0
    for n in range(1, 15):
        f = f0 * n * np.sqrt(1 + 0.00035 * n * n)
        if f > 9000: break
        level = n ** -1.25 * np.exp(-n * (0.62 - 0.38 * velocity)) * (0.75 if n % 7 == 0 else 1); decay = (0.55 + 0.35 * n + f0 / 900) * 0.62
        for detune in (-0.35, 0.4): out = out + level * np.sin(2 * np.pi * f * 2 ** (detune / 1200) * t + rng.uniform(0, 6.28)) * (0.72 * np.exp(-decay * 1.9 * t) + 0.28 * np.exp(-decay * 0.42 * t))
    knock = band(rng.standard_normal(len(t)), 120, 900) * np.exp(-t * 60) * 0.10 * velocity
    out = fade((out * 0.55 + knock) * (1 - np.exp(-t * 420)), 0.001, 0.4); cache[key] = out * velocity
    return cache[key]
def pluck(midi, seconds=0.9, bright=0.5):
    t, f0, out = clock(seconds), hz(midi), 0
    for n in range(1, 10): out = out + np.sin(2 * np.pi * f0 * n * t) * n ** -1.4 * np.exp(-t * (5.5 + n * (4.6 - 3 * bright)))
    return fade(out * 0.5, 0.002, 0.05)
def bell(midi, seconds=2.6, hard=1.0):
    t, f = clock(seconds), hz(midi)
    return fade((np.sin(2 * np.pi * f * t + 1.1 * hard * np.exp(-t * 7) * np.sin(2 * np.pi * f * 3.51 * t)) * np.exp(-t * 2.3) + 0.25 * np.sin(2 * np.pi * f * 2.003 * t) * np.exp(-t * 4)) * 0.85, 0.001, 0.2)
def kick(seconds=0.5):
    t = clock(seconds); return fade(np.sin(2 * np.pi * (46 * t + 74 / 34 * (1 - np.exp(-t * 34)))) * np.exp(-t * 8.5) + band(rng.standard_normal(len(t)), 900, 4500) * np.exp(-t * 170) * 0.22, 0.001, 0.05)
def boom(seconds=4.5):
    t = clock(seconds); return fade(np.sin(2 * np.pi * (34 * t + 52 / 5.5 * (1 - np.exp(-t * 5.5)))) * np.exp(-t * 1.9) * 0.50 + band(rng.standard_normal(len(t)), 50, 900) * np.exp(-t * 5) * 1.2, 0.002, 0.6)
def snap(seconds=0.22):
    t, out = clock(seconds), 0
    for late, level in ((0, 0.7), (0.011, 0.55), (0.022, 1)): s = np.clip(t - late, 0, None); out = out + (t >= late) * np.exp(-s * 55) * level
    return fade(band(rng.standard_normal(len(t)), 1100, 5200) * out, 0.0005, 0.03) * 0.8
def hat(seconds=0.07, soft=70): t = clock(seconds); return fade(band(rng.standard_normal(len(t)), 6500, 13000) * np.exp(-t * soft), 0.001, 0.01) * 0.5
def touch():
    t = clock(0.12); return fade(np.sin(2 * np.pi * (190 * t + 260 / 90 * (1 - np.exp(-t * 90)))) * np.exp(-t * 46) + band(rng.standard_normal(len(t)), 2200, 7000) * np.exp(-t * 420) * 0.35, 0.0005, 0.02)
def keytap(): t = clock(0.05); return fade(band(rng.standard_normal(len(t)), 1500 + rng.uniform(0, 900), 5200) * np.exp(-t * 170) + np.sin(2 * np.pi * rng.uniform(300, 380) * t) * np.exp(-t * 120) * 0.5, 0.0005, 0.01) * 0.6
def stamp():
    t = clock(0.5); return fade(np.sin(2 * np.pi * (74 * t + 60 / 40 * (1 - np.exp(-t * 40)))) * np.exp(-t * 17) + band(rng.standard_normal(len(t)), 300, 2600) * np.exp(-t * 62) * 0.8, 0.0005, 0.05)
def paper(seconds=0.42): t = clock(seconds); return fade(swept(seconds, 1500, 5200, 0.9)[:len(t)] * np.sin(np.pi * np.clip(t / seconds, 0, 1)) ** 1.4 * (1 + 0.5 * np.sin(2 * np.pi * 31 * t)), 0.01, 0.05)
def whoosh(seconds=0.9, start=300, end=2600, peak=0.6): t = clock(seconds) / seconds; return fade(swept(seconds, start, end, 1.0)[:len(t)] * np.where(t < peak, (t / peak) ** 2.2, ((1 - t) / (1 - peak)) ** 1.5), 0.01, 0.03)

def mallet(midi, seconds=0.9, hard=0.6):
    """Rosewood: the note, its fourth partial, and the knock of the stick."""
    t, f = clock(seconds), hz(midi); return fade(np.sin(2 * np.pi * f * t) * np.exp(-t * (4.2 + f / 260)) + hard * .5 * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t * (17 + f / 90)) + band(rng.standard_normal(len(t)), 900, 4200) * np.exp(-t * 260) * .25 * hard, .0008, .05) * .8
def pop(low=310, high=930, seconds=0.11):
    """The ball touches down."""
    t = clock(seconds); x = t / seconds; return fade(np.sin(2 * np.pi * (low * t + (high - low) * seconds * x ** 3 / 3)) * np.exp(-t * 16) * np.sin(np.pi * np.clip(x * 1.02, 0, 1)) ** .4, .001, .02)
def drop(midi, seconds=0.55, depth=1.7):
    """A note that loses its footing."""
    t = clock(seconds); f = hz(midi) * 2 ** (-depth * (t / seconds) ** 1.6); phase = 2 * np.pi * np.cumsum(f) / SR; return fade((np.sin(phase) + .3 * np.sin(2 * phase)) * np.exp(-t * 4.2), .002, .08)
def clack(low=420, high=2400, tight=90): t = clock(.16); return fade(band(rng.standard_normal(len(t)), low, high) * np.exp(-t * tight) + .5 * np.sin(2 * np.pi * 165 * t) * np.exp(-t * 46), .0004, .02)
def thud(weight=1.0): t = clock(.42); return fade(np.sin(2 * np.pi * (62 * t + 50 / 30 * (1 - np.exp(-t * 30)))) * np.exp(-t * 13) * weight + band(rng.standard_normal(len(t)), 160, 1500) * np.exp(-t * 48) * .8, .0006, .05)
def clank(pitch=1.0, seconds=0.8):
    t, out = clock(seconds), 0
    for f, a, d in ((523, 1, 9), (1187, .8, 12), (1846, .6, 16), (2713, .5, 22), (3920, .35, 30)): out = out + a * np.sin(2 * np.pi * f * pitch * t + rng.uniform(0, 6)) * np.exp(-t * d)
    return fade(out * .35 + band(rng.standard_normal(len(t)), 1800, 9000) * np.exp(-t * 130) * .5, .0004, .05)
def bonk(): t = clock(.34); return fade(np.tanh(2.2 * np.sin(2 * np.pi * 116 * t + .6 * np.sin(2 * np.pi * 119 * t))) * np.exp(-t * 11) * .5, .002, .04)
def bass(midi, seconds=0.24, growl=.5):
    t, f0, out = clock(seconds), hz(midi), 0
    for n in range(1, 16): out = out + np.sin(2 * np.pi * f0 * n * t) / n * np.exp(-t * (2 + n * (3.4 - 2.4 * growl)))
    return fade(np.tanh(out * 1.7) * .6, .002, .03)
def stab(notes, seconds=0.24, bright=3200):
    t = clock(seconds); out = np.zeros((len(t), 2))
    for midi in notes:
        for side in (0, 1):
            for cents in (-9, 7): f = hz(midi) * 2 ** ((cents + side * 3) / 1200); out[:, side] += sum(np.sin(2 * np.pi * f * n * t + n * side) / n * np.exp(-f * n / bright) for n in range(1, 14) if f * n < 12000)
    return fade(out * (np.exp(-t * 9))[:, None] * .22 / len(notes) ** .5 * 1.6, .003, .04)
def wash(notes, seconds, bright=1500, attack=.4, release=.9):
    t = clock(seconds + release); shape = np.minimum(1, t / attack) * np.clip((seconds + release - t) / release, 0, 1) ** 1.3; out = np.zeros((len(t), 2))
    for midi in notes:
        for side in (0, 1):
            for cents in (-7, 0, 8): f = hz(midi) * 2 ** ((cents + side * 2) / 1200); p = rng.uniform(0, 6.28); out[:, side] += sum(np.sin(2 * np.pi * f * n * t + p * n) / n * np.exp(-f * n / bright) for n in range(1, 11) if f * n < 8000)
    return out * shape[:, None] * .05
def riser(seconds, start=250, end=6000): return whoosh(seconds, start, end, .95)

START = dict(intro=0, open=330, roll=555, use_words=810, funnel=1020, use_pick=1245, plan=1455, use_why=1800, use_api=1980, city=2205, use_read=2460, knot=2685, magnet=3090, use_review=3450, forms=3630, fork=3840, scale=4200, home=4560)
at = lambda scene, frame: (START[scene] + frame) / 30
TUNE = [64, 67, 69, 71, 74, 69, 71, 76]                     # e v a l u a t e
CHORD = {'E': [64, 67, 71, 74], 'G': [62, 67, 71, 74], 'A': [64, 67, 69, 72], 'B': [63, 66, 69, 71], 'C': [64, 67, 71, 72], 'D': [62, 66, 69, 76]}
ROOT = {'E': 40, 'G': 43, 'A': 45, 'B': 35, 'C': 36, 'D': 38}

def groove(start, end, bars, parts, level=1.0):
    """Sixteenth notes from one time to another; `bars` names the chord of each bar and goes round."""
    for i in range(int(round((end - start) / (BEAT / 4)))):
        when, s = start + i * BEAT / 4, i % 16; name = bars[(i // 16) % len(bars)]
        if 'kick' in parts and s in (0, 6, 10) or 'four' in parts and s % 4 == 0: put(dry, when, kick(.36), .60 * level * (1 if s in (0, 10) or 'four' in parts else .7)); k, n = int(when * SR), int(.26 * SR); duck[k:k + n] = np.minimum(duck[k:k + n], 1 - .5 * np.linspace(1, 0, len(duck[k:k + n])) ** 1.4)
        if 'clap' in parts and s in (4, 12): both(when, snap(), .42 * level, .06, .5)
        if 'snap' in parts and s in (4, 12): both(when, snap(.12), .22 * level, -.25, .8)
        if 'hat' in parts and s % 2 == 0: both(when, hat(.06, 95 if s % 4 == 0 else 48), (.13 if s % 4 == 0 else .25) * level, .3, .15)
        if 'shaker' in parts: both(when, hat(.05, 85), (.10 + .08 * (s % 4 == 2)) * level, -.42, .1)
        if 'bass' in parts and s in (0, 3, 6, 10, 12, 14): put(dry, when, bass(ROOT[name] + {0: 0, 3: 12, 6: 0, 10: 10, 12: 12, 14: 7}[s] - (12 if ROOT[name] > 41 else 0), .22 if s else .30, .55), .30 * level)
        if 'walk' in parts and s % 4 == 0: put(dry, when, pluck(ROOT[name] + [0, 7, 12, 10][s // 4] - (12 if ROOT[name] > 41 else 0) + 12, .5, .3), .44 * level)
        if 'stab' in parts and s in (2, 7, 11): both(when, stab(CHORD[name]), .30 * level, .1, .35)
        if 'mallet' in parts and s in (0, 3, 5, 8, 11, 13): both(when, mallet(CHORD[name][[0, 2, 1, 3, 2, 1][(0, 3, 5, 8, 11, 13).index(s)]] + 12 * (i // 16 % 2), .6), .17 * level, .45 * np.sin(i), .4)
def balls(scene, frames, gain=.30):
    for n, f in enumerate(frames): both(at(scene, f), pop(300 + 40 * (n % 4), 900 + 120 * (n % 3)), gain, .2 * np.sin(n * 2), .25)
def keys(scene, frame, count, step=2.4):
    for i in range(count): both(at(scene, frame + i * step), keytap(), .26, .3, .08)

if __name__ == '__main__':
    # --- intro: one page, one ball; then a hundred of them, and a hundred kinds
    for f in (0, 8): both(at('intro', f), clack(200, 900, 60), .30, 0, .2); both(at('intro', f), mallet(45, .3, .2), .26, 0, .2)
    both(at('intro', 16), thud(2.2), 1.0, 0, .35); both(at('intro', 16), boom(2.4), .70, 0, .3); both(at('intro', 16), snap(.3), .55, 0, .5); both(at('intro', 17), whoosh(.8, 900, 3600, .25), .45, -.4, .3); both(at('intro', 18), paper(.5), .40, -.4, .2)
    for f, n in ((24, 64), (29, 71)): both(at('intro', f), mallet(n, .8), .34, .2, .4)
    for i in range(110): f = 46 + 26 * rng.beta(1.6, 1.5); both(at('intro', f), pop(300 + rng.uniform(0, 260), 900 + rng.uniform(0, 500), .09), rng.uniform(.05, .13), rng.uniform(-.8, .8), .25); both(at('intro', f), mallet(int(rng.choice([64, 67, 69, 71, 74, 76, 79])), .35, .3), .035, rng.uniform(-.8, .8), .4)
    both(at('intro', 44), riser(.95, 260, 4200), .34, 0, .3); both(at('intro', 75), stab(CHORD['E'], .5), .55, 0, .5); both(at('intro', 75), boom(2), .55, 0, .3); groove(at('intro', 75), at('intro', 180), ['E', 'G'], {'kick', 'clap', 'hat', 'bass', 'mallet'}, .95)
    for n, f in enumerate((116, 126, 136, 146)):
        for k in range(6): both(at('intro', f + k * 1.8), mallet(TUNE[n] + [0, 3, 7, 10, 12, 15][k], .4), .13, -.8 + .32 * k, .35)
        both(at('intro', f), snap(.1), .20, 0, .3)
    for i in range(111): f = 174 + 28 * (i / 111) + rng.uniform(0, 6); both(at('intro', f), [mallet, bell, pluck][i % 3](int(rng.choice([64, 67, 69, 71, 74, 76, 79, 81, 83])) + 12, .4), (.07, .022, .07)[i % 3], -.8 + 1.6 * i / 111, .4); both(at('intro', f), pop(420 + 5 * i, 1200 + 8 * i, .07), .08, -.8 + 1.6 * i / 111, .2)
    groove(at('intro', 180), at('intro', 300), ['A', 'C'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'mallet', 'stab'}, 1.0); both(at('intro', 186), whoosh(1.0, 300, 1800, .5), .34, -.3, .3); both(at('intro', 232), whoosh(.9, 400, 3400, .6), .36, .3, .3)
    for k, n in enumerate((69, 72, 76, 79, 84)): both(at('intro', 252) + k * .05, bell(n + 12, 2.2, .35), .085, -.3 + .15 * k, .8)
    both(at('intro', 252), stab(CHORD['A'], .6), .5, 0, .5)
    for k in range(4): both(at('intro', 297 + k * 4), mallet([71, 69, 67, 64][k], .7), .26, .2, .4)
    both(at('intro', 305), riser(.85, 220, 4800), .50, 0, .3)

    # --- open: eight notes land, and leave one by one
    for f, n in zip([4, 6, 8, 10, 11, 12, 13, 15], TUNE): both(at('open', f), mallet(n, .8), .34, (n - 70) / 14, .35); both(at('open', f), thud(.5), .20, 0, .1)
    both(at('open', 15), stab(CHORD['E'], .5), .5, 0, .5)
    gone = [45, 60, 75, 90, 98, 105, 113, 135]; order = [5, 1, 3, 6, 0, 4, 2, 7]
    for b in range(2, 9): put(dry, at('open', 0) + b * BEAT, kick(.3), .34); both(at('open', 0) + b * BEAT, mallet(52, .3, .2), .16, 0, .2)
    left = list(range(8))
    for f, i in zip(gone, order):
        both(at('open', f), clack(), .42, (i - 4) / 6, .25); both(at('open', f + 2), drop(TUNE[i]), .26, (i - 4) / 6, .55); left.remove(i)
    for b, count in ((3, 7), (4, 6), (5, 5)):                       # what is left of the tune, with holes in it
        for k in range(8):
            if k in [o for o in range(8) if gone[order.index(o)] > b * 15]: both(at('open', 0) + b * BEAT + k * BEAT / 8, mallet(TUNE[k] + 12, .3, .3), .085, (k - 4) / 5, .5)
    both(at('open', 138), wash([40, 47], .5, 500, .05, .5), .7, 0, .5)
    balls('open', [150, 165, 177], .42)
    for b in range(10, 13): both(at('open', 0) + b * BEAT + BEAT, snap(.12), .24, -.2, .7); put(dry, at('open', 0) + b * BEAT, bass(40, .2), .24)
    for k, n in enumerate((71, 74, 76)): both(at('open', 160 + k * 3), mallet(n, .7), .28, .1 * k, .4)
    both(at('open', 190), riser(1.15, 200, 5200), .50, 0, .3); both(at('open', 204), drop(76, .7, 3), .20, 0, .6)

    # --- roll: the groove, and ten clicks to come back on
    both(at('roll', 0), boom(2.2), .55, 0, .3); groove(at('roll', 0), at('roll', 120), ['E', 'E', 'G', 'A'], {'kick', 'clap', 'hat', 'bass'}, .95); groove(at('roll', 120), at('roll', 240), ['E', 'G', 'A', 'B'], {'kick', 'clap', 'hat', 'bass', 'stab', 'shaker'})
    both(at('roll', 12), thud(1.2), .40, -.2, .15); both(at('roll', 22), whoosh(1.1, 260, 900, .5), .22, .2, .2)
    for i in range(10): both(at('roll', 60 + i * 6 + 4), clack(700 + 60 * i, 3600, 120), .30, .6 - .1 * i, .2); both(at('roll', 60 + i * 6 + 4), mallet([64, 67, 69, 71, 74, 76, 79, 81, 83, 86][i], .5), .20, .6 - .1 * i, .35)
    both(at('roll', 120), snap(.3), .75, 0, .5); both(at('roll', 120), thud(1.4), .55, 0, .2); both(at('roll', 122), whoosh(.9, 900, 300, .2), .30, -.2, .2); balls('roll', [20, 34, 48, 60, 76, 178]); keys('roll', 186, 8)
    for k, n in enumerate((76, 79, 83, 88)): both(at('roll', 212) + k * .055, bell(n, 1.4, .4), .085, .3, .6)
    both(at('roll', 236), riser(.62), .42, 0, .3)

    # --- funnel: a heap of words, three let through
    both(at('funnel', 9), thud(1.5), .65, 0, .3); groove(at('funnel', 0), at('funnel', 105), ['A', 'A', 'G', 'G'], {'kick', 'clap', 'shaker', 'bass'}, .9); groove(at('funnel', 105), at('funnel', 210), ['A', 'G', 'C', 'B'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab'}, .95)
    both(at('funnel', 27), touch(), .5, -.6, .15); balls('funnel', [34, 52, 72])
    for i in range(150): both(at('funnel', 36 + 120 * rng.beta(1.2, 1.6)), clack(900 + rng.uniform(0, 1500), 6000, 210), rng.uniform(.03, .10), rng.uniform(-.5, .5), .12)
    for f, n in ((120, 69), (135, 72), (150, 76)): both(at('funnel', f), clack(300, 1600), .45, 0, .2); both(at('funnel', f + 1), mallet(n, 1), .42, 0, .4); both(at('funnel', f + 12), thud(.8), .24, 0, .1); both(at('funnel', f + 2), bell(n + 12, 1.2, .3), .06, .1, .6)
    for f in (105, 127, 142): both(at('funnel', f), bonk(), .42, -.5, .2); both(at('funnel', f), whoosh(.4, 500, 2200, .3), .22, -.5, .2)
    both(at('funnel', 200), riser(.5, 400, 3000), .34, 0, .2); both(at('funnel', 215), paper(.3), .5, 0, .2); both(at('funnel', 216), thud(1.6), .7, 0, .3)

    # --- city: the pulse opens up; three towers, three rising runs
    both(at('city', 0), thud(1.3), .6, 0, .3); both(at('city', 0), stab(CHORD['C'], .5), .5, 0, .5)
    for f, n in ((16, 72), (30, 76), (44, 79), (56, 84)): both(at('city', f), mallet(n, .8), .26, 0, .4)
    both(at('city', 0), wash([48, 55, 64, 67, 71], 2.4), .8, 0, .5); both(at('city', 68), whoosh(1.0, 300, 1800, .6), .30, 0, .4); groove(at('city', 0), at('city', 75), ['C'], {'walk', 'snap'}, .8)
    groove(at('city', 75), at('city', 240), ['C', 'D', 'E', 'G'], {'four', 'hat', 'walk', 'mallet', 'snap'}, .8); both(at('city', 75), wash([50, 57, 62, 66, 69], 2.0), .8, 0, .5); both(at('city', 135), wash([52, 59, 64, 67, 74], 3.0), .8, 0, .5)
    for f, base in ((118, 62), (142, 64), (172, 67)):
        for k, step in enumerate((0, 2, 4, 7, 9, 12)): both(at('city', f + k * 1.4), pluck(base + step + 12, .4, .5), .13, -.3 + k * .1, .4)
        both(at('city', f), whoosh(.45, 260, 2400, .8), .30, 0, .2); both(at('city', f + 8), thud(1.0), .40, 0, .25)
    balls('city', [88, 103, 158], .26); both(at('city', 186), touch(), .55, 0, .2); both(at('city', 190), bell(83, 1.8, .3), .10, .4, .7); both(at('city', 190), whoosh(.4, 700, 2400, .4), .18, .4, .3)
    both(at('city', 238), whoosh(.75, 500, 5000, .85), .55, 0, .3)

    # --- knot: strings pulled tight, then five cuts
    both(at('knot', 0), wash([47, 54, 60, 65], 2.8, 900, .1, .4), 1.0, 0, .4); groove(at('knot', 0), at('knot', 75), ['B'], {'walk', 'shaker'}, .75)
    for i in range(14): both(at('knot', 8 + i * 5.2), pluck(59 + int(rng.choice([0, 1, 5, 6, 7, 12, 13])), .3, .6), .10, rng.uniform(-.7, .7), .4)
    t = clock(.62); both(at('knot', 82), fade(np.sin(2 * np.pi * np.cumsum(160 + 900 * (t / .62) ** 2) / SR) * .4 + swept(.62, 400, 4600, .9) * .8, .01, .02), .40, 0, .3); both(at('knot', 100), snap(.2), .40, 0, .5); both(at('knot', 100), pluck(52, 1.4, .8), .45, 0, .5)
    for k, f in enumerate((120, 135, 150, 158, 165)): both(at('knot', f), clack(260, 5200, 70), .75, -.3 + .15 * k, .25); put(dry, at('knot', f), kick(.4), .70); both(at('knot', f), stab([c + [0, 0, 3, 5, 7][k] for c in (52, 59, 64)], .22, 4200), .60, 0, .35); both(at('knot', f) - .13, whoosh(.16, 1200, 5200, .8), .24, 0, .1)
    groove(at('knot', 180), at('knot', 285), ['E', 'G'], {'kick', 'clap', 'hat', 'bass', 'mallet'}, .85); groove(at('knot', 285), at('knot', 375), ['A', 'C'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'mallet', 'stab'}, .9)
    for i in range(6): both(at('knot', 192 + i * 4), paper(.14), .22, -.4, .15); both(at('knot', 222 + i * 6), mallet(TUNE[i] + 12, .6), .20, .4, .4)
    balls('knot', [192, 240, 302]); both(at('knot', 286), whoosh(.6, 400, 3200, .5), .36, 0, .2); both(at('knot', 318), touch(), .50, .4, .15); both(at('knot', 324), touch(), .55, .4, .15); both(at('knot', 350), touch(), .5, .4, .15)
    for k, n in enumerate((72, 76, 79, 83, 88)): both(at('knot', 354) + k * .05, bell(n, 1.8, .35), .075, .4, .8)
    both(at('knot', 380), riser(.8, 200, 4200), .50, 0, .3)

    # --- magnet: the tape runs backwards, then iron
    here = int(at('magnet', 10) * SR); span = int(2.45 * SR); past = (dry[int(at('knot', 285) * SR):int(at('knot', 285) * SR) + span] + dry[int(at('funnel', 105) * SR):int(at('funnel', 105) * SR) + span] * .5)[::-1]
    speed = np.interp(np.arange(span) / span, [0, .5, 1], [.7, 1.25, .55]); past = past[np.clip(np.cumsum(speed).astype(int), 0, span - 1)]; tape = band(past, 260, 4200) * np.interp(np.arange(span) / span, [0, .06, .9, 1], [0, 1, 1, 0])[:, None]; put(dry, here / SR, tape, .75); put(wet, here / SR, tape, .30)
    both(at('magnet', 0), boom(3), .72, 0, .3); both(at('magnet', 0), wash([40, 47, 52, 55], 3.0, 500, .3, .6), 1.0, 0, .4); both(at('magnet', 86), whoosh(.7, 180, 1100, .6), .42, .3, .3)
    t = clock(2.9); hum = np.tanh(1.6 * np.sin(2 * np.pi * 55 * t) + .7 * np.sin(2 * np.pi * 110.4 * t)) * np.minimum(1, t / .3) * np.clip((2.9 - t) / .3, 0, 1); put(dry, at('magnet', 100), hum, .115)
    groove(at('magnet', 90), at('magnet', 180), ['E'], {'four', 'hat'}, .8)
    for i in range(9): both(at('magnet', 118 + 6 * i + 5), clank(1 + .06 * i), .30 + .012 * i, -.5 + i * .11, .35); put(dry, at('magnet', 118 + 6 * i + 5), bass(40 + (12 if i % 3 == 2 else 0), .12), .26)
    both(at('magnet', 160), stab([52, 58, 64], .5, 2400), .45, 0, .5); both(at('magnet', 178), whoosh(.6, 300, 2600, .6), .34, .3, .3)
    for f, p in ((204, .62), (213, .56)): both(at('magnet', f), clank(p, 1.4), .55, -.2, .5); both(at('magnet', f), boom(1.4), .42, 0, .3)
    groove(at('magnet', 210), at('magnet', 330), ['E', 'C', 'D'], {'kick', 'snap', 'bass'}, .75); balls('magnet', [214, 230, 276, 304])
    for i in range(4): both(at('magnet', 226 + i * 7.5), mallet([71, 70][i % 2], .5), .24, [-.3, .3][i % 2], .4)
    both(at('magnet', 256), whoosh(.6, 400, 2800, .5), .32, .2, .3); both(at('magnet', 272), paper(.3), .30, .3, .2)
    for k, n in enumerate((71, 76, 79)): both(at('magnet', 281) + k * .07, bell(n, 2.2, .3), .10, .2, .8)
    both(at('magnet', 309), whoosh(.42, 2600, 300, .75), .40, .3, .2); both(at('magnet', 320), pop(120, 620, .26), .85, .2, .4); both(at('magnet', 320), boom(1.6), .40, 0, .3)                # it swallows the note and grows
    for k, n in enumerate((64, 71, 76, 83, 88)): both(at('magnet', 321) + k * .05, bell(n, 2.0, .3), .085, .1 * k, .8)
    both(at('magnet', 334), riser(.85, 300, 5200), .46, 0, .3)

    # --- forms: no, no, yes; then everybody's
    both(at('forms', 0), pop(260, 1100, .2), .5, 0, .4); groove(at('forms', 0), at('forms', 84), ['G', 'E'], {'walk', 'snap', 'shaker'}, .9)
    for f in (36, 72): both(at('forms', f), bonk(), .50, 0, .2)
    for f in (41, 77): both(at('forms', f), whoosh(.45, 500, 2600, .5), .30, 0, .2)
    both(at('forms', 55), thud(.9), .36, 0, .1); both(at('forms', 91), clank(1.6, 1.2), .24, 0, .5)
    for k, n in enumerate((67, 71, 74, 79, 83)): both(at('forms', 108) + k * .05, bell(n + 12, 2.2, .35), .085, -.3 + .15 * k, .8)
    both(at('forms', 105), stab(CHORD['G'], .6), .5, 0, .5); groove(at('forms', 120), at('forms', 190), ['G', 'D', 'C'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'mallet', 'stab'}, 1.0)
    for i in range(70): both(at('forms', 124 + 34 * (i / 70) ** .7), [mallet, bell, pluck][i % 3](int(rng.choice([67, 71, 74, 79, 83, 86])) + 12, .5), .05 if i % 3 != 1 else .02, rng.uniform(-.9, .9), .5)
    both(at('forms', 172), pop(300, 900), .30, 0, .3); both(at('forms', 190), clack(120, 900, 26), .55, 0, .5); both(at('forms', 189), whoosh(.72, 160, 3200, .92), .55, 0, .4)

    # --- fork: one tune, answered differently on either side
    both(at('fork', 0), boom(2.4), .65, 0, .3); both(at('fork', 0), stab(CHORD['A'], .5), .5, 0, .5); balls('forms', [47, 57, 83, 93], .26)
    groove(at('fork', 0), at('fork', 75), ['A', 'A', 'G'], {'kick', 'snap', 'bass', 'shaker'}, .85); groove(at('fork', 75), at('fork', 285), ['E', 'G', 'A', 'C'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab'}, .95); groove(at('fork', 285), at('fork', 342), ['D', 'E'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab', 'mallet'}, 1.0)
    LEFT, RIGHT = [76, 79, 83, 79], [74, 71, 69, 71]
    for f, k in ((38, 0), (92, 1), (166, 2), (232, 3)):
        for i in range(4): both(at('fork', f + i * 7.5), mallet(LEFT[(i + k) % 4], .6), .26, -.85, .35); both(at('fork', f + 3.75 + i * 7.5), pluck(RIGHT[(i + k) % 4], .5, .6), .26, .85, .35)
    for f in (12, 84, 153, 219, 284): both(at('fork', f), clack(500, 2600, 70), .42, 0, .25); both(at('fork', f + 5), snap(.1), .18, 0, .3)
    for f in (78, 147, 213): both(at('fork', f), whoosh(.55, 260, 2200, .55), .34, 0, .3)
    for s in (-1, 1):
        d = 0 if s < 0 else 5
        for f in (22, 42, 90, 112, 160, 190, 226): both(at('fork', f + d), pop(300 + 60 * (s > 0), 950), .22, .7 * s, .25)
        both(at('fork', 30 + d), whoosh(.3, 400, 1800, .6), .22, .6 * s, .2); both(at('fork', 112 + d), bell(83 if s < 0 else 86, 1.6, .3), .10, .6 * s, .7)
        for n in range(3): both(at('fork', 164 + n * 6 + (3 if s > 0 else 0)), thud(.8), .34, .6 * s, .15)
        both(at('fork', 188 + d), bell(88 if s < 0 else 91, 1.4, .3), .09, .6 * s, .7)
    for n in range(3): both(at('fork', 296 + n * 6), mallet([64, 71, 76][n], .9), .30, 0, .4); both(at('fork', 296 + n * 6), thud(.7), .30, 0, .2)
    both(at('fork', 276), whoosh(.9, 300, 3000, .6), .34, 0, .4); both(at('fork', 314), stab(CHORD['E'], .6), .45, 0, .6); both(at('fork', 341), whoosh(.3, 900, 240, .8), .40, 0, .2); both(at('fork', 349), thud(2.2), .95, 0, .4); both(at('fork', 349), boom(2.6), .60, 0, .3)

    # --- scale: books for drums, brass for a bell
    for i in range(10): f = 16 + int(6.7 * i) + 5; both(at('scale', f), thud(1.3), .52 + .02 * i, .3, .22); both(at('scale', f), pluck(40 + [0, 3, 5, 7, 10, 12, 15, 17, 19, 22][i], .5, .3), .30, .2, .3)
    both(at('scale', 12), paper(.35), .34, 0, .2); both(at('scale', 94), clank(.42, 2.6), .55, .3, .7); both(at('scale', 94), thud(1.6), .6, .3, .3); both(at('scale', 94), bell(64, 3.4, .5), .14, .3, .9)
    groove(at('scale', 105), at('scale', 285), ['E', 'E', 'A', 'B', 'C', 'D'], {'walk', 'snap', 'shaker'}, .95); both(at('scale', 105), wash([52, 59, 64, 67], 5.5, 700, .6, .8), .55, 0, .5)
    for f, p in ((133, .8), (143, .86), (211, .92), (221, .74)): both(at('scale', f), clank(p, .7), .24, .2, .4); both(at('scale', f), thud(.8), .28, .2, .1)
    both(at('scale', 158), bonk(), .34, -.4, .2); both(at('scale', 184), whoosh(.6, 400, 1800, .4), .34, -.2, .3); balls('scale', [112, 184, 200])
    for k, n in enumerate((67, 71, 76, 79)): both(at('scale', 232) + k * .06, bell(n + 12, 2.0, .3), .085, -.3 + .1 * k, .8)
    both(at('scale', 232), stab(CHORD['C'], .5), .42, 0, .5)
    for k in range(3): both(at('scale', 285 + k * 15), mallet([64, 67, 71][k], .9), .30, 0, .5); put(dry, at('scale', 285 + k * 15), kick(.3), .45)
    both(at('scale', 326), riser(1.1, 160, 3600), .52, 0, .3)

    # --- home: the tune is whole
    both(at('home', 0), boom(2.6), .60, 0, .3); groove(at('home', 0), at('home', 60), ['E', 'G'], {'kick', 'snap', 'bass'}, .85); both(at('home', 10), whoosh(.9, 260, 1200, .7), .26, .4, .2); both(at('home', 37), thud(1.2), .50, .4, .2); both(at('home', 37), mallet(76, 1.2), .40, .4, .5)
    for f, i in zip((66, 75, 84, 90, 96, 101, 105, 108), order): both(at('home', f), clack(), .40, (i - 4) / 6, .25); both(at('home', f + 13), mallet(TUNE[i], .8), .32, (i - 4) / 6, .45); both(at('home', f + 13), thud(.5), .20, 0, .1)
    groove(at('home', 60), at('home', 120), ['E', 'E'], {'walk', 'shaker'}, .8); groove(at('home', 120), at('home', 180), ['G', 'A'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab', 'mallet'}, 1.0)
    for start in (120, 138, 156): both(at('home', start), stab(CHORD['G' if start < 150 else 'A'], .3), .40, 0, .4)
    for i in range(8): both(at('home', 178 + i * 1.6), drop(TUNE[i] + 12, .4), .12, (i - 4) / 6, .5)
    for k, f in enumerate((197, 203, 209, 215)): both(at('home', f), thud(2.0), .85, 0, .35); put(dry, at('home', f), kick(.45), .8); both(at('home', f), stab([[52, 59, 64], [55, 62, 67], [57, 64, 69], [59, 66, 71]][k], .3, 4200), .75, 0, .4)
    both(at('home', 228), pop(420, 1500, .16), .55, 0, .5); both(at('home', 228), bell(88, 3.2, .3), .16, 0, 1.0); both(at('home', 228), boom(3.5), .62, 0, .35); both(at('home', 228), wash([40, 52, 59, 64, 67, 71, 78], 3.0, 2200, .02, 1.6), 1.2, 0, .6)
    groove(at('home', 230), at('home', 320), ['E', 'G', 'A'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab', 'mallet'}, 1.0)
    for r in range(3):
        for k in range(8): both(at('home', 230) + (r * 8 + k) * BEAT / 4 * 1.0 + r * BEAT * 0, mallet(TUNE[k] + 12, .7), .20, (k - 4) / 6, .5)
    for f, n in ((276, 83), (300, 88)): both(at('home', f), pop(420, 1500, .12), .34, 0, .4); both(at('home', f), bell(n, 1.6, .3), .09, 0, .9)
    both(at('home', 316), whoosh(.7, 2600, 400, .3), .34, 0, .4); groove(at('home', 320), at('home', 440), ['C', 'D'], {'walk', 'snap'}, .55); both(at('home', 320), wash([48, 55, 64, 67, 71], 2.0, 900), .7, 0, .6); both(at('home', 380), wash([50, 57, 62, 66, 69], 2.0, 900), .7, 0, .6)
    for k in range(8): both(at('home', 380 + k * 7.5), mallet(TUNE[k], 1.0, .4), .24, (k - 4) / 6, .6)
    for n in range(10): both(at('home', 345 + n * 7.5), pop(520 + 20 * n, 1300, .07), .20, -.5, .2)      # ten papers, ten hops
    both(at('home', 440), stab(CHORD['E'], .7), .40, 0, .7); both(at('home', 440), pop(420, 1500, .16), .42, 0, .6); both(at('home', 440), wash([40, 52, 59, 64, 67, 74], .5, 1200, .02, .9), 1.0, 0, .6)

    for scene, f in (('roll', 64), ('funnel', 36), ('city', 104), ('knot', 196), ('magnet', 24), ('magnet', 268), ('forms', 14), ('fork', 24), ('fork', 224), ('scale', 34), ('home', 118), ('use_words', 24), ('use_pick', 26), ('use_read', 18), ('use_review', 24), ('plan', 66), ('plan', 254), ('use_why', 24), ('use_api', 18)): both(at(scene, f), pop(520, 1500, .08), .16, -.6, .2); both(at(scene, f + 5), whoosh(.3, 1400, 3800, .4), .06, -.4, .1)      # a label grows out of the ball

    # --- the app in the hand: every touch that is seen is heard, on top of a lighter groove
    def used(scene, begin, taps, typed, until, bars, parts, level):
        groove(at(scene, 0), at(scene, until), bars, parts, level); both(at(scene, 2), whoosh(.6, 300, 2200, .7), .32, 0, .3)
        for n, f in enumerate(taps): both(at(scene, begin + f), touch(), .60, .15, .2); both(at(scene, begin + f), mallet(TUNE[n % 8] + 12, .5), .17, .15, .4); both(at(scene, begin + f - 9), pop(260, 520, .07), .10, .15, .1)
        for f in typed: both(at(scene, begin + f), keytap(), .30, .2, .08)
    used('use_words', 20, [16, 44, 84, 126], [52, 55, 58, 61, 64, 67, 70, 73], 195, ['G', 'A', 'E', 'B'], {'kick', 'clap', 'hat', 'bass', 'mallet'}, .82)
    for k, n in enumerate((71, 76, 79)): both(at('use_words', 107) + k * .05, bell(n + 12, 1.4, .35), .08, .2, .7)
    for k, n in enumerate((72, 76, 79, 84)): both(at('use_words', 160) + k * .055, bell(n + 12, 1.8, .35), .085, -.2 + .1 * k, .8)
    both(at('use_words', 192), whoosh(.55, 400, 4200, .8), .42, .3, .3); balls('use_words', [30, 180], .22)
    both(at('use_pick', 18), thud(1.3), .60, -.2, .25); used('use_pick', 22, [14, 38, 76], [44, 48, 52, 56, 60, 64], 105, ['C', 'D'], {'walk', 'snap', 'shaker', 'hat', 'kick'}, .92)
    groove(at('use_pick', 105), at('use_pick', 195), ['E', 'G'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab'}, .9)
    for n, f in enumerate((108, 118, 128, 138)): both(at('use_pick', f), pop(340 + 60 * n, 1000 + 160 * n), .40, -.2, .3); both(at('use_pick', f), pluck(64 + [0, 3, 7, 10][n], .4, .6), .20, -.2, .4)
    for n in range(6): both(at('use_pick', 142 + n * 4), whoosh(.24, 700, 2600, .4), .20, -.3 + .12 * n, .2); both(at('use_pick', 155 + n * 4), clack(320, 2200, 90), .42, .3, .2); both(at('use_pick', 155 + n * 4), mallet([64, 67, 71, 74, 76, 79][n] + 12, .6), .24, .3, .4)
    both(at('use_pick', 192), whoosh(.5, 1600, 240, .3), .36, 0, .2)
    used('use_read', 14, [14, 30, 62], [36, 40, 44, 48, 52], 75, ['A', 'G'], {'four', 'hat', 'walk', 'snap'}, .85); groove(at('use_read', 75), at('use_read', 210), ['C', 'D', 'E'], {'four', 'hat', 'shaker', 'walk', 'mallet', 'snap'}, .88)
    for n, f in enumerate((86, 95, 104)): both(at('use_read', f), pop(340 + 60 * n, 1000 + 160 * n), .40, .2, .3); both(at('use_read', f), pluck(67 + [0, 4, 7][n], .4, .6), .20, .2, .4)
    for n in range(9): both(at('use_read', 88 + n * 2.3), keytap(), .20, .2, .1)
    both(at('use_read', 108), paper(.35), .34, .2, .2); both(at('use_read', 108), stab(CHORD['C'], .5), .36, 0, .5); both(at('use_read', 142), touch(), .70, .2, .2); both(at('use_read', 156), whoosh(.4, 500, 2200, .5), .30, -.2, .2)
    for k, n in enumerate((72, 76, 79)): both(at('use_read', 164) + k * .055, bell(n + 12, 1.8, .3), .09, -.3, .8)
    both(at('use_read', 212), whoosh(.6, 500, 5000, .85), .50, 0, .3)
    used('use_review', 18, [14, 46], [], 165, ['E', 'C', 'D'], {'kick', 'snap', 'bass', 'shaker', 'mallet'}, .80); both(at('use_review', 74), whoosh(.7, 400, 1500, .5), .24, -.2, .2)
    for f, n in ((74, 71), (102, 74), (134, 67)): both(at('use_review', f), mallet(n + 12, .8), .26, .3, .4)
    both(at('use_review', 162), whoosh(.5, 1500, 260, .3), .34, 0, .3); balls('use_review', [28, 150], .22)

    # --- plan: waggons are coupled one by one, then the wheels find the beat
    for n in range(7): both(at('plan', 8 + n * 4), thud(1.0), .42, -.7 + .22 * n, .2); both(at('plan', 8 + n * 4), clank(.55 + .05 * n, .5), .12, -.7 + .22 * n, .3)
    for f, n in ((8, 71), (14, 67)): both(at('plan', f), mallet(n, .8), .28, 0, .4)
    groove(at('plan', 0), at('plan', 60), ['E', 'E'], {'walk', 'shaker', 'snap'}, .85); groove(at('plan', 60), at('plan', 180), ['E', 'G', 'A'], {'kick', 'clap', 'hat', 'bass', 'mallet'}, .9); groove(at('plan', 180), at('plan', 330), ['C', 'D', 'E'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab'}, .95)
    for n in range(7):
        f = 62 + 17 * n; both(at('plan', f), pop(320 + 50 * n, 1000 + 90 * n), .34, -.5 + .15 * n, .25); both(at('plan', f), whoosh(.42, 400, 1900, .5), .26, -.5 + .15 * n, .2); both(at('plan', f + 12), thud(1.1), .46, -.5 + .15 * n, .2); both(at('plan', f + 12), clank(.62, .5), .16, -.5 + .15 * n, .3); both(at('plan', f + 14), bell([64, 67, 69, 71, 74, 76, 79][n] + 12, 1.2, .3), .075, -.5 + .15 * n, .6)
    both(at('plan', 184), stab(CHORD['C'], .5), .45, 0, .5); t = clock(.75); whistle = fade(sum(np.sin(2 * np.pi * hz(n) * t * (1 + .004 * np.sin(2 * np.pi * 6 * t))) for n in (76, 79, 83)) * np.minimum(1, t / .05) * .3, .02, .2); both(at('plan', 236), whistle, .32, -.3, .7)
    step, f = 13.0, 238.0
    while f < 334: both(at('plan', f), clack(260, 1500, 80), .30, -.3, .15); both(at('plan', f + 2.4), clack(330, 1900, 95), .24, -.2, .15); step = max(7.5, step * .88); f += step      # over the joints of the rail, faster and then even
    for f, n in ((262, 71), (281, 74), (304, 79), (330, 83)): both(at('plan', f), bell(n, 1.6, .4), .10, -.4, .7)
    both(at('plan', 320), whoosh(.8, 300, 2600, .7), .32, 0, .3)
    used('use_why', 18, [14, 57], [], 165, ['E', 'A', 'G'], {'kick', 'snap', 'bass', 'shaker', 'mallet'}, .85); both(at('use_why', 98), whoosh(.42, 500, 2400, .5), .30, -.2, .2)
    for k, n in enumerate((71, 74, 79)): both(at('use_why', 112) + k * .055, bell(n + 12, 1.8, .3), .09, -.3, .8)
    both(at('use_why', 168), whoosh(.6, 500, 5000, .85), .46, 0, .3)
    used('use_api', 14, [12, 30, 52, 87, 121], [55 + 2 * n for n in range(13)] + [90 + n for n in range(23)], 105, ['G', 'A'], {'four', 'hat', 'walk', 'snap'}, .85); groove(at('use_api', 105), at('use_api', 210), ['C', 'D'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab', 'mallet'}, .92)
    for n, f in enumerate((138, 147)): both(at('use_api', f), pop(380 + 120 * n, 1100 + 200 * n), .40, -.2, .3)
    for k, n in enumerate((67, 71, 74, 79, 83)): both(at('use_api', 153) + k * .05, bell(n + 12, 2.0, .35), .09, -.3 + .1 * k, .8)
    for n in range(5): both(at('use_api', 167 + n * 5), thud(1.2), .50, .3, .2); both(at('use_api', 167 + n * 5), mallet([64, 67, 71, 74, 79][n], .7), .24, .3, .4)
    both(at('use_api', 207), whoosh(.5, 1600, 240, .3), .36, 0, .2); balls('use_api', [26, 162, 190], .22)

    # --- the room and the master
    t = clock(1.7); tail = np.stack([rng.standard_normal(len(t)), rng.standard_normal(len(t))], 1); impulse = band(tail, 260, 8000) * np.exp(-t * 4.6)[:, None]; impulse *= np.minimum(1, t / .009)[:, None]; impulse /= np.sqrt((impulse ** 2).sum(0))
    size = 1 << int(np.ceil(np.log2(N + len(impulse)))); room = np.fft.irfft(np.fft.rfft(wet, size, axis=0) * np.fft.rfft(impulse, size, axis=0), size, axis=0)[:N]
    mix = dry * (.55 + .45 * duck)[:, None] + room * .55; hush = np.ones(N)
    for a, b in ((at('open', 138) + .02, at('open', 149)), (at('funnel', 217) + .12, at('use_pick', 0)), (at('scale', 2), at('scale', 11))): hush[int(a * SR):int(b * SR)] *= .25                      # small silences, so that the next thing lands
    n = int(.012 * SR); smooth = np.cumsum(np.pad(hush, (n, 0), 'edge')); hush = (smooth[n:] - smooth[:-n]) / n; mix *= hush[:N, None]
    size = 1 << int(np.ceil(np.log2(N))); f = np.fft.rfftfreq(size, 1 / SR); lift = np.clip(f / 260, 1, 40) ** .36 * np.where(f < 70, .72, 1); mix = band(np.fft.irfft(np.fft.rfft(mix, size, axis=0) * lift[:, None], size, axis=0)[:N], 32, 17500, 2.0)
    end = int(.9 * SR); mix[-end:] *= np.linspace(1, 0, end)[:, None] ** 1.5
    reach = int(.12 * SR); power = np.pad((mix ** 2).mean(1), reach, 'edge')
    for _ in range(2): total = np.cumsum(np.insert(power, 0, 0)); power = np.pad((total[reach:] - total[:-reach]) / reach, (reach // 2, reach - 1 - reach // 2), 'edge')
    level = np.sqrt(np.maximum(power[reach:reach + N], 0) + 1e-9); mix *= (np.clip(level / .10, 1, None) ** -.55)[:, None]
    mix *= 1.0 / np.quantile(np.abs(mix), .998); mix = np.tanh(mix * 1.25) / np.tanh(1.25); mix *= db(-2.8) / np.abs(mix).max()
    sound = np.clip(mix * 32767 + rng.uniform(-.5, .5, mix.shape), -32768, 32767).astype('<i2')
    with wave.open(sys.argv[1], 'wb') as file: file.setnchannels(2); file.setsampwidth(2); file.setframerate(SR); file.writeframes(sound.tobytes())
    weigh = band(mix, 90, 16000, 1.0); blocks = np.array([10 * np.log10((weigh[int(a * SR):int((a + .4) * SR)] ** 2).mean() * 2 + 1e-12) - .7 for a in np.arange(0, LENGTH - .4, .1)]); loud = blocks[blocks > -50]; loud = loud[loud > 10 * np.log10((10 ** (loud / 10)).mean()) - 10]
    print('about', round(float(10 * np.log10((10 ** (loud / 10)).mean())), 1), 'LUFS; seconds:', ' '.join(f'{s:g}:{blocks[int(s * 10):int(s * 10) + 25].max():.0f}' for s in np.arange(0, 166, 2.5)))
    spectrum = np.abs(np.fft.rfft(mix.mean(1))) ** 2; ff = np.fft.rfftfreq(N, 1 / SR); whole = spectrum.sum(); print('share of energy:', ' '.join(f'{a}-{b}:{100 * spectrum[(ff >= a) & (ff < b)].sum() / whole:.0f}%' for a, b in ((30, 90), (90, 250), (250, 700), (700, 2000), (2000, 6000), (6000, 16000))))
