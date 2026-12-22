"""Shared tools for the film's three-dimensional scenes. One unit is a decimetre or so; 30 frames a second, 120 beats a minute, so a beat is 15 frames.
Every scene is a module with NAME, LENGTH and build() -> pose(f): all movement is a function of the frame."""
import math, random, sys
from pathlib import Path
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

BEAT = 15
FONTS = Path('.')
INK, PAPER, RED, BLUE, YELLOW, PINK, GREEN, WHITE = '#141414', '#F3EDE1', '#FF3B14', '#1B34FF', '#FFB400', '#FF9EC4', '#00A06B', '#FFFFFF'

clamp = lambda x, a=0.0, b=1.0: max(a, min(b, x))
lerp = lambda a, b, x: a + (b - a) * x
mix = lambda a, b, x: tuple(lerp(p, q, x) for p, q in zip(a, b))
def go(f, a, b, ease='io'):
    x = clamp((f - a) / (b - a)) if b != a else float(f >= a)
    if ease == 'line': return x
    if ease == 'in': return x ** 3
    if ease == 'fall': return x * x
    if ease == 'out': return 1 - (1 - x) ** 4
    if ease == 'expo': return 1 if x >= 1 else 1 - 2 ** (-10 * x)
    if ease == 'back': c = 1.9; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2
    if ease == 'spring': return 1 if x >= 1 else 1 - math.exp(-5.5 * x) * math.cos(11 * x)
    if ease == 'snap': return 8 * x ** 4 if x < .5 else 1 - (-2 * x + 2) ** 4 / 2
    return x * x * (3 - 2 * x)
