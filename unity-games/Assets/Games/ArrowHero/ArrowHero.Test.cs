#if UNITY_EDITOR
using System.IO;
using UnityEngine;

namespace Sap
{
    public sealed partial class ArrowHero
    {
        /// <summary>
        /// `check=Port`: the old game's rules and these, step by step with the same input. The old side comes from `npx vite-node unity-games/tools/port-arrow.ts -- Out/port/arrow.bin`; every number of the state is compared after every frame.
        /// </summary>
        public void Port(System.Action<string> log)
        {
            var raw = File.ReadAllBytes("Out/port/arrow.bin"); var v = new double[raw.Length / 8]; System.Buffer.BlockCopy(raw, 0, v, 0, raw.Length); int at = 0, runs = (int)v[at++]; double all = 0; long frames = 0; int broken = 0; string[] what = { "x", "z", "hp", "max hp", "facing", "next shot", "safe", "state", "room", "beaten", "shots", "over", "won", "enemies", "their x", "their z", "their hp", "their clocks", "their moods", "arrows", "arrows' x", "arrows' z", "orbs", "orbs' place" };
            for (int q = 0; q < runs; q++)
            {
                int ci = (int)v[at++], rooms = (int)v[at++]; bool god = v[at++] > 0; int n = (int)v[at++]; var r = new ArrowRules(ci) { rooms = rooms }; double worst = 0; int first = -1, which = 0; for (int i = 0; i < n; i++, at += 28)
                {
                    if (god) r.hero.hp = r.hero.maxHp; if (v[at + 3] >= 0) r.Choose((int)v[at + 3]); r.Step(v[at], v[at + 1], v[at + 2]); r.events.Clear(); var h = r.hero; double fx = 0, fz = 0, fh = 0, ft = 0, fm = 0, ax = 0, az = 0, o = 0; for (int k = 0; k < r.foes.Count; k++) { var f = r.foes[k]; fx += f.x * (k + 1); fz += f.z * (k + 1); fh += f.hp; ft += f.modeT; fm += (int)f.mode * (k + 1); } for (int k = 0; k < r.arrows.Count; k++) { ax += r.arrows[k].x * (k + 1); az += r.arrows[k].z * (k + 1); } for (int k = 0; k < r.orbs.Count; k++) o += (r.orbs[k].x + 2 * r.orbs[k].z) * (k + 1);
                    double[] now = { h.x, h.z, h.hp, h.maxHp, h.face, h.cd, h.inv, (int)r.state, r.room, r.kills, r.shots, r.over ? 1 : 0, r.won ? 1 : 0, r.foes.Count, fx, fz, fh, ft, fm, r.arrows.Count, ax, az, r.orbs.Count, o }; for (int k = 0; k < 24; k++) { double d = System.Math.Abs(now[k] - v[at + 4 + k]); if (k == 4) d = System.Math.Min(d, 360 - d); if (d > worst) worst = d; if (d > 1e-6 && first < 0) { first = i; which = k; } }
                }
                frames += n; all = System.Math.Max(all, worst); if (first >= 0) { broken++; log($"PORT run {q} (chapter {ci + 1}): apart from frame {first} of {n} on, first in {what[which]}"); }
            }
            log($"PORT {runs} runs, {frames} frames: {runs - broken} alike to the end, the largest difference of any number {all:0.0e0}");
        }
    }
}
#endif
