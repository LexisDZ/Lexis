"""Writes script.json from the lines below: what is said in the third film, by whom, on which beat (120 a minute), in how many seconds at most, and from which side.
usage: python promo/court/write.py"""
import json
from pathlib import Path

BEATS = 452
LINES = '''
g1 gemini 2 1.9 0 陛下驾到，喵！
long all 16 1.3 0 陛下万岁！
g2 gemini 20.5 2.45 -.3 陛下今天，极其英明喵！
p1 gpt 25.5 2.5 .3 只是打开了手机，不代表英明。
g3 gemini 31 2.45 -.3 极其、极其、极其英明喵！
p2 gpt 36.4 1.7 .3 说三遍，也不代表。
c1 claude 40.6 3.2 0 肃静。今日只议一件事：背单词。
d1 deepseek 47.6 1.2 .4 能先吃饭吗？
c2 claude 50.3 .8 0 不能。
c3 claude 52.4 2.7 0 这是 Lexis，会学你的背单词软件。
g4 gemini 60.2 2.5 -.3 新词，臣替陛下选好了喵！
g5 gemini 65.7 2.2 -.3 这个背过八百遍了，退下！
k1 grok 70.3 2.3 .4 慢着！AI 选的，先查词典。
k2 grok 75.6 2.25 .4 这个词是编的，拖出去。
d6 deepseek 80.5 2.2 .3 谁先背？我深度思考过了。
d7 deepseek 85.5 1.7 .3 快忘的，排最前！
d8 deepseek 90 3.0 .3 新来的，大模型来排，理由写在背面。
d9 deepseek 97.5 2.0 .3 记牢的，过几天再来。
d2 deepseek 102.5 2.2 .3 陛下有几分钟，就排几分钟！
d3 deepseek 108 1.3 .3 背完，开饭！
c4 claude 112.5 2.3 .3 没见过的词，先教，再考。
c8 claude 118 3.0 .3 短语、例句、构词、联想，都写在折子里。
c9 claude 126.1 2.6 .3 没想起来？隔十张，再问一次。
p3 gpt 139 1.9 -.2 这个词，您错了九次。
p4 gpt 143.5 1.5 -.2 这不代表您笨。
p5 gpt 147 2.0 -.2 也不代表，我在安慰您。
p6 gpt 152 2.0 -.2 只代表，该换个练法了。
p10 gpt 158 2.0 -.2 没好转，就再换一种。
g6 gemini 163.5 2.45 .4 陛下错得，极其有水平喵！
p7 gpt 168.5 1.9 -.2 这也不代表，可以再错。
g9 gemini 174.5 3.0 .4 隔壁那位陛下，排的跟您不同喵！
p11 gpt 181 2.6 -.4 它只学您，不代表别人也这样。
i0 kimi 188.5 1.6 -.3 不认识？点一下。
i1 kimi 193 1.8 -.3 这么长的句子，看不懂？
i2 kimi 197.4 1.8 -.3 双击，先给您主干。
i7 kimi 201.4 2.0 -.3 再一块一块，加回去！
i3 kimi 207.5 2.6 -.3 再把在背的词，写进今天的故事。
q1 qwen 216.5 2.2 .3 陛下要出差？说一声就好。
q2 qwen 224.5 2.6 .3 目标、新词、主题，马上换好。
q3 qwen 231.8 2.0 .3 改错了？点一下，撤回。
q4 qwen 238 2.2 .3 您不说，它也会先开口。
z4 glm 248.5 1.7 0 Do you have a reservation?
z5 glm 252.4 1.8 0 情景对话，随时开演！
k4 grok 256.6 1.8 0 写错了？我当场改！
k5 grok 260.7 1.2 0 They need!
i4 kimi 264.5 1.9 0 Listen, and say it after me.
i5 kimi 269.3 2.2 0 英式发音，没有网也能念。
z1 glm 276.5 2.5 -.3 四级、六级、雅思，通通有货！
z2 glm 282.1 2.5 -.3 原价零元，打完折，还是零元！
d4 deepseek 287.8 1.2 .4 那你赚什么？
z3 glm 292 1.3 -.3 臣……没算过。
k3 grok 295.5 2.6 .4 查过了：软件免费，模型自己接。
c10 claude 304.5 2.2 -.2 规矩，不是拍脑袋定的。
k6 grok 310 1.9 .4 论文，我一篇篇查过！
k7 grok 316 3.2 .4 加练有用吗？模拟过，没用，不做！
p12 gpt 328.5 2.4 0 能聊天，不代表能改您的分。
p13 gpt 334.5 2.2 0 分数您来点，日期手机算。
p14 gpt 340.5 2.2 0 没有网，不代表不能背。
c6 claude 348.5 2.2 0 最后一件事：谁来陪陛下？
me all 353.5 .9 0 选我！
c11 claude 356.5 2.4 0 翻谁的牌子，就换谁的样子。
word deepseek 362 0 -.4 Rice!
word claude 364 0 .4 Precisely.
word gpt 366 0 -.4 Disclaimer.
word qwen 368 0 .4 My treat!
word kimi 370 0 -.4 Encore!
word glm 372 0 .4 Sold out!
word gemini 374 0 -.4 Extremely!
word grok 376.4 0 .4 Fact check!
p15 gpt 379 2.3 0 我没躲，不代表可以摸。
c7 claude 385 2.4 0 她们的人设，也归陛下写。
p8 gpt 393.5 .9 0 喵。
p9 gpt 396 1.9 0 这不代表，我是猫。
g7 gemini 400 1.7 .4 那我是什么喵？
i6 kimi 404.5 3.3 -.3 以后，还要学日语、韩语、法语、西班牙语！
z6 glm 411.5 2.1 .3 粤语，也进货！
p16 gpt 416 2.3 0 计划，不代表已经上线。
g8 gemini 424.5 1.5 0 退朝，喵！
all all 429 0 0 背单词啦！
p17 gpt 434 2.2 .3 赢了，不代表我在乎。
d5 deepseek 446 1.1 0 开饭啦！
'''

lines = []
for row in LINES.strip().splitlines():
    key, who, at, room, side, text = row.split(' ', 5)
    lines.append({'key': key, 'who': who, 'at': float(at), **({'room': float(room)} if float(room) else {}), 'from': float(side), 'text': text})
rows = ',\n'.join('    ' + json.dumps(line, ensure_ascii=False) for line in lines)
Path(__file__).with_name('script.json').write_text(f'{{\n  "about": "Made by write.py.",\n  "beats": {BEATS},\n  "lines": [\n{rows}\n  ]\n}}\n', encoding='utf-8', newline='\n')
print(len(lines), 'lines,', BEATS / 2, 'seconds')
