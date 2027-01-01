"""The score and every sound of the film, second version.
120 beats a minute, so a beat is 15 frames. The word evaluate is a tune of eight notes: the tune loses a note whenever the word loses a letter.

What is new against the first version, which was synthetic throughout:
  the picture places the sound. film_motion.npz holds where everything is in every frame, so an effect knows its frame, its side, its distance and its speed;
  things sound like what they are made of (foley.py: partials, damping and touch of wood, steel, glass, clay, gold ...), and no two hits are the same;
  the Agent, the mint ball, has a voice: its steps hum the tune of the word;
  strings, harp, piano and pizzicato are recorded instruments (orchestra.py, samples of VSCO 2 CE, CC0) and carry what is tender; the machine keeps the beat;
  the music gives way, band by band, for as long as an effect needs the room;
  nothing is written that nobody can hear: film/ground.npz holds how loud the music is in every half octave at every moment (each run writes it again), and an effect
  that would lie under it is lifted until it stands out in one half octave, or left out if that would take too much.
usage: python -I score2.py <out.wav> [scene,scene] [--voices=<folder from voices.py>]        needs numpy, party.py, foley.py, orchestra.py, sampleprep.py, listen.py, film_motion.npz beside it
"""
import sys, os, site, zlib, hashlib, json, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path += [site.getusersitepackages(), HERE]
import numpy as np
import foley as F
import party
from foley import strike, thump, crumbs, bop, tap, key, air, rolling, rub, creak, sheet, lay, level, loud, fade, band, color, gain, hz

SR, LENGTH, BEAT = 48000, 211.0, 0.5
N = int(SR * LENGTH)
SCENES = [('motto', 120), ('intro', 330), ('dare', 60), ('cast', 690), ('open', 225), ('roll', 255), ('use_words', 210), ('funnel', 225), ('use_pick', 210), ('teach', 120), ('plan', 345), ('use_why', 180), ('use_api', 225), ('city', 255), ('use_read', 225), ('knot', 405), ('magnet', 360), ('use_review', 180), ('forms', 210), ('fork', 360), ('scale', 360), ('home', 195), ('tongues', 300), ('name', 285)]
START, _n = {}, 0
for _s, _l in SCENES: START[_s] = _n; _n += _l
SPAN = dict(SCENES); ENTER = dict(START); START['name'] -= 195; SPAN['name'] += 195           # name.py goes on where home.py stopped, and its frames are counted on from there
FAR = dict(motto=26, intro=30, open=16, roll=24, use_words=21, funnel=31, use_pick=22, teach=27, plan=38, use_why=21, use_api=22, city=18, use_read=19, knot=28, magnet=38, use_review=20, forms=24, fork=32, scale=37, dare=22, cast=27, home=22, tongues=20, name=22)       # the distance at which a sound has its written loudness
HALL = dict(dare=.7, magnet=.75, scale=.80, forms=.55, home=.25, name=.25, open=.15)                                    # share of the large dark room; the rest stands on a bright stage
TUNE = [64, 67, 69, 71, 74, 69, 71, 76]                                                              # e v a l u a t e
CHORD = {'E': [64, 67, 71, 74], 'G': [62, 67, 71, 74], 'A': [64, 67, 69, 72], 'B': [63, 66, 69, 71], 'C': [64, 67, 71, 72], 'D': [62, 66, 69, 76]}
ROOT = {'E': 40, 'G': 43, 'A': 45, 'B': 35, 'C': 36, 'D': 38}
#          bass  celli  violas    violins      what the strings hold for a chord
STRINGS = {'E': (40, 47, [55, 62], [67, 71]), 'G': (43, 50, [59, 62], [67, 74]), 'A': (45, 52, [60, 64], [67, 72]), 'B': (35, 47, [57, 63], [66, 71]), 'C': (36, 48, [55, 64], [67, 71]), 'D': (38, 45, [57, 62], [66, 69])}
clock = lambda seconds: np.arange(int(SR * seconds)) / SR
rng = np.random.default_rng(12)

# ---------------------------------------------------------------- the machine: drums, bass and the synthetic colours of the first version
def swept(seconds, start, end, width=1.1):
    size, hop, total = 2048, 512, int(SR * seconds); out, window = np.zeros(total + 2048), np.hanning(2048); f = np.fft.rfftfreq(size, 1 / SR) + 1
    for q in range(0, total, hop): centre = start * (end / start) ** (q / total); out[q:q + size] += np.fft.irfft(np.fft.rfft(rng.standard_normal(size) * window) * np.exp(-(np.log2(f / centre) / width) ** 2), size) * window
    return out[:total] / 14
def bell(midi, seconds=2.6, hard=1.0):
    t, f = clock(seconds), hz(midi); return fade((np.sin(2 * np.pi * f * t + .8 * hard * np.exp(-t * 7) * np.sin(2 * np.pi * f * 3.51 * t)) * np.exp(-t * 2.6) + .22 * np.sin(2 * np.pi * f * 2.003 * t) * np.exp(-t * 4)) * .85, .001, .2)
def kick(seconds=.42, hard=1.0):
    t = clock(seconds); return fade(np.sin(2 * np.pi * (50 * t + 84 / 38 * (1 - np.exp(-t * 38)))) * np.exp(-t * 13) + band(rng.standard_normal(len(t)), 1100, 5000) * np.exp(-t * 210) * .26 * hard, .0008, .05)
def boom(seconds=3.0):
    t = clock(seconds); return fade(np.sin(2 * np.pi * (36 * t + 50 / 6 * (1 - np.exp(-t * 6)))) * np.exp(-t * 2.2) * .6 + band(rng.standard_normal(len(t)), 45, 240) * np.exp(-t * 6) * .8, .002, .5)
def clap(seconds=.24, tight=1.0):
    t, out = clock(seconds), 0
    for late, amp in ((0, .7), (.010 * tight, .5), (.021 * tight, 1)): late = late * rng.uniform(.9, 1.1); s = np.clip(t - late, 0, None); out = out + (t >= late) * np.exp(-s * 62) * amp
    return fade(np.c_[band(rng.standard_normal(len(t)), 1000, 5600) * out, band(rng.standard_normal(len(t)), 1000, 5600) * out], .0005, .04) * .8
def hat(seconds=.07, soft=70): t = clock(seconds); return fade(band(rng.standard_normal(len(t)), rng.uniform(6200, 7400), 12500) * np.exp(-t * soft), .001, .01) * .5
def bass(midi, seconds=.24, growl=.5):
    t, f0, out = clock(seconds), hz(midi), 0
    for n in range(1, 16): out = out + np.sin(2 * np.pi * f0 * n * t) / n * np.exp(-t * (2 + n * (3.4 - 2.4 * growl)))
    return fade(np.tanh(out * 1.7) * .6, .002, .03)
def marimba(midi, hard=.5, seconds=None):
    """Rosewood over a tube: the bar is tuned 1 : 3.93 : 9.6, the tube holds the lowest one."""
    f = hz(midi); r = 2.6 + f / 210; seconds = seconds or min(1.6, 5 / r); t = clock(seconds); out = 0
    for q, a, d in ((1, 1, r), (1.0016, .35, r * 1.3), (3.93, .34 * hard ** .8, 11 + f / 80), (9.6, .16 * hard ** 1.4, 38 + f / 40)):
        if f * q < 15000: out = out + a * rng.uniform(.85, 1.15) * np.sin(2 * np.pi * f * q * (1 + rng.normal(0, .0006)) * t + rng.uniform(-.3, .3)) * np.exp(-t * d)
    w = int(.02 * SR); stick = np.zeros(len(t)); stick[:w] = band(rng.standard_normal(w), 500, 1800 + 3400 * hard) * np.exp(-t[:w] * 320); return fade(out * np.minimum(1, t / .0012) + stick * .30 * hard, .0006, .06) * .8
def stab(notes, seconds=.24, bright=2600):
    t = clock(seconds); out = np.zeros((len(t), 2))
    for midi in notes:
        for side in (0, 1):
            for cents in (-9, 7): f = hz(midi) * 2 ** ((cents + side * 3) / 1200); out[:, side] += sum(np.sin(2 * np.pi * f * n * t + n * side) / n * np.exp(-f * n / bright) for n in range(1, 12) if f * n < 12000)
    return fade(out * np.exp(-t * 9)[:, None] * .22 / len(notes) ** .5 * 1.6, .003, .04)
def wash(notes, seconds, bright=1100, attack=.4, release=.9):
    t = clock(seconds + release); shape = np.minimum(1, t / attack) * np.clip((seconds + release - t) / release, 0, 1) ** 1.3; out = np.zeros((len(t), 2))
    for midi in notes:
        for side in (0, 1):
            for cents in (-7, 0, 8): f = hz(midi) * 2 ** ((cents + side * 2) / 1200); p = rng.uniform(0, 6.28); out[:, side] += sum(np.sin(2 * np.pi * f * n * t + p * n) / n * np.exp(-f * n / bright) for n in range(1, 9) if f * n < 7000)
    return out * shape[:, None] * .05

_players = {}
def slipping(midi, instrument='cello', seconds=.75, depth=1.5, dyn=.62, curve=2.0, damp=1.2):
    """A plucked note that loses its footing: the string is real, the fall is that of the letter (as far as the square of the time). Nobody slips twice in the same way: see slip()."""
    import orchestra, sampleprep
    k = (midi, instrument, round(dyn, 3))
    if k not in _players: _players[k] = orchestra.render([orchestra.Part(instrument, art='pizz', human=0).note(0, 2, midi, dyn, ring=1)], 2.2, raw=True, room=0, fade=.1, quiet=True, workers=1)
    y = _players[k]; m = int(seconds * SR); u = np.arange(m) / m; place = np.cumsum(2 ** (-depth * u ** curve)); i = np.minimum(place.astype(int), len(y) - 2); z = y[i] * (1 - (place - i))[:, None] + y[i + 1] * (place - i)[:, None]
    f = hz(midi) * 2 ** (-depth * u ** curve); hold = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-u * seconds * 4.4); return level(fade(level(z) * np.exp(-u * damp)[:, None] + .45 * level(np.c_[hold, hold]), .001, .12))

def slip(i, base, short=0.0, soft=0.0):
    """letter i of the word falls: its own depth, length, bend and touch; the second a and the t (both sound a note that was there before) are played on the other instrument"""
    own = np.random.default_rng([base, i]); n = TUNE[i]; return slipping(n, 'violin' if (n >= 70) != (i in (2, 6)) else 'cello', own.uniform(.72, 1.0) - short, own.uniform(1.4, 2.1), own.uniform(.52, .74) - soft, own.uniform(1.7, 2.4), own.uniform(.8, 1.7))
# ---------------------------------------------------------------- one scene: its frames, its places, its sounds
_motion = {}
def motion():
    if not _motion: _motion.update(np.load(os.path.join(HERE, 'film_motion.npz')))
    return _motion
LEAD, TAIL = 1.0, 5.0
HALF = np.array([125 * 2 ** (k / 2) for k in range(13)]); _ground, _oct = {}, {}
def ground():
    """K-weighted power of the music: [hundredths of a second, half octaves (the last column: all of it)], each over the 60 ms that follow"""
    p = os.path.join(HERE, 'film', 'ground.npz')
    if 'g' not in _ground: _ground['g'] = np.load(p)['g'] if os.path.exists(p) else None
    return _ground['g']
def window(k, f): return 1 / ((1 + (k / 2 ** .25 / f) ** 8) * (1 + (f / (k * 2 ** .25)) ** 8))
def octaves(y, wins, m=2880):
    """the same of a sound, for some moments of it"""
    if not _oct:
        from sampleprep import k_weight
        n = 8192; f = np.fft.rfftfreq(n, 1 / SR) + 1e-3; one = np.zeros((n, 1)); one[0] = 1; K = abs(np.fft.rfft(k_weight(one)[:, 0])) ** 2; _oct['w'] = np.array([K * window(k, f) for k in HALF] + [K])
    out = []
    for a in wins:
        q = np.zeros((m, 2)); c = y[a:a + m]; q[:len(c)] = c; q[-240:] *= np.linspace(1, 0, 240)[:, None]; P = (abs(np.fft.rfft(q, 8192, axis=0)) ** 2).sum(1); P[1:-1] *= 2; out.append(_oct['w'] @ P / 8192 / m)
    return np.array(out)
def stands_out(F_, G_):
    """by how many dB the best half octave of an effect stands over the music (octaves that nobody hears do not count)"""
    ok = F_[:, :-1] + G_[:, :-1] > (F_[:, -1:] + G_[:, -1:]) * 10 ** -1.5; return float(np.where(ok, 10 * np.log10(F_[:, :-1] / (G_[:, :-1] + 1e-13) + 1e-12), -99).max())
