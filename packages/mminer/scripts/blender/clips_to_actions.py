"""
Keys mMiner's animation library onto the rigged hero in Blender, one Action per clip, so the clips can be
watched, polished by hand (Graph Editor, pose tools) and exported back as glTF.

exec(open(r"C:/mMiner/scripts/blender/asset_lab.py").read())
exec(open(r"C:/mMiner/scripts/blender/clips_to_actions.py").read())
hero = load_hero(); make_actions(hero, ids=None)   # all clips in assets-src/blender/anim-frames.json

Channel meanings are in src/runtime/anim/clip.ts. The hero (Meshy rig) rests in a T-pose, faces -Y in
Blender, Z up, its left on +X. Each channel is a rotation about a WORLD axis applied in the bone's own
frame (the same method as scripts/add-hero-clips.mjs and the engine's retargeting).
"""
import bpy, json, math
from mathutils import Matrix, Quaternion, Vector

HERO_GLB = "C:/mMiner/public/library/pack/hero-rigged.glb"
FRAMES_JSON = "C:/mMiner/assets-src/blender/anim-frames.json"
HERO_H = 1.3     # metres; clip hipsY/hipsX are for a 1.75 m person
SIDE, FWD, UP = Vector((1, 0, 0)), Vector((0, -1, 0)), Vector((0, 0, 1))


def load_hero():
    """Imports the rigged hero into the lab scene once and returns its armature."""
    sc = bpy.context.scene
    arm = next((o for o in sc.objects if o.type == 'ARMATURE' and o.get('mm_hero')), None)
    if arm:
        return arm
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=HERO_GLB)
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == 'ARMATURE')
    arm['mm_hero'] = True
    arm.name = "mMiner Hero"
    for o in new:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        lab_collection().objects.link(o)
    # keep the imported clips (Idle/Walk/Run) but start from rest
    arm.animation_data_create()
    arm.animation_data.action = None
    return arm


def q(axis, deg):
    return Quaternion(axis, math.radians(deg))


def bone_delta(arm, name, world_rot):
    """Pose rotation (bone-local) that turns the bone by `world_rot` around its own pivot, from rest."""
    b = arm.data.bones.get(name)
    if not b:
        return None
    M = (arm.matrix_world.to_3x3() @ b.matrix_local.to_3x3()).to_quaternion()
    return M.inverted() @ world_rot @ M


BONES = {
    'hips': 'Hips', 'spine': ['Spine', 'Spine01', 'Spine02'], 'neck': 'neck', 'head': 'Head',
    'armL': 'LeftArm', 'armR': 'RightArm', 'foreL': 'LeftForeArm', 'foreR': 'RightForeArm',
    'legL': 'LeftUpLeg', 'legR': 'RightUpLeg', 'kneeL': 'LeftLeg', 'kneeR': 'RightLeg', 'footL': 'LeftFoot', 'footR': 'RightFoot',
}


