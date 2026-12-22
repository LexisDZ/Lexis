"""Used for real: say what it is for, and the words walk out of the phone."""
from using import *
LENGTH, BEGIN = 210, 22
WORDS = ['neural', 'gradient', 'baseline', 'sparse', 'inference', 'variance']                       # what the app added in the recording
def build():
    red, black, paper = paint(BLUE, .4, .3), paint(INK, .4, .2), paint('#FFFFFF', .5, .1)
    def words_out(phone, X):
        tiles = []
        for n, word in enumerate(WORDS): o = slab(5.0, .9, 1.42, red if n % 2 == 0 else black, .1, 4, name='tile'); t = words(word, .96, .04, face='main', material=paper, parent=o); t.rotation_euler = (math.radians(90), 0, 0); t.location = (0, -.47, -.30); tiles.append(o)
        def pose(f):
            for n, o in enumerate(tiles):
                a = BEGIN + 120 + n * 4; x = go(f, a, a + 13, 'out'); home = Vector((X + 7.4 + 5.4 * (n % 2), -1.2 - .3 * (n % 2), .75 + 1.5 * (n // 2))); start = Vector((X, -.8, place(.5, .13).z)); p = start.lerp(home, x); p.z += 3.4 * math.sin(math.pi * x) * (1 - .3 * n / 6); away = go(f, LENGTH - 20 + n, LENGTH - 9 + n * .5, 'in'); p.z -= 17 * away
                o.location = p; o.rotation_euler = (0, (1 - x) * 3.2 * (1 if n % 2 else -1), (.06, -.05)[n % 2]); o.scale = (min(1, .15 + 1.1 * x),) * 3; hide(o, f < a or away >= 1)
        return pose
    return show(WORK, 'pick', BEGIN, LENGTH, '#F0E8DB', -1, enter='drop', leave='sink', hot=BLUE, glare=.66,
        steps=[(26, 44, '添加\n新词', .16, 0), (54, 88, '想学什么\n就写什么', .36, 0), (92, 110, '点选词', .52, 0), (113, 138, 'AI 来选\n手机来筛', .52, 1), (150, 188, '直接开始背', .14, 1)],
        looks=[(0, .45, 27, 3.4, 0), (34, .20, 21, 3.6, -.04), (58, .37, 18.5, 3.6, .05), (96, .50, 18.5, 3.6, .05), (128, .52, 20, 3.6, -.04), (150, .55, 27, 5.6, .05), (190, .55, 28, 5.6, .02)],
        dots=[(40, (1.5, 0)), (108, ('on', .30, .53)), (118, ('on', .55, .53)), (128, ('on', .78, .53)), (138, ('on', .5, .53)), (156, (1.2, 0))], extra=words_out)
