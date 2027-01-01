"""Joins the rendered scenes into one run of frames, with the feature labels and the row of rescued letters.
python promo/world/finish.py <rendered scenes> <out> [scene,scene]
The labels are drawn at the size of the frames, so 4K frames get 4K labels."""
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SCENES = [('motto', 120), ('intro', 330), ('dare', 60), ('cast', 690), ('open', 225), ('roll', 255), ('use_words', 210), ('funnel', 225), ('use_pick', 210), ('teach', 120), ('plan', 345), ('use_why', 180), ('use_api', 225), ('city', 255), ('use_read', 225), ('knot', 405), ('magnet', 360), ('use_review', 180), ('forms', 210), ('fork', 360), ('scale', 360), ('home', 195), ('tongues', 300), ('name', 285)]
MELT = {'intro': 4, 'dare': 3, 'open': 5, 'roll': 5, 'use_words': 5, 'funnel': 3, 'use_pick': 4, 'teach': 4, 'plan': 5, 'use_why': 4, 'city': 4, 'use_review': 8, 'magnet': 12, 'forms': 4, 'fork': 5, 'home': 9, 'tongues': 4, 'name': 6}                  # frames in which the end of the scene before melts away
LABELS = {
    'roll': [(64, 232, '错词重问', '没想起来的词，隔 10 张卡自动再问')],
    'funnel': [(36, 204, 'AI 选新词', 'AI 提一批，手机按词典和易混词筛一遍')],
    'city': [(104, 236, 'AI 写文章', '用你正在背的词写，点哪个词都有释义')],
    'knot': [(196, 378, '长难句拆解', '双击句子，再点“拆开讲”')],
    'magnet': [(24, 176, '自动复盘', '背够 30 个词、读完 2 篇文章，Agent 自己开始'), (268, 336, '学习记忆', '每条笔记都有依据，不对就删')],
    'forms': [(14, 116, '自己换练法', '没好转的练法，下次复盘自动换掉')],
    'fork': [(24, 86, '学到的，马上用上', '每个 Agent 动手前，都先读你的弱点'), (224, 284, '学到的，马上用上', '选词、写文章、讲解、对话，都跟着变')],
    'scale': [(34, 322, '有据可查', '先查论文，再跑模拟，没用的不做')],
    'plan': [(66, 232, '科学规划', '大模型排新词，记忆规律排复习'), (254, 322, '间隔复习', '记得越牢，隔得越久')],
    'use_why': [(24, 92, '真实界面', '答完一个词 → 更多')], 'use_api': [(18, 152, '真实界面', '设置 → AI 设置')],
    'teach': [(20, 112, '新词怎么学', '短语、例句、构词、联想，都在卡片里')],
    'cast': [(248, 322, '换主题', '配色、图标、手机桌面，一起变'), (334, 472, '同一个问题，三种脾气', '人设只管语气'), (484, 594, '人设自己写', '设置 → 形象 → 人设')],
    'use_words': [(24, 188, '真实界面', '首页 → 开始背词')], 'use_pick': [(26, 148, '真实界面', '词库 → 添加新词')], 'use_read': [(18, 144, '真实界面', '阅读 → 用我在背的词写一篇')], 'use_review': [(24, 160, '真实界面', '首页 → 学习复盘')],
    'home': [(118, 178, '你说了算', 'AI 不碰评分，也不碰复习日期')],
    'tongues': [(64, 292, '预告', '现在只支持英语，其他语言还在计划中')],
}
FLOOD = {'roll': (252, '#FFBC1E')}                                                                              # the last frames run into one clean colour: from which frame, which colour
TOP, BESIDE, RIGHT = {'funnel', 'scale', 'tongues', 'cast'}, {'knot'}, {'use_pick', 'use_review', 'use_api'}                                                    # labels that sit at the top; the row next to the label, not at the right
LETTERS = [('e', '#FFB400'), ('v', '#FF5A36'), ('a', '#F3EDE1'), ('l', '#FF9EC4'), ('u', '#C9D2DC'), ('a', '#FFD25A'), ('t', '#D9A24C'), ('e', '#6C80FF')]
ORDER = [name for name, _ in SCENES]
FACE = {'bold': 'C:/Windows/Fonts/HarmonyOS_Sans_SC_Bold.ttf', 'plain': 'C:/Windows/Fonts/HarmonyOS_Sans_SC_Medium.ttf'}
S, H = 2, 76                                                # drawn at twice the size, then reduced
clamp = lambda x: max(0.0, min(1.0, x))
out = lambda x: 1 - (1 - clamp(x)) ** 4
def back(x): x = clamp(x); return 1 + 2.9 * (x - 1) ** 3 + 1.9 * (x - 1) ** 2
@lru_cache(None)
def face(kind, size, scale=1): return ImageFont.truetype(FACE[kind] if Path(FACE[kind]).exists() else FACE['bold'], int(size * S * scale))

