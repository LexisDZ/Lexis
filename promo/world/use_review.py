"""Used for real: open the review, see what it rests on, and strike out what is wrong."""
from using import *
LENGTH, BEGIN = 180, 18
def build():
    return show(WORK, 'review', BEGIN, LENGTH, MINT, -1, enter='rise', leave='sink', hot='#E8260A', glare=.72,
        steps=[(24, 42, '点开\n复盘', .62, 0), (48, 66, '弱点\n它列好了', .52, 0), (74, 98, '依据\n看得见', .30, 0), (102, 126, '练法\n也写明', .34, 0), (134, 164, '不对？\n删掉', .50, 1)],
        looks=[(0, .52, 27, 3.4, 0), (32, .60, 20, 3.6, .04), (60, .46, 19, 3.8, -.05), (84, .34, 18, 3.6, -.04), (112, .32, 18, 3.6, .05), (142, .47, 18.5, 3.4, .03), (176, .50, 25, 3.0, 0)],
        dots=[(28, (-1.6, 0)), (LENGTH - 30, (1.2, 0))])
