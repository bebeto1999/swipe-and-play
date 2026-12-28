#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that play through real touch events, and `check=Aim`.</summary>
    public sealed partial class FoilFiesta
    {
        FoilHand player;
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "novice" or "hasty" or "idle")) return false; if (t < 0) { player = new FoilHand(who, 70 + run); return true; }
            if (player.Next(R, 1 / 60f) is Vector2 q) Tap(Seen(new Vector3(q.x, q.y, 0))); return true;
        }
        /// <summary>`check=Lanes`: by the rules alone, 100 runs a hand: how much of the time balloons of two ribbons lie on each other, how long the sky is empty, the points; then a double tap on the first promised chain.</summary>
        public void Lanes(System.Action<string> log)
        {
            foreach (float high in new[] { 844 / 390f * 412 / PerUnit, 640 / 360f * 412 / PerUnit }) foreach (var who in new[] { "learned", "novice", "hasty", "idle" })
            {
                float on = 0, all = 0, empty = 0, late = 0, sent = 0; var pts = new System.Collections.Generic.List<int>(); for (int run = 0; run < 100; run++) { var q = new FoilRules(500 + run, high); var h = new FoilHand(who, run * 3 + 1); while (!q.over) { if (h.Next(q, 1 / 60f) is Vector2 p) q.Tap(p); q.Step(1 / 60f); q.events.Clear(); int live = 0; bool lie = false; for (int a = 0; a < q.rows.Count; a++) { live += q.rows[a].b.Count; for (int c = a + 1; c < q.rows.Count; c++) if (!q.rows[a].grand && !q.rows[c].grand) foreach (var x in q.rows[a].b) foreach (var y in q.rows[c].b) lie |= (x.p - y.p).magnitude < FoilRules.R; } if (q.t is > 34 and < 75) { all++; if (lie) on++; } if (live == 0 && q.t is > 70 and < 82) empty++; if (live == 0 && q.t >= 82) late++; } pts.Add(q.points); sent += q.made; } pts.Sort();
                log($"LANES {high:0.0} high, {who,-8} two ribbons on each other {100 * on / all:0.0} % of 34 to 75 s; empty sky {empty / 6000:0.0} s round the garland, {late / 6000:0.0} s after; {sent / 100:0.0} ribbons; points {pts[10]} / {pts[50]} / {pts[90]}");
            }
            string s = ""; foreach (int gap in new[] { 0, 5, 6, 8, 10, 13, 15 }) { var q = new FoilRules(77, Tall); for (int i = 0; i < 90; i++) q.Step(1 / 60f); var w = q.rows[0]; var at = w.b[w.b.Count / 2].p; q.Tap(at); for (int i = 0; i < gap; i++) q.Step(1 / 60f); if (gap > 0) q.Tap(at); for (int i = 0; i < 60; i++) q.Step(1 / 60f); s += $" {gap * 17} ms: {q.points};"; } log("TWICE two taps on the first ribbon, points by the time between:" + s);
        }
        /// <summary>`check=Aim`: every balloon in sight is touched where it is drawn: is it that one that bursts?</summary>
        public void Aim(System.Action<string> log)
        {
            autoplay = false; Restart(false); int hit = 0, all = 0; for (int i = 0; i < 1200 && !R.over; i++) { Sim(1 / 60f); if (i % 40 != 39) continue; FoilRules.Balloon b = null; foreach (var w in R.rows) foreach (var o in w.b) if (Mathf.Abs(o.p.y) < R.H / 2 - 1 && (b == null || rng.Chance(.3f))) b = o; if (b == null) continue; all++; int id = b.id; Tap(Seen(new Vector3(b.p.x, b.p.y, 0))); Sim(1 / 60f); bool there = false; foreach (var w in R.rows) foreach (var o in w.b) if (o.id == id) there = true; if (!there) hit++; }
            log($"AIM {Hud.H:0} high: {hit} of {all} touched balloons burst; one is {FoilRules.R * 2 * PerUnit:0} px wide, the finger's reach {FoilRules.R * 3 * PerUnit:0} px");
        }
    }
}
#endif
