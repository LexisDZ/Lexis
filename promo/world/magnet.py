"""u turns round. The agent runs back along everything that was practised, turns over, and pulls out what went wrong."""
import math
from kit import *

LENGTH = 360
SAMPLES = 36
WRONG = [1, 2, 4, 5, 7, 8, 10, 11, 13]                  # nine of fourteen
CLANK = [118 + 6 * i for i in range(9)]
LEG, BEND, WIDE, DEEP = 6.6, 3.1, 2.2, 2.1

def sweep(points, material, w, d, r=.34):
    """A bar with a rounded section bent along points in the XZ plane; y is its depth."""
    ring = []
    for cx, cy, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
        for i in range(9): a = math.radians(a0 + 90 * i / 8); ring.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    verts, faces, n = [], [], len(ring)
    for i, p in enumerate(points):
        t = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized(); side = Vector((-t.z, 0, t.x)); verts += [p + side * u + Vector((0, v, 0)) for u, v in ring]
    for i in range(len(points) - 1):
        for j in range(n): k = (j + 1) % n; faces.append((i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j))
    faces += [tuple(range(n))[::-1], tuple((len(points) - 1) * n + j for j in range(n))]
    mesh = bpy.data.meshes.new('bar'); mesh.from_pydata(verts, [], faces); mesh.update(); mesh.materials.append(material)
    for p in mesh.polygons: p.use_smooth = len(p.vertices) == 4
    o = link(bpy.data.objects.new('bar', mesh)); m = o.modifiers.new('b', 'BEVEL'); m.width, m.segments, m.limit_method, m.angle_limit = .06, 3, 'ANGLE', math.radians(50); return o

