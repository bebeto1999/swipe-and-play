"""Vehicles, food, farm & animals and sports models for the mMiner Asset Lab (exec after asset_lab.py).
Side-view things face +X (right). Each make_* returns one joined object with its origin at the bottom."""
import math
from mathutils import Vector

# ---------------------------------------------------------------- shared bits

def wheel(name, loc, r=0.32, w=0.22, tyre='#2B2B33', hub='#C9D1DB'):
    return [cylinder(name + " tyre", loc, (r * 2, r * 2, w), toon(tyre), rot=(90, 0, 0)),
            cylinder(name + " hub", (loc[0], loc[1] - w * 0.52, loc[2]), (r * 0.9, r * 0.9, 0.04), toon(hub, shine=0.6), rot=(90, 0, 0)),
            cylinder(name + " cap", (loc[0], loc[1] - w * 0.56, loc[2]), (r * 0.35, r * 0.35, 0.04), toon('#5A6070'), rot=(90, 0, 0))]


def window(name, loc, scale, rot=(0, 0, 0)):
    return box(name, loc, scale, toon('#9FD8FF', shine=0.7), rot=rot, bevel=0.04)


def face_eyes(name, x, y, z, size=0.13, gap=0.18, look=(0, -1, 0)):
    return eye(name + " eyeL", (x - gap / 2, y, z), size, look) + eye(name + " eyeR", (x + gap / 2, y, z), size, look)

# ---------------------------------------------------------------- vehicles

def make_car(name="Car", body="#E8473C", roof=None, kind="car"):
    roof = roof or body
    c = toon(body)
    parts = [box(name + " body", (0, 0, 0.55), (2.4, 1.1, 0.55), c, bevel=0.18),
             box(name + " cabin", (-0.15, 0, 1.0), (1.3, 1.0, 0.55), toon(roof), bevel=0.18),
             window(name + " window front", (0.38, -0.47, 1.0), (0.42, 0.08, 0.38)),
             window(name + " window back", (-0.5, -0.47, 1.0), (0.5, 0.08, 0.38)),
             box(name + " bumper", (1.18, 0, 0.42), (0.12, 1.0, 0.18), toon('#C9D1DB', shine=0.6), bevel=0.05),
             sphere(name + " light", (1.2, -0.38, 0.62), (0.1, 0.16, 0.12), toon('#FFE27A', glow=0.8))]
    parts += wheel(name + " wf", (0.75, -0.42, 0.32)) + wheel(name + " wb", (-0.75, -0.42, 0.32))
    if kind == "police":
        parts += [box(name + " siren", (-0.15, 0, 1.33), (0.5, 0.25, 0.12), toon('#3D8BFF', glow=0.6), bevel=0.04),
                  box(name + " siren r", (0.05, 0, 1.33), (0.2, 0.26, 0.13), toon('#FF3D3D', glow=0.6), bevel=0.04),
                  box(name + " stripe", (0, -0.56, 0.6), (2.2, 0.02, 0.16), toon('#FFFFFF'), bevel=0)]
    if kind == "taxi":
        parts += [box(name + " sign", (-0.15, 0, 1.36), (0.45, 0.3, 0.18), toon('#1E1A26'), bevel=0.04),
                  box(name + " checks", (0, -0.56, 0.48), (2.2, 0.02, 0.12), toon('#1E1A26'), bevel=0)]
    if kind == "race":
        parts = [box(name + " body", (0, 0, 0.45), (2.6, 1.0, 0.35), c, bevel=0.15),
                 sphere(name + " cockpit", (-0.1, 0, 0.72), (0.9, 0.7, 0.4), toon('#1E1A26', shine=0.7)),
                 box(name + " spoiler", (-1.25, 0, 0.95), (0.3, 1.1, 0.08), c, bevel=0.03),
                 box(name + " strut", (-1.2, 0, 0.75), (0.08, 0.6, 0.35), toon('#2B2B33'), bevel=0.02),
                 box(name + " number", (0.3, -0.51, 0.5), (0.4, 0.02, 0.24), toon('#FFFFFF'), bevel=0)]
        parts += wheel(name + " wf", (0.85, -0.42, 0.3), r=0.3, w=0.3) + wheel(name + " wb", (-0.85, -0.42, 0.32), r=0.34, w=0.32)
    return join(parts, name)


