using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A hand with a brush, for the preview and the checks. The careful one imagines a few strokes before it makes one, and misses a little, as people do; the hasty one goes for the thickest heap at full speed;
    /// the novice sweeps at one speed towards the trough of what lies under the brush. "gentle", "firm" and "quick" are careful hands that know only one speed. The learned one plans nothing: it has only understood the three speeds (as "show" it is the pale hand of tray 1: one plain stroke for the pepper that lies free; once something is home, a gentle one for saffron and a firm one for the pepper under it), looks for a way that is free of other kinds, and flicks or strokes gently where there is none.
    /// </summary>
    public sealed class SpiceSweeper
    {
        readonly string who; readonly Rng dice; readonly List<(Vector2 a, Vector2 b, float v, float worth)> seen = new(); Vector2 from, to, at; float pace, wait; int stage, tray = -1; bool Plans => who is "careful" or "gentle" or "firm" or "quick";
        public int strokes; /** <summary>"show": how many strokes this lesson has.</summary> */ public int lesson; public string kinds = ""; public SpiceSweeper(string who, int seed) { this.who = who; dice = new Rng(seed); }
        public Vector2? Next(SpiceRules r, float dt)
        {
            if (r.over || r.rest > 0) { stage = 0; wait = .5f; seen.Clear(); return null; } if (r.tray != tray) { tray = r.tray; stage = 0; wait = Plans ? .7f : .4f; seen.Clear(); }
            if (lesson == 0) lesson = r.trayRight == 0 ? 1 : 2; if (who == "show" && stage == 0 && strokes >= lesson) return null;
            if (stage == 0)
            {
                wait -= dt; if (Plans) { int n = 6; for (int i = 0; i < n && seen.Count < 100; i++) Imagine(r); } if (wait > 0) return null; if (Plans) { if (seen.Count < 80) return null; var best = seen[0]; foreach (var s in seen) if (s.worth > best.worth) best = s; from = best.a; to = best.b; pace = best.v; } else if (who == "learned") Know(r); else if (who == "show") Know(r, lesson == 2 && strokes == 0 ? SpiceRules.Kind.Saffron : SpiceRules.Kind.Pepper); else Rush(r);
                seen.Clear(); if (r.grains.Count == 0) return null; float off = who == "show" ? 0 : who == "hasty" ? .30f : who == "novice" ? .28f : .10f; from += dice.Disc() * off * 1.4f; to += dice.Disc() * off * 1.4f; if (who != "show") pace *= 1 + .10f * dice.G(); at = from; stage = 1; strokes++; return from;
            }
            at = Vector2.MoveTowards(at, to, pace * dt); if ((at - to).sqrMagnitude > .0001f) return at; stage = 0; wait = who switch { "hasty" => .10f, _ => .45f }; return null;
        }
        /// <summary>One stroke that could be made, tried out in the head.</summary>
        void Imagine(SpiceRules r)
        {
            if (r.grains.Count == 0) { seen.Add(default); return; } var (a, b, v) = Stroke(r); var c = new SpiceRules(r); int right = c.trayRight, wrong = c.trayWrong; float far = Far(c), t = 0; var p = a; const float D = 1 / 40f; c.Step(D, a); while ((p - b).sqrMagnitude > .0001f && t < 3) { p = Vector2.MoveTowards(p, b, v * D); c.Step(D, p); t += D; } for (int i = 0; i < 26 && c.rest <= 0; i++) c.Step(D, null);
            seen.Add((a, b, v, (c.trayRight - right) * 1.2f - (c.trayWrong - wrong) * 40 + (far - Far(c)) * .45f - (t + .4f) * 1.2f));
        }
        static float Far(SpiceRules r) { float s = 0; foreach (var g in r.grains) { int k = r.Side(g.k); s += (k < 2 ? SpiceRules.W : SpiceRules.H) - Vector2.Dot(g.p, SpiceRules.OUT[k]); } return s; }
        (Vector2, Vector2, float) Stroke(SpiceRules r)
        {
            var g = r.grains[dice.I(r.grains.Count)]; int side = r.Side(g.k); var o = SpiceRules.OUT[side]; var x = new Vector2(o.y, -o.x); float half = side < 2 ? SpiceRules.W : SpiceRules.H, room = half - Vector2.Dot(g.p, o); string how = who == "careful" ? g.k == SpiceRules.Kind.Saffron && dice.Chance(.8f) ? "gentle" : dice.Chance(.45f) ? "quick" : "firm" : who;
            float v = how switch { "gentle" => 3.0f, "quick" => dice.R(13, 18), _ => dice.R(7, 10) }; var a = g.p - o * dice.R(.1f, 1.2f) + x * dice.R(-.5f, .5f); float len = dice.Chance(.55f) ? room + .4f : dice.R(1.2f, room); var b = g.p + o * len + x * dice.R(-1, 1) * Mathf.Min(1.4f, len * .4f);
            // back: away from the wrong trough, or a heap to a better place
            if (dice.Chance(.15f)) b = a + (Vector2)(o * dice.R(.5f, 2) + x * dice.R(-2.5f, 2.5f)); return (a, b, v);
        }
        /// <summary>What a person can see: a lane from a grain to its trough, and who else lies in it.</summary>
        void Know(SpiceRules r, SpiceRules.Kind? only = null)
        {
            if (r.grains.Count == 0) return; float best = -1e9f; for (int i = 0; i < (only == null ? 24 : 120); i++)
            {
                var g = r.grains[dice.I(r.grains.Count)]; if (g.home || g.air > 0 || only != null && g.k != only) continue; int side = r.Side(g.k); var o = SpiceRules.OUT[side]; var x = new Vector2(o.y, -o.x); float room = (side < 2 ? SpiceRules.W : SpiceRules.H) - Vector2.Dot(g.p, o); int own = 0, near = 0, other = 0; float last = 0;
                foreach (var q in r.grains) { var e = q.p - g.p; float y = Vector2.Dot(e, o), s = Mathf.Abs(Vector2.Dot(e, x)); if (y < -.9f || s > SpiceRules.B + .1f) continue; if (q.k == g.k) { own++; if (y < 1.3f) { near++; last = Mathf.Max(last, y); } } else other++; }
                foreach (var (p, m) in r.stones) { var e = p - g.p; if (Vector2.Dot(e, o) > 0 && Mathf.Abs(Vector2.Dot(e, x)) < m + .4f) other += 3; }
                Vector2 a = g.p - o * .8f, b = g.p + o * (room + .5f); float v = 9, worth = own - other * 6; if (g.k == SpiceRules.Kind.Saffron) { v = 3; worth = own * 2 - room * .3f; } else if (g.k == SpiceRules.Kind.Pepper && other > 0) { v = 15; b = g.p + o * (last + .5f); worth = near - other * .4f; }
                if (worth > best) { best = worth; from = a; to = b; pace = v; }
            }
            if (best > -4 || only != null) return;
            // no way is free: a heap is drawn aside, away from the wrong trough
            { var g = r.grains[dice.I(r.grains.Count)]; var o = SpiceRules.OUT[r.Side(g.k)]; var x = new Vector2(o.y, -o.x) * (dice.Chance(.5f) ? 1 : -1); from = g.p - x * .6f; to = g.p + x * 1.6f + o * .8f; pace = 8; }
        }
        void Rush(SpiceRules r)
        {
            if (r.grains.Count == 0) return; float best = -99; for (int i = 0; i < (who == "hasty" ? 10 : 5); i++) { var g = r.grains[dice.I(r.grains.Count)]; int near = 0; foreach (var o in r.grains) if ((o.p - g.p).sqrMagnitude < 1.2f) near += o.k == g.k ? 2 : 1; if (near <= best) continue; best = near; var go = SpiceRules.OUT[r.Side(g.k)]; float room = (Mathf.Abs(go.x) > 0 ? SpiceRules.W : SpiceRules.H) - Vector2.Dot(g.p, go); from = g.p - go * .7f; to = g.p + go * (room + .5f); pace = who == "hasty" ? 16 : 8; }
        }
    }
}
