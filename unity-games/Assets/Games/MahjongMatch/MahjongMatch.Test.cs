#if UNITY_EDITOR
using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: thumbs that play with real touch events; and `check=Touches`: does every touch do what it should?</summary>
    public sealed partial class MahjongMatch
    {
        System.Random hand; float hAt; int hB = -1; double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414;
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "calm" or "blind" or "two" or "rest" or "glass" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); hAt = 2; hB = -1; return true; } if (who == "idle" || R.over) return true; if (who == "rest" && t < .02f) Thumb(Bridge.Ev.Down, new Vector2(206, Hud.H - 6)); void Hit(Vector2 p, float w = 5) { p += new Vector2((float)G(), (float)G()) * w; if (who == "rest") { Thumb(Bridge.Ev.Down2, p); Thumb(Bridge.Ev.Up2, p); } else Tap(p); }
            if (t < hAt) return true; if (who is "blind" or "glass" or "two") { hAt = t + .2f; Vector2 Any() => who == "glass" || sorted.Count == 0 ? new Vector2(412 * (float)hand.NextDouble(), Hud.Top + (Hud.H - Hud.Top) * (float)hand.NextDouble()) : At(sorted[hand.Next(sorted.Count)].id); if (who == "two") { var a = Any(); var b = Any(); Thumb(Bridge.Ev.Down, a); Thumb(Bridge.Ev.Down2, b); Thumb(Bridge.Ev.Up, a); Thumb(Bridge.Ev.Up2, b); } else Hit(Any()); return true; }
            if (R.Waits) return true; var (pace, slip) = who switch { "learned" => (1.5f, .01f), "novice" => (5.4f, .10f), "calm" => (9f, .03f), _ => (2.9f, .04f) }; if (hB >= 0) { if (R.picked >= 0) Hit(At(hB)); hB = -1; hAt = t + pace * Mathf.Max(.35f, 1 + .4f * (float)G()); return true; } if (R.picked >= 0) { Hit(At(R.picked)); hAt = t + .5f; return true; }
            var f = R.Free(); if (f.Count == 0) return true; var go = f[hand.Next(f.Count)]; if (hand.NextDouble() < slip) { var v = R.tiles.FindAll(x => R.IsFree(x.id)); go = (v[hand.Next(v.Count)].id, v[hand.Next(v.Count)].id); if (go.a == go.b) return true; } Hit(At(go.a)); hB = go.b; hAt = t + (who == "novice" ? .6f : .4f); return true;
        }
        public void Touches(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } paired = false;
            { bool inside = true, hit = true; float right = 0; for (int m = 0; m < 6; m++) { R = new MahjongRules(5, m); foreach (var q in R.tiles) { var c = At(q.id); inside &= c.x - U > 6 && c.x + U < 406 && c.y - V > Hud.Top + 62 && c.y + V < Hud.H - 12; if (c.y + V > Hud.H * .62f - 30 && c.y - V < Hud.H * .62f + 30) right = Mathf.Max(right, c.x + U); } foreach (var q in R.tiles) if (R.IsFree(q.id)) hit &= Under(At(q.id)) == q.id; } Ok($"six mounds on the glass, tiles {2 * U:0} x {2 * V:0}, none under the tab (up to {right:0})", inside && right < 360); Ok("every free tile answers in its middle", hit); }
            Restart(false); Go(30); Tap(At(hint.a)); Go(2); Ok("while the mound lands nothing is chosen", R.picked < 0); Go(80); var h = hint; Tap(At(h.a)); Go(2); Ok("the first touch chooses", R.picked == h.a); Tap(At(h.a)); Go(2); Ok("the same again puts it down", R.picked < 0); int blocked = R.tiles.Find(x => !R.IsFree(x.id) && Under(At(x.id)) == x.id).id; Tap(At(blocked)); Go(2); Ok("a blocked one stays", R.picked < 0 && R.wrong == 0); Tap(At(h.a)); Tap(At(h.b)); Go(2); Ok("two alike go", R.left == 58 && paired && R.score == 10 && R.step == 2);
            var f = R.tiles.FindAll(x => R.IsFree(x.id)); int a = f[0].id, b = f.Find(x => x.k != f[0].k).id; Tap(At(a)); Tap(At(b)); Go(2); Ok("two that differ: the second is chosen now", R.picked == b && R.wrong == 1); Tap(At(b)); Go(60 * 18); Ok("the lamp sinks, points stay", R.step == 1 && R.score == 10); Go(60 * 11); Ok("nothing else happens while one looks", R.left == 58 && !R.over);
            Thumb(Bridge.Ev.Down, new Vector2(206, Hud.H - 3)); Go(3); Choose(); foreach (int j in new[] { hint.a, hint.b }) { Thumb(Bridge.Ev.Down2, At(j)); Go(3); Thumb(Bridge.Ev.Up2, At(j)); Go(3); } Ok("a resting thumb blocks nothing", R.left == 56); Thumb(Bridge.Ev.Up, new Vector2(206, Hud.H - 3)); Go(3);
            { int bad = 0, sh = 0, clear = 0; for (int run = 0; run < 12; run++) { seedOverride = 100 + run; Restart(false); Go(85); var r = new System.Random(run); for (int i = 0; i < 4000 && !Over; i++) { Go(1); if (R.over || R.Waits) continue; var p = R.Free(); if (p.Count == 0) { bad++; break; } var g = p[r.Next(p.Count)]; int was = R.left, w = R.wrong; Tap(At(g.a)); Tap(At(g.b)); Go(1); if (R.left != was - 2 || R.wrong != w) bad++; if (flying.Count > 60) bad++; } sh += 2 - R.shuffles; if (R.cleared) clear++; Go(60); if (!Over || Score != R.score) bad++; } seedOverride = 0; Ok($"12 mounds as fast as it goes: {clear} cleared, {sh} shuffles, {bad} strange", bad == 0 && clear > 6); }
            Restart(false); Go(60 * 25); Ok("a run nobody touches waits", !R.over && Score == 0); log($"TOUCHES {Hud.H:0} high:{s}");
        }
    }
}
#endif
