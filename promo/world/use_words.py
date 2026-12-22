"""Used for real: one word, from the start button to the day it will be asked again."""
from using import *
LENGTH, BEGIN = 210, 20
def build():
    return show(WORK, 'words', BEGIN, LENGTH, YELLOW, 1, enter='rise', leave='jump',
        steps=[(24, 44, '点开始', .54, 0), (50, 72, '先自己\n想一想', .34, 0), (76, 98, '写下来', .47, 0), (106, 132, '再看\n答案', .24, 0), (138, 156, '记得\n怎么样？', .62, 0), (160, 192, '9 天后\n再问你', .24, 1)],
        looks=[(0, .52, 27, 3.4, 0), (36, .52, 24, 3.6, .04), (58, .33, 19, 3.6, -.05), (104, .40, 18, 3.6, -.05), (122, .27, 19, 3.6, .04), (146, .62, 17.5, 3.4, .06), (172, .22, 19, 3.6, -.03), (196, .50, 27, 2.6, 0)],
        dots=[(30, (1.6, 0)), (LENGTH - 30, (-1.2, 0))])
