#if UNITY_EDITOR
using System;
using System.Linq;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: players who follow what they see or read. `shot game=SnugPot check=AsDrawn`, `check=OnlyOut`.</summary>
    public sealed partial class SnugPot
    {
        void Force(int k, Form f) { NewPot(); level = 5; kind = k; wantH = f.h; h = firstH = H0; tall = false; for (int i = 0; i < N; i++) { float u = i / (N - 1f); want[i] = Along(f.r, u); r[i] = first[i] = 1.10f - .10f * u * u; fits[i] = Mathf.Abs(r[i] - want[i]) < TOL; onLine[i] = 0; bulge[i] = 0; } worked = false; potT = 0; showT = 0; Judge(0, true); }
        /// <summary>The width of the line drawn at a height above the wheel.</summary>
        float LineAt(float y) => Along(want, Mathf.Clamp01(y / LineH));
        void Tick() => Sim(1 / 60f);
        bool Drag(Vector2 from, Vector2 dir, float most, Func<bool> done)
        {
            var p = ToGlass(from); Send(Bridge.Ev.Down, p.x, p.y); Tick(); bool ok = false; for (float t = 0; t < most && showT <= 0 && !ended; t += 1 / 60f) { p += dir * (300 / 60f); Send(Bridge.Ev.Move, p.x, p.y); Tick(); if (done()) { ok = true; break; } } Send(Bridge.Ev.Up, p.x, p.y); Tick(); for (int i = 0; i < 12 && showT <= 0; i++) Tick(); return ok;
        }
        /// <summary>This player first makes the clay as wide as the line beside it, everywhere, and only then pulls it up.</summary>
        public void AsDrawn(Action<string> log)
        {
            autoplay = false; string[] names = { "cat", "giraffe", "octopus", "rabbit", "duck", "bear" };
            for (int k = 0; k < 6; k++)
            {
                seedOverride = 5; Restart(false); Tick(); Force(k, FORMS[k]); int wrong = 0; for (int i = 0; i < N; i++) { float y = h * i / (N - 1), seen = LineAt(y) - r[i], rule = want[i] - r[i]; if (seen * rule < 0 && Mathf.Abs(seen) > .02f && Mathf.Abs(rule) > .02f) wrong++; } int before = made, strokes = 0; float t0 = T;
                while (made == before && T - t0 < 20 && !ended) { float worst = .09f, at = 0; bool up = true; for (int i = 2; i < N - 1; i++) { float y = h * i / (N - 1), e = LineAt(y) - Along(r, y / h); if (Mathf.Abs(e) > Mathf.Abs(worst)) { worst = e; at = y; up = false; } } if (strokes > 14) up = true; strokes++; if (up) Drag(new Vector2(1.6f, h * .6f), Vector2.up, 1.5f, () => tall); else { float s = Mathf.Sign(worst); Drag(new Vector2(r[20] + .3f, at), new Vector2(s, 0), .8f, () => (LineAt(at) - Along(r, at / h)) * s < .02f); } if (fit >= .92f && showT > 0) break; }
                log($"DRAWN {names[k]}: line and rule point opposite ways on {wrong} of {N} rings at the start; {strokes} strokes, {T - t0:0.0} s, fit {fit:0.00}, {(good ? "SNUG" : "not finished")}");
            }
        }
        /// <summary>The first pot, by a player who only drags outwards.</summary>
        public void OnlyOut(Action<string> log)
        {
            autoplay = false; int ok = 0, n = 0; string s = ""; foreach (float len in new[] { .25f, .5f, .8f }) foreach (float a in new[] { .3f, .5f, .7f, .9f }) { seedOverride = 5; Restart(false); Tick(); int b = made; float t0 = T, best = 0; for (int i = 0; made == b && T - t0 < 13; i++) { Drag(new Vector2(r[20] + .3f, h * (i % 2 == 0 ? a : 1.1f - a)), Vector2.right, len, () => false); best = Mathf.Max(best, fit); } n++; if (good) ok++; s += $" {best:0.00}"; }
            log($"ONLYOUT first pot: {ok} of {n} players finish it; best fits{s}");
        }
    }
}
#endif
