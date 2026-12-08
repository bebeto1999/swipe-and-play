"""Builds the game-art packs the AI game maker was missing: fruit (+ sliced halves, juice splats), shop,
racing, city and snake (exec after asset_lab.py, models_more.py (wheel), build_more.py (bob) and
models_games.py). Each list entry records the item's real size in metres (`height`, or `width` across X
from which the height follows), its sprite height and which way it faces (`forward`, glTF axes:
scripts/blender-pack.mjs turns '+x' things to face +Z)."""
import math, json

def spin_z(turns=0.25, bob_h=0.06):
    """Turns about the vertical axis (a quarter turn loops for a box) and bobs a little."""
    def pose(o, i, n):
        o.rotation_euler = (0, 0, i / n * math.tau * turns)
        o.location = (0, 0, math.sin(i / n * math.tau) * bob_h)
    return pose

def splash():
    """Plays once: the splat bursts out from small to full size."""
    def pose(o, i, n):
        k = 0.25 + 0.75 * (1 - (1 - (i + 1) / n) ** 2)
        o.scale = (k, k, k)
    return pose

def F(kind, name):
    return [(f"fruit-{kind}", name, (lambda k=kind, nm=name: make_fruit(k, nm)), None, 'side', dict(height=FRUIT_H[kind], spriteHeight=0.6)),
            (f"fruit-{kind}-half", f"{name} (sliced half)", (lambda k=kind, nm=name: make_fruit_half(k, nm + " half")), None, 'side', dict(height=FRUIT_H[kind], spriteHeight=0.55))]

FRUIT_H = {'apple': 0.08, 'orange': 0.08, 'lemon': 0.06, 'banana': 0.05, 'pear': 0.11, 'strawberry': 0.04, 'cherries': 0.06,
           'pineapple': 0.3, 'grapes': 0.15, 'kiwi': 0.05, 'watermelon': 0.25}

SPLATS = [('red', '#E8334A'), ('orange', '#FF9A1F'), ('yellow', '#FFD93D'), ('green', '#7FD34E'), ('purple', '#9B5DE5')]