class Scene:
    """Everything is said in frames of the scene. x is the side (-1 left edge of the picture, 1 right edge), d the distance from the camera."""
    def __init__(self, name):
        self.ground = ground(); self.lifted = self.left_out = 0; self.name = name; self.n = int((LEAD + SPAN[name] / 30 + TAIL) * SR); self.bus = {b: np.zeros((self.n, 2)) for b in ('drums', 'low', 'keys', 'keysend', 'fx', 'stage', 'hall')}; self.notes, self.log, self.kicks = [], [], []; self.step = 0
        M = motion(); self.labels = [str(q) for q in M[name + '.labels']]; self.what = [str(q) for q in M[name + '.what']]; self.see, self.at, self.vis, self.camera = (M[name + '.' + q] for q in ('see', 'at', 'vis', 'camera'))
    def t(self, f): return (START[self.name] + f) / 30
    def put(self, bus, f, sound, amp=1.0, x=0.0):
        s = int(round((LEAD + f / 30) * SR)); sound = sound if sound.ndim == 2 else np.c_[sound, sound]
        if s < 0: sound = sound[-s:]; s = 0
        l, r = F.pan_law(np.array(float(x))); y = sound[:max(0, self.n - s)]; self.bus[bus][s:s + len(y)] += y * [amp * l, amp * r]
    # -- where
    def find(self, label): return self.labels.index(label)
    def where(self, label, f):
        i = self.find(label); q = self.see[int(np.clip(round(f), 0, len(self.see) - 1)), i]; return float(np.clip(q[0], -1.6, 1.6)), float(np.clip(q[2], 1.5, 200))
    def path(self, label, a, b): i = self.find(label); return np.clip(self.see[a:b + 1, i, 0], -1.6, 1.6), np.clip(self.see[a:b + 1, i, 2], 1.5, 200)
    def pace(self, label, a, b):
        """how fast it goes, in decimetres a frame, for frames a..b"""
        i = self.find(label); v = np.linalg.norm(np.diff(self.at[max(0, a - 1):b + 1, i], axis=0), axis=1); return np.r_[v[0], v][-(b - a + 1):] if a == 0 else v[-(b - a + 1):]
    def closeness(self, d): return float(np.clip(10 * np.log10(FAR[self.name] / d), -8, 6))         # half of what distance does outdoors: the camera is a listener that leans in
    # -- effects
    def lift(self, f, sound, amp, clear, most, shy, bed=False):
        """dB to add so that the sound stands `clear` dB over the music (as it is before it gives way) in one half octave, at most `most`; None: nobody would hear it even so, and it is shy"""
        if clear is None or self.ground is None: return 0.0
        a = self.t(f); wins = [0] if not bed else list(range(0, max(1, len(sound) - 5760), 2880)); F_ = octaves(sound, wins) * amp ** 2; i = np.clip(np.round((a + np.array(wins) / SR) * 100).astype(int), 0, len(self.ground) - 1); G_ = self.ground[i]
        for up in np.arange(0, most + .1, .5):
            s = stands_out(F_ * 10 ** (up / 10), G_)
            if s >= clear: break
        if shy and s < 0: self.left_out += 1; return None
        self.lifted += up > 0; return float(up)
    def hit(self, f, sound, db, who=None, x=None, d=None, wet=0.0, name='', dry=False, clear=0.0, most=5.0, shy=False):
        """db: loudness against the music (0 = as loud as it). who: the thing in the picture it comes from. clear, most, shy: see lift"""
        px, pd = self.where(who, f) if who else (0.0, FAR[self.name]); x = px if x is None else x; d = pd if d is None else d; near = self.closeness(d); far = np.clip(d / FAR[self.name], .4, 3)
        if far > 1.25: sound = band(sound, 5, 15000 / far, 1)
        up = self.lift(f, sound if sound.ndim == 2 else np.c_[sound, sound], .1 * gain(db + near), clear, most, shy)
        if up is None: return
        db += up; amp = .1 * gain(db + near)
        f, x, d = float(f), float(x), float(d); late = int(np.clip(x, -1.2, 1.2) * 13); y = F.tame(sound if sound.ndim == 2 else np.c_[sound, sound], min(4.2, .47 / amp))
        if late: k = abs(late); y = np.vstack([y, np.zeros((k, 2))]); c = 0 if late > 0 else 1; y[:, c] = np.r_[np.zeros(k), y[:-k, c]]        # the far ear hears it a moment later
        self.put('fx', f, y, amp, x); h = HALL.get(self.name, 0.0); send = gain(-15 + wet + 3 * np.log2(far))
        if not dry: self.put('stage', f, y, amp * send * (1 - h), x * .6); self.put('hall', f, y, amp * send * h * 1.25, x * .5)
        self.log.append((round(self.t(f), 3), name or 'hit', round(db + near, 1), round(float(x), 2), round(float(d), 1), round(len(y) / SR, 2)))
    def bed(self, f, sound, db, wet=-3.0, name='air', clear=0.0, most=5.0):
        """A sound that carries its own places."""
        db += self.lift(f, sound, .1 * gain(db), clear, most, False, True)
        self.put('fx', f, sound, .1 * gain(db)); h = HALL.get(self.name, 0.0); s = gain(-15 + wet); self.put('stage', f, sound, .1 * gain(db) * s * (1 - h)); self.put('hall', f, sound, .1 * gain(db) * s * h * 1.25); self.log.append((round(self.t(f), 3), name, round(db, 1), 0.0, 0.0, round(len(sound) / SR, 2)))
    def fly(self, label, a, b, db, low=200, high=1500, size=1.0, **more):
        """the air around one thing between two frames, from its real speed and way"""
        x, d = self.path(label, a, b); v = self.pace(label, a, b); near = np.clip(FAR[self.name] / d, .4, 2.5) ** .7
        if v.max() > .02: self.bed(a, air(rng, np.r_[v, v[-1] * .4, 0], np.r_[x, x[-1], x[-1]], low / size, high / size, near=np.r_[near, near[-1], near[-1]], **more), db, name='air ' + label)
    def travel(self, a, b, db, low=140, high=1200, sway=0.0, turn=.10, **more):
        """the camera itself moves: frames a..b, loud and bright as it is fast. sway: the side the wind comes from"""
        v = self.camera[a:b + 1, 0] + turn * self.camera[a:b + 1, 1]; v = np.convolve(np.pad(v, 1, 'edge'), [.25, .5, .25], 'valid'); self.bed(a, air(rng, np.r_[v, v[-1] * .35, 0], sway * np.linspace(1, -1, len(v) + 2), low, high, **more), db, name='camera')
    def ball(self, f, db=-5, who='dot', surface=('wood', 850), note=None, big=1.0, again=14, force=.6):
        """The Agent takes a step; its steps hum the word. again: frames until the small second touch"""
        n = TUNE[self.step % 8] if note is None else note; self.step += note is None; self.hit(f, bop(rng, n, force, surface, big), db, who, name='ball')
        if again: self.hit(f + again, bop(rng, n, force * .4, surface, big), db - 13, who, name='ball again', clear=1.0, most=6.0, shy=True)
    def words(self, f, count=4, size=1.5, who=None, x=0.0, d=None, flat=False, db=-17):
        """Type pops up: light blocks that stand, or ink that is pressed on the floor. One rule for all of it: every line is heard, as a card that is set down between 1 and 2 kHz, and no louder than that takes."""
        tick = strike(rng, 'card', rng.uniform(1080, 1420) / size ** .15, 'plate', 4, .5, secs=.07, wide=.5, touch=.6, prime=1.6, hiss=-5)
        self.hit(f + 3, lay((tick, 0), (strike(rng, 'card', 330 / size ** .4, 'plate', 8, .4, wide=.6), -4)) if flat else lay((tick, 0), (strike(rng, 'block', 760 / size ** .6, 'block', 10, .45, wide=.8), -3), (crumbs(rng, 'block', 1150 / size ** .5, max(2, count // 2), .07, .3), -8, .004)), db, who, x=None if who else x, d=d, name='type', clear=3.0, most=12.0)
    def touch(self, f, note=None, db=-3, who='touch.root'):
        x, d = self.where(who, f); self.hit(f, tap(rng, .65), db, x=x, d=d, name='tap')
        if note: self.put('keys', f, marimba(note, .35), .15, x); self.put('keysend', f, marimba(note, .35), .06, x); self.play('harp', f, .5, note, .36)
    def type(self, frames, db=-13, x=.3, fall=0.0):
        for i, f in enumerate(frames): self.hit(f + rng.uniform(-.12, .12), key(rng, rng.uniform(-.12, .12)), db + rng.uniform(-2.5, 1) - (2 if i % 2 else 0) + fall * i, x=x + rng.uniform(-.06, .06), d=FAR[self.name], name='key', wet=-8, clear=3.0, most=8.0)
    def label(self, f, right=False, letter=None):
        """A label grows out of the ball at the edge of the picture; when a letter of the word is found, it is heard."""
        self.hit(f + 3, bop(rng, 88, .4, dry=True), -20, x=.42 if right else -.88, d=FAR[self.name], name='label', wet=-6, most=8.0)
        if letter is None: return
        new = letter < 3; n = TUNE[letter] + 12; ring = bell(n + 12 * new, 1.6, .3); amp = .12 if new else .05                                   # the first three teach the idea, so they ring an octave higher and the others make room
        self.play('harp', f + 15, 1.2, [n, n + 12] if new else n, .70 if new else .50); self.put('keys', f + 15, ring, amp, .8); self.put('keysend', f + 15, ring, amp, .5)
    # -- music
    def play(self, part, f, dur, pitch, dyn=.5, **more): self.notes.append((part, self.t(f), dur, pitch, dyn, more))
    def both(self, f, sound, amp, x=0.0, send=.3): self.put('keys', f, sound, amp, x); self.put('keysend', f, sound, amp * send, x)
    def pad(self, f0, f1, name, dyn=.45, top=None, low=True, synth=.4, legato=False):
        """the strings hold a chord from frame to frame"""
        b, c, va, vn = STRINGS[name]; d = (f1 - f0) / 30; vn = top or vn
        if low: self.play('bass', f0, d, b, dyn, legato=legato)
        self.play('celli', f0, d, c, dyn, legato=legato); self.play('violas', f0, d, va, dyn, legato=legato); self.play('violins', f0, d, vn, dyn, legato=legato)
        if synth: self.both(f0, wash([b + 12, c, *va, *vn], max(.2, d - .1)), synth, 0, .5)
    def chord(self, f, notes, dyn=.7, synth=.30, dur=.3):
        """a short chord: bows that bounce, with a little of the machine under them"""
        self.play('vspic', f, dur, [n for n in notes if n >= 55][-3:], dyn); low = [n - 12 for n in notes if n - 12 >= 36][:2]; self.play('cspic', f, dur, low, dyn) if low else None; self.both(f, stab(notes, max(.22, dur)), synth, 0, .4)
    def ripple(self, f, notes, dyn=.5, gap=1.5, glass=.035, x=0.0):
        """something has worked out: the harp says so"""
        for k, n in enumerate(notes):
            self.play('harp', f + k * gap, 2, n, dyn + .02 * k)
            if glass: self.both(f + k * gap, bell(n, 1.8, .3), glass, x + .08 * k, .9)
    def strike_up(self, f, amp=.7): k = kick(.42); self.put('drums', f, k, amp); self.kicks.append(self.t(f))
    def groove(self, f0, f1, bars, parts, amp=1.0, but=()):
        """Sixteenth notes from one frame to another; `bars` names the chord of each bar and goes round. but: (from, to, 'parts that rest', share that is left = 0); kick+ are the kicks off the first beat."""
        for i in range(int(round((f1 - f0) / 30 / (BEAT / 4)))):
            f, s = f0 + i * BEAT / 4 * 30, i % 16; name = bars[(i // 16) % len(bars)]; live = rng.uniform(.88, 1.08); low = ROOT[name] - (12 if ROOT[name] > 41 else 0); seven = 9 if name in 'CG' else 10; left = lambda p: min([q[3] if len(q) > 3 else 0 for q in but if q[0] <= f < q[1] and p in q[2].split()] + [1])      # a flat seventh would rub against the b of C and the f sharp of G
            if ('kick' in parts and s in (0, 6, 10) or 'four' in parts and s % 4 == 0) and left('kick') and (s == 0 or left('kick+')): self.strike_up(f, .62 * amp * (1 if s in (0, 10) or 'four' in parts else .7))
            if 'clap' in parts and s in (4, 12) and left('clap'): c = clap(); self.put('drums', f, c, .34 * left('clap') * amp * live, .06); self.put('keysend', f, c, .13 * left('clap') * amp, .06)
            if 'snap' in parts and s in (4, 12): c = clap(.14, .6); self.put('drums', f, c, .24 * amp * live, -.25); self.put('keysend', f, c, .16 * amp, -.25)
            if 'hat' in parts and s % 2 == 0 and left('hat'): self.put('drums', f, hat(.06, 95 if s % 4 == 0 else 48), (.12 if s % 4 == 0 else .23) * amp * live, .3)
            if 'shaker' in parts and left('shaker'): self.put('drums', f + rng.uniform(0, .12), hat(.05, 85), (.075 + .075 * (s % 4 == 2)) * amp * live, -.42)
            if 'bass' in parts and s in (0, 3, 6, 10, 12, 14) and left('bass'): self.put('low', f, bass(low + {0: 0, 3: 12, 6: 0, 10: seven, 12: 12, 14: 7}[s], .22 if s else .30, .55), .30 * amp)
            if 'walk' in parts and s % 4 == 0: n = low + [0, 7, 12, seven][s // 4] + 12; self.play('cpizz', f, .45, n, .60 + .10 * (s == 0) + .1 * (amp - .85)); self.put('low', f, bass(n - 12 if n > 47 else n, .3, .1), .11 * amp)
            if 'stab' in parts and s in (2, 7, 11): self.play('vspic', f, .2, CHORD[name][1:], (.60 if s != 7 else .68) + .12 * (amp - .9)); self.play('cspic', f, .2, [low + 12, low + 19] if low + 19 < 60 else [low + 12], .58); self.both(f, stab(CHORD[name]), .15 * amp, .1, .35)
            if 'mallet' in parts and s in (0, 3, 5, 8, 11, 13) and left('mallet'): n = CHORD[name][[0, 2, 1, 3, 2, 1][(0, 3, 5, 8, 11, 13).index(s)]] + 12 * (i // 16 % 2); self.both(f, marimba(n, .55 * live), .17 * amp * live, .45 * np.sin(i), .4); (self.play('vpizz', f, .3, n, .50) if s in (0, 8) and n not in (84, 85) else None)
    def done(self):
        if self.ground is not None: print(f'  {self.name}: {len(self.log)} effects, {self.lifted} lifted, {self.left_out} left out')
        for b in self.bus.values(): b[-int(.5 * SR):] *= np.linspace(1, 0, int(.5 * SR))[:, None]
        return self.name, self.bus, self.notes, self.log, self.kicks

STUFF = {'real chrome': ('chrome', 760, 'bar', 9), 'real gold': ('gold', 560, 'cup', 7), 'real glass': ('glass', 1250, 'cup', 7), 'real porcelain': ('porcelain', 980, 'cup', 7), 'real marble': ('marble', 880, 'block', 9), 'real jade': ('jade', 930, 'plate', 8), 'real velvet': ('velvet', 130, 'box', 6), 'real felt': ('felt', 150, 'box', 6), 'real clay': ('clay', 470, 'cup', 7), 'real copper': ('copper', 520, 'plate', 9), 'real lacquer': ('lacquer', 430, 'plate', 9), 'real rubber': ('rubber', 210, 'box', 7), 'real concrete': ('concrete', 420, 'block', 9), 'real brass': ('brass', 640, 'cup', 8), 'real walnut': ('walnut', 460, 'plate', 9), 'real black': ('lacquer', 400, 'plate', 9), 'real steel': ('steel', 640, 'bar', 9)}
def of(what): return next((STUFF[q] for q in what.split('|') if q in STUFF), ('wood', 520, 'plate', 9))
def block(f1, force=.7, weight=.4, matter='wood', shape='box', deep=None):
    """a piece of some weight set down on a wooden stage: itself, and the floor under it"""
    return level(lay((strike(rng, matter, f1, shape, 14, force, wide=.4), 0), (thump(rng, deep or 105 - 45 * weight, .22 + .2 * weight), -7 + 9 * weight)))
GOLD = [.25, 1, .42, .8, .75, .12, .35, .3, .08, .10, .05, .04]                                                                          # how strong the partials of the golden bells are: prime, fifth and octave carry it
LIGHTER = [(56, -2.5), (76, 0)]                                                                                                          # below 55 Hz a big blow only eats the room of the others
DULL = [(3600, 0), (5000, -6)]
def door(size=1.0): return level(lay((strike(rng, 'wood', 175 / size, 'plate', 14, .75, wide=.5, ratio=1.3), 0), (thump(rng, 88 / size, .24), -3)))
def latch(): return level(lay((strike(rng, 'steel', rng.uniform(1700, 2100), 'bar', 5, .6, secs=.06, rest=16, wide=.2), 0), (strike(rng, 'wood', 620, 'plate', 8, .5, wide=.2), -5)))
def handset(force=.6, weight=.5): return level(lay((strike(rng, 'phone', 300, 'plate', 14, force, ratio=2.0, wide=.4), 0), (strike(rng, 'glass', 1500, 'plate', 7, force, secs=.09, rest=7), -10), (thump(rng, 82, .28), -5 + 8 * weight)))
def book(i, first=False): return level(lay((strike(rng, 'cloth', 120 + 3 * i, 'box', 12, .75, wide=.5), 0), (strike(rng, 'walnut' if first else 'card', 210 + 6 * i, 'plate', 12, .6, wide=.5), -5), (thump(rng, 54 + 1.6 * i, .42), 0), (air(rng, np.array([.2, 1, .7, .45, .25, .12, .05]), 0, 260, 900), -13, .012)))

# ---------------------------------------------------------------- the scenes
def silk(midi, seconds=3.6, force=.7):
    """A string of the zither: the nail, overtones that die one after the other, and the left hand that leans into the note."""
    t, out = clock(seconds), 0; lean = 2 ** ((.35 * np.exp(-t * 26) + .16 * np.sin(2 * np.pi * 4.6 * t) * np.clip((t - .45) / .5, 0, 1) * np.exp(-t * .9)) / 12); turn = np.cumsum(hz(midi) * lean) / SR
    for n in range(1, 15): out = out + np.sin(2 * np.pi * n * turn * np.sqrt(1 + .00012 * n * n)) * abs(np.sin(n * np.pi * .19)) / n ** (1.7 - .5 * force) * np.exp(-t * (.75 + .42 * n))
    return out * np.minimum(1, t / .0012) * np.clip((seconds - t) / .5, 0, 1) * .8
def motto(s):
    """Three strings are plucked: the first three steps of the tune, and nothing else to hear but the wood."""
    for f, i, n, low, words, x in ((15, 1, 64, 52, 5, -.45), (30, 3, 67, 55, 5, .3), (60, 2, 71, 40, 8, 0)):
        last = f == 60; s.both(f, silk(n, 3.8), .34 + .08 * last, x * .7, .7); s.both(f + .4, silk(low, 4.0, .5), .26 + .08 * last, x * .4, .6); s.play('harp', f, 1.5, [low, n], .44 + .08 * last); s.play('cpizz', f, .5, low, .5)
        s.ball(f, -2, note=n, surface=('wood', 300), force=.7); s.words(f + 1, words, 2.6, x=x, d=26, flat=True, db=-14)
    s.strike_up(60, .4); s.both(60, bell(83, 3.0, .3), .06, .1, 1); s.pad(60, 118, 'E', [.26, .40], synth=.3); s.fly('dot', 105, 119, -9, 260, 1900)
def intro(s):
    """One page, one ball; then a hundred of them, and a hundred kinds."""
    # three equal steps: two notes and the ball
    for f, n in ((0.6, 52), (8, 52)): s.play('cpizz', f, .3, n, .55); s.both(f, marimba(n, .4, .5), .20, 0, .25)
    s.bed(6, air(rng, np.linspace(.35, 1, 11) ** 1.3, .05, 500, 2600), -13, name='ball falls')
    page = level(lay((strike(rng, 'card', 165, 'plate', 16, 1, wide=.7), 0), (strike(rng, 'wood', 240, 'plate', 12, .8, wide=.5), -5), (thump(rng, 58, .5), 2), (bop(rng, 64, .9, dry=True), -3)))
    s.hit(16, page, 6, x=.1, d=14, name='page hit', wet=3); s.put('low', 16, boom(1.8), .55); s.play('piano', 16, .5, 'E2 B2', .80, ring=.5); s.hit(28, bop(rng, 64, .3), -11, 'things[0][ball]', x=.0, d=14, name='ball again')
    px, pd = s.path('page', 16, 48); s.bed(17, sheet(rng, 5.5 + 2 * np.sin(np.arange(int(.95 * SR)) / 5000), .95, px, 1.0), -7, name='page flies'); s.fly('page', 17, 46, -9, 220, 1500, 1.2)
    for f, n in ((26, 64), (31, 71)): s.both(f, marimba(n, .6), .34, .2, .4); s.play('vpizz', f, .5, n, .6)
    s.words(23, 2, 1.6, x=.2, d=20, flat=True); s.words(28, 5, 1.6, x=.35, d=20, flat=True)
    balls = [i for i, l in enumerate(s.labels) if l.endswith('[ball]')]; grown = [i for i, l in enumerate(s.labels) if l.endswith('[grown]')]; scale = [64, 67, 69, 71, 74, 76, 79, 81, 83, 86, 88]
    # the rain: every ball where and when it lands, low on the left, high on the right
    for i in balls:
        z, v = s.at[:, i, 2], s.vis[:, i]; q = int(np.argmax(v)); f = q + np.sqrt(max(0, z[q] - .627) / .11)      # it falls .11 k k, so any frame of the fall says when it lands
        if not v[q] or f < 40: continue                             # the first ball has been there since the beginning
        k = int(round(f)); x, d = float(np.clip(s.see[k, i, 0], -1.3, 1.3)), float(max(6, s.see[k, i, 2])); n = scale[int(np.clip((s.at[k, i, 0] + 21) / 42 * 10.99 + rng.normal(0, .7), 0, 10))]; f += rng.uniform(-.2, .2); y = bop(rng, n, rng.uniform(.4, .8), ('wood', rng.uniform(800, 1500)))
        s.hit(f, y, -13 + rng.uniform(-4, 1.5), x=x, d=d, name='rain'); s.hit(f + 12, lay((bop(rng, n, .3, dry=True), -5), (strike(rng, 'block', rng.uniform(1500, 2300), 'block', 5, .4, secs=.06, wide=.2, prime=1.3), 0)), -20 + rng.uniform(-3, 2), x=x, d=d, name='rain again', clear=.5, most=5.0, shy=True)      # the second touch is light: hardly any ball, a little floor
    s.travel(48, 72, -11, 150, 900); s.play('violins', 45, 1.0, [67, 71, 74], [.25, .72]); s.play('violas', 45, 1.0, [59, 62], [.25, .70]); s.play('celli', 45, 1.0, 47, [.25, .70])
    s.chord(75, CHORD['E'] + [76], .85, .42, .5); s.put('low', 75, boom(1.8), .45); s.words(74, 5, 3, x=-.45, d=45); s.words(79, 4, 3, x=-.4, d=45)
    s.groove(75, 180, ['E', 'G'], {'kick', 'clap', 'hat', 'bass', 'mallet'}, .95)
    # four jobs, four waves from left to right: a column of balls comes down, a string of the harp speaks
    for w, f in enumerate((116, 126, 136, 146)):
        for c in range(0, 29, 2): x = c / 14 - 1; s.hit(f + 11 + (c - 14 + 22 / 1.5) * 1.5 * .22 + rng.uniform(-.2, .2), bop(rng, TUNE[w] + [0, 3, 7, 10, 12, 15, 19, 22][c * 7 // 28], .45, dry=True), -13.5 + rng.uniform(-2, 1), x=x * .85, d=48, name='wave')
        for k in range(6): s.play('harp', f + 11 + k * 1.75, .8, TUNE[w] + [0, 3, 7, 10, 12, 15][k], .46 + .02 * k); s.both(f + 11 + k * 1.75, marimba(TUNE[w] + [0, 3, 7, 10, 12, 15][k], .4, .5), .07, -.8 + .32 * k, .4)
    for f, n in ((113, 5), (118, 5), (156, 6), (161, 5)): s.words(f, n, 3, x=-.45, d=45)
    # then every one of them turns into something else, and sounds like it
    for i in grown:
        f = int(np.argmax(s.vis[:, i])); m, f1, shape, n = of(s.what[i]); x, d = float(np.clip(s.see[f, i, 0], -1.3, 1.3)), float(s.see[f, i, 2]); big = rng.uniform(.8, 1.35)
        s.hit(f + rng.uniform(-.4, .4), strike(rng, m, f1 * 1.5 / big, shape, n, rng.uniform(.4, .8), secs=.5, rest=1.6, wide=.2), -13 + rng.uniform(-4, 1), x=x, d=d, name='becomes ' + m, clear=-2.0, most=2.0); s.hit(f + 13, strike(rng, m, f1 * 1.45 / big, shape, 6, .3, secs=.3, rest=2.5, wide=.2), -18, x=x, d=d, name='stands', clear=.5, most=5.0, shy=True)
    s.groove(180, 300, ['A', 'C'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'mallet', 'stab'}, 1.0); s.travel(184, 208, -10, 160, 1100, .5); s.travel(233, 256, -10, 160, 1200, -.5)
    s.pad(240, 300, 'C', [.40, .62], [71, 76]); s.pad(180, 240, 'A', [.34, .46]); s.ripple(254, (69, 72, 76, 79, 84), .52, 1.5, .03, -.3); s.words(252, 4, 3.4, x=-.45, d=45); s.words(257, 4, 3.4, x=-.45, d=45)
    s.chord(255, CHORD['A'] + [76], .78, .30, .5)
    for k in range(4): s.both(299 + k * 3.75, marimba([71, 69, 67, 64][k], .6), .26, .2, .4); s.play('vpizz', 299 + k * 3.75, .5, [71, 69, 67, 64][k], .6)
    s.words(296, 5, 3, x=-.45, d=45); s.words(301, 6, 3, x=-.4, d=45)
    s.travel(306, 330, -1, 180, 3000, 0, width=1.1); s.play('violins', 300, 1.0, [64, 71], [.3, .8]); s.play('celli', 300, 1.0, [40, 47], [.3, .8]); s.play('violas', 300, 1.0, [55, 59], [.3, .78])

def open_(s):
    """Eight notes land, and leave one by one."""
    land, gone, order = [4, 6, 8, 10, 11, 12, 13, 15], [45, 60, 75, 90, 98, 105, 113, 135], [5, 1, 3, 6, 0, 4, 2, 7]; wood = [205, 215, 200, 320, 208, 202, 245, 205]       # the lowest partial of each letter: the l is small and high
    s.bed(0, air(rng, np.sin(np.linspace(.6, 2.6, 15)), np.linspace(-.6, .6, 15), 260, 1300), -12, name='letters fall')
    for i, (f, n) in enumerate(zip(land, TUNE)):
        s.hit(f, block(wood[i], .7, .55), -2 + (i == 7) * 2, f'letters[{i}]', name='letter lands'); s.both(f, marimba(n, .65), .30, (i - 3.5) / 5, .4); s.play('piano', f, .5, [n, n - 12], .62, ring=.6); s.play('vpizz', f, .5, n, .66)
    s.chord(15, CHORD['E'], .8, .32, .5); s.put('low', 15, boom(1.4), .32); s.words(9, 3, 1.7, x=-.35, d=17, flat=True); s.words(15, 4, 1.7, x=.3, d=17, flat=True, db=-14)
    for b in range(2, 9): s.strike_up(b * 15, .40 * (1 - .05 * b)); s.play('cpizz', b * 15, .4, 40 if b % 2 == 0 else 47, .62 - .03 * b); s.both(b * 15, marimba(52, .3, .4), .12, 0, .2)
    for n, (f, i) in enumerate(zip(gone, order)):
        w = f'doors[{i}]'; s.hit(f - 1, latch(), -9, w, name='latch'); s.hit(f + 4, door(.85 if i == 3 else 1.0), -.5, w, name='trapdoor'); s.hit(f + 7.5, door(), -15, w, name='door swings'); s.hit(f + 11, door(), -21, w, name='door swings')
        s.hit(f + .5, slip(i, 100), -3 + (0, .8, -.6)[n % 3], w, wet=9, name='note falls'); (s.hit(f + 13, thump(rng, 66, .3), -21, w, d=30, wet=10, name='far below') if n in (0, 1, 2, 7) else None)
        if n < 7: s.hit(f + 3, strike(rng, 'card', 430, 'plate', 8, .5, wide=.3), -14, f'digits[{n + 1}]', name='day turns')
    for b, count in ((3, 7), (4, 6), (5, 5)):                       # what is left of the tune, with holes in it
        for k in range(8):
            if k in [o for o in range(8) if gone[order.index(o)] > b * 15]: s.both(b * 15 + k * 15 / 8, marimba(TUNE[k] + 12, .3, .3), .075, (k - 4) / 5, .5); s.play('harp', b * 15 + k * 15 / 8, .3, TUNE[k] + 12, .34)
    # the last one is alone: one violin holds its note, and it rocks from foot to foot
    s.play('solo', 106, 1.42, 76, [.20, .46, .40]); s.play('solo', 148.6, .30, 59, [.22, .05], legato=True, slide=.40)
    for k in range(8): s.hit(118.5 + k * 2.17, strike(rng, 'wood', 330 + 40 * (k % 2), 'box', 9, .3, wide=.2), -22 + 1.1 * k, 'letters[7]', x=.62 + .05 * (-1) ** k, d=17, name='e rocks')
    s.words(140, 3, 1.7, x=.3, d=17, flat=True, db=-15)
    # the Agent
    s.fly('dot', 141, 149, -14, 500, 2200); s.ball(150, 0, note=64); s.ball(165, -1, note=67, again=None); s.ball(177, -1, note=71); s.both(150, marimba(52, .5, .6), .18, 0, .3); s.play('cpizz', 150, .5, 40, .7)
    for k, (f, n) in enumerate(((163, 71), (166, 74), (169, 76))): s.both(f, marimba(n, .6), .26, .1 * k, .4); s.play('vpizz', f, .5, n, .6); s.words(f - 3, 2, 1.7, x=-.3 + .3 * k, d=18, flat=True)
    for b in range(11, 14): c = clap(.13, .6); s.put('drums', b * 15, c, .26, -.2); s.put('keysend', b * 15, c, .15, -.2); s.play('cpizz', b * 15, .4, [40, 43, 45][b - 11], .68); s.put('low', b * 15, bass(40, .2, .2), .16)
    s.hit(191, bop(rng, 71, .4), -12, 'dot', name='ball tips'); s.hit(194, slipping(76, 'violin', 1.0, 2.6), -6, 'dot', x=.2, wet=10, name='ball falls'); s.travel(196, 224, -4, 130, 1500, 0, width=1.1, steep=26); s.play('violins', 195, 1.0, [64, 71], [.25, .74]); s.play('celli', 195, 1.0, [40, 47], [.3, .76])

def roll(s):
    """The groove, and ten cards to come back on."""
    s.put('low', 0, boom(2.0), .45); s.groove(0, 120, ['E', 'E', 'G', 'A'], {'kick', 'clap', 'hat', 'bass'}, .95, ((60, 120, 'clap', .82),)); s.groove(120, 240, ['E', 'G', 'A', 'B'], {'kick', 'clap', 'hat', 'bass', 'stab', 'shaker'}); s.pad(0, 60, 'E', [.45, .30], synth=.25)
    s.fly('away', 3, 11, -11, 200, 1100); s.hit(12, block(150, .9, .95), 4, 'away', name='e lands'); s.hit(24, block(165, .5, .7), -4, 'away', name='e lands again')
    # it rolls away: its real turns, and a knock whenever its mouth meets the floor
    def e_rolls(who, a, b, db, broken):
        i = s.find(who); p = s.at[a:b + 1, i, :2]; turn = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))] / 1.62; x, d = s.path(who, a, b); s.bed(a, rolling(rng, turn, 'wood', 165, x, np.clip(24 / d, .5, 1.8), broken), db, name='rolls')
        return turn
    e_rolls('away', 24, 80, -5, (2.2, 2.85)); s.hit(80, block(190, .3, .4), -14, 'away', name='e stops')
    s.words(15, 5, 2.3, x=-.3, d=26, flat=True); s.words(26, 5, 2.3, x=-.3, d=26, flat=True)
    for f, q in ((20, -7), (34, -6), (48, -6)): s.ball(f, q, again=None)
    for n in range(10): s.hit(7 + n, strike(rng, 'card', 300 + 12 * n, 'plate', 7, .3), -17, f'cards[{n}][0]', name='card stands up', most=7.0)
    s.ball(60, 0, surface=('card', 260), force=.9, again=None); up = [64, 67, 69, 71, 74, 76, 79, 81, 83, 86]
    for n in range(9):                                              # one card meets the next eight frames after it began to fall
        f, w = 68 + 6 * n, f'cards[{n + 1}][0]'; s.hit(f, level(lay((strike(rng, 'card', 235 + 14 * n, 'plate', 12, .7, wide=.4), 0), (strike(rng, 'block', 620 + 45 * n, 'block', 9, .6), -4))), -2, w, name='card meets card'); s.hit(f + 5, block(260, .4, .25, 'card', 'plate'), -13, f'cards[{n}][0]', name='card lies down')
        if n != 2: s.play('vpizz', f, .4, up[n], .60 + .012 * n); s.play('harp', f, .4, up[n], .42); s.both(f, marimba(up[n], .5, .5), .11, s.where(w, f)[0], .35)      # the third one keeps still: the first letter of the word is found
    s.ball(76, -8, again=None)
    s.hit(120, level(lay((strike(rng, 'card', 170, 'plate', 14, 1, wide=.6), 0), (strike(rng, 'wood', 170, 'box', 14, .95, wide=.4), 0), (thump(rng, 70, .32), 1))), 5, 'home', name='slap'); s.play('vpizz', 120, .5, 86, .8); s.play('harp', 120, 1, [74, 79, 86], .62); c = clap(.3); s.put('drums', 120, c, .45); s.put('keysend', 120, c, .3)
    e_rolls('home', 120, 167, -4, (.5, 1.2))
    for k, q in enumerate((168, 173.7, 179.4, 185)): s.hit(q, strike(rng, 'wood', 200, 'box', 10, .35), -13 - 4 * k, 'home', name='e rocks')
    s.words(128, 5, 2, 'say[2]'); s.words(139, 7, 2, 'say[3]'); s.ball(178, -3, surface=('wood', 420))
    s.fly('big[0]', 171, 180, -13, 180, 900); s.hit(175, block(210, .5, .5, 'card', 'plate'), -7, 'big[9]', x=.45, name='card rises'); s.type([186 + 2.4 * i for i in range(8)], -11, .45)
    s.ripple(216, (76, 79, 83, 88), .55, 1.65, .035, .3); s.hit(216, strike(rng, 'card', 280, 'plate', 9, .5), -12, 'big[9]', name='answer')
    s.travel(236, 254, -3, 160, 2600, 0, width=1.1); s.play('violins', 225, 1.0, [66, 71], [.3, .75]); s.play('violas', 225, 1.0, [57, 63], [.3, .75]); s.play('celli', 225, 1.0, 47, [.3, .72]); s.label(64, letter=0)

def phone_rises(s, force=.5, weight=.5, low=150, high=900, spin=5.0, db=1):
    """It shoots up and turns over (frames 3 to 14) and is in place at 16. The first beat belongs to it."""
    s.fly('phone', 2, 18, db, low, high, 1.0, flutter=spin); s.hit(16.5, handset(force, weight), -5, 'phone', name='phone stands')
FIRST = ((0, 15, 'kick'), (0, 15, 'bass', .5))
def used(s, begin, taps, typed, until, bars, parts, amp, side=.3, keys=-12, but=()):
    s.groove(0, until, bars, parts, amp, but)
    for n, f in enumerate(taps): s.touch(begin + f, TUNE[n % 8] + 12)
    s.type([begin + f for f in typed], keys, side)

def use_words(s):
    phone_rises(s, .45, .4, 170, 1100, 5.5); used(s, 20, [16, 44, 84, 126], [52, 55, 58, 61, 64, 67, 70, 73], 195, ['G', 'A', 'E', 'B'], {'kick', 'clap', 'hat', 'bass', 'mallet'}, .80, .35, but=FIRST)
    for f, n in ((24, 3), (50, 6), (76, 3), (106, 4), (138, 6), (160, 6)): s.words(f, n, 1.7, x=-.35, d=22, db=-16)
    s.ball(30, -7, surface=('phone', 700)); s.ball(180, -7, surface=('phone', 700), again=None); s.ripple(106, (71, 76, 79), .44, 1.5, .02, .2); s.ripple(163, (72, 76, 79, 84), .52, 1.65, .03, -.2); s.label(24)
    s.pad(120, 180, 'E', [.30, .42], synth=.2); s.pad(0, 60, 'G', [.38, .30], synth=.2)
    s.hit(191, handset(.4, .7), -8, 'phone', name='phone leaps'); s.fly('phone', 192, 206, -7, 170, 1300)

def funnel(s):
    """A heap of words, three let through."""
    s.fly('arms[0]', 1, 8, -11, 130, 700); s.hit(9, color(level(lay((strike(rng, 'lacquer', 118, 'box', 20, .9, wide=.7), 0), (strike(rng, 'wood', 205, 'plate', 14, .8, wide=.7), -4), (thump(rng, 50, .5), 3))), LIGHTER), 5, 'arms[0]', x=.05, name='v lands')
    s.groove(0, 105, ['A', 'A', 'G', 'G'], {'kick', 'clap', 'shaker', 'bass'}, .9); s.groove(105, 210, ['A', 'G', 'C', 'B'], {'kick', 'clap', 'hat', 'bass', 'stab'}, .95)
    s.hit(13, strike(rng, 'card', 260, 'plate', 10, .5), -13, 'form', name='card pops'); s.touch(27, None, -3); s.play('harp', 27, .5, [64, 76], .45); s.label(36, letter=1)
    for f in (34, 52, 72): s.ball(f, -5, again=14 if f != 52 else None)
    # the pour: 150 small wooden tiles, each blow as it happened in the simulation, longer words lower
    T = [i for i, l in enumerate(s.labels) if l.startswith('tiles')]; at, vis, see = s.at[:, T], s.vis[:, T], s.see[:, T]; blow = np.diff(np.diff(at, axis=0), axis=0); blow[:, :, 2] += .0108; j = np.linalg.norm(blow, axis=2) * (vis[1:-1] & vis[2:] & vis[:-2]); wide = [4.05 - .3 * ((i * 7) % 9) for i in range(len(T))]; count = 0
    for f in range(25, len(j)):
        order = np.argsort(-j[f])[:9]                               # what more than nine at once would add, nobody can tell apart
        for i in order:
            if j[f, i] < .15: continue
            x, d = float(np.clip(see[f, i, 0], -1.4, 1.4)), float(see[f, i, 2]); floor = at[f + 1, i, 2] < 1.2; f1 = (1250 if not floor else 900) * (4.05 / wide[i]) ** .8 * .8; hard = float(np.clip(j[f, i] / .9, .15, 1)); count += 1
            s.hit(f + 1 + rng.uniform(-.5, .5), strike(rng, 'block', f1, 'bar', 5, .35 + .6 * hard, secs=.07, wide=.15, hiss=-3), -24.5 + 12 * hard + rng.uniform(-3, 1), x=x, d=d, name='tile', wet=-3, clear=None)
    for f in (120, 135, 150):                                       # the little door, and what falls through it
        n = (120, 135, 150).index(f); w = f'good[{n}]'; s.hit(f - 1, level(lay((latch(), 0), (door(.7), -1))), -1, 'gate', name='gate opens'); s.hit(f + 8.5, door(.6), -9, 'gate', name='gate shuts'); size = (.85, 1.25, .95)[n]; s.hit(f + 12, block(265 * size, .8, .5, 'block'), 1, w, name='word lands'); s.fly(w, f + 13, f + 25, -17, 220, 1100); s.hit(f + 26, block(250 * size, .7, .45, 'block'), -1, w, name='word lands again')
        note = (69, 72, 76)[n]; s.both(f, marimba(note, .7), .34, 0, .4); s.play('vpizz', f, .6, note, .72); s.play('harp', f + 2, 1, note + 12, .5); s.play('cpizz', f, .5, note - 24, .68)
    for n, (f, down) in enumerate(((105, 133), (127, 155), (142, 170))):        # thrown out at the top, and down on the left, later than one expects
        w = f'bad[{n}]'; low = strike(rng, 'rubber', [92, 86, 98][n], 'box', 8, .8, secs=.28, rest=.5); s.hit(f, level(lay((low, 0), (strike(rng, 'lacquer', 330, 'plate', 10, .8), -5))), 0, w, x=-.35, name='thrown out'); s.fly(w, f, down, -14, 220, 1300, flutter=7); s.hit(down, block((300, 250, 285)[n], .95, .6, 'block'), 2, w, name='reject lands'); s.hit(down + 5, crumbs(rng, 'block', 700, 5, .22, .3), -14, w, name='reject settles'); s.words(f + 6, 3 + n, 1.2, x=-.8, d=34, db=-15)
    for f, k in zip((116, 126, 131, 141, 146, 156), range(6)): s.ball(f, -9, again=None, surface=('lacquer', 700))
    for f, n in ((40, 5), (48, 4), (112, 5), (122, 4)): s.words(f, n, 1.8, x=.6, d=34, db=-15)
    s.bed(207, air(rng, np.linspace(.1, 1, 10), 0, 200, 1300), -6, name='sheet falls'); s.hit(216, color(level(lay((strike(rng, 'card', 105, 'plate', 18, .95, wide=.9), 0), (thump(rng, 56, .4), 2), (sheet(rng, 4, .3), -8))), LIGHTER), 5, x=0, d=20, name='sheet slams', wet=3); s.play('violins', 180, .95, [63, 71], [.3, .62]); s.play('violas', 180, .95, [57, 66], [.3, .6]); s.play('celli', 180, .95, 47, [.3, .6])
    print('funnel:', count, 'blows of the simulation are heard')

def use_pick(s):
    s.fly('phone', 6, 17, -9, 150, 1000); s.hit(18, handset(.95, 1.0), 3, 'phone', name='phone lands'); s.hit(34, handset(.4, .6), -9, 'phone', name='phone settles')
    used(s, 22, [14, 38, 76], [44, 48, 52, 56, 60, 64], 105, ['C', 'D'], {'walk', 'snap', 'shaker', 'hat', 'kick'}, .90, -.3, -6); s.groove(105, 195, ['E', 'G'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab'}, .88)
    s.ball(40, -8, surface=('phone', 700))
    for n, f in enumerate((108, 118, 128, 138)): s.ball(f, -3, surface=('glass', 1500), note=64 + [0, 3, 7, 10][n], again=None); s.play('vpizz', f, .4, 64 + [0, 3, 7, 10][n], .60); s.play('cpizz', f, .4, 52 + [0, 3, 7, 10][n], .52)
    for n in range(6):                                              # six words walk out of the phone and pile up
        w = f'tiles[{n}]'; note = [64, 67, 71, 74, 76, 79][n]; f = 151 + 4 * n; s.fly(w, 142 + 4 * n, 150 + 4 * n, -13, 320, 1700, flutter=5); s.hit(f, level(lay((strike(rng, 'block', hz(note), 'bar', 9, .55, wide=.3), 0), (strike(rng, 'wood', 270, 'plate', 12, .45), -6), (thump(rng, 100, .2), -6))), 0, w, name='word is set down'); s.both(f, marimba(note + 12, .5, .5), .12, .3, .4); s.play('harp', f, .6, note + 12, .5)
    for f, n in ((26, 4), (54, 8), (92, 3), (113, 8), (150, 5)): s.words(f, n, 1.7, x=.4, d=22, db=-16)
    s.label(26, True); s.pad(0, 60, 'C', [.40, .34], synth=.2); s.pad(60, 105, 'D', [.34, .42], synth=.2, legato=True); s.pad(150, 195, 'E', [.32, .50], synth=.2); s.fly('phone', 193, 206, -11, 130, 700)

def teach(s):
    """The word is a flight of steps: every letter is set down one step higher, on the next note of the scale, and the ball goes up the same way."""
    scale = [64, 67, 69, 71, 74, 76, 79, 81]; steps = [(15, 0), (30, 2), (45, 4), (60, 6), (75, 7)]
    for i in range(8):
        f = 10 + 1.5 * i; s.hit(f, level(lay((strike(rng, 'block', hz(scale[i]) / 2, 'bar', 9, .55, wide=.3), 0), (strike(rng, 'wood', 210 + 14 * i, 'box', 11, .5), -4), (thump(rng, 96, .18), -7))), -4, f'letters[{i}]', name='letter is set down'); s.both(f, marimba(scale[i], .5, .5), .16, (i - 3.5) / 5, .4)
    for n, (f, i) in enumerate(steps): s.ball(f, -1, note=scale[i], surface=('wood', 520)); s.play('vpizz', f, .5, scale[i], .62); s.play('harp', f, .8, [scale[i] - 12, scale[i]], .50 + .03 * n); s.both(f, marimba(scale[i] + 12, .55), .20, .1 + .15 * n, .45); (s.fly('dot', f - 11, f - 1, -17, 260, 1500) if n else None)
    s.words(3, 6, 1.75, x=-.55, d=28); s.words(18, 2, 1.7, x=.1, d=27, flat=True, db=-16)
    for f, c in ((30, 3), (45, 5), (60, 5)): s.words(f, c, 1.1, x=-.6, d=28)
    s.groove(0, 120, ['C', 'D'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'mallet'}, .86); s.pad(0, 60, 'C', [.40, .46], synth=.3); s.pad(60, 118, 'D', [.46, .56], synth=.3, legato=True); s.travel(110, 124, -13, 200, 1300, .4); s.label(20)

def plan(s):
    """Waggons are coupled one by one, then the wheels find the beat."""
    cars = ['gradient', 'evacuate', 'derive', 'solution', 'mitigate', 'validate', 'baseline']; moved = ['evacuate', 'derive', 'mitigate', 'gradient', 'baseline', 'validate', 'solution']; tone = dict(zip(cars, (205, 190, 222, 198, 214, 208, 200)))
    rail = lambda force=.6, f1=880: strike(rng, 'steel', f1 * rng.uniform(.94, 1.07), 'bar', 7, force, secs=.5, rest=4.5, wide=.6, twin=.3)
    waggon = lambda w, force=.7: level(lay((strike(rng, 'wood', tone.get(w, 170), 'box', 14, force, wide=.35), 0), (rail(force), -6), (thump(rng, 78, .24), -5)))
    s.hit(4, waggon('engine', .8), 0, 'engine', name='engine lands')
    for n, w in enumerate(cars): f = 8 + 4 * n; s.hit(f, waggon(w), -1, f'cars[{w}]', name='waggon lands'); s.hit(f + 12, waggon(w, .3), -14, f'cars[{w}]', name='waggon bounces')
    for f, n in ((9, 71), (15, 67)): s.both(f, marimba(n, .6), .26, 0, .4); s.play('vpizz', f, .5, n, .6)
    s.groove(0, 60, ['E', 'E'], {'walk', 'shaker', 'snap'}, .85); s.groove(60, 180, ['E', 'G', 'A'], {'kick', 'clap', 'hat', 'bass', 'mallet'}, .88); s.groove(180, 330, ['C', 'D', 'E'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab'}, .93, ((240, 330, 'bass kick+'),))      # from 240 on the wheels are the bass and the drum
    for f, n in ((6, 5), (12, 5), (74, 4), (80, 5), (112, 3), (118, 6), (184, 8), (190, 6), (250, 5), (256, 6)): s.words(f, n, 2.7, x=0, d=44, db=-15)
    s.ball(26, -6)
    for n, w in enumerate(moved):                                   # the ball jumps on one, it goes over the others, the rest closes up
        f = 62 + 17 * n; c = f'cars[{w}]'; note = [64, 67, 69, 71, 74, 76, 79][n]; s.ball(f + 1, -4, note=note, again=None, surface=('wood', 520)); s.fly(c, f + 1, f + 12, -11, 170, 950)
        if w == 'evacuate': s.hit(f + 13, block(185, .8, .7), -1, c, name='waggon put aside')
        else: s.hit(f + 13, waggon(w, .8), 1, c, name='waggon set down')
        s.bed(f + 2, rub(rng, np.sin(np.linspace(0, np.pi, 11)) ** 2 + .01, 'steel', 620, .1), -21, name='others close up'); s.hit(f + 14, strike(rng, 'card', 330, 'plate', 9, .5), -11, f'notes[{w}]', name='sign on the roof'); s.play('harp', f + 13, 1.2, note + 12, .52); s.both(f + 13, bell(note + 12, 1.2, .3), .03, .1, .6)
    s.ball(195, -7, again=None); s.ball(218, -3, surface=('wood', 420)); s.chord(187, CHORD['C'], .76, .28, .5); s.ripple(193, (72, 76, 79, 83), .48, 1.5, .02)
    # it leaves. The whistle has three pipes; every joint of the rail is counted by the wheels at their real speed: one joint to the beat
    t = clock(.85); breath = band(rng.standard_normal(len(t)), 1200, 4200) * .05; scoop = 2 ** (-.10 * np.exp(-t * 26)); pipes = sum(a * np.sin(2 * np.pi * np.cumsum(hz(n) * scoop * (1 + .003 * np.sin(2 * np.pi * 5.6 * t + n))) / SR) + .18 * a * np.sin(4 * np.pi * np.cumsum(hz(n) * scoop) / SR) for n, a in ((71, .8), (76, 1), (79, .8))); s.hit(232, level(fade((pipes + breath * 3) * np.minimum(1, t / .035) * np.exp(-t * 1.1), .01, .3)), -9, 'engine', name='whistle', wet=6)
    ride = np.array([0 if f < 236 else .5 * .042 * min(f - 236, 24) ** 2 + max(0, f - 260) for f in range(0, 346)]); when = lambda way: float(np.interp(way, ride[236:], np.arange(236, 346)))
    for k in range(6): f = when(2.9 * (k + 1)); s.hit(f, level(fade(band(rng.standard_normal((9600, 2)), 380, 2600) * np.exp(-np.arange(9600) / SR * 22)[:, None], .006, .05)), -13 - 2.4 * k, 'engine', name='steam')
    joints = [22.0 + 15 * k for k in range(-1, 7)]; axles = [('engine', -2.7 - 1.15, 0), ('engine', -2.7 + 1.15, -2)] + [(f'cars[{w}]', 5.7 * (i + .5) + a, -9 - 1.8 * i) for i, w in enumerate(('derive', 'mitigate', 'gradient', 'baseline')) for a in (-1.55, 1.55)]
    for q in joints:
        for who, a, quiet in axles:
            f = when(q + a + 2.7 + 1.15) if q + a + 3.85 > .3 else 0
            if not 238 < f < 341: continue
            s.hit(f + rng.uniform(-.1, .1), level(lay((strike(rng, 'block', 760 * rng.uniform(.93, 1.08) * (1.12 if a < 0 else 1), 'bar', 5, .7, secs=.14, wide=.3, prime=1.6), 0), (strike(rng, 'steel', 1230 * rng.uniform(.94, 1.07), 'bar', 3, .7, secs=.16, rest=14, wide=.3, touch=3, prime=2), -3), (strike(rng, 'wood', 205, 'box', 8, .6), -7))), -1 + quiet + min(0, (f - 262) / 24), who, name='rail joint', wet=-3, clear=2.5, most=6.0)
    s.bed(236, rolling(rng, ride[236:342] / .46, 'steel', 430, -.35, None, (), 260, 2), -17, name='wheels')
    bx = [s.find(f'boards[{k}]') for k in range(4)]; ex = s.find('engine')
    for k, n in enumerate((71, 74, 79, 83)):
        gap = s.at[236:, ex, 0] - s.at[236:, bx[k], 0]; f = 236 + int(np.argmax(gap < 0)); s.ripple(f, (n, n + 5), .54, 1.0, .03, -.3); v = np.exp(-((np.arange(16) - 8) / 3.2) ** 2); s.bed(f - 8, air(rng, v + .02, np.linspace(-.55, .35, 16), 200, 1100), -15, name='stop goes by')
    s.pad(180, 240, 'C', [.36, .50]); s.pad(240, 300, 'D', [.44, .56], legato=True); s.pad(300, 341, 'E', [.52, .64], legato=True); s.label(66); s.label(254); s.travel(326, 344, -10, 150, 1100)

def use_why(s):
    phone_rises(s, .7, .8, 120, 760, 4.2); used(s, 18, [14, 57], [], 165, ['E', 'A', 'G'], {'kick', 'snap', 'bass', 'shaker', 'mallet'}, .83, but=FIRST); s.ball(30, -7, surface=('phone', 700)); s.pad(0, 60, 'E', [.36, .30], synth=.2)
    for f, n in ((24, 5), (54, 6), (102, 5), (141, 7)): s.words(f, n, 1.7, x=-.4, d=22, db=-16)
    s.hit(78, strike(rng, 'phone', 900, 'plate', 7, .3), -20, 'phone', name='fold opens'); s.fly('phone', 98, 99, -40); v = np.sin(np.linspace(.1, np.pi, 14)) ** 1.3; s.bed(98, air(rng, v, np.linspace(.3, -.35, 14), 260, 1500), -10, name='card comes out'); s.hit(104, strike(rng, 'card', 210, 'plate', 11, .5, wide=.5), -8, x=-.3, d=20, name='card stands')
    s.ball(106, -7, surface=('glass', 1500), again=None); s.ball(118, -7, surface=('glass', 1500), again=None); s.ball(134, -8); s.ripple(107, (71, 74, 79, 83), .52, 1.65, .03, -.3); s.pad(105, 165, 'A', [.34, .48], [71, 76], synth=.25); s.travel(168, 179, -5, 260, 2800, -.8); s.label(24)

def use_api(s):
    s.travel(0, 9, -7, 260, 2600, .8); used(s, 14, [12, 30, 52, 87, 121], [], 105, ['G', 'A'], {'four', 'hat', 'walk', 'snap'}, .83); s.groove(105, 210, ['C', 'D'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab', 'mallet'}, .90, ((105, 130, 'hat shaker'),))
    s.type([71 + 2 * n for n in range(13)], -13, -.3); s.type([106 + n for n in range(23)], -11, -.3)               # the key is pasted in: a purr, not twenty-three knocks
    s.ball(26, -8, surface=('phone', 700)); s.ball(138, -4, surface=('glass', 1500), note=67, again=None); s.ball(147, -4, surface=('glass', 1500), note=71, again=None); s.ball(162, -8, again=None); s.ball(190, -9)
    for f, n in ((16, 5), (50, 5), (72, 4), (102, 6), (134, 3), (158, 4)): s.words(f, n, 1.7, x=.45, d=23, db=-16)
    s.ripple(153, (67, 71, 74, 79, 83), .54, 1.5, .035, -.3)
    for n in range(5):
        w = f'blocks[{n}]'; f = 167 + 5 * n; note = [64, 67, 71, 74, 79][n]; s.hit(f, level(lay((strike(rng, 'block', hz(note) * .5, 'bar', 10, .8, wide=.35), 0), (strike(rng, 'wood', 215 + 14 * n, 'plate', 12, .7), -3), (thump(rng, 84 + 4 * n, .26), 0))), 2, w, name='maker lands'); s.hit(f + 10, block(260 + 14 * n, .3, .2, 'block'), -14, w, name='maker settles', clear=1.0, most=6.0, shy=True); s.play('cpizz', f, .5, note - 12, .68); s.play('vpizz', f, .5, note, .62)
    s.pad(105, 165, 'C', [.32, .48], synth=.25); s.pad(165, 208, 'D', [.46, .60], synth=.25, legato=True); s.label(18, True); s.fly('phone', 208, 219, -12, 130, 700)

def city(s):
    """The pulse opens up; three towers, three rising runs."""
    s.travel(0, 10, -6, 150, 1500); s.chord(1, CHORD['C'], .72, .32, .5); s.play('piano', 1, .8, 'C2 G2 E4 B4', .6, ring=1.5); s.bed(6, rub(rng, np.sin(np.linspace(.05, 3.1, 13)) ** 2 + .01, 'card', 190, np.linspace(0, -.45, 13)), -8, name='a slides')
    s.pad(0, 75, 'C', [.40, .52, .42], [67, 76]); s.pad(75, 135, 'D', [.44, .56], [66, 69, 74], legato=True); s.pad(135, 195, 'E', [.56, .66], [67, 71, 76], legato=True); s.pad(195, 252, 'G', [.62, .54], [67, 74, 79], legato=True)
    s.groove(0, 75, ['C'], {'walk', 'snap'}, .8); s.groove(75, 240, ['D', 'E', 'G'], {'four', 'hat', 'walk', 'mallet', 'snap'}, .80, ((112, 128, 'mallet'),))
    for (f, c), n in zip(((12, 5), (22, 7), (36, 7), (46, 5)), (72, 76, 79, 84)): s.words(f, c, 2, x=.35, d=21, flat=True, db=-15); s.both(f + 3, marimba(n, .55), .24, .25, .4); (s.play('vpizz', f + 3, .5, n, .58) if n != 84 else s.play('harp', f + 3, .8, n, .55))
    # a town of words grows from the middle outwards: taller ones lower
    for i, l in enumerate(s.labels):
        if not l.startswith('blocks['): continue
        c = s.at[80, i]; dist = float(np.linalg.norm(c[:2] - [0, 11])); f = 77 + .55 * dist; x, y, d = s.see[int(min(254, f)), i]
        if abs(x) < 1.5 and f < 112: s.hit(f + rng.uniform(-.3, .3), strike(rng, 'block', rng.uniform(260, 520), 'box', 9, .5, wide=.2), -14 + rng.uniform(-3, 1), x=float(x), d=float(max(8, d)), name='word stands up', clear=-2.0, most=2.0)
    s.travel(78, 104, -9, 150, 1100)
    solo = [(135, 1.0, 71, [.42, .56]), (165, .5, 74, .56), (180, .5, 76, .60), (195, 1.0, 79, [.60, .68]), (225, .9, 74, [.62, .40])]
    for k, (f, d, n, q) in enumerate(solo): s.play('solo', f, d, n, q, legato=k > 0, slide=.06 if k == 3 else 0)
    for (f, base), w, f1 in zip(((118, 62), (142, 64), (172, 67)), ('derive', 'evaluate', 'mitigate'), (120, 104, 112)):      # each tower: it pushes up, overshoots, stands
        i = next(k for k, l in enumerate(s.labels) if l.startswith('blocks[') and s.see.shape and k in TOWER[w]); x, d = float(np.clip(s.see[f + 4, i, 0], -1, 1)), float(max(8, s.see[f + 4, i, 2]))
        s.bed(f, rub(rng, np.r_[.3, 1, .9, .55, .3, .2, .15, .1, .05], 'wood', 2 * f1, x, 1.1), -4, name='tower grows'); s.hit(f + 3.2, level(lay((strike(rng, 'wood', f1, 'box', 20, .85, wide=.8), 0), (thump(rng, 52, .45), 2))), 3, x=x, d=d, name='tower stands', wet=2); s.hit(f + 9, lay((strike(rng, 'wood', f1 * 1.5, 'box', 12, .4, wide=.6), 0), (strike(rng, 'block', 6 * f1, 'block', 7, .5, wide=.5), -3)), -8, x=x, d=d, name='tower settles', clear=1.0, most=6.0, shy=True)
        up = 0 if w == 'derive' else 12                             # the first run stays low: the letter a is found on top of it
        for k, step in enumerate((0, 2, 4, 7, 9, 12)): s.play('harp', f + k * 1.25, .5, base + step + up, .50 + .02 * k); (s.play('vpizz', f + k * 1.25, .4, base + step, .52) if k % 2 == 0 else None)
    for f in (88, 103, 118, 142, 158, 172): s.ball(f, -5 if f not in (118, 142, 172) else -4, again=None)
    s.words(98, 6, 2.3, 'signs[0]', db=-14); s.words(129, 6, 2.3, 'signs[1]', db=-14); s.touch(186, None, 0); s.hit(186, strike(rng, 'wood', 160, 'box', 12, .4), -8, 'touch.root', name='tower tapped'); s.fly('gloss', 184, 196, -40); s.hit(188.5, strike(rng, 'card', 190, 'plate', 12, .6, wide=.5), -6, 'gloss', name='card swings up'); s.ripple(190, (83, 86, 91), .56, 1.5, .04, .4); s.words(200, 6, 1.5, 'tap'); s.label(104, letter=2); s.travel(240, 254, -4, 260, 2800, .8)
TOWER = {}

def use_read(s):
    s.travel(0, 9, -7, 260, 2600, .8); used(s, 14, [14, 30, 62], [36, 40, 44, 48, 52], 75, ['A', 'G'], {'four', 'hat', 'walk', 'snap'}, .83, .4); s.groove(75, 210, ['C', 'D', 'E'], {'four', 'hat', 'shaker', 'walk', 'mallet', 'snap'}, .86)
    s.ball(30, -8, surface=('phone', 700));
    for n, f in enumerate((86, 95, 104)): s.ball(f, -3, surface=('glass', 1500), note=67 + [0, 4, 7][n], again=None); s.play('vpizz', f, .4, 67 + [0, 4, 7][n], .60); s.play('cpizz', f, .4, 55 + [0, 4, 7][n], .52)
    s.ball(120, -9, surface=('phone', 700), again=None); s.hit(108, sheet(rng, 6, .4, .4), -11, x=0, d=19, name='the article is there'); s.chord(108, CHORD['C'], .66, .25, .5); s.pad(75, 135, 'C', [.32, .46], synth=.25); s.pad(135, 195, 'D', [.44, .52], synth=.25, legato=True); s.pad(195, 222, 'E', [.52, .62], synth=.25, legato=True)
    s.touch(142, None, 0); s.play('harp', 142, .6, [69, 81], .5); s.fly('phone', 156, 157, -40); v = np.sin(np.linspace(.1, np.pi, 14)) ** 1.3; s.bed(156, air(rng, v, np.linspace(.3, -.45, 14), 260, 1500), -10, name='card comes out'); s.hit(161.5, strike(rng, 'card', 215, 'plate', 11, .5, wide=.5), -8, x=-.45, d=19, name='card stands'); s.ripple(164, (74, 78, 81, 86), .54, 1.65, .03, -.3)
    for f, n in ((20, 5), (48, 4), (78, 6), (112, 7), (150, 5)): s.words(f, n, 1.7, x=-.45, d=20, db=-16)
    s.label(18); s.travel(213, 224, -4, 260, 2800, -.8)

def knot(s):
    """Strings pulled tight, then five cuts."""
    s.travel(0, 9, -6, 260, 2600, -.8); s.groove(0, 75, ['B'], {'walk', 'shaker'}, .72); s.both(0, wash([47, 54, 60, 65], 2.8, 900, .1, .4), .5, 0, .4)
    s.play('bass', 0, 2.75, 35, [.40, .62]); s.play('celli', 0, 2.75, 47, [.40, .64]); s.play('violas', 0, 2.75, [54, 60], [.38, .64]); s.play('violins', 0, 2.75, [65, 71], [.30, .66])
    for i in range(14): n = 59 + int(rng.choice([0, 1, 5, 6, 7, 12, 13])); s.play('vpizz' if i % 2 else 'cpizz', 8 + i * 5.2, .3, n, .40 + .015 * i)
    # the chain creaks each time it is drawn in or gives: as fast as it really does
    links = [i for i, l in enumerate(s.labels) if l.startswith('tiles[') and l.endswith('[0]')]; ball_ = s.at[:, links] - s.at[:, links].mean(1, keepdims=True); tight = abs(np.gradient(np.linalg.norm(ball_, axis=2).mean(1)))
    for k, (a, b) in enumerate(((45, 57), (58, 71), (71, 85))): v = tight[a:b]; s.bed(a, creak(rng, v - .9 * v.min() + 1e-4, 'wood', 930 + 170 * k, .15, 46 + 10 * k), -7 + 1.5 * k, name='chain creaks', clear=3.0, most=6.0)
    for f, n in ((14, 7), (56, 9)): s.words(f, n, 1.7, x=-.5, d=30, db=-15)
    tiles = [i for i, l in enumerate(s.labels) if l.startswith('tiles[') and l.endswith('[0]')]; X = s.at[110, tiles, 0]; half = abs(X - X.mean()).max()
    for i, x in zip(tiles, X - X.mean()): e = abs(x) / half; s.hit(88 + 8 * (1 - e) + rng.uniform(-.4, .4), strike(rng, 'block', 1350 * rng.uniform(.8, 1.25), 'bar', 5, .6, secs=.06, wide=.1), -17 + 7 * (1 - e) + rng.uniform(-3, 1), x=float(np.clip(x / half * 1.6, -1.2, 1.2)), d=28, name='link snaps straight', wet=-2, clear=None)      # from both ends to the middle
    v = np.linspace(.15, 1, 20) ** 1.4; s.bed(79, rub(rng, v, 'wood', 260, 0, 1.7, 1500), -6, name='pull'); s.play('solo', 78, .74, 59, [.35, .6]); s.play('solo', 100, .5, 76, [.7, .3], legato=True, slide=.45)
    s.hit(99, level(lay((strike(rng, 'wood', 140, 'box', 18, 1, wide=1), 0), (thump(rng, 62, .4), 0), (crumbs(rng, 'block', 1200, 14, .4), -8, .01))), 3, x=0, d=26, name='chain is taut', wet=3); s.play('cpizz', 100, 1.5, [40, 47], .92); s.both(100, marimba(40, .7, 1.2), .4, 0, .5); s.play('piano', 100, .8, 'E2 B2', .68, ring=1)
    # the knife: air, the blow, the steel in it, the ends that swing
    for k, f in enumerate((120, 135, 150, 158, 165)):
        up = [0, 0, 3, 5, 7][k]; x = float(np.clip(s.where('blade', f)[0], -.6, .6)); s.bed(f - 4.5, air(rng, np.linspace(.1, 1, 6), x, 700, 3600, .8), -9, name='blade falls')
        s.hit(f, level(lay((strike(rng, 'wood', 150 * 2 ** (up / 24), 'box', 18, 1, wide=.8), 0), (strike(rng, 'steel', 1180 * 2 ** (up / 12) * rng.uniform(.98, 1.02), 'bar', 7, .9, secs=.7, rest=3.0, wide=.5, twin=.5), -7), (strike(rng, 'card', 620, 'plate', 14, 1, wide=.6), -2), (thump(rng, 66, .26), -1))), 6, x=x, d=26, name='cut', wet=2); s.hit(f + 2, crumbs(rng, 'block', 1250, 12, .32, .45), -9, x=x, d=26, name='ends swing')
        s.strike_up(f, .70); s.chord(f, [c + up for c in (52, 59, 64)], .88, .42, .24); s.play('cspic', f, .3, 40 + up, .85); s.hit(f, bop(rng, TUNE[k], .7, ('lacquer', 600)), -2, x=x, d=26, name='ball drives it in')
    s.fly('blade', 167, 178, -15, 300, 1600); s.groove(180, 285, ['E', 'G'], {'kick', 'clap', 'hat', 'bass', 'mallet'}, .84); s.groove(285, 375, ['A', 'C'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'mallet', 'stab'}, .88)
    for p in range(6):                                              # six rows are laid down, and each gets its meaning
        f = 208 if p == 2 else 202.7 + 2.5 * p; s.hit(f, level(lay((strike(rng, 'block', 520 - 38 * p, 'bar', 9, .6, wide=.7), 0), (strike(rng, 'wood', 250, 'plate', 12, .5, wide=.6), -5), (crumbs(rng, 'block', 1300, 5, .08, .3), -9, .03))), -5, x=-.35, d=33, name='row is laid')
        g = 225 + 7 * p; s.hit(g, strike(rng, 'block', 640, 'block', 10, .45, wide=.6), -8.5, x=.45, d=33, name='meaning'); s.both(g, marimba(TUNE[p] + 12, .5), .19, .4, .4); s.play('harp', g, 1, TUNE[p] + 12, .52)
    s.bed(210, sum((lambda y, o: np.vstack([np.zeros((o, 2)), y, np.zeros((max(0, 20000 - o - len(y)), 2))])[:20000])(strike(rng, 'card', 1500, 'plate', 4, .5, secs=.02, wide=.2) * gain(rng.uniform(-6, 0)), int(k * .0042 * SR)) for k in range(70)), -20, name='yellow runs along')
    s.pad(180, 240, 'E', [.34, .48], synth=.25); s.pad(240, 285, 'G', [.46, .54], synth=.25, legato=True); s.words(200, 7, 1.4, x=.55, d=33, db=-15)
    for f in (192, 240): s.ball(f, -5)
    s.ball(302, -4, surface=('lacquer', 420)); s.ball(356, -8, surface=('lacquer', 420), again=None); s.travel(278, 298, -11, 150, 1000, -.4); s.fly('phone', 287, 296, -15, 140, 700); s.hit(292, handset(.4, .5), -8, 'phone', name='phone rises'); s.words(300, 4, 1.9, 'hint[0]'); s.words(310, 7, 1.9, 'hint[1]')
    s.touch(318, None, -2); s.touch(324, None, -1); s.touch(350, None, -2); s.play('harp', 318, .4, 76, .44); s.play('harp', 324, .5, [76, 83], .5); s.play('harp', 350, .5, 79, .46); s.ripple(354, (72, 76, 79, 83, 88), .54, 1.5, .03, .4); s.pad(285, 345, 'A', [.40, .48], synth=.25); s.pad(345, 402, 'C', [.46, .66], synth=.25, legato=True); s.label(196, letter=3); s.travel(382, 404, -2, 170, 2800, 0, width=1.1)

def magnet(s):
    """The tape runs backwards (it is laid in when the whole film is there), then iron."""
    s.put('low', 0, boom(3), .60); s.travel(0, 14, -8, 120, 900); s.both(0, wash([40, 47, 52, 55], 3.0, 500, .3, .6), .7, 0, .4)
    s.play('bass', 0, 2.9, 40, [.46, .36]); s.play('celli', 0, 2.9, [40, 47], [.44, .34]); s.play('violas', 0, 2.9, 55, [.34, .26])
    v = np.r_[s.pace('dot', 7, 77)]; v = np.convolve(np.pad(v, 2, 'edge'), np.ones(5) / 5, 'valid'); px, pd = s.path('dot', 7, 77); s.bed(7, rolling(rng, np.cumsum(v) / .66, 'lacquer', 330, px, None, (), 230, -6), -12, name='ball in the bend')
    for (f, n) in ((12, 4), (20, 7), (28, 5), (134, 5), (160, 5), (216, 4), (222, 5), (228, 4), (270, 3), (280, 8), (288, 8)): s.words(f, n, 2.1 if f != 270 else 3.5, x=-.5 if f < 200 or f > 260 else .55, d=38, db=-14)
    # it turns over: a metre of steel in the air; fourteen plates come up from the floor
    s.fly('magnet', 86, 108, -5, 90, 620, 1.0); u = np.linspace(0, 1, 21); turn = 4 * u * (1 - u) + .004; at_ = np.interp(np.arange(21), np.arange(21), np.clip(s.see[86:107, s.find('magnet'), 0], -1, 1))
    s.bed(86, level(lay((rub(rng, turn ** 1.4, 'steel', 124, at_, .22, 420), 0), (creak(rng, turn ** 1.6, 'steel', 372, at_, 34, 'bar', 5, 9, 4), -5))), -6, wet=4, name='magnet turns')      # it groans as fast as it turns, loudest at 96
    for i in range(14): s.hit(91 + .8 * i, strike(rng, 'steel', 1500 + 40 * i, 'bar', 5, .4, secs=.16, rest=9), -18, f'plates[{i}][0]', name='plate comes up')
    t = clock(3.1); near = np.interp(t, [0, .5, .76, 2.4, 2.75, 3.1], [0, .6, 1, 1, .5, 0]); hum = np.tanh(1.5 * np.sin(2 * np.pi * 82.4 * t) + .6 * np.sin(2 * np.pi * 164.9 * t + .4) + .8 * np.sin(2 * np.pi * 41.2 * t)) * near * (1 + .25 * np.sin(2 * np.pi * 7 * t)); s.put('fx', 100, np.c_[hum, np.r_[np.zeros(200), hum[:-200]]], .1 * gain(-15) * 1.2); s.log.append((round(s.t(100), 3), 'hum', -13.0, 0., 38., 3.1))
    s.groove(90, 180, ['E'], {'four', 'hat'}, .78)
    order = [i for i in (1, 2, 4, 5, 7, 8, 10, 11, 13)]; xs = {i: s.at[110, s.find(f'plates[{i}][0]'), 0] for i in order}
    for k, i in enumerate(sorted(order, key=lambda i: xs[i])):      # nine wrong ones jump to the poles
        f = 118 + 6 * k; w = f'plates[{i}][0]'; s.fly(w, f, f + 4, -13, 500, 2600); f1 = 494 * 2 ** ((0, 3, 5, 8, 10, 12, 15, 17, 20)[k] / 12)      # b d e g a b d e g: every plate lands on a smaller one
        s.hit(f + 5, color(level(lay((strike(rng, 'steel', f1, 'bar', 9, .9, secs=1.0, rest=1.8 + .3 * k, wide=.5, twin=.6, touch=1.6, prime=2.0, spread=.006), 0), (strike(rng, 'chrome', f1 * 2, 'plate', 8, .8, secs=.5, rest=4, touch=1.4), -12), (thump(rng, 96, .2), -5))), DULL), 1 + .25 * k, w, name='plate hits the magnet', wet=2)
        s.hit(f + 7, color(crumbs(rng, 'steel', 1500, 3 + k // 2, .16, .3, secs=.12, rest=9, touch=2), DULL), -17 + .5 * k, w, name='pile chatters'); s.put('low', f + 5, bass(40 + (12 if k % 3 == 2 else 0), .12), .24); s.play('cspic', f + 5, .2, 40 + (12 if k % 3 == 2 else 0), .66)
    s.chord(163, [52, 58, 64], .72, .34, .5); s.fly('magnet', 178, 197, -7, 120, 1000); s.bed(191, rub(rng, np.r_[1, .9, .7, .5, .36, .25, .16, .1, .06, .03, .02], 'concrete', 110, -.35, -.3, 1200), -8, name='step rises')
    for f, p, rest in ((204, 1.0, 1.0), (213, .89, 1.5)):          # two words of chrome come down, eight letters each
        s.hit(f, level(lay(*[(strike(rng, 'chrome' if q != 3 else 'lacquer', p * 392 * 2 ** (q * 1.7 / 12) * rng.uniform(.97, 1.03), 'bar', 7, .85, secs=1.8, rest=1.1 * rest, wide=.3, twin=.5), -5 - .5 * q, .0015 * q * rng.uniform(.3, 1.6)) for q in range(8)], (strike(rng, 'lacquer', 125, 'box', 16, .9, wide=.6), 0), (thump(rng, 52, .5), 3))), 5, x=-.4, d=38, name='chrome word lands', wet=4); s.play('piano', f, .8, [40 if f == 204 else 38, 52 if f == 204 else 50], .76, ring=1)
    s.groove(210, 330, ['E', 'C', 'D'], {'kick', 'snap', 'bass'}, .72); s.ball(214, -6, again=None); s.ball(230, -5)
    for i in range(4): n = [71, 70][i % 2]; s.both(226 + i * 7.5, marimba(n, .55), .18, [-.3, .3][i % 2], .4); s.play('vpizz', 226 + i * 7.5, .4, n, .62)
    s.hit(238, level(lay((strike(rng, 'lacquer', 620, 'plate', 9, .5), 0), (strike(rng, 'lacquer', 560, 'plate', 9, .5), -2, .008))), -8, x=-.42, d=38, name='l and c hop')
    s.travel(256, 273, -9, 140, 1000, .3); s.fly('note', 258, 268, -11, 140, 800); s.hit(264, level(lay((handset(.5, .6), 0), (strike(rng, 'card', 170, 'plate', 12, .6), -3))), -4, 'note', name='note stands'); s.ball(276, -4, surface=('glass', 1400)); s.ball(304, -4, again=None)
    s.pad(210, 270, 'E', [.30, .40], synth=.3); s.pad(270, 300, 'C', [.46, .56], [67, 76], synth=.4, legato=True); s.pad(300, 330, 'D', [.56, .62], [69, 74, 78], synth=.4, legato=True); s.pad(330, 356, 'E', [.60, .72], [71, 76, 79], synth=.3, legato=True)
    for f, d, n, q in ((255, .5, 59, .46), (270, 1.0, 64, [.52, .62]), (300, .5, 62, .60), (315, .5, 66, .62), (330, .8, 67, [.62, .72])): s.play('solocello', f, d, n, q, legato=f > 255, slide=.05 if f == 270 else 0)
    s.ripple(272, (71, 76, 79, 83), .56, 1.9, .035, .2)
    # it swallows the note, and is bigger
    s.bed(308, air(rng, np.linspace(.12, 1, 13) ** 1.6, np.linspace(.55, .4, 13), 300, 3400, .7, steep=26), -5, name='note is sucked in'); t = clock(.34); u = t / .34; gulp = np.sin(2 * np.pi * np.cumsum(150 + 420 * u ** 2.2) / SR) * np.sin(np.pi * np.clip(u * 1.02, 0, 1)) ** .5; s.hit(319.5, level(lay((np.c_[gulp, gulp], 0), (bop(rng, 64, .8, dry=True, big=1.8), -1, .20), (thump(rng, 58, .4), 0, .0))), 4, 'dot', name='gulp', wet=2)
    for k in range(3): s.hit(326 + 3.9 * k, bop(rng, 64, .3, dry=True, big=1.75), -14 - 4 * k, 'dot', name='ball wobbles')
    s.ripple(322, (64, 71, 76, 83, 88), .58, 1.5, .04, .1); s.label(24, letter=4); s.label(268); s.travel(344, 359, -3, 160, 2400, 0, width=1.1)

def use_review(s):
    phone_rises(s, .3, .6, 145, 1300, 3.4); used(s, 18, [14, 46], [], 165, ['E', 'C', 'D'], {'kick', 'snap', 'bass', 'shaker', 'mallet'}, .78, but=FIRST); s.ball(28, -7, surface=('phone', 700)); s.ball(150, -8, surface=('phone', 700), again=None); s.label(24, True)
    for a, b, q in ((76, 92, -14), (134, 143, -15)): v = np.sin(np.linspace(.1, 3.0, b - a)) ** 1.5; s.bed(a, air(rng, v, -.35, 900, 3200, .7), q, name='page scrolls')
    for f, n in ((24, 4), (48, 6), (74, 5), (102, 5), (134, 5)): s.words(f, n, 1.7, x=.4, d=21, db=-16)
    for f, n in ((77, 71), (105, 74), (137, 67)): s.both(f, marimba(n + 12, .6), .22, .3, .4); s.play('harp', f, .8, n, .5)
    s.pad(0, 60, 'E', [.40, .34], synth=.25); s.pad(60, 120, 'C', [.36, .42], synth=.25, legato=True); s.pad(120, 165, 'D', [.42, .48], synth=.25, legato=True); s.fly('phone', 163, 175, -11, 130, 700)

def forms(s):
    """No, no, yes; then everybody's."""
    s.travel(0, 9, -9, 180, 1300); s.hit(1, bop(rng, 64, .6, dry=True), -5, 'dot', name='out of the ball'); s.groove(0, 84, ['G', 'E'], {'walk', 'snap', 'shaker'}, .86); s.pad(0, 60, 'G', [.34, .28], synth=.2)
    s.hit(11, strike(rng, 'card', 420, 'plate', 9, .5), -13, 'label', name='label');
    for n, f in enumerate((14, 50, 86)): s.hit(f + 2, strike(rng, 'card', 700, 'plate', 7, .4), -17, x=-.2, d=11, name='label turns')
    rock = lambda m, f1, sh: strike(rng, m, f1, sh, 9, .45, secs=.4, rest=2)
    for f, m, f1, sh in ((36, 'lacquer', 236, 'plate'), (72, 'clay', 262, 'cup')):      # no: it shakes its head, from edge to edge
        for k in range(4): s.hit(f + 2.86 * k + 1.4, rock(m, f1 * (1 if k % 2 else 1.09), sh), -5 - 4 * k, x=(.12, -.12)[k % 2], d=11, name=m + ' a shakes')
        s.play('cpizz', f, .4, 51, .72); s.play('cpizz', f + 5, .4, 50, .62); s.both(f, marimba(51, .5, .5), .22, 0, .2)
    for f in (47, 83): s.ball(f, -4, surface=('lacquer', 420) if f == 47 else ('clay', 420), again=None); s.bed(f - 3, air(rng, np.sin(np.linspace(.05, 3.1, 15)) ** 1.4, 0, 260, 1500, flutter=5), -12, name='a spins')
    s.hit(55, color(level(lay((strike(rng, 'clay', 268, 'cup', 9, .75, wide=.4, hiss=-4), 0), (strike(rng, 'clay', 212, 'box', 10, .6, wide=.3, secs=.2), -5), (thump(rng, 96, .22), -7))), [(1800, 0), (3000, -5), (6000, -12)]), 2, 'hero[1]', name='clay a lands')
    s.hit(91, level(lay((strike(rng, 'gold', hz(67), 'major', 12, .8, secs=3.0, rest=.6, wide=.6, twin=.7, spread=.003, amps=GOLD), 0), (thump(rng, 84, .3), -7))), 4, 'hero[2]', name='golden a lands', wet=5)      # the scene goes home to G major, and so does the bell
    s.ball(57, -8, surface=('wood', 640)); s.ball(93, -8, surface=('wood', 640))
    for f, x in ((26, -.66), (40, .66), (46, .66)): s.words(f, 3, .8, x=x, d=12, db=-16)
    s.ripple(110, (67, 71, 74, 79, 83), .56, 1.5, .035, -.3); s.chord(105, CHORD['G'], .74, .30, .5); s.pad(105, 150, 'G', [.46, .62], [67, 74, 79]); s.pad(150, 180, 'C', [.62, .68], [67, 76, 79], legato=True); s.pad(180, 191, 'D', [.66, .62], [69, 74, 78], legato=True); s.pad(191, 206, 'D', [.48, .54], [69, 74, 78], legato=True, synth=.2)
    s.groove(120, 180, ['G'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'mallet', 'stab'}, .95); s.groove(180, 190, ['D'], {'kick', 'hat', 'bass', 'stab'}, .95); s.travel(118, 148, -12, 130, 800)
    for i, l in enumerate(s.labels):                                # ninety letters, sixteen materials: each one speaks as it takes its place on the wall
        if not l.startswith('others['): continue
        on = np.where(s.vis[:, i])[0]
        if not len(on): continue
        f = int(on[0]) + 4; m, f1, sh, n = of(s.what[i]); x, y, d = s.see[min(f, 209), i]
        if abs(x) < 1.25: s.hit(f + rng.uniform(-.4, .4), strike(rng, m, f1 * rng.uniform(.75, 1.45), sh, n, rng.uniform(.45, .75), secs=.7, rest=1.4, wide=.2, twin=.3), -9.5 + rng.uniform(-4, 1.5), x=float(x), d=float(d), name='a of ' + m, wet=4, clear=-2.0, most=2.0)
    s.words(142, 3, 4.5, x=-.4, d=44, db=-8); s.words(154, 4, 2, x=.35, d=44, db=-12); s.words(160, 4, 2, x=.35, d=44, db=-12); s.ball(172, -4, note=74); s.ball(190, -4, note=79, again=None, surface=('porcelain', 900))
    # the wall comes apart
    s.hit(191, level(lay((strike(rng, 'concrete', 150, 'block', 18, 1, wide=.9), 0), (strike(rng, 'wood', 120, 'box', 18, .8, wide=.9), 0), (strike(rng, 'concrete', 640, 'block', 12, 1, wide=.9), -4), (thump(rng, 48, .5), 2))), 7, x=0, d=45, name='wall cracks', wet=3)
    s.hit(194, level(lay((strike(rng, 'concrete', 104, 'block', 18, 1, wide=.9), 0), (strike(rng, 'wood', 86, 'box', 18, .9, wide=.9), 0), (crumbs(rng, 'concrete', 700, 9, .22, .6), -6, .01), (thump(rng, 44, .5), 1))), 4, x=0, d=45, name='wall breaks', wet=3)      # the gap opens
    for side, door_ in ((-1, 'doors[0]'), (1, 'doors[1]')): v = np.r_[s.pace(door_, 192, 206), 1.2]; s.bed(192, rub(rng, (v / v.max()) ** .7, 'concrete', 88 * (1 + .06 * side), side * np.linspace(.15, 1.15, len(v)), .5, 1500), 1, name='wall slides')
    for k in range(9): m, f1, sh, n = list(STUFF.values())[int(rng.integers(len(STUFF)))]; u = ((k + rng.random()) / 9) ** .7; s.hit(192 + 12.5 * u, strike(rng, m, f1 * 1.4, sh, 5, .5, secs=.15, rest=5), -16 + 8 * u, x=float(rng.choice([-1, 1]) * (.2 + .9 * u)), d=40, name='shelves rattle')
    s.travel(196, 209, -5, 160, 2200, 0, width=1.1); s.label(14, letter=5)

def fork(s):
    """One tune, answered differently on either side."""
    s.put('low', 0, boom(2.2), .55); s.chord(1, CHORD['A'], .80, .32, .5); s.travel(0, 16, -7, 150, 1400); s.pad(0, 75, 'A', [.44, .34], synth=.25)
    s.groove(0, 75, ['A', 'A', 'G'], {'kick', 'snap', 'bass', 'shaker'}, .83); s.groove(75, 285, ['E', 'G', 'A', 'C'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab'}, .92); s.groove(285, 342, ['D', 'E'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab', 'mallet'}, .98)
    LEFT, RIGHT = [76, 79, 83, 79], [74, 71, 69, 71]
    for f, k in ((38, 0), (92, 1), (166, 2), (232, 3)):
        for i in range(4): s.both(f + i * 7.5, marimba(LEFT[(i + k) % 4], .6), .25, -.85, .35); s.play('vpizz', f + i * 7.5, .4, LEFT[(i + k) % 4], .56); s.play('harpright', f + 3.75 + i * 7.5, .6, RIGHT[(i + k) % 4], .60); s.play('cpizz', f + 3.75 + i * 7.5, .4, RIGHT[(i + k) % 4] - 12, .55)
    for n, f in enumerate((12, 84, 153, 219, 284)):                 # the board over the road turns to its next line
        if n: s.hit(f + 1, strike(rng, 'wood', 420, 'plate', 9, .4), -14, f'boards[{n - 1}]', name='board tips')
        s.hit(f + 3.5, level(lay((strike(rng, 'card', 190 + 11 * n, 'plate', 14, .8, wide=.6), 0), (strike(rng, 'wood', 330 + 20 * n, 'plate', 11, .7), -3))), -3, f'boards[{n}]', x=0, d=30, name='board turns')
    steps = [(22, -8, 'wood', 800), (42, -5, 'phone', 700), (74, -8, 'wood', 800), (90, -8, 'wood', 800), (112, -5, 'glass', 1400), (144, -8, 'wood', 800), (160, -8, 'wood', 800), (190, -5, 'block', 700), (210, -8, 'wood', 800), (226, -8, 'wood', 800), (252, -8, 'wood', 800)]
    for side in (0, 1):                                             # two of them now: the same steps, five frames apart, each with its own notes
        late = 5 * side
        for k, (f, q, m, f1) in enumerate(steps): s.ball(f + late, q, f'balls[{side}]', (m, f1), note=(LEFT if side == 0 else RIGHT)[k % 4] - (12 if side == 0 else 5) + (0 if side == 0 else 0), again=None, big=1.0 if side == 0 else 1.12)
        w = f'phones[{side}]'; s.fly(w, 20 + late, 27 + late, -14, 150, 800); s.hit(25 + late, handset(.55, .6), -6, w, name='phone stands up'); s.hit(97 + late, block(225 - 18 * side, .5, .4, 'card', 'plate'), -7, f'cards[{side}]', name='card stands up'); s.hit(114 + 1 * late + side, strike(rng, 'card', 340 - 30 * side, 'plate', 10, .6), -9, f'tips[{side}]', name='hint comes out')
        for n in range(3): f = 164 + 6 * n + 3 * side; w = f'tiles[{n + 3 * side}][0]'; s.hit(f, level(lay((strike(rng, 'block', hz([64, 67, 71][n] - (3 if side else 0)) * .8, 'bar', 10, .75, wide=.3), 0), (strike(rng, 'wood', 235 + 16 * n, 'plate', 12, .6), -4), (thump(rng, 90, .22), -2))), -1, w, name='word lands')
        s.bed(184 + late, rub(rng, np.sin(np.linspace(.05, 3.1, 9)) ** 2 + .01, 'wood', 290, (-.44, .44)[side], .3), -14, name='word slides out')
        for f, n in ((92 + 3 * side, 1), (122 + 6 * side, 3), (188 + late, 4)): s.words(f, n, 1.2, x=(-.5, .5)[side], d=33, db=-16)
        for n in range(3): s.words(30 + late + 7 * n, 2 + 2 * n, 1.2, x=(-.32, .3)[side], d=33, db=-15)
        for i in range(8 if side == 0 else 7): s.hit(231 + 3.2 * i + 3 * side, strike(rng, 'block', rng.uniform(520, 900), 'block', 9, .45), -12.5 + (3 if (side, i) in ((0, 1), (0, 5), (1, 1), (1, 6)) else 0), x=(-.72 + .15 * (i % 4) if side == 0 else .18 + .15 * (i % 4)), d=32, name='word of the story')
    for a, b in ((78, 92), (147, 161), (213, 227)): s.travel(a, b, -12, 140, 900)
    for n in range(3):                                              # the rows come up again behind us
        f = 295 + 6 * n
        for side in (-1, 1): s.hit(f + (side > 0) * .8, block((210, 190, 170)[n], .7, .7), -1, x=side * (.17, .26, .42)[n], d=(60, 52, 44)[n], name='row comes back')
        s.play('piano', f, .5, [[64, 71, 76][n], [52, 59, 64][n]], .66, ring=.5)
    s.travel(275, 298, -9, 130, 1000); s.pad(210, 285, 'A', [.34, .50], synth=.3); s.pad(285, 342, 'D', [.58, .74], [69, 74, 78], legato=True); s.chord(315, CHORD['D'], .74, .28, .5)
    s.bed(341, air(rng, np.linspace(.15, 1, 9), 0, 160, 1100, .9), -1, name='book falls'); s.hit(349, color(level(lay((strike(rng, 'cloth', 88, 'box', 16, 1, wide=.9), 0), (strike(rng, 'card', 125, 'plate', 16, .9, wide=.9), -4), (thump(rng, 62, .5), 3), (air(rng, np.array([.3, 1, .8, .6, .4, .3, .2, .1]), 0, 220, 900), -11, .02))), [(27, -20), (38, -4), (52, 0), (85, 0), (115, 3), (180, 3), (250, 0)]), 7, x=0, d=17, name='book slams', wet=4); s.hit(353, book(0), -10, x=0, d=17, name='book settles'); s.put('low', 349, boom(2.2), .28)
    s.label(24); s.label(224)

def scale(s):
    """Books for drums, brass for a bell."""
    s.bed(12, air(rng, np.linspace(.15, 1, 11) ** 1.2, 0, 120, 800, .9), -10, name='cover falls away'); low = [40, 43, 45, 47, 50, 52, 55, 57, 59, 62]
    for i in range(10):
        f = 21 + int(6.7 * i) if i else 21; f = 16 + int(6.7 * i) + 5; w = f'books[{i}][0]'; s.hit(f, book(i, i == 0), 1 + .35 * i, w, name='book lands', wet=1); s.play('cpizz', f, .5, low[i], .70 + .015 * i); s.play('bass', f, .16, low[i] if low[i] <= 50 else low[i] - 12, .55)
    s.words(14, 5, 1.2, x=-.55, d=37); s.words(24, 8, 1.2, x=-.55, d=37)
    # the brass t on ten books: a bell whose partials are a minor chord, with the cloth under it
    s.hit(94, level(lay((strike(rng, 'brass', hz(64), 'bell', 12, .85, secs=4.5, rest=.55, wide=.7, twin=.8, spread=.004), 0), (strike(rng, 'cloth', 110, 'box', 12, .9), -4), (thump(rng, 58, .5), 0))), 6, 'holder', name='brass t lands', wet=5); s.play('piano', 94, 1.5, 'E2 B2 E3', .66, ring=2)
    for k in range(5): s.hit(103 + k * 1.3, strike(rng, 'brass', rng.uniform(1500, 2600), 'cup', 5, .3, secs=.4, rest=4), -22, x=(.05, .7)[k % 2], d=37, name='pans swing')
    s.groove(105, 285, ['E', 'E', 'A', 'B', 'C', 'D'], {'walk', 'snap', 'shaker'}, .92)
    for a, b, n, q in ((105, 165, 'E', [.32, .42]), (165, 225, 'E', [.42, .40]), (225, 285, 'A', [.46, .56]), (285, 345, 'C', [.52, .64])): s.pad(a, b, n, q, synth=.3, legato=a > 105)
    pan = lambda f1, m, force=.7: level(lay((strike(rng, 'brass', f1, 'cup', 9, force, secs=1.4, rest=2.2, wide=.4, twin=.7), 0), (strike(rng, m, 340, 'block', 11, force), -2), (thump(rng, 118, .16), -7)))
    for f, n, f1, x in ((133, 0, 690, -.07), (143, 1, 760, .73), (211, 2, 725, -.07), (221, 3, 610, .74)): s.hit(f, pan(f1, 'block', .8 if n == 3 else .65), 0 + 2 * (n == 3), f'loads[{n}]', name='weight in the pan', wet=2)
    for a, b, f1 in ((133, 143, 1120), (143, 166, 1010), (211, 221, 1190), (221, 250, 940)):      # the beam gives way under each weight and swings back: its bearing says how fast
        v = s.pace('pans[0][0]', a, b); s.bed(a, creak(rng, np.minimum(v, .4) + 1e-3, 'brass', f1, .34, 44, 'bar', 5, 14, 3), -15, name='beam creaks', clear=3.0, most=6.0)
    s.ball(112, -4, surface=('brass', 900)); s.ball(170, -8, surface=('brass', 900), again=None)
    s.ball(184, 1, surface=('brass', 760), note=59, force=1.0, again=None); s.hit(184, level(lay((strike(rng, 'block', 300, 'block', 12, .9), 0), (strike(rng, 'brass', 690, 'cup', 9, .8, secs=1.0, rest=2), -3))), 1, 'loads[0]', name='knocked off'); s.hit(188, pan(780, 'block', .5), -6, 'loads[1]', name='the other goes'); s.fly('loads[0]', 185, 205, -14, 200, 1200, flutter=5); s.fly('loads[1]', 189, 210, -16, 200, 1200, flutter=5); s.play('cpizz', 184, .4, 51, .7); s.play('cpizz', 189, .4, 50, .6)
    s.ball(200, -5, surface=('brass', 900), again=None); s.ball(300, -5, surface=('brass', 900)); s.ball(346, -8, again=None)
    for f, n in ((106, 5), (146, 8), (158, 6), (222, 4), (232, 6), (288, 6)): s.words(f, n, 1.2, x=-.55, d=37, db=-15)
    s.ripple(235, (67, 71, 76, 79, 83), .56, 1.5, .035, -.3); s.chord(232, CHORD['C'], .70, .28, .5)
    for f, d, n, q in ((240, 1.0, 71, [.44, .56]), (270, .5, 72, .56), (285, 1.0, 76, [.58, .66]), (315, .9, 79, [.64, .56])): s.play('solo', f, d, n, q, legato=f > 240, slide=.06 if f == 285 else 0)
    for k in range(3): s.both(285 + k * 15, marimba([64, 67, 71][k], .6), .28, 0, .5); s.play('piano', 285 + k * 15, .5, [[52, 64], [55, 67], [59, 71]][k], .62, ring=.6); s.strike_up(285 + k * 15, .45)
    s.travel(326, 359, -4, 130, 1700, 0, width=1.0, turn=.5); s.label(34, letter=6)

def dare(s):
    """A clock, a button that must not be pressed, and somebody who presses it."""
    for k in range(3): s.hit(15 * k, strike(rng, 'wood', (900, 760)[k % 2], 'block', 6, .4, secs=.05), -14, x=-.3, d=22, name='a clock', wet=6)
    s.play('piano', 1, 1.3, 'E2 B2', .34, ring=.5); s.words(5, 7, 1.0, x=-.45, d=22, flat=True); s.ball(8, -7); s.ball(24, -9, again=None); s.fly('dot', 30, 44, -13, 240, 1500)
    s.hit(45, level(lay(*[(y, d, late) for y, late, d in party.noise('button', rng)])), 6, x=.35, d=20, name='the button'); s.ball(45, -3, surface=('rubber', 240), note=52, force=1.0); s.hit(46, level(lay(*[(y, d, late) for y, late, d in party.noise('scratch', rng)])), 3, x=0, d=20, name='a needle over a record'); s.hit(47, block(180, 1.0, .8), 2, x=-.4, d=22, name='不装了 lands')

def cast(s):
    """Eight stands spring up, one every second beat; the phone comes, turns round for three of them, and is written on. The tune of the word runs twice as fast (party.py, laid over in the mix)."""
    plastic = lambda f1, force=.7: level(lay((strike(rng, 'plastic', f1, 'plate', 13, force, secs=.35, rest=3, wide=.5), 0), (strike(rng, 'plastic', f1 * .42, 'plate', 9, force), -4), (thump(rng, 112, .18), -6))); silly = lambda kind: level(lay(*[(y, d, late) for y, late, d in party.noise(kind, rng)])); spring = lambda f1: level(lay((party.slide([(0, 300), (.3, 760), (.55, 430), (.8, 640), (1, 520)], .22), -5), (plastic(f1), 0, .05)))
    for i in range(8):
        f = 2 + 30 * i; s.ball(f, -6, again=None); s.hit(f + 1, spring(560 + 30 * i), 2, x=.12, d=25, name='a stand springs up'); s.hit(f + 9, plastic(980 + 40 * i, .5), -5, x=-.2, d=24, name='and the small one'); s.words(f + 1, 5, 1.6, x=.05, d=22); s.words(f + 7, 3, 1.1, x=.05, d=21, flat=True, db=-16)
        if i: s.travel(30 * i - 8, 30 * i + 8, -10, 200, 1700, .5)
    s.fly('phone', 242, 254, -9, 160, 900); s.hit(252, handset(.7, .6), 0, x=.35, d=30, name='the phone comes'); s.ball(250, -7)
    for k in range(8): s.hit(252 + 8.7 * k, silly('swap'), -5, x=.35, d=30, name='other colours')
    for f, c in ((254, 3), (264, 7), (291, 5), (299, 5), (308, 5)): s.words(f, c, 1.9, x=-.45, d=30)
    for at in (330, 390, 435, 482): s.travel(at - 11, at + 3, -5, 240, 2600, .3, turn=.4); s.hit(at + 2, handset(.5, .5), -4, x=.3, d=22, name='the phone has turned')
    for at in (330, 390, 435): s.hit(at + 2, spring(620), -2, x=-.45, d=20, name='she looks in'); s.words(at + 3, 4, 1.7, x=-.45, d=20); s.words(at + 16, 5, 1.7, x=-.45, d=20)
    s.words(482, 3, 2.0, x=-.45, d=20); s.words(488, 4, 2.0, x=-.45, d=20); s.type([486 + 3 * k for k in range(10)], -12, .35); s.hit(516, tap(rng, .7), -2, x=.4, d=20, name='tap'); s.hit(528, spring(700), 0, x=-.45, d=20, name='and she is somebody else')
    for f, c in ((530, 2), (540, 3), (549, 6), (571, 4), (580, 4)): s.words(f, c, 1.7, x=-.45, d=20)
    s.travel(592, 622, -7, 130, 1100, .2); s.hit(615, silly('slam'), 4, x=0, d=40, name='the banner lands'); s.bed(615, np.vstack([np.c_[y, y] * gain(d) for y, late, d in party.noise('cheer', rng)[:1]]), -9, name='everybody')
    for i in range(8): s.hit(600 + 14 + 2 * i + 15, plastic(520 + 34 * i, .5), -7, x=(i - 3.5) / 4.5, d=45, name='a stand hops'); s.hit(600 + 14 + 2 * i + 30, plastic(540 + 34 * i, .4), -10, x=(i - 3.5) / 4.5, d=45, name='and again')
    for f in (615, 645, 675): s.ball(f, -6, again=None)

def home(s):
    """The tune is whole."""
    order, doors = [5, 1, 3, 6, 0, 4, 2, 7], [66, 75, 84, 90, 96, 101, 105, 108]; own = [('wood', 215, 'box'), ('lacquer', 225, 'box'), ('card', 230, 'plate'), ('wood', 330, 'box'), ('chrome', 494, 'bar'), ('gold', 440, 'major'), ('brass', 494, 'cup'), ('wood', 200, 'box')]       # what each letter became on the way
    s.put('low', 0, boom(2.2), .50); s.groove(0, 60, ['E', 'G'], {'kick', 'snap', 'bass'}, .83); s.pad(0, 60, 'E', [.44, .36], synth=.3)
    i = s.find('letters[7]'); xx = s.at[10:38, i, 0]; turn = np.r_[0, np.cumsum(abs(np.diff(xx)))] / 1.6; px, pd = s.path('letters[7]', 10, 37); s.bed(10, rolling(rng, turn, 'wood', 175, px, None, (1.2, 1.9)), -5, name='e rolls home'); s.hit(37, level(lay((strike(rng, 'wood', 200, 'box', 14, .9), 0), (strike(rng, 'brass', 494, 'cup', 7, .5, secs=.5, rest=4), -10), (thump(rng, 78, .3), 0))), 4, 'letters[7]', name='e is home'); s.play('piano', 37, 1, [76, 64], .7, ring=.8); s.both(37, marimba(76, .7, 1.2), .34, .4, .5); s.play('vpizz', 37, .5, 76, .7)
    for k in range(3): s.hit(41 + 3.5 * k, strike(rng, 'wood', 215, 'box', 9, .3), -15 - 4 * k, 'letters[7]', name='e rocks')
    for f, c in ((2, 1), (4, 1), (6, 2)): s.words(f, c, 1.5, x=-.3, d=17, flat=True)
    for f, c in ((42, 4), (120, 6), (138, 7), (156, 7)): s.words(f, c, 1.5, x=-.05, d=17, flat=True, db=-14)
    s.ball(48, -4)
    # the doors open again, and nobody falls: each letter hops and comes down as what it is, on its note
    for f, i in zip(doors, order):
        w = f'letters[{i}]'; m, f1, sh = own[i]; s.hit(f - 1, latch(), -10, f'doors[{i}]', name='latch'); s.hit(f + 4, door(.85 if i == 3 else 1.0), -3, f'doors[{i}]', name='trapdoor')
        s.hit(f + 13, level(lay((strike(rng, m, f1, sh, 11, .7, secs=1.2 if m in ('gold', 'brass', 'chrome') else None, rest=1.5, wide=.4, twin=.3, **(dict(spread=.003, amps=np.array(GOLD) * [1, 1, .2, 1, 1, 1, 1, 1, 1, 1, 1, 1]) if m == 'gold' else {})), 0), (thump(rng, 100, .18), -5))), 0, w, name=m + ' letter stands'); n = TUNE[i]; s.both(f + 13, marimba(n, .6), .28, (i - 3.5) / 5, .45); s.play('piano', f + 13, .6, [n, n - 12], .58, ring=.6); s.play('vpizz', f + 13, .5, n, .62)
    s.groove(60, 120, ['E', 'E'], {'walk', 'shaker'}, .80); s.pad(60, 120, 'E', [.34, .48], synth=.3, legato=True); s.groove(120, 180, ['G', 'A'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab', 'mallet'}, .98); s.pad(120, 180, 'G', [.46, .58], [67, 74, 79], synth=.3, legato=True)
    for f in (120, 138, 156): s.chord(f, CHORD['G' if f < 150 else 'D'], .72, .26, .3)
    for f in (121, 139, 157, 182): s.ball(f, -5)
    for i in range(8): s.hit(177.5 + i * 1.2, slip(i, 200, .22, .08), -10, f'letters[{i}]', wet=8, name='letter makes room')
    s.hit(190, level(lay(*[(door(rng.uniform(.9, 1.1)), -7, .004 * k * rng.uniform(.2, 1.8)) for k in range(8)], (thump(rng, 60, .4), 0))), 3, x=0, d=17, name='eight doors shut'); s.label(118, letter=7)
def tongues(s):
    """The word for a friend, six times. Wherever the ball lands the word stands up, and everybody plays the next step of the tune."""
    own = [('lacquer', 250, 'box'), ('card', 235, 'plate'), ('rubber', 210, 'box'), ('lacquer', 330, 'box'), ('wood', 280, 'box'), ('gold', 440, 'major')]; land = [15, 60, 90, 120, 150, 195]; tune = [64, 67, 69, 71, 74, 76]; under = ['E', 'G', 'A', 'C', 'G', 'E']
    s.words(4, 3, 1.75, x=-.2, d=17, flat=True); s.words(10, 5, 1.75, x=-.1, d=17, flat=True)
    for i, f in enumerate(land):
        w, (m, f1, sh), n, c, last = f'signs[{i}]', own[i], tune[i], under[i], i == 5
        s.ball(f, 0 if not last else 2, note=n, force=.7 + .05 * i); s.hit(f + 4, level(lay((strike(rng, m, f1, sh, 12, .8, secs=1.6 if last else None, rest=1.0, wide=.4, twin=.4, **(dict(spread=.003, amps=GOLD) if last else {})), 0), (door(1.1), -8), (thump(rng, 92, .22), -4))), 2 + 2 * last, w, name='word stands up', wet=2 + 2 * last)
        s.chord(f, CHORD[c], .66 + .04 * i, .26, .3); s.play('piano', f, .8, [n - 12, n, n + 12] if not last else 'E2 B2 E3 G3 B3 E4 G4', .60 + .025 * i, ring=1.0 + last); s.play('vpizz', f, .5, n, .68); s.both(f, marimba(n + 12, .6), .26, (i - 2.5) / 5, .5); s.play('solo', f, 1.0 if i in (0, 4) else .9, n + 12, [.56 + .04 * i, .66 + .03 * i], legato=i > 0)
        if i: s.fly('dot', f - 16, f - 1, -15, 240, 1400); s.words(f + 6, 2, 1.45, x=0, d=17, flat=True, db=-15)
        for k in range(3): s.play('harp', f + 7.5 * (k + 1), .8, [CHORD[c][(k + 1) % 4] + 12, CHORD[c][(k + 2) % 4] + 12][k % 2], .46)
    s.words(174, 2, 1.75, x=-.2, d=17, flat=True, db=-13); s.words(206, 6, .95, x=0, d=17, flat=True, db=-17); s.strike_up(195, .7); s.put('low', 195, boom(2.4), .34); s.both(195, bell(88, 3.0, .3), .09, 0, 1)
    s.groove(15, 60, ['E'], {'kick', 'snap', 'bass', 'shaker'}, .84); s.groove(60, 180, ['G', 'A'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'mallet'}, .92); s.groove(195, 285, ['E', 'G'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'mallet'}, .84)
    s.pad(0, 60, 'E', [.34, .46], synth=.3); s.pad(60, 90, 'G', [.44, .50], synth=.3, legato=True); s.pad(90, 120, 'A', .50, synth=.3, legato=True); s.pad(120, 150, 'C', .54, synth=.3, legato=True); s.pad(150, 195, 'D', [.54, .70], synth=.3, legato=True); s.pad(195, 240, 'E', [.60, .52], [67, 71, 76], synth=.2); s.pad(240, 292, 'B', [.50, .70], synth=.3, legato=True)
    s.travel(222, 262, -8, 130, 1100, .3)
    for i in range(6): s.hit(264 + i * 3, block(200 + 26 * i, .5, .5), -7, f'signs[{i}]', name='word hops'); s.both(264 + i * 3, marimba(tune[i] + 12, .6), .24, (i - 2.5) / 4, .5); s.play('harp', 264 + i * 3, 1, tune[i] + 12, .58); s.play('piano', 264 + i * 3, .4, tune[i], .54, ring=.6)
    s.ball(238, -4, note=71); s.label(64)
def name_(s):
    """Lexis, and its Chinese name behind it. Frames go on from home."""
    for k, f in enumerate((221, 224)): s.hit(f, level(lay((block((236, 212)[k], .8, .7), 0), (strike(rng, 'gold', hz((76, 79)[k]), 'major', 8, .5, secs=1.0, rest=1.5), -7))), 2, f'logo[{5 + k}]', name='small character lands', wet=2); s.play('vpizz', f, .4, (76, 79)[k], .66)
    s.hit(230, level(lay((block(104, 1, .9), 0), (strike(rng, 'block', 330, 'block', 14, 1, wide=.7), -4), (strike(rng, 'card', 210, 'plate', 14, .9, wide=.8), -8), (thump(rng, 58, .4), -1))), 5, x=-.5, d=26, name='icon of the app lands', wet=2)
    for k, (f, i) in enumerate(((196, 0), (202, 1), (208, 2), (214, 3), (217, 4))):          # five letters of a name
        s.fly(f'logo[{i}]', f - 7, f - 1, -17, 200, 1100); s.hit(f, level(lay((block((128, 142, 140, 176, 146)[k], .95, .8), 0), (strike(rng, 'block', (560, 620, 610, 760, 640)[k], 'block', 12, 1, wide=.6), -3), (strike(rng, 'card', 380, 'plate', 12, 1, wide=.7), -7))), 7 if k < 4 else 5, f'logo[{i}]', name='letter of the name lands', wet=2)
        if k < 4: s.strike_up(f, .75); s.chord(f, [[52, 59, 64, 71], [55, 62, 67, 74], [57, 64, 69, 76], [59, 66, 71, 78]][k], .88, .42, .3); s.play('piano', f, .3, [[40, 52], [43, 55], [45, 57], [47, 59]][k], .80)
    s.play('violins', 205, .72, [66, 71], [.3, .78]); s.play('celli', 205, .72, 47, [.3, .78])
    # the Agent is the dot on the i
    s.ball(228, 3, note=76, surface=('wood', 420), force=.9); s.put('low', 228, boom(3), .55); s.play('piano', 228, 2.0, 'E1 B1 E2 G3 B3 E4 G4 B4 E5', .80, ring=2.5); s.both(228, wash([40, 52, 59, 64, 67, 71, 78], 3.0, 1800, .02, 1.6), .7, 0, .6); s.both(228, bell(88, 3.2, .3), .10, 0, 1)
    s.pad(228, 290, 'E', [.80, .66], [67, 71, 76, 83], synth=0); s.pad(290, 320, 'G', [.68, .74], [67, 74, 79], synth=0, legato=True); s.groove(230 - .5, 320 - .5, ['E', 'G', 'A'], {'kick', 'clap', 'hat', 'shaker', 'bass', 'stab', 'mallet'}, .98)
    s.words(244, 10, .9, x=0, d=31, flat=True, db=-9)      # where it lives
    for r in range(3):
        for k in range(8): f = 229.5 + (r * 8 + k) * 3.75; s.both(f, marimba(TUNE[k] + 12, .6), .16, (k - 4) / 6, .5); s.play('harp', f, .5, TUNE[k] + 12, .58); (s.play('vpizz', f, .3, TUNE[k], .60) if r else None)
    for f, d, n, q in ((229, .5, 76, .84), (244.5, .5, 79, .82), (259.5, .5, 81, .84), (274.5, .5, 83, [.84, .88]), (289.5, 1.0, 86, [.88, .80]), (320, 1.0, 83, [.66, .72]), (350, .5, 79, .66), (365, .5, 76, .62), (380, 1.0, 78, [.62, .70]), (410, .25, 74, .62), (417.5, .25, 78, .64), (425, 1.5, 76, [.70, .22])): s.play('solo', f, d, n, q, legato=f > 229, slide=.07 if f in (289.5, 425) else 0)
    for f in (276, 300): s.ball(f, 2, note=(83, 88)[f == 300] - 12, surface=('wood', 420))
    s.travel(316, 334, -12, 130, 900, .3); s.groove(320, 425, ['C', 'D'], {'walk', 'snap'}, .55); s.pad(320, 380, 'C', [.56, .62], [67, 76], synth=.35, legato=True); s.pad(380, 425, 'D', [.60, .68], [66, 74], synth=.35, legato=True)
    for k in range(8): s.both(380 + k * 7.5, marimba(TUNE[k], .5, 1.0), .18, (k - 4) / 6, .6) if k > 4 else None; s.play('piano', 380 + k * 7.5, .4, [TUNE[k], TUNE[k] + 12], .62, ring=.7); s.play('harp', 380 + k * 7.5, .8, TUNE[k] + 12, .5)
    s.play('piano', 320, 1.8, 'C2 G2 E3 B3', .52, ring=.8); s.play('piano', 380, 1.8, 'D2 A2 F#3 A3', .52, ring=.8)
    for n in range(9): s.ball(352.5 + 7.5 * n, -5 if n < 5 else -3, note=[76, 74, 71, 69, 67, 64, 62, 59, 57][n] + 12, surface=('card', 500), again=None, big=.56 ** .5)      # ten papers, nine hops down the page
    s.chord(425, CHORD['E'], .64, .20, .5); s.play('piano', 425, 2.0, 'E1 E2 B2 G3 B3 E4 G4 B4 E5', .62, ring=2); s.pad(425, 478, 'E', [.66, .40], [67, 71, 76], synth=.4, legato=True); s.play('harp', 425, 2, 'E2 B2 E3 G3 B3 E4 G4 B4 E5', .52); 
WRITTEN = dict(motto=motto, intro=intro, open=open_, roll=roll, use_words=use_words, funnel=funnel, use_pick=use_pick, teach=teach, plan=plan, use_why=use_why, use_api=use_api, city=city, use_read=use_read, knot=knot, magnet=magnet, use_review=use_review, forms=forms, fork=fork, scale=scale, dare=dare, cast=cast, home=home, tongues=tongues, name=name_)

def work(name):
    """Plays one scene, or takes it from the disk if nothing that makes it has changed."""
    global rng
    import inspect
    text = open(os.path.abspath(__file__), encoding='utf8').read(); common = text[:text.index('# ---------------------------------------------------------------- the scenes')]; seen = b'' if ground() is None else hashlib.sha1(ground().tobytes()).digest(); tag = hashlib.sha1(seen + (common + inspect.getsource(WRITTEN[name]) + inspect.getsource(F) + (inspect.getsource(phone_rises) + inspect.getsource(used))).encode()).hexdigest()[:12]; kept = os.path.join(HERE, 'film', 'keep', f'{name}_{tag}.npz')
    if os.path.exists(kept): return name, kept
    rng = np.random.default_rng([zlib.crc32(name.encode()), 7])
    if name == 'city':                                              # the three words that tower over the others are the ones that become tallest
        at = motion()['city.at']; labels = [str(q) for q in motion()['city.labels']]; row = [i for i, l in enumerate(labels) if l.startswith('blocks[')]
        what = motion()['city.what']; red = [i for i in row if 'FF3B14' in str(what[i])]; near = lambda f: min(red, key=lambda i: np.linalg.norm(at[f, i, :2] - at[f, labels.index('dot'), :2])); TOWER.update(derive=[near(119)], evaluate=[near(143)], mitigate=[near(173)])
    s = Scene(name); WRITTEN[name](s); out = s.done(); os.makedirs(os.path.dirname(kept), exist_ok=True)
    for old in os.listdir(os.path.dirname(kept)):
        if old.startswith(name + '_') and old[len(name) + 1:].count('_') == 0: os.remove(os.path.join(os.path.dirname(kept), old))
    rest = np.empty(3, object); rest[:] = [out[2], out[3], out[4]]; np.savez(kept, rest=rest, **{b: q.astype(np.float32) for b, q in out[1].items()}); return name, kept

# ---------------------------------------------------------------- the players, the room, the master
PLAYERS = {'violins': ('violins', dict()), 'violas': ('violas', dict()), 'celli': ('celli', dict()), 'bass': ('bass', dict()), 'solo': ('violin', dict(tone=-.35, gain=-1, pan=-.12)), 'solocello': ('cello', dict(gain=0, pan=.15)), 'vpizz': ('violin', dict(art='pizz', dist=5, gain=-1)), 'cpizz': ('cello', dict(art='pizz', dist=5)),
    'vspic': ('violins', dict(art='spic', dist=5, gain=-2)), 'cspic': ('cello', dict(art='spic', dist=5, gain=-2)), 'harp': ('harp', dict(dist=5)), 'harpright': ('harp', dict(dist=4.5, pan=.7)), 'piano': ('piano', dict(tone=.5))}
def orchestra_stem(notes):
    """All the recorded instruments, kept on disk under the sum of their notes: the effects can be changed without playing everything again."""
    import orchestra
    notes = sorted(notes, key=lambda n: (n[0], n[1])); tag = hashlib.sha1((repr(notes) + repr(PLAYERS)).encode()).hexdigest()[:16]; path = os.path.join(HERE, 'film', f'orch_{tag}.npy')
    if os.path.exists(path): return np.load(path)
    parts = []
    for who, (inst, more) in PLAYERS.items():
        mine = [n for n in notes if n[0] == who]
        if not mine: continue
        p = orchestra.Part(inst, name=who, **more)
        for _, t, dur, pitch, dyn, opts in mine:
            try: p.note(max(.0, t), dur, pitch, dyn, **opts)
            except ValueError as e: print('  left out:', who, round(t, 2), e)
        parts.append(p)
    print('orchestra:', ', '.join(f'{p.name} {len(p.notes)}' for p in parts)); x = orchestra.render(parts, LENGTH, raw=True, quiet=True, fade=.05).astype(np.float32); np.save(path, x); return x
def split(x):
    """three registers that add up to the whole again: below 170 Hz, up to 1500 Hz, above"""
    n = 1 << int(np.ceil(np.log2(len(x) + 4096))); X = np.fft.rfft(x, n, axis=0); lf = np.log2(np.fft.rfftfreq(n, 1 / SR) + 1e-3); s = lambda c: np.clip((lf - np.log2(c)) / .8 + .5, 0, 1) ** 2 * (3 - 2 * np.clip((lf - np.log2(c)) / .8 + .5, 0, 1)); a, b = s(170), s(1500); return [np.fft.irfft(X * g[:, None], n, axis=0)[:len(x)] for g in (1 - a, a * (1 - b), a * b)]
def follow(x, hop=480, up=.012, down=.16):
    """level in 10 ms steps, quick to rise and slow to fall"""
    p = (x[:len(x) // hop * hop] ** 2).mean(1).reshape(-1, hop).mean(1); e = np.sqrt(p); out = np.empty_like(e); c = 0.0; fall = np.exp(-hop / SR / down)
    for i, v in enumerate(e): c = max(v, c * fall); out[i] = c
    return out
def give_way(music, fx, most=(5.0, 5.0, 7.0), share=.6):
    """In each register the music steps back while an effect is about as loud as it is there, and comes back within a sixth of a second."""
    parts, others = split(music), split(fx); out = np.zeros_like(music); t = np.arange(len(music)) / 480 - .5; worst = []
    for p, q, m in zip(parts, others, most):
        a, b = follow(p, down=.30) + 1e-5, follow(q) + 1e-6; over = 20 * np.log10(b / a) + 5; cut = np.clip(over * share, 0, m); cut = np.convolve(np.pad(cut, 1, 'edge'), [.25, .5, .25], 'valid'); worst.append(float(cut.max())); out += p * (10 ** (-np.interp(t, np.arange(len(cut)), cut) / 20))[:, None]
    return out, worst
def finish(x, lufs=-14.0, ceiling=-1.2):
    """Loudness, and a limiter that looks 3 ms ahead and lets go within 45 ms, on peaks between the samples too. -> (x, reduction in dB for every ms)"""
    import listen
    n = 1 << int(np.ceil(np.log2(len(x) + 9600))); f = np.fft.rfftfreq(n, 1 / SR); x = np.fft.irfft(np.fft.rfft(x, n, axis=0) * (1 / np.sqrt(1 + (26 / np.maximum(f, 1e-3)) ** 8))[:, None], n, axis=0)[:len(x)]; g, total = gain(lufs - listen.loudness(x)['integrated']), None
    def peaks(y):
        p = np.zeros(len(y) // 48 + 1)
        for a in range(0, len(y), 48 * 4000):
            q = y[max(0, a - 480):a + 48 * 4000 + 480]; m = 1 << int(np.ceil(np.log2(len(q) + 64))); up = abs(np.fft.irfft(np.fft.rfft(q, m, axis=0), 4 * m, axis=0)[:4 * len(q)]).max(1) * 4; o = 4 * (a - max(0, a - 480)); up = up[o:o + 4 * min(48 * 4000, len(y) - a)]; k = len(up) // 192; v = up[:k * 192].reshape(-1, 192).max(1); p[a // 48:a // 48 + k] = v; 
            if len(up) % 192: p[a // 48 + k] = up[k * 192:].max()
        return p
    p = peaks(x)
    for turn in range(3):
        red = np.minimum(0, ceiling - .1 - 20 * np.log10(p * g + 1e-12)); q = np.lib.stride_tricks.sliding_window_view(np.pad(red, 3, 'edge'), 7).min(1); c, s, back = 0.0, np.empty_like(q), np.exp(-1 / 45)
        for i, v in enumerate(q): c = min(v, c * back); s[i] = c
        s = np.convolve(np.pad(s, 2, 'edge'), [.1, .2, .4, .2, .1], 'valid'); y = x * g * (10 ** (np.interp(np.arange(len(x)) / 48 - .5, np.arange(len(s)), s) / 20))[:, None]; miss = lufs - listen.loudness(y)['integrated']; total = s
        if abs(miss) < .05: break
        g *= gain(miss)
    over = 20 * np.log10(peaks(y).max()) - ceiling; return (y * gain(-over) if over > 0 else y), total
def survey(music):
    """Writes down how loud the music is, for lift(). -> True if it is no longer what the effects were made against"""
    from sampleprep import k_weight
    y = k_weight(music); n = 1 << int(np.ceil(np.log2(len(y) + 9600))); Y = np.fft.rfft(y, n, axis=0); f = np.fft.rfftfreq(n, 1 / SR) + 1e-3; g = np.zeros((len(y) // 480, len(HALF) + 1), np.float32); i = np.arange(len(g)) * 480
    for k in range(len(HALF) + 1): q = np.fft.irfft(Y * np.sqrt(window(HALF[k], f))[:, None], n, axis=0)[:len(y)] if k < len(HALF) else y; c = np.r_[0, np.cumsum((q ** 2).sum(1))]; g[:, k] = (c[np.minimum(i + 2880, len(y))] - c[i]) / 2880
    old = ground(); same = old is not None and old.shape == g.shape and float(np.percentile(abs(10 * np.log10((g + 1e-7) / (old + 1e-7))), 99.5)) < .3
    if not same: np.savez(os.path.join(HERE, 'film', 'ground.npz'), g=g)
    return not same
def dynamics(points):
    """a slow hand on the music: [(second, dB), ...]"""
    return 10 ** (np.interp(np.arange(N) / SR, [p[0] for p in points], [p[1] for p in points]) / 20)[:, None]
DRUMS = -24.5
WHO = 'deepseek claude gpt qwen kimi glm gemini grok'.split()
RIDE = dict(motto=-1.5, intro=-.5, open=1.5, roll=0, use_words=0, funnel=0, use_pick=0, teach=-.4, plan=0, use_why=0, use_api=0, city=-.5, use_read=-.3, knot=-.5, magnet=0, use_review=0, forms=0, fork=-.5, scale=1.0, dare=0, cast=-.6, home=-1.8, tongues=-1.8, name=-1.8)

if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    import listen, orchestra
    began = time.time(); asked = [a for a in sys.argv[2:] if not a.startswith('--')]; only = asked[0].split(',') if asked else [n for n, _ in SCENES]; bus = {b: np.zeros((N, 2)) for b in ('drums', 'low', 'keys', 'keysend', 'fx', 'stage', 'hall')}; notes, log, kicks = [], [], []
    with ProcessPoolExecutor(min(12, len(only))) as pool:
        for name, kept in pool.map(work, sorted(only, key=lambda q: -SPAN[q])):
            d = np.load(kept, allow_pickle=True); a = int(round((START[name] / 30 - LEAD) * SR)); n, l, k = d['rest']; notes += n; log += l; kicks += k
            for q in bus: y = d[q]; s, e = max(0, a), min(N, a + len(y)); bus[q][s:e] += y[s - a:e - a]
    print('scenes %.0f s' % (time.time() - began)); orch = orchestra_stem(notes); print('with orchestra %.0f s' % (time.time() - began))
    # the stems at their places. The numbers are LUFS over the whole film
    def set_to(x, lufs): L = listen.loudness(x)['integrated']; return x * gain(lufs - L) if np.isfinite(L) else x
    dark = F.room(1.9, 2.6, 3, 4200, ((.013, .4, -.5), (.019, .36, .6), (.029, .28, -.2), (.041, .22, .7), (.057, .16, -.7)), .03); stage = F.room(.62, 1.0, 4, 7000); chamber = F.room(1.35, 1.9, 5, 5200, start=.018)
    keys = bus['keys'] + F.convolve(bus['keysend'], chamber) * .62; duck = np.ones(N)
    for t in kicks: k, n = int(t * SR), int(.26 * SR); m = len(duck[k:k + n]); duck[k:k + n] = np.minimum(duck[k:k + n], 1 - .42 * np.linspace(1, 0, n)[:m] ** 1.4)
    soft = (.45 + .55 * duck)[:, None]; mute = np.interp(np.arange(N) / SR, *zip(*sorted([(0, 1)] + [q for a, b in ((START['open'] + 139.5, START['open'] + 149), (START['funnel'] + 219, START['use_pick']), (START['scale'] + 1, START['scale'] + 11)) for q in ((a / 30 - .02, 1), (a / 30 + .10, .16), (b / 30 - .03, .16), (b / 30, 1))])))[:, None]
    drums, low, keys, orch = set_to(color(bus['drums'], [(60, -3), (140, -1), (900, 0), (4000, -1), (9000, 3)]), DRUMS), set_to(bus['low'], -27.5) * soft, set_to(color(keys, [(200, -1), (1500, .5), (3500, 5), (9000, 6)]), -24.5) * soft, set_to(color(orch, [(60, -2), (150, -1.5), (350, -2), (1200, .5), (2500, 4), (5000, 6.5), (10000, 7)]), -21.5) * (.7 + .3 * duck)[:, None]
    a, b = (int((START['name'] + q) / 30 * SR) for q in (226, 322)); w = np.interp(np.arange(b - a), [0, 4800, b - a - 9600, b - a], [0, 1, 1, 0])[:, None]; orch[a:b] += (color(orch[a - 9600:b + 9600], [(1500, 0), (3000, -2), (6000, 0)])[9600:-9600] - orch[a:b]) * w      # in the finale the bows and the clap meet at 3 kHz
    music = (drums + low + keys + orch) * mute
    # the tape: what was heard over the knot and the funnel, run backwards while the pictures of them run through the bend
    here, span = int((START['magnet'] + 10) / 30 * SR), int(2.45 * SR); past = (music[int((START['knot'] + 285) / 30 * SR):][:span] + music[int((START['funnel'] + 105) / 30 * SR):][:span] * .5)[::-1]; speed = np.interp(np.arange(span) / span, [0, .5, 1], [.7, 1.25, .55]); place = np.clip(np.cumsum(speed), 0, span - 2); i = place.astype(int); tape = band(past[i] * (1 - (place - i))[:, None] + past[i + 1] * (place - i)[:, None], 240, 4200) * np.interp(np.arange(span) / span, [0, .06, .9, 1], [0, 1, 1, 0])[:, None]
    # the characters: the band of party.py stands where the machine would, a little louder than the film is on average
    crowd = np.zeros((int(23.3 * SR), 2)); at = 0
    for beats, chords, stops, tuned in ((16, 'C D Bm Em C D G G', (16,), True), (6, 'Em C D', (6,), True), (10, 'C D Bm Em C', (4, 7, 10), False), (8, 'Em C D D', (8,), True), (6, 'G C D', (), True)):      # eight stands; her colours; one question; her words; everybody
        y = party.groove(beats, [(c, 2) for c in chords.split()], stops=stops, tune=[(i / 2, n + 12) for i, n in enumerate(TUNE)] if tuned else [], answers=[[]] * 3, end=False)[:int(beats * .5 * SR) + SR // 4]; y[-SR // 4:] *= np.linspace(1, 0, SR // 4)[:, None] ** 2; a = int(at * .5 * SR); crowd[a:a + len(y)] += y[:len(crowd) - a]; at += beats
    c0 = int(START['cast'] / 30 * SR); crowd = crowd[:N - c0]; music[c0:c0 + len(crowd)] += crowd * gain(listen.loudness(music)['integrated'] + 2.5 - listen.loudness(crowd)['integrated'])
    side = np.interp(np.arange(span) / span, [0, .5, 1], [-.1, .6, .1]); music[here:here + span] += tape * np.stack(F.pan_law(side), 1) * .75
    hand = [(0, RIDE[SCENES[0][0]])]
    for n, _ in SCENES[1:]: t = ENTER[n] / 30; hand += [(t - .05, hand[-1][1]), (t + .25, RIDE[n])]
    music = set_to(music * dynamics(hand + [(LENGTH, RIDE['name'])]), -20.0); fx = bus['fx'] + F.convolve(bus['stage'], stage) + F.convolve(bus['hall'], dark)
    # a gentle hand on the loudest bars of the music, never on the effects
    e = np.interp(np.arange(N) / 480 - .5, np.arange(N // 480), follow(music, up=.03, down=.4)); music *= (np.clip(e / .16, 1, None) ** -.35)[:, None]; written = survey(music) if len(only) == len(SCENES) else False; music, cut = give_way(music, fx); fx = fx * np.minimum(1, mute * 6)
    said = next((a[9:] for a in sys.argv if a.startswith('--voices=')), None)
    if said:                                                        # who says what: scene, frame, file, side, dB
        lines = [('dare', 7, 'claude-calm', -.1, -5), ('dare', 45, 'deepseek-drop', .1, 1)] + [('cast', 7 + 30 * i, w + '-word', .1, 0) for i, w in enumerate(WHO)] + [('cast', 293, 'deepseek-come', .1, 0), ('cast', 334, 'deepseek-tell', -.3, 0), ('cast', 386, 'gpt-tell', -.3, 0), ('cast', 439, 'grok-tell', -.3, 0), ('cast', 531, 'deepseek-tsun', -.3, 0)] + [('cast', 615 + i, w + '-all', (i - 3.5) / 3.5, -7.5) for i, w in enumerate(WHO)]
        speech, under = party.choir(said, [((START[scene] + f) / 30, name, x, d) for scene, f, name, x, d in lines], LENGTH); speech = speech[:N]; music = music * (1 - .55 * under[:N])[:, None]; fx = fx * (1 - .45 * under[:N])[:, None] + (speech + F.convolve(speech, stage) * gain(-17)) * gain(2)
    mix = music + fx; end = int(.45 * SR); shape = np.ones(N); shape[-end:] = np.linspace(1, 0, end) ** 1.4; mix *= shape[:, None]; mix, red = finish(mix)
    print('music gave way at most %s dB (low, middle, high); limiter: worst at %s; %.1f dB at most, over 3 dB for %.2f s, over 1 dB for %.1f s' % (' '.join(f'{c:.1f}' for c in cut), ', '.join(f'{q / 1000:.2f} s' for q in range(200, len(red) - 200) if red[q] < red.min() * .6 and red[q] == red[q - 200:q + 200].min() and red[q] < red[q - 1]), -red.min(), (red < -3).sum() / 1000, (red < -1).sum() / 1000)); L = listen.loudness(mix); print('%.1f LUFS, range %.1f, true peak %.2f dB' % (L['integrated'], L['range'], listen.true_peak(mix)))
    orchestra.write_wav(sys.argv[1], mix, 16); base = os.path.join(HERE, 'film', os.path.splitext(os.path.basename(sys.argv[1]))[0]); np.savez(base + '_stems.npz', fx=(fx * shape[:, None]).astype(np.float32), mu=(music * shape[:, None]).astype(np.float32)); json.dump(sorted((float(a), n, *map(float, more)) for a, n, *more in log), open(base + '_log.json', 'w')); print(len(log), 'effects; %.0f s' % (time.time() - began)); print('the music has changed: run once more, so that the effects are measured against it' if written else 'the effects were measured against this music')