def make_truck(name="Truck", body="#3D8BFF", load="#F2B33D"):
    parts = [box(name + " cab", (1.1, 0, 0.85), (1.0, 1.1, 1.1), toon(body), bevel=0.16),
             window(name + " window", (1.4, -0.52, 1.05), (0.5, 0.08, 0.45)),
             box(name + " bed", (-0.5, 0, 0.65), (2.3, 1.15, 0.7), toon(load), bevel=0.1),
             box(name + " chassis", (0.2, 0, 0.3), (3.4, 0.9, 0.2), toon('#5A6070'), bevel=0.05),
             sphere(name + " light", (1.62, -0.38, 0.6), (0.08, 0.14, 0.12), toon('#FFE27A', glow=0.8))]
    parts += wheel(name + " w1", (1.1, -0.45, 0.35), r=0.35) + wheel(name + " w2", (-0.4, -0.45, 0.35), r=0.35) + wheel(name + " w3", (-1.2, -0.45, 0.35), r=0.35)
    return join(parts, name)


def make_bus(name="Bus", body="#F2B33D"):
    parts = [box(name + " body", (0, 0, 1.0), (4.0, 1.2, 1.5), toon(body), bevel=0.2),
             box(name + " stripe", (0, -0.61, 0.72), (3.9, 0.02, 0.14), toon('#E8473C'), bevel=0)]
    for i in range(5):
        parts.append(window(f"{name} w{i}", (-1.45 + i * 0.68, -0.58, 1.25), (0.52, 0.08, 0.5)))
    parts += wheel(name + " wf", (1.3, -0.5, 0.35), r=0.36) + wheel(name + " wb", (-1.3, -0.5, 0.35), r=0.36)
    return join(parts, name)


def make_plane(name="Plane", body="#F2F3F5", trim="#3D8BFF"):
    parts = [sphere(name + " body", (0, 0, 0.6), (3.0, 0.7, 0.7), toon(body)),
             sphere(name + " nose", (1.4, 0, 0.6), (0.4, 0.5, 0.5), toon(trim)),
             box(name + " wing", (0.1, 0, 0.5), (0.8, 3.4, 0.08), toon(trim), bevel=0.04),
             box(name + " tail fin", (-1.35, 0, 1.05), (0.5, 0.08, 0.7), toon(trim), rot=(0, -20, 0), bevel=0.04),
             box(name + " tail wing", (-1.35, 0, 0.7), (0.4, 1.2, 0.06), toon(trim), bevel=0.03)]
    for i in range(4):
        parts.append(sphere(f"{name} win{i}", (0.7 - i * 0.4, -0.33, 0.72), (0.14, 0.06, 0.14), toon('#9FD8FF', shine=0.7)))
    return join(parts, name)


def make_helicopter(name="Helicopter", body="#E8473C"):
    parts = [sphere(name + " body", (0, 0, 0.8), (1.6, 1.0, 1.1), toon(body)),
             sphere(name + " glass", (0.45, 0, 0.9), (0.8, 0.85, 0.75), toon('#9FD8FF', shine=0.7)),
             cylinder(name + " boom", (-1.2, 0, 0.95), (0.18, 0.18, 1.6), toon(body), rot=(0, 90, 0)),
             box(name + " tail rotor", (-1.95, -0.12, 1.1), (0.08, 0.04, 0.6), toon('#2B2B33'), bevel=0),
             cylinder(name + " mast", (0, 0, 1.45), (0.1, 0.1, 0.3), toon('#2B2B33')),
             box(name + " rotor", (0, 0, 1.6), (3.2, 0.16, 0.05), toon('#2B2B33'), bevel=0.02),
             box(name + " skid", (0, -0.4, 0.12), (1.8, 0.08, 0.08), toon('#5A6070'), bevel=0.03),
             box(name + " skid2", (0, 0.4, 0.12), (1.8, 0.08, 0.08), toon('#5A6070'), bevel=0.03)]
    return join(parts, name)


def make_train(name="Train", body="#3FBF6A"):
    parts = [cylinder(name + " boiler", (0.5, 0, 0.95), (0.9, 0.9, 1.8), toon(body), rot=(0, 90, 0)),
             box(name + " cab", (-0.75, 0, 1.15), (1.0, 1.1, 1.3), toon(body), bevel=0.12),
             box(name + " roof", (-0.75, 0, 1.85), (1.2, 1.2, 0.12), toon('#2B2B33'), bevel=0.05),
             window(name + " window", (-0.75, -0.56, 1.35), (0.5, 0.08, 0.4)),
             cylinder(name + " chimney", (1.1, 0, 1.55), (0.3, 0.3, 0.5), toon('#2B2B33')),
             box(name + " base", (0.1, 0, 0.45), (2.9, 1.0, 0.2), toon('#E8473C'), bevel=0.05),
             cone(name + " grill", (1.55, 0, 0.45), (0.5, 0.9, 0.4), toon('#5A6070'), rot=(0, 90, 0), seg=4)]
    for i, x in enumerate((0.9, 0.1, -0.7)):
        parts += wheel(f"{name} w{i}", (x, -0.48, 0.32), r=0.3)
    return join(parts, name)

