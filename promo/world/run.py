"""blender -b --factory-startup -P run.py -- <scene> <work dir> <out> [first] [last] [step] [scale] [samples]"""
import importlib, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import kit
args = sys.argv[sys.argv.index('--') + 1:]; name, work, out = args[0], Path(args[1]), args[2]; num = lambda i, d: int(args[i]) if len(args) > i else d
kit.FONTS = work / 'font'; scene = importlib.import_module(name); scene.WORK = work
first, last, step = num(3, 0), num(4, scene.LENGTH - 1), num(5, 1); kit.start(num(7, getattr(scene, 'SAMPLES', 20)), num(6, 100))
began = time.time(); pose = scene.build(); built = time.time(); kit.film(pose, out, first, last, step); print(f'DONE {name}: build {built - began:.0f} s, render {time.time() - built:.0f} s for {len(range(first, last + 1, step))} frames')
