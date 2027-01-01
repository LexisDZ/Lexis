"""Makes the pictures of the optional characters: web/public/companions/<id>/, web/src/lib/companion-art.json, and the
launcher icons in android/offline/app/src/companions/res.

    python web/scripts/build-companions.py [folder for the downloads]

Nothing here is drawn by this project. Three sources, each fixed to one commit, all for non-commercial use only; who
made what and under which terms stands in web/public/companions/LICENSE.md, which must travel with the pictures.
A build with LEXIS_COMPANIONS=off leaves them out. Needs Pillow and numpy.
"""
import json
import shutil
import sys
import tempfile
import time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

Image.MAX_IMAGE_PIXELS = None
WEB = Path(__file__).resolve().parent.parent
OUT, LIST = WEB / 'public' / 'companions', WEB / 'src' / 'lib' / 'companion-art.json'
SMALL = 'https://raw.githubusercontent.com/lokicorvus/crosspet/397864f8b1d9b20f15181ad26bc5e738cddf3fe6/characters/'
FULL = 'https://raw.githubusercontent.com/lmy414/ai-girl-stickers/a1a025b6163185d5e1666713a966575bf42bcd3d/dist/submissions/originals/'
SHEETS = 'https://raw.githubusercontent.com/lmy414/ai-chan-sheets/43df3e7915423d8192678c9076ba55a64f80d0fa/'

# id: the full figure, the sheet with eight faces, and poses only this character has.
WHO = {
    'deepseek': ('94d58f15c93896d7.png', '03_DeepSeek娘_鲸鱼娘', 'eat swim slack deepthink drawing'),
    'claude': ('bec975c5feb5bb31.jpg', '11_Claude娘_Anthropic', 'clawd sorry'),
    'gpt': ('b588317b634a6f98.jpg', '02_GPT娘_白龙娘', 'reset drawing'),
    'grok': ('730d6ea99cb5cda2.jpg', '09_Grok娘_xAI', 'factcheck sass redhot drawing'),
    'qwen': ('ef613401931a57d8.jpg', '05_通义千问娘_Qwen', 'gift drawing'),
    'kimi': ('f6718d162fce6aa5.png', '06_Kimi娘_Moonshot', 'conduct drawing'),
    'glm': ('38a53dbfa1d851dd.png', '01_智谱GLM娘_阔耳狐娘', 'masked pricetag drawing'),
    'gemini': ('1dc86d13132d97ec.jpg', '10_Gemini娘', 'float drawing'),
}
# Poses every character has. Some are filed under a second name for Claude, whose first version was replaced.
POSES = ('idle idle-2 idle-3 hum stretch yawn sleeping drink listening thinking reading writing searching running asking '
         'happy proud surprised oops tired pat annoyed puffed sulk forgiven dizzy bye '
         'greet_dawn greet_morning greet_noon greet_afternoon greet_evening greet_night '
         'fest_christmas fest_newyear fest_spring fest_lantern fest_dragonboat fest_midautumn fest_national fest_halloween '
         'edge_left edge_left_peek edge_right edge_right_peek avatar').split()
