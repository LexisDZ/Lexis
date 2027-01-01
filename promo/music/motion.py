"""blender -b --factory-startup -P promo/music/motion.py -- <scene> <work folder of the film> : where everything in a scene is, frame by frame,
seen from the camera. Writes motion/<scene>.npz here; after all scenes, pack.py puts them together for score2.py."""
import sys, importlib, json, math
sys.dont_write_bytecode = True
from pathlib import Path
import numpy as np, bpy
from mathutils import Vector
HERE = Path(__file__).parent; sys.path.insert(0, str(HERE.parent / 'world')); (HERE / 'motion').mkdir(exist_ok=True); import kit
name, WORK = sys.argv[sys.argv.index('--') + 1:][:2]; WORK = Path(WORK)
bpy.ops.wm.read_factory_settings(use_empty=True); r = bpy.context.scene.render; r.resolution_x, r.resolution_y, r.fps = 1920, 1080, 30
kit.FONTS = WORK / 'font'; scene = importlib.import_module(name); scene.WORK = WORK; pose = scene.build(); L = scene.LENGTH
found, camera, plain = {}, None, {}
def walk(label, v, deep=0):
    global camera
    if isinstance(v, bpy.types.Object): found.setdefault(v.name, label); return
    if isinstance(v, kit.Dot): walk(label, v.item); return
    if isinstance(v, kit.Finger): walk(label + '.root', v.root); walk(label + '.dot', v.dot); walk(label + '.ring', v.ring); return
    if isinstance(v, kit.Camera): camera = v; return
    if deep > 5: return
    if callable(v) and getattr(v, '__closure__', None): 
        for n, c in zip(v.__code__.co_freevars, v.__closure__):
            try: walk(n, c.cell_contents, deep + 1)
            except ValueError: pass
        return
    if isinstance(v, dict):
        for k, w in v.items(): walk(f'{label}[{k if not isinstance(k, bpy.types.Object) else k.name}]', w, deep + 1)
    elif isinstance(v, (list, tuple)) and len(v) < 4000:
        for i, w in enumerate(v):
            if isinstance(w, (int, float, str, Vector)): continue
            walk(f'{label}[{i}]', w, deep + 1)
walk('pose', pose)
items = [(o, label) for n, label in found.items() if (o := bpy.data.objects.get(n)) and o.type in ('MESH', 'FONT', 'EMPTY', 'CURVE')]
bpy.context.view_layer.update()
def box(o):
    """the middle and size of an object with its children, in its own space"""
    pts = []
    def add(x, m):
        if x.type != 'EMPTY': pts.extend(m @ Vector(c) for c in x.bound_box)
        for ch in x.children: add(ch, m @ ch.matrix_basis)
    add(o, __import__('mathutils').Matrix()); 
    if not pts: return Vector((0, 0, 0)), Vector((0, 0, 0))
    lo, hi = [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]; return Vector([(a + b) / 2 for a, b in zip(lo, hi)]), Vector([b - a for a, b in zip(lo, hi)])
boxes = [box(o) for o, _ in items]; N = len(items); T = L
at = np.zeros((T, N, 3), np.float32); see = np.zeros((T, N, 3), np.float32); vis = np.zeros((T, N), bool); scl = np.zeros((T, N, 3), np.float32); rot = np.zeros((T, N, 4), np.float32); cam = np.zeros((T, 8), np.float32)
for f in range(T):
    pose(f); bpy.context.view_layer.update(); m = camera.item.matrix_world.inverted(); lens = camera.data.lens; cam[f, :3] = camera.item.location; cam[f, 3:7] = camera.item.rotation_quaternion; cam[f, 7] = lens
    for i, (o, _) in enumerate(items):
        p = o.matrix_world @ boxes[i][0]; q = m @ p; d = -q.z; at[f, i] = p; see[f, i] = (q.x / max(d, 1e-3) * lens / 18, q.y / max(d, 1e-3) * lens / 18, d); vis[f, i] = not o.hide_render; s = o.matrix_world.to_scale(); scl[f, i] = s; rot[f, i] = o.matrix_world.to_quaternion()
def stuff(o):
    out = [m.name for m in getattr(o.data, 'materials', []) if m] if o.data else []
    for c in o.children: out += stuff(c)
    return out
what = np.array(['|'.join(dict.fromkeys(stuff(o))) for o, _ in items])
np.savez_compressed(HERE / 'motion' / f'{name}.npz', labels=np.array([l for _, l in items]), names=np.array([o.name for o, _ in items]), size=np.array([list(b[1]) for b in boxes], np.float32), at=at, see=see, vis=vis, scale=scl, rot=rot, cam=cam, what=what)
print('MOTION', name, T, 'frames', N, 'objects')
