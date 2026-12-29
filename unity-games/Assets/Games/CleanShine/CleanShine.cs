using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>A tool above the thumb rubs the dirt off, a cloth makes it shine; one bucket is the whole run. The rules are in ShineRules, what it looks and sounds like in CleanShine.Look.</summary>
    public sealed partial class CleanShine : Game
    {
        ShineRules R; int level; System.Random dice; float think; /* what this player has done since the page was opened */ static bool rubbed; static readonly bool[] knows = new bool[4];
        /// <summary>The finger that holds the tool: which, where it is, how long it has lain still.</summary>
        int owner; Vector2 at; float quiet; public const float ABOVE = 50; readonly List<Vector2> way = new(); int go, aim = -1, seen;
        public override string Hand => "drag"; protected override bool WaitsBack => false; protected override float OverDelay => 3.2f; protected override void Halted() { owner = 0; System.Array.Clear(on, 0, on.Length); R.Up(); }
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 5 : 1 + rng.I(1 << 30); R = new ShineRules((uint)seed, Map); dice = new System.Random(seed); owner = 0; System.Array.Clear(on, 0, on.Length); System.Array.Clear(over, 0, over.Length); System.Array.Clear(late, 0, late.Length); System.Array.Clear(pos, 0, pos.Length); at = mark = new Vector2(206, Hud.H * .6f); quiet = 0; think = preview ? .35f : .9f; way.Clear(); go = 0; aim = -1; if (preview) Half(); LookBegin();
        }
        /// <summary>The preview begins in the middle: the cabin shines, the rest is mud.</summary>
        void Half() { for (int guard = 0; guard < 4000 && R.state[0] < 2; guard++) { R.Take(R.Need(0)); if (!R.down) R.Down(90, 50); var p = new Vector2(115 + 75 * Mathf.Sin(guard * .31f), 50 + 36 * Mathf.Sin(guard * .047f)); R.Step(1 / 60.0, p.x, p.y); } R.Up(); R.Take(0); R.water = ShineRules.BUCKET; R.events.Clear(); }
        void Pick(int k) { if (k == R.tool || R.over) return; if (!Bot) knows[k] = true; R.Take(k); }
        /// <summary>Every finger on the glass: where it is, whether it has come over the thing yet (one that begins on a tool or on the floor comes when it slides up), and whether it came after the last thing was done.</summary>
        readonly bool[] on = new bool[10], over = new bool[10], late = new bool[10]; readonly Vector2[] pos = new Vector2[10]; Vector2 mark; bool Field(Vector2 p) => p.y <= Tools0 && p.y >= Hud.Top + 30;
        void Down(int id, Vector2 p) { on[id] = true; over[id] = false; pos[id] = p; int k = Tile(p); if (k >= 0) Pick(k); else if (Field(p)) Come(id); }
        void Come(int id) { over[id] = true; late[id] = R.wait > 0; if (owner == 0 || owner == id || quiet >= .5f) Hold(id); }
        void Hold(int id) { if (owner != 0) R.Up(); owner = id; at = mark = pos[id]; quiet = 0; var f = ToThing(Tip(at)); R.Down(f.x, f.y); }
        void Move(int id, Vector2 p)
        {
            if (!on[id]) return; var was = pos[id]; pos[id] = p; if (owner == id) { if ((p - mark).magnitude > 4) { quiet = 0; mark = p; } at = p; } else if (!over[id]) { if (Field(p)) Come(id); } else if (quiet >= .5f && (p - was).magnitude > 2) Hold(id); /* the first only lies there */
        }
        /// <summary>The finger lifts; if the other one is still over the thing, it goes on: a change of thumbs.</summary>
        void Up(int id) { on[id] = false; if (owner != id) return; owner = 0; R.Up(); Other(); } void Other() { for (int o = 1; o < 3 && owner == 0; o++) if (on[o] && over[o]) { Hold(o); quiet = 9; } }
        /// <summary>The next thing stands: a finger that still lies there from the last one lets go, or it would spend water unasked; one that came in between holds the tool.</summary>
        void Next() { for (int i = 1; i < 3; i++) { if (over[i] && !late[i]) on[i] = false; late[i] = false; } if (owner != 0 && !on[owner]) { owner = 0; R.Up(); } Other(); }
        /// <summary>Goes over the part it wants in lanes, as a hand does.</summary>
        void Demo(float dt)
        {
            if (R.wait > 0) { if (owner != 0) Up(9); aim = -1; think = .3f; return; } if (aim >= 0 && R.state[aim] != seen) { aim = -1; way.Clear(); } if (think > 0) { think -= dt; if (owner != 0) Up(9); return; }
            if (way.Count == 0 || go >= way.Count)
            {
                var here = ToThing(Tip(at)); float best = 1e9f; aim = -1; for (int p = 0; p < R.parts; p++) { if (R.state[p] > 1) continue; Bounds2(p, 0, out var a, out var b); float d = ((a + b) / 2 - here).magnitude + (R.Need(p) == R.tool ? 0 : 1000); if (d < best) { best = d; aim = p; } } if (aim < 0) return; seen = R.state[aim]; if (R.Need(aim) != R.tool) { Pick(clumsy > 0 && dice.NextDouble() < .1 * clumsy ? dice.Next(4) : R.Need(aim)); think = preview ? .3f : .5f + .3f * clumsy; way.Clear(); return; }
                if (!Bounds2(aim, .25f, out var lo, out var hi)) Bounds2(aim, .02f, out lo, out hi); way.Clear(); go = 0; var size = hi - lo; bool flat = size.x >= size.y; int lanes = Mathf.Max(1, Mathf.CeilToInt((flat ? size.y : size.x) / 34)); for (int i = 0; i < lanes; i++) { float m = (flat ? lo.y : lo.x) + (i + .5f) * (flat ? size.y : size.x) / lanes, a = (flat ? lo.x : lo.y) + 6, b = (flat ? hi.x : hi.y) - 6; if (b < a + 12) { a = (a + b) / 2 - 8; b = a + 16; } if (i % 2 == 1) (a, b) = (b, a); float J() => (float)(dice.NextDouble() - .5) * 8 * (1 + 2 * clumsy); way.Add(flat ? new Vector2(a + J(), m + J()) : new Vector2(m + J(), a + J())); way.Add(flat ? new Vector2(b + J(), m + J()) : new Vector2(m + J(), b + J())); }
            }
            var to = FromThing(way[go]) + new Vector2(0, ABOVE); if (owner == 0) { Down(9, to); if (owner == 0) Hold(9); go++; return; } var n = Vector2.MoveTowards(at, to, (preview ? 440 : 400) * dt); Move(9, n); if ((n - to).magnitude < 1) go++;
        }
        /// <summary>The smallest frame round what a part still has of its coat.</summary>
        bool Bounds2(int p, float more, out Vector2 lo, out Vector2 hi) { lo = Vector2.one * 999; hi = -lo; for (int i = 0; i < R.part.Length; i++) if (R.part[i] == p && R.coat[i] >= more) { var q = new Vector2(i % ShineRules.CW * 4 + 2, i / ShineRules.CW * 4 + 2); lo = Vector2.Min(lo, q); hi = Vector2.Max(hi, q); } if (hi.x >= 0) return true; lo = hi = new Vector2(150, 100); return false; }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0) Demo(dt); }
            else foreach (var e in touches) { bool two = e.type >= Bridge.Ev.Down2; int id = two ? 2 : 1; var p = new Vector2(e.x, Hud.H - e.y); switch (two ? e.type - 10 : e.type) { case Bridge.Ev.Down: Down(id, p); break; case Bridge.Ev.Move: Move(id, p); break; default: Up(id); break; } }
            quiet += dt; if (dt > 0) { var f = ToThing(Tip(at)); int old = R.number; R.Step(dt, f.x, f.y); if (R.number != old) Next(); if (!Bot && owner != 0 && R.sum >= 3) rubbed = true; } if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.number; if (!R.over) return; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
