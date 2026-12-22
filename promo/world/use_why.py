"""Used for real: behind every card is the reason it is there now, written by the model."""
from using import *
LENGTH, BEGIN = 180, 18
def build():
    wide, high = bpy.data.images.load(str(WORK / 'cap' / 'reason.png')).size
    def reason_out(phone, X):
        card = rounded(7.7, 7.7 * high / wide, .42, .22, paint('#F6F7FB', .5, .2), screen(WORK / 'cap' / 'reason.png', .99), .02)
        def pose(f): x = go(f, 98, 114, 'back'); card.location = Vector((X, -.8, place(.5, .57).z)).lerp(Vector((X - 8.9, -2.2, place(.5, .735).z)), x); card.rotation_euler = (math.radians(88), 0, .10 * x); card.scale = (lerp(.80, 1, x),) * 3; card.hide_render = f < 98
        return pose
    return show(WORK, 'why', BEGIN, LENGTH, '#5B2BF0', 1, enter='rise', leave='whip', ink='#FFFFFF', hot='#FFD23F', glare=.92,
        steps=[(24, 46, '背到一个\n新词', .24, 0), (54, 78, '为什么\n先背它？', .30, 0), (102, 136, '大模型\n写明理由', .37, 1), (141, 168, '不满意？\n让它重选', .37, 0)],
        looks=[(0, .50, 27, 3.4, 0), (38, .36, 20, 3.6, -.04), (68, .44, 19.5, 3.6, .04), (104, .57, 20.5, 4.5, -.03), (146, .57, 20.5, 4.5, .03), (178, .57, 21, 4.5, .02)],
        dots=[(30, (1.6, 0)), (106, ('on', .20, .40)), (118, ('on', .80, .47)), (134, (1.2, 0))], extra=reason_out)
