#if UNITY_EDITOR
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated players with a finger on the glass, and small measurements.</summary>
    public sealed partial class ColourMatch
    {
        Rng who1; float nextT, strokeT; bool holds; Vector2 pa, pb; int blind;
        public override bool Plays(string who, int run, float t)
        {
            // how long it thinks per splash, how many steps it looks ahead, how often it does something else, whether it cares for the wish
            (float think, int deep, float slip, bool wishes) m = who switch { "good" => (.55f, 9, 0, true), "human" => (1.0f, 2, .08f, true), "novice" => (1.7f, 1, .22f, false), "poor" => (2.6f, 1, .45f, false), "random" or "scrub" or "same" or "idle" => (.12f, 0, 1, false), _ => (0, -1, 0, false) };
            if (m.deep < 0) return false; if (t < 0) { who1 = new Rng(900 + run); nextT = .6f; holds = false; blind = 0; return true; } if (Over || who == "idle") return true;
            if (holds) { float u = (t - strokeT) / .16f; var p = Vector2.Lerp(pa, pb, Mathf.Min(1, u)); Send(Bridge.Ev.Move, p.x, p.y); if (u >= 1) { Send(Bridge.Ev.Up, p.x, p.y); holds = false; nextT = t + m.think * who1.R(.6f, 1.5f); } return true; }
            if (t < nextT || phase != Phase.Play) { if (phase != Phase.Play) nextT = t + m.think * who1.R(.5f, 1.2f); return true; }
            if (who == "scrub") { pa = new Vector2(30, Hud.H - centre.y + Mathf.Sin(blind++) * 150); pb = new Vector2(330, pa.y + 60); } else if (who == "same") { pa = new Vector2(100 + run % 4 * 45, Hud.H - centre.y); pb = pa + new Vector2[] { new(60, 0), new(0, 60), new(-60, 0), new(0, -60) }[run / 4 % 4]; }
            else
            {
                var list = new List<(int s, int t)>(); for (int i = 0; i < col.Length; i++) if (on[i]) for (int d = 0; d < 4; d++) { int q = At(i % W + DX[d], i / W + DY[d]); if (q >= 0 && on[q] && col[q] != col[i]) list.Add((i, q)); } if (list.Count == 0) return true;
                (int f, int to) = list[who1.I(list.Count)]; if (!who1.Chance(m.slip)) { var b = Search(col, Mathf.Min(m.deep, splashes), m.deep > 3 ? 40 : 6, m.wishes && who1.Chance(m.deep > 3 ? 1 : .6f) ? wish : -1); if (b.from >= 0) { f = b.from; to = b.to; int s0 = f; Flood(col, to, tmp); int e = Entry(f, tmp.ToArray()); to = e; for (int d = 0; d < 4; d++) { int o = At(e % W + DX[d], e / W + DY[d]); if (o >= 0 && col[o] == col[f] && Same(o, f)) { f = o; break; } } } } pa = Glass(f); pb = Glass(to); pa += (pa - pb) * who1.R(-.2f, .25f); pb += (pb - Glass(f)) * who1.R(-.2f, .45f);
            }
            Send(Bridge.Ev.Down, pa.x, pa.y); holds = true; strokeT = t; return true;
        }
        /// <summary>`check=Bodies`: how many splashes does each monster really need, how many does it get, and how often do random splashes do it?</summary>
        public void Bodies(System.Action<string> log)
        {
            autoplay = false; seedOverride = 5; Restart(false); for (int n = 0; n < 18; n++)
            {
                level = n; int fewer = 0, never = 0, luck = 0, greedy = 0, wishOk = 0, patches = 0, all = 0, bad = 0; const int M = 40; for (int k = 0; k < M; k++)
                {
                    tries = 0; New(); all += need + spare; patches += Patches(col); var start = (int[])col.Clone(); foreach (var (f, t) in plan) { if (!Beside(f, t)) { bad++; break; } int c = col[f]; Flood(col, t, bag); foreach (int q in bag) col[q] = c; } if (Distinct(col) != 1) bad++; col = (int[])start.Clone();
                    var b = Search(start, need, 160, -1); if (b.steps > need) never++; else if (b.steps < need) fewer++; if (Search(start, need + spare, 160, wish).steps <= need + spare) wishOk++;
                    for (int go = 0; go < 20; go++) { col = (int[])start.Clone(); for (int i = 0; i < need + spare && Distinct(col) > 1; i++) { int s, t, guard = 0; do { s = rng.I(col.Length); t = At(s % W + DX[guard % 4], s / W + DY[guard % 4]); guard++; } while (!(t >= 0 && on[s] && on[t] && col[s] != col[t]) && guard < 900); if (guard >= 900) break; int c = col[s]; Flood(col, t, bag); foreach (int q in bag) col[q] = c; } if (Distinct(col) == 1) luck++; }
                    col = (int[])start.Clone(); for (int i = 0; i < need + spare && Distinct(col) > 1; i++) { var m = Search(col, 1, 1, -1); int c = col[m.from]; Flood(col, m.to, bag); foreach (int q in bag) col[q] = c; } if (Distinct(col) == 1) greedy++; col = start;
                }
                log($"BODIES {n + 1}: {W}x{H}, patches {patches / (float)M:0.0}, planned {need}, given {need + spare}; plan broken {bad}, needs fewer {fewer}/{M}, not found in time {never}, in the wished colour {wishOk}, one step ahead does it {greedy}, random splashes {luck * 100f / M / 20:0}%");
            }
            seedOverride = 0;
        }
        /// <summary>`check=Quick`: does a stroke count however its events are spread over the frames, with either finger, and before the monster stands still?</summary>
        public void Quick(System.Action<string> log)
        {
            autoplay = false; string[] name = { "over six frames", "down, move and up in one frame", "down and up in one frame", "with the second finger while the first still lies there", "a short flick of half a cell", "a long flick right across the body", "down before it stands still", "there and back again" }; for (int way = 0; way < name.Length; way++)
            {
                int right = 0, spent = 0; const int M = 40; for (int k = 0; k < M; k++)
                {
                    seedOverride = 100 + k; Restart(false); level = 6; New(); if (way == 6) Sim(1 / 60f); else for (int i = 0; i < 40; i++) Sim(1 / 60f); var (f, t) = plan[0]; Flood(col, t, tmp); var into = tmp.ToArray(); int e = Entry(f, into), o = f; for (int d = 0; d < 4; d++) { int q = At(e % W + DX[d], e / W + DY[d]); if (q >= 0 && col[q] == col[f] && Same(q, f)) { o = q; break; } } Vector2 a = Glass(o), b = Glass(e), v = b - a; int was = splashes, c = col[f]; int[] g = (int[])col.Clone();
                    if (way == 0) { Send(Bridge.Ev.Down, a.x, a.y); for (int i = 1; i <= 6; i++) { Sim(1 / 60f); var p = a + v * i / 6; Send(Bridge.Ev.Move, p.x, p.y); } Send(Bridge.Ev.Up, b.x, b.y); } else if (way == 1) { Send(Bridge.Ev.Down, a.x, a.y); Send(Bridge.Ev.Move, b.x, b.y); Send(Bridge.Ev.Up, b.x, b.y); } else if (way == 2) { Send(Bridge.Ev.Down, a.x, a.y); Send(Bridge.Ev.Up, b.x, b.y); }
                    else if (way == 3) { Send(Bridge.Ev.Down, 20, 20); Sim(1 / 60f); Send(Bridge.Ev.Down2, a.x, a.y); Sim(1 / 60f); Send(Bridge.Ev.Move2, b.x, b.y); Sim(1 / 60f); Send(Bridge.Ev.Up, 20, 20); Sim(1 / 60f); Send(Bridge.Ev.Up2, b.x, b.y); } else if (way == 4) { b = a + v * .5f; Send(Bridge.Ev.Down, a.x, a.y); Send(Bridge.Ev.Up, b.x, b.y); } else if (way == 5) { b = a + v * 5; Send(Bridge.Ev.Down, a.x, a.y); Sim(1 / 60f); Sim(1 / 60f); Send(Bridge.Ev.Move, b.x, b.y); Send(Bridge.Ev.Up, b.x, b.y); }
                    else if (way == 6) { Send(Bridge.Ev.Down, a.x, a.y); for (int i = 0; i < 40; i++) Sim(1 / 60f); Send(Bridge.Ev.Move, b.x, b.y); Sim(1 / 60f); Send(Bridge.Ev.Up, b.x, b.y); } else { Send(Bridge.Ev.Down, a.x, a.y); for (int i = 0; i < 20; i++) Sim(1 / 60f); Send(Bridge.Ev.Move, b.x, b.y); Sim(1 / 60f); Send(Bridge.Ev.Move, a.x, a.y); Sim(1 / 60f); Send(Bridge.Ev.Up, a.x, a.y); }
                    Sim(1 / 60f); if (splashes == was - 1) spent++; bool ok = true; foreach (int q in into) if (col[q] != c) ok = false; for (int q = 0; q < g.Length; q++) if (!into.Contains(q) && col[q] != g[q]) ok = false; if (ok && splashes == was - 1) right++;
                }
                log($"QUICK {name[way]}: {spent} of {M} splash, {right} just the one meant");
            }
            seedOverride = 0;
        }
    }
}
#endif
