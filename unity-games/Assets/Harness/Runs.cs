using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Editor only: plays many whole runs without pictures and says how they ended. `shot game=ChopHop sim=40 who=demo,mash,idle`:
    /// demo plays well, clumsy hesitates, mash hammers the glass, steady keeps one rhythm (or one direction), hop (Chop Hop) only taps
    /// once the knife is stuck, novice also when it falls low, now and then too late; idle never touches it.
    /// </summary>
    public sealed class Runs : MonoBehaviour
    {
        float DT = 1 / 60f;
        public void Go(Dictionary<string, string> a, Action<string> log)
        {
            string G(string k, string d) => a.TryGetValue(k, out var v) ? v : d; int runs = int.Parse(G("sim", "20")); float cap = float.Parse(G("cap", "300")), wall = float.Parse(G("wall", "14")); DT = 1f / float.Parse(G("hz", "60")); var g = Game.I; g.StopAllCoroutines();
            var stage = g.GetType().GetField("level", BindingFlags.NonPublic | BindingFlags.Instance) ?? g.GetType().GetField("race", BindingFlags.NonPublic | BindingFlags.Instance) ?? g.GetType().GetField("world", BindingFlags.NonPublic | BindingFlags.Instance) ?? g.GetType().GetField("leg", BindingFlags.NonPublic | BindingFlags.Instance);
            var knife = g.GetType().GetField("k", BindingFlags.NonPublic | BindingFlags.Instance); var how = g.GetType().GetField("how", BindingFlags.NonPublic | BindingFlags.Instance);
            foreach (var who in G("who", "demo,mash,idle").Split(','))
            {
                var lens = new List<float>(); var scores = new List<int>(); var stages = new List<int>(); var ends = new List<string>(); var best = new Dictionary<string, List<int>>(); int open = 0, twice = 0, wrong = 0, played = 0; var sw = System.Diagnostics.Stopwatch.StartNew();
                for (int run = 0; run < runs && sw.Elapsed.TotalSeconds < wall; run++)
                {
                    g.trying = null; bool own = g.Plays(who, run, -1); var rep = g.GetType().GetField("stroke"); rep?.SetValue(null, who == "repeat" ? run : -1); played++; Game.seedOverride = 11 + run * 7; bool bot = who is "demo" or "clumsy" or "slip" or "repeat" or "late" or "early" or "near" || who == "novice" && knife == null; if (own) bot = false; Game.autoplay = bot; Game.slips = who == "slip" ? .5f : 0; Game.clumsy = who is "clumsy" or "slip" ? 1 : bot && who == "novice" ? 2 : 0; string hand = g.Hand; float h0 = .12f + .07f * (run % 8), g0 = .15f + .22f * (run / 8 % 6); int swipe = -1; Vector2 sa = default, sb = default, sc = default; var r = new Rng(991 + run * 13); UnityEngine.Random.InitState(run); Bridge.queue.Clear();
                    int overs = 0, said = -1; float at = -1; Bridge.onOver = s => { overs++; said = s; }; g.Restart(false); float next = 0, t = 0, beat = who == "steady" ? .2f + .05f * (run % 13) : 0; bool down = false; Vector2 p = default;
                    for (; t < cap && (at < 0 || t < at + 6); t += DT)
                    {
                        if (own) g.Plays(who, run, t);
                        else if (hand != "drag")
                        {
                            bool mad = who == "mash"; if (!mad && who != "steady") { }
                            else if (hand == "swipe")
                            {
                                // whole strokes: up from anywhere low, over 0.1 to 0.4 s, with some bow; steady repeats one stroke at one beat
                                if (swipe < 0 && t >= next) { var q = mad ? r : new Rng(77 + run); sa = new Vector2(q.R(120, 290), q.R(120, 260)); sb = sa + new Vector2(q.R(-110, 110), q.R(90, 380)); sc = new Vector2(q.R(-60, 60), 0); swipe = 0; Send(Bridge.Ev.Down, sa); }
                                if (swipe >= 0) { swipe++; float w = swipe / 14f; p = Vector2.Lerp(sa, sb, w) + sc * (4 * w * (1 - w)); Send(Bridge.Ev.Move, p); if (swipe >= 14) { Send(Bridge.Ev.Up, p); swipe = -1; next = t + (mad ? r.R(.03f, .3f) : .4f + .15f * (run % 10)); } }
                            }
                            else if (hand == "tap") { if (t >= next) { next = t + (mad ? r.R(.05f, .22f) : .3f + .09f * (run % 14)); Send(Bridge.Ev.Down, p); Send(Bridge.Ev.Up, p); } }
                            else if (t >= next) { down = !down; Send(down ? Bridge.Ev.Down : Bridge.Ev.Up, new Vector2(200, 300)); next = t + (mad ? r.R(.05f, .45f) : down ? h0 : g0); }
                        }
                        else if (who == "mash" && t >= next)
                        {
                            next = t + r.R(.04f, .13f); if (!down) { p = new Vector2(r.R(60, 350), r.R(120, 500)); down = true; Send(Bridge.Ev.Down, p); }
                            else if (r.Chance(.45f)) { down = false; Send(Bridge.Ev.Up, p); } else { p += new Vector2(r.R(-130, 130), r.R(-130, 130)); Send(Bridge.Ev.Move, p); }
                        }
                        if (!own && hand == "drag" && who == "steady" && t >= next) { next = t + beat; if (down) Send(Bridge.Ev.Up, p); p = new Vector2(200, 300); Send(Bridge.Ev.Down, p); p += new Vector2(run % 2 == 0 ? 60 : -60, run % 3 * 20); Send(Bridge.Ev.Move, p); down = true; }
                        if (knife != null && who is "hop" or "novice" && t >= next && knife != null)
                        {
                            var k = knife.GetValue(g); bool stuck = (bool)knife.FieldType.GetField("stuck").GetValue(k); var kp = (Vector2)knife.FieldType.GetField("p").GetValue(k); var kv = (Vector2)knife.FieldType.GetField("v").GetValue(k);
                            if (stuck && r.Chance(DT * 4) || who == "novice" && !stuck && kv.y < -2 && kp.y < 4 && r.Chance(DT * 6)) { next = t + .2f; Send(Bridge.Ev.Down, new Vector2(200, 300)); Send(Bridge.Ev.Up, new Vector2(200, 300)); }
                        }
                        g.Sim(DT); if (overs > 0 && at < 0) at = t;
                    }
                    if (at < 0) open++; else { lens.Add(at); if (how != null) ends.Add((string)how.GetValue(g)); string nm = own ? g.trying : who == "repeat" ? (string)g.GetType().GetField("strokeName")?.GetValue(null) : null; if (nm != null) { if (!best.ContainsKey(nm)) best[nm] = new List<int>(); best[nm].Add(said); } scores.Add(said); if (said != g.Score) wrong++; } if (overs > 1) twice++; stages.Add(Convert.ToInt32(stage.GetValue(g)) + 1);
                }
                lens.Sort(); scores.Sort(); string Q(List<float> l) => l.Count == 0 ? "-" : $"{l[0]:0} / {l[l.Count / 2]:0} / {l[l.Count - 1]:0} s"; string S(List<int> l) => l.Count == 0 ? "-" : $"{l[0]} / {l[l.Count / 2]} / {l[l.Count - 1]}";
                log($"RUNS {G("game", "")} {who,-6} {played} runs: {lens.Count} ended, {open} still going after {cap:0} s; length {Q(lens)}; score {S(scores)}; stage mean {stages.Average():0.0}, best {stages.Max()}; over sent twice {twice}, wrong score {wrong}{(ends.Count > 0 ? "; " + string.Join(", ", ends.GroupBy(e => e).Select(e => $"{e.Key} {e.Count()}")) : "")}"); foreach (var e in best.OrderByDescending(x => x.Value.Average()).Take(8)) log($"RUNS   {who} {e.Key}: {e.Value.Count} runs, score {e.Value.Average():0} on average, best {e.Value.Max()}");
                g.GetType().GetField("stroke")?.SetValue(null, -1);
            }
            Game.clumsy = Game.slips = 0; Bridge.onOver = null;
        }
        static void Send(Bridge.Ev e, Vector2 p) => Bridge.queue.Enqueue(new Bridge.Event { type = e, x = p.x, y = p.y });
    }
}