def rgb(value):
    value = value.lstrip('#'); parts = [int(value[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in parts)

def start(samples=64, scale=100):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene; scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
    for device in prefs.devices: device.use = device.type == 'OPTIX'
    c = scene.cycles; c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold, c.use_denoising, c.denoiser = 'GPU', samples, True, .02, True, 'OPTIX'
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.sample_clamp_indirect, c.caustics_reflective, c.caustics_refractive = 6, 3, 3, 4, 5, False, False
    r = scene.render; r.use_persistent_data = True; r.resolution_x, r.resolution_y, r.resolution_percentage, r.fps = 1920, 1080, scale, 30
    r.use_motion_blur, r.motion_blur_shutter = True, .5
    scene.view_settings.view_transform, scene.view_settings.look = 'Standard', 'None'
    r.image_settings.file_format, r.image_settings.color_mode = 'PNG' if scale <= 100 else 'JPEG', 'RGB'; r.image_settings.quality = 98      # PNG at 4K takes longer to write than to look at
    return scene

_materials = {}
def paint(color, rough=.42, coat=.25, metal=0.0, glow=0.0, name=None):
    key = (color, rough, coat, metal, glow)
    if key in _materials and not name: return _materials[key]
    m = bpy.data.materials.new(name or str(key)); m.use_nodes = True; n = m.node_tree.nodes['Principled BSDF']; c = rgb(color) if isinstance(color, str) else color
    n.inputs['Base Color'].default_value = (*c, 1); n.inputs['Roughness'].default_value, n.inputs['Metallic'].default_value = rough, metal; n.inputs['Coat Weight'].default_value, n.inputs['Coat Roughness'].default_value = coat, .12
    if glow: n.inputs['Emission Color'].default_value = (*c, 1); n.inputs['Emission Strength'].default_value = glow
    if not name: _materials[key] = m
    return m
def flat(color, name=None):
    """Printed ink or a painted wall: no shine at all."""
    return paint(color, 1.0, 0.0, name=name)
def plain(color):
    """One even colour whatever the light does, for surfaces that carry over a cut."""
    m = paint((0, 0, 0), 1, 0, name='plain'); n = m.node_tree.nodes['Principled BSDF']; n.inputs['Specular IOR Level'].default_value = 0; n.inputs['Emission Color'].default_value = (*rgb(color), 1); n.inputs['Emission Strength'].default_value = 1; return m
def picture(path, rough=.6, glow=.04, coat=0):
    m = bpy.data.materials.new(Path(path).stem); m.use_nodes = True; nodes, links = m.node_tree.nodes, m.node_tree.links; n = nodes['Principled BSDF']; t = nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(path)); t.interpolation = 'Cubic'; t.extension = 'EXTEND'
    links.new(t.outputs['Color'], n.inputs['Base Color']); n.inputs['Roughness'].default_value, n.inputs['Coat Weight'].default_value = rough, coat
    if glow: links.new(t.outputs['Color'], n.inputs['Emission Color']); n.inputs['Emission Strength'].default_value = glow
    return m

def hide(o, flag):
    """Hides an object with everything fixed to it."""
    o.hide_render = flag
    for child in o.children: hide(child, flag)
def link(item, parent=None): bpy.context.scene.collection.objects.link(item); item.parent = parent; return item
def empty(name='empty', parent=None): return link(bpy.data.objects.new(name, None), parent)
_fonts, _em = {}, {}
def font(name):
    if name not in _fonts: _fonts[name] = bpy.data.fonts.load({'main': 'C:/Windows/Fonts/HarmonyOS_Sans_SC_Bold.ttf'}.get(name, str(FONTS / (name + '.ttf')) if not str(name).endswith(('.ttf', '.TTF', '.otf')) else name))
    return _fonts[name]
def words(body, size=1.0, depth=.0, bevel=.0, face='SansBlack', material=None, align='CENTER', fat=0.0, parent=None, smooth=6, space=1.0, line=1.0):
    """Type as an object. It lies in the XY plane, reading up +Y, thickness along Z on both sides of zero."""
    if face != 'main' and face.startswith('S'):  # these fonts carry tall line metrics: make `size` the real size of a Chinese character
        if face not in _em:
            probe = bpy.data.curves.new('probe', 'FONT'); probe.body, probe.font, probe.size = '国', font(face), 1; item = link(bpy.data.objects.new('probe', probe)); bpy.context.view_layer.update(); _em[face] = .92 / max(.01, item.dimensions.y); bpy.data.objects.remove(item)
        size *= _em[face]
    c = bpy.data.curves.new(body[:12], 'FONT'); c.body, c.size, c.extrude, c.bevel_depth, c.bevel_resolution, c.offset, c.align_x = body, size, depth / 2, bevel, 3, fat, align
    c.font = font(face); c.resolution_u, c.space_character, c.space_line = smooth, space, line
    o = link(bpy.data.objects.new(body[:12], c), parent)
    if material: c.materials.append(material)
    return o
def sign(body, size, material, depth=.42, bevel=.02, face='SansBlack', align='LEFT', parent=None):
    """Type that stands on the floor like shop letters: foot near z=0, face to -Y. Returns a holder to move and scale."""
    holder = empty('sign', parent); o = words(body, size, depth, bevel, face, material, align, parent=holder, smooth=8); o.rotation_euler = (math.radians(90), 0, 0); o.location = (0, 0, size * .10); return holder
def meshed(o, origin=None):
    """Turns type into a mesh, optionally with the origin at the middle of its box ('box') or at the middle of its foot ('foot')."""
    dep = bpy.context.evaluated_depsgraph_get(); mesh = bpy.data.meshes.new_from_object(o.evaluated_get(dep)); new = bpy.data.objects.new(o.name, mesh); parent = o.parent; bpy.data.objects.remove(o); link(new, parent)
    if origin:
        xs, ys, zs = ([v.co[i] for v in mesh.vertices] for i in range(3)); cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2 if origin == 'box' else min(0, min(ys))
        mesh.transform(Matrix.Translation((-cx, -cy, 0)))
    return new
def letter(char, size=3.0, depth=.9, bevel=.05, material=None, fat=.028, face='main', origin='foot', stand=True):
    """A thick standing letter: foot on z=0, face to -Y."""
    o = meshed(words(char, size, depth - 2 * bevel, bevel, face, material, fat=fat * size / 3, smooth=16), origin)
    if stand: o.data.transform(Matrix.Rotation(math.radians(90), 4, 'X'))
    return o
def advance(text, size, face='main'):
    """How far each character moves the pen, measured on the type itself."""
    def reach(body): o = words(body, 1, face=face, align='LEFT'); bpy.context.view_layer.update(); value = max(corner[0] for corner in o.bound_box); bpy.data.objects.remove(o); return value
    base = reach('n'); known = {c: reach(c + 'n') - base for c in set(text)}
    return [known[c] * size for c in text]
def slab(w, d, h, material=None, bevel=.03, segments=4, name='slab', parent=None, at=(0, 0, 0), top=None):
    """A box with soft edges, centred. `top` is a second material for the upper face, mapped edge to edge."""
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.name = name; o.data.transform(Matrix.Diagonal((w, d, h, 1))); o.location = at; o.parent = parent
    if material: o.data.materials.append(material)
    if top:
        o.data.materials.append(top); uv = o.data.uv_layers.active or o.data.uv_layers.new()
        for p in o.data.polygons:
            if p.normal.z > .9:
                p.material_index = 1
                for i in p.loop_indices: v = o.data.vertices[o.data.loops[i].vertex_index].co; uv.data[i].uv = (v.x / w + .5, v.y / d + .5)
    if bevel: m = o.modifiers.new('bevel', 'BEVEL'); m.width, m.segments, m.limit_method, m.use_clamp_overlap = bevel, segments, 'ANGLE', True
    for p in o.data.polygons: p.use_smooth = False
    return o
def rounded(w, h, r, t, material, front=None, edge=.02, name='card', parent=None, count=10):
    """A plate with round corners in the XY plane, thickness along Z; `front` covers the +Z face edge to edge."""
    def ring(inset):
        out = []
        for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
            for i in range(count + 1): a = math.radians(a0 + 90 * i / count); out.append((cx + (r - inset) * math.cos(a), cy + (r - inset) * math.sin(a)))
        return out
    layers = [(edge, -t / 2), (0, -t / 2 + edge), (0, t / 2 - edge), (edge, t / 2)]; verts, faces, n = [], [], 4 * (count + 1)
    for inset, z in layers: verts += [(x, y, z) for x, y in ring(inset)]
    for k in range(3):
        for i in range(n): j = (i + 1) % n; faces.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    faces += [tuple(range(n))[::-1], tuple(3 * n + i for i in range(n))]
    mesh = bpy.data.meshes.new(name); mesh.from_pydata(verts, [], faces); mesh.update(); o = link(bpy.data.objects.new(name, mesh), parent); mesh.materials.append(material)
    if front:
        mesh.materials.append(front); p = mesh.polygons[-1]; p.material_index = 1; uv = mesh.uv_layers.new()
        for i in p.loop_indices: v = mesh.vertices[mesh.loops[i].vertex_index].co; uv.data[i].uv = (v.x / w + .5, v.y / h + .5)
    return o
def ground(color, size=400, z=0):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, z)); o = bpy.context.object; o.data.materials.append(flat(color)); return o
def cove(color, back=14, radius=9, width=300, front=-120, height=120):
    """A floor that bends up into a wall, so that the colour has no horizon."""
    profile = [(front, 0), (back - radius, 0)] + [(back - radius + radius * math.sin(a), radius - radius * math.cos(a)) for a in (math.radians(i * 3) for i in range(1, 31))] + [(back, height)]
    verts = [(x, y, z) for y, z in profile for x in (-width / 2, width / 2)]; faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(profile) - 1)]
    mesh = bpy.data.meshes.new('cove'); mesh.from_pydata(verts, [], faces); mesh.update()
    for p in mesh.polygons: p.use_smooth = True
    o = link(bpy.data.objects.new('cove', mesh)); mesh.materials.append(flat(color)); return o
