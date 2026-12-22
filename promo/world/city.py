"""a is an article, and an article is also something to read. The words of a story stand up like a town; the ones being learnt tower over it."""
import math
from kit import *

LENGTH = 255
TEXT = 'Nobody can stop the river, but people can mitigate the damage. Every spring the river town prepares for high water. Engineers evaluate each bridge before the rain begins, because a small crack can grow in a single night. They derive the safe load from old records and from new measurements taken at dawn.'
TALL = {'derive': 118, 'evaluate': 142, 'mitigate': 172}
SIZE, LINE, WIDTH = 2.5, 3.0, 26

def build():
    sky((1, .98, .95), .40, seen=(.93, .86, .74)); lamp = sun(3.7, (.86, .42, -.62), .7); ground(PAPER, 500); camera = Camera(30)
    side, top, red = paint('#F7F2E8', .8, 0), flat(INK), paint(RED, .4, .3)
    # Set in lines, word by word.
    spacing = advance(''.join(sorted(set(TEXT.replace(' ', '')))), SIZE); widths = dict(zip(sorted(set(TEXT.replace(' ', ''))), spacing)); gap = SIZE * .30; lines, x = [[]], 0
    for word in TEXT.split():
        w = sum(widths[c] for c in word)
        if x + w > WIDTH: lines.append([]); x = 0
        lines[-1].append((word, x, w)); x += w + gap
    rng, blocks, top_y = random.Random(9), [], (len(lines) - 1) * LINE
    for row, line in enumerate(lines):
        for word, x, w in line:
            key = word.strip('.,'); o = meshed(words(word, SIZE, 1.0, .03, 'main', red if key in TALL else side, 'LEFT', fat=.02, smooth=5)); o.data.transform(Matrix.Translation((0, 0, .53))); o.location = (x - WIDTH / 2, top_y - row * LINE, 0)
            if key not in TALL:
                o.data.materials.append(top)
                for p in o.data.polygons: p.material_index = 1 if p.normal.z > .9 else 0
            centre = Vector((x - WIDTH / 2 + w / 2, top_y - row * LINE + .8, 0)); blocks.append((o, key, centre, .45 + rng.random() * .9))
    where = {key: c for _, key, c, _ in blocks if key in TALL}
    # The pun, printed on the empty page before the town grows.
    middle = Vector((0, 11, 0)); a = letter('a', 9.5, 1.0, .06, red, origin='box', stand=False); a.location = middle + Vector((0, 0, .5)); ink = flat(INK)
    pun = [words('a 是冠词，', 2.0, .02, material=ink, align='LEFT'), words('article。', 2.0, .02, face='main', material=ink, align='LEFT', fat=.02), words('article，', 2.0, .02, face='main', material=ink, align='LEFT', fat=.02), words('也是文章。', 2.0, .02, material=flat(RED), align='LEFT')]
    signs = [sign('你在背的词，', 2.3, red, .5), sign('长进故事里。', 2.3, red, .5)]
    gloss = rounded(7.4, 7.4 * 786 / 1122, .9, .3, paint('#DDDDE2', .5, .1), picture(WORK / 'cap' / 'gloss.png'), .03); tap = sign('点一下，就懂。', 1.45, ink, .3); touch = Finger(.75, color=INK)
    dot = Dot(.62)
    m = where['mitigate']; e = where['evaluate']; d = where['derive']; hits = [(t + 5, .5) for t in TALL.values()] + [(0, .5)]
    def pose(f):
        grow = lambda c: go(f, 72 + (c - middle).length * .55, 86 + (c - middle).length * .55, 'back')
        for o, key, c, h in blocks:
            g = grow(c); tall = go(f, TALL[key], TALL[key] + 9, 'back') if key in TALL else 0; o.scale = (1, 1, max(1e-3, h * g + 6.8 * tall)); o.hide_render = g <= 0
        p = 1 - go(f, 66, 76, 'in'); a.scale = (p + 1e-4,) * 3; a.hide_render = p <= 0; a.rotation_euler = (0, 0, .10 * math.sin(f * .12) * go(f, 0, 12))
        a.location = middle + Vector((-7.6 * go(f, 6, 18, 'io'), 0, .5))
        for o, at_, begin in ((pun[0], (-1.6, 14.2), 12), (pun[1], (-1.6, 11.6), 22), (pun[2], (-1.6, 9.0), 36), (pun[3], (-1.6, 6.4), 46)): k = go(f, begin, begin + 8, 'back') * p; o.location = (at_[0], at_[1], .012); o.scale = (k + 1e-4, k + 1e-4, 1); o.hide_render = k <= 0
        for o, at_, begin, end in ((signs[0], (d.x + .5, d.y + 8.2, 1.3), 98, 126), (signs[1], (e.x + 3.4, e.y + 7.6, 1.3), 129, 168)): k = go(f, begin, begin + 10, 'back') * (1 - go(f, end, end + 6, 'in')); o.location = at_; o.scale = (k + 1e-4,) * 3
        up = go(f, 184, 197, 'back'); gloss.location = (m.x + 8.2, m.y + 2.6, 6.2); gloss.rotation_euler = (math.radians(lerp(-40, 42, up)), 0, 0); gloss.scale = (up + 1e-4,) * 3; k = go(f, 200, 209, 'back'); tap.location = (m.x - 7.0, m.y + 4.6, 7.0); tap.scale = (k + 1e-4,) * 3
        roof = lambda c, t: .53 + .95 + 6.8 * go(f, t, t + 9, 'back') if f >= t else 1.0
        stops = [(88, (d.x + 1.5, d.y - 9.5, 0)), (103, (d.x + .5, d.y - 3.2, .9)), (TALL['derive'], (d.x, d.y, 1.0)), (TALL['evaluate'], (e.x, e.y, 1.0)), (158, (e.x + 1.2, e.y + 4.6, 1.0)), (TALL['mitigate'], (m.x - 1.6, m.y, 1.0))]; dot.hop(f, stops, 2.2, 15, show=80)
        for key, c in (('derive', d), ('evaluate', e), ('mitigate', m)):
            nxt = {'derive': TALL['evaluate'] - 15, 'evaluate': 145, 'mitigate': 999}[key]
            if TALL[key] <= f < nxt: dot.item.location.z += 6.8 * go(f, TALL[key], TALL[key] + 9, 'back')
        touch.root.location = (m.x + .6, m.y, 7.95); touch.at(f, [186], 8, 5)
        # Straight down at first; then the camera falls into the streets, runs up them, and stops at the last tower.
        a_, b, c_ = go(f, 0, 14, 'expo'), go(f, 74, 104, 'io'), go(f, 96, 190, 'io'); whip = go(f, 240, 254, 'in')
        high = Vector((0, 10.9, lerp(8.6, 21.5, a_))); top_ = go(f, 160, 192, 'io'); w1, w2 = go(f, 118, 146), go(f, 144, 172); track = lerp(lerp(d.x + 8.5, e.x + 8.5, w1), m.x, w2); see = lerp(lerp(d.x + 3.0, e.x + 2.5, w1), m.x + 1, w2); low = Vector((track, lerp(-11, m.y - 15, c_), lerp(5.4, 6.0, c_))).lerp(Vector((m.x + 1.6, m.y - 10.5, 21.5)), top_); eye = high.lerp(low, b); aim = Vector((0, 11, 0)).lerp(Vector((see, lerp(5, m.y + 4, c_), lerp(2.4, 3.6, c_))).lerp(Vector((m.x + 2.6, m.y + 1.6, 5.4)), top_), b)
        sx, sz, sr = shake(f, hits, .16); swing = whip * 2.3; d_ = aim - eye; aim = eye + Vector((d_.x * math.cos(swing) + d_.y * math.sin(swing), -d_.x * math.sin(swing) + d_.y * math.cos(swing), d_.z))
        up_axis = Vector((0, 1, 0)).lerp(Vector((0, 0, 1)), go(f, 78, 100)); camera.aim(eye + Vector((sx, 0, sz)), aim + Vector((sx * .4, 0, sz * .4)), sr + .10 * math.sin(math.pi * go(f, 96, 176, 'line')) * go(f, 96, 110), lerp(30, 24, b) + 8 * top_, up=up_axis)
    return pose
