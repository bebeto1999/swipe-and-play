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
        /// <summary>`check=Aim`: every balloon in sight is touched where it is drawn: is it that one that bursts?</summary>
        public void Aim(System.Action<string> log)
        {
            autoplay = false; Restart(false); int hit = 0, all = 0; for (int i = 0; i < 1200 && !R.over; i++) { Sim(1 / 60f); if (i % 40 != 39) continue; FoilRules.Balloon b = null; foreach (var w in R.rows) foreach (var o in w.b) if (Mathf.Abs(o.p.y) < R.H / 2 - 1 && (b == null || rng.Chance(.3f))) b = o; if (b == null) continue; all++; int id = b.id; Tap(Seen(new Vector3(b.p.x, b.p.y, 0))); Sim(1 / 60f); bool there = false; foreach (var w in R.rows) foreach (var o in w.b) if (o.id == id) there = true; if (!there) hit++; }
            log($"AIM {Hud.H:0} high: {hit} of {all} touched balloons burst; one is {FoilRules.R * 2 * PerUnit:0} px wide, the finger's reach {FoilRules.R * 3 * PerUnit:0} px");
        }
    }
}
#endif
