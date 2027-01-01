"""The whole idea in eleven seconds: not a word book but an agent. A hundred of the same ball spell its name, and then no two are the same."""
import math
from kit import *

LENGTH = 330
SAMPLES = 24
GLYPH = {'A': '01110 10001 10001 11111 10001 10001 10001', 'I': '111 010 010 010 010 010 111', 'G': '01110 10001 10000 10111 10001 10001 01110', 'E': '11111 10000 10000 11110 10000 10000 11111', 'N': '10001 11001 10101 10101 10011 10001 10001', 'T': '11111 00100 00100 00100 00100 00100 00100'}
GAP, HIT, GROW, WIDE = 1.5, 16, 174, 29                      # room per ball; the ball hits the page; they start to change; columns
R = .56

def matrix():
    """Where the balls stand: AI at the top right, AGENT below it."""
    out = []
    for text, top, right in (('AI', 0, WIDE), ('AGENT', 9, WIDE)):
        width = sum(len(GLYPH[c].split()[0]) + 1 for c in text) - 1; x = right - width
        for c in text:
            rows = GLYPH[c].split()
            for r, line in enumerate(rows):
                for k, bit in enumerate(line):
                    if bit == '1': out.append(((x + k - (WIDE - 1) / 2) * GAP, (7.5 - top - r) * GAP))
            x += len(rows[0]) + 1
    return out
def fuse(parts):
    """Several objects as one, with their own materials."""
    import bmesh
    bpy.context.view_layer.update(); dep = bpy.context.evaluated_depsgraph_get(); bm, stuff = bmesh.new(), []
    for o in parts:
        mesh = bpy.data.meshes.new_from_object(o.evaluated_get(dep)); mesh.transform(o.matrix_basis); m = o.data.materials[0]; stuff.append(m) if m not in stuff else None
        for p in mesh.polygons: p.material_index = stuff.index(m)
        bm.from_mesh(mesh)
    whole = bpy.data.meshes.new('form'); bm.to_mesh(whole); bm.free()
    for m in stuff: whole.materials.append(m)
    for o in parts: bpy.data.objects.remove(o)
    return link(bpy.data.objects.new('form', whole))
def ball(r, at, m, n=32, stretch=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=n, ring_count=n // 2, location=at); o = bpy.context.object; o.scale = stretch; o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    return o
def ring(r, t, at, m, turn=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=t, major_segments=40, minor_segments=14, location=at, rotation=turn); o = bpy.context.object; o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    return o
def cone(r, h, at, direction, m):
    bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r * .12, depth=h, vertices=20, location=at); o = bpy.context.object; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector(direction).to_track_quat('Z', 'Y'); o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = len(p.vertices) == 4
    return o
def disc(r, h, z, m, sides=48):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=sides, location=(0, 0, z)); o = bpy.context.object; o.data.materials.append(m); b = o.modifiers.new('b', 'BEVEL'); b.width, b.segments, b.limit_method = .05, 4, 'ANGLE'; b.harden_normals = True
    for p in o.data.polygons: p.use_smooth = True
    return o
def around(n):
    """n directions spread evenly over a sphere."""
    out = []
    for i in range(n): z = 1 - 2 * (i + .5) / n; a = i * 2.39996; s = math.sqrt(1 - z * z); out.append(Vector((s * math.cos(a), s * math.sin(a), z)))
    return out
def form(kind, a, b, c, rng):
    """One of the things a ball can grow into. Its foot is at z=0."""
    u = rng.random()
    if kind == 0: return [ball(.42, (0, 0, .56), a)] + [cone(.13, .34, Vector((0, 0, .56)) + d * .52, d, b) for d in around(16 + int(u * 8))]
    if kind == 1: return [disc(.60 - .10 * i, .24, .13 + .25 * i, (a, b, c)[i % 3]) for i in range(4)]
    if kind == 2: return [ball(.40, (0, 0, .58), a), ring(.62, .075, (0, 0, .58), b, (.5 + u * .5, .3, 0)), ring(.62, .055, (0, 0, .58), c, (-.6, -.5 * u, 0))]
    if kind == 3: return [ball(.27, (0, 0, .56), a)] + [ball(.215, (.42 * math.cos(t), .42 * math.sin(t), .50), b, 24) for t in (i * math.tau / 6 for i in range(6))] + [ball(.16, (0, 0, .92), c, 24)]
    if kind == 4: o = slab(.88, .88, .88, a, .16, 8, at=(0, 0, .5)); o.rotation_euler = (0, 0, u * 1.2); return [o] + [ball(.10, (x, y, .94), b, 16) for x, y in ((-.2, -.2), (.2, .2), (0, 0))]
    if kind == 5: bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=.64, location=(0, 0, .58)); o = bpy.context.object; o.data.materials.append(a); return [o]
    if kind == 6: return [ring(.40, .19, (0, 0, .20), a), ring(.33, .17, (0, 0, .47), b), ring(.24, .14, (0, 0, .71), c), ball(.15, (0, 0, .90), a, 24)]
    if kind == 7: return [ball(.34, (0, 0, .36), a, 32, (1, 1, 1.0)), ball(.27, (0, 0, .84), b, 32), ball(.17, (0, 0, 1.20), c, 24)]
    if kind == 8: return [disc(.19, .5, .25, a), ball(.56, (0, 0, .58), b, 40, (1, 1, .62))] + [ball(.085, Vector((0, 0, .60)) + Vector((d.x * .50, d.y * .50, abs(d.z) * .31 + .02)), c, 12) for d in around(14) if d.z > .1]
    if kind == 9: return [cone(.52, 1.15, (0, 0, .58), (0, 0, 1), a), ring(.40, .07, (0, 0, .34), b), ring(.24, .06, (0, 0, .70), c)]
    if kind == 10: return [ball(.30, (0, 0, .56), a)] + [o for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1)) for o in (ball(.17, Vector((0, 0, .56)) + Vector(d) * .45, b, 24),)]
    o = letter(rng.choice('aebgkmqrsy'), 1.35, .42, .05, a); zs = [v.co.z for v in o.data.vertices]; o.location = (0, 0, -min(zs)); return [o]

