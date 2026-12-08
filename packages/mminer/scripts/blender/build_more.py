"""Builds the vehicles, food, farm & animals and sports packs (exec after asset_lab.py, models_sea.py
(for the shared animation helpers in build_sea.py) and models_more.py)."""
import math, json

def bob(amount=0.05, tilt=2):
    def pose(o, i, n):
        k = math.sin(i / n * math.tau)
        o.location = (0, 0, abs(k) * amount)
        o.rotation_euler = (0, math.radians(tilt * k), 0)
    return pose

def spin_y(turns=1):
    def pose(o, i, n):
        o.rotation_euler = (0, i / n * math.tau * turns, 0)
    return pose

def peck():
    def pose(o, i, n):
        k = max(0.0, math.sin(i / n * math.tau))
        o.rotation_euler = (0, math.radians(22 * k), 0)
    return pose

PACKS = {
    "vehicles": [
        ("veh-car-red", "Red car", lambda: make_car("Red car", "#E8473C"), bob(0.04, 1.5), 'side', 1.2),
        ("veh-car-blue", "Blue car", lambda: make_car("Blue car", "#3D8BFF"), bob(0.04, 1.5), 'side', 1.2),
        ("veh-police", "Police car", lambda: make_car("Police car", "#2B3A67", "#FBFBF8", kind="police"), bob(0.04, 1.5), 'side', 1.2),
        ("veh-taxi", "Taxi", lambda: make_car("Taxi", "#FFC21F", kind="taxi"), bob(0.04, 1.5), 'side', 1.2),
        ("veh-race-car", "Race car", lambda: make_car("Race car", "#E8473C", kind="race"), bob(0.03, 1), 'side', 1.0),
        ("veh-truck", "Truck", lambda: make_truck("Truck"), bob(0.04, 1), 'side', 1.6),
        ("veh-bus", "Bus", lambda: make_bus("Bus"), bob(0.04, 1), 'side', 2.0),
        ("veh-plane", "Plane", lambda: make_plane("Plane"), bob(0.08, 3), 'side', 2.0),
        ("veh-helicopter", "Helicopter", lambda: make_helicopter("Helicopter"), bob(0.08, 4), 'side', 1.5),
        ("veh-train", "Train", lambda: make_train("Train"), bob(0.03, 1), 'side', 1.6),
    ],
    "food": [
        ("food-burger", "Burger", lambda: make_burger("Burger"), None, '34', 0.4),
        ("food-pizza", "Pizza slice", lambda: make_pizza("Pizza slice"), None, '34', 0.4),
        ("food-cake", "Birthday cake", lambda: make_cake("Cake"), None, '34', 0.5),
        ("food-icecream", "Ice cream", lambda: make_icecream("Ice cream"), None, 'side', 0.5),
        ("food-donut", "Donut", lambda: make_donut("Donut"), None, '34', 0.3),
        ("food-carrot", "Carrot", lambda: make_carrot("Carrot"), None, 'side', 0.4),
        ("food-cookie", "Cookie", lambda: make_cookie("Cookie"), None, '34', 0.3),
        ("food-watermelon", "Watermelon slice", lambda: make_watermelon("Watermelon"), None, 'side', 0.4),
    ],
    "farm": [
        ("farm-cow", "Cow", lambda: make_cow("Cow"), bob(0.04, 2), 'side', 1.4),
        ("farm-pig", "Pig", lambda: make_pig("Pig"), bob(0.04, 2), 'side', 0.9),
        ("farm-chicken", "Chicken", lambda: make_chicken("Chicken"), peck(), 'side', 0.6),
        ("farm-sheep", "Sheep", lambda: make_sheep("Sheep"), bob(0.04, 2), 'side', 1.0),
        ("pet-dog", "Dog", lambda: make_dog("Dog"), bob(0.06, 3), 'side', 0.8),
        ("pet-cat", "Cat", lambda: make_cat("Cat"), bob(0.05, 2), 'side', 0.7),
        ("pet-rabbit", "Rabbit", lambda: make_rabbit("Rabbit"), bob(0.1, 4), 'side', 0.6),
        ("farm-duck", "Duck", lambda: make_duck("Duck"), bob(0.04, 4), 'side', 0.5),
        ("pet-frog", "Frog", lambda: make_frog("Frog"), bob(0.1, 0), '34', 0.5),
        ("farm-barn", "Barn", lambda: make_barn("Barn"), None, '34', 3.0),
        ("farm-fence", "Fence", lambda: make_fence("Fence"), None, '34', 1.0),
        ("farm-hay", "Hay bale", lambda: make_hay("Hay bale"), None, '34', 1.0),
        ("farm-tractor", "Tractor", lambda: make_tractor("Tractor"), bob(0.04, 1.5), 'side', 1.6),
        ("farm-crop-sprout", "Crop (sprout)", lambda: make_crop("Sprout", 1), None, 'side', 0.4),
        ("farm-crop-young", "Crop (growing)", lambda: make_crop("Young crop", 2), None, 'side', 0.6),
        ("farm-crop-ripe", "Crop (ripe)", lambda: make_crop("Ripe crop", 3), None, 'side', 0.8),
        ("farm-watering-can", "Watering can", lambda: make_watering_can("Watering can"), None, 'side', 0.5),
    ],
    "sports": [
        ("sport-football", "Football", lambda: ball("Football", "#FBFBF8", spots="#1E1A26"), spin_y(1), 'side', 0.3),
        ("sport-basketball", "Basketball", lambda: ball("Basketball", "#FF8A1F", seams="#1E1A26"), spin_y(1), 'side', 0.3),
        ("sport-tennis-ball", "Tennis ball", lambda: ball("Tennis ball", "#D6F23D", seams="#FBFBF8"), spin_y(1), 'side', 0.15),
        ("sport-beach-ball", "Bouncy ball", lambda: ball("Bouncy ball", "#3D8BFF", spots="#FFD23F"), spin_y(1), 'side', 0.5),
        ("sport-goal", "Goal", lambda: make_goal("Goal"), None, '34', 2.0),
        ("sport-hoop", "Basketball hoop", lambda: make_hoop("Basketball hoop"), None, '34', 3.0),
        ("sport-cone", "Traffic cone", lambda: make_cone("Traffic cone"), None, 'side', 0.5),
        ("sport-medal", "Gold medal", lambda: make_medal("Gold medal"), None, 'side', 0.4),
    ],
}

def build_more(packs=None, only=None):
    setup_lab()
    done = {}
    for pack, items in PACKS.items():
        if packs and pack not in packs:
            continue
        made = []
        for item_id, name, make, anim, view, height in items:
            if only and item_id not in only:
                continue
            clear_lab_models()
            o = make()
            export_glb(o, item_id)
            shoot(o, item_id, view)
            frames = 0
            if anim:
                shoot_frames(o, item_id, 6, anim, view)
                frames = 6
            made.append({"id": item_id, "name": name, "set": pack.capitalize() if pack != 'farm' else 'Farm & animals',
                         "frames": frames, "view": view, "height": height, "spriteHeight": min(2.4, max(0.5, height))})
        if not only:
            with open(f"{OUT}/{pack}.json", "w") as fh:
                json.dump(made, fh, indent=1)
        done[pack] = [m['id'] for m in made]
    return done
