"""e is round, so a forgotten word may roll away. Ten cards later the last one slaps it back."""
import math
from kit import *

LENGTH = 255
FIRST, TICK, SLAP = 60, 6, 120                       # the first card, frames between cards, the hit that sends it home
R = 1.62                                              # radius of the rolling e
CARD_W, CARD_H = 2.25, 2.92

def build():
    sky((.96, .97, 1), .44); sun(3.4, (.50, .92, -1.0), .9); cove(BLUE, back=26, radius=12)
    camera = Camera(34); paper, yellow, ink = paint(PAPER, .5, .15), paint(YELLOW, .42, .3), flat(PAPER)
    def round_e(material):
        o = letter('e', 5.6, 1.35, .07, material, origin='box'); o.data.transform(Matrix.Translation((0, 0, -sum(v.co.z for v in o.data.vertices) / len(o.data.vertices)))); zs = [v.co.z for v in o.data.vertices]; xs = [v.co.x for v in o.data.vertices]; k = 2 * R / max(max(zs) - min(zs), max(xs) - min(xs)); o.data.transform(Matrix.Diagonal((k, k, k, 1))); o.data.transform(Matrix.Translation((-(max(v.co.x for v in o.data.vertices) + min(v.co.x for v in o.data.vertices)) / 2, 0, -(max(v.co.z for v in o.data.vertices) + min(v.co.z for v in o.data.vertices)) / 2))); return o
    away, home = round_e(paper), round_e(yellow)
    # Ten real cards on a bend, so that the chain turns round and comes back.
    centre, radius, cards = Vector((4.6, 3.4, 0)), 5.0, []
    edge = paint('#DADDE6', .5, .1)
    for i in range(10):
        a = math.radians(-112 + i * 21.5); at = centre + Vector((math.cos(a), math.sin(a), 0)) * radius; heading = a + math.pi / 2
        root = empty('card'); root.location = at; root.rotation_euler = (0, 0, heading); tilt = empty('tilt', root)
        plate = rounded(CARD_W, CARD_H, .30, .17, edge, picture(WORK / 'cap' / f'deck-{i}.png'), .02, parent=tilt); plate.rotation_euler = (math.radians(90), 0, math.radians(-90)); plate.location = (.0, 0, CARD_H / 2)
        number = words(str(i + 1), 1.05, .02, material=ink, face='SansBlack'); out = centre + Vector((math.cos(a), math.sin(a), 0)) * (radius + 2.35 if i < 6 else radius - 2.5); number.location = (out.x, out.y - .4, .012); cards.append((tilt, number))
    last = centre + Vector((math.cos(math.radians(-112 + 9 * 21.5)), math.sin(math.radians(-112 + 9 * 21.5)), 0)) * radius
    rest = Vector((last.x - 3.05, last.y - .1, R))
    stand = paint(PAPER, .5, .1); say = [words('忘了的词，', 2.35, .03, material=ink, align='LEFT'), words('先让它滚。', 2.35, .03, material=ink, align='LEFT'), sign('隔十张卡，', 1.95, stand), sign('它自己滚回来。', 1.95, stand)]
    big = [rounded(5.0, 6.47, .62, .3, edge, picture(WORK / 'cap' / f'again-{i}.png'), .03) for i in range(9)] + [rounded(5.0, 7.73, .62, .3, edge, picture(WORK / 'cap' / 'right.png'), .03)]
    # The way out: down, a bounce, off along the outside of the bend, round to where the chain will end.
    def leaving(f):
        if f < 12: return Vector((-7.2, -4.4, R + .095 * (12 - f) ** 2 * 1.35)), 0
        if f < 24: k = (f - 12) / 12; return Vector((-7.2 + .8 * k, -4.4, R + 1.9 * 4 * k * (1 - k))), 0
        x = go(f, 24, 74, 'io'); a = math.radians(lerp(-128, 74, x)); lead = go(f, 24, 40, 'io')
        curve = centre + Vector((math.cos(a), math.sin(a), 0)) * lerp(radius + 0.0, radius, x)
        return Vector((lerp(-6.4, rest.x, x), -1.6, R)).lerp(Vector((curve.x, curve.y, R)), 0), x
    path = []
    for f in range(LENGTH + 2):
        if f < 24: path.append(leaving(f)[0]); continue
        x = go(f, 24, 80, 'io'); p0, p1, p2, p3 = Vector((-6.4, -4.4, R)), Vector((12, -11.5, R)), Vector((20.5, 15.5, R)), rest
        if f <= SLAP: path.append(p0 * (1 - x) ** 3 + p1 * 3 * x * (1 - x) ** 2 + p2 * 3 * x * x * (1 - x) + p3 * x ** 3); continue
        x = go(f, SLAP, 168, 'out'); q0, q1, q2, q3 = rest, Vector((rest.x - 6, rest.y - .5, R)), Vector((-4.5, -1.0, R)), Vector((1.0, -6.4, R)); path.append(q0 * (1 - x) ** 3 + q1 * 3 * x * (1 - x) ** 2 + q2 * 3 * x * x * (1 - x) + q3 * x ** 3)
    turn, heading = [0.0], [0.0]
    for a, b in zip(path, path[1:]):
        d = Vector((b.x - a.x, b.y - a.y)); turn.append(turn[-1] + d.length / R); heading.append(math.atan2(d.y, d.x) if d.length > 1e-3 else heading[-1])
    settle = turn[168]; offset = round(settle / (2 * math.pi)) * 2 * math.pi - settle     # it stops the right way up
    dot = Dot(.62); begin_at = centre + Vector((math.cos(math.radians(-112)), math.sin(math.radians(-112)), 0)) * radius
    hits = [(12, 1.0)] + [(FIRST + i * TICK + 8, .10) for i in range(10)] + [(SLAP, .9)]
    def pose(f):
        i = int(clamp(f, 0, LENGTH)); x = clamp(f, 0, LENGTH) - i; at = path[i].lerp(path[i + 1], x); angle = lerp(turn[i], turn[i + 1], x) + offset * go(f, SLAP, 168, 'io'); way = heading[i + 1]
        if f > 168: angle += .22 * math.exp(-(f - 168) / 9) * math.sin((f - 168) * .55); way = heading[168]
        facing = way if abs(way) < math.pi / 2 else way
        for o, seen in ((away, f < SLAP), (home, f >= SLAP)):
            o.hide_render = not seen; o.rotation_mode = 'QUATERNION'; o.location = at
            if f <= 24: spin = Quaternion((0, 1, 0), 0)
            else: spin = Quaternion((0, 0, 1), way) @ Quaternion((0, 1, 0), angle)
            if f >= SLAP:                                              # the way back runs to the left: keep its face to us and land upright
                face = lerp(way, math.pi - .0, 0); show_way = math.pi if f < 150 else math.pi; swing = go(f, 140, 168); spin = Quaternion((0, 0, 1), lerp(way - math.pi, -.16, swing)) @ Quaternion((0, 1, 0), -angle if way > math.pi / 2 or way < -math.pi / 2 else angle)
            o.rotation_quaternion = spin; o.scale = (1, 1, 1)
        s = 1 - .20 * math.exp(-max(0, f - 12) / 2) if 12 <= f < 24 else 1; away.scale = (2 - s, 2 - s, s); away.location.z = at.z - R * (1 - s)
        for n, (tilt, number) in enumerate(cards):
            begin = FIRST + n * TICK; first = 25 * go(f, begin, begin + TICK + 2, 'fall'); more = (64 if n < 9 else 83) * go(f, begin + TICK + 2, begin + TICK + 12, 'fall') if n < 9 else 62 * go(f, begin + TICK, begin + TICK + 5, 'fall'); tilt.rotation_euler = (0, math.radians(first + (more - first if more > first else 0)), 0)
            tilt.scale = (go(f, 4 + n, 14 + n, 'back') + 1e-4,) * 3; number.scale = (go(f, begin + 3, begin + 9, 'back') + 1e-4,) * 3
        for o, at_, begin, end in ((say[0], (-13.4, -9.4, .012), 15, 54), (say[1], (-13.4, -12.3, .012), 26, 56), (say[2], (-14.9, 2.4, 2.5), 128, 233), (say[3], (-14.9, 2.4, 0), 139, 235)): o.location = at_; k = go(f, begin, begin + 9, 'back') * (1 - go(f, end, end + 5, 'in')); o.scale = (k + 1e-4,) * 3 if at_[2] != .012 else (k + 1e-4, k + 1e-4, 1); o.hide_render = k <= 0
        dot.hop(f, [(20, (-10.4, -5.2, 0)), (34, (-6.2, -5.6, 0)), (48, (-1.2, -3.0, 0)), (FIRST, (begin_at.x - .95, begin_at.y - .1, 1.15)), (76, (begin_at.x - 2.6, begin_at.y - 1.6, 0)), (178, (1.0, -6.4, 2 * R - .05))], 1.5, 13, show=8)
        typed = 0 if f < 186 else min(8, int((f - 186) / 2.4) + 1); shown = 9 if f >= 216 else typed; up = go(f, 170, 184, 'back')
        for n, o in enumerate(big):
            h = 6.47 if n < 9 else 7.73; o.hide_render = n != shown or f < 170; o.location = (7.6, -2.4, h / 2 * .92 * up + .02); pop = 1 + .05 * math.exp(-max(0, f - 216) / 4) * math.cos(max(0, f - 216) * .9) if n == 9 else 1; o.rotation_euler = (math.radians(90 - 90 * (1 - up) - 6), 0, math.radians(14)); o.scale = (pop * .92,) * 3
        sx, sz, sr = shake(f, hits, .16)
        # Down with the falling e, over the bend while the chain runs, back low as it comes home, and into it.
        a = go(f, 0, 14, 'out'); b = go(f, 34, 74); c = go(f, 118, 162); d = go(f, 236, 254, 'in')
        eye = Vector((-6.5, -24, 17)).lerp(Vector((-6.2, -25, 14.5)), a).lerp(Vector((1.6, -19.5, 17.5)), b).lerp(Vector((-1.6, -25.5, 7.0)), c); aim = Vector((-6.5, 0, 9)).lerp(Vector((-6.2, -6.2, 0)), a).lerp(Vector((1.8, .6, 0)), b).lerp(Vector((-1.4, -2.0, 3.2)), c)
        eye = eye.lerp(Vector((home.location.x + .1, home.location.y - .90, home.location.z + 1.24)), d); aim = aim.lerp(Vector((home.location.x + .1, home.location.y, home.location.z + 1.24)), go(f, 232, 246))
        camera.aim(eye + Vector((sx, 0, sz)), aim + Vector((sx * .5, 0, sz * .5)), sr, lerp(34, 30, d))
    return pose