def sun(power=2.5, direction=(-.55, .62, -1.0), soft=1.6, color=(1, .97, .92)):
    d = bpy.data.lights.new('sun', 'SUN'); d.energy, d.angle, d.color = power, math.radians(soft), color; o = link(bpy.data.objects.new('sun', d)); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector(direction).to_track_quat('-Z', 'Y'); return o
def sky(color=(1, 1, 1), power=.42, seen=None):
    """Even light from all around. `seen` is what the camera sees where nothing stands."""
    w = bpy.data.worlds.new('world'); bpy.context.scene.world = w; w.use_nodes = True; b = w.node_tree.nodes['Background']; b.inputs[0].default_value, b.inputs[1].default_value = (*(rgb(color) if isinstance(color, str) else color), 1), power
    if seen:
        nodes, links = w.node_tree.nodes, w.node_tree.links; path, blend, view = nodes.new('ShaderNodeLightPath'), nodes.new('ShaderNodeMixShader'), nodes.new('ShaderNodeBackground'); view.inputs[0].default_value = (*(rgb(seen) if isinstance(seen, str) else seen), 1)
        links.new(path.outputs['Is Camera Ray'], blend.inputs[0]); links.new(b.outputs[0], blend.inputs[1]); links.new(view.outputs[0], blend.inputs[2]); links.new(blend.outputs[0], nodes['World Output'].inputs['Surface'])
