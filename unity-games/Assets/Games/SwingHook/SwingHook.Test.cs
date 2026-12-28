#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that hold and let go through real touch events, with the errors in time of people; and `check=Hold`: does the glass do what the rules mean?</summary>
    public sealed partial class SwingHook
    {
        System.Random hand; int rel, press, count; bool down; float gone;
        double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414;
        void Put(bool d) { if (d == down) return; down = d; Thumb(d ? Bridge.Ev.Down : Bridge.Ev.Up, 250, Hud.H * .72f); }
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("steady" or "learned" or "human" or "novice" or "hasty" or "idle" or "holder")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); rel = press = -1; down = false; count = 0; gone = .8f; return true; } if (who == "idle" || R.over) return true; if (who == "holder") { if ((gone -= 1 / 60f) <= 0) Put(true); return true; } if (!began) { if ((gone -= 1 / 60f) <= 0) Put(true); return true; }
            count++; if (who == "hasty") { if (count >= rel) { Put(!down); rel = count + (down ? 28 : 14) + (int)(G() * 8); } return true; } var (d1, e1, d2, e2) = who switch { "steady" => (0.0, 0.0, 0.0, 0.0), "learned" => (3, 2, 4, 2.5), "human" => (5, 5, 6, 5), _ => (9, 10, 10, 9) };
            if (R.hook >= 0) { press = -1; if (rel < 0 && !R.Steady()) rel = count + Mathf.Max(0, Mathf.RoundToInt((float)(d1 + G() * e1))); if (rel >= 0 && count >= rel) { rel = -1; Put(false); } return true; } rel = -1; if (down) { if (R.held) Put(false); return true; } if (press < 0) { if (R.Steady()) press = count + Mathf.Max(0, Mathf.RoundToInt((float)(d2 + G() * e2))); else return true; } if (count >= press) { press = -1; Put(true); } return true;
        }
        public void Hold(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } var p = new Vector2(250, Hud.H * .7f);
            Restart(false); Go(300); Ok("waits for the first touch", !began && !R.over); Thumb(Bridge.Ev.Down, p); Go(3); Ok("which catches at once", began && R.hook == 0); Go(30); Ok("holds on", R.hook == 0); Thumb(Bridge.Ev.Up, p); Go(3); Ok("lets go", R.hook < 0 && !R.over);
            Restart(false); Thumb(Bridge.Ev.Down, p); Go(10); Thumb(Bridge.Ev.Down2, new Vector2(90, p.y)); Go(5); Thumb(Bridge.Ev.Up, p); Go(5); Ok("a change of thumbs keeps the rope", R.hook == 0); Thumb(Bridge.Ev.Up2, new Vector2(90, p.y)); Go(3); Ok("and lifting both frees it", R.hook < 0);
            Restart(false); Thumb(Bridge.Ev.Down, p); Go(20); double x = R.x; int hook = R.hook; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); Ok("a pause stands still", System.Math.Abs(R.x - x) < .4 && R.hook == hook); Thumb(Bridge.Ev.Down, p); Go(6); Ok("a touch goes on, still on the rope", R.hook == hook && R.x != x);
            float right = 0; Restart(false); foreach (var h in R.L.hooks) { var v = Seen(new Vector3((float)h[0], (float)h[1])); if (h[0] < 8) right = v.x; } Go(1); var me = Seen(pos); Ok($"the frog at {me.x:0},{me.y:0}, the first lantern at {right:0} across", me.x > 40 && me.x < 200 && right < 412); log($"HOLD {Hud.H:0} high:{s}");
        }
    }
}
#endif
