"""
mMiner Asset Lab: builds stylised cartoon models in Blender with Python, renders them as transparent
2D sprites (cel shading + dark outline, matching the library's look) and exports GLB models.

Run inside Blender (MCP execute_blender_code does): exec(open(r"C:/mMiner/scripts/blender/asset_lab.py").read())
then call the functions, e.g. setup_lab(); fish = make_fish("Fish", "#FF8A3D", "#FFD23F"); shoot(fish, "sea-fish-orange").

Outputs go to C:/mMiner/assets-src/blender/out/<name>.png (sprite, 512 px, transparent),
<name>_fNN.png (animation frames) and <name>.glb (model, outline removed, plain PBR colours).
scripts/blender-pack.mjs turns them into library files.
"""
import bpy, bmesh, math, os
from mathutils import Vector, Euler

OUT = "C:/mMiner/assets-src/blender/out"
LAB = "mMiner Asset Lab"

# ---------------------------------------------------------------- scene

def setup_lab(size=512):
    """A separate scene with a soft studio, an orthographic camera and transparent renders."""
    sc = bpy.data.scenes.get(LAB) or bpy.data.scenes.new(LAB)
    bpy.context.window.scene = sc
    r = sc.render
    try:
        r.engine = 'BLENDER_EEVEE_NEXT'
    except TypeError:
        r.engine = 'BLENDER_EEVEE'
    r.resolution_x = r.resolution_y = size
    r.resolution_percentage = 100
    r.film_transparent = True
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    if not sc.world:
        sc.world = bpy.data.worlds.new(LAB + " World")
    w = sc.world
    w.use_nodes = True
    bg = w.node_tree.nodes.get('Background')
    if bg:
        bg.inputs[0].default_value = (0.85, 0.87, 0.9, 1)
        bg.inputs[1].default_value = 0.6
    col = lab_collection(sc)
    # Lights: warm key from top-left-front, cool fill, rim from behind.
    for name, loc, energy, color in (
        ("Lab Key", (-3, -4, 5), 600, (1.0, 0.96, 0.9)),
        ("Lab Fill", (4, -3, 2), 200, (0.85, 0.9, 1.0)),
        ("Lab Rim", (0, 5, 4), 350, (1, 1, 1)),
    ):
        L = bpy.data.objects.get(name)
        if not L:
            ld = bpy.data.lights.new(name, 'AREA')
            L = bpy.data.objects.new(name, ld)
            col.objects.link(L)
        L.data.energy = energy
        L.data.color = color
        L.data.size = 3
        L.location = loc
        L.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.objects.get("Lab Camera")
    if not cam:
        cd = bpy.data.cameras.new("Lab Camera")
        cam = bpy.data.objects.new("Lab Camera", cd)
        col.objects.link(cam)
    cam.data.type = 'ORTHO'
    sc.camera = cam
    os.makedirs(OUT, exist_ok=True)
    return sc


def lab_collection(sc=None):
    sc = sc or bpy.context.scene
    col = bpy.data.collections.get(LAB)
    if not col:
        col = bpy.data.collections.new(LAB)
    if col.name not in sc.collection.children:
        sc.collection.children.link(col)
    return col

# ---------------------------------------------------------------- materials

def hex_rgb(h):
    h = h.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    return (*lin, 1.0)


def toon(hexcol, name=None, shine=0.35, glow=0.0):
    """Cel material: base colour with 3 soft light bands, a small highlight and optional glow.
    Keeps a Principled BSDF with the base colour for GLB export (mm_base custom prop)."""
    name = name or "toon " + hexcol
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    base = hex_rgb(hexcol)
    bsdf.inputs['Base Color'].default_value = base
    bsdf.inputs['Roughness'].default_value = 0.55 - shine * 0.3
    s2r = nt.nodes.new('ShaderNodeShaderToRGB')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    cr = ramp.color_ramp
    cr.interpolation = 'EASE'
    cr.elements[0].position = 0.0
    cr.elements[0].color = (0.55, 0.55, 0.62, 1)
    cr.elements[1].position = 0.45
    cr.elements[1].color = (1, 1, 1, 1)
    e = cr.elements.new(0.92)
    e.color = (1.0 + shine, 1.0 + shine, 1.0 + shine, 1)
    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Factor'].default_value = 1.0
    mul.inputs[6].default_value = base
    emit = nt.nodes.new('ShaderNodeEmission')
    emit.inputs['Strength'].default_value = 1.0 + glow
    nt.links.new(bsdf.outputs['BSDF'], s2r.inputs['Shader'])
    nt.links.new(s2r.outputs['Color'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], mul.inputs[7])
    nt.links.new(mul.outputs[2], emit.inputs['Color'])
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])
    m['mm_base'] = list(base)
    m['mm_glow'] = glow
    m.diffuse_color = base
    return m