# ---------------------------------------------------------------- food

def make_burger(name="Burger"):
    parts = [sphere(name + " bun top", (0, 0, 0.78), (1.3, 1.3, 0.75), toon('#E0A050')),
             cylinder(name + " lettuce", (0, 0, 0.55), (1.38, 1.38, 0.08), toon('#7FD34E')),
             cylinder(name + " cheese", (0, 0, 0.48), (1.32, 1.32, 0.06), toon('#FFC93D'), seg=4, rot=(0, 0, 45)),
             cylinder(name + " patty", (0, 0, 0.38), (1.3, 1.3, 0.18), toon('#6B3A2A')),
             cylinder(name + " bun bottom", (0, 0, 0.15), (1.25, 1.25, 0.3), toon('#E0A050'))]
    for i in range(7):
        a = i / 7 * math.tau
        parts.append(sphere(f"{name} seed{i}", (math.cos(a) * 0.35, math.sin(a) * 0.35 - 0.1, 1.1), (0.08, 0.05, 0.04), toon('#FFF4CC')))
    return join(parts, name)


def make_pizza(name="Pizza slice"):
    # Tip to the right, crust along the back (left) edge.
    slice_ = prism(name + " slice", [(0.95, 0), (-0.45, -0.8), (-0.45, 0.8)], 0.16, 'z', (0, 0, 0), toon('#FFC93D'))
    parts = [slice_, cylinder(name + " crust", (-0.47, 0, 0.14), (0.26, 0.26, 1.75), toon('#E0A050'), rot=(90, 0, 0))]
    for i, (x, y) in enumerate(((0.15, 0.1), (-0.15, -0.25), (-0.2, 0.3), (0.35, -0.05))):
        parts.append(cylinder(f"{name} pep{i}", (x, y, 0.18), (0.22, 0.22, 0.04), toon('#D0533A')))
    return join(parts, name)


def make_cake(name="Cake"):
    parts = [cylinder(name + " base", (0, 0, 0.35), (1.6, 1.6, 0.7), toon('#F9C4D8')),
             cylinder(name + " icing", (0, 0, 0.74), (1.65, 1.65, 0.12), toon('#FFFFFF')),
             cylinder(name + " band", (0, 0, 0.3), (1.62, 1.62, 0.1), toon('#FF7AC8')),
             cylinder(name + " candle", (0, 0, 1.0), (0.12, 0.12, 0.45), toon('#7FD6FF')),
             sphere(name + " flame", (0, 0, 1.3), (0.12, 0.12, 0.22), toon('#FFB83D', glow=1.2)),
             sphere(name + " cherry", (0.45, 0, 0.86), (0.18, 0.18, 0.18), toon('#E8473C'))]
    return join(parts, name)


def make_icecream(name="Ice cream"):
    parts = [cone(name + " cone", (0, 0, 0.55), (0.7, 0.7, 1.1), toon('#E0A050'), rot=(180, 0, 0)),
             sphere(name + " scoop1", (0, 0, 1.2), (0.85, 0.85, 0.75), toon('#F9C4D8')),
             sphere(name + " scoop2", (0, 0, 1.75), (0.72, 0.72, 0.62), toon('#8B5A3B')),
             sphere(name + " cherry", (0.05, 0, 2.15), (0.2, 0.2, 0.2), toon('#E8473C'))]
    return join(parts, name)


def make_donut(name="Donut"):
    parts = [torus(name + " dough", (0, 0, 0.25), (1, 1, 1), toon('#E0A050'), major=0.55, minor=0.25),
             torus(name + " icing", (0, 0, 0.33), (1.02, 1.02, 0.9), toon('#FF7AC8'), major=0.55, minor=0.22)]
    for i in range(10):
        a = i / 10 * math.tau
        parts.append(box(f"{name} sprinkle{i}", (math.cos(a) * 0.55, math.sin(a) * 0.55, 0.52), (0.12, 0.03, 0.03), toon(['#FFE27A', '#7FD6FF', '#FFFFFF'][i % 3]), rot=(0, 0, i * 37), bevel=0))
    return join(parts, name)


