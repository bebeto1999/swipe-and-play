#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that tap through real touch events, with the errors in time of people; and `check=Taps`: does the glass do what the rules mean?</summary>
    public sealed partial class StackTower
    {
        System.Random hand; float when; bool lift;
        double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414;
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("steady" or "learned" or "human" or "novice" or "hasty" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); when = who == "hasty" ? 1.1f : -1; lift = false; return true; } var p = new Vector2(230, Hud.H * .72f); if (lift) { lift = false; Thumb(Bridge.Ev.Up, p); return true; } if (who == "idle" || R.over) return true; if (who == "hasty") { if (t >= when) { when = t + .9f + .5f * (float)G(); Thumb(Bridge.Ev.Down, p); lift = true; } return true; }
            var (e, bias) = who switch { "steady" => (0.0, 0.0), "learned" => (.022, 0), "human" => (.042, .01), _ => (.08, .03) }; if (when < 0 && R.off * R.dir < 0 && System.Math.Abs(R.off) < 3.5) when = t + (float)(System.Math.Abs(R.off) / R.Speed + bias + e * G()); if (when >= 0 && t + 1 / 120f >= when) { when = -1; Thumb(Bridge.Ev.Down, p); lift = true; } return true;
        }
        public void Taps(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } var p = new Vector2(230, Hud.H * .72f); void To(double off) { for (int i = 0; i < 900 && !(System.Math.Abs(R.off - off) < R.Speed / 110); i++) Go(1); }
            Restart(false); Go(30); To(0); R.off = 0; Thumb(Bridge.Ev.Down, p); Go(1); Ok("a tap in the middle is perfect", R.perfects == 1 && R.score > 0); Thumb(Bridge.Ev.Up, p); To(.8); Thumb(Bridge.Ev.Down, p); Go(1); Ok("one beside it is cut", R.cuts == 1 && R.Count == 2); Thumb(Bridge.Ev.Up, p); Go(25); To(-3.6); Tap(p); Go(3); Ok("the first miss is forgiven", !R.over && R.spare == 0 && R.Count == 2); Go(25); To(-3.6); Tap(p); Go(3); Ok("the second ends it", R.over);
            Restart(false); Go(30); To(0); Thumb(Bridge.Ev.Down, p); Go(8); Thumb(Bridge.Ev.Up, p); To(0); Thumb(Bridge.Ev.Down2, new Vector2(90, p.y)); Go(1); Ok("a second thumb taps too", R.Count == 2);
            foreach (int gap in new[] { 4, 7, 12 }) { Restart(false); Go(30); To(0); Tap(p); Go(gap); Tap(p); Go(3); Ok($"a double tap, {gap / 60f:0.00} s, costs nothing", R.Count == 1 && R.spare == 1); } Restart(false); Go(8); Tap(p); Go(3); Ok("nor a tap right after the start", R.Count == 0 && R.spare == 1); Go(12); Tap(p); Go(3); Ok("but a later one counts", R.Count + 1 - R.spare == 1); Restart(false); Go(30); double o = R.off; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); Ok("a pause stands still", System.Math.Abs(R.off - o) < .3); Tap(p); Go(20); Ok("the touch that goes on lets nothing down", R.Count == 0 && R.spare == 1); Restart(false); Go(60 * 90); Ok("left alone it ends by itself", R.over); log($"TAPS {Hud.H:0} high:{s}");
        }
    }
}
#endif