def outline_mat():
    m = bpy.data.materials.get("mm outline")
    if m:
        return m
    m = bpy.data.materials.new("mm outline")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = hex_rgb('#1E1A26')
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    m.use_backface_culling = True
    m['mm_outline'] = True
    return m

# ---------------------------------------------------------------- primitives

def _link(o):
    lab_collection().objects.link(o)
    return o


def _apply(o, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), mat=None, smooth=True):
    o.location = loc
    o.rotation_euler = [math.radians(a) for a in rot]
    o.scale = scale
    if mat:
        o.data.materials.append(mat)
    if smooth and o.type == 'MESH':
        for p in o.data.polygons:
            p.use_smooth = True
    return o


def _mesh_from(bm, name):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return _link(bpy.data.objects.new(name, me))


def sphere(name, loc=(0, 0, 0), scale=(1, 1, 1), mat=None, rot=(0, 0, 0), seg=32, rings=16):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=0.5)
    return _apply(_mesh_from(bm, name), loc, rot, scale, mat)


def cone(name, loc=(0, 0, 0), scale=(1, 1, 1), mat=None, rot=(0, 0, 0), r1=0.5, r2=0.0, seg=32):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=1.0)
    return _apply(_mesh_from(bm, name), loc, rot, scale, mat)


def cylinder(name, loc=(0, 0, 0), scale=(1, 1, 1), mat=None, rot=(0, 0, 0), seg=32):
    return cone(name, loc, scale, mat, rot, r1=0.5, r2=0.5, seg=seg)


def box(name, loc=(0, 0, 0), scale=(1, 1, 1), mat=None, rot=(0, 0, 0), bevel=0.08):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    o = _apply(_mesh_from(bm, name), loc, rot, scale, mat, smooth=False)
    if bevel:
        b = o.modifiers.new("bevel", 'BEVEL')
        b.width = bevel
        b.segments = 3
        b.affect = 'EDGES'
    return o


def torus(name, loc=(0, 0, 0), scale=(1, 1, 1), mat=None, rot=(0, 0, 0), major=0.5, minor=0.12):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=40, minor_segments=14)
    o = bpy.context.active_object
    for c in list(o.users_collection):
        c.objects.unlink(o)
    _link(o)
    o.name = name
    return _apply(o, loc, rot, scale, mat)


