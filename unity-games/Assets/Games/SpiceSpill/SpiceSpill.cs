using UnityEngine;

namespace Sap
{
    /// <summary>A TRIAL with plain shapes: is sweeping spices into their bowls fun for two minutes? The rules are in SpiceRules; nothing here is a look.</summary>
    public sealed class SpiceSpill : Game
    {
        SpiceRules R; int level; string how = ""; Vector2 lastDown; bool held; Vector2 at; Mesh disc;
        static readonly Color[] COL = { Gfx.Hex("#2a2422"), Gfx.Hex("#f2ead6"), Gfx.Hex("#a8582a"), Gfx.Hex("#ff4a1e") }; static readonly string[] MESH = { "ball", "rice", "star", "thread" }, NAME = { "PEPPER", "RICE", "ANISE", "SAFFRON" };
        protected override bool AnyThumb => true; public override string Hand => "drag"; protected override float OverDelay => 1.4f;
        protected override void Build() { Gfx.World(Gfx.Hex("#c8d0d8"), Gfx.Hex("#8a8078"), Color.white, Gfx.Hex("#404858"), Gfx.Hex("#58626a"), Gfx.Hex("#58626a"), 60, 80); Gfx.Sun(new Vector3(.5f, -.8f, -.3f), Color.white, 1, .6f); }
        protected override void Begin() { R = new SpiceRules(seedOverride > 0 ? seedOverride : preview ? 11 : System.DateTime.Now.Millisecond + 1); held = false; level = 0; how = ""; Eye(); }
        void Eye() { float hf = 17, tall = Hud.H / 412f; float need = Mathf.Max(8.3f, 11.6f * 1.16f / tall); Rig.hfov = hf; Rig.pos = new Vector3(0, need / 2 / Mathf.Tan(hf * .5f * Mathf.Deg2Rad), .45f * need / 8.3f); Rig.rot = Quaternion.Euler(90, 0, 0); }
        Vector2 Floor(Vector2 up) { var r = cam.ViewportPointToRay(new Vector3(up.x / 412, up.y / Hud.H, 0)); var q = r.origin - r.direction * (r.origin.y / r.direction.y); return new Vector2(q.x, q.z); }
        protected override void Halted() => held = false; protected override void TouchedBack() { held = finger.held; at = finger.pos; }
        const float AHEAD = .75f;
        protected override void Step(float dt)
        {
            Eye(); if (Over) return; Vector2? to; if (Bot) to = Sweeper("patient"); else { foreach (var e in touches) switch (e.type) { case Bridge.Ev.Down: held = true; at = new Vector2(e.x, e.y); break; case Bridge.Ev.Move: if (held) at = new Vector2(e.x, e.y); break; case Bridge.Ev.Up: case Bridge.Ev.Cancel: held = false; break; } to = held ? Floor(at) + Vector2.up * AHEAD : null; }
            R.Step(dt, to); foreach (var f in R.fell) Snd.Play(f.ok ? 1 : 2, f.ok ? .25f : .5f, f.ok ? 1 + (R.trayRight % 24) * .03f : 1, .02f); SetScore(R.points); level = R.tray; if (R.over) { how = "done"; if (preview) Restart(true); else EndRun(); }
        }
        // ---- a sweeper: takes the grain farthest from being home that has the most of its kind and the fewest others on the way, goes round behind it and sweeps to the bowl
        Vector2 from, goal; float pace; int stage; float again; Rng dice = new(5);
        Vector2? Sweeper(string who)
        {
            if (R.rest > 0) { stage = 0; return null; } bool careless = who == "careless"; bool clever = who is "clever" or "patient";
            if (stage == 0)
            {
                float best = -1e9f; for (int tries = 0; tries < (who == "patient" ? 70 : 26); tries++)
                {
                    if (R.grains.Count == 0) return null; var g = R.grains[dice.I(R.grains.Count)]; SpiceRules.Bowl b = R.bowls[0]; foreach (var q in R.bowls) if (q.k == g.k) b = q; if (careless) { float near = 1e9f; foreach (var q in R.bowls) if ((q.p - g.p).magnitude < near) { near = (q.p - g.p).magnitude; b = q; } } var d = (b.p - g.p); float len = d.magnitude; d /= Mathf.Max(len, .01f); var s = new Vector2(d.y, -d.x); float own = 0, others = 0;
                    foreach (var o in R.grains) { var e = o.p - g.p; float y = Vector2.Dot(e, d), x = Mathf.Abs(Vector2.Dot(e, s)); if (y < -.35f || y > len || x > SpiceRules.HALF) continue; if (clever && o.k != g.k && (g.k == SpiceRules.Kind.Saffron || o.k == SpiceRules.Kind.Star || g.k == SpiceRules.Kind.Pepper && y > 1.2f)) continue; float w = clever && o.k != g.k && g.k == SpiceRules.Kind.Pepper ? .25f : 1; if (o.k == b.k) own += o.k == SpiceRules.Kind.Star ? 5 : 1; else others += w * (o.k == SpiceRules.Kind.Star ? 5 : 1); } float v = careless ? own + others : own - (who == "patient" ? 7 : 2.2f) * others - len * .3f; if (v > best) { best = v; from = g.p - d * .62f; goal = b.p; pace = who switch { "good" => 11, "hasty" => 20, "slow" => 6, "clever" or "patient" => g.k == SpiceRules.Kind.Saffron ? 2.9f : g.k == SpiceRules.Kind.Pepper ? 9 : 10, _ => 13 }; if (clever && g.k == SpiceRules.Kind.Pepper && others > 0 && len > 2) goal = g.p + d * Mathf.Max(1.1f, len - 4.4f); }
                }
                stage = 1; again = .16f; return null;
            }
            if (stage == 1) { again -= 1 / 60f; if (again > 0) return null; stage = 2; at = from; return from; }
            at = Vector2.MoveTowards(at, goal, pace / 60); if ((at - goal).magnitude < .55f) { stage = 0; return at; } return at;
        }
#if UNITY_EDITOR
        public override bool Plays(string who, int run, float t) { if (who is not ("patient" or "clever" or "good" or "hasty" or "slow" or "careless" or "idle")) return false; if (t < 0) { dice = new Rng(70 + run); stage = 0; return true; } if (who == "idle" || R.over) return true; var p = Sweeper(who); if (p is Vector2 q) { var g = Seen(new Vector3(q.x, 0, q.y - AHEAD)); Thumb(held ? Bridge.Ev.Move : Bridge.Ev.Down, g); } else if (held) Thumb(Bridge.Ev.Up, at); return true; }
        /// <summary>`check=Sort`: whole runs of each sweeper by the rules alone: seconds per tray, clean or not, points.</summary>
        public void Sort(System.Action<string> log)
        {
            foreach (var who in new[] { "patient", "clever", "good", "slow", "hasty", "careless" }) { string line = ""; var sec = new float[SpiceRules.TRAYS]; var wr = new float[SpiceRules.TRAYS]; var lf = new float[SpiceRules.TRAYS]; float pts = 0; const int N = 6; for (int run = 0; run < N; run++) { R = new SpiceRules(100 + run); dice = new Rng(run + 3); stage = 0; int last = -1; while (!R.over) { R.Step(1 / 60f, Sweeper(who)); if (R.rest > 0 && last != R.tray) { last = R.tray; sec[last] += R.t; wr[last] += R.trayWrong; lf[last] += R.left; } } pts += R.points; } for (int k = 0; k < SpiceRules.TRAYS; k++) line += $" | {sec[k] / N:0} s, {wr[k] / N:0} wrong, {lf[k] / N:0} left"; log($"SORT {who,-8} {pts / N:0} points{line}"); } Restart(false);
        }
        /// <summary>`check=Strokes`: how far each kind goes after the same stroke of 1.5 units at three speeds.</summary>
        public void Strokes(System.Action<string> log)
        {
            foreach (float v in new[] { 3f, 8f, 18f }) { string s = ""; for (int k = 0; k < 4; k++) { R = new SpiceRules(1); R.grains.Clear(); R.bowls = new SpiceRules.Bowl[0]; for (int i = 0; i < 9; i++) R.grains.Add(new SpiceRules.Grain { k = (SpiceRules.Kind)k, p = new Vector2(-.5f + i % 3 * .5f, -3 + i / 3 * .35f) }); R.all = 9; R.left = 9; float y = -3.8f; while (y < -1.4f) { R.Step(1 / 60f, new Vector2(0, y)); y += v / 60; } for (int i = 0; i < 90; i++) R.Step(1 / 60f, null); float m = 0; foreach (var g in R.grains) m += g.p.y + 1.4f; s += $" {NAME[k]} {m / 9:0.0}"; } log($"STROKES at {v} units a second, the kinds end this far past the brush:{s}"); } Restart(false);
        }
#endif
        protected override void Draw()
        {
            cam.backgroundColor = Gfx.Hex("#58626a"); Gfx.Mesh("cube", new Vector3(0, -.2f, 0), Quaternion.identity, new Vector3(SpiceRules.W * 2 + .3f, .2f, SpiceRules.H * 2 + .3f), Gfx.Hex("#7d8890"));
            foreach (var b in R.bowls) { var p = new Vector3(b.p.x, -.08f, b.p.y); Gfx.Mesh("rod", p, Quaternion.identity, new Vector3(SpiceRules.BOWL * 2.15f, .1f, SpiceRules.BOWL * 2.15f), COL[(int)b.k]); Gfx.Mesh("rod", p + Vector3.up * .03f, Quaternion.identity, new Vector3(SpiceRules.BOWL * 1.8f, .1f, SpiceRules.BOWL * 1.8f), Gfx.Hex("#4a5258")); var n = p * .80f; Hud.On(NAME[(int)b.k], new Vector3(Mathf.Clamp(n.x, -2.95f, 2.95f), .3f, n.z + .15f), Vector3.right, Vector3.forward, .30f, Color.white, Color.black); Hud.On(b.right + (b.wrong > 0 ? "  -" + b.wrong : ""), new Vector3(Mathf.Clamp(n.x, -2.95f, 2.95f), .3f, n.z - .25f), Vector3.right, Vector3.forward, .34f, b.wrong > 0 ? Gfx.Hex("#ffb0a0") : Color.white, Color.black); }
            foreach (var g in R.grains) { float r = R.Radius(g.k); var s = g.k switch { SpiceRules.Kind.Pepper => Vector3.one * r * 2.1f, SpiceRules.Kind.Rice => new Vector3(.32f, .13f, .13f), SpiceRules.Kind.Star => Vector3.one * .66f, _ => new Vector3(.52f, .06f, .06f) }; Gfx.Mesh(g.k == SpiceRules.Kind.Star ? "star" : g.k == SpiceRules.Kind.Saffron ? "cube" : "ball", new Vector3(g.p.x, r * .6f, g.p.y), Quaternion.Euler(0, -g.a * Mathf.Rad2Deg, 0), s, COL[(int)g.k]); }
            if (R.down) for (int i = -4; i <= 4; i++) { float x = i / 4f * SpiceRules.HALF; var side = new Vector2(R.dir.y, -R.dir.x); var p = R.brush + side * x + R.dir * (.30f * (i / 4f) * (i / 4f) - .05f); Gfx.Mesh("ball", new Vector3(p.x, .3f, p.y), Quaternion.identity, new Vector3(.27f, .3f, .27f), Gfx.Hex("#e8c070")); }
            float y = Hud.Top + 24; Hud.Text(R.points.ToString(), 206, y, 40, Color.white, Color.black); Hud.Text("TRAY " + (R.tray + 1) + "/" + SpiceRules.TRAYS, 18, y, 20, Color.white, Color.black, 0); Hud.Text(Mathf.CeilToInt(Mathf.Max(0, SpiceRules.TRAY - R.t)) + " S", 394, y, 24, SpiceRules.TRAY - R.t < 6 ? Gfx.Hex("#ff8a70") : Color.white, Color.black, 1); if (R.rest > 0) { Hud.Text(R.trayWrong == 0 && R.left <= R.all * .10f ? "CLEAN!" : R.t >= SpiceRules.TRAY ? "TIME IS UP" : "DONE", 206, Hud.H * .45f, 46, Color.white, Color.black); Hud.Text(R.trayRight + " RIGHT  " + R.trayWrong + " WRONG", 206, Hud.H * .45f + 42, 22, Color.white, Color.black); }
        }
        protected override void DefineSounds(Synth s) { s.Sfx(1, .06f, t => (Synth.Noise() * .5f + Synth.Sin(t, 1500)) * Mathf.Exp(-t * 90) * .5f); s.Sfx(2, .18f, t => Synth.Sin(t, 150) * Mathf.Exp(-t * 18) * .8f); }
    }
}