def screen(path, power=1.0):
    """A lit display: all of its light is its own."""
    m = bpy.data.materials.new('screen'); m.use_nodes = True; nodes, links = m.node_tree.nodes, m.node_tree.links; n = nodes['Principled BSDF']; t = nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(path)); t.interpolation = 'Cubic'; t.extension = 'EXTEND'
    n.inputs['Base Color'].default_value = (.004, .004, .005, 1); n.inputs['Roughness'].default_value = .06; links.new(t.outputs['Color'], n.inputs['Emission Color']); n.inputs['Emission Strength'].default_value = power; return m
def reel(folder, begin, power=.95):
    """A display that plays filmed frames (00000.jpg, 00001.jpg ...), the first of them at frame `begin`."""
    count = len(list(Path(folder).glob('*.jpg'))) - 1; m = screen(Path(folder) / '00001.jpg', power); node = next(n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE'); node.image.source = 'SEQUENCE'; use = node.image_user; use.frame_duration, use.frame_start, use.frame_offset, use.use_auto_refresh = count, begin, 0, True; return m
def handset(screens, height=14.6, body='#26272C', power=.95):
    """A phone standing on its foot, display to -Y. Returns the holder and one display per picture; show one at a time."""
    k = height / 14.632; holder = empty('phone'); shell = rounded(7.22 * k, 14.632 * k, 1.12 * k, .80 * k, paint(body, .24, .5, .9), None, .13 * k, parent=holder, count=20); shell.rotation_euler = (math.radians(90), 0, 0); shell.location = (0, 0, 7.316 * k); panes = []
    side = paint(body, .26, .3, .95)
    for x, z, length in ((3.635, 2.55, 1.55), (-3.635, 4.05, .55), (-3.635, 2.75, 1.02), (-3.635, 1.45, 1.02)): key = slab(.07 * k, .30 * k, length * k, side, .03 * k, 4, name='key', parent=holder, at=(x * k, 0, (7.316 + z) * k))
    for path in screens if isinstance(screens, (list, tuple)) else [screens]:
        pane = rounded(6.96 * k, 14.372 * k, .98 * k, .04 * k, paint('#050506', .1, 1), screen(path, power) if isinstance(path, (str, Path)) else path, .008 * k, parent=holder, count=20); pane.rotation_euler = (math.radians(90), 0, 0); pane.location = (0, -.41 * k, 7.316 * k); panes.append(pane)
    return holder, panes
MINT = '#12E6BE'
def giant_book():
    """A giant cloth book that falls across the lens: the end of one scene and the start of the next. Place it in front of the camera."""
    root = empty('cover'); cloth, gold, ink = plain('#173A2F'), plain('#D8AE55'), plain('#0E2A21'); slab(40, .6, 26, cloth, .1, 3, parent=root)
    for w, h, t in ((14.6, 7.6, .09), (14.0, 7.0, .03)):
        for x, z, a, b in ((0, h / 2, w, t), (0, -h / 2, w, t), (w / 2, 0, t, h), (-w / 2, 0, t, h)): slab(a + (t if b == t else 0), .02, b + (t if a == t else 0), gold, 0, parent=root, at=(x, -.32, z))
    for text, size, z, face in (('有据可查', 2.0, .15, 'SerifBlack'), ('10 篇论文，逐篇核对', .72, -1.9, 'SerifBold')): o = words(text, size, .02, 0, face, gold, parent=root); o.rotation_euler = (math.radians(90), 0, 0); o.location = (0, -.33, z)
    return root
class Dot:
    """The agent: a small bright ball that hops from place to place and gets things done."""
    def __init__(self, size=.5):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=size, segments=48, ring_count=24); self.item = bpy.context.object; self.item.name = 'dot'; self.item.data.materials.append(paint(MINT, .22, .8, glow=.38)); self.size = size
        for p in self.item.data.polygons: p.use_smooth = True
    def hop(self, f, stops, high=1.0, quick=13, show=0, gone=1e9):
        """stops: (frame of landing, place its underside rests on). It waits, crouches, leaps and squashes."""
        hide(self.item, not show <= f <= gone); r = self.size
        if f <= stops[0][0]: k = stops[0][0] - f; p = Vector(stops[0][1]) + Vector((0, 0, .075 * k * k)); squash = 1 + .10 * min(1, k / 5)
        else:
            i = max(n for n, s in enumerate(stops) if s[0] <= f); a = Vector(stops[i][1]); landed = stops[i][0]
            if i + 1 < len(stops):
                end, b = stops[i + 1][0], Vector(stops[i + 1][1]); start_ = max(landed + 3, end - max(quick, (b - a).length * .9))
            else: end = start_ = 1e9; b = a
            if f >= start_:
                x = (f - start_) / (end - start_); arc = 4 * x * (1 - x) * high * (1.0 + (b - a).length * .22); p = a.lerp(b, x) + Vector((0, 0, arc)); squash = 1 + .16 * abs(2 * x - 1)
            else:
                k = f - landed; bounce = .34 * high * abs(math.sin(min(k, 14) / 14 * math.pi)) * math.exp(-k / 9) if k < 14 else 0; crouch = go(f, start_ - 4, start_) if start_ < 1e8 else 0; p = a + Vector((0, 0, bounce)); squash = 1 - .34 * math.exp(-k / 2.0) * math.cos(k * .9) - .24 * crouch
        self.item.location = p + Vector((0, 0, r * squash)); self.item.scale = (1 / math.sqrt(max(.3, squash)),) * 2 + (squash,)
        return p
