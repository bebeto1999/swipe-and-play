#if UNITY_EDITOR
using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: thumbs that play with real touch events; and `check=Touches`: does every touch do what it should?</summary>
    public sealed partial class PourSort
    {
        System.Random hand; float hAt; (int a, int b) hGo; int hStep, hShelf; double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414;
        Vector2 On(int j) => Foot(j) - new Vector2(0, JH / 2);
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "sense" or "blind" or "two" or "rest" or "glass" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); hAt = 0; hStep = 0; hShelf = -1; return true; } if (who == "idle" || R.over) return true; if (who == "rest" && t < .02f) Thumb(Bridge.Ev.Down, new Vector2(206, Hud.H - 6)); void At(Vector2 p) { p += new Vector2((float)G(), (float)G()) * 8; if (who == "rest") { Thumb(Bridge.Ev.Down2, p); Thumb(Bridge.Ev.Up2, p); } else Tap(p); }
            if (who is "blind" or "glass" or "two") { if (t < hAt) return true; hAt = t + .2f; Vector2 Any() => who == "blind" || who == "two" ? hand.Next(9) == 0 ? (hand.Next(2) == 0 ? UndoKey : SpareKey).center : On(hand.Next(view.Count)) : new Vector2(412 * (float)hand.NextDouble(), Hud.Top + (Hud.H - Hud.Top) * (float)hand.NextDouble()); if (who == "two") { var a = Any(); var b = Any(); Thumb(Bridge.Ev.Down, a); Thumb(Bridge.Ev.Down2, b); Thumb(Bridge.Ev.Up, a); Thumb(Bridge.Ev.Up2, b); } else At(Any()); return true; }
            float pace = who switch { "learned" => 1.5f, "novice" => 3.1f, _ => 2.1f }, sure = who switch { "learned" => .97f, "novice" => .55f, "sense" => 0, _ => .82f }; if (t < hAt) return true; if (Busy || acts.Count > 0 && hStep == 0) return true;
            if (hShelf != R.shelf) { hShelf = R.shelf; hStep = 0; hAt = t + (who == "novice" ? 2.6f : 1.6f); return true; } if (R.stuck) { At(R.CanSpare ? SpareKey.center : UndoKey.center); hAt = t + 1.2f; hStep = 0; return true; }
            if (hStep == 1) { At(On(hGo.b)); hStep = 0; hAt = t + pace * (.7f + .6f * (float)hand.NextDouble()); return true; } if (sel >= 0) { At(On(sel)); hAt = t + .5f; return true; }
            hGo = (-1, -1); if (hand.NextDouble() < sure) hGo = R.Hint(); if (hGo.a < 0) { double top = -99; for (int a = 0; a < R.jars.Count; a++) for (int b = 0; b < R.jars.Count; b++) { if (!R.Can(a, b)) continue; var A = R.jars[a]; var B = R.jars[b]; int m = PourRules.Run(A); double v = hand.NextDouble() * .9; if (B.Count == 0 && PourRules.One(A)) v -= 9; else { if (B.Count > 0) { v += 2; if (B.Count + m > 4) v -= 1.6; if (PourRules.One(B)) v += 1.5; } if (A.Count == m) v += 1.2; } if (v > top) { top = v; hGo = (a, b); } } }
            if (hGo.a < 0) { hAt = t + 1; return true; } At(On(hGo.a)); hStep = 1; hAt = t + (who == "novice" ? .5f : .32f); return true;
        }
        public void Touches(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } poured = spared = false; bool Tab(Vector2 c, float w, float h) => c.x + w / 2 > 359 && c.y - h / 2 < Hud.H * .62f + 30 && c.y + h / 2 > Hud.H * .62f - 30;
            Restart(false); Go(80); { bool inside = true, apart = true; float least = 99; for (int k = 0; k < 4; k++) for (int extra = 0; extra < 2; extra++) { var deal = new List<int>[PourRules.COLOURS[k] + 2]; for (int i = 0; i < deal.Length; i++) deal[i] = new List<int>(); Table(deal, k); if (extra == 1) { spareAt = view.Count; view.Add(new Jug()); } for (int i = 0; i < view.Count; i++) { var f = Foot(i); inside &= f.x - 31 > 3 && f.x + 31 < 409 && f.y < KeyY - 36 && f.y - JH - 16 > Hud.Top + 52 && !Tab(f - new Vector2(0, JH / 2), JW + 4, JH); for (int j = 0; j < i; j++) { var g = Foot(j); if (Mathf.Abs(g.y - f.y) < 5) least = Mathf.Min(least, Mathf.Abs(f.x - g.x)); else apart &= Mathf.Abs(g.y - f.y) > JH + 34; } apart &= Under(On(i)) == i && Under(On(i) + new Vector2(28, 0)) == i && Under(On(i) + new Vector2(-28, JH / 2 + 10)) == i; } } inside &= KeyY + 32 < Hud.H - 3; Ok($"all on the glass, none under the tab (jars {JW:0} x {JH:0}, {least:0} apart)", inside && apart); }
            Restart(false); Go(80); var h = R.Hint(); int p0 = R.pours; Tap(On(h.a)); Go(2); Ok("the first touch lifts", sel == h.a); Tap(On(h.a)); Go(2); Ok("the same again puts it down", sel < 0); Tap(On(h.a)); Tap(On(h.b)); Go(2); Ok("the second pours", R.pours == p0 - 1 && poured); Go(120); Ok("the picture has come along", view[h.a].level == R.jars[h.a].Count && view[h.b].level == R.jars[h.b].Count && cur.kind == 0); Tap(UndoKey.center); Go(2); Ok("one pour back", R.pours == p0); Tap(UndoKey.center); Go(2); Ok("not two", R.pours == p0);
            Thumb(Bridge.Ev.Down, new Vector2(206, Hud.H - 3)); Go(3); foreach (int j in new[] { h.a, h.b }) { Thumb(Bridge.Ev.Down2, On(j)); Go(3); Thumb(Bridge.Ev.Up2, On(j)); Go(3); } Ok("a resting thumb blocks nothing", R.pours == p0 - 1); Thumb(Bridge.Ev.Up, new Vector2(206, Hud.H - 3)); Go(120); Tap(SpareKey.center); Go(60); Ok("the spare jar comes, for nothing", R.jars.Count == 6 && view.Count == 6 && R.pours == p0 - 1); Tap(SpareKey.center); Go(3); Ok("only one a shelf", R.jars.Count == 6);
            { Restart(false); int bad = 0, fast = 0, n = 0; for (int i = 0; i < 6000 && !R.over; i++) { Go(1); if (Busy || i % 3 != 0) { for (int q = 0; q < view.Count && cur.kind == 0 && acts.Count == 0 && viewShelf == R.shelf; q++) if (Mathf.Abs(view[q].level - R.jars[q].Count) > .01f || view[q].closed != R.closed[q]) bad++; continue; } var g = R.Hint(); if (g.a < 0) break; int was = R.pours; if (acts.Count > 0) fast++; Tap(On(g.a)); Tap(On(g.b)); Go(1); n++; if (R.shelf == viewShelf && R.pours != was - 1 && !R.over) bad++; } Go(200); Ok($"{n} pours as fast as it goes ({fast} tapped ahead), all four shelves, {R.score} points, {bad} strange", R.over && bad == 0 && n > 40 && fast > 10 && Over && Score == R.score); }
            Restart(false); Go(60 * 20); Ok("a run nobody touches waits", !R.over && Score == 0); log($"TOUCHES {Hud.H:0} high:{s}");
        }
    }
}
#endif