GAME_PACKS = {
    "fruit": sum((F(k, n) for k, n in (('apple', 'Apple'), ('orange', 'Orange'), ('banana', 'Banana'), ('pear', 'Pear'),
                                         ('strawberry', 'Strawberry'), ('lemon', 'Lemon'), ('cherries', 'Cherries'), ('pineapple', 'Pineapple'),
                                         ('grapes', 'Grapes'), ('kiwi', 'Kiwi'), ('watermelon', 'Watermelon'))), []) +
             [(f"fruit-splat-{c}", f"Juice splat ({c})", (lambda c=c, h=h: make_splat(f"Splat {c}", h)), splash(), 'side',
               dict(height=0.3, spriteHeight=1.2, model=False, clip='splash', loop=False, fps=14)) for c, h in SPLATS],
    "shop": [
        ("shop-shelf", "Shop shelf (stocked)", lambda: make_shelf("Shelf"), None, '34', dict(height=1.9, spriteHeight=2.0)),
        ("shop-shelf-empty", "Shop shelf (empty)", lambda: make_shelf("Empty shelf", stocked=False), None, '34', dict(height=1.9, spriteHeight=2.0)),
        ("shop-checkout", "Checkout counter", lambda: make_checkout("Checkout"), None, '34', dict(height=1.6, spriteHeight=1.5)),
        ("shop-cart", "Shopping cart", lambda: make_cart("Cart"), None, '34', dict(height=1.0, spriteHeight=1.0)),
        ("shop-basket", "Shopping basket", lambda: make_basket("Basket"), None, '34', dict(height=0.4, spriteHeight=0.6)),
        ("shop-price-tag", "Price tag", lambda: make_price_tag("Price tag"), None, 'side', dict(height=0.08, spriteHeight=0.5)),
        ("shop-cereal", "Cereal box", lambda: make_cereal_box("Cereal box"), None, '34', dict(height=0.3, spriteHeight=0.6)),
        ("shop-can", "Soda can", lambda: make_can("Soda can"), None, '34', dict(height=0.12, spriteHeight=0.5)),
        ("shop-bottle", "Juice bottle", lambda: make_bottle("Juice bottle"), None, '34', dict(height=0.28, spriteHeight=0.6)),
        ("shop-milk", "Milk carton", lambda: make_milk("Milk carton"), None, '34', dict(height=0.25, spriteHeight=0.6)),
    ],
    "racing": [
        ("track-road", "Road (straight)", lambda: make_road_straight("Road"), None, 'top', dict(width=8.0, spriteHeight=2.0)),
        ("track-road-curve", "Road (curve)", lambda: make_road_curve("Road curve"), None, 'top', dict(width=8.0, spriteHeight=2.0)),
        ("track-finish", "Start / finish arch", lambda: make_start_arch("Finish arch"), None, 'side', dict(width=8.6, spriteHeight=2.4)),
        ("track-checkpoint", "Checkpoint gate", lambda: make_checkpoint("Checkpoint"), None, 'side', dict(width=8.0, spriteHeight=2.2)),
        ("track-item-box", "Item box", lambda: make_item_box("Item box"), spin_z(0.25), '34', dict(height=1.0, spriteHeight=0.8, clip='spin', fps=10)),
        ("track-boost-pad", "Boost pad", lambda: make_boost_pad("Boost pad"), None, 'top', dict(width=2.4, spriteHeight=1.0)),
        ("track-tyre-wall", "Tyre wall", lambda: make_tyre_wall("Tyre wall"), None, '34', dict(height=1.0, spriteHeight=1.0)),
        ("kart-red", "Red kart", lambda: make_kart("Red kart", '#E8473C'), bob(0.03, 1), 'side', dict(height=1.1, spriteHeight=1.0, forward='+x', clip='drive')),
        ("kart-blue", "Blue kart", lambda: make_kart("Blue kart", '#3D8BFF'), bob(0.03, 1), 'side', dict(height=1.1, spriteHeight=1.0, forward='+x', clip='drive')),
        ("kart-green", "Green kart", lambda: make_kart("Green kart", '#3FBF6A'), bob(0.03, 1), 'side', dict(height=1.1, spriteHeight=1.0, forward='+x', clip='drive')),
        ("kart-yellow", "Yellow kart", lambda: make_kart("Yellow kart", '#FFC21F'), bob(0.03, 1), 'side', dict(height=1.1, spriteHeight=1.0, forward='+x', clip='drive')),
    ],
    "city": [
        ("city-building-red", "Building (red)", lambda: make_building("Red building", '#E8735A', 5), None, 'side', dict(height=7.6, spriteHeight=2.4)),
        ("city-building-blue", "Building (blue)", lambda: make_building("Blue building", '#5AA9E6', 6), None, 'side', dict(height=9.0, spriteHeight=2.4)),
        ("city-building-yellow", "Building (yellow)", lambda: make_building("Yellow building", '#F2C14E', 4), None, 'side', dict(height=6.2, spriteHeight=2.4)),
        ("city-building-green", "Building (green)", lambda: make_building("Green building", '#7BC96F', 7), None, 'side', dict(height=10.4, spriteHeight=2.4)),
        ("city-lamp-post", "Lamp post", lambda: make_lamp_post("Lamp post"), None, 'side', dict(height=4.6, spriteHeight=2.0)),
        ("city-bench", "Park bench", lambda: make_bench("Bench"), None, '34', dict(height=0.9, spriteHeight=0.9)),
        ("city-barrier", "Road barrier (low)", lambda: make_barrier("Barrier"), None, 'side', dict(height=1.0, spriteHeight=0.9)),
        ("city-barrier-high", "Overhead barrier (high)", lambda: make_barrier("High barrier", high=True), None, 'side', dict(height=2.5, spriteHeight=1.8)),
        ("city-rail-track", "Rail track", lambda: make_rail_track("Rail track"), None, 'top', dict(width=2.6, spriteHeight=2.0)),
    ],
    "snake": [
        ("snake-head", "Snake head", lambda: make_snake_head("Snake head"), None, 'top', dict(width=0.95, spriteHeight=1.0, forward='+x')),
        ("snake-body", "Snake body", lambda: make_snake_body("Snake body"), None, 'top', dict(width=0.9, spriteHeight=0.9)),
        ("snake-tail", "Snake tail", lambda: make_snake_tail("Snake tail"), None, 'top', dict(width=0.95, spriteHeight=0.9, forward='+x')),
    ],
}

SETS = {"fruit": "Fruit", "shop": "Shop", "racing": "Racing", "city": "City", "snake": "Snake"}


def build_games(packs=None, only=None, frames=6):
    setup_lab()
    done = {}
    for pack, items in GAME_PACKS.items():
        if packs and pack not in packs:
            continue
        path = f"{OUT}/{pack}.json"
        try:
            made = {m['id']: m for m in json.load(open(path))}
        except (OSError, ValueError):
            made = {}
        order = []
        for item_id, name, make, anim, view, opt in items:
            order.append(item_id)
            if only and item_id not in only:
                continue
            clear_lab_models()
            o = make()
            bpy.context.view_layer.update()
            dims = o.dimensions
            height = opt.get('height') or round(opt['width'] * dims.z / max(dims.x, 1e-6), 3)
            if opt.get('model', True):
                export_glb(o, item_id)
            line = max(0.006, 0.012 * max(dims))
            shoot(o, item_id, view, outline=line)
            n = 0
            if anim:
                n = 8 if opt.get('clip') == 'spin' else frames
                shoot_frames(o, item_id, n, anim, view, outline=line, frame_at=n - 1 if opt.get('clip') == 'splash' else 0)
            entry = {"id": item_id, "name": name, "set": SETS[pack], "frames": n, "view": view, "height": height,
                     "spriteHeight": opt.get('spriteHeight', 0.8), "forward": opt.get('forward', '+z')}
            for k in ('clip', 'loop', 'fps'):
                if k in opt:
                    entry[k] = opt[k]
            made[item_id] = entry
        with open(path, "w") as fh:
            json.dump([made[i] for i in order if i in made], fh, indent=1)
        done[pack] = [i for i in order if i in made]
    return done
