"""Game art the AI game maker was missing (exec after asset_lab.py): fruit + sliced halves + juice splats,
shop, racing / track, city (lane runners) and snake pieces. Same cartoon look: toon() colours, outline at
render time. Built at a convenient lab scale; build_games.py records each item's real size in metres.
Side-view things that travel (karts, the snake head) face Blender +X; everything else shows its good
side to Blender -Y (the camera side, which exports as glTF +Z)."""
import math
import bpy
from mathutils import Vector

# ---------------------------------------------------------------- helpers

def _to_mesh(ob, name, mat=None, smooth=True):
    """Turns a curve / text object into a plain mesh object (keeps its placement)."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    o = _link(bpy.data.objects.new(name, me))
    o.matrix_world = ob.matrix_world.copy()
    bpy.data.objects.remove(ob, do_unlink=True)
    me.materials.clear()
    if mat:
        me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = smooth
    return o


def text_mesh(name, body, loc, size, depth, mat, rot=(90, 0, 0)):
    """Extruded text; with the default rot it stands in XZ, reading from -Y."""
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = body
    cu.size = size
    cu.extrude = depth
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.bevel_depth = depth * 0.25
    ob = _link(bpy.data.objects.new(name + " txt", cu))
    ob.location = loc
    ob.rotation_euler = [math.radians(a) for a in rot]
    bpy.context.view_layer.update()
    return _to_mesh(ob, name, mat, smooth=False)


def tube(name, pts, radius, mat, radii=None, res=6):
    """A round tube along points (radii scale the radius per point)."""
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    sp = cu.splines.new('POLY')
    sp.points.add(len(pts) - 1)
    for i, (p, c) in enumerate(zip(sp.points, pts)):
        p.co = (c[0], c[1], c[2], 1)
        if radii:
            p.radius = radii[i]
    ob = _link(bpy.data.objects.new(name + " crv", cu))
    bpy.context.view_layer.update()
    return _to_mesh(ob, name, mat)


def half_of(make_parts, flesh_parts, name, seeds=()):
    """A sliced half: the back half (y >= 0) of the fruit, its cut face at y = 0 looking at -Y (the front),
    covered by the flesh (inner shapes cut a hair in front) and seeds on top."""
    parts = []
    for p in make_parts():
        cut(p, (0, 0, 0), (0, -1, 0), keep='below', fill=True)
        parts.append(p)
    for p in flesh_parts():
        cut(p, (0, -0.006, 0), (0, -1, 0), keep='below', fill=True)
        parts.append(p)
    parts += list(seeds)
    return join(parts, name)


def ring_of(n, r, z, y, size, mat, name, start=0.0):
    return [sphere(f"{name}{i}", (math.cos(start + i / n * math.tau) * r, y, z + math.sin(start + i / n * math.tau) * r), size, mat) for i in range(n)]

# ---------------------------------------------------------------- fruit (whole: z up, about 1 unit)

FRUIT = {
    # id: (peel, flesh, seed)
    'apple': ('#E8473C', '#FFF4CC', '#5A3A22'),
    'orange': ('#FF9A1F', '#FFB347', '#FFE0A0'),
    'lemon': ('#FFE14D', '#FFE866', '#FFFBE0'),
    'banana': ('#FFD93D', '#FFF4CC', '#B89A5A'),
    'pear': ('#B5D334', '#FBF6D8', '#5A3A22'),
    'strawberry': ('#E8334A', '#FF8A9A', '#FFE27A'),
    'cherries': ('#C8102E', '#FF6B7A', '#F2D9A0'),
    'pineapple': ('#F2B33D', '#FFE27A', '#FFF4CC'),
    'grapes': ('#8E44AD', '#D6F0A0', '#7FA04A'),
    'kiwi': ('#8B5A3B', '#8BD34E', '#1E1A26'),
    'watermelon': ('#3FBF6A', '#FF5A6A', '#1E1A26'),
}


def _leaf(name, loc, rot=(0, 0, 0), size=(0.28, 0.06, 0.13)):
    return sphere(name, loc, size, toon('#3FBF6A'), rot=rot)


def _stem(name, loc, h=0.22, rot=(0, 15, 0)):
    return cylinder(name, loc, (0.05, 0.05, h), toon('#6B3A2A'), rot=rot)


def fruit_parts(kind, inner=1.0, mat=None):
    """The fruit's body shapes; inner < 1 gives the flesh shapes (smaller, flesh coloured, no leaves)."""
    peel, flesh, _ = FRUIT[kind]
    m = mat or toon(peel if inner == 1.0 else flesh)
    k = inner
    if kind == 'apple':
        return [sphere("apple body", (0, 0, 0.46), (k, k * 0.98, k * 0.9), m)]
    if kind == 'orange':
        return [sphere("orange body", (0, 0, 0.5), (k, k, k * 0.96), m)]
    if kind == 'lemon':
        return [sphere("lemon body", (0, 0, 0.42), (k * 1.2, k * 0.85, k * 0.84), m),
                sphere("lemon tipL", (-0.6, 0, 0.42), (k * 0.25, k * 0.22, k * 0.22), m),
                sphere("lemon tipR", (0.6, 0, 0.42), (k * 0.25, k * 0.22, k * 0.22), m)]
    if kind == 'pear':
        return [sphere("pear base", (0, 0, 0.42), (k * 0.9, k * 0.9, k * 0.84), m),
                sphere("pear top", (0, 0, 0.9), (k * 0.56, k * 0.56, k * 0.7), m)]
    if kind == 'strawberry':
        return [sphere("straw top", (0, 0, 0.72), (k * 0.9, k * 0.9, k * 0.6), m),
                cone("straw tip", (0, 0, 0.42), (k, k, k * 0.82), m, r1=0.1, r2=0.45)]
    if kind == 'pineapple':
        return [sphere("pine body", (0, 0, 0.6), (k * 0.85, k * 0.85, k * 1.2), m)]
    if kind == 'kiwi':
        return [sphere("kiwi body", (0, 0, 0.4), (k * 0.82, k * 1.0, k * 0.8), m)]
    if kind == 'watermelon':
        return [sphere("melon body", (0, 0, 0.62), (k * 1.5, k * 1.24, k * 1.24), m)]
    if kind == 'cherries':
        return [sphere("cherry L", (-0.25, 0, 0.3), (k * 0.6, k * 0.6, k * 0.56), m),
                sphere("cherry R", (0.3, 0, 0.26), (k * 0.56, k * 0.56, k * 0.52), m)]
    raise ValueError(kind)


