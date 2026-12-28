#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that flick through real touch events, and `check=Aim`: does a swipe throw the ball the rules mean, and what throws nothing?</summary>
    public sealed partial class HoopFlick
    {
        float next; System.Random hand; int step_ = -1; Vector2 a, b; const int STEPS = 7; bool cut;
        /// <summary>Screen points of a swipe that ends with this way and speed.</summary>
        void Plan(double dx, double dy, double speed) { float l = Mathf.Sqrt((float)(dx * dx + dy * dy)), len = (float)speed * Hud.H * STEPS / 60f; a = new Vector2(206, Hud.H - 90); b = a + new Vector2((float)dx, (float)dy) / l * len; step_ = 0; }
        bool Swiping() { if (step_ < 0) return false; if (step_ == 0) Thumb(Bridge.Ev.Down, a); else if (step_ < STEPS) Thumb(Bridge.Ev.Move, Vector2.Lerp(a, b, step_ / (float)STEPS)); else { Thumb(Bridge.Ev.Move, b); Thumb(cut ? Bridge.Ev.Cancel : Bridge.Ev.Up, b); step_ = -2; } step_++; return true; }
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "novice" or "hasty" or "idle")) return false; if (t < 0) { next = .6f; step_ = -1; hand = new System.Random(run * 13 + 5); return true; } if (who == "idle" || R.over || Swiping() || (next -= 1 / 60f) > 0) return true;
            var (gap, err) = who switch { "learned" => (.75f, .035), "novice" => (1.5f, .16), _ => (.42f, .11) }; next = gap * (.8f + .4f * (float)hand.NextDouble()); double e = (hand.NextDouble() + hand.NextDouble() - 1) * err; if (R.Flick(e) is { } f) Plan(f.dx + (hand.NextDouble() + hand.NextDouble() - 1) * err, f.dy, f.speed); return true;
        }
        public void Aim(System.Action<string> log)
        {
            autoplay = false; float worst = 0; int thrown = 0, all = 0, went = 0; for (int k = 0; k < 6; k++) for (int j = 0; j < 4; j++) { Restart(false); R.place = k; R.S = HoopRules.At(k); if (R.Flick((j - 1.5) * .02) is not { } f) continue; all++; Plan(f.dx, f.dy, f.speed); cut = false; while (Swiping()) Sim(1 / 60f); Sim(1 / 60f); if (R.shots == 1) thrown++; double want = HoopRules.At(k).z == 0 ? 0 : System.Math.Min(11.5, System.Math.Max(6, 6 + f.speed * 1.3)); if (R.balls.Count > 0) worst = Mathf.Max(worst, Mathf.Abs((float)(R.balls[0].spin / 3 - want) / (float)want)); for (int i = 0; i < 150; i++) Sim(1 / 60f); if (R.makes > 0) went++; }
            string s = ""; void No(string n, System.Action act) { Restart(false); act(); Sim(1 / 60f); Sim(1 / 60f); s += $" {n} {(R.shots == 0 ? "ok" : "THROWS")};"; } void Go(float y0, Vector2 d, bool c) { a = new Vector2(206, y0); b = a + d; step_ = 0; cut = c; while (Swiping()) Sim(1 / 60f); cut = false; }
            No("a tap", () => Go(Hud.H - 90, Vector2.zero, false)); No("a swipe down", () => Go(Hud.H - 260, new Vector2(0, 160), false)); No("a swipe across", () => Go(Hud.H - 90, new Vector2(160, -20), false)); No("one that begins high", () => Go(Hud.H * .3f, new Vector2(0, -160), false)); No("one the feed took", () => Go(Hud.H - 90, new Vector2(0, -260), true)); No("a pause in the middle", () => { a = new Vector2(206, Hud.H - 90); b = a + new Vector2(0, -260); step_ = 0; for (int i = 0; i < 4; i++) { Swiping(); Sim(1 / 60f); } Halted(); while (Swiping()) Sim(1 / 60f); });
            log($"AIM {Hud.H:0} high: {thrown} of {all} flicks throw, {went} go in, strength off by {worst * 100:0.0} % at most; throws nothing:{s}");
        }
    }
}
#endif