class Finger:
    """Where a finger lands: a soft white button that comes down, and a ring that runs out."""
    def __init__(self, size=.5, parent=None, color=WHITE, trace=None):
        self.trace = trace; self.root = empty('finger', parent); self.dot = rounded(size * 2, size * 2, size * .999, size * .55, paint(color, .35, .3), None, size * .2, parent=self.root, count=12); self.ring = link(self._ring(size), self.root); self.size = size
    def _ring(self, r):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=r * .07, major_segments=48, minor_segments=8); o = bpy.context.object; bpy.context.scene.collection.objects.unlink(o); o.data.materials.append(paint(self.trace, .5, 0, glow=.2) if self.trace else paint(WHITE, .5, 0, glow=.6)); return o
    def at(self, f, taps, lead=9, stay=5):
        """taps: frames it touches. Local +Z is up from the surface."""
        near = min(taps, key=lambda t: abs(f - t)); first, last_ = taps[0], taps[-1]; shown = go(f, first - lead, first - 2, 'back') * (1 - go(f, last_ + stay, last_ + stay + 5, 'in')); lift = min([abs(f - t) for t in taps]); gap = self.size * (.30 + 1.9 * min(1, lift / 4) ** 1.4)
        self.dot.scale = (shown + 1e-4,) * 3; self.dot.location = (0, 0, gap); self.dot.hide_render = shown <= 0; k = [f - t for t in taps if 0 <= f - t < 12]; self.ring.hide_render = not k
        if k: g = 1 - (1 - k[-1] / 12) ** 3; self.ring.scale = (.6 + 2.0 * g, .6 + 2.0 * g, max(.05, 1 - g)); self.ring.location = (0, 0, self.size * .1)