def make_fruit(kind, name):
    peel, flesh, seed = FRUIT[kind]
    if kind == 'banana':
        return make_banana(name)
    if kind == 'grapes':
        return make_grapes(name)
    parts = fruit_parts(kind)
    if kind == 'apple':
        parts += [_stem(name + " stem", (0.02, 0, 0.95)), _leaf(name + " leaf", (0.17, 0, 0.98), (0, -25, 0))]
    elif kind == 'orange':
        parts += [_leaf(name + " leaf", (0.15, 0, 0.98), (0, -20, 0)),
                  sphere(name + " navel", (0, -0.0, 0.98), (0.1, 0.1, 0.04), toon('#E07A10'))]
    elif kind == 'pear':
        parts += [_stem(name + " stem", (0.03, 0, 1.3), 0.25), _leaf(name + " leaf", (0.18, 0, 1.3), (0, -30, 0))]
    elif kind == 'strawberry':
        for i in range(6):
            a = i / 6 * math.tau
            parts.append(sphere(f"{name} sepal{i}", (math.cos(a) * 0.22, math.sin(a) * 0.22, 1.0), (0.3, 0.12, 0.05), toon('#3FBF6A'), rot=(0, 0, math.degrees(a))))
        parts.append(_stem(name + " stem", (0, 0, 1.08), 0.16, (0, 0, 0)))
        for i, (x, z) in enumerate(((-0.2, 0.75), (0.15, 0.8), (0, 0.55), (-0.25, 0.45), (0.22, 0.5), (0.05, 0.3), (0.3, 0.72), (-0.08, 0.92))):
            y = -math.sqrt(max(0.0, 0.2 - x * x * 0.9 - (z - 0.65) ** 2 * 0.5)) - 0.18
            parts.append(sphere(f"{name} seed{i}", (x, y, z), (0.05, 0.03, 0.07), toon(seed)))
    elif kind == 'pineapple':
        dark = toon('#C98A2A')
        for row in range(6):
            for col in range(9):
                a = (col + (row % 2) * 0.5) / 9 * math.tau
                z = 0.15 + row * 0.19
                r = 0.425 * math.sqrt(max(0.0, 1 - ((z - 0.6) / 0.6) ** 2)) + 0.005
                parts.append(sphere(f"{name} eye{row}{col}", (math.cos(a) * r, math.sin(a) * r, z), (0.07, 0.07, 0.07), dark))
        for i in range(7):
            a = i / 7 * math.tau
            tilt = 25 if i % 2 else 12
            parts.append(cone(f"{name} leaf{i}", (math.cos(a) * 0.08, math.sin(a) * 0.08, 1.38), (0.16, 0.06, 0.75), toon('#3FBF6A'),
                              rot=(math.sin(a) * -tilt, math.cos(a) * tilt, 0), r1=0.5, r2=0.0))
    elif kind == 'kiwi':
        parts.append(sphere(name + " nub", (0, -0.0, 0.8), (0.1, 0.1, 0.05), toon('#5A3A22')))
        for i in range(14):
            a, b = i * 2.4, (i % 5) * 0.35 - 0.7
            x, z = math.cos(a) * 0.3 * math.cos(b), 0.4 + math.sin(b) * 0.28
            y = -0.5 * math.sqrt(max(0.0, 1 - (x / 0.41) ** 2 - ((z - 0.4) / 0.4) ** 2)) - 0.005
            parts.append(sphere(f"{name} fuzz{i}", (x, y, z), (0.06, 0.03, 0.04), toon('#A8794F')))
    elif kind == 'watermelon':
        dark = toon('#2B8A4A')
        for i in range(7):  # stripes: thin lunes of a slightly bigger melon, meeting at the ends
            parts.append(sphere(f"{name} stripe{i}", (0, 0, 0.62), (1.53, 0.5, 1.28), dark, rot=(i / 7 * 180, 0, 0)))
    elif kind == 'cherries':
        parts += [tube(name + " stemL", [(-0.22, 0, 0.55), (-0.12, 0, 0.9), (0.02, 0, 1.15)], 0.03, toon('#5A7A2A')),
                  tube(name + " stemR", [(0.28, 0, 0.5), (0.2, 0, 0.85), (0.04, 0, 1.15)], 0.03, toon('#5A7A2A')),
                  _leaf(name + " leaf", (0.2, 0, 1.15), (0, -20, 0), (0.3, 0.06, 0.14)),
                  sphere(name + " shineL", (-0.36, -0.22, 0.42), (0.1, 0.08, 0.12), toon('#FF7A8A', glow=0.2))]
    if kind == 'apple':
        parts.append(sphere(name + " shine", (-0.26, -0.36, 0.64), (0.12, 0.08, 0.16), toon('#FF9A8A', glow=0.2), rot=(0, 0, -20)))
    return join(parts, name)


def make_banana(name, half=False):
    peel, flesh, _ = FRUIT['banana']
    n = 18
    pts, rad = [], []
    for i in range(n):
        t = -1 + 2 * i / (n - 1)
        pts.append((t * 0.9, 0, 0.45 - 0.35 * t * t))
        rad.append(max(0.25, 1 - abs(t) ** 2.5))
    body = tube(name + " body", pts, 0.2, toon(peel), radii=rad, res=8)
    tipA = cylinder(name + " stalk", (pts[-1][0] + 0.06, 0, pts[-1][2] + 0.05), (0.08, 0.08, 0.18), toon('#6B4A2A'), rot=(0, 50, 0))
    tipB = sphere(name + " end", (pts[0][0] - 0.02, 0, pts[0][2] + 0.01), (0.08, 0.08, 0.08), toon('#5A3A22'))
    if not half:
        return join([body, tipA, tipB], name)
    # The right half, cut across: the cut face at x = 0 looks at -X; turned so the face shows to the front.
    cut(body, (0, 0, 0), (-1, 0, 0), keep='below', fill=True)
    inner = tube(name + " flesh", pts, 0.17, toon(flesh), radii=rad, res=8)
    cut(inner, (-0.006, 0, 0), (-1, 0, 0), keep='below', fill=True)
    o = join([body, inner, tipA], name)
    o.rotation_euler = (0, 0, math.radians(65))  # the cut face (-X) turns towards the front (-Y)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return join([o], name)


