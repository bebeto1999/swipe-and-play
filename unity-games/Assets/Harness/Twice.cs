using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Editor only: the same seed and the same player must give the same run, whatever was played on this object before. `shot game=X twice=5 who=good,poor,random`:
    /// a run, the same run again straight after it, after a preview, after another player's whole run and after runs left half-way. The score of every
    /// second, the length and the end are compared. Fresh.cs looks at the state of a new run, this at what comes of it. Every game must pass both.
    /// </summary>
    public sealed class Twice : MonoBehaviour
    {
        const float DT = 1 / 60f; Game g; FieldInfo how;
        public void Go(Dictionary<string, string> a, Action<string> log)
        {
            string G(string k, string d) => a.TryGetValue(k, out var v) ? v : d; g = Game.I; g.StopAllCoroutines(); how = g.GetType().GetField("how", BindingFlags.NonPublic | BindingFlags.Instance); int seeds = int.Parse(G("twice", "5")); float cap = float.Parse(G("cap", "150")), wall = float.Parse(G("wall", "50")); var players = G("who", "good,poor,random").Split(','); var sw = System.Diagnostics.Stopwatch.StartNew(); int bad = 0, pairs = 0; bool early = false;
            foreach (var who in players) for (int s = 0; s < seeds; s++)
            {
                if (sw.Elapsed.TotalSeconds > wall) { early = true; break; } string other = players[(Array.IndexOf(players, who) + 1) % players.Length]; var first = Run(who, 31 + s * 7, s, cap);
                var before = new (string name, Action go)[] { ("itself", () => { }), ("a preview of 14 s", () => { Game.autoplay = false; Game.seedOverride = 7; g.Restart(true); for (float t = 0; t < 14; t += DT) g.Sim(DT); }), ($"a whole run of {other}", () => Run(other, 900 + s, s + 3, cap)), ("a run left at 9 s", () => Run(who, 700 + s, s + 5, 9)), ("a run left at 31 s", () => Run(who, 500 + s, s + 7, 31)) };
                foreach (var (name, go) in before)
                {
                    go(); var again = Run(who, 31 + s * 7, s, cap); pairs++; if (again.SequenceEqual(first)) continue; int k = 0; while (k < again.Count && k < first.Count && again[k] == first[k]) k++;
                    if (bad++ < 12) log($"TWICE {g.GetType().Name} {who} seed {31 + s * 7} after {name}: parts at second {k}, {(k < first.Count ? first[k] : "over")} before and {(k < again.Count ? again[k] : "over")} now; ends {first[^1]} / {again[^1]}");
                }
            }
            log($"TWICE {g.GetType().Name}: {bad} of {pairs} runs not the same{(early ? $" (stopped after {wall:0} s)" : "")}"); Game.seedOverride = 0; Game.autoplay = false; Bridge.onOver = null;
        }
        List<string> Run(string who, int seed, int run, float cap)
        {
            // the simulated sound clock runs on for ever: from the same place the song's rounding is the same too
            var any = BindingFlags.NonPublic | BindingFlags.Static; typeof(Snd).GetField("now", any).SetValue(null, 0d); typeof(Rig).GetField("t", any).SetValue(null, 0f); // and the camera shakes alike, or a tap lands elsewhere on the ground
            var last = (double[])typeof(Snd).GetField("last", any).GetValue(null); for (int i = 0; i < last.Length; i++) last[i] = -9;
            g.trying = null; Bridge.queue.Clear(); bool own = g.Plays(who, run, -1); Game.autoplay = !own; Game.seedOverride = seed; UnityEngine.Random.InitState(run); int said = -1; Bridge.onOver = x => said = x; g.Restart(false); var o = new List<string>(); int n = 0;
            for (float t = 0; t < cap && said < 0; t += DT) { if (own) g.Plays(who, run, t); g.Sim(DT); if (++n % 60 == 0) o.Add(g.Score.ToString()); } o.Add($"{n} frames, {g.Score}, {how?.GetValue(g)}"); return o;
        }
    }
}
