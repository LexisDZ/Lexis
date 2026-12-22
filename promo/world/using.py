"""The app in somebody's hand: filmed screens on a phone, a finger that touches what was touched, and the camera going where the finger goes."""
import json, math
from kit import *

TALL = 14.6
def place(x, y):
    """Where a point of the app's own screen (0..1, from the top left) is on the phone's glass."""
    k = TALL / 14.632; return Vector(((x - .5) * 6.6 * k, -.46, (7.316 + (.5 - (162 + y * 2322) / 2484) * 2484 / 177.27) * k))
def show(work, name, begin, length, color, side, steps, looks, ink=INK, hot=RED, enter='rise', leave='jump', extra=None, dots=None, glare=1.0):
    """side: 1 puts the phone on the right, -1 on the left. steps: (frame, until, text, height on the phone 0..1, hot?).
    looks: (frame, height on the phone 0..1, distance, sideways, yaw): the camera is there at that frame and glides between them."""
    log = json.loads((work / 'tex' / 'reel' / f'{name}.json').read_text()); touches = [t for t in log['touches'] if t['kind'] in ('tap', 'word')]
    sky((1, .97, .95), .46, color); sun(2.6 * glare, (.35, .85, -1.0), 1.4); cove(color, 26, 16, 400, -140, 160); panel((30, 10), 3200 * glare, (0, -26, 26), (0, 0, 6)); camera = Camera(38, 6.5)
    phone, _ = handset([reel(work / 'tex' / 'reel' / name, begin, .97)], TALL); X = side * 5.2; touch = Finger(.40, phone, INK, INK); touch.root.rotation_euler = (math.radians(90), 0, 0)
    plainly, strongly = paint(ink, .5, .1), paint(hot, .4, .3); signs = []
    for _, _, text, _, warm in steps:                        # as large as the free half of the picture allows, over as many lines as were asked for
        lines = text.split('\n'); size = min(1.8, 6.7 / max(sum(.36 if c == ' ' else .58 if c.isascii() else 1 for c in line) for line in lines)); holder = empty('step'); signs.append(holder)
        for n, line in enumerate(lines): o = sign(line, size, strongly if warm else plainly, .30, .02, align='RIGHT' if side > 0 else 'LEFT', parent=holder); o.location.z = ((len(lines) - 1) / 2 - n) * size * 1.32
    dot = Dot(.56); more = extra(phone, X) if extra else None
    def pose(f):
        if enter == 'rise': k = go(f, 2, 24, 'out'); at = Vector((X, 0, -17 * (1 - k))); turn = -side * .16 + (1 - go(f, 2, 30, 'out')) * 5.2
        elif enter == 'drop': k = f - 18; bounce = .9 * abs(math.sin(min(k, 16) / 16 * math.pi)) * math.exp(-k / 8) if 0 <= k < 16 else 0; at = Vector((X, 0, (.075 * k * k if k < 0 else bounce))); turn = -side * .14 - (1 - go(f, 0, 26, 'out')) * 1.4
        else: at = Vector((X, 0, 0)); turn = -side * .15
        turn += side * .10 * go(f, 24, length, 'line')
        if leave == 'jump': d = length - 17; at.z -= .5 * math.sin(math.pi * go(f, d - 5, d, 'line')); at.z += 24 * go(f, d, length - 5, 'in'); turn -= 1.6 * go(f, d, length - 5, 'in')
        elif leave == 'sink': at.z -= 19 * go(f, length - 17, length - 6, 'in')
        phone.location = at; tilt = .035 * math.sin(f * .05); phone.rotation_euler = (-.03, 0, turn + tilt); hide(phone, at.z > 22 or at.z < -16.5)
        now = min(touches, key=lambda t: abs(begin + t['frame'] - f)); touch.root.location = place(now['x'], now['y']); touch.at(f, [begin + now['frame']], 9, 4)
        for (a, b, text, high, _), o in zip(steps, signs): k = go(f, a, a + 9, 'back') * (1 - go(f, b, b + 5, 'in')); o.location = (X - side * 4.7 - side * .8 * (1 - k), -.6, place(.5, high).z - .7); o.scale = (k + 1e-4,) * 3; hide(o, k <= 0)
        if dots: dot.hop(f, [(a, Vector((X, -1.0, .42)) + place(*p[1:]) if p[0] == 'on' else Vector((X + p[0], 0, TALL))) for a, p in dots], 1.3, 13, show=dots[0][0] - 14, gone=length - 18)
        else: hide(dot.item, True)
        i = max([n for n, l in enumerate(looks) if l[0] <= f] or [0]); a = looks[i]; b = looks[min(i + 1, len(looks) - 1)]; x = go(f, max(a[0], b[0] - 18), b[0], 'io') if b[0] > a[0] else 0; high, far, over, yaw = (lerp(p, q, x) for p, q in zip(a[1:], b[1:]))
        aim = Vector((X - side * over, 0, place(.5, high).z)); eye = aim + Vector((math.sin(yaw) * far, -math.cos(yaw) * far, 1.2 + .06 * far)); eye.x += .010 * (f - length / 2) * side; focus = (Vector((X, -.4, aim.z)) - eye).length
        if enter == 'whip' or leave == 'whip':
            swing = 2.2 * (1 - go(f, 0, 11, 'out')) * (enter == 'whip') - 2.2 * go(f, length - 10, length - 1, 'in') * (leave == 'whip'); d = aim - eye; aim = eye + Vector((d.x * math.cos(swing) + d.y * math.sin(swing), -d.x * math.sin(swing) + d.y * math.cos(swing), d.z))
        if more: more(f)
        camera.aim(eye, aim, 0, 38, focus=focus)
    return pose
