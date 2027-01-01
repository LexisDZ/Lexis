"""The characters as large as they come, for the films: <out>/<id>.webp (whole figure) and <out>/<id>-<pose>.webp.
usage: python promo/cast_art.py <folder with the downloads of web/scripts/build-companions.py> <out>
       python promo/cast_art.py --icons <out>          the home screen icons as a launcher shows them
The pictures are other people's work, CC BY-NC-SA 4.0: see web/public/companions/LICENSE.md. A film that shows them is under the same terms."""
import sys
from concurrent.futures import ProcessPoolExecutor
from importlib import import_module
from pathlib import Path

from PIL import Image, ImageDraw

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'web' / 'scripts'))
make = import_module('build-companions')
POSES = {'deepseek': 'idle happy feast slack bye oops puffed proud', 'claude': 'idle happy-2 proud sorry asking', 'gpt': 'idle happy proud pat surprised', 'qwen': 'idle happy gift proud drink pat', 'kimi': 'idle happy conduct proud edge_right_peek', 'glm': 'idle happy pricetag masked proud', 'gemini': 'idle happy float surprised drawing puffed sleeping', 'grok': 'idle happy factcheck sass proud dizzy greet_evening'}


def whole(job) -> str:
    who, source, out = job
    picture = Image.open(source).convert('RGB')
    size = min(3000, picture.height)
    picture = picture.resize((round(picture.width * size / picture.height), size), Image.LANCZOS)
    k = (size / 2048) ** 2
    cut = make.cut_out(picture, 246, round(90 * k), make.OFF.get(who, 1.2), make.KEEP.get(who, ()), shadow=who in ('kimi', 'glm'))
    cut = cut.crop(cut.getchannel('A').point(lambda value: 255 if value > 20 else 0).getbbox())
    cut.save(out / f'{who}.webp', 'WEBP', quality=93, alpha_quality=100, method=4)
    return f'{who} {cut.size}'


def icons(out: Path) -> None:
    """icon_<who>.webp with round corners, tile_<who>.png without, and tile_plain.png, the app's own: the hairline of web/public/icon.svg."""
    out.mkdir(parents=True, exist_ok=True)
    plain = Image.new('L', (1, 2160))
    for y in range(2160):
        plain.putpixel((0, y), round(30 * (1 - y / 2159)))
    plain = plain.resize((2160, 2160)).convert('RGB')
    draw, at = ImageDraw.Draw(plain), lambda share: round(share * 21.6)
    draw.rectangle((at(35), at(23), at(38) - 1, at(76) - 1), fill=(255, 255, 255))
    draw.rectangle((at(35), at(73), at(68) - 1, at(76) - 1), fill=(255, 255, 255))
    plain.resize((720, 720), Image.LANCZOS).save(out / 'tile_plain.png')
    for who, (top, bottom) in make.LAUNCHER.items():
        front = Image.open(make.RES / 'drawable-nodpi' / f'icon_{who}_front.webp').convert('RGBA')
        ends = [[int(colour[at:at + 2], 16) for at in (1, 3, 5)] for colour in (top, bottom)]
        ground = Image.new('RGB', (1, 432))
        for y in range(432):
            ground.putpixel((0, y), tuple(round(a + (b - a) * y / 431) for a, b in zip(*ends)))
        ground = ground.resize((432, 432)).convert('RGBA')
        ground.alpha_composite(front)
        seen = ground.crop((72, 72, 360, 360)).resize((720, 720), Image.LANCZOS)
        seen.convert('RGB').save(out / f'tile_{who}.png')
        shape = Image.new('L', (1440, 1440))
        ImageDraw.Draw(shape).rounded_rectangle((0, 0, 1439, 1439), 330, fill=255)
        seen.putalpha(shape.resize((720, 720), Image.LANCZOS))
        seen.save(out / f'icon_{who}.webp', quality=94)


if __name__ == '__main__':
    if sys.argv[1] == '--icons':
        icons(Path(sys.argv[2]))
        raise SystemExit
    store, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(4) as pool:
        for line in pool.map(whole, [(who, store / 'full' / (who + figure[-4:]), out) for who, (figure, _, _) in make.WHO.items()]):
            print(line)
    for who, poses in POSES.items():
        for pose in poses.split():
            source = make.fetch(f'{make.SMALL}{who}/{pose}.webp', store / 'small' / who / f'{pose}.webp')
            (out / f'{who}-{pose}.webp').write_bytes(source.read_bytes())
