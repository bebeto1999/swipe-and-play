using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Editor only: which words lie on each other? `shot game=X words=20 who=learned,novice w=360 h=640`: whole runs without pictures; ten times a second
    /// every text on the glass notes its box. Pairs that cover a part of each other, words cut by the edge and words under the feed's Skip tab are
    /// counted, with the run and the second of the first case, so that a picture can be taken there (`hand=<player> run= seed= at= fps=60`).
    /// </summary>
    public sealed class Words : MonoBehaviour
    {
        const float DT = 1 / 60f; const int EVERY = 6;
        public void Go(Dictionary<string, string> a, Action<string> log)
        {
            string G(string k, string d) => a.TryGetValue(k, out var v) ? v : d; var g = Game.I; g.StopAllCoroutines(); int runs = int.Parse(G("words", "20")); float cap = float.Parse(G("cap", "200")), wall = float.Parse(G("wall", "60")); var draw = typeof(Game).GetMethod("Draw", BindingFlags.NonPublic | BindingFlags.Instance); var sw = System.Diagnostics.Stopwatch.StartNew();
            var seen = new Dictionary<string, (int frames, HashSet<int> runs, string first, float most)>(); int played = 0; string Plain(string s) { var o = ""; foreach (var c in s) if (!char.IsDigit(c)) o += c; else if (!o.EndsWith("#")) o += "#"; return o; }
            void Note(string what, int run, string where, float much) { if (!seen.TryGetValue(what, out var q)) q = (0, new HashSet<int>(), where, 0); q.runs.Add(run); if (much > q.most) q.first = where; seen[what] = (q.frames + 1, q.runs, q.first, Mathf.Max(q.most, much)); }
            foreach (var who in G("who", "learned,novice").Split(',')) for (int run = 0; run < runs && sw.Elapsed.TotalSeconds < wall; run++)
            {
                Hud.drawn = null; Bridge.queue.Clear(); bool own = g.Plays(who, run, -1); Game.autoplay = !own; int seed = 11 + run * 7; Game.seedOverride = seed; int over = -1, n = 0; Bridge.onOver = x => over = n; g.Restart(false); played++; Hud.drawn = new();
                for (float t = 0; t < cap && (over < 0 || n < over + 240); t += DT)
                {
                    if (own) g.Plays(who, run, t); g.Sim(DT); if (++n % EVERY != 0) continue; Hud.drawn.Clear(); Gfx.Begin(); draw.Invoke(g, null); Hud.Draw(null); var d = Hud.drawn.Where(q => q.a > .3f && q.r.height > 5).ToList(); string where = $"{who} run {run} seed {seed} at {t:0.0} s";
                    for (int i = 0; i < d.Count; i++)
                    {
                        var p = d[i]; if (p.r.xMin < -3 || p.r.xMax > 415) Note($"{Plain(p.s)} is cut by the edge", played, where, Mathf.Max(-p.r.xMin, p.r.xMax - 412)); var tab = new Rect(360, Hud.H * .62f - 30, 52, 60); if (over < 0 && p.r.Overlaps(tab)) Note($"{Plain(p.s)} is under the Skip tab", played, where, 1);
                        for (int j = i + 1; j < d.Count; j++) { var q = d[j]; float w = Mathf.Min(p.r.xMax, q.r.xMax) - Mathf.Max(p.r.xMin, q.r.xMin), h = Mathf.Min(p.r.yMax, q.r.yMax) - Mathf.Max(p.r.yMin, q.r.yMin); if (w <= 2 || h <= 2) continue; float part = w * h / Mathf.Min(p.r.width * p.r.height, q.r.width * q.r.height); if (part > .08f) Note($"{Plain(p.s)} | {Plain(q.s)}", played, $"{where} ({p.s} | {q.s}, {part * 100:0} %)", part); }
                    }
                }
            }
            Hud.drawn = null; Game.seedOverride = 0; Game.autoplay = false; Bridge.onOver = null; log($"WORDS {g.GetType().Name} {Hud.H:0} high, {played} runs: {(seen.Count == 0 ? "nothing lies on anything" : seen.Count + " findings")}"); foreach (var e in seen.OrderByDescending(e => e.Value.runs.Count).Take(int.Parse(G("top", "14")))) log($"WORDS   {e.Key}: in {e.Value.runs.Count} runs, {e.Value.frames * EVERY / 60f:0.0} s in all; worst {e.Value.first}");
        }
    }
}