def build():
    paper = '#E6DFD2'; sky((1, .98, .96), .40, '#F3EBDD'); sun(2.45, (.55, .62, -1.0), 2.2); cove(paper, 150, 60, 900, -300, 300); camera = Camera(36, 9.0); panel((40, 16), 2600, (0, -30, 34), (0, 0, 0))
    ink, white, red, mint = paint(INK, .5, .1), paint('#FFFFFF', .55, .1), paint(RED, .4, .3), paint(MINT, .22, .8, glow=.30); print_ink, print_red, print_mint = flat(INK), flat(RED), flat('#00A98A')
    rng = random.Random(23); spots = matrix(); shades = [paint(c, .32, .5) for c in (RED, BLUE, YELLOW, PINK, GREEN, INK, '#FFFFFF', '#7A3BFF', '#FF7A1A', '#12B8E6')] + [real(k) for k in ('chrome', 'gold', 'jade', 'lacquer', 'porcelain', 'copper', 'walnut', 'marble')]
    order = sorted(range(len(spots)), key=lambda i: math.hypot(spots[i][0] * .8, spots[i][1])); hero = min(range(len(spots)), key=lambda i: math.hypot(spots[i][0] + 6.0, spots[i][1] + 8.5)); seed = min(range(len(spots)), key=lambda i: math.hypot(spots[i][0] - 1.5, spots[i][1] + 7.0))
    things = []; last = -1
    for i, (x, y) in enumerate(spots):
        one = ball(R, (0, 0, 0), mint, 36); kind = rng.choice([k for k in range(12) if k != last]); last = kind; a, b, c = rng.sample(shades, 3)
        if i == seed: grown = fuse([ball(.60, (0, 0, .60), red, 48)])          # the way into the next scene
        else: grown = fuse(form(kind, a, b, c, rng))
        near = math.hypot(x, y); things.append(dict(at=Vector((x, y, 0)), ball=one, grown=grown, fall=46 + 1.05 * near + rng.uniform(0, 9), turn=rng.uniform(0, 6.28), change=GROW + (x + 22) * .62 + rng.uniform(0, 7), size=rng.uniform(1.0, 1.18), beat=rng.random()))
    home = things[hero]['at']
    # The page everyone knows: the first word of every word book.
    page = empty('page'); sheet = slab(8.2, 10.6, .34, white, .05, 3, parent=page, at=(0, 0, .17)); grey = paint('#B9B4AA', .8, 0)
    for text, size, px, py, m, face, align in (('1', .62, -3.4, 2.75, grey, 'SerifBold', 'LEFT'), ('abandon', 1.36, -2.55, 2.55, ink, 'SerifBlack', 'LEFT'), ('v. 放弃', .74, -2.5, 1.35, ink, 'SerifBold', 'LEFT'), ('2   ability', .56, -3.4, -.2, grey, 'SerifBold', 'LEFT'), ('3   able', .56, -3.4, -1.15, grey, 'SerifBold', 'LEFT'), ('4   abnormal', .56, -3.4, -2.1, grey, 'SerifBold', 'LEFT'), ('5   aboard', .56, -3.4, -3.05, grey, 'SerifBold', 'LEFT'), ('第 1 页', .40, 3.4, -4.6, grey, 'SansBold', 'RIGHT')): o = words(text, size, .012, 0, face, m, align, parent=page); o.location = (px, py, .347)
    left = -(WIDE / 2) * GAP + .1; say = [([('别再', print_ink), ('从它背起。', print_red)], 23, 50, 1.6, (home.x + 1.5, home.y + .9)),
        ([('Lexis 子期', print_ink), ('会学你的', print_mint)], 74, 108, 4.5, (left, 6.6)), ([('选词　写文章', print_ink), ('拆长句　复盘', print_ink)], 113, 151, 3.9, (left, 6.7)), ([('跟着你的错，', print_ink), ('自己进化。', print_red)], 156, 216, 4.0, (left, 6.6)), ([('每个人的，', print_ink), ('都不一样。', print_red)], 252, 293, 4.4, (left, 6.6)), ([('先认识一下', print_ink), ('陪你背的她们。', print_red)], 296, 999, 3.7, (left, 6.7))]
    texts = []
    for lines, a, b, size, at in say:
        for n, (text, m) in enumerate(lines): o = words(text, size, .02, 0, 'SansBlack', m, 'LEFT'); texts.append((o, a + n * 5, b, (at[0], at[1] - n * size * 1.24, .012)))
    hits = [(HIT, 1.4)] + [(60, .25), (72, .25)]
    def pose(f):
        k = f - HIT; page.rotation_mode = 'XYZ'
        if k < 0: page.location = home + Vector((0, 0, 0)); page.rotation_euler = (0, 0, .10)
        else: page.location = home + Vector((-.50 * k, .16 * k, max(0, .62 * k - .021 * k * k))); page.rotation_euler = (.10 * k, -.17 * k, .10 + .07 * k)
        hide(page, k > 34)
        for n, t in enumerate(things):
            one, grown, at = t['ball'], t['grown'], t['at']; land = HIT if n == hero else t['fall']; k = f - land; z = 0
            if k < 0: z = .11 * k * k + (.9 * abs(k) if n == hero else 0); squash = 1.12
            else: bounce = (1.5 if n == hero else .8) * abs(math.sin(min(k, 18) / 18 * math.pi * 1.5)) * math.exp(-k / 7) if k < 18 else 0; z = bounce; squash = 1 - .34 * math.exp(-k / 2) * math.cos(k * 1.1)
            base = .34 if n == hero and k < 6 and f < HIT + 6 else 0
            # one jump for each thing it does for you, running across the field
            for m, start in enumerate((116, 126, 136, 146)):
                x = f - start - (at.x + 22) * .22
                if 0 < x < 11: z += 1.25 * math.sin(math.pi * x / 11); squash += .10 * math.sin(math.pi * x / 11)
            grow = f - t['change']; swell = 1 + .28 * go(f, t['change'] - 7, t['change'], 'in') + .06 * math.sin(f * 1.9 + n) * go(f, t['change'] - 7, t['change'])
            one.hide_render = grow >= 0 or z > 34; one.location = at + Vector((0, 0, base + z + R * squash * swell)); s = swell / math.sqrt(max(.3, squash)); one.scale = (s, s, squash * swell)
            grown.hide_render = grow < 0; x = go(grow, 0, 13, 'spring'); jump = 1.1 * math.sin(math.pi * clamp(grow / 13)); idle = .05 * math.sin(f * .16 + t['beat'] * 6.28); grown.location = at + Vector((0, 0, jump)); grown.scale = (t['size'] * lerp(.55, 1, x),) * 2 + (t['size'] * lerp(.55, 1, x) * (1 + idle),); grown.rotation_euler = (0, 0, t['turn'] + 5 * (1 - go(grow, 0, 20, 'out')) + .012 * f)
        for o, a, b, at in texts: x = go(f, a, a + 9, 'back') * (1 - go(f, b, b + 5, 'in')); o.location = at; o.scale = (x + 1e-4, x + 1e-4, 1); o.hide_render = x <= 0
        sx, sz, sr = shake(f, hits, .10)
        up, low, back_, end = go(f, 44, 78, 'io'), go(f, 184, 210, 'io'), go(f, 234, 257, 'io'), go(f, 306, 329, 'in')
        eye = Vector((home.x + lerp(-.2, 2.6, go(f, 18, 32)) + .012 * f, home.y - 7.6, 10.6)); aim = Vector((home.x + lerp(.2, 3.0, go(f, 18, 32)), home.y + .5, 0)); eye = eye.lerp(Vector((.012 * (f - 80), -27.5, 43.5)), up); aim = aim.lerp(Vector((0, .1, 0)), up)
        fly = go(f, 190, 254, 'line'); eye = eye.lerp(Vector((lerp(-17, 10, fly), -16.8, 3.0)), low * (1 - back_)); aim = aim.lerp(Vector((lerp(-10, 17, fly), -4.0, .6)), low * (1 - back_))
        goal = things[seed]['at'] + Vector((0, 0, .62)); eye = eye.lerp(goal + Vector((0, -.62, .58)), end); aim = aim.lerp(goal, go(f, 300, 318)); focus = (aim - eye).length * lerp(1, .82, low * (1 - back_))
        camera.aim(eye + Vector((sx, 0, sz)), aim + Vector((sx * .4, 0, sz * .4)), sr, 36, focus=max(.3, focus))
    return pose
