"""v is a funnel. Name a goal and the words pour in; the little door at the bottom only opens for the ones that fit."""
import math
from kit import *

LENGTH = 225
RAIN, SHUT = 24, 1000
OUT = [(120, 'hypothesis'), (135, 'robust'), (150, 'inference')]
NO = [(105, 'people', '太常见'), (127, 'evacuate', '太像 evaluate'), (142, 'xlqorn', '词典里没有')]
SOME = 'theory method sample metric dataset kernel vector gradient baseline variance matrix entropy tensor signal pattern feature corpus token layer domain prior latent sparse dense margin optimal scalar convex random linear median outlier cluster boost prune decode embed weight epoch batch noise score'.split()

def build():
    sky((1, .97, .90), .44); sun(3.4, (-.52, .92, -1.0), .9); cove(YELLOW, back=20, radius=10)
    camera = Camera(36); ink, card, red, blue = paint(INK, .30, .6), paint(PAPER, .5, .15), paint(RED, .4, .3), paint(BLUE, .4, .3); black = flat(INK)
    # A v made of two arms with a slot between them and a door in the slot.
    funnel = empty('funnel'); arms = []
    def arm(side):
        top, foot, wide, h, d = 4.7, .52, 2.0, 9.2, 2.6; pts = [(side * foot, 0), (side * (foot + wide), 0), (side * (top + wide), h), (side * top, h)]; verts = [(x, y, z) for y in (-d / 2, d / 2) for x, z in pts]
        faces = [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]; faces = faces if side > 0 else [f[::-1] for f in faces]
        mesh = bpy.data.meshes.new('arm'); mesh.from_pydata(verts, [], faces); mesh.update(); o = link(bpy.data.objects.new('arm', mesh)); mesh.materials.append(ink); return o
    arms = [arm(-1), arm(1)]; LIFT = 2.6
    for o in arms: o.location.z = LIFT
    gate = slab(1.2, 2.5, .2, red, .03, at=(0, 0, LIFT - .10)); front = slab(16, .1, 11, None, 0, at=(0, -1.42, LIFT + 5.4)); rear = slab(16, .1, 11, None, 0, at=(0, 1.42, LIFT + 5.4)); front.hide_render = rear.hide_render = True
    # The words: small thick tiles with the word printed on both faces.
    rng = random.Random(4); tiles = []
    for i in range(150):
        text = SOME[i % len(SOME)]; w = .42 + .235 * len(text); holder = slab(w, .34, .66, card, .05, 3, name='tile', at=(rng.uniform(-3.6, 3.6), rng.uniform(-.8, .8), LIFT + 13 + i * .62)); holder.rotation_euler = (rng.uniform(-.4, .4), rng.uniform(-3, 3), rng.uniform(-.3, .3))
        for side in (-1, 1): t = words(text, .46, .012, face='main', material=black, parent=holder); t.rotation_euler = (math.radians(90), 0, 0 if side < 0 else math.pi); t.location = (0, side * .172, -.13)
        tiles.append(holder)
    for a in arms: m = a.modifiers.new('b', 'BEVEL'); m.width, m.segments = .07, 4
    options = dict(mass=.4, friction=.35, bounce=.22, shape='BOX', drag=.02)
    def shaking(f):
        if f < 0: return 0.0
        return sum(.36 * math.exp(-(f - at) / 3.2) * math.sin((f - at) * 1.9) for at in (105, 120, 127, 135, 142, 150) if at <= f < at + 16)
    everything = arms + [gate, front, rear]; bases = [o.location.x for o in everything]
    def move(f):
        for o, x in zip(everything, bases): o.location.x = x + shaking(f - RAIN + RAIN)
    for o in everything: o.rotation_mode = 'XYZ'
    def keyed():
        for f in range(1, LENGTH + 3):
            move(f - 1)
            for o in everything: o.keyframe_insert('location', index=0, frame=f)
    keyed(); passive = {o: dict(friction=.3, bounce=.2, shape='MESH' if o in arms else 'BOX', moves=True) for o in everything}
    ground_plate = slab(80, 60, .5, None, 0, at=(0, 0, -.25)); ground_plate.hide_render = True; passive[ground_plate] = dict(friction=.7, shape='BOX')
    track = simulate({t: options for t in tiles}, passive, LENGTH, substeps=14)
    for o in everything: o.animation_data_clear()
    def plate(text, color, size=.95):
        w = .7 + .53 * len(text); o = slab(w, .5, 1.36, color, .09, 5, name='word'); t = words(text, size, .02, face='main', material=flat(PAPER)); t.parent = o; t.rotation_euler = (math.radians(90), 0, 0); t.location = (0, -.256, -.27); return o
    good = [plate(text, blue) for _, text in OUT]; bad = [plate(text, red) for _, text, _ in NO]; why = [sign(reason, 1.25, paint(RED, .4, .2), .22) for _, _, reason in NO]
    form = rounded(6.7, 6.7 * 1473 / 1050, .55, .3, paint('#E6E2D6', .5, .1), picture(WORK / 'cap' / 'add-card.png'), .03); form.rotation_euler = (math.radians(86), 0, math.radians(10)); touch = Finger(.40, form); touch.root.location = (0, -1.62, .16)
    say = [sign('AI 倒进来', 1.8, black, .3), sign('一堆词。', 1.8, black, .3), sign('手机只放行', 1.8, black, .3), sign('合适的。', 1.8, black, .3)]
    sheet = slab(60, .4, 40, plain('#F0E8DB'), 0); a = letter('a', 9.5, .5, .03, paint(RED, .4, .3), origin='box'); a.data.transform(Matrix.Translation((0, -.42, -sum(v.co.z for v in a.data.vertices) / len(a.data.vertices)))); bpy.data.objects.remove(a)
    dot = Dot(.62)
    hits = [(9, 1.1), (216, .5)] + [(at, .5) for at, _ in OUT] + [(at, .35) for at, _, _ in NO] + [(at + 12, .35) for at, _ in OUT]
    def pose(f):
        drop = f - 9; z = LIFT if drop >= 0 else LIFT + .11 * drop * drop; squash = 1 - .10 * math.exp(-drop / 2.4) * math.cos(drop * 1.2) if drop >= 0 else 1; sway = shaking(f)
        for o in arms: o.location = (sway, 0, z); o.scale = (2 - squash, 1, squash); o.rotation_euler = (0, 0, 0)
        opened = max([go(f, at - 3, at, 'out') * (1 - go(f, at + 5, at + 9)) for at, _ in OUT] + [0]); gate.location = (sway + 1.25 * opened, 0, z - .10)
        for i, o in enumerate(tiles):
            follow(o, track[o], f - RAIN + 0 if f >= RAIN else 0); hide(o, f < RAIN or o.location.z > 24 or (o.location.z < LIFT - .6 and abs(o.location.x) < 1.2))
        for i, ((at, _), o) in enumerate(zip(OUT, good)):
            k = f - at; hide(o, k < 0); fall = clamp(k / 12); x = lerp(0, [-6.2, 0, 6.2][i], go(k, 12, 26, 'out')); y = lerp(0, -5.6, go(k, 12, 26, 'out')); z = lerp(LIFT - .6, .70, fall * fall) + (1.3 * 4 * go(k, 12, 26, 'line') * (1 - go(k, 12, 26, 'line')) if k > 12 else 0); s = lerp(.32, 1, go(k, 1, 10, 'out')); o.location = (x, y, z); o.scale = (s, s, s * (1 - .16 * math.exp(-max(0, k - 26) / 2) * math.cos(max(0, k - 26)) if k >= 26 else 1)); o.rotation_euler = (0, lerp(0, 2 * math.pi, go(k, 12, 26)), lerp(0, [.16, 0, -.16][i], go(k, 12, 26)))
        for i, ((at, _, _), o, reason) in enumerate(zip(NO, bad, why)):
            k = f - at; side = -1; hide(o, k < 0 or k > 60); x = side * (3 + [.24, .33, .28][i] * k); y = -.5 - .05 * k; z = max(.7, LIFT + 9 + .62 * k - .036 * k * k); land = z <= .7; o.location = (x if not land else side * (3 + [.24, .33, .28][i] * 29), y, z); o.rotation_euler = (0, side * (.16 * min(k, 30)), 0) if k > 0 else (0, 0, 0); s = go(k, 0, 6, 'back'); o.scale = (s + 1e-4,) * 3
            p = go(k, 6, 13, 'back'); reason.location = (-15.4, 1, 10.2 - i * 1.75); reason.scale = (p + 1e-4,) * 3
        for o, at_, begin, end in ((say[0], (7.0, 2, 8.4), 40, 96), (say[1], (7.0, 2, 5.9), 48, 98), (say[2], (7.0, 2, 8.4), 112, 999), (say[3], (7.0, 2, 5.9), 122, 999)): k = go(f, begin, begin + 9, 'back') * (1 - go(f, end, end + 5, 'in')); o.location = at_; o.scale = (k + 1e-4,) * 3
        k = go(f, 10, 20, 'back') * (1 - go(f, 92, 100, 'in')); form.location = (-11.4, -1, 4.9); form.scale = (k + 1e-4,) * 3; hide(form, k <= 0); touch.at(f, [27], 9, 4)
        side_ = (2.55, -2.0, 0); dot.hop(f, [(34, (-7.2, -2.6, 0)), (52, (-3.6, -2.6, 0)), (72, (2.55, -2.0, 0))] + [(at, (1.55, -1.9, LIFT - .55)) if n % 2 == 0 else (at, side_) for n, at in enumerate((116, 126, 131, 141, 146, 156))], 1.1, 9, show=20)
        sx, sz, sr = shake(f, hits, .2); a = go(f, 0, 200, 'line'); low = go(f, 100, 150); slam = go(f, 208, 216, 'fall')
        eye = Vector((lerp(-3.0, 2.4, a), lerp(-34, -32, a), lerp(9.5, 6.0, low))); aim = Vector((lerp(-.9, .3, a), 0, lerp(7.2, 5.6, low)))
        hide(sheet, f < 206); look = (aim - eye).normalized(); sheet.location = eye + look * 9.5 + Vector((0, 0, 24 * (1 - slam))); sheet.rotation_mode = 'QUATERNION'; sheet.rotation_quaternion = look.to_track_quat('Y', 'Z'); camera.aim(eye + Vector((sx, 0, sz)), aim + Vector((sx * .5, 0, sz * .5)), sr, 36)
    return pose