def make_carrot(name="Carrot"):
    parts = [cone(name + " root", (0, 0, 0.6), (0.45, 0.45, 1.2), toon('#FF8A1F'), rot=(180, 0, 0)),
             cone(name + " leaf1", (0, 0, 1.35), (0.15, 0.15, 0.5), toon('#3FBF6A')),
             cone(name + " leaf2", (0.1, 0, 1.3), (0.13, 0.13, 0.45), toon('#3FBF6A'), rot=(0, 25, 0)),
             cone(name + " leaf3", (-0.1, 0, 1.3), (0.13, 0.13, 0.45), toon('#3FBF6A'), rot=(0, -25, 0))]
    return join(parts, name)


def make_cookie(name="Cookie"):
    parts = [cylinder(name + " cookie", (0, 0, 0.1), (1.2, 1.2, 0.2), toon('#E0A050'))]
    for i, (x, y) in enumerate(((0.2, 0.1), (-0.25, 0.2), (0.05, -0.3), (-0.2, -0.15), (0.3, -0.2))):
        parts.append(sphere(f"{name} chip{i}", (x, y, 0.21), (0.12, 0.12, 0.06), toon('#4A2A1A')))
    return join(parts, name)


def make_watermelon(name="Watermelon slice"):
    rind = cylinder(name + " rind", (0, 0, 0.6), (1.4, 1.4, 0.3), toon('#3FBF6A'), rot=(90, 0, 0))
    cut(rind, (0, 0, 0.6), keep='below')
    flesh = cylinder(name + " flesh", (0, -0.02, 0.6), (1.25, 1.25, 0.31), toon('#FF5A6A'), rot=(90, 0, 0))
    cut(flesh, (0, 0, 0.6), keep='below')
    parts = [rind, flesh]
    for i, x in enumerate((-0.3, 0, 0.3)):
        parts.append(sphere(f"{name} seed{i}", (x, -0.18, 0.4), (0.06, 0.03, 0.1), toon('#1E1A26')))
    return join(parts, name)

# ---------------------------------------------------------------- farm & animals

def make_cow(name="Cow"):
    w, b = toon('#FBFBF8'), toon('#2B2B33')
    parts = [sphere(name + " body", (0, 0, 1.0), (1.8, 1.0, 1.0), w),
             sphere(name + " spot1", (-0.2, -0.45, 1.2), (0.6, 0.15, 0.45), b),
             sphere(name + " spot2", (0.4, -0.45, 0.9), (0.4, 0.12, 0.35), b),
             sphere(name + " head", (1.05, 0, 1.35), (0.75, 0.7, 0.7), w),
             sphere(name + " snout", (1.4, 0, 1.18), (0.4, 0.55, 0.35), toon('#F9C4D8')),
             cone(name + " hornL", (1.0, -0.25, 1.75), (0.1, 0.1, 0.25), toon('#E9D99A')),
             cone(name + " hornR", (1.0, 0.25, 1.75), (0.1, 0.1, 0.25), toon('#E9D99A')),
             sphere(name + " ear", (0.85, -0.38, 1.55), (0.25, 0.12, 0.12), w)]
    for x in (0.55, -0.55):
        for y in (-0.3, 0.3):
            parts.append(cylinder(f"{name} leg{x}{y}", (x, y, 0.35), (0.22, 0.22, 0.7), w))
            parts.append(cylinder(f"{name} hoof{x}{y}", (x, y, 0.05), (0.24, 0.24, 0.1), b))
    parts += face_eyes(name, 1.25, -0.3, 1.45, 0.12, 0.3, look=(0.4, -1, 0))
    return join(parts, name)


def make_pig(name="Pig"):
    p = toon('#F9A8C2')
    parts = [sphere(name + " body", (0, 0, 0.7), (1.5, 1.0, 1.0), p),
             sphere(name + " head", (0.75, 0, 0.9), (0.75, 0.75, 0.7), p),
             cylinder(name + " snout", (1.12, 0, 0.82), (0.3, 0.3, 0.12), toon('#F37DA2'), rot=(0, 90, 0)),
             cone(name + " earL", (0.65, -0.22, 1.25), (0.18, 0.1, 0.25), p, rot=(0, 20, 0)),
             cone(name + " earR", (0.65, 0.22, 1.25), (0.18, 0.1, 0.25), p, rot=(0, 20, 0)),
             torus(name + " tail", (-0.78, 0, 0.9), (0.12, 0.12, 0.12), p, rot=(90, 0, 0), major=0.5, minor=0.2)]
    for x in (0.4, -0.4):
        for y in (-0.25, 0.25):
            parts.append(cylinder(f"{name} leg{x}{y}", (x, y, 0.18), (0.2, 0.2, 0.36), p))
    parts += face_eyes(name, 0.95, -0.28, 1.02, 0.1, 0.25, look=(0.4, -1, 0))
    return join(parts, name)