def studio(color='#0B0C0E', back=30, rough=.34):
    """A dark room with a floor that shines a little."""
    o = cove(color, back=back, radius=14); o.data.materials[0] = paint(color, rough, .0, name='studio'); return o
def real(kind):
    """Materials for the photographed scenes."""
    key = 'real ' + kind
    if key in bpy.data.materials: return bpy.data.materials[key]
    m = bpy.data.materials.new(key); m.use_nodes = True; nodes, links = m.node_tree.nodes, m.node_tree.links; n = nodes['Principled BSDF']
    def set_(color, rough, metal=0, coat=0, **more):
        n.inputs['Base Color'].default_value = (*rgb(color), 1); n.inputs['Roughness'].default_value = rough; n.inputs['Metallic'].default_value = metal; n.inputs['Coat Weight'].default_value = coat; n.inputs['Coat Roughness'].default_value = .04
        for k, v in more.items(): n.inputs[k.replace('_', ' ')].default_value = v
    def bump(scale, strength, stretch=(1, 1, 1), kind_='NOISE', distance=.02):
        c, mp, b = nodes.new('ShaderNodeTexCoord'), nodes.new('ShaderNodeMapping'), nodes.new('ShaderNodeBump'); t = nodes.new({'NOISE': 'ShaderNodeTexNoise', 'WAVE': 'ShaderNodeTexWave', 'VORONOI': 'ShaderNodeTexVoronoi'}[kind_]); t.inputs['Scale'].default_value = scale; mp.inputs['Scale'].default_value = stretch; b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = strength, distance
        links.new(c.outputs['Object'], mp.inputs['Vector']); links.new(mp.outputs['Vector'], t.inputs['Vector']); links.new(t.outputs[0], b.inputs['Height']); links.new(b.outputs['Normal'], n.inputs['Normal']); return t, mp
    def ramp(source, stops):
        r = nodes.new('ShaderNodeValToRGB'); e = r.color_ramp.elements
        while len(e) < len(stops): e.new(.5)
        for item, (at, color) in zip(e, stops): item.position = at; item.color = (*rgb(color), 1)
        links.new(source, r.inputs['Fac']); links.new(r.outputs['Color'], n.inputs['Base Color'])
    if kind == 'chrome': set_('#E8EAEE', .06, 1)
    if kind == 'steel': set_('#C9CDD3', .24, 1); bump(9, .10, (1, 60, 60))
    if kind == 'brass': set_('#D9A548', .17, 1); bump(6, .05, (1, 40, 40))
    if kind == 'gold': set_('#FFC24A', .10, 1)
    if kind == 'copper': set_('#E08A5F', .2, 1)
    if kind == 'lacquer': set_('#D3150B', .22, 0, 1.0)
    if kind == 'black': set_('#0A0A0C', .18, 0, 1.0)
    if kind == 'porcelain': set_('#F6F4EE', .16, 0, .8, Subsurface_Weight=.15)
    if kind == 'glass': set_('#FFFFFF', .02, 0, 0, Transmission_Weight=1.0, IOR=1.48)
    if kind == 'jade': set_('#2FA57A', .18, 0, .6, Subsurface_Weight=.6, Subsurface_Scale=.35)
    if kind == 'rubber': set_('#2A5BFF', .55, 0, .1)
    if kind == 'clay': set_('#C96A46', .85); bump(14, .25)
    if kind == 'velvet': set_('#6B1030', .9, 0, 0, Sheen_Weight=1.0, Sheen_Roughness=.35); n.inputs['Sheen Tint'].default_value = (1, .45, .6, 1); bump(90, .25)
    if kind == 'felt': set_('#F2A900', .95, 0, 0, Sheen_Weight=.7); bump(60, .5)
    if kind == 'concrete': set_('#A7A6A2', .82); t, _ = bump(7, .35); ramp(t.outputs[0], [(.35, '#8E8D8A'), (.65, '#B9B8B4')])
    if kind == 'marble':
        set_('#F1EFEA', .12, 0, .5); t, _ = bump(1.6, 0); t.inputs['Detail'].default_value, t.inputs['Distortion'].default_value = 12, 2.6; ramp(t.outputs[0], [(.44, '#F3F1EC'), (.5, '#77787C'), (.535, '#EDEBE6')])
    if kind in ('walnut', 'oak'):
        dark, mid, pale = ('#24130A', '#4A2A17', '#6E4426') if kind == 'walnut' else ('#8A6238', '#B98C57', '#D9B483'); set_(mid, .38, 0, .35); t, mp = bump(1.5, .12, (.22, 2.6, 2.6)); t.inputs['Detail'].default_value, t.inputs['Distortion'].default_value = 14, 1.4; ramp(t.outputs[0], [(.30, dark), (.5, mid), (.72, pale)])
    if kind.startswith('cloth'): set_('#' + kind[5:], .78, 0, 0, Sheen_Weight=.35); bump(34, .32, kind_='VORONOI', distance=.01)
    if kind == 'pages': set_('#EFE6D2', .9); bump(1, .5, (.01, .01, 70), 'WAVE')
    if kind == 'foil': set_('#F1C96B', .25, 1)
    return m