@lru_cache(None)
def label(name, how, k=1):
    z = S * k; a, b = face('bold', 33, k), face('plain', 27, k); wa, wb = a.getlength(name), b.getlength(how); w = int(wa + wb + 160 * z); image = Image.new('RGBA', (w, H * z), (0, 0, 0, 0)); d = ImageDraw.Draw(image)
    d.rounded_rectangle((1, 1, w - 2, H * z - 2), H * z // 2, fill=(22, 23, 26, 255), outline=(255, 255, 255, 52), width=2 * z - 1)
    d.text((74 * z, H * z // 2), name, font=a, fill='#FFFFFF', anchor='lm'); x = 74 * z + wa + 21 * z; d.rounded_rectangle((x, 25 * z, x + 2 * z, (H - 25) * z), z, fill=(255, 255, 255, 90)); d.text((x + 23 * z, H * z // 2), how, font=b, fill='#D9DBDF', anchor='lm')
    return image.resize((w // S, H * k), Image.LANCZOS)
@lru_cache(None)
def ball(size):
    n = max(2, size) * 4; image = Image.new('RGBA', (n, n), (0, 0, 0, 0)); d = ImageDraw.Draw(image); d.ellipse((0, 0, n - 1, n - 1), fill='#12E6BE'); d.ellipse((n * .22, n * .16, n * .48, n * .38), fill=(255, 255, 255, 130)); return image.resize((max(2, size),) * 2, Image.LANCZOS)
def row(index, pop, k=1):
    """evaluate, small: the letters that are back are lit. pop is how far the newest one has come in."""
    z = S * k; step, w = 31, 8 * 31 + 46; image = Image.new('RGBA', (w * z, H * z), (0, 0, 0, 0)); d = ImageDraw.Draw(image); d.rounded_rectangle((1, 1, w * z - 2, H * z - 2), H * z // 2, fill=(22, 23, 26, 255), outline=(255, 255, 255, 52), width=2 * z - 1)
    for i, (c, color) in enumerate(LETTERS):
        new = i == index; lit = i < index or new and pop > .01; size = 34 if not new else max(8, 34 * (1 + .55 * (back(pop) - pop) + .25 * (1 - pop))); d.text(((23 + step * (i + .5)) * z, 51 * z), c, font=face('bold', round(size * 2) / 2, k), fill=color if lit else '#5A5D64', anchor='ms')
    return image.resize((w * k, H * k), Image.LANCZOS)
def paste(frame, piece, x, y): frame.paste(piece, (int(round(x)), int(round(y))), piece)

BACK = {'cast': 6, 'plan': 1, 'use_words': 0, 'use_pick': 1, 'teach': 1, 'use_read': 2, 'use_review': 4, 'roll': 0, 'funnel': 1, 'city': 2, 'knot': 3, 'magnet': 4, 'forms': 5, 'fork': 5, 'scale': 6, 'home': 7, 'tongues': 7}      # which letter each scene brings back
def dress(frame, scene, f):
    k = frame.width // 1920; wide, tall, h = frame.width, frame.height, H * k
    for a, b, name, how in LABELS.get(scene, []):
        if not a <= f <= b: continue
        whole = label(name, how, k); grow = out((f - a - 5) / 12) * (1 - out((f - b + 9) / 8)); show = back((f - a) / 7) * (1 - clamp((f - b + 3) / 3)); y = 56 * k if scene in TOP else tall - 64 * k - h; w = int(h + (whole.width - h) * grow); x = wide - 64 * k - whole.width if scene in RIGHT else 64 * k
        if grow > .01:
            piece = whole.crop((0, 0, w, h)).copy()
            if w < whole.width: cap = Image.new('L', (w * 2, h * 2), 0); ImageDraw.Draw(cap).rounded_rectangle((0, 0, w * 2 - 1, h * 2 - 1), h, fill=255); cap = cap.resize((w, h), Image.LANCZOS); piece.putalpha(Image.composite(piece.getchannel('A'), Image.new('L', (w, h), 0), cap))
            paste(frame, piece, x, y)
        size = int(30 * k * max(0, show))
        if size > 1: paste(frame, ball(size), x + 41 * k - size / 2, y + h / 2 - size / 2 - 46 * k * (1 - out((f - a) / 7)))
        if scene.startswith('use_') or scene in ('teach', 'cast'): continue   # the phone, or the steps, need the room
        first = LABELS[scene][0][0] == a and scene not in ('fork', 'plan', 'tongues'); strip = row(BACK[scene], clamp((f - a - 12) / 9) if first else 1.0, k); slide = out((f - a - 2) / 12) * (1 - out((f - b + 9) / 9))
        if slide > .01: paste(frame, strip, x + whole.width + 18 * k if scene in BESIDE else wide - 64 * k - strip.width + (strip.width + 80 * k) * (1 - slide), y + (150 * k * (1 - slide) if scene in BESIDE else 0))
    return frame

def work(job):
    source, target, number, scene, f, before = job; frame = Image.open(source).convert('RGB'); melt = MELT.get(scene, 0)
    if before and f < melt: x = (f + 1) / (melt + 1); earlier = Path(before).parent.name; frame = Image.blend(Image.new('RGB', frame.size, FLOOD[earlier][1]) if earlier in FLOOD else Image.open(before).convert('RGB'), frame, x * x * (3 - 2 * x))
    if scene in FLOOD and f >= FLOOD[scene][0]: frame = Image.blend(frame, Image.new('RGB', frame.size, FLOOD[scene][1]), min(1, ((f - FLOOD[scene][0] + 1) / 2) ** 2))
    frame = dress(frame, scene, f)
    if scene == 'name' and f > 270: frame = Image.blend(frame, Image.new('RGB', frame.size, '#0A0A0B'), min(1, (f - 270) / 12))
    if frame.width > 1920: frame.save(Path(target) / f'{number:05d}.jpg', quality=97, subsampling=0)      # 4K frames as PNG would fill the disk
    else: frame.save(Path(target) / f'{number:05d}.png', compress_level=1)
    return number

if __name__ == '__main__':
    root, target = Path(sys.argv[1]), Path(sys.argv[2]); target.mkdir(parents=True, exist_ok=True); only = sys.argv[3].split(',') if len(sys.argv) > 3 else ORDER; jobs, number, before, missing = [], 0, None, 0
    for scene, length in SCENES:
        for f in range(length):
            source = next((p for p in (root / scene / f'{f:05d}.jpg', root / scene / f'{f:05d}.png') if p.exists()), root / scene / 'missing')
            if scene in only:
                if source.exists(): jobs.append((str(source), str(target), number, scene, f, str(before) if before and before.exists() else None))
                else: missing += 1
            number += 1
        before = next((p for p in (root / scene / f'{length - 1:05d}.jpg', root / scene / f'{length - 1:05d}.png') if p.exists()), None)
    with ProcessPoolExecutor(10) as pool: done = sum(1 for _ in pool.map(work, jobs, chunksize=8))
    print(done, 'frames written,', missing, 'missing, film is', number, 'frames')
