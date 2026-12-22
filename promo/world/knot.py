"""l is a blade. A long sentence is a knot of words one knows; pulled straight and cut in the right places it is six short things."""
import math
from kit import *

LENGTH = 405
PARTS = [('A coherent learning *system*', '一个连贯的学习系统', 0), ('*should analyze* learner *performance,*', '该分析学习者的表现', 0), ('*interpret mistakes,*', '弄清错误', 0), ('*and synthesize* new *tasks*', '再编出新练习', 0), ('that help learners transfer vocabulary', '帮人把词用出去的练习', 1), ('into reading, writing, speaking, and listening.', '用到读写说听里', 2)]
SIZE, PULL = 1.25, 84
CUTS = [120, 135, 150, 158, 165]
SORT, READ = 184, 222

def build():
    sky((1, .96, .98), .46, seen=PINK); sun(3.3, (.50, .95, -1.0), .9); cove(PINK, back=24, radius=12, width=600); camera = Camera(36)
    card, black, hot, red = paint(PAPER, .5, .15), flat(INK), paint(YELLOW, .45, .2), paint(RED, .38, .35)
    chars = []
    for p, (text, _, _) in enumerate(PARTS):
        core = False
        for c in text + ('' if p == 5 else ' '):
            if c == '*': core = not core; continue
            chars.append((c, p, core))
    kinds = sorted({c for c, _, _ in chars if c != ' '}); wide = dict(zip(kinds, advance(''.join(kinds), SIZE))); wide[' '] = SIZE * .30
    glyphs, tiles, s = {}, [], 0.0
    for c in kinds: g = meshed(words(c, SIZE, .015, 0, 'main', black, 'LEFT', fat=.012, smooth=4)); glyphs[c] = g.data; bpy.data.objects.remove(g)
    for c, p, core in chars:
        w = wide[c] + .03; o = slab(w - .008, .20, 1.75, card, .025, 2, name='tile')
        if c != ' ': g = link(bpy.data.objects.new('g', glyphs[c]), o); g.rotation_euler = (math.radians(90), 0, 0); g.location = (-wide[c] / 2, -.112, -.40); g = link(bpy.data.objects.new('b', glyphs[c]), o); g.rotation_euler = (math.radians(90), 0, math.pi); g.location = (wide[c] / 2, .112, -.40)
        extra = None
        if core: extra = slab(w + .004, .212, 1.80, hot, .02, 2, name='hot', parent=o)
        o.rotation_mode = 'QUATERNION'; tiles.append([o, s + w / 2, p, core, extra]); s += w
    total = s
    # The knot, walked at an even pace.
    def raw(u): a = 2 * math.pi * u; r = 3.9 + 2.0 * math.cos(7 * a); return Vector((r * math.cos(3 * a) * 1.62, r * math.sin(3 * a) * .80, 2.35 * math.sin(7 * a) + .7 * math.sin(2 * a)))
    fine = [raw(i / 4000) for i in range(4001)]; along = [0.0]
    for a, b in zip(fine, fine[1:]): along.append(along[-1] + (b - a).length)
    size = total / along[-1]; HEIGHT = 6.4; up, frames, k = Vector((0, 0, 1)), [], 0
    for i in range(4001):
        t = (fine[min(i + 1, 4000)] - fine[max(i - 1, 0)]).normalized(); up = (up - t * up.dot(t)).normalized(); frames.append((t, up.copy()))
    knot = []
    for o, at, *_ in tiles:
        goal = at / total * along[-1]
        while k < 3999 and along[k + 1] < goal: k += 1
        t, n = frames[k]; m = Matrix((t, n.cross(t), n)).transposed(); knot.append((fine[k] * size, m.to_quaternion()))
    first = [next(i for i, t in enumerate(tiles) if t[2] == p) for p in range(6)]; edges = [tiles[first[p]][1] - 0 for p in range(1, 6)]; cut_x = [x - total / 2 for x in edges]; starts = [tiles[i][1] for i in first]
    blade = letter('l', 9.5, 1.5, .05, red, fat=.02); say = [sign('每个词都认识。', 1.7, black, .3), sign('拧在一起，就不认识了。', 1.7, black, .3), sign('拆开，就清楚了。', 1.4, black, .3)]
    meaning = [sign(zh, .98, paint(INK if indent == 0 else '#8A2A4C', .6, 0), .16) for _, zh, indent in PARTS]
    phone, panes = handset([WORK / 'tex' / f'phone-{n}.png' for n in ('read', 'sentence', 'breakdown')], 14.6); touch = Finger(.42, phone); touch.root.rotation_euler = (math.radians(90), 0, 0); hint = [sign('读到难句，', 1.9, black, .35), sign('双击，它就拆。', 1.9, black, .35)]
    ROW, SHRINK, LEFT = 1.92, .66, -14.2; X = 46.0
    dot = Dot(.62)
    hits = [(PULL + 16, .4)] + [(c, .8) for c in CUTS]
    def pose(f):
        spin = Quaternion((0, 0, 1), .018 * f + .25 * math.sin(f * .05)) @ Quaternion((1, 0, 0), .16 * math.sin(f * .04)); squeeze = 1 + .05 * math.sin(f * .21) * go(f, 40, 70)
        for i, (o, at, p, core, extra) in enumerate(tiles):
            line = at - total / 2; edge = abs(line) / (total / 2); x = go(f, PULL - 6 + 8 * (1 - edge), PULL + 9 + 8 * (1 - edge), 'snap'); kp, kq = knot[i]; hang = spin @ (kp * squeeze) + Vector((1.5, 1.0, HEIGHT)); twang = 0
            if f > PULL + 14: t = f - PULL - 14; twang = .85 * math.exp(-t / 7) * math.sin(t * 1.5) * math.sin(line * .21 + .6)
            gap = turn = lift = 0.0
            for j, c in enumerate(CUTS):
                if f < c: continue
                t = f - c; reach = line - cut_x[j]; near = math.exp(-abs(reach) / 9); s_ = 1 if reach >= 0 else -1; gap += s_ * .55 * go(t, 0, 5, 'out') * (1 if abs(reach) < 60 else 0); turn += s_ * near * .16 * math.exp(-t / 5) * math.sin(t * .9); lift -= near * .5 * math.exp(-t / 4) * math.cos(t * 1.1)
            straight = Vector((line + gap, 0, 5.4 + twang + lift)); q1 = Quaternion((0, 1, 0), turn); pos = hang.lerp(straight, x); rot = (spin @ kq).slerp(q1, x); size_ = 1.0
            g = go(f, SORT + p * 2.5, SORT + 20 + p * 2.5, 'io')
            if g > 0: indent = PARTS[p][2]; row = Vector((LEFT + indent * 1.5 + (at - starts[p]) * SHRINK, -2, 12.2 - p * ROW)); arc = math.sin(math.pi * g) * (2.2 + p * .4); pos = pos.lerp(row, g) + Vector((0, -arc * 1.2, arc)); rot = rot.slerp(Quaternion((1, 0, 0), 0), g); size_ = lerp(1, SHRINK, g)
            o.location, o.rotation_quaternion, o.scale = pos, rot, (size_,) * 3
            if extra: h = go(f, SORT + 26 + i * .05, SORT + 34 + i * .05, 'back'); extra.scale = (1, max(.001, h), max(.001, h)); extra.hide_render = h <= 0
        z, bx, tilt = 30.0, cut_x[0], 0.0
        for j, c in enumerate(CUTS):
            prev = CUTS[j - 1] if j else 108; nxt = CUTS[j + 1] if j < 4 else 180
            if prev < f <= c or (j == 0 and f <= c): x = go(f, prev + 1, c - 4, 'io'); bx = lerp(cut_x[j - 1] + .55 * (j - 1) if j else cut_x[0], cut_x[j] + .55 * j, x); high = 8.4 if j else 26; z = lerp(high, 3.1, go(f, c - 4, c, 'fall')) if f > c - 4 else lerp(3.1, high, go(f, prev, prev + 5, 'out')) if j else high
        if f > CUTS[4]: z = lerp(3.1, 30, go(f, CUTS[4] + 2, CUTS[4] + 14, 'in')); bx = cut_x[4] + 2.2
        fall = 0
        if f > 200: blade.location = (X - 12.4, 0, 0); blade.scale = (1.7 * go(f, 205, 206) + 1e-4,) * 3; blade.rotation_euler = (math.radians(82 * fall), 0, 0)
        else: blade.location = (bx, 0, z); blade.scale = (1, 1, 1); blade.rotation_euler = (0, 0, 0)
        if f <= CUTS[4] + 6:                        # it rides the blade and drives it in
            j = next((n for n, c in enumerate(CUTS) if f <= c), 4); c = CUTS[j]; up_ = 2.6 * math.sin(math.pi * go(f, c - 9, c, 'line')) if c - 9 < f <= c else 0; hide(dot.item, f < 104); dot.item.location = (bx, 0, z + 7.0 + .62 + up_); s_ = 1 - .30 * math.exp(-(f - (CUTS[j - 1] if j else 0)) / 2) if j and f > CUTS[j - 1] else 1; dot.item.scale = (2 - s_, 2 - s_, s_)
        else: dot.hop(f, [(192, (13.2, -4.5, 0)), (240, (10.0, -4.5, 0)), (302, (X - 12.4, 0, 1.7 * 7.0)), (356, (X - 12.4, 0, 1.7 * 7.0))], 1.4, 14, show=180)
        for o, at_, a, b in ((say[0], (-15.0, 3, 12.6), 14, 52), (say[1], (-15.0, 3, 12.6), 56, PULL), (say[2], (3.4, -2, 13.9), SORT + 16, 290)): k_ = go(f, a, a + 9, 'back') * (1 - go(f, b, b + 5, 'in')); o.location = at_; o.scale = (k_ + 1e-4,) * 3
        for p, o in enumerate(meaning): k_ = go(f, READ + p * 7, READ + 9 + p * 7, 'back'); o.location = (3.6 if p < 5 else 5.4, -2, 12.2 - p * ROW - .55); o.scale = (k_ + 1e-4,) * 3
        k_ = go(f, 286, 302, 'back'); phone.location = (X + 9.2, -1.5, -15.2 * (1 - k_)); phone.rotation_euler = (0, 0, math.radians(-13 + 6 * go(f, 290, 400, 'line'))); state = 0 if f < 325 else 1 if f < 351 else 2
        for n, pane in enumerate(panes): pane.hide_render = n != state
        first_ = f < 338; touch.root.location = (.35, -.46, 6.1) if first_ else (-1.75, -.46, 4.62); touch.at(f, [318, 324] if first_ else [350], 9, 3)
        for o, at_, a in ((hint[0], (X - 9.4, 0, 7.6), 300), (hint[1], (X - 9.4, 0, 4.9), 310)): k_ = go(f, a, a + 9, 'back'); o.location = at_; o.scale = (k_ + 1e-4,) * 3
        # Whip in, circle the knot, run along the line with the blade, step back to read, truck over to the phone, and the blade comes down on us.
        track = cut_x[0]
        for j, c in enumerate(CUTS): track = lerp(track, cut_x[j], go(f, (CUTS[j - 1] if j else 100) + 1, c - 2, 'io'))
        a, b, c_, d = go(f, 0, 14, 'out'), go(f, 98, 116), go(f, SORT - 6, SORT + 22), go(f, 278, 300, 'io'); orbit = -.25 + .006 * f
        eye = Vector((1 + 26 * math.sin(orbit * .6), -26 * math.cos(orbit * .6), 7.5)); aim = Vector((-1.0, 0, 7.4)); eye = eye.lerp(Vector((track + 3, -26.0, 9.8)), b); aim = aim.lerp(Vector((track, 0, 9.3)), b); eye = eye.lerp(Vector((.2, -33, 8.6)), c_); aim = aim.lerp(Vector((.2, -2, 7.7)), c_); eye = eye.lerp(Vector((X + .2, -33, 7.6)), d); aim = aim.lerp(Vector((X + .2, 0, 7.4)), d)
        swing = -2.2 * (1 - a); d_ = aim - eye; aim = eye + Vector((d_.x * math.cos(swing) + d_.y * math.sin(swing), -d_.x * math.sin(swing) + d_.y * math.cos(swing), d_.z)); sx, sz, sr = shake(f, hits, .2)
        last = go(f, 384, 404, 'in'); eye = eye.lerp(Vector((X - 12.4, -2.6, 6.0)), last); aim = aim.lerp(Vector((X - 12.4, 0, 6.0)), go(f, 380, 396))
        camera.aim(eye + Vector((sx, 0, sz)), aim + Vector((sx * .4, 0, sz * .4)), sr, 36)
    return pose