def make_chicken(name="Chicken"):
    w = toon('#FBFBF8')
    parts = [sphere(name + " body", (0, 0, 0.6), (0.9, 0.7, 0.75), w),
             sphere(name + " head", (0.35, 0, 1.05), (0.45, 0.42, 0.45), w),
             cone(name + " beak", (0.62, 0, 1.03), (0.12, 0.12, 0.2), toon('#FFB83D'), rot=(0, 90, 0)),
             sphere(name + " comb", (0.33, 0, 1.3), (0.22, 0.08, 0.16), toon('#E8473C')),
             sphere(name + " wattle", (0.55, 0, 0.88), (0.08, 0.06, 0.12), toon('#E8473C')),
             sphere(name + " wing", (-0.05, -0.33, 0.62), (0.5, 0.1, 0.35), w),
             cone(name + " tail", (-0.48, 0, 0.85), (0.3, 0.2, 0.35), w, rot=(0, -40, 0)),
             cylinder(name + " legL", (0.05, -0.12, 0.15), (0.05, 0.05, 0.3), toon('#FFB83D')),
             cylinder(name + " legR", (0.05, 0.12, 0.15), (0.05, 0.05, 0.3), toon('#FFB83D'))]
    parts += eye(name + " eye", (0.45, -0.18, 1.1), 0.1, look=(0.5, -1, 0))
    return join(parts, name)


def make_sheep(name="Sheep"):
    wool = toon('#F5F1E6')
    parts = []
    for i, (x, y, z) in enumerate(((0, 0, 0.8), (0.45, 0, 0.85), (-0.45, 0, 0.85), (0, 0.35, 0.95), (0, -0.35, 0.95), (0.25, 0, 1.15), (-0.25, 0, 1.15))):
        parts.append(sphere(f"{name} wool{i}", (x, y, z), (0.75, 0.75, 0.7), wool))
    parts += [sphere(name + " head", (0.85, 0, 1.0), (0.5, 0.45, 0.55), toon('#3A3A4A')),
              sphere(name + " earL", (0.75, -0.3, 1.1), (0.25, 0.08, 0.12), toon('#3A3A4A'))]
    for x in (0.35, -0.35):
        for y in (-0.22, 0.22):
            parts.append(cylinder(f"{name} leg{x}{y}", (x, y, 0.25), (0.13, 0.13, 0.5), toon('#3A3A4A')))
    parts += face_eyes(name, 1.0, -0.22, 1.08, 0.1, 0.2, look=(0.4, -1, 0))
    return join(parts, name)


def make_dog(name="Dog", fur="#C98A5E"):
    f = toon(fur)
    parts = [sphere(name + " body", (0, 0, 0.7), (1.3, 0.75, 0.75), f),
             sphere(name + " head", (0.7, 0, 1.1), (0.7, 0.62, 0.65), f),
             sphere(name + " muzzle", (1.0, 0, 1.0), (0.4, 0.4, 0.32), toon('#F0D9B5')),
             sphere(name + " nose", (1.2, 0, 1.05), (0.12, 0.14, 0.1), toon('#1E1A26')),
             sphere(name + " ear", (0.55, -0.32, 1.25), (0.2, 0.12, 0.4), toon('#8B5A3B'), rot=(0, -20, 0)),
             cylinder(name + " tail", (-0.7, 0, 1.0), (0.1, 0.1, 0.5), f, rot=(0, -40, 0))]
    for x in (0.35, -0.35):
        for y in (-0.2, 0.2):
            parts.append(cylinder(f"{name} leg{x}{y}", (x, y, 0.2), (0.17, 0.17, 0.4), f))
    parts += face_eyes(name, 0.85, -0.28, 1.25, 0.1, 0.24, look=(0.4, -1, 0))
    return join(parts, name)


