"""What comes later: not only English. One word, a friend, in six languages; the ball jumps from stage to stage, and wherever it lands the word stands up."""
import math
from kit import *

LENGTH = 300
WIDE = 13.0                                                  # room per stage
KOREAN = 'C:/Windows/Fonts/NanumGothic-Bold.ttf'             # Noto Sans SC has no Hangul; Nanum is under the OFL as well
LAND = [15, 60, 90, 120, 150, 195]                           # the ball touches down: every second beat, and a breath before the last one
STAGES = [('friend', '英语', YELLOW, INK, 'main', 4.1), ('友だち', '日语', RED, '#FFFFFF', 'main', 3.7), ('친구', '韩语', BLUE, PINK, KOREAN, 3.7), ('ami', '法语', PINK, RED, 'main', 5.4), ('amigo', '西班牙语', GREEN, YELLOW, 'main', 4.3), ('朋友', '粤语', INK, 'gold', 'main', 4.6)]
BACK, ALL = 222, 262                                         # the camera steps back; everything is in the picture

def build():
    sky((1, .98, .96), .44); sun(2.9, (.50, .74, -1.0), 1.4); camera = Camera(36); spots = [i * WIDE for i in range(6)]; middle = 2.5 * WIDE
    panel((90, 16), 9000, (middle, -34, 34), (middle, 0, 0)); signs, names = [], []
    for i, (text, tongue, wall, color, face, size) in enumerate(STAGES):
        width = WIDE if 0 < i < 5 else 400; stage = cove(wall, 13, 8, width, -160, 160); stage.location.x = spots[i] + (0 if 0 < i < 5 else (-1 if i == 0 else 1) * (400 - WIDE) / 2)
        stuff = paint('#FFC24A', .24, .6, .35, glow=.06) if color == 'gold' else paint(color, .34, .5); sign = letter(text, size, 1.25, .06, stuff, face=face, fat=.028 if face == 'main' else .05); signs.append(sign)
        name = words(tongue, 1.45, .02, material=flat(PAPER if wall in (RED, BLUE, GREEN, INK) else INK)); names.append(name)
    say = [(words(t, 1.75, .02, material=flat(m), align='LEFT'), a, b, at) for t, m, a, b, at in (('以后，', INK, 2, 46, (-5.6, -3.5)), ('不止英语。', RED, 8, 48, (-5.6, -5.6)))]
    even = [(words(t, s, .02, material=flat(m), align='LEFT'), a, b, at) for t, s, m, a, b, at in (('甚至，', 1.75, PAPER, 172, 194, (spots[5] - 5.4, -3.6)),)]
    sound = words('pang4 jau5', .95, .02, 0, 'SansBold', flat(YELLOW)); dot = Dot(.62); stops = [(LAND[i], (spots[i] + (.0 if i else 3.2), -2.0 if i else -2.3, 0)) for i in range(6)]
    def pose(f):
        for i, (sign, name) in enumerate(zip(signs, names)):
            k = f - LAND[i] - 1; up = go(k, 0, 9, 'back'); wave = f - 252 - i * 3; jump = 1.5 * math.sin(math.pi * wave / 12) if 0 < wave < 12 else 0; tilt = math.radians(-78) * (1 - go(k, 0, 8, 'spring' if k > 3 else 'out'))
            settle = 1 - .13 * math.exp(-(wave - 12) / 2.4) * math.cos((wave - 12) * 1.2) if wave >= 12 else 1; sign.location = (spots[i], 0, jump); sign.rotation_euler = (tilt * (1 if k < 12 else 0), 0, 0); grown = 1 + .26 * go(wave, 0, 12); sign.scale = (max(1e-3, up) * grown / math.sqrt(settle),) * 2 + (max(1e-3, up) * grown * settle,); sign.hide_render = k <= 0
            n = go(f, LAND[i] + 5 + (36 if i == 0 else 0), LAND[i] + 12 + (36 if i == 0 else 0), 'back'); far = go(f, BACK + 8, ALL); name.location = (spots[i], -4.3 - 1.6 * far, .012); n *= 1 + .55 * far; name.scale = (n + 1e-4, n + 1e-4, 1); name.hide_render = n <= 0
        for o, a, b, at in say + even: x = go(f, a, a + 7, 'back') * (1 - go(f, b, b + 4, 'in')); o.location = (*at, .012); o.scale = (x + 1e-4, x + 1e-4, 1); o.hide_render = x <= 0
        x = go(f, LAND[5] + 10, LAND[5] + 17, 'back'); x *= 1 - go(f, BACK, BACK + 14); sound.location = (spots[5], -5.6, .012); sound.scale = (x + 1e-4, x + 1e-4, 1); sound.hide_render = x <= 0
        dot.hop(f, stops + [(238, (spots[5] + 1.4, -2.0, 0)), (330, (spots[5] - 14, -4.0, 26))], 1.35, 17)
        x = spots[0] - .4
        for i in range(1, 6): x = lerp(x, spots[i], go(f, LAND[i] - 21, LAND[i] + 5))
        x += .010 * (f - 100); back = go(f, BACK, ALL); eye = Vector((x + 1.0, -17.2, 7.0)).lerp(Vector((middle, -77 + .03 * (f - ALL), 30)), back); aim = Vector((x, -1.0, 1.6)).lerp(Vector((middle, -1.0, .6)), back)
        sx, sz, sr = shake(f, [(at, .5) for at in LAND], .12); camera.aim(eye + Vector((sx, 0, sz)), aim + Vector((sx * .4, 0, sz * .4)), sr, 36)
    return pose