def panel(size, power, at, to=(0, 0, 0), color=(1, 1, 1)):
    d = bpy.data.lights.new('panel', 'AREA'); d.shape, d.size, d.size_y, d.energy, d.color = 'RECTANGLE', *size, power, color; o = link(bpy.data.objects.new('panel', d)); o.location = at; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y'); return o

class Camera:
    def __init__(self, lens=40, stop=None):
        self.data = bpy.data.cameras.new('camera'); self.item = link(bpy.data.objects.new('camera', self.data)); bpy.context.scene.camera = self.item; self.data.lens, self.data.clip_start, self.data.clip_end = lens, .05, 2000; self.item.rotation_mode = 'QUATERNION'; self.lens = lens
        if stop: self.data.dof.use_dof = True; self.data.dof.aperture_fstop = stop / 10
        self.stop = stop
    def aim(self, at, to, roll=0.0, lens=None, focus=None, up=(0, 0, 1)):
        at, to = Vector(at), Vector(to); d = (to - at).normalized(); right = d.cross(Vector(up)).normalized(); real = right.cross(d); m = Matrix((right, real, -d)).transposed()
        self.item.location = at; self.item.rotation_quaternion = m.to_quaternion() @ Quaternion((0, 0, 1), roll)
        if lens: self.data.lens = lens
        if self.stop: self.data.dof.focus_distance = focus if focus else (to - at).length
def shake(f, hits, size=.12, fade=7.0):
    """Knocks that die away: a list of (frame, strength)."""
    x = y = r = 0.0
    for i, (at, power) in enumerate(hits):
        if f < at or f > at + 30: continue
        k = f - at; a = power * size * math.exp(-k / fade * 1.6); x += a * math.sin(k * 2.3 + i * 1.7); y += a * math.cos(k * 2.9 + i); r += a * .05 * math.sin(k * 2.0 + i)
    return x, y, r

