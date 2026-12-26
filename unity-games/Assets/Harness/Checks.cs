using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: small measurements of single rules. `shot game=SlippyDerby check=ends`, `shot game=ChopHop check=gaps` (or quality), `shot game=Glowcoil check=lost`.</summary>
    public static class Checks
    {
        const BindingFlags ANY = BindingFlags.NonPublic | BindingFlags.Public | BindingFlags.Instance | BindingFlags.Static;
        public static void Go(string what, Action<string> log) { if (Game.I.GetType().GetMethod(what) != null && char.IsUpper(what[0])) { Game.I.StopAllCoroutines(); Game.I.GetType().GetMethod(what).Invoke(Game.I, new object[] { log }); return; } if (what == "ends") Ends(log); else if (what == "quality") Watching(log); else if (what == "gaps") Gaps(log); else if (what == "lost") Lost(log); else if (what == "back") Back(log); }

        /// <summary>A pause in the middle of a run, the thumb lifted before it: how long does the run stand still after Resume, and does it go on at once when touched? In the preview nothing waits.</summary>
        static void Back(Action<string> log)
        {
            var g = Game.I; g.StopAllCoroutines(); Game.autoplay = true; Game.seedOverride = 21; string o = ""; void E(Bridge.Ev e) => Bridge.queue.Enqueue(new Bridge.Event { type = e, x = 206, y = 200 }); void Until(float t) { for (int i = 0; i < 3000 && g.T < t && !g.Over; i++) g.Sim(1 / 60f); }
            foreach (float touch in new[] { 9f, .8f }) { g.Restart(false); Until(6); Game.autoplay = false; float t0 = g.T; int s0 = g.Score; E(Bridge.Ev.Pause); E(Bridge.Ev.Resume); float w = 0; bool down = false; while (w < 5 && g.T <= t0) { if (w >= touch && !down) { down = true; E(Bridge.Ev.Down); } g.Sim(1 / 60f); w += 1 / 60f; } o += $" touched {(touch > 5 ? "never" : "after " + touch + " s")}: goes on after {w:0.00} s, score {s0} to {g.Score};"; Game.autoplay = true; }
            g.Restart(true); Until(3); { float t0 = g.T; E(Bridge.Ev.Pause); E(Bridge.Ev.Resume); g.Sim(1 / 60f); o += $" preview goes on at once: {g.T > t0};"; } g.Restart(false); g.Sim(1 / 60f); { float t0 = g.T; E(Bridge.Ev.Resume); g.Sim(1 / 60f); o += $" a Resume without a pause changes nothing: {g.T > t0}"; } log($"BACK {g.GetType().Name}:{o}");
        }

        /// <summary>Which way the slide points at its end, over many races: 0 degrees is straight at the numbers in the lagoon.</summary>
        static void Ends(Action<string> log)
        {
            var g = Game.I; g.StopAllCoroutines(); var t = g.GetType(); var make = t.GetMethod("MakeTrack", ANY); var race = t.GetField("race", ANY); var dirs = t.GetField("F", ANY); var rngs = typeof(Game).GetField("rng", ANY); int[] of = { 0, 1, 2, 3, 5, 8 };
            foreach (int r in of)
            {
                var off = new List<float>(); float sharp = 0, last = 0;
                for (int i = 0; i < 300; i++)
                {
                    rngs.SetValue(g, new Rng(1000 + i * 17)); race.SetValue(g, r); make.Invoke(g, null); var f = (Vector3[])dirs.GetValue(g); var e = f[f.Length - 2]; off.Add(Mathf.Abs(Mathf.Atan2(e.x, e.z) * Mathf.Rad2Deg));
                    for (int k = 1; k < f.Length; k++) { float b = Vector3.Angle(new Vector3(f[k].x, 0, f[k].z), new Vector3(f[k - 1].x, 0, f[k - 1].z)); sharp = Mathf.Max(sharp, b); if (k > f.Length - 100) last = Mathf.Max(last, b); }
                }
                off.Sort(); log($"ENDS race {r + 1}: 300 slides, {off.Count(x => x > 30)} over 30 degrees, {off.Count(x => x > 3)} over 3, median {off[150]:0.0}, worst {off[299]:0.0}; sharpest bend {sharp:0.0} degrees a metre, in the last 100 m {last:0.0}");
            }
        }

        /// <summary>Drops the knife into the gaps between counters at every angle: does the run end, and can hammering bring it back?</summary>
        static void Gaps(Action<string> log)
        {
            var g = Game.I; g.StopAllCoroutines(); var t = g.GetType(); object V(object o, string n) => o.GetType().GetField(n, ANY).GetValue(o); var kf = t.GetField("k", ANY); Game.autoplay = false;
            foreach (bool hammer in new[] { false, true }) foreach (var (lo, hi) in new[] { (.4f, .9f), (.9f, 1.6f), (1.6f, 4f) })
            {
                int ended = 0, held = 0, deep = 0, n = 0; float depth = 0; var r = new Rng(3);
                for (int seed = 1; seed < 60 && n < 150; seed++) for (int lap = 0; lap < 9; lap++)
                {
                    Game.seedOverride = seed; Bridge.queue.Clear(); g.Restart(false); var slabs = (System.Collections.IList)V(g, "slabs"); if (lap + 1 >= slabs.Count) break; float x0 = (float)V(slabs[lap], "x1"), x1 = (float)V(slabs[lap + 1], "x0"), top = Mathf.Min((float)V(slabs[lap], "top"), (float)V(slabs[lap + 1], "top")); if (x1 - x0 < lo || x1 - x0 >= hi) continue;
                    ((System.Collections.IList)V(g, "foods")).Clear(); object k = kf.GetValue(g); void K(string f, object v) => k.GetType().GetField(f, ANY).SetValue(k, v); K("p", new Vector2((x0 + x1) / 2, top + 1.6f)); K("v", new Vector2(r.R(-.5f, 1.5f), -5)); K("a", r.R(0, 360)); K("since", 1f); K("stuck", false); kf.SetValue(g, k); n++;
                    bool dead = false; for (int i = 0; i < 240 && !dead; i++) { if (hammer && i > 24 && i % 7 == 0) { Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Down, x = 200, y = 300 }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Up, x = 200, y = 300 }); } g.Sim(1 / 60f); dead = (bool)V(g, "dead"); }
                    if (dead) { ended++; continue; } held++; float d = top - ((Vector2)V(kf.GetValue(g), "p")).y; if (d > .7f) deep++; depth = Mathf.Max(depth, d);
                }
                log($"GAPS {lo} to {hi} m, {(hammer ? "hammering" : "hands off")}: {n} drops, {ended} end the run, {held} stay in it, {deep} of them hanging deep (deepest {depth:0.0} m)");
            }
        }

        /// <summary>Caught hunters that never left the list: nobody sees them, but they count, so no new ones come.</summary>
        static void Lost(Action<string> log)
        {
            var g = Game.I; g.StopAllCoroutines(); var foes = (System.Collections.IList)g.GetType().GetField("foes", ANY).GetValue(g); int runs = 0, with = 0, most = 0; Game.autoplay = true; var sw = System.Diagnostics.Stopwatch.StartNew(); float played = 0;
            for (int seed = 1; seed <= 40 && sw.Elapsed.TotalSeconds < 40; seed++)
            {
                Game.seedOverride = seed * 7 + 4; UnityEngine.Random.InitState(seed); bool over = false; Bridge.onOver = s => over = true; g.Restart(false); int worst = 0; runs++;
                for (float t = 0; t < 240 && !over; t += 1 / 60f) { g.Sim(1 / 60f); played += 1 / 60f; int lost = 0; foreach (var f in foes) if ((float)f.GetType().GetField("caught").GetValue(f) > 4) lost++; worst = Mathf.Max(worst, lost); }
                if (worst > 0) with++; most = Mathf.Max(most, worst);
            }
            Bridge.onOver = null; log($"LOST {runs} runs, {played:0} s played: {with} runs with caught hunters that never left, at most {most} at once");
        }

        /// <summary>Feeds made-up frame times to the watcher and says which level it settles on.</summary>
        static void Watching(Action<string> log)
        {
            // The watcher changes the pipeline asset, which in the editor is the project's own file: put it back afterwards.
            var rp = (UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset)UnityEngine.Rendering.GraphicsSettings.currentRenderPipeline; float scale = rp.renderScale, far = rp.shadowDistance; int msaa = rp.msaaSampleCount;
            var q = typeof(Quality); var watch = q.GetMethod("Watch", ANY); var reset = q.GetMethod("Reset", ANY); var r = new Rng(5);
            void Try(string name, Func<int, float, float> ms)
            {
                Quality.level = 0; reset?.Invoke(null, null); var seen = new List<string>(); int was = 0; float t = 0; while (t < 60) { float d = ms(Quality.level, t) / 1000; t += d; watch.Invoke(null, new object[] { d }); if (Quality.level != was) { was = Quality.level; seen.Add($"{t:0.0} s -> {was}"); } }
                log($"QUALITY {name}: ends on level {Quality.level} ({(seen.Count == 0 ? "never changed" : string.Join(", ", seen.Take(8)))})");
            }
            Try("smooth 60", (l, t) => 16.7f); Try("held at 30 by the phone", (l, t) => 33.3f + r.R(-1, 1)); Try("held at 30, one bad frame in 12", (l, t) => r.Chance(.083f) ? 50 : 33.3f); Try("held at 30 from second 20", (l, t) => t < 20 ? 16.7f : 33.3f);
            Try("graphics too slow, each level helps", (l, t) => new[] { 45, 31, 24, 19 }[l] + r.R(-4, 4)); Try("processor too slow, nothing helps", (l, t) => 41 + r.R(-5, 5)); Try("only the first level helps", (l, t) => (l == 0 ? 44 : 29) + r.R(-3, 3)); Try("jumps between 17 and 33", (l, t) => r.Chance(.6f) ? 33.3f : 16.7f);
            Quality.level = 0; reset?.Invoke(null, null); rp.renderScale = scale; rp.shadowDistance = far; rp.msaaSampleCount = msaa;
        }
    }
}
