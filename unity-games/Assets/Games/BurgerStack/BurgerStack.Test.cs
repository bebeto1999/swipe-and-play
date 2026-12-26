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
        /// <summary>`check=Plates`: one mistake breaks one plate, also when the patience runs out during the fall; what hangs over the burger lands on it.</summary>
        public void Plates(System.Action<string> log)
        {
            autoplay = false; foreach (string what in new[] { "wrong", "too far", "right" }) { int one = 0, n = 0; float left = 99; string word_ = ""; for (int k = 0; k < 30; k++) { from = 4; seedOverride = 400 + k; Restart(false); while (phase != Phase.Play) Sim(1 / 60f); int g = 0; while (g++ < 900) { time = 5; bool hit = false; foreach (var h in hooks) if (!h.empty) { float m = Miss(h, 0); if (what == "wrong" ? h.what != Wanted && Mathf.Abs(m) < .2f : h.what == Wanted && (what == "right" ? Mathf.Abs(m) < .2f : m is > 1.3f and < 1.55f)) hit = true; } if (hit) break; Sim(1 / 60f); } time = .15f; int p0 = plates, d0 = drops, c0 = stack.Count; Poke(); Sim(1 / 60f); if (drops == d0) continue; for (int i = 0; i < 70; i++) Sim(1 / 60f); n++; if (what == "right" ? stack.Count == c0 + 1 && plates == p0 - 1 : plates == p0 - 1) one++; left = Mathf.Min(left, time); word_ = word; } log($"PLATES {what} layer with .15 s of patience left: one plate gone in {one} of {n}, patience after it {left:0.0} s, says {word_}"); }
            // after a wrong layer or one beside the burger with hardly any patience left: is there time for the wanted one to come and land?
            foreach (string what in new[] { "wrong", "too far" }) { string s = ""; for (int q = 1; q <= PAGES; q++) { int ok = 0, n = 0; float need = 0, had = 99; for (int k = 0; k < 30; k++) { from = q; seedOverride = 700 + k; Restart(false); while (phase != Phase.Play) Sim(1 / 60f); int g = 0; bool hit = false; while (g++ < 1200 && !hit) { time = 5; foreach (var h in hooks) if (!h.empty) { float m = Miss(h, 0); if (what == "wrong" ? h.what != Wanted && Mathf.Abs(m) < .2f : h.what == Wanted && m is > 1.3f and < 1.55f) hit = true; } if (!hit) Sim(1 / 60f); } if (!hit) continue; time = .1f; int p0 = plates, d0 = drops, c0 = stack.Count; Poke(); Sim(1 / 60f); if (drops == d0) continue; while (falling) Sim(1 / 60f); if (plates != p0 - 1) continue; n++; had = Mathf.Min(had, time); float t = 0; while (plates == p0 - 1 && stack.Count == c0 && t < 9) { if (!falling) foreach (var h in hooks) if (!h.empty && h.what == Wanted && Mathf.Abs(Miss(h, 0)) < .15f) { Poke(); break; } Sim(1 / 60f); t += 1 / 60f; } if (stack.Count == c0 + 1 && plates == p0 - 1) ok++; need = Mathf.Max(need, t); } s += $" {q}: {ok}/{n} ({had:0.0} s left, longest {need:0.0});"; } log($"PLATES .1 s before the end a {what} layer, then the wanted one lands with no second plate gone:{s}"); }
            for (int q = 5; q <= PAGES; q++) { float worst = 0, wide = 0; for (int k = 0; k < 10; k++) { from = q; seedOverride = 500 + k; Restart(false); while (stack.Count < order.Count - 1) { stack.Add(new Layer { what = order[stack.Count], off = k % 3 * .12f * (stack.Count % 2 == 0 ? 1 : .4f) }); } float fallT = Mathf.Sqrt(2 * (Rail - 1.25f - Y(stack.Count)) / FALL); for (int i = 0; i < 200; i++) { sway = i / 200f * 6.2832f; float a = X(stack.Count); wide = Mathf.Max(wide, Mathf.Abs(Swing)); sway += fallT * (1.9f + .10f * page); worst = Mathf.Max(worst, Mathf.Abs(X(stack.Count) - a)); } } log($"PLATES page {q}, only the bun missing: sways {wide:0.00} to a side, moves at most {worst:0.00} while the bun falls (allowed {ROOM})"); }
            from = 0; seedOverride = 0;
        }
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
