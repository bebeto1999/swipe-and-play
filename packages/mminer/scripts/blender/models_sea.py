"""Sea pack models for the mMiner Asset Lab (exec after asset_lab.py). Everything faces +X (right)."""
import math
from mathutils import Vector


def make_fish(name="Fish", body="#FF8A3D", fin="#FFD23F", belly=None, stripes=None, long=1.0, tall=1.0):
    """A round cartoon fish: body, lighter belly, forked tail, top and side fins, big eye, small smile."""
    belly = belly or fin
    L, H = 1.0 * long, 0.66 * tall
    parts = [
        sphere(name + " body", (0, 0, 0), (L, 0.48, H), toon(body)),
        sphere(name + " belly", (0.05, -0.03, -H * 0.16), (L * 0.78, 0.44, H * 0.58), toon(belly)),
        # forked tail: two rounded, flattened lobes fanning out behind the body
        sphere(name + " tail top", (-L * 0.62, 0, H * 0.2), (0.46, 0.07, 0.24), toon(fin), rot=(0, 35, 0)),
        sphere(name + " tail bot", (-L * 0.62, 0, -H * 0.2), (0.46, 0.07, 0.24), toon(fin), rot=(0, -35, 0)),
        # top fin (rounded crest) and a small side fin tucked behind the eye
        sphere(name + " top fin", (-0.08, 0, H * 0.42), (0.5, 0.06, 0.26), toon(fin), rot=(0, -12, 0)),
        sphere(name + " side fin", (0.02, -0.25, -0.1), (0.24, 0.04, 0.13), toon(fin), rot=(0, 30, 0)),
        # mouth
        torus(name + " mouth", (L * 0.47, -0.12, -0.08), (0.08, 0.08, 0.06), toon('#7A2E35'), rot=(90, 0, 0), major=0.5, minor=0.18),
    ]
    if stripes:
        for i, x in enumerate((-0.2, 0.06)):
            parts.append(sphere(f"{name} stripe {i}", (x, -0.005, 0.0), (0.13, 0.485, H * 0.86), toon(stripes)))
    parts += eye(name + " eye", (L * 0.26, -0.2, H * 0.14), size=0.22, look=(0.3, -1, 0.05))
    return join(parts, name)


def make_shark(name="Shark"):
    parts = [
        sphere(name + " body", (0, 0, 0), (2.0, 0.6, 0.62), toon('#6F8FAF')),
        sphere(name + " belly", (0.15, -0.05, -0.14), (1.7, 0.55, 0.38), toon('#E8EEF2')),
        cone(name + " fin", (0.05, 0, 0.42), (0.5, 0.1, 0.55), toon('#5C7A99'), rot=(0, -25, 0)),
        cone(name + " tail top", (-1.05, 0, 0.22), (0.5, 0.09, 0.5), toon('#5C7A99'), rot=(0, 55, 0)),
        cone(name + " tail bot", (-1.0, 0, -0.12), (0.35, 0.09, 0.32), toon('#5C7A99'), rot=(0, 125, 0)),
        cone(name + " side fin", (0.2, -0.3, -0.2), (0.35, 0.06, 0.3), toon('#5C7A99'), rot=(30, 130, 0)),
        box(name + " grin", (0.72, -0.24, -0.12), (0.34, 0.05, 0.08), toon('#FFFFFF'), rot=(0, 10, 0), bevel=0.02),
    ]
    parts += eye(name + " eye", (0.62, -0.24, 0.1), size=0.17, look=(0.4, -1, 0))
    return join(parts, name)


def make_jellyfish(name="Jellyfish", color="#FF7AC8"):
    parts = [
        sphere(name + " bell", (0, 0, 0.3), (1.0, 1.0, 0.75), toon(color, glow=0.15)),
        cylinder(name + " rim", (0, 0, 0.04), (1.02, 1.02, 0.1), toon(color)),
    ]
    for i in range(5):
        a = (i / 5) * math.tau
        x, y = math.cos(a) * 0.3, math.sin(a) * 0.3
        for j in range(4):
            parts.append(sphere(f"{name} t{i}{j}", (x + math.sin(j * 1.3 + i) * 0.06, y, -0.15 - j * 0.2), (0.1, 0.1, 0.22), toon(color)))
    parts += eye(name + " eyeL", (0.17, -0.42, 0.32), 0.14)
    parts += eye(name + " eyeR", (-0.17, -0.42, 0.32), 0.14)
    return join(parts, name)