def pose_rotations(c):
    """World-space rotations per bone for one frame of channels `c` (dict channel → value)."""
    g = lambda k: c.get(k, 0.0)
    rot = {}
    rot['Hips'] = q(UP, g('hipsTurn')) @ q(SIDE, g('hipsPitch')) @ q(Vector((0, 1, 0)), g('hipsRoll'))
    sp = q(UP, g('torsoTurn') / 3) @ q(SIDE, g('torsoPitch') / 3) @ q(Vector((0, 1, 0)), g('torsoRoll') / 3)
    for b in BONES['spine']:
        rot[b] = sp
    hd = q(UP, g('headTurn') / 2) @ q(SIDE, g('headPitch') / 2) @ q(Vector((0, 1, 0)), g('headRoll') / 2)
    rot['neck'] = hd
    rot['Head'] = hd
    # Arms: from the T-pose, lower to the side (about the forward axis), raise out by armOut, then swing.
    rot['LeftArm'] = q(SIDE, g('armL')) @ q(Vector((0, 1, 0)), 90 - g('armOutL')) @ q(Vector((1, 0, 0)), g('armTwistL'))
    rot['RightArm'] = q(SIDE, g('armR')) @ q(Vector((0, 1, 0)), -(90 - g('armOutR'))) @ q(Vector((-1, 0, 0)), g('armTwistR'))
    rot['LeftForeArm'] = q(UP, -g('elbowL'))
    rot['RightForeArm'] = q(UP, g('elbowR'))
    rot['LeftUpLeg'] = q(SIDE, g('legL')) @ q(Vector((0, 1, 0)), -g('legOutL'))
    rot['RightUpLeg'] = q(SIDE, g('legR')) @ q(Vector((0, 1, 0)), g('legOutR'))
    rot['LeftLeg'] = q(SIDE, g('kneeL'))
    rot['RightLeg'] = q(SIDE, g('kneeR'))
    rot['LeftFoot'] = q(SIDE, -g('footL'))
    rot['RightFoot'] = q(SIDE, -g('footR'))
    return rot


def all_fcurves(act):
    """F-curves of an action: Blender 5 keeps them in layers / strips / channel bags."""
    if hasattr(act, 'fcurves'):
        return list(act.fcurves)
    out = []
    for layer in getattr(act, 'layers', []):
        for strip in layer.strips:
            for bag in getattr(strip, 'channelbags', []):
                out.extend(bag.fcurves)
    return out


def make_actions(arm, ids=None, limit=None):
    """One Action per clip (fake user, cyclic F-curves for loops). Returns the action names."""
    data = json.load(open(FRAMES_JSON))
    chans = data['channels']
    fps = data['fps']
    bpy.context.scene.render.fps = fps
    pb = arm.pose.bones
    for p in pb:
        p.rotation_mode = 'QUATERNION'
    hips_rest = arm.data.bones['Hips']
    # Rotation only (the rig is stored in centimetres: the unit change is in `scale` below).
    to_local = (arm.matrix_world.to_quaternion() @ hips_rest.matrix_local.to_quaternion()).inverted().to_matrix()
    scale = HERO_H / 1.75 / max(arm.matrix_world.to_scale()[2], 1e-6)
    made = []
    clips = [c for c in data['clips'] if not ids or c['id'] in ids]
    if limit:
        clips = clips[:limit]
    for clip in clips:
        name = f"mm {clip['id']}"
        act = bpy.data.actions.get(name) or bpy.data.actions.new(name)
        act.use_fake_user = True
        act['mm_category'] = clip['category']
        act['mm_name'] = clip['name']
        arm.animation_data.action = act
        for i, vals in enumerate(clip['frames']):
            c = dict(zip(chans, vals))
            f = i + 1
            for bone, wr in pose_rotations(c).items():
                if bone not in pb:
                    continue
                d = bone_delta(arm, bone, wr)
                pb[bone].rotation_quaternion = d
                pb[bone].keyframe_insert('rotation_quaternion', frame=f, group=bone)
            off = Vector((c.get('hipsX', 0) * -1, 0, c.get('hipsY', 0))) * scale
            pb['Hips'].location = to_local @ off
            pb['Hips'].keyframe_insert('location', frame=f, group='Hips')
        for fc in all_fcurves(act):
            for kp in fc.keyframe_points:
                kp.interpolation = 'LINEAR'
            if clip['loop'] and not any(m.type == 'CYCLES' for m in fc.modifiers):
                fc.modifiers.new('CYCLES')
        act.use_frame_range = True
        act.frame_range = (1, len(clip['frames']))
        made.append(name)
    return made


def show(arm, clip_id):
    """Puts a clip on the hero and sets the timeline to it (to watch it with Space)."""
    act = bpy.data.actions.get(f"mm {clip_id}")
    arm.animation_data.action = act
    s, e = act.frame_range
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = int(s), int(e)
    bpy.context.scene.frame_set(int(s))
    return act
