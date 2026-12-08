"""Builds the sea pack: sprites, animation frames and GLBs (exec after asset_lab.py and models_sea.py)."""
import math, json

FRAMES = 6

def bend_wiggle(amount=14):
    """Swim wiggle seen from the side: a bend along the body that swings up and down."""
    def pose(o, i, n):
        m = o.modifiers.get('wiggle') or o.modifiers.new('wiggle', 'SIMPLE_DEFORM')
        m.deform_method = 'BEND'
        m.deform_axis = 'Y'
        m.angle = math.radians(amount * math.sin(i / n * math.tau))
        # keep the outline last so it follows the bend
        if o.modifiers.get('outline'):
            o.modifiers.move(o.modifiers.find('outline'), len(o.modifiers) - 1)
    return pose

def squash_pulse(amount=0.14):
    def pose(o, i, n):
        k = math.sin(i / n * math.tau)
        o.scale = (1 + amount * k * 0.6, 1 + amount * k * 0.6, 1 - amount * k)
    return pose

def sway(amount=10):
    def pose(o, i, n):
        m = o.modifiers.get('wiggle') or o.modifiers.new('wiggle', 'SIMPLE_DEFORM')
        m.deform_method = 'BEND'
        m.deform_axis = 'Y'
        m.angle = math.radians(amount * math.sin(i / n * math.tau))
        if o.modifiers.get('outline'):
            o.modifiers.move(o.modifiers.find('outline'), len(o.modifiers) - 1)
    return pose

def scuttle(amount=0.06):
    def pose(o, i, n):
        k = math.sin(i / n * math.tau)
        o.location = (amount * k, 0, abs(k) * amount * 0.6)
        o.rotation_euler = (0, math.radians(4 * k), 0)
    return pose

FISH = [
    ("sea-fish-orange", "Orange fish", dict(body="#FF8A3D", fin="#FFD23F", belly="#FFE7A8")),
    ("sea-fish-blue", "Blue fish", dict(body="#3D8BFF", fin="#7FD6FF", belly="#D6F1FF")),
    ("sea-fish-green", "Green fish", dict(body="#3FBF6A", fin="#C8F06A", belly="#E9FBD0")),
    ("sea-fish-purple", "Purple fish", dict(body="#9B5DE5", fin="#FF7AC8", belly="#F0DDFF", long=1.15, tall=0.85)),
    ("sea-fish-red", "Red fish", dict(body="#E8473C", fin="#FF9F7A", belly="#FFD9CC", long=0.9, tall=1.15)),
    ("sea-fish-gold", "Golden fish", dict(body="#F2B33D", fin="#FFE27A", belly="#FFF4CC")),
]

OTHERS = [
    ("sea-shark", "Shark", lambda: make_shark("Shark"), bend_wiggle(10), 'side'),
    ("sea-jellyfish", "Jellyfish", lambda: make_jellyfish("Jellyfish"), squash_pulse(0.16), 'side'),
    ("sea-octopus", "Octopus", lambda: make_octopus("Octopus"), squash_pulse(0.1), 'side'),
    ("sea-crab", "Crab", lambda: make_crab("Crab"), scuttle(0.08), 'side'),
    ("sea-turtle", "Turtle", lambda: make_turtle("Turtle"), squash_pulse(0.05), '34'),
    ("sea-boat", "Rowing boat", lambda: make_boat("Boat"), None, '34'),
    ("sea-hook", "Fishing hook", lambda: make_hook("Hook"), None, 'side'),
    ("sea-seaweed", "Seaweed", lambda: make_seaweed("Seaweed"), sway(14), 'side'),
]

def build_sea(only=None):
    setup_lab()
    made = []
    jobs = [(i, n, (lambda kw=kw, n=n: make_fish(n, **kw)), bend_wiggle(14), 'side') for i, n, kw in FISH] + OTHERS
    for item_id, name, make, anim, view in jobs:
        if only and item_id not in only:
            continue
        clear_lab_models()
        o = make()
        export_glb(o, item_id)
        shoot(o, item_id, view)
        frames = 0
        if anim:
            shoot_frames(o, item_id, FRAMES, anim, view)
            frames = FRAMES
        made.append({"id": item_id, "name": name, "set": "Sea", "frames": frames, "view": view})
    if not only:  # a partial rebuild keeps the full list
        with open(f"{OUT}/sea.json", "w") as fh:
            json.dump(made, fh, indent=1)
    return made
