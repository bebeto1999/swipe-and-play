#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;

namespace Sap
{
    /// <summary>The old shop's rules and these, step by step with the same input. The old side comes from `npx vite-node unity-games/tools/port-pizza.ts -- Out/port/pizza.bin`; every number of the state is compared after every frame. Daemon: `call m=Sap.PizzaPort,Sap.PizzaRush:Go`.</summary>
    public static class PizzaPort
    {
        static readonly string[] What = { "x", "z", "facing", "hands' wait", "tray", "helper x", "helper z", "helper facing", "helper's tray", "ovens", "baking", "counter", "window", "cash", "bought", "paid", "served", "lost", "piles", "tables", "queue", "guests", "their x", "their z", "their state", "their clocks", "their pizzas", "cars", "cars' z", "cars' clocks", "over", "stars" };
        static double Sum<T>(IReadOnlyList<T> l, Func<T, double> f) { double n = 0; for (int i = 0; i < l.Count; i++) n += f(l[i]) * (i + 1); return n; }
        public static void Go() { var tray = PizzaRules.UNLOCKS[2]; double now = tray.x; tray.x = -2.2; try { Compare(); } finally { tray.x = now; } } /* the one place that has moved since */
        static void Compare()
        {
            void Log(string s) => File.AppendAllText("daemon/out.txt", s + "\n"); var raw = File.ReadAllBytes("Out/port/pizza.bin"); var v = new double[raw.Length / 8]; Buffer.BlockCopy(raw, 0, v, 0, raw.Length); int at = 0, runs = (int)v[at++], broken = 0; long frames = 0; double all = 0;
            for (int q = 0; q < runs; q++)
            {
                int day = (int)v[at++], cash = (int)v[at++], next = (int)v[at++], seed = (int)v[at++], n = (int)v[at++]; var s = new PizzaRules(day, cash, next, seed); int first = -1, which = 0; double worst = 0; for (int i = 0; i < n; i++, at += 35)
                {
                    // where the old chef was the preview's own, ours must want to walk the same way
                    s.Step(v[at], v[at + 1], v[at + 2]); s.events.Clear(); var m = s.me; var h = s.helper; double Ids(List<int> l) => Sum(l, k => k);
                    double[] now = { m.x, m.z, m.yaw, m.cd, Ids(m.stack), h.x, h.z, h.yaw, Ids(h.stack), Sum(s.ovens, o => Ids(o.stack)), Sum(s.ovens, o => o.t), Ids(s.counter), Ids(s.window), s.cash, s.next, s.paid, s.served, s.lost, Sum(s.piles, p => p.amt), Sum(s.tables, k => k), Ids(s.queue), s.cust.Count, Sum(s.cust, c => c.x), Sum(s.cust, c => c.z), Sum(s.cust, c => (int)c.state + 5 * c.want), Sum(s.cust, c => c.wait + c.eat), Sum(s.cust, c => Ids(c.got)), s.cars.Count, Sum(s.cars, c => c.z), Sum(s.cars, c => c.wait + c.got.Count + (c.leaving ? 7 : 0)), s.over ? 1 : 0, s.stars };
                    for (int k = 0; k < 32; k++) { double d = Math.Abs(now[k] - v[at + 3 + k]); if (k is 2 or 7) d = Math.Min(d, 360 - d); worst = Math.Max(worst, d); if (d > 1e-6 && first < 0) { first = i; which = k; } }
                }
                frames += n; all = Math.Max(all, worst); if (first >= 0) { broken++; Log($"PORT run {q} (day {day}): apart from frame {first} of {n} on, first in {What[which]}"); }
            }
            Log($"PORT {runs} days, {frames} frames: {runs - broken} alike to the end, the largest difference of any number {all:0.0e0}");
            // the preview's chef, alone: the same day played by both, only what comes out is compared
            { var s = new PizzaRules(3, 120, 6, 4242); while (!s.over) { s.AutoChef(out double x, out double z); s.Step(1 / 60.0, x, z); } Log($"PORT the preview's chef by himself: served {s.served}, lost {s.lost}, cash {s.cash}, bought {s.next}"); } { var s = new PizzaRules(1, 0, 0, 7919); while (!s.over) { s.AutoChef(out double x, out double z); s.Step(1 / 60.0, x, z); } Log($"PORT the chef on day 1: served {s.served}, lost {s.lost}, cash {s.cash}, bought {s.next}"); }
        }
    }
}
#endif
