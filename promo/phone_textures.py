"""Puts a captured app screen behind phone glass: status bar, camera hole, rounded corners and bezel.
usage: phone_textures.py <captures> <out>        the still screens, phone-*.png
       phone_textures.py <recordings> <out> reel   every folder of filmed frames (record.mjs)"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
PX = 1170 / 6.6                      # pixels per centimetre of screen
SCREEN = (1170, 828 * 3)
BAR = 54 * 3
GLASS = (round(6.96 * PX), round(14.372 * PX))
font = ImageFont.truetype('C:/Windows/Fonts/NotoSansSC-VF.ttf', 45)
font.set_variation_by_axes([600])

def screen(app: Image.Image) -> Image.Image:
    image = Image.new('RGB', SCREEN, app.getpixel((20, 4)))  # the app's own colour runs up behind the status bar
    image.paste(app, (0, BAR))
    light = sum(app.getpixel((20, 4))) > 380; draw, white = ImageDraw.Draw(image), (18, 20, 26) if light else (240, 242, 246)
    draw.text((132, 58), '9:41', font=font, fill=white)
    x, y = SCREEN[0] - 108, 76
    draw.rounded_rectangle((x - 78, y, x - 8, y + 34), 11, outline=(150, 152, 158), width=4)
    draw.rounded_rectangle((x - 71, y + 7, x - 25, y + 27), 6, fill=white)
    draw.rounded_rectangle((x - 5, y + 11, x, y + 23), 2, fill=(150, 152, 158))
    for bar in range(4):
        left = x - 160 + bar * 17
        draw.rounded_rectangle((left, y + 25 - bar * 8, left + 10, y + 34), 3, fill=white)
    return image

def behind_glass(app: Image.Image) -> Image.Image:
    glass = Image.new('RGB', GLASS, (0, 0, 0))
    mask = Image.new('L', (SCREEN[0] * 2, SCREEN[1] * 2), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, SCREEN[0] * 2 - 1, SCREEN[1] * 2 - 1), 330, fill=255)
    left, top = (GLASS[0] - SCREEN[0]) // 2, (GLASS[1] - SCREEN[1]) // 2
    glass.paste(screen(app), (left, top), mask.resize(SCREEN, Image.LANCZOS))
    pill = Image.new('L', (375 * 4, 111 * 4), 0); ImageDraw.Draw(pill).rounded_rectangle((0, 0, 1499, 443), 222, fill=255); glass.paste((0, 0, 0), (GLASS[0] // 2 - 187, top + 34), pill.resize((375, 111), Image.LANCZOS))
    return glass

def frame(job):
    source, targets = job; done = behind_glass(Image.open(source).convert('RGB'))
    for target in targets: done.save(target, quality=95)

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    if 'reel' in sys.argv:                 # Blender counts the pictures of a sequence from 1; 0 is what stands there before it starts
        jobs = []
        for folder in (p for p in SRC.iterdir() if p.is_dir()):
            (OUT / folder.name).mkdir(exist_ok=True)
            for n, path in enumerate(sorted(folder.glob('*.jpg'))): jobs.append((path, [OUT / folder.name / f'{n + 1:05d}.jpg'] + ([OUT / folder.name / '00000.jpg'] if n == 0 else [])))
        with ProcessPoolExecutor(10) as pool: list(pool.map(frame, jobs, chunksize=8))
        print(len(jobs), 'frames behind glass')
        why = sorted((SRC / 'why').glob('*.jpg'))                       # the model's reasons, cut out of the last frame, for the card that comes out of the phone
        if why: last = Image.open(why[-1]); w, h = last.size; last.crop((int(.055 * w), int(.452 * h), int(.945 * w), int(.690 * h))).save(OUT.parent.parent / 'cap' / 'reason.png')
    else:
        for name in sorted(p.stem for p in SRC.glob('phone-*.png')): behind_glass(Image.open(SRC / f'{name}.png').convert('RGB')).save(OUT / f'{name}.png')
