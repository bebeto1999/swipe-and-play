#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class BurgerStack
    {
        Rng who1; float nextT, off; bool blind; int seenDrops;
        void Poke() { Thumb(Bridge.Ev.Down, 206, Hud.H * .8f); Thumb(Bridge.Ev.Up, 206, Hud.H * .8f); }
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("idle" or "pulse" or "random" or "aim" or "good" or "human" or "novice" or "poor")) return false; if (t < 0) { who1 = new Rng(300 + run); nextT = .5f; seenDrops = -1; Pick(who); return true; } if (who == "idle" || over) return true;
            if (who is "pulse" or "random") { if (t > nextT) { Poke(); nextT = t + (who == "pulse" ? .3f + .13f * (run % 9) : who1.R(.2f, 2)); } return true; }
            if (phase != Phase.Play || falling) return true; if (drops != seenDrops) { seenDrops = drops; Pick(who); }
            // `aim`: drops everything straight without looking what it is. The others look at the thing under way and let go when it hangs over the burger, some of them late, some of them the wrong thing.
            foreach (var k in hooks) if (!k.empty && (who == "aim" || blind || k.what == Wanted)) { float m = (k.x - X(stack.Count)) * dir - off * Pace(page); if (m > 0 && m < .5f) { Poke(); break; } } return true;
        }
        void Pick(string who) { (float s, float wrong) m = who switch { "good" => (.045f, .002f), "human" => (.09f, .02f), "novice" => (.15f, .07f), "poor" => (.22f, .15f), _ => (.04f, 0) }; off = (who1.F() + who1.F() + who1.F() + who1.F() - 2) * 1.73f * m.s; blind = who1.F() < m.wrong; }
        /// <summary>`check=Kitchen`: how often the wanted thing comes, how long a page takes at best, frame rates, touches, the pause.</summary>
        public void Kitchen(System.Action<string> log)
        {
            autoplay = true; for (int q = 1; q <= PAGES; q++) { float worst = 9, longest = 0, sum = 0; int lost = 0; for (int k = 0; k < 20; k++) { from = q; seedOverride = 90 + k; Restart(false); float t = 0, since = 0; int c = 0; while (!over && phase != Phase.Eat && t < 60) { Sim(1 / 60f); t += 1 / 60f; since += 1 / 60f; if (stack.Count > c) { c = stack.Count; if (c > 1) longest = Mathf.Max(longest, since); since = 0; } } worst = Mathf.Min(worst, time / timeAll); sum += t; lost += 3 - plates; } log($"KITCHEN page {q}: {COUNT[q - 1] + 1} layers, {sum / 20:0.0} s at best on average, longest wait for a thing {longest:0.0} s, least patience left {worst:0.00}, plates lost {lost}, pace {Pace(q - 1):0.0}, fine within {FINE / Pace(q - 1) * 1000:0} ms, on it within {ROOM / Pace(q - 1) * 1000:0} ms"); }
            autoplay = false; foreach (float fps in new[] { 30f, 60f, 120f }) { from = 2; seedOverride = 5; Restart(false); for (int i = 0; i < fps * 9; i++) { if (i % (int)(fps * 1.5f) == 0) Poke(); Sim(1 / fps); } log($"KITCHEN at {fps}: after 9 s strip at {hooks[0].x:0.00}, layers {stack.Count}, plates {plates}, patience {time:0.00}"); }
            { from = 1; seedOverride = 5; Restart(false); for (int i = 0; i < 150; i++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); float a = hooks[0].x, b = time; for (int i = 0; i < 90; i++) Sim(1 / 60f); bool still = a == hooks[0].x && b == time; int d = drops; Poke(); for (int i = 0; i < 4; i++) Sim(1 / 60f); log($"KITCHEN pause: waits {still}, the touch that goes on lets something fall: {drops > d}"); }
            from = 0; seedOverride = 0;
        }
    }
}
#endif