def make_crab(name="Crab", color="#E8473C"):
    c = toon(color)
    parts = [sphere(name + " shell", (0, 0, 0.35), (1.0, 0.7, 0.55), c)]
    for s in (-1, 1):
        parts += [
            cylinder(f"{name} arm{s}", (s * 0.6, -0.15, 0.55), (0.12, 0.12, 0.45), c, rot=(0, s * 40, 0)),
            sphere(f"{name} claw{s}", (s * 0.82, -0.18, 0.82), (0.34, 0.24, 0.3), c),
            cone(f"{name} pincer{s}", (s * 0.92, -0.18, 1.0), (0.12, 0.1, 0.22), c, rot=(0, s * 20, 0)),
        ]
        for k in range(3):
            parts.append(cylinder(f"{name} leg{s}{k}", (s * (0.45 + k * 0.08), 0.05 - k * 0.12, 0.12), (0.07, 0.07, 0.4), c, rot=(0, s * 55, 0)))
        parts += [cylinder(f"{name} stalk{s}", (s * 0.18, -0.25, 0.75), (0.06, 0.06, 0.3), c)]
        parts += eye(f"{name} eye{s}", (s * 0.18, -0.25, 0.95), 0.16)
    return join(parts, name)


def make_octopus(name="Octopus", color="#9B5DE5"):
    c = toon(color)
    parts = [sphere(name + " head", (0, 0, 0.75), (1.0, 0.9, 1.05), c)]
    for i in range(8):
        a = (i / 8) * math.tau
        for j in range(4):
            r = 0.38 + j * 0.16
            parts.append(sphere(f"{name} arm{i}{j}", (math.cos(a) * r, math.sin(a) * r, 0.22 - j * 0.04 + (0.08 if j == 3 else 0)), (0.2 - j * 0.03,) * 3, c))
    parts += eye(name + " eyeL", (0.2, -0.42, 0.75), 0.2)
    parts += eye(name + " eyeR", (-0.2, -0.42, 0.75), 0.2)
    return join(parts, name)


def make_turtle(name="Turtle"):
    shell, skin = toon('#4F9A55'), toon('#9ED36A')
    parts = [
        sphere(name + " shell", (0, 0, 0.3), (1.3, 1.0, 0.7), shell),
        sphere(name + " plate", (0, -0.02, 0.18), (1.25, 0.95, 0.3), toon('#E9D99A')),
        sphere(name + " head", (0.85, 0, 0.32), (0.45, 0.4, 0.38), skin),
    ]
    for sx, sy in ((0.45, -0.45), (0.45, 0.45), (-0.45, -0.45), (-0.45, 0.45)):
        parts.append(sphere(f"{name} flipper{sx}{sy}", (sx, sy * 1.05, 0.12), (0.45, 0.22, 0.12), skin, rot=(0, 0, 25 if sy < 0 else -25)))
    parts += eye(name + " eye", (1.02, -0.15, 0.4), 0.13, look=(0.5, -1, 0))
    return join(parts, name)


def make_boat(name="Boat", hull="#D0533A", trim="#F2E3C6"):
    """An open rowing boat: the lower half of a long ellipsoid, a dark inside, a cream rim, a seat and oars."""
    h = sphere(name + " hull", (0, 0, 0.42), (2.4, 1.0, 0.9), toon(hull))
    cut(h, (0, 0, 0.42), keep='below', fill=False)
    inside = sphere(name + " inside", (0, 0, 0.42), (2.25, 0.88, 0.75), toon('#6B3A2A'))
    cut(inside, (0, 0, 0.42), keep='below', fill=False)
    rim = torus(name + " rim", (0, 0, 0.42), (2.4, 1.0, 1.0), toon(trim), major=0.5, minor=0.035)
    parts = [h, inside, rim,
             box(name + " seat", (-0.15, 0, 0.3), (0.28, 0.86, 0.06), toon('#C98A5E'), bevel=0.02),
             cylinder(name + " oar", (0.1, 0, 0.5), (0.05, 0.05, 1.9), toon('#C98A5E'), rot=(80, 0, 25)),
             sphere(name + " blade", (0.3, -0.85, 0.32), (0.16, 0.05, 0.32), toon('#C98A5E'), rot=(80, 0, 25))]
    return join(parts, name)


def make_hook(name="Hook"):
    """A J-shaped fishing hook: eye, straight shank, U bend and a barbed point."""
    steel = toon('#C9D1DB', shine=0.6)
    bend = torus(name + " bend", (0.22, 0, 0.3), (0.44, 0.44, 0.44), steel, rot=(90, 0, 0), major=0.5, minor=0.12)
    cut(bend, (0.22, 0, 0.3), keep='below', fill=False)
    parts = [
        cylinder(name + " shank", (0, 0, 0.78), (0.055, 0.055, 0.96), steel),
        torus(name + " eye", (0, 0, 1.32), (0.16, 0.16, 0.16), steel, rot=(90, 0, 0), major=0.5, minor=0.22),
        bend,
        cylinder(name + " point", (0.44, 0, 0.42), (0.05, 0.05, 0.26), steel),
        cone(name + " barb", (0.44, 0, 0.6), (0.1, 0.1, 0.16), steel),
    ]
    return join(parts, name)


def make_seaweed(name="Seaweed", color="#3FBF7F"):
    parts = []
    for k, x in enumerate((-0.25, 0, 0.25)):
        for j in range(7):
            parts.append(sphere(f"{name} b{k}{j}", (x + math.sin(j * 0.9 + k) * 0.12, 0, 0.12 + j * 0.22 + k * 0.05), (0.16, 0.1, 0.26), toon(color)))
    return join(parts, name)
