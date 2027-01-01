"""Day eight again. The last e rolls home, the trapdoors open, and nothing falls. Then the word makes room: first for tongues.py, then for a name (name.py, the same stage from frame CUT on)."""
import math
from kit import *

LENGTH = CUT = 195                                            # the rest, 195 to 479, is name.py
LEAVE = 316                                                   # the camera leaves the name for the papers
WORD, SIZE, DEPTH = 'evaluate', 3.5, 1.05
OPEN = [66, 75, 84, 90, 96, 101, 105, 108]; ORDER = [5, 1, 3, 6, 0, 4, 2, 7]
AWAY, SLAM = 176, [196, 202, 208, 214, 217, 221, 224]        # Lexis, then the two small characters behind it
REFS = ['[1] Karpicke & Roediger, 2008, Science', '[2] Rowland, 2014, Psychological Bulletin', '[3] Cepeda et al., 2006, Psychological Bulletin', '[4] Kim & Webb, 2022, Language Learning', '[5] Pashler et al., 2005, J. Exp. Psychol.: LMC', '[6] Karpicke & Bauernschmidt, 2011, J. Exp. Psychol.: LMC', '[7] Nakata & Suzuki, 2019, Studies in Second Language Acquisition', '[8] Kornell, 2009, Applied Cognitive Psychology', '[9] Folse, 2006, TESOL Quarterly', '[10] Yanagisawa, Webb & Uchihara, 2020, Studies in Second Language Acquisition']

