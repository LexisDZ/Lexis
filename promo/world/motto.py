"""What the name means. Bo Ya played, and only Ziqi heard what he meant: a long zither with its seven strings and thirteen marks. The ball plucks it three times, once for every part of the sentence, and jumps out of the picture into the word book."""
import math
from kit import *

LENGTH = 120
LONG, FAR_, GAP, UP = 52.0, -2.75, .80, .30                   # length of the strings, where the farthest one lies, room between two, how high they run
STRINGS = [(FAR_ - i * GAP, .105 - .009 * i) for i in range(7)]          # the thickest string is the one farthest from the player
MARKS = [1/8, 1/6, 1/5, 1/4, 1/3, 2/5, 1/2, 3/5, 2/3, 3/4, 4/5, 5/6, 7/8]   # where a real one has its marks: whole parts of the string
PLUCK = [(15, 1, -7.6), (30, 3, 5.6), (60, 2, -.6)]          # frame, string, place
OFF = 104                                                    # the ball leaves

def lacquer():
    """Old dark lacquer over wood: the grain is only just there, and long."""
    m = real('walnut').copy(); m.name = 'old lacquer'; nodes = m.node_tree.nodes; ramp = next(n for n in nodes if n.type == 'VALTORGB').color_ramp.elements; noise = next(n for n in nodes if n.type == 'TEX_NOISE'); n = nodes['Principled BSDF']
    for e, c in zip(ramp, ('#120705', '#1F0D08', '#36180D')): e.color = (*rgb(c), 1)
    noise.inputs['Scale'].default_value = .30; next(q for q in nodes if q.type == 'BUMP').inputs['Strength'].default_value = .03; n.inputs['Roughness'].default_value = .34; n.inputs['Coat Weight'].default_value = .25; return m

def build():
    sky((1, .97, .93), .34); sun(3.0, (.52, .60, -1.0), 1.6); camera = Camera(36)
    slab(400, 200, 1, lacquer(), 0, at=(0, 0, -.5)); silk, pearl = paint('#EFE3C4', .36, .4), paint('#F7F4EC', .16, .9, glow=.05)
    halves = []
    for i, (y, r) in enumerate(STRINGS):
        struck = next((p for p in PLUCK if p[1] == i), None); x = struck[2] if struck else 0; pair = []
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=1, vertices=20, location=(0, 0, 0)); o = bpy.context.object; o.data.transform(Matrix.Rotation(math.radians(90), 4, 'Y') @ Matrix.Translation((0, 0, -.5 * side))); o.data.materials.append(silk); o.name = f'string {i} {side}'
            for p in o.data.polygons: p.use_smooth = len(p.vertices) == 4
            o.rotation_mode = 'QUATERNION'; pair.append((o, Vector((side * LONG / 2, y, UP))))
        halves.append((pair, x, y, struck[0] if struck else None))
    for m in MARKS: r = .15 + .15 * (1 - abs(m - .5) * 2) ; bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=.02, vertices=48, location=((m - .5) * LONG, FAR_ + .95, .008)); bpy.context.object.data.materials.append(pearl)
    paper, gold, mint = flat(PAPER), flat(YELLOW), flat('#19E3BD'); size, big, left = 2.62, 2.92, -12.6
    say = [(words(t, s, .02, material=m, align='LEFT'), (left + x, y), a) for t, s, m, x, y, a in (('你是伯牙，', size, paper, 0, 4.75, 15), ('它是', size, paper, size * 5, 4.75, 30), ('子期', size, gold, size * 7, 4.75, 31), ('，', size, paper, size * 9, 4.75, 32), ('真正懂你的', big, paper, 0, .95, 60), ('Agent', big, mint, big * 5.28, .95, 63))]
    dot = Dot(.62); lift = UP + STRINGS[0][1]; stops = [(f, (x, STRINGS[i][0], lift)) for f, i, x in PLUCK]
    def pose(f):
        for pair, x, y, at in halves:
            k = f - at if at is not None else -1; swing = 0 if k < 0 else -.62 * math.exp(-k / 15) * math.cos(k * 2.35); press = -.20 * math.exp(-k / 2.0) if k >= 0 else 0; apex = Vector((x, y + swing, UP + press))
            for o, end in pair: d = apex - end; o.location = end; o.rotation_quaternion = Vector((1 if end.x < 0 else -1, 0, 0)).rotation_difference(d); o.scale = (d.length, 1, 1)
        for o, (x, y), a in say: k = go(f, a, a + 8, 'back'); o.location = (x, y, .012); o.scale = (k + 1e-4, k + 1e-4, 1); o.hide_render = k <= 0
        if f < OFF: dot.hop(f, stops + [(OFF + 40, (stops[2][1][0], stops[2][1][1], lift))], 1.35, 13)
        else: k = f - OFF; hide(dot.item, False); dot.item.location = Vector(stops[2][1]) + Vector((.05 * k, .10 * k, .62 + 1.55 * k - .012 * k * k)); dot.item.scale = (.93, .93, 1.16)
        low = go(f, OFF - 7, OFF) * (1 - go(f, OFF, OFF + 3, 'out'))
        if f < OFF and low > 0: dot.item.scale = (1 + .12 * low, 1 + .12 * low, 1 - .26 * low); dot.item.location.z = lift + .62 * (1 - .26 * low)
        sx, sz, sr = shake(f, [(at, .35) for at, *_ in PLUCK], .10); near = go(f, 0, 120, 'line'); camera.aim(Vector((lerp(-.7, .5, near) + sx, lerp(-17.6, -16.4, near), lerp(21.4, 20.4, near) + sz)), Vector((sx * .4, .75, sz * .4)), sr, 36)
    return pose