def make_cat(name="Cat", fur="#FF8A3D"):
    f = toon(fur)
    parts = [sphere(name + " body", (0, 0, 0.6), (1.1, 0.65, 0.65), f),
             sphere(name + " head", (0.55, 0, 1.0), (0.65, 0.6, 0.55), f),
             cone(name + " earL", (0.45, -0.18, 1.32), (0.2, 0.12, 0.25), f),
             cone(name + " earR", (0.45, 0.18, 1.32), (0.2, 0.12, 0.25), f),
             sphere(name + " nose", (0.87, 0, 0.98), (0.06, 0.08, 0.05), toon('#F37DA2')),
             torus(name + " tail", (-0.6, 0, 0.95), (0.5, 0.5, 0.5), f, rot=(90, 0, 0), major=0.5, minor=0.08)]
    for x in (0.3, -0.3):
        for y in (-0.17, 0.17):
            parts.append(cylinder(f"{name} leg{x}{y}", (x, y, 0.18), (0.13, 0.13, 0.36), f))
    parts += face_eyes(name, 0.72, -0.25, 1.05, 0.11, 0.22, look=(0.4, -1, 0))
    return join(parts, name)


def make_rabbit(name="Rabbit"):
    w = toon('#F5F1E6')
    parts = [sphere(name + " body", (0, 0, 0.55), (0.9, 0.75, 0.8), w),
             sphere(name + " head", (0.35, 0, 1.0), (0.55, 0.5, 0.5), w),
             sphere(name + " earL", (0.28, -0.12, 1.5), (0.14, 0.1, 0.55), w, rot=(0, -10, 0)),
             sphere(name + " earR", (0.28, 0.12, 1.5), (0.14, 0.1, 0.55), w, rot=(0, -20, 0)),
             sphere(name + " inner", (0.3, -0.15, 1.5), (0.07, 0.04, 0.4), toon('#F9A8C2'), rot=(0, -10, 0)),
             sphere(name + " tail", (-0.45, 0, 0.6), (0.25, 0.25, 0.25), w),
             sphere(name + " nose", (0.6, 0, 0.98), (0.06, 0.08, 0.05), toon('#F37DA2'))]
    parts += face_eyes(name, 0.48, -0.22, 1.05, 0.1, 0.2, look=(0.4, -1, 0))
    return join(parts, name)


def make_duck(name="Duck"):
    y = toon('#FFD23F')
    parts = [sphere(name + " body", (0, 0, 0.45), (1.0, 0.7, 0.65), y),
             sphere(name + " head", (0.4, 0, 0.95), (0.5, 0.45, 0.48), y),
             sphere(name + " bill", (0.7, 0, 0.9), (0.3, 0.22, 0.1), toon('#FF8A1F')),
             cone(name + " tail", (-0.5, 0, 0.62), (0.25, 0.25, 0.3), y, rot=(0, -50, 0)),
             sphere(name + " wing", (-0.05, -0.32, 0.5), (0.5, 0.1, 0.3), toon('#FFC21F'))]
    parts += eye(name + " eye", (0.52, -0.2, 1.02), 0.09, look=(0.5, -1, 0))
    return join(parts, name)


def make_frog(name="Frog"):
    g = toon('#3FBF6A')
    parts = [sphere(name + " body", (0, 0, 0.45), (1.0, 0.85, 0.7), g),
             sphere(name + " belly", (0.1, -0.1, 0.4), (0.7, 0.65, 0.5), toon('#C8F06A')),
             sphere(name + " legL", (-0.3, -0.42, 0.2), (0.55, 0.3, 0.25), g),
             sphere(name + " legR", (-0.3, 0.42, 0.2), (0.55, 0.3, 0.25), g),
             torus(name + " smile", (0.35, -0.3, 0.45), (0.25, 0.25, 0.25), toon('#2B6B3A'), rot=(90, 0, 0), major=0.5, minor=0.08)]
    parts += eye(name + " eyeL", (0.25, -0.22, 0.85), 0.2, look=(0.3, -1, 0.2)) + eye(name + " eyeR", (0.25, 0.22, 0.85), 0.2, look=(0.3, -1, 0.2))
    return join(parts, name)


def make_barn(name="Barn"):
    red = toon('#D0533A')
    body = box(name + " body", (0, 0, 1.0), (2.6, 2.0, 2.0), red, bevel=0.06)
    # Gable roof: a triangle across the front (XZ) pushed back along Y.
    roof = prism(name + " roof", [(-1.55, 1.95), (1.55, 1.95), (0, 3.1)], 2.25, 'y', (0, 0, 0), toon('#6B3A2A'))
    parts = [body, roof,
             box(name + " door", (0, -1.01, 0.7), (1.1, 0.04, 1.4), toon('#F5F1E6'), bevel=0.02),
             box(name + " x1", (0, -1.04, 0.7), (1.5, 0.03, 0.12), toon('#D0533A'), rot=(0, 45, 0), bevel=0),
             box(name + " x2", (0, -1.04, 0.7), (1.5, 0.03, 0.12), toon('#D0533A'), rot=(0, -45, 0), bevel=0),
             box(name + " loft", (0, -1.01, 1.9), (0.6, 0.04, 0.5), toon('#F5F1E6'), bevel=0.02)]
    return join(parts, name)