def make_grapes(name, half=False):
    peel, flesh, _ = FRUIT['grapes']
    spots = []
    rows = [(4, 0.95), (4, 0.78), (3, 0.6), (3, 0.43), (2, 0.27), (1, 0.12)]
    for r, (cnt, z) in enumerate(rows):
        for c in range(cnt):
            x = (c - (cnt - 1) / 2) * 0.27 + (0.04 if r % 2 else 0)
            spots.append((x, z))
    parts = []
    for i, (x, z) in enumerate(spots):
        g = sphere(f"{name} grape{i}", (x, 0, z), (0.3, 0.3, 0.3), toon(peel))
        if half:
            cut(g, (0, 0, 0), (0, -1, 0), keep='below', fill=True)
            f = sphere(f"{name} flesh{i}", (x, 0, z), (0.25, 0.25, 0.25), toon(flesh))
            cut(f, (0, -0.006, 0), (0, -1, 0), keep='below', fill=True)
            parts += [g, f, sphere(f"{name} pip{i}", (x, -0.008, z), (0.05, 0.01, 0.08), toon('#A8C070'))]
        else:
            parts += [g, sphere(f"{name} shine{i}", (x - 0.05, -0.12, z + 0.06), (0.06, 0.04, 0.07), toon('#C59AE0', glow=0.2))]
    parts += [tube(name + " stem", [(0, 0, 1.05), (0.02, 0, 1.2), (0.1, 0, 1.3)], 0.035, toon('#6B4A2A'))]
    if not half:
        parts.append(_leaf(name + " leaf", (0.28, 0.05, 1.22), (0, -20, 0), (0.36, 0.06, 0.2)))
    return join(parts, name)


def make_fruit_half(kind, name):
    peel, flesh, seed = FRUIT[kind]
    if kind == 'banana':
        return make_banana(name, half=True)
    if kind == 'grapes':
        return make_grapes(name, half=True)
    fm = toon(flesh)
    sm = toon(seed)
    seeds = []
    y = -0.012
    if kind == 'apple':
        seeds = [sphere(f"{name} pip{i}", (math.cos(a) * 0.1, y, 0.46 + math.sin(a) * 0.1), (0.05, 0.01, 0.09), sm, rot=(0, math.degrees(-a) + 90, 0))
                 for i, a in enumerate((0.5, 2.6, 4.7))]
        seeds += [sphere(name + " core", (0, y + 0.004, 0.46), (0.3, 0.01, 0.42), toon('#F2E3B0'))]
    elif kind in ('orange', 'lemon'):
        n = 8 if kind == 'orange' else 7
        cz = 0.5 if kind == 'orange' else 0.42
        r = 0.42 if kind == 'orange' else 0.34
        for i in range(n):
            a = i / n * math.tau
            seeds.append(box(f"{name} seg{i}", (math.cos(a) * r * 0.5, y, cz + math.sin(a) * r * 0.5), (r, 0.006, 0.025), sm,
                             rot=(0, -math.degrees(a), 0), bevel=0))
        seeds.append(sphere(name + " pith", (0, y - 0.002, cz), (0.08, 0.01, 0.08), sm))
    elif kind == 'pear':
        seeds = [sphere(name + " core", (0, y + 0.004, 0.5), (0.22, 0.01, 0.4), toon('#F2E3B0')),
                 sphere(name + " pipL", (-0.05, y, 0.48), (0.04, 0.01, 0.08), sm), sphere(name + " pipR", (0.05, y, 0.48), (0.04, 0.01, 0.08), sm)]
    elif kind == 'strawberry':
        seeds = [sphere(name + " heart", (0, y, 0.7), (0.26, 0.01, 0.4), toon('#FFD0DA'))]
        seeds += [sphere(f"{name} fleck{i}", (math.cos(a) * 0.34, y, 0.66 + math.sin(a) * 0.3), (0.04, 0.01, 0.06), toon('#FFE27A'))
                  for i, a in enumerate((0.3, 1.2, 2.0, 2.9, 3.8, 4.6, 5.5))]
    elif kind == 'cherries':
        seeds = [sphere(name + " stoneL", (-0.25, y, 0.3), (0.2, 0.01, 0.2), sm), sphere(name + " stoneR", (0.3, y, 0.26), (0.18, 0.01, 0.18), sm)]
    elif kind == 'pineapple':
        seeds = [sphere(name + " core", (0, y, 0.62), (0.16, 0.01, 0.95), sm)]
    elif kind == 'kiwi':
        seeds = [sphere(name + " core", (0, y, 0.4), (0.2, 0.01, 0.2), toon('#F5F1D0'))]
        seeds += ring_of(14, 0.17, 0.4, y - 0.002, (0.035, 0.01, 0.05), sm, name + " seed")
    elif kind == 'watermelon':
        seeds = [sphere(f"{name} seed{i}", (x, y, z), (0.07, 0.01, 0.11), sm) for i, (x, z) in enumerate(
            ((-0.6, 0.6), (-0.3, 0.9), (0, 0.4), (0.3, 0.85), (0.6, 0.55), (-0.25, 0.3), (0.3, 0.3), (0, 0.95), (-0.5, 0.85), (0.55, 0.9)))]
    extra = []
    if kind == 'apple':
        extra = [_stem(name + " stem", (0.02, 0.06, 0.95))]
    elif kind == 'pear':
        extra = [_stem(name + " stem", (0.03, 0.06, 1.3), 0.25)]
    elif kind == 'strawberry':
        extra = [sphere(f"{name} sepal{i}", (math.cos(a) * 0.22, 0.12 + abs(math.sin(a)) * 0.1, 1.0), (0.3, 0.12, 0.05), toon('#3FBF6A'), rot=(0, 0, math.degrees(a))) for i, a in enumerate((0.3, 1.6, 2.9))]
    elif kind == 'pineapple':
        extra = [cone(f"{name} leaf{i}", (math.cos(a) * 0.1, 0.12, 1.38), (0.16, 0.06, 0.75), toon('#3FBF6A'),
                      rot=(0, math.cos(a) * (25 if i % 2 else 12), 0), r1=0.5, r2=0.0) for i, a in enumerate((0.0, 0.8, 1.57, 2.35, 3.14))]
    o = half_of(lambda: fruit_parts(kind), lambda: fruit_parts(kind, 0.9 if kind not in ('kiwi', 'pineapple') else 0.93), name, seeds)
    return join([o] + extra, name) if extra else o


def make_splat(name, color):
    """A flat juice splash facing -Y: a blob, petal-like drips and loose drops."""
    m = toon(color, glow=0.1)
    lite = toon(_mix(color, '#FFFFFF', 0.35))
    parts = [cylinder(name + " blob", (0, 0, 0.6), (0.62, 0.62, 0.02), m, rot=(90, 0, 0))]
    for i in range(9):
        a = i / 9 * math.tau + 0.3
        L = 0.38 + 0.18 * ((i * 7) % 3) / 2
        parts.append(sphere(f"{name} petal{i}", (math.cos(a) * L, 0, 0.6 + math.sin(a) * L), (0.42, 0.02, 0.2), m, rot=(0, -math.degrees(a), 0)))
        d = L + 0.26 + 0.06 * (i % 2)
        parts.append(cylinder(f"{name} drop{i}", (math.cos(a + 0.2) * d, 0, 0.6 + math.sin(a + 0.2) * d), (0.11 - 0.03 * (i % 2),) * 2 + (0.02,), m, rot=(90, 0, 0)))
    parts.append(cylinder(name + " shine", (-0.12, -0.012, 0.72), (0.22, 0.14, 0.01), lite, rot=(90, 0, 0)))
    return join(parts, name)


