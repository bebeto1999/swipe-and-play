using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A small trattoria at night: carry pizzas from the ovens to the counter and the drive-through window, collect the cash, stand on the slate to buy the next thing. The rules are the old game's (PizzaRules) and stay so:
    /// a run in the app is day 1 with an empty purse, its score the guests served. This file is the thumb and the end of the day; how it looks and sounds is in PizzaRush.Look.cs.
    /// </summary>
    public sealed partial class PizzaRush : Game
    {
        const float STICK = 60, DEAD = 6, MOVED = 10;
        PizzaRules R; Vector2 hub, knob, downAt; bool stick, moved, walking, walked; float matLit; double goalX, goalZ, goalT; int level; string how = ""; float overT, slack;
        /// <summary>For the harness: another day, purse and number of things bought (`set.day=5 set.cash=6000 set.bought=9`).</summary>
        public static float day = 1, cash, bought;

        protected override bool AnyThumb => true; protected override float OverDelay => 1.8f; public override string Hand => "drag";
        protected override void Begin()
        {
            R = preview ? new PizzaRules(3, 120, 6, 4242 + (rounds++ % 9) * 31) : new PizzaRules((int)day, (int)cash, (int)bought, 7919 + (seedOverride > 0 ? seedOverride : System.DateTime.Now.Millisecond)); if (!preview) rounds = 0;
            hub = knob = downAt = default; stick = moved = walking = walked = false; matLit = 0; goalX = goalZ = goalT = 0; level = 0; how = ""; overT = slack = 0; LookBegin(); React();
        }
        static int rounds;
        protected override void Halted() { stick = false; }
        /// <summary>The touch that ends a pause holds the stick from there on; it is no tap.</summary>
        protected override void TouchedBack() { if (finger.held) { Land(finger.start); moved = true; Aim(finger.pos); } }
        void Land(Vector2 p) { hub = knob = downAt = p; stick = true; moved = false; walking = false; }
        void Aim(Vector2 p) { var o = p - hub; float d = o.magnitude; if (d > STICK) hub = p - o / d * STICK; knob = p; if ((p - downAt).magnitude >= MOVED) moved = true; }
        /// <summary>The place on the floor under a point of the picture, in the rules' measures (z towards the door).</summary>
        Vector2 Floor(Vector2 up) { var r = cam.ViewportPointToRay(new Vector3(up.x / 412, up.y / Hud.H, 0)); var q = r.origin - r.direction * (r.origin.y / r.direction.y); return new Vector2(q.x, -q.z); }
        void Thumbs()
        {
            foreach (var e in touches)
            {
                var p = new Vector2(e.x, e.y); switch (e.type)
                {
                    case Bridge.Ev.Down: Land(p); break; case Bridge.Ev.Move: if (stick) Aim(p); break; case Bridge.Ev.Cancel: stick = false; break;
                    case Bridge.Ev.Up: if (stick && !moved) { var w = Floor(p); goalX = System.Math.Clamp(w.x, PizzaRules.X0 + .5, PizzaRules.X1 - .5); goalZ = System.Math.Clamp(w.y, PizzaRules.Z0 + .5, PizzaRules.Z1 - .5); goalT = 8; walking = true; } stick = false; break;
                }
            }
        }
        protected override void Step(float dt)
        {
            if (!Bot) Thumbs(); Lively(dt); if (R.over) { overT += dt; if (preview && overT > 2) Restart(true); return; }
            double x = 0, z = 0; if (Bot) R.AutoChef(out x, out z); else if (stick) { var o = knob - hub; float d = o.magnitude; if (d >= DEAD) { float m = Mathf.Min(1, d / STICK); x = o.x / d * m; z = -o.y / d * m; } } else if (walking) { goalT -= dt; if (goalT <= 0 || !R.Towards(goalX, goalZ, .15, out x, out z)) { walking = false; x = z = 0; } }
            if (x != 0 || z != 0) walked = true; R.Step(dt, x, z); React(); SetScore(R.served); level = R.next; if (R.over) { how = R.served >= R.goal ? "goal" : "too few"; EndRun(); }
        }
    }
}
