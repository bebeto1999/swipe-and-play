#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and every plate tried in every way.</summary>
    public sealed partial class PinPull
    {
        Rng who1; float nextT; int seenPlate, seenSpare; string plan = "";
        Vector2 MidOf(Bolt b) => Seen((b.a + b.b) / 2);
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("idle" or "good" or "human" or "novice" or "poor" or "random" or "spray" or "pulse")) return false; if (t < 0) { who1 = new Rng(500 + run); nextT = 1; seenPlate = -1; seenSpare = 9; plan = ""; return true; } if (who == "idle") return true;
            if (who == "pulse") { if (t > nextT) { nextT = t + .7f; Tap(new Vector2(206, Hud.H * .5f)); } return true; } if (who == "spray") { if (t > nextT) { nextT = t + .18f; Tap(new Vector2(who1.R(30, 380), who1.R(Hud.H * .25f, Hud.H * .9f))); } return true; }
            if (entering > .1f || wonT > 0 || lostT > 0) return true; var up = bolts.FindAll(b => !b.drawn); if (who == "random") { if (t > nextT && up.Count > 0) { nextT = t + who1.R(.6f, 1.6f); Tap(MidOf(up[who1.I(up.Count)])); } return true; }
            // thinks, then draws the bolts one by one; a weaker player sometimes has the order wrong, less often on the second try
            (float think, float each, float wrong) m = who switch { "good" => (1.0f, .75f, .02f), "human" => (2.0f, 1.0f, .16f), "novice" => (3.2f, 1.4f, .36f), _ => (4.2f, 1.8f, .62f) };
            if (seenPlate != plate || seenSpare != spare) { bool again = seenPlate == plate; seenPlate = plate; seenSpare = spare; nextT = t + m.think * (again ? .6f : 1) * who1.R(.7f, 1.4f); plan = now.sol; if (plate > 0 && who1.F() < m.wrong * (again ? .5f : 1)) { var ids = ""; foreach (var b in bolts) ids += b.id; var c = ids.ToCharArray(); for (int i = c.Length - 1; i > 0; i--) { int j = who1.I(i + 1); (c[i], c[j]) = (c[j], c[i]); } plan = new string(c); } }
            if (t < nextT || plan == "") return true; char k = plan[0]; plan = plan[1..]; nextT = t + m.each * who1.R(.8f, 1.3f); var q = bolts.Find(b => b.id == k); if (q != null && !q.drawn) Tap(MidOf(q) + new Vector2(who1.R(-14, 14), who1.R(-12, 12))); return true;
        }
        /// <summary>`check=Foundry`: each plate at this height, both ways round: does its way work, how fast can it go, how many orders work by luck, how much gold arrives.</summary>
        public void Foundry(System.Action<string> log)
        {
            autoplay = false; log($"FOUNDRY {Hud.H:0} high, stretched {sy:0.00}"); for (int q = from > 1 ? (int)from - 1 : 0; q < PLATES; q++) for (int v = 0; v < SHOP[q].Length; v++)
                {
                    from = q + 1; variant = v; string s = ""; float slowest = 0; foreach (float gap in new[] { .9f, .45f, .2f }) { int won = 0; float gold = 0; for (int k = 0; k < 4; k++) { Setup(k); float t = Way(now.sol, gap); if (t > 0) { won++; gold += inPot / (float)gold0; if (gap > .8f) slowest = Mathf.Max(slowest, t); } else if (gap > .4f) s += " " + last + $" pot {inPot} lava {lavaPot};"; } s += $" gap {gap}: {won}/4 gold {gold / Mathf.Max(1, won):0.00};"; }
                    var r = new Rng(9); int luck = 0; for (int k = 0; k < 24; k++) { Setup(k); var c = new char[bolts.Count]; for (int i = 0; i < c.Length; i++) c[i] = bolts[i].id; for (int i = c.Length - 1; i > 0; i--) { int j = r.I(i + 1); (c[i], c[j]) = (c[j], c[i]); } if (Way(new string(c), .8f) > 0) luck++; }
                    log($"FOUNDRY {q + 1}{(char)('a' + v)} {now.l}|{now.c}|{now.r} way {now.sol}, {bolts.Count} bolts:{s} slowest {slowest:0.0} s of {fuseAll:0}; by luck {luck}/24");
                }
            variant = -1; from = 0; seedOverride = 0;
        }
        void Setup(int k) { seedOverride = 40 + k; Restart(false); for (int i = 0; i < 60; i++) Sim(1 / 60f); }
        float Way(string ids, float gap) { float t = 0, n = 0; int i = 0; while (t < 24) { if (i < ids.Length && t >= n) { var b = bolts.Find(q => q.id == ids[i]); i++; n = t + gap; if (b != null) Tap(MidOf(b)); } Sim(1 / 60f); t += 1 / 60f; if (wonT > 0) return t; if (lostT > 0 || over) { last = why; return -1; } } last = "never"; return -1; } string last = "";
        /// <summary>`check=Same`: frame rates, the pause.</summary>
        public void Same(System.Action<string> log)
        {
            autoplay = false; from = 7; variant = 0; foreach (float fps in new[] { 30f, 60f, 120f }) { seedOverride = 5; Restart(false); for (int i = 0; i < fps; i++) Sim(1 / fps); int k = 0; for (int i = 0; i < fps * 6; i++) { if (i % (int)fps == 0 && k < now.sol.Length) { var b = bolts.Find(q => q.id == now.sol[k]); k++; Tap(MidOf(b)); } Sim(1 / fps); } log($"SAME at {fps}: score {Score}, plate {plate + 1}, fuse {fuse:0.00}, gold {inPot}, drops {drops.Count}"); }
            seedOverride = 5; Restart(false); for (int i = 0; i < 60; i++) Sim(1 / 60f); Tap(MidOf(bolts[0])); for (int i = 0; i < 20; i++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); float f0 = fuse; Vector2 a = drops[0].p; for (int i = 0; i < 30; i++) Sim(1 / 60f); log($"SAME pause: fuse {f0:0.00} -> {fuse:0.00} half a second after coming back, drop moved {(drops[0].p - a).magnitude:0.00}"); from = 0; variant = -1; seedOverride = 0;
        }
    }
}
#endif