SECOND = {'claude': {'happy', 'pat', 'reading', 'sleeping'}}
NO_BLINK = {'gemini'}
# White that belongs to the full figure: horns, hair in the light, the emblems on a hem and a bag, lace.
KEEP = {'gpt': ((0, .15, 0, 1), (.8, 1, .5, 1)), 'grok': ((.318, .345, .55, .63), (.3172, .332, .68, .725), (.42, .465, .815, .885)), 'kimi': ((0, .15, 0, 1),), 'qwen': ((.45, .65, .6, 1),)}
# How much two shades of the white ground may differ inside: the pictures that were saved as JPEG twice need more.
OFF = {'gemini': 4, 'grok': 4}
# The home screen icon shows the head; where the usual pose has a tall thing beside it, another one is taken.
HEAD = {'grok': 'greet_evening'}
# How far down a face is cut, in widths, and how much of the width stays.
FACE_CUT = {'grok': (.80, .84)}
# The tiny figures stand twenty in a row; these are the ones that serve as icons.
TINY = {'stand': 0, 'cheer': 1, 'doze': 2, 'run': 4, 'wave': 6, 'read': 7, 'worry': 8, 'listen': 9, 'think': 10, 'write': 11, 'books': 13, 'point': 15, 'gift': 16}
# Launcher icons: a light ground in the character's colour, from top to bottom, and how the head is placed.
LAUNCHER = {'deepseek': ('#CFE0FF', '#6F95F2'), 'claude': ('#FFE6D4', '#F0A071'), 'gpt': ('#D9D2F2', '#8F85B8'), 'grok': ('#FBE7B8', '#D0A044'), 'qwen': ('#DEDDFF', '#8E8AF0'), 'kimi': ('#D8E8FA', '#6E9CCB'), 'glm': ('#E1E6F2', '#8C98B8'), 'gemini': ('#EBDCFF', '#B185F0')}
# The L behind her, in shares of what is seen: how thick, where it stands, its top, its foot, how far it reaches to the right.
LETTER = (.125, .565, .14, .575, .875)
RES = WEB.parent / 'android' / 'offline' / 'app' / 'src' / 'companions' / 'res'
# The order on every sheet.
FACES = ['smile', 'calm', 'surprised', 'shy', 'puffed', 'laugh', 'serious', 'hurt']


def fetch(url: str, to: Path) -> Path:
    if not to.exists():
        to.parent.mkdir(parents=True, exist_ok=True)
        with urlopen(Request(url, headers={'User-Agent': 'generic-client'}), timeout=120) as answer:
            data = answer.read()
        part = to.with_suffix(to.suffix + '.part')
        part.write_bytes(data)
        part.replace(to)
    return to


def regions(mask: np.ndarray):
    """Connected areas of a mask, as (rows, starts, ends, area of each run's region, region of each run)."""
    height, width = mask.shape
    edges = np.diff(np.pad(mask.astype(np.int8), ((0, 0), (1, 1))), axis=1)
    rows, starts = np.nonzero(edges == 1)
    ends = np.nonzero(edges == -1)[1]
    parent = list(range(len(rows)))

    def root(at: int) -> int:
        while parent[at] != at:
            parent[at] = parent[parent[at]]
            at = parent[at]
        return at
    first = np.searchsorted(rows, np.arange(height + 1))
    for row in range(1, height):
        above, here = first[row - 1], first[row]
        while above < first[row] and here < first[row + 1]:
            if starts[above] < ends[here] and starts[here] < ends[above]:
                parent[root(here)] = root(above)
            if ends[above] < ends[here]:
                above += 1
            else:
                here += 1
    return rows, starts, ends, np.array([root(at) for at in range(len(rows))], dtype=np.int64)


