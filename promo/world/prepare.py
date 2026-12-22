"""Everything the scenes need besides the screens themselves. python promo/world/prepare.py <work dir>
<work>/cap holds the light captures (capture.mjs), <work>/tex the phone screens (phone_textures.py)."""
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from PIL import Image

work = Path(sys.argv[1]); (work / 'font').mkdir(parents=True, exist_ok=True)
# Blender cannot pick a weight inside a variable font, so cut the four that are used. Noto is under the OFL.
for name, source, weight in (('SansBlack', 'NotoSansSC-VF.ttf', 900), ('SansBold', 'NotoSansSC-VF.ttf', 700), ('SerifBlack', 'NotoSerifSC-VF.ttf', 900), ('SerifBold', 'NotoSerifSC-VF.ttf', 700)):
    target = work / 'font' / f'{name}.ttf'
    if not target.exists(): instancer.instantiateVariableFont(TTFont(f'C:/Windows/Fonts/{source}'), {'wght': weight}).save(target)
# Light cards are partly see-through in the app; as objects they need to be solid.
for path in (work / 'cap').glob('*.png'):
    image = Image.open(path)
    if image.mode == 'RGBA': solid = Image.new('RGBA', image.size, (255, 255, 255, 255)); solid.alpha_composite(image); solid.convert('RGB').save(path)
print('fonts and cards ready in', work)