def make_fence(name="Fence"):
    wood = toon('#C98A5E')
    parts = []
    for i, x in enumerate((-1.0, 0, 1.0)):
        parts.append(box(f"{name} post{i}", (x, 0, 0.55), (0.18, 0.18, 1.1), wood, bevel=0.03))
        parts.append(cone(f"{name} tip{i}", (x, 0, 1.18), (0.18, 0.18, 0.16), wood, seg=4, rot=(0, 0, 45)))
    parts += [box(name + " rail1", (0, 0, 0.75), (2.3, 0.1, 0.16), wood, bevel=0.02),
              box(name + " rail2", (0, 0, 0.35), (2.3, 0.1, 0.16), wood, bevel=0.02)]
    return join(parts, name)


def make_hay(name="Hay bale"):
    parts = [cylinder(name + " bale", (0, 0, 0.55), (1.1, 1.1, 1.3), toon('#E9C46A'), rot=(0, 90, 0)),
             cylinder(name + " end", (0.66, 0, 0.55), (0.95, 0.95, 0.02), toon('#D4A944'), rot=(0, 90, 0))]
    for k in range(3):
        parts.append(torus(f"{name} ring{k}", (0.66, 0, 0.55), (0.75 - k * 0.22,) * 3, toon('#C9952F'), rot=(0, 90, 0), major=0.5, minor=0.03))
    return join(parts, name)


def make_tractor(name="Tractor"):
    parts = [box(name + " body", (0.3, 0, 0.9), (1.6, 0.9, 0.7), toon('#3FBF6A'), bevel=0.12),
             box(name + " cab", (-0.45, 0, 1.45), (0.9, 0.9, 0.9), toon('#3FBF6A'), bevel=0.1),
             window(name + " window", (-0.45, -0.46, 1.5), (0.6, 0.08, 0.5)),
             cylinder(name + " pipe", (0.65, 0, 1.45), (0.1, 0.1, 0.5), toon('#2B2B33'))]
    parts += wheel(name + " big", (-0.55, -0.48, 0.6), r=0.6, w=0.35) + wheel(name + " small", (0.8, -0.48, 0.35), r=0.35, w=0.3)
    return join(parts, name)


def make_crop(name="Crop", stage=3):
    """Growth stages: 1 sprout, 2 young plant, 3 grown with a tomato-red fruit."""
    g = toon('#3FBF6A')
    parts = [sphere(name + " soil", (0, 0, 0.08), (0.9, 0.9, 0.25), toon('#8B5A3B'))]
    h = 0.25 + stage * 0.3
    parts.append(cylinder(name + " stem", (0, 0, 0.15 + h / 2), (0.06, 0.06, h), g))
    for k in range(stage + 1):
        z = 0.25 + k * h / (stage + 1)
        parts.append(sphere(f"{name} leaf{k}a", (0.18, 0, z), (0.32, 0.08, 0.16), g, rot=(0, -25, 0)))
        parts.append(sphere(f"{name} leaf{k}b", (-0.18, 0, z + 0.08), (0.32, 0.08, 0.16), g, rot=(0, 25, 0)))
    if stage >= 3:
        for k, (x, z) in enumerate(((0.22, h * 0.7), (-0.2, h * 0.55), (0.05, h + 0.1))):
            parts.append(sphere(f"{name} fruit{k}", (x, -0.05, z), (0.24, 0.24, 0.24), toon('#E8473C')))
    return join(parts, name)


def make_watering_can(name="Watering can"):
    c = toon('#3D8BFF')
    parts = [cylinder(name + " body", (0, 0, 0.45), (0.8, 0.8, 0.8), c),
             cylinder(name + " spout", (0.55, 0, 0.6), (0.12, 0.12, 0.9), c, rot=(0, 55, 0)),
             cylinder(name + " rose", (0.92, 0, 0.88), (0.2, 0.2, 0.08), c, rot=(0, 55, 0)),
             torus(name + " handle", (-0.15, 0, 0.9), (0.6, 0.6, 0.6), c, rot=(90, 0, 0), major=0.5, minor=0.06)]
    return join(parts, name)

# ---------------------------------------------------------------- sports

