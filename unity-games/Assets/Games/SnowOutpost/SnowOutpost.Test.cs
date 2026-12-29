#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that tap with real touch events; and `check=Taps`: does every touch do what it should?</summary>
    public sealed partial class SnowOutpost
    {
        System.Random hand; float next; double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414;
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "hasty" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); next = 1.2f; return true; } if (R.over) return true; if (who == "idle") { if (t > 1 && !began) Tap(new Vector2(206, Hud.Top + 100)); return true; }
            if (t < next) return true; var (think, slip, err) = who switch { "learned" => (.7f, .02, 5f), "human" => (1.3f, .15, 9f), "novice" => (2.4f, .35, 13f), _ => (.6f, 1.0, 14f) }; next = t + think * Mathf.Max(.3f, 1 + .3f * (float)G()); int k = hand.NextDouble() < slip ? new[] { 0, 1, 2, 3, 20, 10, 4 + R.Huts }[hand.Next(7)] : R.Plan(); if (k < 0) return true; if (!Open(k)) k = hand.Next(4); Tap(Spot(k) + new Vector2((float)G(), (float)G()) * err); return true;
        }
        public void Taps(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } Restart(false); Go(60 * 5); Ok("waits for the first touch", R.t == 0); Tap(Spot(0)); Go(2); Ok("a tap sends somebody to the wood", R.Workers(0) == 1 && R.t > 0); Tap(Spot(1)); Go(2); Tap(Spot(2)); Go(2); Ok("to the coal and to the ice", R.Workers(1) == 1 && R.Workers(2) == 1); Tap(Spot(0)); Go(2); Tap(Spot(0)); Go(2); Ok("when nobody is free, one comes from another place", R.Workers(0) == 3 && R.Workers(1) + R.Workers(2) == 1); double c = R.res[1]; Tap(Spot(3)); Go(2); Ok("the furnace is fed", R.stoke > 0 && R.res[1] < c - 2);
            Thumb(Bridge.Ev.Down, Spot(1)); Go(1); Thumb(Bridge.Ev.Down2, Spot(2)); Go(1); Thumb(Bridge.Ev.Up, Spot(1)); Thumb(Bridge.Ev.Up2, Spot(2)); Go(1); Ok("two thumbs", R.Workers(1) >= 1 && R.Workers(2) >= 1);
            /* every target, everything open at once: is each hit where it is drawn, and is nothing under the feed's tab or at the edge? */
            string bad = ""; for (int lost = 0; lost < SnowRules.SPOTS.Length; lost++) for (int huts = 0; huts < SnowRules.HUTS; huts++) { Restart(false); began = true; for (int h = 0; h < huts; h++) R.huts[h] = true; R.res[0] = R.res[1] = 999; R.lost = lost; R.lostT = 9; for (int j = 0; j < 3; j++) for (int n = 0; n < 4; n++) { var q = R.folk[n]; } for (int k = 0; k < sign.Length; k++) sign[k] = 1; foreach (int k in ALL) { if (!Open(k)) continue; var p = Spot(k); foreach (var o in new[] { new Vector2(0, 0), new Vector2(12, 0), new Vector2(-12, 0), new Vector2(0, 12), new Vector2(0, -12) }) if (What(p + o) != k) bad += $" {k}+{o.x:0},{o.y:0}->{What(p + o)}({lost},{huts})"; if (p.x > 366 && Mathf.Abs(p.y - Hud.H * .62f) < 50 || p.x < 26 || p.x > 390 || p.y > Hud.H - 20 || p.y < Hud.Top + 90) bad += $" {k} at {p.x:0},{p.y:0}"; } } if (bad.Length > 700) bad = bad.Substring(0, 700); Ok("each target is hit where it is drawn" + bad, bad == "");
            /* the next one is lost while the rescuer still walks home: the tap counts */
            { Restart(false); Tap(Spot(0)); Go(2); R.lost = 0; R.lostT = 9; Go(1); bool none = !R.Coming; Tap(Spot(SnowRules.LOST)); Go(2); bool out_ = R.Coming; int had = R.rescued; for (int i = 0; i < 60 * 20 && R.rescued == had; i++) Go(1); R.lost = 2; R.lostT = 9; Go(1); bool home = !R.Coming; Tap(Spot(SnowRules.LOST)); Go(2); bool told = R.Coming; for (int i = 0; i < 60 * 25 && R.rescued == had + 1; i++) Go(1); Ok("a tap on the next lost while the rescuer walks home", none && out_ && home && told && R.rescued == had + 2); }
            Restart(false); Tap(Spot(0)); Go(30); double t = R.t; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); Ok("a pause stands still", R.t - t < .05); Tap(new Vector2(200, Hud.Top + 100)); Go(30); Ok("a touch goes on", R.t > t + .2); Go(60 * 100); Ok("whoever does nothing more is lost", R.over && !R.won); log($"TAPS {Hud.H:0} high:{s}");
        }
    }
}
#endif
