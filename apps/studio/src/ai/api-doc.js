/**
 * The engine API as the AI sees it. Kept short and concrete: this is the whole contract an
 * AI-written behaviour may use. Developer mode shows the same text under Help.
 */
export const API_DOC = `# mMiner behaviour API (v1)

A behaviour is one call:

behaviour("Name", {
  settings: { speed: 3, reach: 1.5 },     // numbers the creator can tune; read them as this.speed
  start(me, game) {},                      // once when the scene starts
  update(me, game, dt) {},                 // every frame, dt in seconds
  on: {                                    // events, all optional
    tap(me, game) {},                      // the player tapped this object
    tapAnywhere(me, game, tapped) {},      // the player tapped anywhere
    swipe(me, game, swipe, onObject) {},   // swipe = { dirX, dirY, speed }
    collide(me, game, other, speed) {},    // touched another physics object
    enter(me, game, trigger) {}, exit(me, game, trigger) {},
    land(me, game, speed, side, inside) {},// a projectile touched the floor
    hit(me, game, by) {},                  // a projectile was hit (by an actor or null)
    animationEnd(me, game, clip) {},
    keyDown(me, game, key) {},
    pointerDown(me, game, p) {}, pointerMove(me, game, p) {}, pointerUp(me, game, p) {}, // p = { x, y, world: [x,y,z] } for every finger press, drag and release (drag and drop)
    timerDone(me, game, name) {},
    reset(me, game) {},
    ready(me, game) {},                    // once the object is in the scene (a model: when its file has loaded)
  },
});

## me (and any actor from game.find)
me.name, me.kind, me.tags, me.hasTag(t), me.side ('player' | 'opponent' | 'none'), me.home (start point [x,y,z])
me.position ([x,y,z], can be assigned), me.x me.y me.z, me.setPosition(x,y,z), me.moveBy(dx,dy,dz)   // WORLD space
me.localPosition, me.setLocalPosition(x,y,z), me.localRotation, me.setLocalRotation(x,y,z)   // relative to the parent object: use these for a child that rides on its parent
me.rotation, me.yaw (heading in degrees around Y, 0 = facing +Z, -180..180, assignable; tilt is kept), me.setRotation(x,y,z), me.faceTowards(point or actor), me.forward() (unit vector of the front: +Z at yaw 0, the way faceTowards turns it; a camera: where it looks)
me.rotateLocal('x'|'y'|'z' or [x,y,z], degrees)   // spin about its own axis; me.rotateWorld(axis, degrees) about a world axis
me.quaternion, me.setQuaternion(x,y,z,w)
me.setMaterial({ gloss, metalness, glow: "#hex", glowStrength, opacity })   // per object, like setColor
me.scale, me.setScale(s) or (x,y,z)
me.distanceTo(point or actor), me.flatDistanceTo(point or actor)   // flat ignores height
me.velocity, me.setVelocity(x,y,z), me.push(x,y,z), me.speed, me.grounded   // physics bodies only
me.setSpin(z) or me.setSpin(x,y,z), me.addSpin(...same), me.angularVelocity   // dynamic bodies: spin in degrees per second
                                   // (one number = around the view axis, for 2D); turns "Can tumble" on
me.setTumble(true | false)          // dynamic bodies: turn and spin from off-centre hits (falling plates, rolling crates)
me.pinAt(point or actor), me.unpin(), me.pinned   // dynamic bodies: hang on a hinge and swing around that point; unpin lets it drop
me.ropeTo(point or actor, length?), me.cutRope(), me.roped, me.ropeLength   // dynamic bodies: hang on a rope (swings when taut, slack when
                                   // closer; length defaults to the distance now); cutRope lets go and it flies on; assign ropeLength to reel in
                                   // rotated boxes collide as drawn (ramps, 45° walls); objects set to "Ignore taps" let taps through
me.play(clip, { loop?, speed?, fade?, layer? })   clips: idle walk run swing smash dive cheer jump hit wave sit,
                                   // or any of the 500 animation-library ids ("shrug", "dab", "walk-zombie", "run-ninja"…; find them with game.animations)
                                   // characters and rigged humanoid models play them all; clips blend smoothly (fade, default 0.2 s);
                                   // a one-shot returns to the loop by itself; layer: "upper" plays arms/torso over walking (wave while walking)
                                   // animated sprites and other rigged models have their own clips: me.clips lists them (e.g. idle run jump)
me.stopLayer()                     // fades out an upper-layer clip
me.currentClip, me.isPlaying(clip), me.clips
me.show(), me.hide(), me.visible, me.setColor("#hex"), me.destroy()
                                   // setColor tints shapes, images (sprites, world text) and models; a loading model is tinted when it arrives
me.flash("#FFFFFF", seconds = 0.12)  // quick hit flash: lights the object up and fades back (images flash as a solid shape)
me.setText("Score: {score}"), me.text   // world text objects: change what it says; {variable} parts stay live
me.setLight({ intensity, color, range, angle, on }), me.light   // light objects: change while playing; me.light reads them back
me.ready   // false while a model's file is still loading; on: { ready(me, game) {} } runs once it is in the scene
me.attachTo(other or "Name" or null, keepWorld = true), me.parent   // move with another object (null = detach)
                                   // game.spawn copies a template together with everything attached under it
me.speedScale (1 = normal, 0 = frozen; movers, projectiles, spawned copies and a Spawner's waves respect it;
                                   // the setSpeedScale rule multiplies it by factor, or sets it to factor with absolute: true)
me.on(event, fn), me.emit(event, ...args), me.setting(behaviourName, key), me.getBehaviour(name)
me.setCharacter("striker" | "knight" | "runner" | "robot")  // characters only: swap body and outfit

## methods added by built-in behaviours (present only when the object has that built-in)
Character mover:  me.runTo(point), me.walkTo(point), me.dashTo(point), me.stop(), me.arrived(point, within), me.moving
Animator:         picks idle / walk / run from the real speed (steps match), jump and fall poses in the air, a landing squash,
                  a lean into turns and idle fidgets on its own; me.setAnimStyle("normal" | "happy" | "sneaky" | "tired" | "robot" | "zombie")
Projectile:       ball.predictLanding() -> [x,y,z], ball.timeToLand(), ball.hitToward(point, { power, miss, arc, by }),
                  ball.launch(direction, speed), ball.serve(from, towards, speed), ball.resetTo(point),
                  ball.inFlight, ball.lastHitBy, ball.hits   (a shot resting on the net drops back to its side: emits 'nudged')
Court:            court.sideOf(point) -> 'player' | 'opponent' | 'none', court.isOnSide(point, side), court.isInside(point),
                  court.farCornerFrom(actor), court.nearCornerFrom(actor), court.randomSpotOn(side), court.center,
                  court.halfLength, court.halfWidth
Tap to jump:      me.jump()
Health:           me.damage(n), me.heal(n), me.hp, me.maxHp  (emits 'hurt' and 'dead')
Collectible:      me.collect(by)  (emits 'collected')
Spawner:          me.spawnNow()
Shooter:          me.fire()  (bullets are reused: a spent bullet is hidden and fired again)
Trail:            me.clearTrail()  (the fading ribbon starts again, e.g. after a teleport)
Paint grid:       a sprite covered by cols x rows cells, each a value 0..255 drawn in its palette colour (0 = clear): me.setCell(col, row, v),
                  me.getCell(col, row) (-1 outside), me.fillCells(c0, r0, c1, r1, v), me.replaceCells(from, to), me.countCells(v), me.cellCounts(),
                  me.claimEnclosed(owner, trail) -> { claimed, from: { value: cellsLost } }  (trail cells and everything they close in become owner's),
                  me.cellAt(point) -> [col, row] | null, me.cellCenter(col, row), me.cellSize(), me.gridCols(), me.gridRows(), me.setPalette([...]), me.setCellColor(v, hex)
                  (col 0 is the left edge, row 0 the bottom edge)
Tap to flap:      me.flap()
First-person controls: the main camera becomes the object's eyes (left joystick walks relative to the view, drag on the right looks,
                  optional jump button): me.lookYaw (0 = looking along +Z), me.lookPitch (up +), me.lookDir() -> [x,y,z], me.setLook(yaw, pitch),
                  me.moving, me.controlsOn(false) to freeze them (menus, death)
Others:           me.chasing (Chase), me.dragging (Drag with finger), me.lane (Swipe between lanes), me.steps (Step on a grid),
                  me.hitsLeft (Breakable), me.timeLeft (Timer), me.flipped (Flip gravity), me.carSpeed (Car driving)
me.setOpacity(0..1), me.opacity  // fade any object
me.setMask({ layer: "mud", color, color2, cover: 0..1, noise: 0..1, seed, opacity, areas: [[x, y, w, h, "rect" | "ellipse"]] })
                                   // a paintable / erasable layer over a sprite (dirt, rust, frost, a scratch card); areas are
                                   // fractions of the sprite from its bottom-left (default all of it); later layers sit on top;
                                   // on a group (a drawing made of shapes) also give width and height in metres
me.rubMask(point, radius, strength = 1, layer?)   // erase in a soft circle (world point, metres); returns how much it took (0..1)
me.paintMask(point, radius, strength = 1, layer?) // paint it back on;  me.maskLeft(layer?) 0..1 still there (1 = as it started)
me.clearMask(layer?), me.removeMask(layer?), me.masks   // no layer named: the top layer that still has something on it
The Inspector library has 500 ready behaviours on these built-ins (Chase, Wander, Health, Hurts on touch, Collectible,
Spawner, Shooter, Idle motion clips for still models, Camera rig, Particle emitter, Timer...): prefer a library
behaviour over a script when it already does what was asked, and say its name in notes.

## game
game.time, game.dt, game.gravity, game.floorY, game.camera, game.actors, game.screen {width,height}
game.find("Name") or game.Name (e.g. game.Shuttle, game.Player, game.Court), game.byTag("enemy")
game.vars.score, game.get("score"), game.set("score", 3), game.add("score", 1)
game.chance(0.25), game.random(a, b), game.pick(list)
game.goToScene("Results"), game.restartScene(), game.showScreen("Pause"), game.hideScreen("Pause")
game.sound("point" | "hit" | "whoosh" | "cheer" | "click" | "fail" | "jump" | "coin" | "pop" | a sound object name, volume)
game.note("C4", seconds = 0.2, { wave: "triangle" | "square" | "sine" | "sawtooth", volume, delay, slide })   // a pitched synth note
                                   // (name + octave, MIDI number or Hz) for tunes and bass lines; delay schedules it ahead in seconds
game.music.play("gecko-grand-prix"), game.music.stop(1)   // another of the studio's songs plays from now on; the music fades out in 1 second. The game's own
                                   // song is a setting of the game: it starts, loops over all scenes and ends with the run by itself, so no script starts it.
                                   // A song's id is its name in small letters, with dashes and no apostrophe: Grandma's Radio is "grandmas-radio"
game.music.beat, game.music.bpm, game.music.song   // beats since the run began (or the song changed), with fractions (3.5 = half way from beat 3 to beat 4), beats per minute, and the id of
                                   // the song: move, spawn or judge taps in time with it. Without music it counts on, 120 beats a minute. Never name an object "music": it would take this name
game.discs({ rolling, sliding, drag, bounce, wallBounce, gravity: [ax, ay] }) -> table   // exact physics for round things on a flat
                                   // surface (pool, air hockey, curling, marbles, mini golf; a side view with gravity): collisions by time
                                   // of impact (never tunnels), sliding then rolling with spin, cushions, pockets, slopes. Units and the
                                   // plane (x, y) are yours: step it and draw the discs where it says.
  table.addDisc({ x, y, r, mass, fixed, tag, data }) -> disc { x, y, vx, vy, r, speed, sunk, tag, data }
  table.addWall(x1, y1, x2, y2, { bounce, friction, tag }), table.addPolyline(points, { closed }), table.addBox(cx, cy, w, h, angle)
  table.moveWall(wall, x1, y1, x2, y2)          // a moving blocker (windmill blade): it sweeps there over the next step and pushes discs
  table.addPocket(x, y, r, { capture, pull })   // a hole: a disc whose centre gets inside drops in (only slower than capture, if set)
  table.addZone({ x, y, w, h, angle } or { x, y, r }, { accel: [ax, ay], drag, tag })   // slope (accel), sand (drag), water (enter event)
  table.strike(disc, dirX, dirY, speed, { follow: -1..1, side: -1..1 })   // a cue hit: follow > 0 top spin, < 0 draw back, side = english
  table.step(dt) -> [{ type: "hit" | "wall" | "pocket" | "enter" | "exit" | "stop", disc, other, speed, x, y }]
  table.cast(disc, dirX, dirY, maxDist) -> { kind: "disc" | "wall" | "pocket" | null, x, y, dist, other, objDir, cueDir, bounceDir }  // aim guide
  table.moving(), table.settle(maxSeconds), table.clone() (try a shot out: a computer player), table.place(disc, x, y), table.overlaps(x, y, r)
game.log("text")  // shows in the play test log
game.now()        // wall-clock seconds: keeps going while the game is closed (crops that grow in real time)
game.secondsAway  // seconds between the last save and when the game was opened (offline earnings; 0 the first time)
game.savedAt      // wall-clock seconds of the last save (0 = never); game.now() - game.savedAt = time left alone (counts a trip to the menu once);  game.save() saves the saved variables now
game.feed.mode    // in a game feed (Swipe & Play): "play" (a real run: no menus, start at level 1) | "preview" (the card's
                  // silent demo: play the game yourself with a simple bot, ignore touches) | null (not in a feed: as usual)
game.feed.level(n, score?)   // level n of the run is done (the run goes on);  game.feed.over(score?)   // the run is over (once)
                  // THE ENDING needs no feed code: end every run with game.goToScene("<the results scene>"), on a loss and on a win. As a plain HTML game that
                  // scene shows the result with Play again; in the feed the platform ends the run right there (the scene does not load, the feed shows its own
                  // end card with the score variable). game.feed.over() as well is allowed and harmless: a run ends once.
game.feed.score(n)           // the live score when it is not the score variable;  game.feed.event("name", data)
                  // in pointerUp / fingerUp, p.cancelled is true when the feed took the touch (a vertical swipe): do nothing then
game.spawn("Template name", point), game.marker("tag") -> point of a marker object
on: { fingerDown(me, game, p), fingerMove(me, game, p), fingerUp(me, game, p) }   // every finger: p = { x, y, world, finger (id), fingers (how many are down) } — pointerDown/Move/Up are the first finger only (steer with one thumb, hold a button with the other)
// Touch controls for action games (made the first time you ask, drawn over the scene, gone at the next scene; read them every frame):
game.joystick("move", { side: "left" | "right" | "full" | "bottom", x, y, radius: 58, float: true, color, show: true | false | "held" })
                                   // -> { x, y, power, angle, held, tapped }: x right and y UP, -1..1; angle 0 = right, 90 = up;
                                   // a floating stick jumps to where the thumb lands; two sticks ("move" left, "aim" right) work at once
game.lookPad("look", { side: "right", sensitivity: 1 }) -> { dx, dy, held, tapped }   // drag-to-turn area: pixels moved this frame
game.touchButton("fire", { x: 0.84, y: 0.78, radius: 40, label: "🔥", color }) -> { held, pressed, released }   // x, y = fractions of the screen;
                                   // pressed / released are true only in the frame it happened; buttons win over sticks under them
game.showControls(false)           // hides (and lets go of) every touch control, e.g. on the results screen; true shows them again
// Inside start / update / on handlers, "this" holds the settings and your own state (this.score = 0), not other
// functions of the behaviour: put helper functions at the top of the script (function helper(me, game) {...}) and call them directly.
game.animations("happy walk") or game.animations({ category: "Dance", tag, text, loop }) -> [{ id, name, category, tags, about, loop, duration }]
                                   // searches the animation library; play one with me.play(found[0].id)
game.circlePile({ left, right, floor, gravity, ceiling }) -> pile   // stable 2D circles in a box (fruit in a jar): circles of any size stack calmly
                                   // b = pile.add(x, y, radius, { vx, vy, mass, data }); pile.remove(b); pairs = pile.step(dt) (call every frame, returns touching [a, b] pairs)
                                   // b.x b.y b.r (change r to grow it) b.angle (rolling, degrees) b.vx b.vy b.asleep; pile.bodies, pile.top(except), pile.settled(), pile.touching(a, b)
                                   // copy each body onto its actor: actor.setPosition(b.x, b.y, 0); actor.setRotation(0, 0, b.angle)
game.pickAt(x, y) -> { actor, point } | null   // what is under a screen point (top-most), and where
game.toPlane(x, y, point, normal) -> [x,y,z] | null   // screen point onto any plane, e.g. a standing board (normal [0,0,1])
game.fitWidth(width, distance?)   // camera shows this many metres across the screen
game.shake(strength = 0.25, seconds = 0.3)   // camera shake, strength in metres
game.setPost({ bloom, vignette, saturation, contrast, brightness, fringing })   // only in scenes with post effects on
game.postPulse({ bloom: 1, fringing: 0.5 }, seconds = 0.4)   // short fading boost of the post effects
game.flash("#FFFFFF", seconds = 0.25)       // screen flash
game.burst(point, { color, color2, count, speed, size, life, shape: "dot" | "square" | "star", gravity })  // particles
game.popText("+10", point, { color, size, rise, life })  // floating text that pops and fades
game.tween(actor, { position, scale, rotation, yaw }, seconds, { ease: "out" | "in" | "inOut" | "back" | "elastic" | "linear", then })
game.timer("name", seconds)  // fires timerDone later, game.wait(seconds, fn), game.slowMotion(0.3, 1.5), game.vibrate(ms)
game.input.pointer {x,y,down}, game.input.swipe, game.input.keys, game.toWorld(x, y, planeY), game.swipeToWorld(swipe)

## Side-view vehicles (2D): game.world2d
A physics world for cars, jeeps and bikes on hilly ground, seen from the side (hill climbs, stunt bikes,
contraption drivers). It only simulates: build it in start, step it in update, and move your sprites
to where it says. x is forward, y is up, metres; angles in degrees (+ = counter-clockwise, nose up).
const world = game.world2d({ gravity: 15 })            // { gravity = 9.81, rate = 480 steps/s, iterations = 2 }
world.addGround([[0,0], [20,0], [30,3], ...], { friction })  // a polyline, solid on its left side going point to point:
                                   // left-to-right ground is solid from above, so you can drive up through it from below;
                                   // end a piece with a cliff ([x,y] then [x,y-30]) and start the next one from below
world.addBox(x, y, w, h, { kind, angle, ... })         // a box solid all round (clockwise outline)
world.addBody(points, { kind: "static" | "kinematic" | "hinge", x, y, angle, closed, twoSided, friction, bounce,
                        limit: [-15, 15], damping, spring, rest, inertia, breakAfter: 0.5, tag })
     // kinematic: body.setVelocity(vx, vy, spinDeg) or body.driveTo(x, y, angle, dt) each frame (platforms, lifts; riders are carried)
     // hinge: turns about (x, y) when driven on (seesaws), between the limit angles
     // breakAfter: falls once something has stood on it that many seconds (crumbling bridges); body.drop() any time
     // body.x, body.y, body.angle, body.touching, body.touchTime, body.load, body.broken, body.data (free), body.remove()
world.addLoop(cx, cy, r)            // a loop-the-loop standing on the ground at (cx, cy - r), driven left to right
const car = world.addVehicle({ x, y, mass: 220, size: [2.6, 0.9],
  circles: [[-1.2, 0.1, 0.35], [0, 1.0, 0.28, "head"]],          // chassis collision circles [x, y, r, tag] in its own frame
  wheels: [{ x: -0.95, y: -0.45, radius: 0.45, hz: 4, damping: 0.6, up: 0.25, down: 0.2, friction: 1, drive: true }, {...}],
  motor: { speed: 16, torque: 600, brake: 900, reverse: 5 },     // top speed m/s, N·m per driven wheel
  tilt: { air: 600, ground: 0, max: 300 } })                     // lean: spin accel (deg/s²) in the air / on the ground, top spin
car.control(throttle, lean)         // throttle -1..1 (gas; negative brakes, then reverses), lean -1 (back) .. 1 (forward)
car.x, car.y, car.angle, car.vx, car.vy, car.speed (along the chassis), car.spinRate, car.grounded, car.airTime, car.airSpin,
car.headHit, car.bodyTouch, car.upsideDown, car.standingOn (bodies), car.wheels[i] { x, y, angle, grounded, travel, radius },
car.toWorld(lx, ly), car.reset(x, y, angle), car.motor / car.tilt (change for upgrades)
world.step(dt)                      // every frame; then read world.events: { type: "land", vehicle, air, spin, flips } |
                                   // { type: "head", vehicle, body } | { type: "break", body }
world.groundAt(x) -> y | null, world.raycast(x0, y0, x1, y1) -> { x, y, nx, ny, body } | null, world.remove(body)

Points are [x, y, z] arrays. +Y is up. Distances in metres, speeds in m/s, angles in degrees.
No DOM, no network, no timers other than game.timer/game.wait, no imports: only this API.
`;
