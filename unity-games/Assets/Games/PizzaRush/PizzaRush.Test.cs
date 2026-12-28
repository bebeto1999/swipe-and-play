#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    public sealed partial class PizzaRush
    {
        /// <summary>`set.dusk=1`: the day is nearly over and the goal missed; 2: met. For pictures of the end.</summary>
        public static float dusk; void Dusk() { if (dusk > 0 && !preview && R.t > 1 && R.t < PizzaRules.DAY_LEN - 2) { R.t = PizzaRules.DAY_LEN - 1.2; R.served = dusk > 1 ? R.goal + 1 : 3; } }
        Rng dice; float again; Vector2 thumb, from; bool held; double wx, wz;
        /// <summary>Simulated players with a real thumb on the glass: they know what the preview's chef would do, and see it late and walk it crookedly. "tapper" only taps where to go, "random" walks anywhere.</summary>
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("idle" or "random" or "good" or "human" or "poor" or "tapper")) return false; if (t < 0) { dice = new Rng(900 + run); again = 0; held = false; wx = wz = 0; return true; } if (who == "idle" || R.over || t < .5f) return true;
            void Lift() { if (held) Thumb(Bridge.Ev.Up, thumb); held = false; }
            if (t >= again) { again = t + who switch { "good" => .05f, "human" => .18f, "poor" => .40f, "tapper" => .45f, _ => .7f }; if (who == "random") { float a = dice.R(0, 6.28f); wx = Mathf.Cos(a); wz = Mathf.Sin(a); } else R.AutoChef(out wx, out wz); float off = who switch { "human" => .35f, "poor" => .9f, _ => 0 } * (dice.F() * 2 - 1); (wx, wz) = (wx * Mathf.Cos(off) - wz * Mathf.Sin(off), wx * Mathf.Sin(off) + wz * Mathf.Cos(off)); if (who == "tapper") { if (wx * wx + wz * wz > .02) Tap(Glass(new Vector2((float)(R.me.x + wx * 1.8), -(float)(R.me.z + wz * 1.8)))); return true; } }
            if (who == "tapper") return true; if (wx * wx + wz * wz < .02) { Lift(); return true; } if (!held) { from = new Vector2(dice.R(120, 290), Hud.H * dice.R(.66f, .85f)); thumb = from; held = true; Thumb(Bridge.Ev.Down, thumb); } var goal = from + new Vector2((float)wx, (float)wz) * STICK; thumb = Vector2.MoveTowards(thumb, goal, who == "poor" ? 9 : 18); Thumb(Bridge.Ev.Move, thumb); return true;
        }
        /// <summary>`check=Legs`: do legs move only when somebody gets on? Against the counter, and after closing time.</summary>
        public void Legs(System.Action<string> log)
        {
            autoplay = false; seedOverride = 5; float y = Hud.H * .7f; void F(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } string Go(int n) { double x = R.me.x, z = R.me.z; float s = step[-1]; F(n); return $"moved {System.Math.Sqrt((R.me.x - x) * (R.me.x - x) + (R.me.z - z) * (R.me.z - z)):0.00} m, legs {step[-1] - s:0.0}"; }
            Restart(false); F(30); Thumb(Bridge.Ev.Down, 206, y); Thumb(Bridge.Ev.Move, 206, y + 60); log($"LEGS walks: {Go(15)}"); F(120); log($"LEGS pushes against the counter: {Go(60)}"); R.t = PizzaRules.DAY_LEN - .05; F(20); int guests = R.cust.Count; float all = 0; foreach (var c in R.cust) all += step[c.id]; log($"LEGS after closing time, thumb still down: {Go(60)}"); foreach (var c in R.cust) all -= step[c.id]; log($"LEGS {guests} guests after closing time: legs {-all:0.0}, over {R.over}"); Thumb(Bridge.Ev.Up, 206, y + 60); F(1); seedOverride = 0;
        }
        Vector2 Glass(Vector2 onFloor) => Seen(new Vector3(onFloor.x, 0, onFloor.y));
        /// <summary>`check=Hands`: a real thumb: stick, let go, tap, long press, second thumb, pause before and in a walk.</summary>
        public void Hands(System.Action<string> log)
        {
            autoplay = false; seedOverride = 5; float y = Hud.H * .7f; void F(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } string Go(int n) { double x = R.me.x, z = R.me.z; F(n); return $"({R.me.x - x:0.00}, {R.me.z - z:0.00})"; }
            Restart(false); F(60); log($"HANDS nobody touches {Go(30)} at ({R.me.x:0.00}, {R.me.z:0.00})"); Thumb(Bridge.Ev.Down, 206, y); Thumb(Bridge.Ev.Move, 206, y + 60); log($"HANDS down {Go(20)}"); Thumb(Bridge.Ev.Move, 266, y + 60); log($"HANDS then right as well {Go(20)}"); Thumb(Bridge.Ev.Up, 266, y); F(1); log($"HANDS let go {Go(20)}");
            Restart(false); F(60); var spot = new Vector2((float)R.me.x + 1.4f, -(float)R.me.z - 1.2f); Tap(Glass(spot)); F(90); log($"HANDS tap at ({spot.x:0.00}, {-spot.y:0.00}): stands at ({R.me.x:0.00}, {R.me.z:0.00})"); Restart(false); F(60); Thumb(Bridge.Ev.Down, 206, y); F(40); Thumb(Bridge.Ev.Up, 206, y); log($"HANDS a long press, not moved {Go(40)}");
            Restart(false); F(60); Thumb(Bridge.Ev.Down, 300, y); Thumb(Bridge.Ev.Move, 300, y + 40); F(5); Thumb(Bridge.Ev.Down2, 100, y); log($"HANDS second thumb lands while walking {Go(10)}"); Thumb(Bridge.Ev.Up, 300, y + 40); log($"HANDS first lifted {Go(10)}"); Thumb(Bridge.Ev.Move2, 160, y); log($"HANDS second slides right {Go(20)}"); Thumb(Bridge.Ev.Up2, 160, y); F(2); log($"HANDS both up {Go(20)}, stick {stick}");
            Restart(false); F(30); Send(Bridge.Ev.Pause, 0, 0); F(2); Send(Bridge.Ev.Resume, 0, 0); F(20); Thumb(Bridge.Ev.Down, 206, y); Thumb(Bridge.Ev.Move, 262, y); log($"HANDS paused before the first touch, then right {Go(20)}"); Send(Bridge.Ev.Pause, 0, 0); F(2); double ox = R.me.x; F(30); Send(Bridge.Ev.Resume, 0, 0); F(30); log($"HANDS paused while walking: moved {R.me.x - ox:0.00}, stick {stick}"); Thumb(Bridge.Ev.Down, 206, y); Thumb(Bridge.Ev.Move, 150, y); log($"HANDS then left {Go(30)}"); Thumb(Bridge.Ev.Up, 150, y); F(1); seedOverride = 0;
        }
    }
}
#endif
