"""The characters, as the acrylic stands people put on their desks: a print, a white rim, a clear rim, a clear base. Every second beat one springs up on a stage in her own colour and
calls out one English word; then the real app: eight sets of colours, one question answered in three tempers, a persona somebody writes; and all of them at once. Pictures: web/public/companions/LICENSE.md, CC BY-NC-SA 4.0."""
import json, math
from kit import *

LENGTH = 690
STEP, WIDE = 30, 12.4                                         # two beats each; room per stage
WHO = [('deepseek', '#2F6BFF', 'Rice!', '白饭！', YELLOW), ('claude', '#FF7A33', 'Precisely.', '正是。', PAPER), ('gpt', '#B9A9F0', 'Disclaimer.', '免责声明。', '#3B2F70'), ('qwen', '#5B4FE6', 'My treat!', '我请客！', '#FFD9F0'), ('kimi', '#3F8FD8', 'Encore!', '再来一遍！', WHITE), ('glm', '#FFC21F', 'Sold out!', '售罄！', '#1C1A16'), ('gemini', '#F45BD0', 'Extremely!', '极其！', '#FFF27A'), ('grok', '#9C1B36', 'Fact check!', '查证！', '#FFD25A')]
LAND = [2 + i * STEP for i in range(len(WHO))]
PHONE, SWAP = 242, 252                                        # the phone comes; its colours change
TALKS = [(330, 'deepseek', 0, ('吃得多，', '肚子圆。')), (390, 'gpt', 2, ('是动词，', '不代表总是。')), (435, 'grok', 7, ('又搞混？', '看好了！'))]      # one question, three of them
NOTE, SAVE, AGAIN, ALL = 480, 516, 528, 600                   # her words are written; kept; the same question once more; everybody
SHOT = ['claude', 'gpt', 'qwen', 'kimi', 'glm', 'gemini', 'grok', 'deepseek']
SCREENS = SHOT + [f'{who}-{state}' for _, who, _, _ in TALKS for state in ('ask-20', 'answer')] + ['note-old'] + [f'note-{i}' for i in range(10)] + ['note-end', 'changed-ask-20', 'changed-answer']

def clear(tint=(.93, .97, 1)):
    m = bpy.data.materials.new('acrylic'); m.use_nodes = True; n = m.node_tree.nodes['Principled BSDF']; n.inputs['Base Color'].default_value = (*tint, 1); n.inputs['Roughness'].default_value = .03; n.inputs['Transmission Weight'].default_value = 1; n.inputs['IOR'].default_value = 1.45; return m
def print_of(path):
    """The picture with its own edges: where nothing is printed there is nothing."""
    m = bpy.data.materials.new('print'); m.use_nodes = True; nodes, links = m.node_tree.nodes, m.node_tree.links; n = nodes['Principled BSDF']; t = nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(path)); t.interpolation = 'Cubic'; t.extension = 'CLIP'
    links.new(t.outputs['Color'], n.inputs['Base Color']); links.new(t.outputs['Alpha'], n.inputs['Alpha']); links.new(t.outputs['Color'], n.inputs['Emission Color']); n.inputs['Emission Strength'].default_value = .05; n.inputs['Roughness'].default_value = .34; n.inputs['Coat Weight'].default_value = .5; return m
def plate(points, thick, material, height, parent, y):
    c = bpy.data.curves.new('plate', 'CURVE'); c.dimensions, c.fill_mode, c.extrude, c.bevel_depth, c.bevel_resolution = '2D', 'BOTH', thick / 2, .012, 1; s = c.splines.new('POLY'); s.points.add(len(points) - 1); s.use_cyclic_u = True
    for p, (x, z) in zip(s.points, points): p.co = (x * height, z * height, 0, 1)
    c.materials.append(material); o = link(bpy.data.objects.new('plate', c), parent); o.rotation_euler = (math.radians(90), 0, 0); o.location = (0, y, 0); return o
def standee(name, height, found, acrylic, white, rim=None):
    """Stands on its base, faces -Y, turns up around its foot."""
    f, holder = found[name], empty('standee'); lift = height * .075; body = empty('body', holder); body.location = (0, 0, lift)
    plate(f['clear'], .16, acrylic, height, body, 0); plate(f['white'], .012, rim or white, height, body, -.105); w = f['wide'] * height
    mesh = bpy.data.meshes.new('print'); mesh.from_pydata([(-w / 2, -.13, 0), (w / 2, -.13, 0), (w / 2, -.13, height), (-w / 2, -.13, height)], [], [(0, 1, 2, 3)]); uv = mesh.uv_layers.new(); [setattr(uv.data[i], 'uv', at) for i, at in enumerate(((0, 0), (1, 0), (1, 1), (0, 1)))]; mesh.materials.append(print_of(WORK / 'cast' / f'{name}.png')); link(bpy.data.objects.new('print', mesh), body)
    foot = rounded(max(2.2, w * .82), height * .24, height * .11, .16, acrylic, None, .03, parent=holder, count=12); foot.location = (0, 0, .09); return holder

