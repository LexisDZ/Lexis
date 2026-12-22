"""Used for real: bring your own model. Its name, a key, and it goes to work."""
from using import *
LENGTH, BEGIN = 225, 14
NAMES = ['DeepSeek', 'OpenAI', 'Claude', 'Gemini', '其他兼容接口']
def build():
    skins = [paint(c, .4, .3) for c in (BLUE, '#FFFFFF', INK, '#FFFFFF', INK)]; inks = [paint(c, .5, .1) for c in ('#FFFFFF', INK, '#FFFFFF', INK, '#FFFFFF')]
    def makers(phone, X):
        blocks = []
        for n, name in enumerate(NAMES): wide = 5.4 if n < 4 else 7.4; o = slab(wide, 1.0, 1.5, skins[n], .1, 4, name='maker'); t = words(name, 1.0 if n < 4 else .92, .04, face='main' if n < 4 else 'SansBlack', material=inks[n], parent=o); t.rotation_euler = (math.radians(90), 0, 0); t.location = (0, -.52, -.32); blocks.append(o)
        def pose(f):
            for n, o in enumerate(blocks): a = 158 + n * 5; k = f - a - 9; z = .75 + 1.5 * n + (.11 * k * k if k < 0 else .35 * abs(math.sin(min(k, 10) / 10 * math.pi)) * math.exp(-k / 4)); away = go(f, LENGTH - 18 + n, LENGTH - 8 + n * .5, 'in'); o.location = (X + 8.6 + (.3, -.25, .2, -.2, .1)[n], -1.0, z - 18 * away); o.rotation_euler = (0, 0, (.05, -.06, .04, -.04, .03)[n]); hide(o, f < a - 6 or away >= 1)
        return pose
    return show(WORK, 'api', BEGIN, LENGTH, '#FF7A1A', -1, enter='whip', leave='sink', hot='#FFFFFF', glare=.74,
        steps=[(16, 44, '打开\nAI 设置', .20, 0), (50, 68, '选一家\n大模型', .27, 0), (72, 98, '填上\n模型名', .39, 0), (102, 130, '填你的\nAPI 密钥', .50, 1), (134, 154, '点连接', .59, 0), (158, 205, '它就开工', .17, 1)],
        looks=[(0, .40, 25, 3.4, 0), (24, .24, 20.5, 3.6, .04), (50, .34, 19, 3.6, -.04), (84, .40, 17.5, 3.5, .04), (112, .50, 17.5, 3.5, .04), (142, .52, 18.5, 3.5, -.03), (172, .55, 27, 5.4, .04), (206, .55, 28, 5.4, .02)],
        dots=[(26, (1.5, 0)), (138, ('on', .3, .58)), (147, ('on', .7, .58)), (162, (1.2, 0)), (190, (-1.0, 0))], extra=makers)