def ball(name, base, spots=None, seams=None, size=1.0):
    parts = [sphere(name + " ball", (0, 0, size / 2), (size, size, size), toon(base, shine=0.5))]
    if spots:
        for i, (a, b) in enumerate(((0, 0), (63, 0), (63, 72), (63, 144), (63, 216), (63, 288), (117, 36), (117, 108), (117, 180), (117, 252), (117, 324), (180, 0))):
            ra, rb = math.radians(a), math.radians(b)
            d = Vector((math.sin(ra) * math.cos(rb), math.sin(ra) * math.sin(rb), math.cos(ra)))
            sp = cylinder(f"{name} spot{i}", Vector((0, 0, size / 2)) + d * size * 0.49, (size * 0.26, size * 0.26, size * 0.04), toon(spots), seg=5)
            sp.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
            parts.append(sp)
    if seams:
        parts.append(torus(name + " seam1", (0, 0, size / 2), (size * 1.01,) * 3, toon(seams), rot=(90, 0, 0), major=0.5, minor=0.02))
        parts.append(torus(name + " seam2", (0, 0, size / 2), (size * 1.01,) * 3, toon(seams), rot=(0, 90, 0), major=0.5, minor=0.02))
        parts.append(torus(name + " seam3", (0, 0, size / 2), (size * 1.01,) * 3, toon(seams), rot=(0, 0, 0), major=0.5, minor=0.02))
    return join(parts, name)


def make_goal(name="Goal"):
    w = toon('#FBFBF8')
    parts = [cylinder(name + " postL", (-1.5, 0, 0.6), (0.1, 0.1, 1.2), w),
             cylinder(name + " postR", (1.5, 0, 0.6), (0.1, 0.1, 1.2), w),
             cylinder(name + " bar", (0, 0, 1.2), (0.1, 0.1, 3.1), w, rot=(0, 90, 0))]
    net = toon('#D9DEE6')
    for i in range(9):
        parts.append(cylinder(f"{name} v{i}", (-1.5 + i * 0.375, 0.6, 0.6), (0.02, 0.02, 1.2), net))
    for k in range(4):
        parts.append(cylinder(f"{name} h{k}", (0, 0.6, 0.15 + k * 0.33), (0.02, 0.02, 3.0), net, rot=(0, 90, 0)))
    return join(parts, name)


def make_hoop(name="Basketball hoop"):
    parts = [cylinder(name + " pole", (0, 0.5, 1.4), (0.12, 0.12, 2.8), toon('#5A6070')),
             box(name + " board", (0, 0.3, 2.7), (1.4, 0.08, 0.9), toon('#FBFBF8'), bevel=0.03),
             box(name + " square", (0, 0.25, 2.55), (0.5, 0.02, 0.4), toon('#E8473C'), bevel=0),
             torus(name + " ring", (0, -0.05, 2.35), (0.55, 0.55, 0.55), toon('#FF8A1F'), major=0.5, minor=0.05)]
    for i in range(8):
        a = i / 8 * math.tau
        parts.append(cylinder(f"{name} net{i}", (math.cos(a) * 0.22, -0.05 + math.sin(a) * 0.22, 2.15), (0.015, 0.015, 0.4), toon('#FBFBF8'), rot=(math.sin(a) * 8, -math.cos(a) * 8, 0)))
    return join(parts, name)


def make_cone(name="Traffic cone"):
    parts = [box(name + " base", (0, 0, 0.04), (0.9, 0.9, 0.08), toon('#FF8A1F'), bevel=0.03),
             cone(name + " cone", (0, 0, 0.55), (0.7, 0.7, 1.0), toon('#FF8A1F'), r1=0.5, r2=0.08),
             cylinder(name + " band", (0, 0, 0.6), (0.48, 0.48, 0.14), toon('#FBFBF8'))]
    return join(parts, name)


def make_medal(name="Gold medal", color="#F2B33D"):
    parts = [cylinder(name + " disc", (0, 0, 0.5), (0.8, 0.8, 0.12), toon(color, shine=0.7), rot=(90, 0, 0)),
             cylinder(name + " inner", (0, -0.07, 0.5), (0.55, 0.55, 0.04), toon('#FFE27A', shine=0.7), rot=(90, 0, 0)),
             box(name + " ribbonL", (-0.18, 0, 1.15), (0.22, 0.04, 0.9), toon('#E8473C'), rot=(0, -15, 0), bevel=0),
             box(name + " ribbonR", (0.18, 0, 1.15), (0.22, 0.04, 0.9), toon('#3D8BFF'), rot=(0, 15, 0), bevel=0)]
    return join(parts, name)