def _mix(a, b, t):
    a, b = a.lstrip('#'), b.lstrip('#')
    ca = [int(a[i:i + 2], 16) for i in (0, 2, 4)]
    cb = [int(b[i:i + 2], 16) for i in (0, 2, 4)]
    return '#' + ''.join(f"{round(x + (y - x) * t):02X}" for x, y in zip(ca, cb))

# ---------------------------------------------------------------- shop

PRODUCT_COLOURS = ['#E8473C', '#3D8BFF', '#F2B33D', '#3FBF6A', '#9B5DE5', '#FF8A3D']


def _product(name, x, z, kind, i):
    c = toon(PRODUCT_COLOURS[i % len(PRODUCT_COLOURS)])
    if kind == 0:
        return [box(name, (x, -0.05, z + 0.17), (0.2, 0.14, 0.34), c, bevel=0.02),
                box(name + " lbl", (x, -0.125, z + 0.2), (0.12, 0.01, 0.12), toon('#FBFBF8'), bevel=0)]
    if kind == 1:
        return [cylinder(name, (x, -0.05, z + 0.12), (0.15, 0.15, 0.24), c),
                cylinder(name + " band", (x, -0.05, z + 0.12), (0.155, 0.155, 0.1), toon('#FBFBF8'))]
    return [cylinder(name, (x, -0.05, z + 0.14), (0.14, 0.14, 0.28), c),
            cone(name + " neck", (x, -0.05, z + 0.34), (0.14, 0.14, 0.14), c, r1=0.5, r2=0.2),
            cylinder(name + " cap", (x, -0.05, z + 0.43), (0.06, 0.06, 0.05), toon('#FBFBF8'))]