def build(): return stage(False)
def stage(named):
    sky((1, .95, .92), .40); sun(3.3, (.62, .80, -1.0), .9); camera = Camera(36); floor, inside, ink, paper = flat(RED), flat('#D92405'), flat(INK), flat(PAPER)
    panel((26, 8), 2600, (0, -14, 18), (0, 0, 2))
    step = advance(WORD, SIZE); gap = .16; width = sum(step) + gap * 7; x, xs = -width / 2, []
    for a in step: xs.append(x + a / 2); x += a + gap
    front, back, edge = -1.05, 1.05, .035; left, right = -width / 2 - .1, width / 2 + .1
    slab(400, 200, .24, floor, 0, at=(0, front - 100, -.12)); slab(400, 200, .24, floor, 0, at=(0, back + 100, -.12)); slab(200 + left, back - front, .24, floor, 0, at=(left - (200 + left) / 2, 0, -.12)); slab(200 - right, back - front, .24, floor, 0, at=(right + (200 - right) / 2, 0, -.12))
    bounds = [left] + [(xs[i] + step[i] / 2 + xs[i + 1] - step[i + 1] / 2) / 2 for i in range(7)] + [right]; doors = []
    for i in range(8):
        w = bounds[i + 1] - bounds[i] - 2 * edge; hinge = empty('hinge'); hinge.location = ((bounds[i] + bounds[i + 1]) / 2, back - edge, 0); d = back - front - 2 * edge; slab(w, d, .16, floor, .015, parent=hinge, at=(0, -d / 2, -.08)); doors.append(hinge)
        if i < 7: slab(.05, back - front, .5, inside, 0, at=(bounds[i + 1], 0, -.27))
    for y in (front - .03, back + .03): slab(right - left, .05, 9, inside, 0, at=(0, y, -4.6))
    for sx in (left, right): slab(.05, back - front, 9, inside, 0, at=(sx, 0, -4.6))
    slab(60, 40, .1, paint('#2A0803', 1, 0), 0, at=(0, 0, -9)); wall = cove(RED, 74, 44, 400, 29.9, 160); wall.location.z = .002
    look = [paint(YELLOW, .42, .3), paint(INK, .3, .6), paint(PAPER, .5, .15), paint(PINK, .45, .3), real('chrome'), paint('#FFD25A', .22, .6, .45), paint('#C98F3A', .24, .6, .5), paint(BLUE, .4, .4)]
    letters = [letter(c, SIZE, DEPTH, .055, m) for c, m in zip(WORD, look)]; last = letters[7]; zs = [v.co.z for v in last.data.vertices]; mid = (max(zs) + min(zs)) / 2; R = (max(zs) - min(zs)) / 2; last.data.transform(Matrix.Translation((0, 0, -mid)))
    size, y = 1.5, -4.2; days = [words(t, size, .02, material=m, align='LEFT') for t, m in (('第', ink), ('8', paper), ('天，', ink))]
    lines = [words(t, size, .02, material=m, align='LEFT') for t, m in (('它还在。', ink), ('评分，你来点。', ink), ('日期，手机来算。', ink), ('没有网，也能背。', paper))]
    # The name in the middle: Lexis, and its Chinese name behind it, half as big. The i comes without a dot.
    big, small = 6.0, 3.1; name = ['L', 'e', 'x', 'ı', 's']; white = paint(PAPER, .5, .15); MIDDLE = 1.55; run = advance('Lexis', big); nx, at_ = MIDDLE - (sum(run) + .2 * 5 + .75 + small * 2) / 2, []
    foremost = nx
    for a in run: at_.append((nx + a / 2, 0)); nx += a + .2
    at_ += [(nx + .75 + small * .5, -.2), (nx + .75 + small * 1.50, -.2)]
    logo = [letter(c, big, 1.35, .06, white, fat=.034) for c in name] + [letter(c, small, .95, .04, paint(YELLOW, .4, .4), fat=.03) for c in '子期']; i_top = max(v.co.z for v in logo[3].data.vertices)
    face = picture(WORK / 'icons' / 'tile_plain.png', 1, .12) if named else None; tile = rounded(4.7, 4.7, 1.08, .9, paint('#08080A', .7, 0), face, .06, 'tile') if named else None      # the app's icon stands beside its name
    if named: face.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0      # black stays black on a red floor
    tag = words('开源　github.com/LexisDZ/Lexis', .78, .02, material=paper)      # nothing else: the name, and where it lives
    dot = Dot(.52)
    CX = 60.0; credits = [words('参考文献', 1.0, .02, material=ink, align='LEFT')] + [words(t, .52, .02, 0, 'SerifBold', paper, 'LEFT') for t in REFS] + [words('研究支持的是做法的方向，具体数字由本项目设定。复盘和拆句的效果还没有真人数据。', .44, .02, 0, 'SansBold', ink, 'LEFT'), words('片中的学习记录、文章和 AI 回答是演示内容，界面取自真实软件。目前只有安卓版，AI 功能需自备模型 API。', .44, .02, 0, 'SansBold', ink, 'LEFT')]
    hits = [(37, .5)] + [(s + 1, .8) for s in SLAM] + ([(231, .7)] if named else [])
    def pose(f):
        roll = go(f, 10, 37, 'io'); rx = lerp(right + 13, xs[7], roll); lift_all = 0
        for i, o in enumerate(letters):
            op = OPEN[ORDER.index(i)]; k = f - op; hop = 1.0 * math.sin(math.pi * clamp(k / 13)) if 0 <= k < 13 else 0; settle = .10 * math.exp(-(k - 13) / 4) * math.sin((k - 13) * 1.0) if k >= 13 else 0; z = hop + settle; gone = f - AWAY - i * 1.2; fallz = -.06 * gone * gone if gone > 0 else 0; spin = .035 * max(0, gone) * (1 if i % 2 else -1)
            if i < 7: o.location = (xs[i], 0, z + fallz); o.rotation_euler = (spin, spin * .7, 0)
            else: jolt = .16 * math.exp(-max(0, f - 37) / 5) * math.sin(max(0, f - 37) * .9) if f > 37 else 0; o.location = (rx, 0, mid + z + fallz); o.rotation_euler = (spin, (rx - xs[7]) / R + jolt, 0)
            o.hide_render = fallz < -30
        shut = go(f, 188, 193, 'out')
        for i, h in enumerate(doors): op = OPEN[ORDER.index(i)]; h.rotation_euler = (math.radians(104) * go(f, op - 1, op + 4, 'fall') * (1 - shut), 0, 0)
        for n, (o, dx) in enumerate(zip(days, (-5.6, -3.98, -2.86))): k = go(f, 2 + n * 2, 9 + n * 2, 'back') * (1 - go(f, 114, 119, 'in')); o.location = (dx, y, .012); o.scale = (k + 1e-4, k + 1e-4, 1); o.hide_render = k <= 0
        for n, (o, dx, a, b) in enumerate(((lines[0], .25, 42, 114), (lines[1], -5.6, 120, 136), (lines[2], -5.6, 138, 154), (lines[3], -5.6, 156, 176))): k = go(f, a, a + 7, 'back') * (1 - go(f, b, b + 3, 'in')); o.location = (dx, y, .012); o.scale = (k + 1e-4, k + 1e-4, 1); o.hide_render = k <= 0
        for n, o in enumerate(logo):
            land = SLAM[n]; k = f - land; z = 0 if k >= 0 else .16 * k * k; s = 1 - .15 * math.exp(-k / 2.2) * math.cos(k * 1.25) if k >= 0 else 1.05; o.location = (*at_[n], z); o.scale = (1 / math.sqrt(s), 1 / math.sqrt(s), s); o.hide_render = f < land - 14 or not named
        if tile: k = f - 230; z = 0 if k >= 0 else .16 * k * k; s = 1 - .13 * math.exp(-k / 2.2) * math.cos(k * 1.25) if k >= 0 else 1.04; tile.location = (foremost - 3.35, -.1, 2.35 * s + z); tile.rotation_euler = (math.radians(90), 0, 0); tile.scale = (1 / math.sqrt(s), s, 1 / math.sqrt(s)); tile.hide_render = f < 216
        k = go(f, 244, 252, 'back'); tag.location = (MIDDLE - 1.6, -3.9, .012); tag.scale = (k + 1e-4, k + 1e-4, 1); tag.hide_render = k <= 0
        for n, o in enumerate(credits): o.location = (CX - 9.6, 5.2 - (0 if n == 0 else 1.55 + (n - 1) * .98 + (.5 if n > 10 else 0)), .012); o.hide_render = f < LEAVE + 2
        push = rx + 1.05 * R + .5
        if f < 34: dot.item.location = (push, -.2, .52); dot.item.scale = (1, 1, 1); hide(dot.item, f < 6)
        else: dot.hop(f, [(48, (xs[7] + .95, -2.55, 0)), (121, (4.2, -2.3, 0)), (139, (5.4, -2.3, 0)), (157, (6.0, -2.3, 0)), (182, (3.0, -2.6, 0)), (228, (at_[3][0], 0, i_top + .16)), (276, (at_[3][0], 0, i_top + .16)), (300, (at_[3][0], 0, i_top + .16))], 1.6, 14)
        if f >= LEAVE + 18:                               # it goes down the list, one paper at a time
            line = lambda n: Vector((CX - 10.55, 5.2 - 1.55 - n * .98 + .19, 0)); n = clamp((f - LEAVE - 29) / 7.5, 0, 9); i = min(8, int(n)); x = go(n - i, .25, 1); dot.item.location = line(i).lerp(line(i + 1), x) + Vector((.55 * math.sin(math.pi * x), 0, .30 + 1.2 * math.sin(math.pi * x))); dot.item.scale = (.56, .56, .56); hide(dot.item, f < LEAVE + 20)
        sx, sz, sr = shake(f, hits, .2); a, b, c = go(f, 0, 170, 'line'), go(f, 184, 214, 'io'), go(f, LEAVE, LEAVE + 18, 'io'); eye = Vector((lerp(1.6, -.8, a), lerp(-15.8, -14.6, a), lerp(9.0, 8.2, a))); aim = Vector((0, -1.7, .75)); eye = eye.lerp(Vector((-1.0 + .006 * (f - 214), -27.5, 14.5)), b); aim = aim.lerp(Vector((-1.0, -.6, 3.1)), b); eye = eye.lerp(Vector((CX + .6, -2.75, 29.4 - .006 * (f - LEAVE - 18))), c); aim = aim.lerp(Vector((CX + .6, -.75, 0)), c)
        camera.aim(eye + Vector((sx, 0, sz)), aim + Vector((sx * .4, 0, sz * .4)), sr, 36)
    return pose
