"""Two seconds before the characters: the red the last scene fell into turns out to be a button that says 别按, in a dark room with one light. The ball presses it."""
import math
from kit import *

LENGTH = 60
PRESS = 45                                                   # beat 3

def build():
    sky((.5, .56, .7), .03); ground('#101116'); panel((7, 7), 1500, (-5, -9, 17), (1.6, 0, 1)); panel((3, 12), 320, (17, 4, 9), (1.6, 0, 1), (1, .62, .5)); camera = Camera(37); at = 4.9
    base = rounded(6.4, 6.4, 3.19, 1.3, paint('#E9E6DF', .3, .5), None, .22, count=20); base.location = (at, 0, .65); ring = rounded(5.0, 5.0, 2.49, .5, paint('#1B1C20', .3, .6), None, .1, count=20); ring.location = (at, 0, 1.4)
    cap = rounded(4.2, 4.2, 2.09, 1.3, paint('#F01818', .16, 1, glow=.22), None, .42, count=20); warn = words('别按', 1.06, .02, 0, 'SansBlack', flat(WHITE), parent=cap); warn.location = (0, -.05, .665)
    calm = words('以上，很严肃。', 1.02, .02, 0, 'SerifBold', flat(PAPER), 'LEFT'); calm.location = (-7.4, -2.0, .012)
    shout = sign('不装了。', 2.4, paint(YELLOW, .3, .6, glow=.35), .7, .04, align='LEFT'); shout.location = (-7.5, -.4, 0); dot = Dot(.62)
    lamp = bpy.data.lights.new('alarm', 'POINT'); lamp.color, lamp.shadow_soft_size = (1, .08, .05), 1.4; red = link(bpy.data.objects.new('alarm', lamp)); red.location = (at, -5, 6)
    def pose(f):
        down = go(f, PRESS - 1, PRESS + 1, 'line') * (1 - .55 * go(f, PRESS + 4, PRESS + 10)); cap.location = (at, 0, 2.0 - .62 * down)
        x = go(f, 9, 17, 'out') * (1 - go(f, PRESS - 9, PRESS - 3, 'in')); calm.scale = (max(1e-4, x),) * 3; calm.hide_render = x <= .01
        s = go(f, PRESS - 2, PRESS + 6, 'back'); shout.scale = (max(1e-4, s),) * 3; hide(shout, s <= 0); shout.rotation_euler = (math.radians(-10) * (1 - go(f, PRESS, PRESS + 9, 'spring')), 0, math.radians(3))
        dot.hop(f, [(15, (at - 3.9, -1.0, 0)), (27, (at - 3.9, -1.0, 0)), (PRESS, (at, -.1, 2.65 - .62 * down)), (90, (at + 6, -6, 22))], 1.6, 15)
        lamp.energy = 2600 * (.35 + .65 * abs(math.sin((f - PRESS) / 5 * math.pi))) if f >= PRESS else 0
        sx, sz, r = shake(f, [(PRESS, 1.6)], .3); k = go(f, 0, 44, 'line'); out = go(f, 0, 15); eye = Vector((at, -1.28, 3.45)).lerp(Vector((1.6, -21.5 + 3.4 * k, 9.2 - 1.0 * k)), out); aim = Vector((at, -1.2, 2.0)).lerp(Vector((1.2, 0, 1.6)), out); camera.aim(eye + Vector((sx, 0, sz)), aim + Vector((sx * .4, 0, sz * .4)), r, 37)
    return pose