def cut_out(picture: Image.Image, white: int, hole: int, off: float = 1.2, keep: tuple = (), sides: float = .5, foot: float = 1, shadow: bool = False) -> Image.Image:
    """
    Takes away a white ground. White that is joined to the border is ground; white inside an outline is cloth or hair and
    stays, unless it is as white as the ground itself on average (`off`), such as the gap between an arm and the body.
    Nothing inside is touched in the boxes to `keep` (top, bottom, left, right as shares of the picture), where white horns,
    shining hair or an emblem look the same, or further in than `sides`, where a face and a collar do. Below `foot` the ground does not come in from the side: white hair reaches the border
    there. `shadow`: a soft grey shadow
    under the feet becomes see-through too.
    """
    rgb = np.asarray(picture.convert('RGB')).astype(np.float32)
    light = rgb.min(2)
    pale = light >= white
    rows, starts, ends, of = regions(pale)
    height, width = pale.shape
    border = np.zeros(len(of), dtype=bool)
    border[np.unique(of[(rows == 0) | ((starts == 0) | (ends == width)) & (rows < height * foot)])] = True
    ground = np.zeros_like(pale)

    def mark(chosen: np.ndarray, value: bool = True) -> None:
        for at in np.flatnonzero(chosen):
            ground[rows[at], starts[at]:ends[at]] = value
    mark(border[of])
    level = float(np.median(light[ground]))
    if hole:
        added = np.r_[0, np.cumsum(light.ravel(), dtype=np.float64)]
        area = np.bincount(of, weights=ends - starts, minlength=len(of))
        mean = np.bincount(of, weights=added[rows * width + ends] - added[rows * width + starts], minlength=len(of)) / np.maximum(1, area)
        open_to = np.ones(len(of), dtype=bool)
        for top, bottom, left, right in keep:
            open_to &= ~((rows >= height * top) & (rows <= height * bottom) & (starts >= width * left) & (ends <= width * right))
        mark((~border & (area >= hole) & (mean >= level - off))[of] & open_to & ((ends < width * sides) | (starts > width * (1 - sides)) | (sides >= .5)))
    cover = np.ones_like(light)
    if shadow:
        soft = (light >= 176) & (rgb.max(2) - light < 16)
        soft[:int(height * .9)] = False
        srows, sstarts, sends, sof = regions(soft | ground)
        joined = np.zeros(len(sof), dtype=bool)
        joined[np.unique(sof[(srows == height - 1) | (sstarts == 0) | (sends == width)])] = True
        cast = np.zeros_like(ground)
        for at in np.flatnonzero(joined[sof]):
            cast[srows[at], sstarts[at]:sends[at]] = True
        cast &= ~ground & soft
        cover[cast] = (level - light[cast]).clip(0) / (level - 60)
        rgb[cast] = (60, 62, 80)
    else:
        cast = np.zeros_like(ground)
    # Along the edge a pixel is the line's own colour mixed with white. How much of each follows from the darkest pixel close by.
    near = np.asarray(Image.fromarray((ground * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0
    darkest = np.asarray(Image.fromarray(light.astype(np.uint8)).filter(ImageFilter.MinFilter(7))).astype(np.float32)
    alpha = np.where(ground, 0., cover)
    band = near & ~ground & ~cast
    alpha[band] = np.clip((level - light[band]) / np.maximum(24, level - darkest[band]), 0, 1)
    share = np.maximum(alpha, .04)[..., None]
    colour = np.where(band[..., None], np.clip((rgb - (1 - share) * level) / share, 0, 255), rgb)
    return Image.fromarray(np.dstack([colour, alpha * 255]).round().astype(np.uint8), 'RGBA')


def save(picture: Image.Image, to: Path, height: int, quality: int) -> None:
    """Scaled with the colour weighted by its cover, so that nothing of the hidden ground shines through."""
    width = max(1, round(picture.width * height / picture.height))
    to.parent.mkdir(parents=True, exist_ok=True)
    picture.convert('RGBa').resize((width, height), Image.LANCZOS).convert('RGBA').save(to, 'WEBP', quality=quality, alpha_quality=90, method=6)


def deliver(made: Path, out: Path = OUT, kind: str = '*.webp') -> int:
    """Only what changed goes into the project, and patiently: a sync client holds on to files it has just seen."""
    changed, wait = [item for item in made.rglob(kind) if item.is_file() and (not (out / item.relative_to(made)).exists() or (out / item.relative_to(made)).read_bytes() != item.read_bytes())], 0
    for item in changed:
        to = out / item.relative_to(made)
        to.parent.mkdir(parents=True, exist_ok=True)
        while True:
            try:
                to.write_bytes(item.read_bytes())
                break
            except PermissionError:
                wait += 1
                if wait > 90:
                    raise
                time.sleep(1)
    for old in out.rglob(kind):
        if old.is_file() and not (made / old.relative_to(out)).exists() and not old.name.endswith('.cfg'):
            old.unlink()
    return len(changed)


def pose(job) -> None:
    source, to, height = job
    save(Image.open(source).convert('RGBA'), to, height, 74)


def tiny(job) -> None:
    source, folder = job
    row = Image.open(source).convert('RGBA')
    for name, at in TINY.items():
        frame = row.crop((at * 136, 0, at * 136 + 136, 148))
        save(frame.crop(frame.getchannel('A').point(lambda value: 255 if value > 20 else 0).getbbox()), folder / f'{name}.webp', 132, 84)


def launcher(job) -> None:
    """An adaptive icon: 108 units a side, of which the middle 72 are always seen. Behind her, at the top right, stands an L,
    softer and thicker than the hairline of the plain icon; she covers its corner, and both strokes stay in sight. Her cut lies below what is seen."""
    source, who, made = job
    whole = Image.open(source).convert('RGBA')
    whole = whole.crop(whole.getbbox())
    head = whole.crop((0, 0, whole.width, round(whole.height * {'deepseek': .80, 'glm': .78}.get(who, .76))))
    size, seen, big = 432, 288, 4
    place = lambda share: round((72 + share * seen) * big)
    letter, thick = Image.new('L', (size * big, size * big)), round(LETTER[0] * seen * big / 2) * 2
    draw, left, foot, half = ImageDraw.Draw(letter), place(LETTER[1]), place(LETTER[3]), thick // 2
    # One soft stroke: round at both ends and round where it turns.
    turn = round(.075 * seen * big) + half
    draw.arc((left - half, foot + half - 2 * turn, left - half + 2 * turn, foot + half), 90, 180, 255, thick)
    draw.line((left, place(LETTER[2]), left, foot + half - turn), 255, thick)
    draw.line((left - half + turn, foot, place(LETTER[4]), foot), 255, thick)
    for x, y in ((left, place(LETTER[2])), (place(LETTER[4]), foot)):
        draw.ellipse((x - half, y - half, x + half, y + half), fill=255)
    letter = letter.resize((size, size), Image.LANCZOS)
    front = Image.new('RGBA', (size, size), (255, 255, 255, 0))
    front.putalpha(letter)
    wide = round(.84 * seen)
    head = head.convert('RGBa').resize((wide, round(head.height * wide / head.width)), Image.LANCZOS).convert('RGBA')
    front.alpha_composite(head, (round(72 + .40 * seen - wide / 2), round(72 + 1.01 * seen) - head.height))
    top, bottom = LAUNCHER[who]
    to = made / 'drawable-nodpi'
    to.mkdir(parents=True, exist_ok=True)
    front.save(to / f'icon_{who}_front.webp', 'WEBP', quality=90, method=6)
    ends = [np.array([int(colour[at:at + 2], 16) for at in (1, 3, 5)], dtype=np.float32) for colour in (top, bottom)]
    slope = np.linspace(0, 1, size)[:, None, None]
    ground = np.broadcast_to(ends[0] * (1 - slope) + ends[1] * slope, (size, size, 3)).round().astype(np.uint8)
    flat = Image.fromarray(ground.copy(), 'RGB').convert('RGBA')
    flat.alpha_composite(front)
    # Android 7 knows no adaptive icons: the seen part, with round corners of its own.
    seen = flat.crop((72, 72, 360, 360)).resize((192, 192), Image.LANCZOS)
    corners = Image.new('L', (768, 768))
    ImageDraw.Draw(corners).rounded_rectangle((0, 0, 767, 767), 180, fill=255)
    seen.putalpha(corners.resize((192, 192), Image.LANCZOS))
    (made / 'mipmap-xxxhdpi').mkdir(exist_ok=True)
    seen.save(made / 'mipmap-xxxhdpi' / f'icon_{who}.webp', 'WEBP', quality=90, method=6)
    for folder, name, text in (
            ('drawable', f'icon_{who}_back', f'<shape xmlns:android="http://schemas.android.com/apk/res/android"><gradient android:angle="270" android:startColor="{top}" android:endColor="{bottom}" /></shape>'),
            ('mipmap-anydpi-v26', f'icon_{who}', f'<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="@drawable/icon_{who}_back" /><foreground android:drawable="@drawable/icon_{who}_front" /></adaptive-icon>')):
        (made / folder).mkdir(exist_ok=True)
        (made / folder / f'{name}.xml').write_text('<?xml version="1.0" encoding="utf-8"?>\n' + text + '\n', encoding='utf8')


def full(job) -> None:
    source, to = job
    picture = Image.open(source).convert('RGB')
    picture = picture.resize((round(picture.width * 2048 / picture.height), 2048), Image.LANCZOS)
    cut = cut_out(picture, 246, 90, OFF.get(source.stem, 1.2), KEEP.get(source.stem, ()), shadow=source.stem in ('kimi', 'glm'))
    save(cut.crop(cut.getchannel('A').point(lambda value: 255 if value > 20 else 0).getbbox()), to, 1100, 80)


def faces(job) -> None:
    """Eight panels side by side on a ground of (250, 250, 253), each a picture on white with a line of text above and below."""
    source, folder = job
    sheet = Image.open(source).convert('RGB')
    outside = (np.asarray(sheet) == (250, 250, 253)).all(2)

    def runs(line: np.ndarray, least: int) -> list:
        edges = np.flatnonzero(np.diff(np.r_[0, line.astype(int), 0]))
        return [(int(start), int(end)) for start, end in zip(edges[::2], edges[1::2]) if end - start >= least]
    middle = slice(int(outside.shape[0] * .3), int(outside.shape[0] * .8))
    panels = runs(outside[middle].mean(0) < .5, 400)
    if len(panels) != len(FACES):
        raise SystemExit(f'{source}: {len(panels)} panels')
    for name, (left, right) in zip(FACES, panels):
        top, bottom = max(runs(outside[:, left + 4:right - 4].mean(1) < .5, 400), key=lambda run: run[1] - run[0])
        cut = cut_out(sheet.crop((left + 1, top + 1, right - 1, bottom)), 249, 0 if source.stem == 'gpt' else 60, 1.2, ((0, .3, 0, 1),), .42 if source.stem == 'grok' else .27, .6 if source.stem == 'gpt' else 1)
        down, wide = FACE_CUT.get(source.stem, (1.12, 1)); side = round(cut.width * (1 - wide) / 2)
        save(cut.crop((side, 0, cut.width - side, min(cut.height, round(cut.width * down)))), folder / f'{name}.webp', 400, 78)


def main() -> None:
    store = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.gettempdir()) / 'lexis-companions'
    made = store / 'made'
    shutil.rmtree(made, ignore_errors=True)
    shutil.rmtree(store / 'res', ignore_errors=True)
    (store / 'res').mkdir(parents=True)
    wanted, poses, names = [], [], {}
    for who, (figure, sheet, own) in WHO.items():
        names[who] = []
        for name in POSES + ([] if who in NO_BLINK else ['idle-blink']) + own.split():
            filed = name + '-2' if name in SECOND.get(who, ()) else name
            source = store / 'small' / who / f'{filed}.webp'
            wanted.append((f'{SMALL}{who}/{filed}.webp', source))
            poses.append((source, made / who / 'q' / f'{name}.webp', 192 if name == 'avatar' else 320))
            if name != 'avatar':
                names[who].append(name)
        wanted.append((f'{SMALL}{who}/mini.webp', store / 'small' / who / 'mini.webp'))
        wanted.append((f'{FULL}{who}/{figure}', store / 'full' / (who + figure[-4:])))
        wanted.append((SHEETS + quote(f'设定图/{sheet}/原图切片/横版完整设定图_02_表情_原图.png'), store / 'faces' / f'{who}.png'))
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda pair: fetch(*pair), wanted))
    with ProcessPoolExecutor(8) as pool:
        work = [pool.submit(full, (store / 'full' / (who + figure[-4:]), made / who / 'full.webp')) for who, (figure, _, _) in WHO.items()]
        work += [pool.submit(faces, (store / 'faces' / f'{who}.png', made / who / 'face')) for who in WHO]
        work += [pool.submit(tiny, (store / 'small' / who / 'mini.webp', made / who / 'm')) for who in WHO]
        work += [pool.submit(launcher, (store / 'small' / who / f'{HEAD.get(who, "idle")}.webp', who, store / 'res')) for who in WHO]
        work += [pool.submit(pose, job) for job in poses]
        for item in work:
            item.result()
    LIST.write_text(json.dumps({'faces': FACES, 'tiny': list(TINY), 'poses': names}, ensure_ascii=False, indent=1) + '\n', encoding='utf8')
    deliver(store / 'res', RES, '*')
    changed, files = deliver(made), list(OUT.rglob('*.webp'))
    print(len(files), 'pictures,', round(sum(item.stat().st_size for item in files) / 1e6, 1), 'MB,', changed, 'changed')


if __name__ == '__main__':
    main()