def build():
    sky('#8FA3C8', .05); studio('#0E1013', 26, .30); camera = Camera(48, 5.6)
    panel((22, 7), 5200, (0, -6, 21), (0, 0, 2)); panel((3, 20), 3000, (-22, -9, 9), (0, 0, 5), (1, .93, .84)); panel((3, 20), 3600, (23, -4, 10), (0, 0, 5), (.72, .84, 1)); panel((30, 4), 1500, (0, -26, 3), (0, 0, 3)); panel((18, 6), 4200, (40, -7, 19), (40, 0, 3)); panel((3, 16), 2400, (24, -14, 8), (34, 0, 5), (1, .93, .84))
    lacquer, chrome, steel, white, red, black = real('lacquer'), real('chrome'), real('steel'), real('porcelain'), paint(RED, .3, .8), real('black')
    # The horseshoe, open at the top.
    magnet = empty('magnet'); arc = [Vector((-BEND * math.cos(math.radians(a)), 0, -BEND * math.sin(math.radians(a)))) for a in range(0, 181, 5)]; left = [Vector((-BEND, 0, LEG - i * .5)) for i in range(int(LEG / .5) + 1)]; right = [Vector((BEND, 0, i * .5 + .1)) for i in range(int(LEG / .5) + 1)]
    body = sweep(left + arc[1:] + right, lacquer, WIDE, DEEP); body.parent = magnet; tips = []
    for x in (-BEND, BEND): o = sweep([Vector((x, 0, LEG + .1 + i * .3)) for i in range(7)], chrome, WIDE, DEEP); o.parent = magnet; tips.append(o)
    centre = left + arc[1:] + right + [Vector((BEND, 0, LEG + 1.9))]; centre = [Vector((-BEND, 0, LEG + 1.9))] + centre; far = [0.0]
    for a, b in zip(centre, centre[1:]): far.append(far[-1] + (b - a).length)
    def on(s, out=0.0):
        s = clamp(s, 0, far[-1] - 1e-3); i = next(k for k in range(len(far) - 1) if far[k + 1] >= s); x = (s - far[i]) / (far[i + 1] - far[i]); t = (centre[i + 1] - centre[i]).normalized(); return centre[i].lerp(centre[i + 1], x) + Vector((-t.z, 0, t.x)) * -out, t
    # Pictures of what has happened so far, last things first.
    order = ['knot', 'city', 'funnel', 'roll']; shots = []
    for name in order:
        for root in (WORK / 'final' / name, WORK / 't' / name):
            found = sorted(root.glob('*.png'))
            if len(found) > 5: shots += [found[int(k * (len(found) - 1) / 6)] for k in (5, 4, 3, 1)]; break
    strip = []
    for path in shots: o = rounded(2.62, 1.474, .16, .07, black, screen(path, 1.0), .012); o.parent = magnet; strip.append(o)
    PITCH = 2.85
    # Fourteen tries, stamped in metal.
    plates = []
    for i in range(14):
        bad = i in WRONG; o = slab(3.5, .42, 1.12, steel, .06, 4, name='plate'); word = 'evacuate' if bad else 'evaluate'; t = words(word, .82, .03, face='main', material=red if bad else black, parent=o); t.rotation_euler = (math.radians(90), 0, 0); t.location = (0, -.225, -.24); o.rotation_mode = 'QUATERNION'; row = i // 7; plates.append((o, bad, Vector(((i % 7 - 3) * 4.05 + (.6 if row else -.6), -.4 - row * 3.4, .56))))
    rng = random.Random(6); caught = {}
    for k, i in enumerate(WRONG): side = -1 if k % 2 == 0 else 1; caught[i] = (Vector((side * BEND + rng.uniform(-.8, .8), rng.uniform(-.7, .5), LEG + 2.35 + .34 * (k // 2))), Euler((rng.uniform(-.25, .25), rng.uniform(-.5, .5), rng.uniform(-.6, .6))).to_quaternion())
    say = [sign(t, z, red if t.startswith('9') else white, .3) for t, z in (('学够了，', 2.1), ('Agent 自己', 2.1), ('掉头复盘。', 2.1), ('写了 14 次，', 1.7), ('9 次写错。', 1.7), ('它发现：', 1.45), ('你总分不清', 1.45), ('这两个。', 1.45), ('自学习', 3.5), ('错在哪，写成笔记，', 1.35), ('记进自己的记忆。', 1.35))]
    for o in say[8].children: o.data.materials[0] = paint(MINT, .3, .5, glow=.35)
    step = slab(17.5, 3.4, 3.1, real('black'), .08, 4)
    pair = []
    for r_, word in enumerate(('evaluate', 'evacuate')):
        x = 0
        for i, (c, a) in enumerate(zip(word, advance(word, 3.0))): o = letter(c, 3.0, .7, .05, lacquer if i == 3 else chrome, fat=.02); pair.append((o, x + a / 2, r_, i)); x += a + .10
        wide_ = x
    NOTE = 40.0; note = rounded(8.6, 8.6 * 1395 / 1050, .9, .35, paint('#2A2C32', .3, .6, .6), screen(WORK / 'cap' / 'review-notes.png', .92), .03); dot = Dot(.66)
    hits = [(c + 5, .22) for c in CLANK] + [(204, .6), (213, .6), (320, .35)]
    xs = [plates[i][2].x for i in WRONG]; order_ = sorted(range(9), key=lambda k: xs[k]); when = {WRONG[k]: CLANK[n] for n, k in enumerate(order_)}; path_x = [xs[k] for k in order_]
    def magnet_at(f):
        lift = go(f, 86, 106, 'io'); turn = math.pi * go(f, 86, 106, 'io'); x = 0
        if f > 100: pts = [(104, path_x[0])] + list(zip(CLANK, path_x)) + [(178, 6.4)]; k = max(n for n, p in enumerate(pts) if p[0] <= max(f, 104)); a, b = pts[k], pts[min(k + 1, len(pts) - 1)]; x = lerp(a[1], b[1], go(f, a[0], b[0], 'io') if b[0] > a[0] else 0)
        x = lerp(6.4, x, go(f, 92, 106)); z = lerp(BEND + WIDE / 2, LEG + 5.6, lift) + 26 * go(f, 178, 198, 'in'); return Vector((x, 0, z)), Quaternion((0, 1, 0), turn)
    def pose(f):
        at, q = magnet_at(f); magnet.location = at; magnet.rotation_mode = 'QUATERNION'; magnet.rotation_quaternion = q; hide(magnet, f > 199)
        run = lerp(-PITCH * len(strip) + 1, far[-1] + 6, go(f, 8, 84, 'line'))
        for n, o in enumerate(strip): s = run + n * PITCH - 0; seen = 0 < s < far[-1] and f < 90; p, t = on(s); o.hide_render = not seen; o.location = p + Vector((0, -DEEP / 2 - .10, 0)); o.rotation_euler = (math.radians(90), -math.atan2(t.z, t.x), 0) if seen else (0, 0, 0); edge = min(1, s / .8, (far[-1] - s) / .8); o.scale = (max(.02, edge),) * 3
        for i, (o, bad, home) in enumerate(plates):
            born = go(f, 88 + i * .8, 96 + i * .8, 'back'); o.location = home; o.rotation_quaternion = Quaternion((1, 0, 0), 0); o.scale = (born + 1e-4,) * 3; hide(o, born <= 0 or (f > 199 and bad))
            if bad and f >= when[i]:
                k = go(f, when[i], when[i] + 5, 'fall'); goal = magnet.matrix_basis if False else None; place, spin = caught[i]; world = at + q @ place; turned = q @ spin; o.location = home.lerp(world, k); o.rotation_quaternion = Quaternion((1, 0, 0), 0).slerp(turned, k)
            if not bad: sink = go(f, 184, 196, 'in'); o.location.z -= 3 * sink
        for n, (o, x, r_, i) in enumerate(pair):
            land = 204 + r_ * 9; k = land - f; up = .10 * k * k if k > 0 else 0; s_ = 1 - .14 * math.exp(-max(0, -k) / 2.2) * math.cos(-k * 1.2) if k <= 0 else 1; o.location = (x - wide_ / 2 - 5.6, 2.0 - 3.4 * r_, up + 3.1 * (1 - r_)); o.scale = (1, 1, s_); o.hide_render = f < 190 or f > 292; bump = .5 * max(0, math.sin((f - 222) / 5)) * go(f, 222, 226) * (1 - go(f, 250, 256)) if i == 3 else 0; o.location.z += bump
        for o, at_, a, b in ((say[0], (-13.2, 1, 8.2), 12, 82), (say[1], (-13.2, 1, 5.4), 20, 84), (say[2], (-13.2, 1, 2.6), 28, 86), (say[3], (-14.6, 5, 10.6), 134, 184), (say[4], (-14.6, 5, 8.0), 160, 186), (say[5], (4.4, 1, 6.0), 216, 256), (say[6], (4.4, 1, 3.9), 222, 257), (say[7], (4.4, 1, 1.8), 228, 258), (say[8], (NOTE - 11.6, 0, 6.6), 270, 999), (say[9], (NOTE - 11.5, 0, 4.2), 280, 999), (say[10], (NOTE - 11.5, 0, 2.2), 288, 999)): k = go(f, a, a + 9, 'back') * (1 - go(f, b, b + 6, 'in')); o.location = at_; o.scale = (k + 1e-4,) * 3; hide(o, k <= 0)
        step.location = (-5.6, 2.2, 1.55 - 6 * (1 - go(f, 192, 203, 'out'))); step.hide_render = f < 190
        note.location = (NOTE + 7.4, 0, 5.75 - 14 * (1 - go(f, 258, 274, 'back'))); note.rotation_euler = (math.radians(87), 0, math.radians(-13 + 5 * go(f, 262, 330, 'line')))
        # The ball rides the inside of the bend like a half-pipe, sits on the magnet, then on the note.
        inner = WIDE / 2 + .66
        if f < 78: u = go(f, 14, 40, 'io') - .0; back = go(f, 44, 66, 'io'); s = lerp(1.2, far[-1] - 1.2, u) ; p, _ = on(s, -inner); p2, _ = on(lerp(far[-1] - 1.2, 1.2, back), -inner); q_ = p if f < 42 else p2; dot.item.location = at + q_; dot.item.scale = (1, 1, 1); hide(dot.item, f < 6)
        elif f < 200: dot.item.location = at + Vector((0, 0, (BEND + WIDE / 2 + .62) if f > 100 else lerp(6, BEND + WIDE / 2 + .62, go(f, 78, 100)))); dot.item.scale = (1, 1, 1); hide(dot.item, False)
        else: dot.hop(f, [(214, (5.0, -3.4, 0)), (230, (-5.2, -3.6, 0)), (276, (NOTE + 7.0, 0, 11.5)), (304, (NOTE + 7.0, -3.6, 0))], 1.4, 15, show=200)
        if f >= 304: grow = 1 + .75 * go(f, 319, 327, 'back') + .10 * math.exp(-max(0, f - 319) / 5) * math.sin(max(0, f - 319) * .8); r_z = dot.item.location.z; dot.item.scale = tuple(v * grow for v in dot.item.scale); dot.item.location.z = r_z * grow
        eaten = go(f, 309, 321, 'in'); note.location = Vector(note.location).lerp(Vector((NOTE + 7.0, -3.6, .8)), eaten); note.scale = (max(1e-4, 1 - eaten),) * 3; note.rotation_euler.y = 2.4 * eaten; note.hide_render = f > 320
        a, b, c, d, e = go(f, 0, 22, 'out'), go(f, 88, 108), go(f, 182, 202), go(f, 256, 274, 'io'), go(f, 341, 359, 'in'); sx, sz, sr = shake(f, hits, .12)
        eye = Vector((6.2, -2.6, 1.3)).lerp(Vector((-1.4 + .02 * f, -37.5, 7.4)), a); aim = Vector((6.2, 0, 1.3)).lerp(Vector((-.4, 0, 6.3)), a); focus = lerp(2.2, 37, a)
        eye = eye.lerp(Vector((-.2 + .02 * (f - 108), -45, 10.0)), b); aim = aim.lerp(Vector((-.2, 0, 6.0)), b); eye = eye.lerp(Vector((-.4, -37 + .02 * (f - 200), 7.0)), c); aim = aim.lerp(Vector((-.4, 0, 3.7)), c); eye = eye.lerp(Vector((NOTE + .6, -36, 7.0)), d); aim = aim.lerp(Vector((NOTE + .6, 0, 6.4)), d)
        ball = dot.item.location; eye = eye.lerp(Vector((ball.x, ball.y - 1.62, ball.z)), e); aim = aim.lerp(Vector(ball), go(f, 336, 350)); focus = (aim - eye).length
        camera.aim(eye + Vector((sx, 0, sz)), aim + Vector((sx * .4, 0, sz * .4)), sr, 48, focus=max(.4, focus))
    return pose
