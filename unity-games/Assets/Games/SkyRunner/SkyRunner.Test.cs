#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that tap with real touch events, late or early as people are; and `check=Taps`: does every touch do what it should?</summary>
    public sealed partial class SkyRunner
    {
        System.Random hand; double hDone, hAt; float wait; double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414; Vector2 Low => new(250 + 40 * (float)G(), Hud.H * .8f);
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "hasty" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); hDone = 0; hAt = -1; wait = .8f; return true; } if (R.over || t < .6f) return true; if (!began) { Tap(Low); return true; } if (who == "idle") return true; if (who == "hasty") { if ((wait -= 1 / 60f) <= 0) { Tap(Low); wait = .5f + .3f * (float)G(); } return true; }
            var (err, lapse) = who switch { "learned" => (.035, .004), "human" => (.065, .02), _ => (.11, .06) }; foreach (var c in R.cues) { if (c.x <= hDone) continue; if (hAt < 0) { hAt = c.x + err * G() * R.V + (hand.NextDouble() < lapse ? 1e6 : 0); if (c.no) hAt = hand.NextDouble() < lapse * 2 ? c.x : 2e6; } if (R.x + R.V / 60 >= hAt) { Tap(Low); hDone = c.x; hAt = -1; } else if (R.x > c.x + .35 * R.V) { hDone = c.x; hAt = -1; } break; } return true;
        }
        public void Taps(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } var p = new Vector2(300, Hud.H * .8f); Restart(false); Go(60 * 5); Ok("waits for the first touch", R.t == 0); Tap(p); Go(3); Ok("the first tap starts and jumps", R.t > 0 && !R.ground); Thumb(Bridge.Ev.Down2, new Vector2(80, Hud.H * .8f)); Go(2); Ok("the other thumb jumps again in the air", R.second); Tap(p); Go(1); Ok("a third is nothing yet", R.jumps == 2); Go(70); Ok("and lands", R.ground); Go(2); while (R.ground && R.x < 7) Go(1); Restart(false); Tap(p); Go(58); int j = R.jumps; Tap(p); Go(1); Ok("lands and jumps", R.jumps >= j);
            double t = R.t; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); Ok("a pause stands still", R.t - t < .05); int jj = R.jumps; Tap(p); Go(40); Ok($"a touch goes on ({R.t - t:0.00} s, {R.jumps - jj} jumps)", R.t > t + .2); Go(60 * 30); Ok("whoever only watches falls", R.over); log($"TAPS {Hud.H:0} high:{s}");
        }
    }
}
#endif