def make_shelf(name, stocked=True):
    frame, board = toon('#E9EEF3'), toon('#C9D1DB')
    W, H, D = 2.0, 1.9, 0.5
    parts = [box(name + " sideL", (-W / 2, 0, H / 2), (0.06, D, H), frame, bevel=0.02),
             box(name + " sideR", (W / 2, 0, H / 2), (0.06, D, H), frame, bevel=0.02),
             box(name + " back", (0, D / 2 - 0.02, H / 2), (W, 0.04, H), board, bevel=0),
             box(name + " top", (0, 0, H), (W + 0.06, D, 0.06), toon('#3D8BFF'), bevel=0.02),
             box(name + " kick", (0, 0, 0.06), (W, D, 0.12), toon('#5A6070'), bevel=0.01)]
    levels = [0.12, 0.55, 0.98, 1.41]
    for k, z in enumerate(levels):
        parts.append(box(f"{name} shelf{k}", (0, 0, z), (W, D, 0.04), frame, bevel=0.01))
        parts.append(box(f"{name} edge{k}", (0, -D / 2, z), (W, 0.03, 0.07), toon('#F2B33D'), bevel=0))
        if stocked:
            for j in range(6):
                parts += _product(f"{name} p{k}{j}", -0.8 + j * 0.32, z + 0.02, (k + j // 3) % 3, k * 2 + j // 2)
    return join(parts, name)


def make_checkout(name):
    parts = [box(name + " counter", (0, 0, 0.45), (2.2, 0.8, 0.9), toon('#3D8BFF'), bevel=0.05),
             box(name + " top", (0, 0, 0.92), (2.3, 0.85, 0.06), toon('#E9EEF3'), bevel=0.02),
             box(name + " belt", (-0.35, 0, 0.96), (1.3, 0.55, 0.03), toon('#2B2B33'), bevel=0.01),
             box(name + " stripe", (0, -0.41, 0.55), (2.2, 0.02, 0.12), toon('#F2B33D'), bevel=0),
             # till: base, drawer, angled screen, keypad
             box(name + " till", (0.7, 0, 1.05), (0.55, 0.5, 0.22), toon('#5A6070'), bevel=0.03),
             box(name + " drawer", (0.7, -0.26, 1.02), (0.45, 0.02, 0.1), toon('#C9D1DB'), bevel=0),
             box(name + " keys", (0.7, -0.08, 1.17), (0.4, 0.25, 0.03), toon('#E9EEF3'), bevel=0.01),
             cylinder(name + " neck", (0.7, 0.1, 1.27), (0.06, 0.06, 0.2), toon('#2B2B33')),
             box(name + " screen", (0.7, 0.1, 1.42), (0.42, 0.05, 0.28), toon('#2B2B33'), rot=(-15, 0, 0), bevel=0.02),
             box(name + " glass", (0.7, 0.07, 1.42), (0.34, 0.02, 0.2), toon('#7FD6FF', glow=0.6), rot=(-15, 0, 0), bevel=0),
             text_mesh(name + " sign", "$", (0.7, 0.05, 1.42), 0.18, 0.012, toon('#FFFFFF', glow=0.5), rot=(75, 0, 0))]
    return join(parts, name)


def make_cart(name):
    metal, red = toon('#C9D1DB', shine=0.6), toon('#E8473C')
    L, W, H, z0 = 1.0, 0.6, 0.45, 0.45
    parts = [box(name + " floor", (0, 0, z0), (L, W, 0.03), metal, bevel=0)]
    for k in range(6):  # side bars along x
        x = -L / 2 + k * L / 5
        for s in (-1, 1):
            parts.append(box(f"{name} v{k}{s}", (x, s * W / 2, z0 + H / 2), (0.025, 0.025, H), metal, bevel=0))
    for k in range(4):
        z = z0 + k * H / 3
        for s in (-1, 1):
            parts.append(box(f"{name} hz{k}{s}", (0, s * W / 2, z), (L, 0.025, 0.025), metal, bevel=0))
        for s in (-1, 1):
            parts.append(box(f"{name} ex{k}{s}", (s * L / 2, 0, z), (0.025, W, 0.025), metal, bevel=0))
    for k in range(4):
        for s in (-1, 1):
            parts.append(box(f"{name} ev{k}{s}", (s * L / 2, -W / 2 + k * W / 3, z0 + H / 2), (0.025, 0.025, H), metal, bevel=0))
    parts += [box(name + " rim", (0, -W / 2, z0 + H), (L + 0.03, 0.05, 0.05), red, bevel=0.01),
              box(name + " rim2", (0, W / 2, z0 + H), (L + 0.03, 0.05, 0.05), red, bevel=0.01),
              cylinder(name + " handle", (-L / 2 - 0.15, 0, z0 + H + 0.12), (0.06, 0.06, W + 0.1), red, rot=(90, 0, 0)),
              box(name + " arm1", (-L / 2 - 0.07, -W / 2, z0 + H + 0.05), (0.18, 0.025, 0.025), metal, rot=(0, -30, 0), bevel=0),
              box(name + " arm2", (-L / 2 - 0.07, W / 2, z0 + H + 0.05), (0.18, 0.025, 0.025), metal, rot=(0, -30, 0), bevel=0),
              box(name + " base", (0, 0, 0.2), (L * 0.9, 0.04, 0.03), metal, bevel=0)]
    for sx in (-0.4, 0.4):
        for sy in (-0.25, 0.25):
            parts += [box(f"{name} leg{sx}{sy}", (sx, sy, 0.27), (0.03, 0.03, 0.36), metal, bevel=0),
                      cylinder(f"{name} wheel{sx}{sy}", (sx, sy, 0.07), (0.14, 0.14, 0.05), toon('#2B2B33'), rot=(90, 0, 0))]
    return join(parts, name)


def make_basket(name):
    red = toon('#E8473C')
    body = cone(name + " body", (0, 0, 0.25), (1.1, 0.7, 0.5), red, r1=0.42, r2=0.5, seg=4, rot=(0, 0, 45))
    inside = cone(name + " inside", (0, 0, 0.29), (1.0, 0.62, 0.45), toon('#B8302A'), r1=0.42, r2=0.5, seg=4, rot=(0, 0, 45))
    parts = [body, inside]
    for k in range(4):  # slots on the front
        parts.append(box(f"{name} slot{k}", (-0.3 + k * 0.2, -0.33, 0.27), (0.1, 0.02, 0.22), toon('#B8302A'), bevel=0.01))
    for s in (-1, 1):
        h = torus(f"{name} handle{s}", (0, s * 0.12, 0.5), (0.8, 0.8, 0.9), toon('#5A6070'), rot=(90, 0, 0), major=0.5, minor=0.035)
        cut(h, (0, 0, 0.5), (0, 0, -1), keep='below', fill=False)
        parts.append(h)
    return join(parts, name)


def make_price_tag(name):
    tag = prism(name + " tag", [(-0.5, -0.3), (0.3, -0.3), (0.55, 0), (0.3, 0.3), (-0.5, 0.3)], 0.06, 'y', (0, 0, 0), toon('#FFD23F'))
    tag.location = (0, 0, 0.5)
    hole = cylinder(name + " hole", (0.32, -0.035, 0.5), (0.1, 0.1, 0.02), toon('#1E1A26'), rot=(90, 0, 0))
    txt = text_mesh(name + " dollar", "$", (-0.12, -0.05, 0.5), 0.5, 0.02, toon('#E8473C'))
    string = tube(name + " string", [(0.32, -0.02, 0.5), (0.45, -0.02, 0.75), (0.5, -0.02, 0.95)], 0.012, toon('#8B5A3B'))
    o = join([tag, hole, txt, string], name)
    return o


def make_cereal_box(name, color='#E8473C'):
    return join([box(name + " box", (0, 0, 0.6), (0.8, 0.3, 1.2), toon(color), bevel=0.03),
                 cylinder(name + " bowl", (0, -0.155, 0.45), (0.45, 0.45, 0.02), toon('#FBFBF8'), rot=(90, 0, 0)),
                 sphere(name + " flakes", (0, -0.16, 0.52), (0.36, 0.03, 0.2), toon('#F2B33D')),
                 box(name + " band", (0, -0.155, 0.98), (0.7, 0.01, 0.22), toon('#FFD23F'), bevel=0)], name)


def make_can(name, color='#E8473C'):
    return join([cylinder(name + " can", (0, 0, 0.5), (0.66, 0.66, 1.0), toon(color, shine=0.5)),
                 cylinder(name + " top", (0, 0, 1.01), (0.6, 0.6, 0.03), toon('#C9D1DB', shine=0.7)),
                 cylinder(name + " band", (0, 0, 0.5), (0.67, 0.67, 0.32), toon('#FBFBF8')),
                 box(name + " tab", (0.12, 0, 1.03), (0.18, 0.1, 0.02), toon('#C9D1DB', shine=0.7), bevel=0)], name)


def make_bottle(name, color='#FF8A3D'):
    return join([cylinder(name + " body", (0, 0, 0.45), (0.6, 0.6, 0.9), toon(color, shine=0.5)),
                 cone(name + " shoulder", (0, 0, 1.03), (0.6, 0.6, 0.26), toon(color, shine=0.5), r1=0.5, r2=0.22),
                 cylinder(name + " neck", (0, 0, 1.22), (0.26, 0.26, 0.16), toon(color, shine=0.5)),
                 cylinder(name + " cap", (0, 0, 1.34), (0.3, 0.3, 0.12), toon('#FBFBF8')),
                 cylinder(name + " label", (0, 0, 0.5), (0.61, 0.61, 0.4), toon('#FFE27A')),
                 sphere(name + " fruit", (0, -0.3, 0.5), (0.18, 0.04, 0.18), toon('#E8473C'))], name)


def make_milk(name):
    body = box(name + " body", (0, 0, 0.55), (0.6, 0.6, 1.1), toon('#FBFBF8'), bevel=0.02)
    roof = prism(name + " roof", [(-0.3, 1.1), (0.3, 1.1), (0, 1.38)], 0.6, 'y', (0, 0, 0), toon('#3D8BFF'))
    fin = box(name + " fin", (0, 0, 1.42), (0.04, 0.62, 0.1), toon('#3D8BFF'), bevel=0)
    band = box(name + " band", (0, -0.305, 0.55), (0.6, 0.01, 0.35), toon('#3D8BFF'), bevel=0)
    drop = sphere(name + " drop", (0, -0.315, 0.55), (0.16, 0.02, 0.2), toon('#FBFBF8'))
    return join([body, roof, fin, band, drop], name)

# ---------------------------------------------------------------- racing / track (forward = Blender -Y)

ASPHALT, LINE, KERB_R = '#4A4E57', '#FBFBF8', '#E8473C'


def make_road_straight(name):
    W, L = 8.0, 8.0
    parts = [box(name + " road", (0, 0, 0.05), (W, L, 0.1), toon(ASPHALT), bevel=0)]
    for s in (-1, 1):
        parts.append(box(f"{name} edge{s}", (s * (W / 2 - 0.35), 0, 0.105), (0.18, L, 0.01), toon(LINE), bevel=0))
        for k in range(8):  # red / white kerbs
            parts.append(box(f"{name} kerb{s}{k}", (s * (W / 2 - 0.1), -L / 2 + 0.5 + k, 0.11), (0.25, 1.0, 0.04), toon(KERB_R if k % 2 else LINE), bevel=0))
    for k in range(4):
        parts.append(box(f"{name} dash{k}", (0, -L / 2 + 1 + k * 2, 0.105), (0.18, 1.0, 0.01), toon('#FFD23F'), bevel=0))
    return join(parts, name)


def _arc(name, r0, r1, z0, z1, a0, a1, mat, seg=24):
    import bmesh
    bm = bmesh.new()
    rings = []
    for i in range(seg + 1):
        a = a0 + (a1 - a0) * i / seg
        c, s = math.cos(a), math.sin(a)
        rings.append([bm.verts.new((c * r0, s * r0, z0)), bm.verts.new((c * r1, s * r1, z0)),
                      bm.verts.new((c * r1, s * r1, z1)), bm.verts.new((c * r0, s * r0, z1))])
    for i in range(seg):
        A, B = rings[i], rings[i + 1]
        for k in range(4):
            bm.faces.new((A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    o = _mesh_from(bm, name)
    o.data.materials.append(mat)
    return o


def make_road_curve(name):
    """A quarter turn: 8 m wide road around a 4 m inner radius (centre of the turn at the -X/+Y corner)."""
    r0, r1 = 4.0, 12.0
    a0, a1 = -math.pi / 2, 0.0
    parts = [_arc(name + " road", r0, r1, 0, 0.1, a0, a1, toon(ASPHALT), 32)]
    parts.append(_arc(name + " edgeIn", r0 + 0.26, r0 + 0.44, 0.1, 0.11, a0, a1, toon(LINE), 32))
    parts.append(_arc(name + " edgeOut", r1 - 0.44, r1 - 0.26, 0.1, 0.11, a0, a1, toon(LINE), 32))
    n = 12
    for k in range(n):
        b0 = a0 + (a1 - a0) * k / n
        b1 = a0 + (a1 - a0) * (k + 1) / n
        parts.append(_arc(f"{name} kerbIn{k}", r0, r0 + 0.22, 0.1, 0.14, b0, b1, toon(KERB_R if k % 2 else LINE), 3))
        parts.append(_arc(f"{name} kerbOut{k}", r1 - 0.22, r1, 0.1, 0.14, b0, b1, toon(KERB_R if k % 2 else LINE), 3))
    for k in range(5):
        b0 = a0 + (a1 - a0) * (k * 2 + 0.5) / 10
        parts.append(_arc(f"{name} dash{k}", (r0 + r1) / 2 - 0.09, (r0 + r1) / 2 + 0.09, 0.1, 0.11, b0, b0 + (a1 - a0) / 10, toon('#FFD23F'), 4))
    o = join(parts, name)
    return o


def _checker(name, cx, z, w, h, cols, rows, y, depth=0.02):
    out = []
    cw, ch = w / cols, h / rows
    for i in range(cols):
        for j in range(rows):
            out.append(box(f"{name}{i}_{j}", (cx - w / 2 + cw * (i + 0.5), y, z - h / 2 + ch * (j + 0.5)), (cw, depth, ch),
                           toon('#1E1A26' if (i + j) % 2 else '#FBFBF8'), bevel=0))
    return out


def make_start_arch(name):
    W, H = 8.0, 5.0
    parts = []
    for s in (-1, 1):
        parts += [box(f"{name} pillar{s}", (s * W / 2, 0, H / 2), (0.6, 0.6, H), toon('#E8473C'), bevel=0.08),
                  box(f"{name} foot{s}", (s * W / 2, 0, 0.15), (0.9, 0.9, 0.3), toon('#5A6070'), bevel=0.05)]
    parts.append(box(name + " banner", (0, 0, H - 0.45), (W + 0.6, 0.4, 1.0), toon('#FBFBF8'), bevel=0.06))
    parts += _checker(name + " chk", 0, H - 0.45, W - 0.4, 0.8, 16, 2, -0.21)
    parts += _checker(name + " back", 0, H - 0.45, W - 0.4, 0.8, 16, 2, 0.21)
    parts += _checker(name + " line", 0, 0.01, W - 0.6, 0.8, 14, 2, 0, depth=0.02)
    # the ground line lies flat: rotate those squares into the floor
    for p in parts[-28:]:
        p.location.y, p.location.z = p.location.z - 0.01, 0.015
        p.scale = (p.scale.x, p.scale.z, 0.03)
    parts.append(text_mesh(name + " txt", "FINISH", (0, -0.24, H + 0.35), 0.7, 0.06, toon('#FFD23F')))
    parts.append(box(name + " sign", (0, 0, H + 0.35), (3.6, 0.3, 0.9), toon('#2B3A67'), bevel=0.06))
    return join(parts, name)


def make_checkpoint(name):
    ring = torus(name + " ring", (0, 0, 0), (7.0, 7.0, 7.0), toon('#3D8BFF'), rot=(90, 0, 0), major=0.5, minor=0.07)
    cut(ring, (0, 0, -0.35), (0, 0, -1), keep='below', fill=True)
    parts = [ring]
    for k in range(7):
        a = math.pi * (k + 0.5) / 7
        # a white band around the tube: its axis along the arch's tangent (-sin a, 0, cos a)
        parts.append(torus(f"{name} band{k}", (math.cos(a) * 3.5, 0, math.sin(a) * 3.5), (1.15, 1.15, 1.15), toon('#FBFBF8'),
                           rot=(0, -math.degrees(a), 0), major=0.5, minor=0.17))
    for s in (-1, 1):
        parts.append(cylinder(f"{name} base{s}", (s * 3.5, 0, 0.12), (1.1, 1.1, 0.25), toon('#2B3A67')))
    # a sign hanging under the top of the arch
    parts.append(box(name + " plate", (0, 0, 2.0), (3.6, 0.1, 0.7), toon('#2B3A67'), bevel=0.05))
    parts.append(text_mesh(name + " txt", "CHECKPOINT", (0, -0.08, 2.0), 0.44, 0.03, toon('#FFFFFF', glow=0.3)))
    for s in (-1, 1):
        parts.append(cylinder(f"{name} rope{s}", (s * 1.3, 0, 2.75), (0.04, 0.04, 0.8), toon('#2B2B33')))
    o = join(parts, name)
    return o


def make_item_box(name):
    c = toon('#3DC8FF', shine=0.6, glow=0.25)
    parts = [box(name + " box", (0, 0, 0.5), (1, 1, 1), c, bevel=0.14),
             box(name + " inner", (0, 0, 0.5), (0.86, 1.02, 0.86), toon('#8FE3FF', glow=0.3), bevel=0.1),
             box(name + " inner2", (0, 0, 0.5), (1.02, 0.86, 0.86), toon('#8FE3FF', glow=0.3), bevel=0.1)]
    q = toon('#FFFFFF', glow=0.8)
    for rot, off in (((90, 0, 0), (0, -0.52, 0.5)), ((90, 0, 180), (0, 0.52, 0.5)), ((90, 0, 90), (0.52, 0, 0.5)), ((90, 0, -90), (-0.52, 0, 0.5))):
        parts.append(text_mesh(f"{name} q{rot[2]}", "?", off, 0.7, 0.03, q, rot=rot))
    return join(parts, name)


def make_boost_pad(name):
    parts = [box(name + " pad", (0, 0, 0.04), (2.4, 3.2, 0.08), toon('#2B2B33'), bevel=0.06),
             box(name + " glow", (0, 0, 0.085), (2.1, 2.9, 0.02), toon('#FF8A1F', glow=0.4), bevel=0.04)]
    for k in range(3):  # chevrons pointing -Y (forward)
        y = 0.9 - k * 0.9
        parts.append(prism(f"{name} chev{k}", [(-0.8, y + 0.35), (0, y - 0.35), (0.8, y + 0.35), (0.8, y + 0.7), (0, y), (-0.8, y + 0.7)],
                           0.05, 'z', (0, 0, 0.09), toon('#FFE27A', glow=0.9), bevel=0.01))
    return join(parts, name)


def make_tyre_wall(name):
    """Five stacks of four flat tyres, every other one painted with a red or white band."""
    parts = []
    for i in range(5):
        x = (i - 2) * 0.62
        for k in range(4):
            z = 0.1 + k * 0.21
            parts.append(torus(f"{name} t{i}{k}", (x, 0, z), (0.62, 0.62, 0.62), toon('#2B2B33'), major=0.5, minor=0.17))
            if (i + k) % 2 == 0:
                parts.append(torus(f"{name} band{i}{k}", (x, 0, z), (0.645, 0.645, 0.4), toon('#E8473C' if i % 2 == 0 else '#FBFBF8'), major=0.5, minor=0.17))
    return join(parts, name)


def make_kart(name, body='#E8473C', helmet=None):
    helmet = helmet or body
    c = toon(body)
    parts = [box(name + " chassis", (0, 0, 0.25), (1.7, 0.9, 0.16), toon('#2B2B33'), bevel=0.05),
             box(name + " body", (0.1, 0, 0.4), (1.4, 0.7, 0.24), c, bevel=0.1),
             sphere(name + " nose", (0.85, 0, 0.36), (0.5, 0.75, 0.24), c),
             box(name + " bumper", (1.05, 0, 0.25), (0.12, 1.05, 0.12), toon('#5A6070'), bevel=0.04),
             box(name + " seat", (-0.3, 0, 0.6), (0.4, 0.5, 0.4), toon('#2B2B33'), bevel=0.08),
             box(name + " engine", (-0.75, 0, 0.45), (0.35, 0.5, 0.3), toon('#5A6070'), bevel=0.05),
             cylinder(name + " pipe", (-0.95, 0.15, 0.55), (0.1, 0.1, 0.3), toon('#C9D1DB', shine=0.6), rot=(0, 70, 0)),
             cylinder(name + " column", (0.25, 0, 0.6), (0.06, 0.06, 0.4), toon('#2B2B33'), rot=(0, -40, 0)),
             torus(name + " wheel", (0.12, 0, 0.78), (0.32, 0.32, 0.32), toon('#2B2B33'), rot=(0, -50, 0), major=0.5, minor=0.12),
             # driver: body, head, helmet with visor
             sphere(name + " driver", (-0.25, 0, 0.85), (0.45, 0.5, 0.55), toon('#3A3A4A')),
             sphere(name + " helmet", (-0.18, 0, 1.25), (0.48, 0.46, 0.46), toon(helmet, shine=0.6)),
             sphere(name + " visor", (0.02, 0, 1.25), (0.24, 0.36, 0.2), toon('#1E1A26', shine=0.8)),
             box(name + " number", (0.1, -0.36, 0.42), (0.3, 0.02, 0.18), toon('#FBFBF8'), bevel=0)]
    parts += wheel(name + " wf", (0.6, -0.5, 0.2), r=0.2, w=0.2) + wheel(name + " wb", (-0.6, -0.5, 0.22), r=0.22, w=0.26)
    parts += [cylinder(name + " wfR", (0.6, 0.5, 0.2), (0.4, 0.4, 0.2), toon('#2B2B33'), rot=(90, 0, 0)),
              cylinder(name + " wbR", (-0.6, 0.5, 0.22), (0.44, 0.44, 0.26), toon('#2B2B33'), rot=(90, 0, 0))]
    return join(parts, name)

# ---------------------------------------------------------------- city (lane runners)

def make_building(name, color='#E8735A', floors=4, cols=3):
    W, D, fh = 4.0, 4.0, 1.4
    H = floors * fh + 0.6
    win, frame = toon('#9FD8FF', shine=0.7), toon('#FBFBF8')
    parts = [box(name + " body", (0, 0, H / 2), (W, D, H), toon(color), bevel=0.06),
             box(name + " roof", (0, 0, H + 0.1), (W + 0.3, D + 0.3, 0.2), toon('#5A6070'), bevel=0.04),
             box(name + " base", (0, 0, 0.3), (W + 0.1, D + 0.1, 0.6), toon(_mix(color, '#000000', 0.25)), bevel=0.03),
             box(name + " tank", (0.8, 0.6, H + 0.55), (0.8, 0.8, 0.7), toon('#C9D1DB'), bevel=0.05)]
    for f in range(1, floors):
        z = 0.6 + f * fh - 0.15 + 0.5
        for c in range(cols):
            x = (c - (cols - 1) / 2) * (W / cols)
            for side, (lx, ly, sx, sy) in enumerate(((x, -D / 2, 0.8, 0.06), (x, D / 2, 0.8, 0.06), (D / 2, x, 0.06, 0.8), (-D / 2, x, 0.06, 0.8))):
                parts.append(box(f"{name} f{f}{c}{side}", (lx, ly, z), (sx + 0.14, sy + 0.02, 0.98), frame, bevel=0))
                parts.append(box(f"{name} w{f}{c}{side}", (lx * 1.004, ly * 1.004, z), (sx, sy + 0.04, 0.84), win, bevel=0))
    parts += [box(name + " door", (0, -D / 2, 0.95), (1.0, 0.08, 1.5), toon('#6B3A2A'), bevel=0.02),
              box(name + " awning", (0, -D / 2 - 0.3, 1.85), (1.6, 0.6, 0.1), toon('#FBFBF8'), rot=(-10, 0, 0), bevel=0.02)]
    return join(parts, name)


def make_lamp_post(name):
    dark = toon('#2B3A67')
    parts = [cylinder(name + " base", (0, 0, 0.2), (0.45, 0.45, 0.4), dark),
             cylinder(name + " pole", (0, 0, 2.2), (0.14, 0.14, 4.0), dark),
             tube(name + " arm", [(0, 0, 4.1), (0.15, 0, 4.4), (0.5, 0, 4.5), (0.9, 0, 4.45)], 0.06, dark),
             cone(name + " shade", (0.95, 0, 4.35), (0.6, 0.6, 0.3), dark, r1=0.5, r2=0.15),
             sphere(name + " bulb", (0.95, 0, 4.18), (0.32, 0.32, 0.22), toon('#FFE27A', glow=1.2))]
    return join(parts, name)


def make_bench(name):
    wood, iron = toon('#C98A5E'), toon('#2B2B33')
    parts = []
    for k in range(3):
        parts.append(box(f"{name} seat{k}", (0, -0.25 + k * 0.17, 0.48), (1.8, 0.14, 0.06), wood, bevel=0.02))
    for k in range(2):
        parts.append(box(f"{name} back{k}", (0, 0.27, 0.72 + k * 0.2), (1.8, 0.05, 0.14), wood, rot=(-10, 0, 0), bevel=0.02))
    for s in (-1, 1):
        parts += [box(f"{name} legF{s}", (s * 0.75, -0.25, 0.24), (0.07, 0.07, 0.48), iron, bevel=0.01),
                  box(f"{name} legB{s}", (s * 0.75, 0.25, 0.45), (0.07, 0.07, 0.9), iron, rot=(-10, 0, 0), bevel=0.01),
                  box(f"{name} armrest{s}", (s * 0.88, 0, 0.66), (0.07, 0.55, 0.06), iron, bevel=0.01)]
    return join(parts, name)


def make_barrier(name, high=False):
    """Striped road barrier: low (jump over) on A-frame legs, or high (slide under) on two posts."""
    red, white = toon('#E8473C'), toon('#FBFBF8')
    W = 2.6
    parts = []
    z = 2.0 if high else 0.75
    for k in range(8):
        parts.append(box(f"{name} stripe{k}", (-W / 2 + W / 16 + k * W / 8, 0, z), (W / 8, 0.12, 0.45), red if k % 2 else white, rot=(0, 0, 0), bevel=0))
    parts.append(box(name + " frame", (0, 0, z), (W + 0.1, 0.1, 0.5), toon('#2B2B33'), bevel=0.02))
    for s in (-1, 1):
        if high:
            parts += [box(f"{name} post{s}", (s * (W / 2 + 0.12), 0, (z + 0.3) / 2), (0.16, 0.16, z + 0.3), toon('#5A6070'), bevel=0.03),
                      box(f"{name} foot{s}", (s * (W / 2 + 0.12), 0, 0.06), (0.5, 0.5, 0.12), toon('#2B2B33'), bevel=0.03),
                      sphere(f"{name} lamp{s}", (s * (W / 2 + 0.12), 0, z + 0.38), (0.18, 0.18, 0.18), toon('#FFB83D', glow=1.0))]
        else:
            for t in (-1, 1):
                parts.append(box(f"{name} leg{s}{t}", (s * (W / 2 - 0.2), t * 0.2, 0.38), (0.08, 0.08, 0.85), toon('#5A6070'), rot=(t * 18, 0, 0), bevel=0.01))
            parts.append(sphere(f"{name} lamp{s}", (s * (W / 2 - 0.2), 0, z + 0.33), (0.16, 0.16, 0.16), toon('#FFB83D', glow=1.0)))
    return join(parts, name)


def make_rail_track(name):
    """6 m of track along Blender Y (glTF Z): two steel rails on wooden sleepers over gravel."""
    L = 6.0
    parts = [box(name + " ballast", (0, 0, 0.06), (2.6, L, 0.12), toon('#9A938A'), bevel=0.04)]
    for k in range(10):
        parts.append(box(f"{name} sleeper{k}", (0, -L / 2 + 0.3 + k * 0.6, 0.15), (2.2, 0.24, 0.1), toon('#8B5A3B'), bevel=0.02))
    for s in (-1, 1):
        parts += [box(f"{name} rail{s}", (s * 0.72, 0, 0.26), (0.1, L, 0.12), toon('#C9D1DB', shine=0.6), bevel=0.01),
                  box(f"{name} railfoot{s}", (s * 0.72, 0, 0.21), (0.2, L, 0.03), toon('#8A929C'), bevel=0)]
    return join(parts, name)

# ---------------------------------------------------------------- snake (grid pieces, head faces +X)

SNAKE, SNAKE_LIGHT = '#3FBF6A', '#9BE37A'


def make_snake_head(name):
    g = toon(SNAKE)
    parts = [sphere(name + " head", (0, 0, 0.32), (1.0, 0.86, 0.6), g),
             sphere(name + " snout", (0.3, 0, 0.27), (0.55, 0.62, 0.42), g),
             sphere(name + " belly", (0.1, 0, 0.12), (0.8, 0.7, 0.2), toon(SNAKE_LIGHT)),
             sphere(name + " stripe", (-0.25, 0, 0.58), (0.5, 0.26, 0.08), toon(SNAKE_LIGHT)),
             sphere(name + " nostrilL", (0.55, -0.08, 0.38), (0.04, 0.03, 0.02), toon('#1E1A26')),
             sphere(name + " nostrilR", (0.55, 0.08, 0.38), (0.04, 0.03, 0.02), toon('#1E1A26')),
             tube(name + " tongue", [(0.55, 0, 0.2), (0.72, 0, 0.2), (0.82, -0.05, 0.2)], 0.025, toon('#E8473C')),
             tube(name + " tongue2", [(0.72, 0, 0.2), (0.82, 0.05, 0.2)], 0.025, toon('#E8473C'))]
    parts += eye(name + " eyeL", (0.12, -0.2, 0.58), 0.2, look=(0.3, -0.3, 1)) + eye(name + " eyeR", (0.12, 0.2, 0.58), 0.2, look=(0.3, 0.3, 1))
    return join(parts, name)


def make_snake_body(name):
    g = toon(SNAKE)
    parts = [box(name + " seg", (0, 0, 0.27), (0.9, 0.86, 0.54), g, bevel=0.22),
             box(name + " stripe", (0, 0, 0.51), (0.9, 0.26, 0.06), toon(SNAKE_LIGHT), bevel=0.02),
             sphere(name + " dotL", (0, -0.27, 0.5), (0.14, 0.1, 0.06), toon('#2B8A4A')),
             sphere(name + " dotR", (0, 0.27, 0.5), (0.14, 0.1, 0.06), toon('#2B8A4A'))]
    return join(parts, name)


def make_snake_tail(name):
    g = toon(SNAKE)
    parts = [sphere(name + " root", (0.15, 0, 0.27), (0.7, 0.8, 0.54), g),
             cone(name + " tip", (-0.3, 0, 0.22), (0.44, 0.65, 0.9), g, rot=(0, -90, 0), r1=0.5, r2=0.05),
             sphere(name + " stripe", (0.05, 0, 0.5), (0.6, 0.24, 0.08), toon(SNAKE_LIGHT))]
    return join(parts, name)