def build():
    bpy.context.scene.cycles.transparent_max_bounces = 12; bpy.context.scene.cycles.transmission_bounces = 6
    sky((1, .98, .96), .46); sun(2.5, (.50, .74, -1.0), 1.4); camera = Camera(36); spots = [i * WIDE for i in range(8)]; middle = 3.5 * WIDE; found = json.loads((WORK / 'cast' / 'standees.json').read_text()); acrylic, white = clear(), paint('#FFFFFF', .4, .2)
    panel((110, 16), 9000, (middle, -34, 34), (middle, 0, 0)); tall, small, calls, means = [], [], [], []
    for i, (who, wall, word, zh, ink) in enumerate(WHO):
        width = WIDE if 0 < i < 7 else 400; stage = cove(wall, 15, 8, width, -160, 160); stage.location.x = spots[i] + (0 if 0 < i < 7 else (-1 if i == 0 else 1) * (400 - WIDE) / 2)
        rim = {'gpt': paint('#7C6CC4', .4, .2), 'kimi': paint('#1D4A86', .4, .2), 'grok': paint('#E0B24A', .35, .4)}.get(who); tall.append(standee(who, 9.2, found, acrylic, white, rim)); small.append(standee(who + '-small', 4.3, found, acrylic, white, rim))
        call = letter(word, 1.95 if len(word) < 9 else 1.62, .7, .04, paint(ink, .3, .5, glow=.05)); calls.append(call); means.append(words(zh, 1.15, .02, material=flat(ink)))
    phone, panes = handset([WORK / 'castphone' / f'phone-cast-{name}.png' for name in SCREENS], 15.5, '#E9EAEE'); finger = Finger(.62, phone)
    speakers = [standee(who + '-talks', 6.4, found, acrylic, white, paint('#7C6CC4', .4, .2) if who == 'gpt' else None) for _, who, _, _ in TALKS] + [standee('deepseek-puffed', 6.4, found, acrylic, white)]
    board = rounded(18.6, 17.0, 1.0, .5, paint('#15161B', .34, .4), None, .06, name='board'); board.rotation_euler = (math.radians(90), 0, math.radians(5)); banner = rounded(78, 12.4, 2.0, .8, paint('#15161B', .34, .4), None, .08, name='banner'); banner.rotation_euler = (math.radians(90), 0, 0)
    bright = paint(WHITE, .3, .4, glow=.25); gold = paint(YELLOW, .3, .4, glow=.25); near = -8.35        # signs of the talks stand closer: the camera does too
    sayings = [(sign(t, z, m, .3, .02, align='LEFT'), a, b, at) for t, z, m, a, b, at in [('选谁，', 2.5, bright, SWAP + 2, 286, (-15.6, 8.6)), ('就换谁的主题。', 1.98, bright, SWAP + 12, 286, (-15.6, 5.4)), ('配色、图标、', 2.05, bright, 291, 323, (-15.6, 9.0)), ('手机桌面，', 2.05, bright, 299, 323, (-15.6, 6.3)), ('都跟着变。', 2.05, bright, 308, 323, (-15.6, 3.6))]
        + [(line, 1.72, bright, at + 3 + n * 13, (TALKS + [(NOTE,)])[i + 1][0] - 4, (near, 11.5 - 2.3 * n)) for i, (at, _, _, lines) in enumerate(TALKS) for n, line in enumerate(lines)]
        + [('人设，', 2.0, gold, NOTE + 2, AGAIN - 5, (near, 6.9)), ('你来写。', 2.0, gold, NOTE + 8, AGAIN - 5, (near, 4.2)), ('哼，', 1.72, bright, AGAIN + 2, 567, (near, 11.5)), ('才不是', 1.72, bright, AGAIN + 12, 567, (near + 3.3, 11.5)), ('特意教你的。', 1.55, bright, AGAIN + 21, 567, (near, 9.3)), ('改一句，', 1.9, gold, 571, ALL - 2, (near, 11.4)), ('换个人。', 1.9, gold, 580, ALL - 2, (near, 8.9))]]
    tiles = [(who, rounded(4.6, 4.6, 1.06, .42, paint('#1A1B20', .3, .5), picture(WORK / 'icons' / f'tile_{who}.png', .42, .10, .4), .05, 'tile')) for who in SHOT]      # the icon on the home screen, which changes with her
    last = sign('选一个，陪你背。', 5.8, paint(WHITE, .28, .5, glow=.3), .6, .04, align='CENTER'); fine = words('社区同人形象，非各公司官方。声音由 AI 合成，不模仿真人。\n图：ZipZipPipe、上善无形、CrossPet、lmy414，CC BY-NC-SA 4.0，非商用', 1.3, .02, 0, 'SansBold', flat('#D5D8E0'), line=.74); dot = Dot(.62)
    stops = [(LAND[i], (spots[i] - 3.6, -3.4, 0)) for i in range(8)]
    def up(o, k, high=0.0):
        """Springs up from lying on its face, and is as flat as paper before."""
        s = go(k, 0, 7, 'back'); o.scale = (max(1e-4, s),) * 3; hide(o, k < 0); o.rotation_euler = (math.radians(74) * (1 - go(k, 0, 14, 'spring')), 0, math.radians(high))
    def pose(f):
        for i in range(8):
            k = f - LAND[i] + 2; up(tall[i], k, -4); up(small[i], k - 9, 9); wave = f - ALL - 14 - i * 2; hop = lambda n: 1.7 * abs(math.sin(math.pi * n / 15)) if 0 < n < 60 else 0
            big = 1 + .46 * go(f, ALL, ALL + 18)
            for o in (tall[i], small[i]): o.scale = tuple(v * big for v in o.scale)
            tall[i].location = (spots[i] + 1.7, 1.2, hop(wave) if f > ALL else 0); small[i].location = (spots[i] - 2.6 - 1.2 * (big - 1), -1.6 - 2.4 * (big - 1), hop(wave + 7) if f > ALL else 0)
            s = go(f, LAND[i] + 3, LAND[i] + 9, 'back'); calls[i].scale = (max(1e-4, s),) * 3; calls[i].hide_render = s <= 0; calls[i].location = (spots[i] + .2, -4.7, 0); calls[i].rotation_euler = (math.radians(-12) * (1 - go(f, LAND[i] + 3, LAND[i] + 14, 'spring')), 0, 0)
            calls[i].location.y -= 3.2 * (big - 1) / .46; n = go(f, LAND[i] + 9, LAND[i] + 15, 'back') * (1 - go(f, PHONE - 4, PHONE + 4)); means[i].scale = (max(1e-4, n),) * 3; means[i].hide_render = n <= 0; means[i].location = (spots[i] + .2, -6.6, .012)
        come = go(f, PHONE, PHONE + 12, 'back'); leave = go(f, ALL - 1, ALL + 9, 'in'); turn = (f - SWAP) / 8.7; beats = [at for at, *_ in TALKS]; taps = [SAVE]
        kick = .05 * math.exp(-((turn % 1) * 8.7) / 2.2) if 0 <= turn < 8 else .035 * sum(math.exp(-(f - at) / 3) for at in (*beats, SAVE + 3, AGAIN) if f >= at)
        spin = sum(go(f, at - 11, at + 3) for at in (*beats, NOTE + 2)); steady = go(f, beats[0] - 10, beats[0] + 4)
        phone.location = (middle + 5.5, -15 + 6 * leave, 17 * (1 - come) + 40 * leave); phone.rotation_euler = (0, 0, math.radians(-14 + 8 * steady + (5 - 3 * steady) * math.sin(f / 17) + 130 * (1 - come) + 360 * spin)); phone.scale = (1 + kick,) * 3; hide(phone, not PHONE <= f < ALL + 9)
        half = [at - 4 for at in beats]                       # when the phone has its back to us
        if f < half[0]: name = SHOT[int(clamp(turn, 0, 7))]
        elif f < NOTE - 2: i = max(n for n, at in enumerate(half) if f >= at); name = f"{TALKS[i][1]}-{'answer' if f >= beats[i] + 2 else 'ask-20'}"
        elif f < SAVE + 3: name = 'note-old' if f < NOTE + 6 else f'note-{min(9, (f - NOTE - 6) // 3)}'
        else: name = 'note-end' if f < SAVE + 7 else 'changed-ask-20' if f < AGAIN else 'changed-answer'
        if PHONE <= f < ALL + 9:
            for pane, key in zip(panes, SCREENS): pane.hide_render = key != name
        k = 15.5 / 14.632; press = Vector(((275 / 390 - .5) * 6.6 * k, -.5, (7.316 + (.5 - (162 + 596 * 3) / 2484) * 2484 / 177.27) * k))
        finger.root.location = press; finger.root.rotation_euler = (math.radians(90), 0, 0); finger.at(f, taps)
        if not PHONE <= f < ALL: hide(finger.root, True)
        for n, o in enumerate(speakers):
            a, b = ((beats + [NOTE])[n] - 1, (beats + [NOTE])[n + 1] - 5) if n < 3 else (AGAIN - 1, ALL - 1); s = go(f, a, a + 7, 'back') * (1 - go(f, b, b + 4, 'in')); o.scale = (max(1e-4, s),) * 3; hide(o, s <= 0); bob = .34 * abs(math.sin(math.pi * (f - a) / 15)) if n != 3 else 0
            o.location = (middle - 4.6, -17.4, 1.0 - 5 * (1 - min(1, s)) + bob); o.rotation_euler = (0, 0, math.radians(7 + 2 * math.sin(f / 11)))
        for o, a, b, (x, z) in sayings: s = go(f, a, a + 7, 'back') * (1 - go(f, b, b + 4, 'in')); o.scale = (max(1e-4, s),) * 3; hide(o, s <= 0); o.location = (middle + x, -15.3 - (.6 if x > -12 else 0), z + (1.0 if x < -12 else 0)); o.rotation_euler = (0, 0, math.radians(5))
        s = go(f, SWAP - 6, SWAP + 2, 'back') * (1 - go(f, 321, 326, 'in'))
        for who, o in tiles: on = s > 0 and SHOT[int(clamp(turn, 0, 7))] == who; hide(o, not on); o.location = (middle - 2.2, -15.0, 3.9); o.rotation_euler = (math.radians(90), 0, math.radians(5)); o.scale = (max(1e-4, s) * (1 + 2.6 * kick),) * 3
        s = go(f, ALL + 13, ALL + 21, 'back'); last.scale = (max(1e-4, s),) * 3; hide(last, s <= 0); last.location = (middle, 3.0, 22.2); b = go(f, ALL + 6, ALL + 15, 'back'); banner.scale = (max(1e-4, b),) * 3; banner.hide_render = b <= 0; banner.location = (middle, 4.0, 22.9); c = go(f, PHONE + 5, PHONE + 13, 'back') * (1 - go(f, ALL - 2, ALL + 5, 'in')); board.scale = (max(1e-4, c),) * 3; board.hide_render = c <= 0; board.location = (middle - 8.0, -14.3, 8.2); n = go(f, ALL + 22, ALL + 30, 'out'); fine.scale = (max(1e-4, n),) * 3; fine.hide_render = n <= 0; fine.location = (middle, 2.9, 20.0); fine.rotation_euler = (math.radians(90), 0, 0)
        dot.hop(f, stops + [(PHONE + 8, (middle - .8, -18, 0)), (ALL - 12, (middle - .8, -18, 0)), (ALL + 15, (middle + 6.2, -8, 0)), (ALL + 45, (middle - 6.2, -8, 0)), (ALL + 75, (middle + 6.2, -8, 0)), (ALL + 105, (middle - 6.2, -8, 0))], 1.35, 17)
        x = spots[0] - .3
        for i in range(1, 8): x = lerp(x, spots[i], go(f, LAND[i] - 9, LAND[i] + 6, 'snap'))
        x += .010 * (f % STEP); one = go(f, PHONE - 6, PHONE + 12); far = go(f, ALL - 4, ALL + 22); close = go(f, TALKS[0][0] - 12, TALKS[0][0] + 5); down = go(f, NOTE - 8, NOTE + 5) * (1 - go(f, SAVE + 4, AGAIN))
        eye = Vector((x + 1.9, -25.6, 8.4)).lerp(Vector((middle - 3 + .01 * (f - PHONE), -46, 12.5)), one).lerp(Vector((middle + .75 + .004 * (f - 330), -35.4, 11.6 - 3.6 * down)), close).lerp(Vector((middle, -110 + .05 * (f - ALL), 23)), far); aim = Vector((x, -.6, 3.75)).lerp(Vector((middle - 3.4, -10, 7.3)), one).lerp(Vector((middle + .75, -15, 9.7 - 4.3 * down)), close).lerp(Vector((middle, -2, 11.2)), far)
        sx, sz, r = shake(f, [(at, .8) for at in LAND] + [(PHONE + 6, .6)] + [(at, .5) for at, *_ in TALKS] + [(AGAIN, .5), (ALL + 15, 1.6)], .16); camera.aim(eye + Vector((sx, 0, sz)), aim + Vector((sx * .4, 0, sz * .4)), r, 36)
    return pose
