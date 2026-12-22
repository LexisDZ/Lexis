"""A round of words is a train. What is nearly forgotten goes to the front, the model puts the new ones in order and says why, and then it leaves for days further and further apart."""
import math
from kit import *

LENGTH = 345
PITCH, SORT, EACH, LEAVE = 5.7, 62, 17, 236                  # between waggons; first move; frames per move; departure
CARS = {'gradient': ('贴合\n你的目标', 1), 'evacuate': ('太像 evaluate\n先放一放', 2), 'derive': ('快忘了\n先复习', 0), 'solution': ('专补\n你的弱点', 1), 'mitigate': ('昨天错了\n先复习', 0), 'validate': ('学过 valid\n顺手带上', 1), 'baseline': ('更常用\n先学', 1)}
WANT = ['derive', 'mitigate', 'gradient', 'baseline', 'validate', 'solution']
STOPS = [('明天', -31), ('4 天后', -48), ('9 天后', -72), ('21 天后', -106)]

def build():
    violet = '#5B2BF0'; sky((1, .98, 1), .46, violet); sun(2.7, (.45, .80, -1.0), 1.6); cove(violet, 44, 26, 900, -300, 260); panel((60, 14), 7000, (0, -30, 34), (0, 0, 0)); camera = Camera(36, 12.0)
    ink, white, yellow, mint, grey = paint(INK, .35, .5), paint('#FFFFFF', .4, .4), paint(YELLOW, .38, .5), paint(MINT, .3, .5, glow=.15), paint('#B9AEE8', .5, .3); steel = real('steel'); hot = paint(YELLOW, .4, .3, glow=.10)
    for y in (-.62, .62): slab(520, .16, .16, steel, .03, 3, at=(-150, y, .20))
    for i in range(200): slab(.55, 2.3, .12, paint('#3C1AB0', .8, 0), .02, 2, at=(60 - i * 2.0, 0, .06))
    def wheels(parent, xs):
        for x in xs:
            for y in (-.62, .62): bpy.ops.mesh.primitive_cylinder_add(radius=.46, depth=.22, vertices=40, location=(x, y, .74), rotation=(math.radians(90), 0, 0)); w = bpy.context.object; w.parent = parent; w.data.materials.append(ink); b = w.modifiers.new('b', 'BEVEL'); b.width, b.segments, b.limit_method = .04, 3, 'ANGLE'; b.harden_normals = True; [setattr(p, 'use_smooth', True) for p in w.data.polygons]
    cars, notes = {}, {}
    for word, (why, kind) in CARS.items():
        root = empty('car'); slab(4.9, 1.9, 2.0, (white, yellow, grey)[kind], .16, 6, parent=root, at=(0, 0, 2.05)); slab(5.4, .5, .22, ink, .05, 3, parent=root, at=(0, 0, .95)); wheels(root, (-1.55, 1.55)); size = min(1.12, 4.3 / sum(advance(word, 1))); t = words(word, size, .05, face='main', material=ink, parent=root); t.rotation_euler = (math.radians(90), 0, 0); t.location = (0, -.98, 2.05 - size * .33); cars[word] = root
        lines = why.split('\n'); wide = max(sum(.36 if c == ' ' else .58 if c.isascii() else 1 for c in line) for line in lines); note = empty('note'); plate = rounded(wide * .92 + 1.0, 2.75, .42, .16, white if kind != 2 else grey, None, .02, parent=note); plate.rotation_euler = (math.radians(90), 0, 0); plate.location = (0, 0, 1.4)
        for n, line in enumerate(lines): o = words(line, .92, .03, material=ink if n else paint('#4A1FD6', .5, .1), parent=note); o.rotation_euler = (math.radians(90), 0, 0); o.location = (0, -.10, 1.60 - n * 1.16)
        notes[word] = note
    engine = empty('engine'); slab(3.9, 2.0, 1.1, mint, .18, 6, parent=engine, at=(0, 0, 1.6)); slab(1.5, 1.9, 1.3, mint, .18, 6, parent=engine, at=(1.05, 0, 2.7)); slab(4.3, .5, .22, ink, .05, 3, parent=engine, at=(0, 0, .95)); wheels(engine, (-1.15, 1.15))
    bpy.ops.mesh.primitive_cylinder_add(radius=.30, depth=1.0, vertices=40, location=(-1.25, 0, 2.55)); pipe = bpy.context.object; pipe.parent = engine; pipe.data.materials.append(ink); dot = Dot(.62)
    boards = []
    for text, x in STOPS: post = empty('stop'); post.location = (x, 2.6, 0); slab(.30, .30, 5.0, white, .05, 3, parent=post, at=(0, 0, 2.5)); wide = sum(.36 if c == ' ' else .6 if c.isascii() else 1 for c in text) * 1.9 + 1.4; p = rounded(wide, 3.0, .5, .3, white, None, .03, parent=post); p.rotation_euler = (math.radians(90), 0, 0); p.location = (0, -.25, 5.9); t = words(text, 1.9, .04, material=ink, parent=post); t.rotation_euler = (math.radians(90), 0, 0); t.location = (0, -.45, 5.25); boards.append(post)
    big = [([('先背哪个？', white), ('后背哪个？', white)], 6, 54, 2.9), ([('快忘的，', white), ('排最前面。', white)], 74, 108, 2.5), ([('新词，', white), ('大模型来排。', hot)], 112, 176, 2.5), ([('背什么，什么顺序，', white), ('只为你规划。', hot)], 184, 238, 2.7), ([('哪天再见，', white), ('按记忆规律算。', hot)], 250, 326, 2.7)]
    signs = []
    for lines, a, b, size in big:
        for n, (text, m) in enumerate(lines): signs.append((sign(text, size, m, .35, .02, align='CENTER'), a + 6 * n, b, (12.6 if a > 240 else 11.4) - n * size * 1.28))
    # Where every waggon is after each move.
    row = list(CARS); states = [list(row)]; row.remove('evacuate'); states.append(list(row))
    for n, word in enumerate(WANT): row.remove(word); row.insert(n, word); states.append(list(row))
    head = -2.4 * PITCH; slot = lambda i, count=7: head + (i + .5) * PITCH
    moves = [('evacuate', SORT)] + [(w, SORT + EACH * (n + 1)) for n, w in enumerate(WANT)]; land = {w: at + 12 for w, at in moves}
    def pose(f):
        gone = f - LEAVE; ride = -(.5 * .042 * min(gone, 24) ** 2 + 1.0 * max(0, gone - 24)) if gone > 0 else 0; pull = .25 * math.exp(-max(0, gone) / 4) * math.sin(gone * .9) if gone > 0 else 0
        step = max([0] + [n + 1 for n, (_, at) in enumerate(moves) if f >= at])
        for n, (word, car) in enumerate(cars.items()):
            now, before = states[step], states[max(0, step - 1)]; at = moves[step - 1][1] if step else 0; mover = step and moves[step - 1][0] == word; k = go(f, at, at + (13 if mover else 11), 'io') if step else 1
            if word not in now: a = Vector((slot(before.index(word)), 0, 0)) if word in before else None; b = Vector((slot(6.35), -2.6, 0)); p = a.lerp(b, k) + Vector((0, 0, 5.0 * math.sin(math.pi * k))) if a else b
            else: a, b = slot(before.index(word)), slot(now.index(word)); p = Vector((lerp(a, b, k), (-3.0 if abs(a - b) > .1 else 0) * math.sin(math.pi * k) * bool(mover), (5.4 if abs(a - b) > .1 else 1.1) * math.sin(math.pi * k) * bool(mover)))
            drop = f - (8 + n * 4); p.z += .11 * drop * drop if drop < 0 else .5 * abs(math.sin(min(drop, 12) / 12 * math.pi)) * math.exp(-drop / 5)
            if word != 'evacuate': p.x += ride
            car.location = p; car.rotation_euler = (0, (.10 * math.sin(math.pi * k * 2) if mover else 0), .42 * k if word == 'evacuate' and step else 0); hide(car, f < 2 + n * 4 - 6 and p.z > 30)
            show = land[word] - 2; x = go(f, show, show + 9, 'back') * (1 - go(f, LEAVE - 6, LEAVE, 'in')); note = notes[word]; high = 3.35; note.location = (p.x, p.y - .2, p.z + high); note.scale = (x + 1e-4,) * 3; note.rotation_euler = (0, .05 * math.sin((f - show) * .5) * math.exp(-max(0, f - show) / 9), 0); hide(note, x <= 0)
        drop = f - 4; engine.location = (head - 2.7 + ride, 0, (.12 * drop * drop if drop < 0 else 0)); engine.rotation_euler = (0, pull * .10, 0)
        # The ball is the one who sorts: from waggon to waggon, then up to the engine.
        stops = [(26, (head - 1.65, 0, 3.35))] + [(at + 1, (slot(states[n].index(w)), 0, 3.08)) for n, (w, at) in enumerate(moves)] + [(SORT + EACH * 7 + 14, (slot(5), 0, 3.08)), (LEAVE - 18, (head - 1.65, 0, 3.35))]
        dot.hop(f, stops, 1.0, 12, show=10); dot.item.location.x += ride if f >= LEAVE - 18 else 0
        for post, (_, x) in zip(boards, STOPS): post.rotation_euler = (0, .10 * math.sin((ride - 20 - x) * .1) * math.exp(-abs(ride + head - x) / 12), 0)
        a, b, c = go(f, 50, 70, 'io'), go(f, 176, 196, 'io'), go(f, LEAVE, LEAVE + 26, 'io'); focus_x = slot(max(0, min(5.4, (f - SORT - 17) / EACH)))
        middle = lerp(lerp(slot(2.6), lerp(slot(1.6), focus_x, .82), a), slot(1.9), b); chase = head + 3 + ride * lerp(1.0, .985, c); cx = lerp(middle, chase, c); far = lerp(lerp(lerp(44, 33, a), 43, b), 40, c); up = lerp(lerp(6.6, 5.4, a), 6.4, b)
        last = go(f, 322, 343, 'in'); eye = Vector((cx + 2.0 * math.sin(f * .012), -far, 9.0 + .10 * far)); aim = Vector((cx, 0, up)); aim.z += 26 * last; eye.z += 5 * last
        for o, s, e, z in signs: x = go(f, s, s + 9, 'back') * (1 - go(f, e, e + 5, 'in')); o.location = (cx, 7.5, z); o.scale = (x + 1e-4,) * 3; hide(o, x <= 0)
        camera.aim(eye, aim, 0, 36, focus=(Vector((cx, 0, 3)) - eye).length)
    return pose
