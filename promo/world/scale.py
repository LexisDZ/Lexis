"""t is a balance, and it stands on ten papers. An idea goes on the scale before it goes into the app."""
import math
from kit import *

LENGTH = 360
SAMPLES = 36
BOOKS = [('Folse', '2006', 'TESOL Quarterly'), ('Kornell', '2009', 'Applied Cognitive Psychology'), ('Rowland', '2014', 'Psychological Bulletin'), ('Kim & Webb', '2022', 'Language Learning'), ('Nakata & Suzuki', '2019', 'Stud. Second Lang. Acquis.'), ('Yanagisawa, Webb & Uchihara', '2020', 'SSLA'), ('Pashler et al.', '2005', 'J. Exp. Psychol.: LMC'), ('Cepeda et al.', '2006', 'Psychological Bulletin'), ('Karpicke & Bauernschmidt', '2011', 'J. Exp. Psychol.: LMC'), ('Karpicke & Roediger', '2008', 'Science')]
CLOTH = ['7A1E22', '1F3A5F', '5B4326', '27503F', '8C4A2F', '2B2D42', 'B5462F', '4B5D4A', '6A2C4F', '16324F']
DROP = [16 + int(6.7 * i) for i in range(10)]

def build():
    sky('#FFE9CC', .07); camera = Camera(50, 3.2); foil, dark, white = paint('#EBC66E', .28, .3, .8, glow=.26), paint(INK, .5, .1), paint('#FFF8EC', .4, .3, glow=.42)
    slab(120, 60, 2, real('walnut'), .1, 4, at=(0, 6, -1)); wall = slab(160, .5, 70, paint('#17382E', .8, 0), 0, at=(0, 24, 20)); panel((14, 9), 5200, (-17, -9, 19), (3, 0, 7), (1, .87, .70)); panel((3, 16), 2300, (22, -6, 11), (4, 0, 8), (.70, .84, 1)); panel((26, 8), 1700, (0, -26, 15), (0, 0, 8), (1, .95, .88)); panel((9, 7), 1500, (-3, -30, 5), (5, 0, 5), (1, .93, .84)); panel((20, 14), 1600, (4, 16, 16), (0, 24, 12), (1, .84, .62))
    hang = slab(200, .1, 90, flat(RED), 0, at=(0, -24.3, -47.3)); hang.data.materials[0] = paint(RED, 1, 0, glow=.9)
    rng, books, z = random.Random(3), [], 0.0; X = 4.6
    for i, (who, year, journal) in enumerate(BOOKS):
        h, w, d = rng.uniform(.92, 1.24), rng.uniform(9.4, 10.6), rng.uniform(6.2, 7.0); root = empty('book'); cloth = real('cloth' + CLOTH[i]); cover = .10
        for zz in (cover / 2, h - cover / 2): slab(w, d, cover, cloth, .03, 3, parent=root, at=(0, 0, zz))
        slab(w, .14, h, cloth, .05, 4, parent=root, at=(0, -d / 2 + .05, h / 2)); slab(w - .34, d - .24, h - 2 * cover, real('pages'), 0, parent=root, at=(0, .08, h / 2))
        for x in (-w / 2 + .55, w / 2 - .55): slab(.05, .03, h * .82, foil, 0, parent=root, at=(x, -d / 2 - .025, h / 2))
        a = words(who, .50, .012, 0, 'SerifBlack', foil, 'LEFT', parent=root); bpy.context.view_layer.update(); b = words(f'{journal}  {year}', .34, .012, 0, 'SerifBold', foil, 'RIGHT', parent=root); bpy.context.view_layer.update(); room = w - 2.3 - a.dimensions.x; fits = room / b.dimensions.x; b.data.body = b.data.body if fits > .62 else year; b.data.size *= min(1, fits) if fits > .62 else 1
        for o, x, s in ((a, -w / 2 + .85, .50), (b, w / 2 - .85, .36)): o.rotation_euler = (math.radians(90), 0, 0); o.location = (x, -d / 2 - .028, h / 2 - s * .36)
        books.append((root, z, rng.uniform(-.075, .075), rng.uniform(-.35, .35))); z += h
    top = z; crown = 0; brass = real('brass')
    # The letter, its beam, and two pans on threads.
    holder = empty('t'); t = letter('t', 7.6, 1.1, .06, brass, fat=.01); crown = max(v.co.z for v in t.data.vertices); t.parent = holder; BAR = 3.98; beam = empty('beam', holder); beam.location = (0, 0, BAR); rod = slab(11.4, .30, .30, brass, .12, 6, parent=beam); knob = slab(.62, 1.5, .62, brass, .28, 14, parent=beam);
    for o in (rod, knob):                                    # at 4K the facets of a round edge would show
        o.modifiers[0].harden_normals = True
        for p in o.data.polygons: p.use_smooth = True
    pans = []
    for s in (-1, 1):
        pan = empty('pan'); bpy.ops.mesh.primitive_cylinder_add(radius=1.75, depth=.16, vertices=96); dish = bpy.context.object; dish.data.materials.append(brass); dish.parent = pan; dish.location = (0, 0, -3.0); m = dish.modifiers.new('b', 'BEVEL'); m.width, m.segments, m.limit_method = .06, 4, 'ANGLE'
        for k in range(3):
            a = math.radians(90 + 120 * k); foot = Vector((1.6 * math.cos(a), 1.6 * math.sin(a), -2.95)); bpy.ops.mesh.primitive_cylinder_add(radius=.022, depth=foot.length, vertices=8); w = bpy.context.object; w.data.materials.append(brass); w.parent = pan; w.location = foot / 2; w.rotation_mode = 'QUATERNION'; w.rotation_quaternion = foot.to_track_quat('Z', 'Y')
        pans.append((pan, s))
    def weight(lines, color, ink):
        root = empty('weight'); slab(2.45, 1.2, 1.5, color, .12, 5, parent=root, at=(0, 0, .75))
        for n, (text, size) in enumerate(lines): o = words(text, size, .02, material=ink, parent=root); o.rotation_euler = (math.radians(90), 0, 0); o.location = (0, -.612, .75 + (.30 if len(lines) > 1 else 0) - n * .62 - size * .36)
        return root
    red, blue = paint(RED, .3, .6), paint(BLUE, .3, .6); loads = [weight([('多练', .5), ('几遍', .5)], red, white), weight([('不加练', .56)], white, dark), weight([('隔 5 题', .46), ('49%', .56)], white, dark), weight([('隔 10 题', .46), ('64%', .56)], blue, white)]
    say = [sign(a, 1.18, white, .09, .012) for a in ('每条规则，', '底下都垫着论文。', '想法先上秤：', '加练？模拟 120 天，', '差不到 1%。不做。', '隔远一点，', '记得更多。采用。', '先查证，再动手。')]; source = words('Karpicke & Bauernschmidt, 2011　一周后测', .42, .01, 0, 'SerifBold', foil, 'LEFT'); source.rotation_euler = (math.radians(90), 0, 0); dot = Dot(.46)
    LOAD = [128, 138, 206, 216]; OFF = [184, 188, 999, 999]; hits = [(d_ + 5, .5) for d_ in DROP] + [(94, .9)] + [(l + 5, .2) for l in LOAD]
    def lean(f):
        """The beam answers late and swings a little, as a real one does."""
        def swing(at, goal, begin): k = f - at; return begin if k < 0 else goal + (begin - goal) * math.exp(-k / 13) * math.cos(k * .27)
        a = swing(LOAD[0] + 5, -.20, 0); a = swing(LOAD[1] + 5, .004, a) if f >= LOAD[1] + 5 else a; a = swing(OFF[0], .0, .004) if f >= OFF[0] else a; a = swing(LOAD[2] + 5, -.19, 0) if f >= LOAD[2] + 5 else a; return swing(LOAD[3] + 5, .17, -.17) if f >= LOAD[3] + 5 else a
    book = giant_book()
    def pose(f):
        drop = go(f, 12, 22, 'in'); hide(book, f > 23)
        for i, (o, z_, yaw, dx) in enumerate(books):
            k = DROP[i] + 5 - f; up = .11 * k * k if k > 0 else 0; press = sum(.035 * math.exp(-(f - DROP[j] - 5) / 2.5) for j in range(i + 1, 10) if f >= DROP[j] + 5); o.location = (X + dx, .06 * dx, z_ + up - press); o.rotation_euler = (.05 * min(1, max(0, k) / 6), 0, yaw + .02 * max(0, k)); hide(o, f < DROP[i] - 4)
        k = 94 - f; up = .10 * k * k if k > 0 else 0; holder.location = (X, 0, top + up); hide(holder, f < 80); tilt = lean(f); beam.rotation_euler = (0, tilt, 0); show = go(f, 100, 110, 'back')
        for (pan, s), n in zip(pans, (0, 1)):
            end = Vector((s * 5.45 * math.cos(tilt), 0, -s * 5.45 * math.sin(tilt))); pan.location = Vector((X, 0, top + up + BAR)) + end; pan.rotation_euler = (0, .10 * math.sin(f * .22 + n) * math.exp(-max(0, (f - 110)) / 60), 0); pan.scale = (show + 1e-4,) * 3; hide(pan, show <= 0)
        for n, o in enumerate(loads):
            pan = pans[n % 2][0]; k = LOAD[n] + 5 - f; z_ = .085 * k * k if k > 0 else 0; rest = pan.location + Vector((0, 0, -2.92)); o.location = rest + Vector((0, 0, z_)); o.rotation_euler = (0, 0, 0); hide(o, f < LOAD[n] - 6 or f > OFF[n] + 26)
            if f > OFF[n]: k = f - OFF[n]; way = -1 if n == 0 else 1; o.location = rest + Vector((way * .52 * k, -.12 * k, .34 * k - .028 * k * k)); o.rotation_euler = (.05 * k, way * .16 * k, 0)
        L = -11.6
        for o, z_, a, b in ((say[0], 6.4, 14, 82), (say[1], 4.6, 24, 84), (say[2], top + 5.4, 106, 142), (say[3], top + 5.4, 146, 198), (say[4], top + 3.6, 158, 200), (say[5], top + 5.4, 222, 278), (say[6], top + 3.6, 232, 280), (say[7], top - 1.6, 288, 999)): k = go(f, a, a + 9, 'back') * (1 - go(f, b, b + 6, 'in')); o.location = (L, 1, z_); o.scale = (k + 1e-4,) * 3; hide(o, k <= 0)
        k = go(f, 240, 249, 'back') * (1 - go(f, 278, 284, 'in')); source.location = (L + .05, .8, top + 2.7); source.scale = (k + 1e-4,) * 3; source.hide_render = k <= 0
        left = pans[0][0].location + Vector((0, 0, -2.92)); dot.hop(f, [(112, (X, 0, top + crown)), (170, (X, 0, top + crown)), (OFF[0], (left.x + 1.6, 0, left.z + .2)), (200, (X, 0, top + crown)), (300, (X, 0, top + crown)), (346, (X - 1.0, -7.0, -6))], 1.0, 13, show=100)
        a, b, c = go(f, 0, 86, 'io'), go(f, 82, 116, 'io'), go(f, 278, 302, 'io'); sx, sz, sr = shake(f, hits, .10); eye = Vector((-1.4, -37, lerp(5.6, 8.6, a))); aim = Vector((-.3, 0, lerp(4.6, 6.6, a))); eye = eye.lerp(Vector((-1.4 + .012 * (f - 116), -37, top + 3.4)), b); aim = aim.lerp(Vector((.1, 0, top + 2.0)), b); eye = eye.lerp(Vector((-2.2, -48, top + .2)), c); aim = aim.lerp(Vector((.1, 0, top - 1.2)), c); fall = go(f, 326, 359, 'in'); aim.z -= 46 * fall; eye.z -= 9 * fall
        look = (aim - eye).normalized(); book.location = eye + look * 23.52 + Vector((0, 0, -22 * drop)); book.rotation_mode = 'QUATERNION'; book.rotation_quaternion = look.to_track_quat('Y', 'Z')
        camera.aim(eye + Vector((sx, 0, sz)), aim + Vector((sx * .4, 0, sz * .4)), sr, 50, focus=lerp(23.2, (Vector((X, -3, aim.z)) - eye).length, go(f, 12, 24)))
    return pose