def prism(name, pts, depth, axis='z', loc=(0, 0, 0), mat=None, bevel=0.03):
    """A flat shape from 2D corner points, extruded `depth`: axis 'z' = points in XY, 'y' = points in XZ (centred on Y)."""
    bm = bmesh.new()
    if axis == 'z':
        vs = [bm.verts.new((x, y, 0)) for x, y in pts]
        vec = (0, 0, depth)
    else:
        vs = [bm.verts.new((x, -depth / 2, z)) for x, z in pts]
        vec = (0, depth, 0)
    f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=vec, verts=[v for v in ext['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    o = _apply(_mesh_from(bm, name), loc, (0, 0, 0), (1, 1, 1), mat, smooth=False)
    if bevel:
        b = o.modifiers.new("bevel", 'BEVEL')
        b.width = bevel
        b.segments = 2
    return o


def cut(o, point=(0, 0, 0), normal=(0, 0, 1), keep='below', fill=True):
    """Bakes the object's transform into its mesh and cuts it with a plane; keeps one side (fills the cut)."""
    me = o.data
    me.transform(o.matrix_basis)
    o.matrix_basis.identity()
    bm = bmesh.new()
    bm.from_mesh(me)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=Vector(point), plane_no=Vector(normal),
                                 clear_outer=(keep == 'below'), clear_inner=(keep == 'above'))
    if fill:
        edges = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        if edges:
            bmesh.ops.holes_fill(bm, edges=edges)
    bm.to_mesh(me)
    bm.free()
    return o


def eye(name, loc, size=0.16, look=(0, -1, 0), parent_mat=None):
    """A cartoon eye: white ball + dark pupil + tiny shine, facing `look`."""
    d = Vector(look).normalized()
    w = sphere(name + " white", loc, (size, size, size), toon('#FBFBF8', shine=0.1))
    p = sphere(name + " pupil", Vector(loc) + d * size * 0.32, (size * 0.62, size * 0.62, size * 0.62), toon('#1B1D24'))
    s = sphere(name + " shine", Vector(loc) + d * size * 0.55 + Vector((-0.02, 0, 0.03)) * size * 4, (size * 0.18,) * 3, toon('#FFFFFF', glow=0.6))
    return [w, p, s]


def join(parts, name):
    """Applies modifiers, joins parts into one object named `name`, origin at the bottom centre."""
    parts = [p for p in parts if p]
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
        bpy.context.view_layer.objects.active = p
        for m in list(p.modifiers):
            try:
                bpy.ops.object.modifier_apply(modifier=m.name)
            except RuntimeError:
                p.modifiers.remove(m)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    # origin: bottom centre of the bounds
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    minz = min(v.z for v in bb)
    cx = (min(v.x for v in bb) + max(v.x for v in bb)) / 2
    cy = (min(v.y for v in bb) + max(v.y for v in bb)) / 2
    bpy.context.scene.cursor.location = (cx, cy, minz)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    o.location = (0, 0, 0)
    bpy.context.scene.cursor.location = (0, 0, 0)
    return o


def add_outline(o, thickness=0.025):
    if any(m.type == 'SOLIDIFY' and m.name == 'outline' for m in o.modifiers):
        return o
    if outline_mat().name not in [m.name for m in o.data.materials if m]:
        o.data.materials.append(outline_mat())
    s = o.modifiers.new('outline', 'SOLIDIFY')
    s.thickness = thickness
    s.offset = 1.0
    s.use_flip_normals = True
    s.use_rim = False
    s.material_offset = len(o.data.materials) - 1
    return o

# ---------------------------------------------------------------- render & export

def frame_camera(o, view='side', pad=1.12):
    """Points the ortho camera at the object: 'side' (from -Y), 'front' (from +X), 'top', '34' (three-quarter)."""
    cam = bpy.context.scene.camera
    bpy.context.view_layer.update()
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    lo = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
    hi = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
    centre = (lo + hi) / 2
    dirs = {'side': Vector((0, -1, 0.12)), 'front': Vector((1, 0, 0.12)), 'top': Vector((0, -0.01, 1)), '34': Vector((0.75, -1, 0.55))}
    d = dirs.get(view, dirs['side']).normalized()
    cam.location = centre + d * 20
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    ext = (hi - lo)
    # Seen at an angle, a box's outline is wider than any one side: give the three-quarter and top views more room.
    cam.data.ortho_scale = max(ext.x, ext.y, ext.z) * pad * (1.45 if view in ('34', 'top') else 1.0)
    cam.data.clip_end = 100


def isolate(o):
    """Shows only the object (and lab lights/camera) in renders."""
    for x in bpy.context.scene.objects:
        if x.type in ('MESH', 'CURVE', 'EMPTY', 'ARMATURE'):
            x.hide_render = x is not o and o not in (x.parent,) and x.parent is not o
    o.hide_render = False


def shoot(o, name, view='side', outline=0.025):
    """Renders the object as a transparent sprite: OUT/name.png."""
    if outline:
        add_outline(o, outline)
    isolate(o)
    frame_camera(o, view)
    bpy.context.scene.render.filepath = f"{OUT}/{name}.png"
    bpy.ops.render.render(write_still=True)
    return f"{OUT}/{name}.png"


def shoot_frames(o, name, n, pose_fn, view='side', outline=0.025, frame_at=0):
    """Renders n animation frames; pose_fn(o, i, n) poses the object for frame i. Writes OUT/name_fNN.png.
    The camera is framed on frame `frame_at` (the biggest pose, e.g. the last frame of a growing splash)."""
    if outline:
        add_outline(o, outline)
    isolate(o)
    pose_fn(o, frame_at, n)
    frame_camera(o, view, pad=1.25)
    paths = []
    for i in range(n):
        pose_fn(o, i, n)
        bpy.context.view_layer.update()
        bpy.context.scene.render.filepath = f"{OUT}/{name}_f{i:02d}.png"
        bpy.ops.render.render(write_still=True)
        paths.append(bpy.context.scene.render.filepath)
    pose_fn(o, 0, n)
    return paths


def export_glb(o, name):
    """Exports the object as a GLB with plain PBR colours (cel nodes and outline left out)."""
    sc = bpy.context.scene
    tmp = o.copy()
    tmp.data = o.data.copy()
    lab_collection().objects.link(tmp)
    for m in list(tmp.modifiers):
        if m.name in ('outline', 'wiggle'):
            tmp.modifiers.remove(m)
    # Exported centred in a unit box; scripts/blender-pack.mjs then re-pivots it to the library convention
    # (scripts/model-pivot.mjs: bottom-centre origin, real height in metres, front turned to +Z).
    tmp.location = (0, 0, 0)
    tmp.rotation_euler = (0, 0, 0)
    tmp.scale = (1, 1, 1)
    bpy.context.view_layer.update()
    lo = Vector([min(c[i] for c in tmp.bound_box) for i in range(3)])
    hi = Vector([max(c[i] for c in tmp.bound_box) for i in range(3)])
    centre, ext = (lo + hi) / 2, max(hi - lo)
    tmp.data.transform(__import__('mathutils').Matrix.Translation(-centre))
    s = 1.0 / max(ext, 1e-6)
    tmp.data.transform(__import__('mathutils').Matrix.Diagonal((s, s, s, 1)))
    # Lighter for phones: collapse to about a third of the faces (smooth cartoon shapes keep their look).
    if len(tmp.data.polygons) > 1500:
        dec = tmp.modifiers.new('decimate', 'DECIMATE')
        dec.ratio = max(0.25, 1500 / len(tmp.data.polygons))
    # swap cel materials for plain principled copies with the same base colour
    for i, slot in enumerate(tmp.material_slots):
        m = slot.material
        if not m:
            continue
        if m.get('mm_outline'):
            continue
        pm = bpy.data.materials.get(m.name + " (pbr)")
        if not pm:
            pm = bpy.data.materials.new(m.name + " (pbr)")
            pm.use_nodes = True
            b = pm.node_tree.nodes.get('Principled BSDF')
            base = tuple(m.get('mm_base', [0.8, 0.8, 0.8, 1]))
            b.inputs['Base Color'].default_value = base
            b.inputs['Roughness'].default_value = 0.6
            b.inputs['Metallic'].default_value = 0.0
            if m.get('mm_glow', 0) > 0:
                b.inputs['Emission Color'].default_value = base
                b.inputs['Emission Strength'].default_value = float(m['mm_glow'])
        slot.material = pm
    bpy.ops.object.select_all(action='DESELECT')
    tmp.select_set(True)
    bpy.context.view_layer.objects.active = tmp
    path = f"{OUT}/{name}.glb"
    # use_active_scene: only the lab scene, so objects selected in the user's own scenes stay out.
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, use_active_scene=True, export_format='GLB',
                              export_apply=True, export_yup=True, export_materials='EXPORT')
    bpy.data.objects.remove(tmp, do_unlink=True)
    return path


def clear_lab_models():
    """Removes the lab's models (keeps lights and camera)."""
    for o in list(lab_collection().objects):
        if o.type == 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