def bake(pose, first, last):
    """Runs the pose for every frame and keys whatever moved, so that motion blur is real."""
    items = [o for o in bpy.context.scene.objects]; seen = {}
    def state(o):
        d = o.data; extra = ()
        if o.type == 'CAMERA': extra = (d.lens, d.dof.focus_distance)
        if o.type == 'LIGHT': extra = (d.energy,)
        return (*o.location, *(o.rotation_quaternion if o.rotation_mode == 'QUATERNION' else o.rotation_euler), *o.scale, *extra)
    frames = range(first - 1, last + 2); record = {o: [] for o in items}; hidden = {o: [] for o in items}
    for f in frames:
        pose(f)
        for o in items: record[o].append(state(o)); hidden[o].append(o.hide_render)
    def curves(owner, path, columns, constant=False):
        for index, column in columns:
            if max(column) - min(column) < 1e-6: continue
            owner.keyframe_insert(path, index=index, frame=first) if index >= 0 else owner.keyframe_insert(path, frame=first)
            action = owner.animation_data.action; bag = action.layers[0].strips[0].channelbag(owner.animation_data.action_slot) if hasattr(action, 'layers') and action.layers else action
            curve = next(c for c in bag.fcurves if c.data_path == path and (index < 0 or c.array_index == index)); curve.keyframe_points.clear(); curve.keyframe_points.add(len(column))
            curve.keyframe_points.foreach_set('co', [v for f, value in zip(frames, column) for v in (f, value)]); curve.keyframe_points.foreach_set('interpolation', [0 if constant else 1] * len(column)); curve.update()
    for o in items:
        rows = list(zip(*record[o])); n = 4 if o.rotation_mode == 'QUATERNION' else 3
        curves(o, 'location', [(i, rows[i]) for i in range(3)]); curves(o, 'rotation_quaternion' if n == 4 else 'rotation_euler', [(i, rows[3 + i]) for i in range(n)]); curves(o, 'scale', [(i, rows[3 + n + i]) for i in range(3)])
        if o.type == 'CAMERA': curves(o.data, 'lens', [(-1, rows[6 + n])]); curves(o.data.dof, 'focus_distance', []) if False else None; 
        if o.type == 'CAMERA' and o.data.dof.use_dof:
            for f, value in zip(frames, rows[7 + n]): o.data.dof.focus_distance = value; o.data.dof.keyframe_insert('focus_distance', frame=f)
        if o.type == 'LIGHT': curves(o.data, 'energy', [(-1, rows[6 + n])])
        if len(set(hidden[o])) > 1:
            last_value = None
            for f, value in zip(frames, hidden[o]):
                if value != last_value: o.hide_render = value; o.keyframe_insert('hide_render', frame=f); last_value = value
def film(pose, out, first, last, step=1):
    """Renders the frames that are not there yet."""
    out = Path(out); out.mkdir(parents=True, exist_ok=True); scene = bpy.context.scene; bake(pose, first, last)
    kind = 'png' if scene.render.image_settings.file_format == 'PNG' else 'jpg'; todo = [f for f in range(first, last + 1, step) if not (out / f'{f:05d}.{kind}').exists()]
    for f in todo: scene.frame_set(f); scene.render.filepath = str(out / f'{f:05d}.{kind}'); bpy.ops.render.render(write_still=True)
def simulate(active, passive, frames, kick=None, substeps=12, before=None):
    """Lets things fall. active: {object: dict(mass, friction, bounce, shape)}; returns {object: [(location, quaternion), ...]} for frames 0..n."""
    scene = bpy.context.scene; bpy.ops.rigidbody.world_add(); world = scene.rigidbody_world; world.substeps_per_frame, world.solver_iterations, world.time_scale = substeps, 24, 1.0; world.point_cache.frame_start, world.point_cache.frame_end = 1, frames + 2
    world.collection = bpy.data.collections.new('bodies')
    for o, options in list(active.items()) + list(passive.items()):
        world.collection.objects.link(o); body = o.rigid_body; body.type = 'ACTIVE' if o in active else 'PASSIVE'; body.collision_shape = options.get('shape', 'BOX' if o in active else 'MESH'); body.friction, body.restitution = options.get('friction', .5), options.get('bounce', .15); body.collision_margin = options.get('margin', .01); body.use_margin = True
        if o in active: body.mass = options.get('mass', 1); body.linear_damping, body.angular_damping = options.get('drag', .04), options.get('spin', .1)
        if options.get('moves'): body.kinematic = True
    track = {o: [] for o in active}
    for f in range(1, frames + 2):
        if before: before(f - 1)
        scene.frame_set(f); dep = bpy.context.evaluated_depsgraph_get()
        for o in active: m = o.evaluated_get(dep).matrix_world; track[o].append((m.to_translation(), m.to_quaternion()))
    bpy.ops.rigidbody.world_remove()
    for o in active: o.rotation_mode = 'QUATERNION'
    return track
def follow(o, track, f):
    f = clamp(f, 0, len(track) - 1); i = int(f); j = min(i + 1, len(track) - 1); x = f - i; o.location = track[i][0].lerp(track[j][0], x); o.rotation_quaternion = track[i][1].slerp(track[j][1], x)
