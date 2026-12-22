"""The word is learnt on day one. Every day after that a trapdoor opens under one of its letters."""
import math
from kit import *

LENGTH = 225
WORD, SIZE, DEPTH = 'evaluate', 3.5, 1.05
DROPS = [45, 60, 75, 90, 98, 105, 113, 135]           # one a day, faster and faster, and the last one hesitates
ORDER = [5, 1, 3, 6, 0, 4, 2, 7]
LAND = [4, 6, 8, 10, 11, 12, 13, 15]

def build():
    sky((1, .95, .92), .38, BLUE); sun(3.3, (.62, .80, -1.0), .9)
    camera = Camera(36)
    step = advance(WORD, SIZE); gap = .16; width = sum(step) + gap * 7; x, xs = -width / 2, []
    for a in step: xs.append(x + a / 2); x += a + gap
    floor, inside, ink = flat(RED), flat('#D92405'), paint(PAPER, .5, .15)
    # The floor, with a slot for the doors.
    front, back, edge = -1.05, 1.05, .035; left, right = -width / 2 - .1, width / 2 + .1
    for w, d, cx, cy in ((400, 200 + front, 0, -100 + front / 2 + .0), (400, 200, 0, back + 100), (200 + left + 0, back - front, left - (200 + left) / 2, 0), (200 - right, back - front, right + (200 - right) / 2, 0)):
        if cy < 0 and w == 400: cy, d = front - 100, 200
        o = slab(w, d, .24, floor, 0, at=(cx, cy, -.12))
    doors = []
    bounds = [left] + [(xs[i] + step[i] / 2 + xs[i + 1] - step[i + 1] / 2) / 2 for i in range(7)] + [right]
    for i in range(8):
        w = bounds[i + 1] - bounds[i] - 2 * edge; hinge = empty('hinge'); hinge.location = ((bounds[i] + bounds[i + 1]) / 2, back - edge, 0); d = back - front - 2 * edge
        slab(w, d, .16, floor, .015, parent=hinge, at=(0, -d / 2, -.08)); doors.append(hinge)
        if i < 7: slab(.05, back - front, .5, inside, 0, at=(bounds[i + 1], 0, -.27))
    for y in (front - .03, back + .03): slab(right - left, .05, 9, inside, 0, at=(0, y, -4.6))
    for sx in (left, right): slab(.05, back - front, 9, inside, 0, at=(sx, 0, -4.6))
    below = slab(60, 40, .1, paint(BLUE, 1, 0, glow=1.0, name='below'), 0, at=(0, 0, -11)); panel((right - left, back - front), 5200, (0, 0, -8.5), (0, 0, 0), rgb('#2A48FF'))
    letters = [letter(c, SIZE, DEPTH, .055, ink) for c in WORD]
    # Painted on the floor, in front.
    print_ink = flat(INK); y, size = -4.2, 1.72
    a = words('第', size, .02, material=print_ink); b = words('天，', size, .02, material=print_ink, align='LEFT'); tail = [words(text, size, .02, material=print_ink, align='LEFT') for text in ('背会了。', '没了。')]
    digits = [words(str(n + 1), size * .98, .02, material=flat(PAPER)) for n in range(8)]; days = [0] + DROPS[:7]
    hits = [(f, .7) for f in LAND] + [(f + 1, .45) for f in DROPS] + [(150, .12)]
    start_e = xs[7]; dot = Dot(.52); help_ = [words('交给', size, .02, material=print_ink, align='LEFT'), words('Agent', size, .02, material=flat(PAPER), align='LEFT'), words('。', size, .02, material=print_ink, align='LEFT')]
    def pose(f):
        for i, o in enumerate(letters):
            t = f - LAND[i]; drop = DROPS[ORDER.index(i)]; hold = (drop - 7 if i == 7 else 1e9)
            z = 0.0 if t >= 0 else 1.15 * t * t * .16
            squash = 1 - .16 * math.exp(-t / 2.2) * math.cos(t * 1.25) if t >= 0 else 1.06
            rx = rz = ry = dy = 0.0
            if i == 7 and 117 < f < drop: k = f - 117; ry = .10 * math.sin(k * 1.45) * go(f, 117, 126)       # alone, it looks around
            if f > drop: k = f - drop; z = -.055 * k * k; rx, ry, rz = .034 * k * (1 if i % 2 else -.7), .045 * k * (1 if i % 3 else -1), .02 * k
            o.location = (xs[i], dy, z); o.scale = (1 / math.sqrt(squash), 1 / math.sqrt(squash), squash); o.rotation_euler = (rx, ry, rz); o.hide_render = z > 26 or z < -40
            doors[i].rotation_euler = (math.radians(104 * go(f, drop - 1, drop + 4, 'fall') - 9 * math.exp(-max(0, f - drop - 4) / 4) * math.sin(max(0, f - drop - 4) * .9)), 0, 0)
        day = sum(f >= d for d in days) - 1; day = max(0, day)
        if f >= DROPS[7]: day = 7
        for n, o in enumerate(digits):
            begin = days[n] if n < 8 else 0; begin = begin if n else 12; end = days[n + 1] if n < 7 else 1e9
            turn = lerp(-95, 0, go(f, begin, begin + 5, 'back')) if f < end else lerp(0, 95, go(f, end, end + 3, 'in')); o.location = (-3.74, y + .60, .015); o.rotation_euler = (math.radians(turn), 0, 0); o.hide_render = not (begin <= f <= end + 3)
            o.location = (-3.74, y, .015) if abs(turn) < 1e-3 else (-3.74, y + .62 - .62 * math.cos(math.radians(turn)), .015 + .62 * abs(math.sin(math.radians(turn))))
        born = go(f, 12, 18, 'out'); a.location = (-5.3, y, .012); b.location = (-3.02, y, .012); tail[0].location = (-.1, y, .012); tail[1].location = (-.1, y, .012)
        for o in (a, b): o.scale = (born,) * 3
        gone = go(f, DROPS[0], DROPS[0] + 4, 'in'); tail[0].scale = (go(f, 15, 21, 'back') * (1 - gone) + 1e-4,) * 3; tail[0].hide_render = gone >= 1; came = go(f, DROPS[7] + 5, DROPS[7] + 11, 'back'); tail[1].scale = (came + 1e-4,) * 3; tail[1].hide_render = f < DROPS[7] + 5
        dot.hop(f, [(150, (start_e - 3.6, -2.3, 0)), (165, (start_e - 1.6, -1.75, 0)), (177, (start_e - .1, -1.38, 0)), (206, (start_e, .05, -9))], 1.2, 13, show=140)
        if 180 < f < 193: dot.item.location.y += .22 * go(f, 180, 186); dot.item.location.z -= .10 * go(f, 180, 186)
        for n, (o, x) in enumerate(zip(help_, (-5.2, -1.65, 3.6))): k = go(f, 160 + n * 3, 168 + n * 3, 'back'); o.location = (x, y - 2.15, .012); o.scale = (k + 1e-4, k + 1e-4, 1); o.hide_render = k <= 0
        # Wide, a slow push, then after the last letter down its hole.
        sx, sz, sr = shake(f, hits); push = go(f, 0, 188, 'line'); dive = go(f, 191, 209, 'snap'); fall = go(f, 203, 224, 'fall')
        at = Vector((lerp(-1.6, .9, push), lerp(-14.6, -13.4, push), lerp(8.6, 7.7, push))); to = Vector((0, -1.35, .75))
        low = go(f, 146, 164); at += Vector((.6, -1.9, 1.3)) * low; to += Vector((.6, -1.9, 0)) * low
        over = Vector((start_e, -.35, 7.2)); at = at.lerp(over, dive); to = to.lerp(Vector((start_e, .05, -6)), dive); at.z -= 19 * fall; to.z -= 30 * fall
        up = Vector((0, 0, 1)).lerp(Vector((0, 1, 0)), go(f, 191, 207)); camera.aim(at + Vector((sx, 0, sz)), to + Vector((sx * .4, 0, sz * .4)), sr, lerp(36, 24, dive), up=up)
    return pose
