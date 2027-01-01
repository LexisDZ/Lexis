"""How a new word is taught: with a phrase, a sentence, and something to think of. The word is gradient, so its letters are a flight of steps, and the ball climbs them."""
import math
from kit import *

LENGTH = 120
WORD, SIZE, RISE = 'gradient', 2.46, .80                      # every letter stands one step higher
HOPS = [(15, 0), (30, 2), (45, 4), (60, 6), (75, 7)]         # frame, step: the ball goes up, and at 30, 45 and 60 something is said
LEAVE = 112

def build():
    sky((1, .98, .96), .46); sun(2.7, (.50, .74, -1.0), 1.5); cove(PINK, 9, 9, 400, -160, 160); panel((44, 12), 3600, (-6, -28, 26), (0, 0, 2)); camera = Camera(36)
    step = [a + .22 for a in advance(WORD, SIZE)]; x, xs = 11.0 - sum(step), []                            # the flight ends at the right edge
    for a in step: xs.append(x + a / 2); x += a
    white, red = paint(PAPER, .55, .1), paint(RED, .4, .3); blocks, letters = [], []
    for i, c in enumerate(WORD):
        high = RISE * (i + 1); blocks.append(slab(step[i] - .05, 2.4, high, white, .05, 3, name=f'step {i}', at=(0, 0, high / 2))); letters.append(letter(c, SIZE, .95, .05, red if i < 4 else paint(INK, .4, .3)))
    def line(parts, at, frame):
        """Flat type on the wall, piece after piece, each in its own ink."""
        out, w = [], 0
        for text, size, color, face in parts:
            o = words(text, size, .02, face=face, material=flat(color), align='LEFT'); o.rotation_euler = (math.radians(90), 0, 0); o.visible_shadow = False; bpy.context.view_layer.update(); reach = max(c[0] for c in o.bound_box); out.append((o, Vector((at[0] + w, 2.2, at[1])), frame)); w += reach + size * .30
        return out
    S_, B_, K_ = 'SansBlack', 'SerifBold', 1.06
    left = -12.5
    say = line([('新词，', 1.75, INK, S_), ('不硬背。', 1.75, RED, S_)], (left, 10.6), 3)
    say += line([('短语', .76, RED, S_), ('a steep', K_, INK, B_), ('gradient', K_, RED, B_)], (left, 8.75), 30)
    say += line([('例句', .76, RED, S_), ('The', K_, INK, B_), ('gradient', K_, RED, B_), ('points to', K_, INK, B_)], (left, 7.15), 45) + line([('the steepest slope.', K_, INK, B_)], (left + 1.68, 5.85), 48)
    say += line([('联想', .76, RED, S_), ('grad', K_, RED, B_), ('＝一级，一级一级往上', .92, INK, S_)], (left, 4.25), 60)
    means = words('梯度', 1.7, .02, material=flat(INK), align='LEFT')
    tops = [Vector((xs[i], -.1, RISE * (i + 1) + max(v.co.z for v in letters[i].data.vertices))) for i in range(8)]; dot = Dot(.50); stops = [(f, tuple(tops[i])) for f, i in HOPS]
    def pose(f):
        for i, (b, o) in enumerate(zip(blocks, letters)):
            a = 1 + i * 1.5; k = go(f, a, a + 9, 'back'); high = RISE * (i + 1); b.location = (xs[i], 0, high * (k - .5)); b.scale = (1, 1, max(.01, k)); drop = f - a - 9; z = .16 * drop * drop if drop < 0 else 0; s = 1 - .15 * math.exp(-drop / 2.2) * math.cos(drop * 1.25) if drop >= 0 else 1.04
            hop = next((f - h for h, n in HOPS if n == i and f >= h), None); s -= .13 * math.exp(-hop / 3) * math.cos(hop * 1.1) if hop is not None else 0; o.location = (xs[i], -.1, high + z); o.scale = (1 / math.sqrt(s), 1 / math.sqrt(s), s); o.hide_render = f < a - 5
        for o, at, a in say: k = go(f, a, a + 8, 'back'); o.location = at + Vector((-.9 * (1 - k), 0, 0)); o.scale = (k + 1e-4, k + 1e-4, 1); o.hide_render = k <= 0
        k = go(f, 18, 26, 'back'); means.location = (xs[0] - step[0] / 2 + .2, -3.35, .012); means.scale = (k + 1e-4, k + 1e-4, 1); means.hide_render = k <= 0
        if f < LEAVE: dot.hop(f, stops, 1.25, 12)
        else: k = f - LEAVE; dot.item.location = tops[7] + Vector((.5 * k, 0, .5 + .9 * k - .02 * k * k)); dot.item.scale = (.94, .94, 1.12)
        sx, sz, sr = shake(f, [(h, .22) for h, _ in HOPS], .08); t = go(f, 0, 120, 'line'); camera.aim(Vector((lerp(-1.4, .4, t) + sx, lerp(-25.6, -24.4, t), lerp(9.4, 8.7, t) + sz)), Vector((sx * .4 - .2, 0, 5.5 + sz * .4)), sr, 36)
    return pose
