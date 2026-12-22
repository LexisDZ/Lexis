"""Used for real: an article written on the spot, and one touch on the word that stops you."""
from using import *
LENGTH, BEGIN = 225, 14
def build():
    wide, high = bpy.data.images.load(str(WORK / 'cap' / 'gloss.png')).size; GLOSS = high / wide
    def gloss_out(phone, X):
        card = rounded(7.6, 7.6 * GLOSS, .5, .22, paint('#FFFFFF', .5, .2), screen(WORK / 'cap' / 'gloss.png', .98), .02)
        def pose(f): x = go(f, BEGIN + 142, BEGIN + 158, 'back'); y = go(f, LENGTH - 16, LENGTH - 8, 'in'); card.location = Vector((X, -.8, place(.5, .82).z)).lerp(Vector((X - 8.6, -2.2, 2.9)), x); card.rotation_euler = (math.radians(88), 0, .12 * x); card.scale = (lerp(.86, 1, x),) * 3; card.hide_render = f < BEGIN + 142
        return pose
    return show(WORK, 'read', BEGIN, LENGTH, GREEN, 1, enter='whip', leave='whip', ink=PAPER, hot='#FFD23F', glare=.95,
        steps=[(20, 40, '想读\n什么？', .20, 0), (48, 72, '写个\n主题', .24, 0), (78, 106, 'AI 现写\n一篇', .37, 1), (112, 124, '用的是你\n在背的词', .34, 0), (150, 208, '不懂？\n点一下', .42, 1)],
        looks=[(0, .40, 24, 3.4, 0), (30, .22, 19.5, 3.6, .04), (76, .32, 18.5, 3.6, -.05), (112, .34, 20, 3.6, -.03), (134, .62, 18.5, 3.4, .05), (166, .60, 21.5, 4.2, .04), (212, .58, 21.5, 4.2, -.02)],
        dots=[(30, (1.6, 0)), (86, ('on', .30, .355)), (95, ('on', .55, .355)), (104, ('on', .78, .355)), (120, (1.2, 0))], extra=gloss_out)
