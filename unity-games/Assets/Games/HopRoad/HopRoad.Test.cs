#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that tap and swipe through real touch events and misjudge the traffic as people do; and `check=Hands`: does the glass do what the rules mean?</summary>
    public sealed partial class HopRoad
    {
        System.Random hand; float next, wait; Vector2 from; char doing; int steps;
        double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414;
        void Lift() { if (doing == 0) return; var d = doing == 'l' ? new Vector2(-46, 4) : doing == 'r' ? new Vector2(46, 3) : doing == 'b' ? new Vector2(3, 48) : new Vector2(2, 1); Thumb(Bridge.Ev.Move, from + d); Thumb(Bridge.Ev.Up, from + d); doing = (char)0; }
        void Press(char d) { from = new Vector2(230, Hud.H * .74f); Thumb(Bridge.Ev.Down, from); doing = d; }
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "hasty" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); next = .9f; doing = (char)0; return true; } if (who == "idle" || R.over) return true; if (doing != 0) { Lift(); return true; } if (t < next || R.hopping || R.flying) return true;
            var (look, err, pace) = who switch { "learned" => (12, .045, .17), "human" => (7, .09, .27), _ => (3, .15, .42) }; if (who == "hasty") { Press(hand.NextDouble() < .85 ? 'f' : hand.NextDouble() < .5 ? 'l' : 'r'); next = t + .28f + .1f * (float)G(); return true; } char d = R.Plan(look, G() * err); if (d == 'w') { next = t + .05f; return true; } Press(d); next = t + (float)(pace * (1 + .3 * G())); return true;
        }
        public void Hands(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } var p = new Vector2(230, Hud.H * .74f); void Swipe(float x, float y) { Thumb(Bridge.Ev.Down, p); Go(1); Thumb(Bridge.Ev.Move, p + new Vector2(x, y) * .6f); Go(1); Thumb(Bridge.Ev.Move, p + new Vector2(x, y)); Thumb(Bridge.Ev.Up, p + new Vector2(x, y)); Go(12); }
            Restart(false); Go(600); Ok("nothing chases before the first hop", !R.over && R.f == 0 && !R.moved); Tap(p); Go(14); Ok("a tap hops on", R.r == 1); Swipe(-50, 5); Ok("a swipe left steps left", R.x == -1 && R.r == 1); Swipe(50, -6); Ok("right", R.x == 0); Swipe(4, 60); Ok("down steps back", R.r == 0); Swipe(-3, -60); Ok("up hops on", R.r == 1); Tap(p); Go(3); Tap(p); Go(26); Ok("a tap during a hop is kept", R.r == 3);
            Restart(false); Thumb(Bridge.Ev.Down, p); Go(2); Thumb(Bridge.Ev.Down2, new Vector2(90, p.y)); Go(1); Thumb(Bridge.Ev.Up, p); Go(12); Thumb(Bridge.Ev.Up2, new Vector2(90, p.y)); Go(12); Ok("two thumbs, two hops", R.r == 2);
            Restart(false); Tap(p); Go(20); double f = R.f; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); Ok("a pause stands still", System.Math.Abs(R.f - f) < .05); int r = R.r; Tap(p); Go(20); Ok("the touch that goes on is no hop", R.r == r && R.f > f); Tap(p); Go(20); Ok("the next one is", R.r == r + 1);
            foreach (float held in new[] { .07f, .4f }) { Restart(false); Tap(p); Go(20); r = R.r; Thumb(Bridge.Ev.Down, p); Go(2); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(30); var q = p - new Vector2(120, 0); Thumb(Bridge.Ev.Down, q); Go((int)(held * 60)); Thumb(Bridge.Ev.Up, q); Go(20); Ok($"a thumb held at the pause, {held} s to go on: no hop", R.r == r && R.x == 0); }
            Restart(false); int marks = prints.Count; for (int i = 0; i < 3; i++) { Tap(p); Go(6); } Go(20); Ok("each quick tap draws its line", R.r == 3 && prints.Count == marks + 3);
            Restart(false); Tap(p); Go(60 * 60); Ok("whoever stops is washed away in the end", R.over && R.how == HopRules.How.Caught); log($"HANDS {Hud.H:0} high:{s}");
        }
    }
}
#endif
