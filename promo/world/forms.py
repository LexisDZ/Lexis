"""The second a is the same letter and never the same. What does not help is swapped for something else, until everyone has their own; then the wall comes apart."""
import math
from kit import *

LENGTH = 210
SAMPLES = 36
COLS, ROWS, CELL_W, CELL_H, DEEP = 13, 7, 3.3, 3.3, 1.9
FACES = ['main', 'SansBlack'] + ['C:/Windows/Fonts/' + n for n in ('georgiab.ttf', 'cambriab.ttf', 'ariblk.ttf', 'BOD_BLAR.TTF', 'COOPBL.TTF', 'ROCKEB.TTF', 'GOTHICB.TTF', 'seguibl.ttf', 'comicbd.ttf', 'courbd.ttf', 'trebucbd.ttf', 'impact.ttf', 'ARLRDBD.TTF', 'timesbd.ttf', 'verdanab.ttf')]
STUFF = ['chrome', 'gold', 'glass', 'porcelain', 'marble', 'jade', 'velvet', 'felt', 'clay', 'copper', 'lacquer', 'rubber', 'concrete', 'brass', 'walnut', 'black']

def build():
    sky('#FFF4E6', .16); camera = Camera(40, 4.0); wall = paint('#E9E4DA', .85, 0); plinth = paint('#DAD4C8', .8, 0); white = real('porcelain'); dark = paint(INK, .5, .1)
    panel((40, 6), 9000, (0, -20, 26), (0, 0, 0), (1, .95, .88)); panel((4, 26), 4200, (-34, -18, 6), (0, 0, 0), (1, .90, .78)); panel((4, 26), 2600, (34, -18, 2), (0, 0, 0), (.80, .88, 1)); panel((44, 16), 7000, (0, -62, 9), (0, 0, 0), (1, .96, .9))
    # A wall of niches, the middle one at the origin.
    thick = .22; W_, H_ = COLS * CELL_W, ROWS * CELL_H
    doors = [empty('left'), empty('right')]; SEAM = CELL_W / 2; which = lambda x: doors[int(x > SEAM + .01)]                 # the wall is two halves that can part
    for i in range(COLS + 1): x = (i - COLS / 2) * CELL_W; slab(thick, DEEP, H_ + thick, wall, .02, 2, parent=which(x), at=(x, DEEP / 2, 0))
    for a, b, door in ((-W_ / 2 - thick / 2, SEAM, doors[0]), (SEAM, W_ / 2 + thick / 2, doors[1])):
        for j in range(ROWS + 1): slab(b - a, DEEP, thick, wall, .02, 2, parent=door, at=((a + b) / 2, DEEP / 2, (j - ROWS / 2) * CELL_H))
        slab(b - a, .1, H_, plinth, 0, parent=door, at=((a + b) / 2, DEEP, 0))
    for side_, door in ((-1, doors[0]), (1, doors[1])): slab(110, .4, 90, wall, 0, parent=door, at=(SEAM + side_ * 55, DEEP + .3, 0))
    for side_, color in ((-1, '#2B3DFF'), (1, '#FFBE1C')): slab(120, .1, 60, plain(color), 0, at=(SEAM + side_ * 60, DEEP + 9, 26 - H_ / 2))
    slab(220, 80, 1, paint('#C9C2B4', .35, .2), 0, at=(0, -30, -H_ / 2 - .62)); foot = -CELL_H / 2 + thick / 2
    lamps = []
    for i in range(COLS):
        for j in range(ROWS):
            if (i * 7 + j * 3) % 4 == 0: d = bpy.data.lights.new('spot', 'AREA'); d.size, d.energy, d.color = .8, 26, (1, .86, .68); o = link(bpy.data.objects.new('spot', d)); o.location = ((i - COLS // 2) * CELL_W, .7, (j - ROWS // 2) * CELL_H + 1.35); o.parent = which(o.location.x)
    rng, others = random.Random(17), []
    for i in range(COLS):
        for j in range(ROWS):
            ci, cj = i - COLS // 2, j - ROWS // 2
            if ci == 0 and cj == 0: continue
            face = rng.choice(FACES)
            try: o = letter('a', 1, .30, .012, real(rng.choice(STUFF)), fat=0, face=face)
            except Exception: o = letter('a', 1, .30, .012, real(rng.choice(STUFF)), fat=0)
            zs = [v.co.z for v in o.data.vertices]; k = 2.05 / (max(zs) - min(zs)); xs = [v.co.x for v in o.data.vertices]; k = min(k, 2.5 / (max(xs) - min(xs))); o.data.transform(Matrix.Diagonal((k, k, k, 1))); o.parent = which(ci * CELL_W); others.append((o, ci, cj, rng.uniform(-.5, .5), rng.random()))
    hero = [letter('a', 3.9, .95, .05, real(kind)) for kind in ('lacquer', 'clay', 'gold')]; tries = [('多给一条提示', '没好转', 14, 36), ('换成动手拼写', '没好转', 50, 72), ('写进新文章', '好转了', 86, 108)]
    label = rounded(3.02, .62, .10, .06, paint('#FFFFFF', .5, .2), None, .012); tags = [(words(name, .27, .02, material=dark, align='LEFT'), words(mark, .27, .02, material=paint(RED if n < 2 else GREEN, .4, 0, glow=.3), align='RIGHT')) for n, (name, mark, _, _) in enumerate(tries)]
    side = [sign('没用？', .78, dark, .14, align='CENTER'), sign('Agent', .78, paint('#0BB896', .4, .3), .14, face='main', align='CENTER'), sign('自己换', .78, dark, .14, align='CENTER')]
    big = [sign('自进化', 4.5, paint('#00B893', .3, .5, glow=.22), .8), sign('每个人的，', 2.05, dark, .5), sign('都不一样。', 2.05, dark, .5)]
    for o in hero: o.parent = doors[0]
    dot = Dot(.34); ground_ = -H_ / 2 - .12
    def pose(f):
        shown = 0 if f < 48 else 1 if f < 84 else 2
        for n, o in enumerate(hero):
            on_ = [(0, 48), (48, 84), (84, 999)][n]; o.hide_render = n != shown; turn = 0
            for at in (48, 84): turn += math.pi * 2 * go(f, at - 7, at + 9, 'io')
            wobble = sum(.18 * math.exp(-(f - at) / 5) * math.sin((f - at) * 1.1) for at in (36, 72) if f >= at); hop = .35 * math.sin(math.pi * go(f, 41, 55, 'line')) + .35 * math.sin(math.pi * go(f, 77, 91, 'line')); o.location = (0, .55, foot + hop); o.rotation_euler = (0, wobble, turn); s = 1 if f > 1 else 1; o.scale = (s, s, s)
        for n, ((name, mark), (_, _, a, b)) in enumerate(zip(tags, tries)):
            end = [48, 84, 124][n]; k = go(f, a, a + 7, 'back') * (1 - go(f, end - 6, end, 'in')); m = go(f, b, b + 6, 'back') * (1 - go(f, end - 6, end, 'in'))
            for o, x, s in ((name, -1.38, k), (mark, 1.38, m)): o.location = (x, -.10, foot - thick - .64); o.rotation_euler = (math.radians(90), 0, 0); o.scale = (s + 1e-4,) * 3; o.hide_render = s <= 0
        k = go(f, 8, 16, 'back') * (1 - go(f, 118, 124, 'in')); label.location = (0, -.05, foot - thick - .53); label.rotation_euler = (math.radians(90), 0, 0); label.scale = (k + 1e-4,) * 3; label.hide_render = k <= 0
        for o, (cx, dz), a in zip(side, ((-CELL_W, .55), (CELL_W, 1.28), (CELL_W, .28)), (26, 40, 46)): k = go(f, a, a + 9, 'back') * (1 - go(f, 118, 124, 'in')); o.location = (cx, .5, foot + dz); o.scale = (k + 1e-4,) * 3; hide(o, k <= 0)
        for o, ci, cj, tilt, luck in others:
            near = abs(ci) + abs(cj); begin = (4 if abs(ci) > 2 or cj else 126) + (0 if near > 2 else 0) if not (cj == 0 and abs(ci) == 1) else 126; k = go(f, 122 + near * 3.2 + luck * 5, 134 + near * 3.2 + luck * 5, 'back'); o.location = (ci * CELL_W, .75, cj * CELL_H + foot); o.scale = (k + 1e-4,) * 3; o.rotation_euler = (0, 0, tilt + (1 - k) * 5 + .25 * math.sin(f * .05 + luck * 9)); o.hide_render = k <= 0
        for o, at_, a, b in ((big[0], (-13.4, -9, ground_), 142, 197), (big[1], (1.3, -9, ground_ + 2.45), 154, 198), (big[2], (1.3, -9, ground_), 160, 199)): k = go(f, a, a + 10, 'back') * (1 - go(f, b, b + 7, 'in')); o.location = at_; o.scale = (k + 1e-4,) * 3; hide(o, k <= 0)
        part = go(f, 191, 209, 'in'); doors[0].location.x, doors[1].location.x = -30 * part, 30 * part
        dot.hop(f, [(-20, (1.0, -.0, foot)), (47, (.55, .1, foot + 2.35)), (57, (1.05, 0, foot)), (83, (.55, .1, foot + 2.35)), (93, (1.05, 0, foot))], .55, 11, show=-9)
        if f > 122: dot.hop(f, [(172, (-2.2, -9, ground_ + 4.35)), (190, (SEAM, -11, ground_)), (209, (SEAM, 4, ground_ + 6))], 2.0, 14, show=150); dot.item.scale = tuple(v * 2.1 for v in dot.item.scale); dot.item.location.z += .34 * 1.1
        a, b, c = go(f, 1, 16, 'out'), go(f, 112, 156, 'io'), go(f, 190, 209, 'in'); eye = Vector((1.0, -.58, foot + .34)).lerp(Vector((.1, -11.0, .15)), a); aim = Vector((1.0, 0, foot + .34)).lerp(Vector((.1, 0, -.42)), a); eye = eye.lerp(Vector((-1.5 + .02 * f, -52, 6.5)), b); aim = aim.lerp(Vector((0, 0, -4.6)), b); eye = eye.lerp(Vector((SEAM, -17, 1.5)), c); aim = aim.lerp(Vector((SEAM, DEEP + 9, 1.5)), c)
        camera.aim(eye, aim, 0, lerp(40, 44, b), focus=(aim - eye).length)
    return pose
