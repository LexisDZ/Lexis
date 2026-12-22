"""The same app, the same first day. Two learners slip on different words, and from then on nothing they are given is the same."""
import math
from kit import *

LENGTH = 360
LANE, GAP = 6.9, 17.0
MOVES = [(78, 93), (147, 162), (213, 228)]                  # from one row to the next
FLAPS = [(12, '今天错在哪'), (84, '明天就怎么练'), (153, '新词，跟着换'), (219, '文章，跟着换'), (284, '同一个 App，两条路')]

def build():
    sky((1, .97, .94), .46); sun(2.9, (.35, .85, -1.0), 1.2); camera = Camera(36); blue, yellow = flat('#1B34FF'), flat('#FFB400'); ink, paper, red, mint = paint(INK, .5, .1), paint('#FFFFFF', .5, .1), paint(RED, .4, .3), paint(MINT, .3, .5, glow=.2)
    panel((40, 12), 5200, (0, -30, 30), (0, 10, 0))
    for side, color in ((-1, blue), (1, yellow)): slab(200, 420, .24, color, 0, at=(side * 100, 100, -.12)); slab(200, .4, 160, color, 0, at=(side * 100, 118, 79))
    ink_of, sides = (paper, ink), (-1, 1); rows = [n * GAP for n in range(4)]
    # Row one: what the review found, on both phones.
    phones = [handset(WORK / 'tex' / f'phone-review-{c}.png', 9.6)[0] for c in 'ab']; pale = paint('#FF8A6E', .4, .3); faults = [[sign('你', 2.3, paper, .35), sign('总把 evaluate', 1.0, paper, .2), sign('写成 evacuate', 1.0, pale, .2)], [sign('朋友', 2.3, ink, .35), sign('-tion 结尾的词', 1.0, ink, .2), sign('总想不起来', 1.0, red, .2)]]
    who = [sign('你', 2.0, paper, .3), sign('朋友', 2.0, ink, .3)]
    # Row two: the card each of them gets the next day, straight from the app, and the line on it that is only theirs.
    shell = paint('#FFFFFF', .5, .2); W1 = 5.4; cards = [rounded(W1, W1 * h / 1050, .42, .22, shell, screen(WORK / 'cap' / f'{name}.png', .97), .02) for name, h in (('answer-card', 2151), ('answer-b-card', 1869))]
    tips = [rounded(7.2, 7.2 * h / 918, .36, .26, shell, screen(WORK / 'cap' / f'{name}.png', .98), .02) for name, h in (('answer-tip', 207), ('answer-b-tip', 135))]; only = [sign('只给你', .95, paper, .2, align='CENTER'), sign('只给朋友', .95, ink, .2, align='CENTER')]
    # Row three: three new words each, one of them picked to work on the weak spot.
    picks = [[('robust', None), ('valid', '也有 val'), ('sparse', None)], [('inference', None), ('function', '也是 -tion'), ('coherent', None)]]; tiles = []
    for s, three in enumerate(picks):
        for n, (word, why) in enumerate(three):
            o = slab(5.8, 1.1, 1.75, mint if why else paper, .10, 4, name='tile'); t = words(word, 1.12, .04, face='main', material=ink, parent=o); t.rotation_euler = (math.radians(90), 0, 0); t.location = (0, -.57, -.36); tiles.append((o, s, n, sign(why, .85, ink_of[s], .2, align='LEFT') if why else None))
    # Row four: a line of the story each of them will read.
    lines = [[('They', 0), ('evaluate', 1), ('the', 0), ('bridge', 0)], [('and', 0), ('mitigate', 1), ('the', 0), ('damage.', 0)]], [[('One', 0), ('assumption', 1), ('led', 0)], [('to', 0), ('a', 0), ('better', 0), ('solution.', 1)]]; story = []
    for s, two in enumerate(lines):
        for n, line in enumerate(two):
            widths = [sum(advance(w, 1.32)) for w, _ in line]; total = sum(widths) + .5 * (len(line) - 1); x = -total / 2
            for (w, hot), width in zip(line, widths): story.append((sign(w, 1.32, (red if s else mint) if hot else ink_of[s], .55, .03, 'main'), s, n, x)); x += width + .5
    boards = []
    for n, (_, text) in enumerate(FLAPS): b = rounded(1.5 * (len(text) - .6 * text.count(' ') - .42 * sum(c.isascii() for c in text)) + 2.2, 2.5, .5, .22, paint('#FFFFFF', .5, .2, glow=.12), None, .02); t = words(text, 1.5, .03, material=ink, parent=b); t.location = (0, -.54, .125); boards.append(b)
    balls = [Dot(.56), Dot(.56)]; book = giant_book()
    def sunk(n, f):
        """A row that has been passed goes into the floor, and comes up again for the last look back."""
        begin = MOVES[n][0]; return -17 * go(f, begin, begin + 9, 'in') * (1 - go(f, 291 + 6 * (2 - n), 303 + 6 * (2 - n), 'back'))
    def pose(f):
        go_on = sum(go(f, a, b, 'io') for a, b in MOVES); y = go_on * GAP; high = go(f, 276, 298, 'io')
        for s, (o, side) in enumerate(zip(who, sides)): k = go(f, 92 + 3 * s, 100 + 3 * s, 'back') * (1 - go(f, 274, 280, 'in')); o.location = ((-13.9, 10.0)[s], y, 10.4); o.scale = (k + 1e-4,) * 3; hide(o, k <= 0)
        for s, (p, side) in enumerate(zip(phones, sides)):
            k = go(f, 20 + 5 * s, 34 + 5 * s, 'back'); p.location = (side * 11.4, 1.0, -10 + 10 * k + sunk(0, f)); p.rotation_euler = (0, 0, math.radians(-side * 9)); hide(p, f < 18)
            for n, o in enumerate(faults[s]): k = go(f, 30 + 5 * s + 7 * n, 39 + 5 * s + 7 * n, 'back'); o.location = (-8.4 if s == 0 else 1.3, .6, (4.6, 2.6, 1.0)[n] + sunk(0, f)); o.scale = (k + 1e-4,) * 3; hide(o, k <= 0)
            c = cards[s]; k = go(f, 92 + 5 * s, 104 + 5 * s, 'back'); c.location = (side * (LANE + .6), rows[1] + 1.4, 5.75 - 12 * (1 - k) - (0 if s == 0 else .6) + sunk(1, f)); c.rotation_euler = (math.radians(86), 0, math.radians(-side * 7)); c.hide_render = f < 90
            t = tips[s]; out = go(f, 110 + 6 * s, 122 + 6 * s, 'back'); t.location = Vector((side * (LANE + .6), rows[1] + .9, 7.0)).lerp(Vector((side * (LANE - .5), rows[1] - 2.6, 3.1)), out) + Vector((0, 0, sunk(1, f))); t.rotation_euler = (math.radians(86), 0, math.radians(-side * 5)); t.scale = (lerp(.62, 1, out),) * 3; t.hide_render = f < 109 + 6 * s
            k = go(f, 122 + 6 * s, 131 + 6 * s, 'back'); o = only[s]; o.location = (side * (LANE - .5), rows[1] - 2.7, .55 + sunk(1, f)); o.scale = (k + 1e-4,) * 3; hide(o, k <= 0)
        for o, s, n, why in tiles:
            land = 164 + n * 6 + s * 3; k = land - f; up = .11 * k * k if k > 0 else 0; z = .9 + (2 - n) * 1.8; press = .10 * math.exp(-(f - land) / 2.5) if f >= land else 0; order = {0: 2, 1: 1, 2: 0}[n]; o.location = (sides[s] * (LANE + .3) + (.35, -.25, .15)[n], rows[2], .9 + n * 1.8 + up - press + sunk(2, f)); o.rotation_euler = (0, 0, (.05, -.07, .04)[n] + .03 * max(0, k)); hide(o, f < land - 9)
            if why: k = go(f, 188 + 5 * s, 197 + 5 * s, 'back'); slide = -1.5 * go(f, 184 + 5 * s, 192 + 5 * s, 'back'); o.location.y += slide; why.location = (sides[s] * (LANE + .3) - 2.6, rows[2] - 1.6, 5.9 + sunk(2, f)); why.scale = (k + 1e-4,) * 3; hide(why, k <= 0)
        for i, (o, s, n, x) in enumerate(story): begin = 228 + (i if i < 8 else i - 8) * 3.2 + 3 * s; k = go(f, begin, begin + 9, 'back'); o.location = (sides[s] * 7.6 + x, rows[3], 3.9 - 2.2 * n); o.scale = (k + 1e-4,) * 3; hide(o, k <= 0)
        for n, b in enumerate(boards):
            at, end = FLAPS[n][0], FLAPS[n + 1][0] if n + 1 < len(FLAPS) else 1e9; turn = lerp(-95, 0, go(f, at, at + 10, 'back')) if f < end else lerp(0, 95, go(f, end, end + 6, 'in')); b.hide_render = not at <= f <= end + 6
            for c in b.children: c.hide_render = b.hide_render
            top = Vector((0, y - 1.0, 12.6)).lerp(Vector((0, rows[3] + 2, 12.0)), high); b.location = top - Vector((0, 0, 1.1 * (1 - math.cos(math.radians(turn))))); b.rotation_euler = (math.radians(90 + turn - 6 * (1 - high) - 22 * high), 0, 0); b.scale = (lerp(1, 2.1, high),) * 3
        for s, (d, side) in enumerate(zip(balls, sides)):
            late = 5 * s; inner = side * 1.9; stops = [(-9, (0, -1.6, 0)), (22 + late, (inner, -3.0, 0)), (42 + late, (side * 11.4, 1.0, 9.6)), (74 + late, (inner, 1.0, 0)), (90 + late, (inner, rows[1] - 3.5, 0)), (112 + late, (side * (LANE + .6), rows[1] + 1.4, 11.2 - 1.3 * s)), (144 + late, (inner, rows[1], 0)), (160 + late, (inner, rows[2] - 3.5, 0)), (190 + late, (side * (LANE + .3) - side * 1.6, rows[2], 5.42)), (210 + late, (inner, rows[2], 0)), (226 + late, (inner, rows[3] - 3.5, 0)), (252 + late, (inner * 1.2, rows[3] - 4.2, 0))]
            d.hop(f, stops, 1.3, 13, show=0)
        a = go(f, 0, 18, 'io'); eye = Vector((0, -3, 24)).lerp(Vector((0, y - 32.5 + .8 * go(f, 78, 93), 10.6)), a); aim = Vector((0, 0, 0)).lerp(Vector((0, y, 5.9)), a); eye = eye.lerp(Vector((0, -44, 46)), high); aim = aim.lerp(Vector((0, 30, 2.0)), high); eye.y += .003 * f
        slam = go(f, 342, 349, 'fall'); hide(book, f < 341); look = (aim - eye).normalized(); jump = .30 * math.exp(-(f - 349) / 2.5) * abs(math.sin((f - 349) * .8)) if f > 349 else 0; book.location = eye + look * 16.94 + Vector((0, 0, 0)); book.rotation_mode = 'QUATERNION'; book.rotation_quaternion = look.to_track_quat('Y', 'Z'); book.location += book.rotation_quaternion @ Vector((0, 0, 19 * (1 - slam) + jump))
        camera.aim(eye, aim, 0, 36, up=Vector((0, 1, 0)).lerp(Vector((0, 0, 1)), go(f, 0, 14)))
    return pose
