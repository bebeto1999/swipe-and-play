using UnityEngine;

namespace Sap
{
    /// <summary>A TRIAL with plain shapes: is sweeping spices into their bowls fun for two minutes? The rules are in SpiceRules; nothing here is a look.</summary>
    public sealed class SpiceSpill : Game
    {
        SpiceRules R; SpiceSweeper hand; int level; string how = ""; bool held; Vector2 at; float rub;
        static readonly Color[] COL = { Gfx.Hex("#2a2422"), Gfx.Hex("#f2ead6"), Gfx.Hex("#a8582a"), Gfx.Hex("#ff4a1e") }; static readonly string[] MESH = { "ball", "rice", "star", "thread" }, NAME = { "PEPPER", "RICE", "ANISE", "SAFFRON" };
        protected override bool AnyThumb => true; public override string Hand => "drag"; protected override float OverDelay => 1.4f;
        protected override void Build() { Gfx.World(Gfx.Hex("#c8d0d8"), Gfx.Hex("#8a8078"), Color.white, Gfx.Hex("#404858"), Gfx.Hex("#58626a"), Gfx.Hex("#58626a"), 60, 80); Gfx.Sun(new Vector3(.5f, -.8f, -.3f), Color.white, 1, .6f); }
        protected override void Begin() { R = new SpiceRules(seedOverride > 0 ? seedOverride : preview ? 11 : System.DateTime.Now.Millisecond + 1); held = false; level = 0; how = ""; rub = 0; hand = new SpiceSweeper(preview ? "careful" : "learned", 5); Eye(); }
        void Eye() { float hf = 17, tall = Hud.H / 412f; float need = Mathf.Max(8.3f, 11.6f * 1.16f / tall); Rig.hfov = hf; Rig.pos = new Vector3(0, need / 2 / Mathf.Tan(hf * .5f * Mathf.Deg2Rad), .45f * need / 8.3f); Rig.rot = Quaternion.Euler(90, 0, 0); }
        Vector2 Floor(Vector2 up) { var r = cam.ViewportPointToRay(new Vector3(up.x / 412, up.y / Hud.H, 0)); var q = r.origin - r.direction * (r.origin.y / r.direction.y); return new Vector2(q.x, q.z); }
        protected override void Halted() => held = false; protected override void TouchedBack() { held = finger.held; at = finger.pos; }
        const float AHEAD = .75f;
        protected override void Step(float dt)
        {
            Eye(); if (Over) return; Vector2? to; if (Bot) to = hand.Next(R, dt); else { foreach (var e in touches) switch (e.type) { case Bridge.Ev.Down: held = true; at = new Vector2(e.x, e.y); break; case Bridge.Ev.Move: if (held) at = new Vector2(e.x, e.y); break; case Bridge.Ev.Up: case Bridge.Ev.Cancel: held = false; break; } to = held ? Floor(at) + Vector2.up * AHEAD : null; }
            R.Step(dt, to); foreach (var f in R.fell) Snd.Play(f.ok ? 1 + (int)f.k : 5, f.ok ? .30f : .5f, 1, .02f); rub -= dt; if (R.moving > 3 && rub <= 0) { rub = .07f; Snd.Play(6, Mathf.Min(.4f, R.moving * .022f), 1, .02f); } if (R.poured && R.t > .1f) Snd.Play(7, .5f); SetScore(R.points); level = R.tray; if (R.over) { how = "done"; if (preview) Restart(true); else EndRun(); }
        }
#if UNITY_EDITOR
        SpiceSweeper player; public override bool Plays(string who, int run, float t) { if (who is not ("careful" or "learned" or "novice" or "hasty" or "idle")) return false; if (t < 0) { player = new SpiceSweeper(who, 70 + run); return true; } if (who == "idle" || R.over) return true; if (player.Next(R, 1 / 60f) is Vector2 q) { var g = Seen(new Vector3(q.x, 0, q.y - AHEAD)); Thumb(held ? Bridge.Ev.Move : Bridge.Ev.Down, g); } else if (held) Thumb(Bridge.Ev.Up, Vector2.one * 200); return true; }
        /// <summary>`check=Sort`: every tray by each hand, by the rules alone: seconds, wrong ones in the middle of all runs, how often clean.</summary>
        public void Sort(System.Action<string> log)
        {
            foreach (var who in new[] { "careful", "learned", "novice", "hasty" }) { string line = ""; int n = who == "careful" ? 5 : 12; for (int k = 0; k < SpiceRules.TRAYS; k++) { float sec = 0; int clean = 0; var wr = new System.Collections.Generic.List<int>(); for (int run = 0; run < n; run++) { var q = new SpiceRules(100 + run, k); var h = new SpiceSweeper(who, run * 7 + 3); while (q.rest <= 0) q.Step(1 / 60f, h.Next(q, 1 / 60f)); sec += q.t; wr.Add(q.trayWrong); if (q.left == 0 && q.trayWrong <= 3) clean++; } wr.Sort(); line += $" | {sec / n:0} s, {wr[n / 2]} wrong, clean {clean} of {n}"; } log($"SORT {who,-8}{line}"); } Restart(false);
        }
#endif
        protected override void Draw()
        {
            cam.backgroundColor = Gfx.Hex("#58626a"); Gfx.Mesh("cube", new Vector3(0, -.2f, 0), Quaternion.identity, new Vector3(SpiceRules.W * 2 + .3f, .2f, SpiceRules.H * 2 + .3f), Gfx.Hex("#7d8890"));
            for (int i = 0; i < 4; i++) { var b = R.sides[i]; if (!b.any) continue; var o = SpiceRules.OUT[i]; bool tall = i < 2; float half = tall ? SpiceRules.W : SpiceRules.H; var p = new Vector3(o.x * (half + .32f), -.1f, o.y * (half + .32f)); Gfx.Mesh("cube", p, Quaternion.identity, tall ? new Vector3(.64f, .2f, SpiceRules.H * 2) : new Vector3(SpiceRules.W * 2, .2f, .64f), COL[(int)b.k]); Hud.On(NAME[(int)b.k] + " " + b.right + (b.wrong > 0 ? "  -" + b.wrong : ""), p + Vector3.up * .4f, tall ? Vector3.forward : Vector3.right, tall ? Vector3.left : Vector3.forward, .42f, Color.white, Color.black); }
            foreach (var (p, r) in R.stones) Gfx.Mesh("ball", new Vector3(p.x, 0, p.y), Quaternion.identity, new Vector3(r * 2, 1, r * 2), Gfx.Hex("#4a5258"));
            foreach (var g in R.grains) { float r = R.Radius(g.k); var s = g.k switch { SpiceRules.Kind.Pepper => Vector3.one * r * 2.1f, SpiceRules.Kind.Rice => new Vector3(.52f, .24f, .24f), SpiceRules.Kind.Star => Vector3.one * .88f, _ => new Vector3(.75f, .08f, .08f) }; Gfx.Mesh(g.k == SpiceRules.Kind.Star ? "star" : g.k == SpiceRules.Kind.Saffron ? "cube" : "ball", new Vector3(g.p.x, r * .6f + Mathf.Max(0, g.air) * 9, g.p.y), Quaternion.Euler(0, -g.a * Mathf.Rad2Deg, 0), s, COL[(int)g.k]); }
            if (R.down) Gfx.Mesh("ball", new Vector3(R.brush.x, .7f, R.brush.y), Quaternion.identity, new Vector3(SpiceRules.B * 1.5f, .3f, SpiceRules.B * 1.5f), Gfx.Hex("#e8c070").A(.6f));
            float y = Hud.Top + 24; Hud.Text(R.points.ToString(), 206, y, 40, Color.white, Color.black); Hud.Text("TRAY " + (R.tray + 1) + "/" + SpiceRules.TRAYS, 18, y, 20, Color.white, Color.black, 0); Hud.Text(Mathf.CeilToInt(Mathf.Max(0, SpiceRules.LONG - R.t)) + " S", 394, y, 24, SpiceRules.LONG - R.t < 6 ? Gfx.Hex("#ff8a70") : Color.white, Color.black, 1); if (R.rest > 0) { Hud.Text(R.trayWrong <= 3 && R.left == 0 ? "CLEAN!" : R.t >= SpiceRules.LONG ? "TIME IS UP" : "DONE", 206, Hud.H * .45f, 46, Color.white, Color.black); Hud.Text(R.trayRight + " RIGHT  " + R.trayWrong + " WRONG", 206, Hud.H * .45f + 42, 22, Color.white, Color.black); }
        }
        /// <summary>1 to 4: a peppercorn, a grain of rice, an anise star, a thread of saffron falls into its trough. 5: one in a wrong trough. 6: many grains slide on slate, a short one over and over while they move. 7: a portion is tipped out.</summary>
        protected override void DefineSounds(Synth s)
        {
            s.Sfx(1, .07f, t => (Synth.Noise() * .4f + Synth.Sin(t, 1250)) * Mathf.Exp(-t * 80) * .5f); s.Sfx(2, .05f, t => (Synth.Noise() * .4f + Synth.Sin(t, 2300)) * Mathf.Exp(-t * 110) * .45f); s.Sfx(3, .14f, t => (Synth.Noise() * .3f + Synth.Sin(t, 520)) * Mathf.Exp(-t * 34) * .7f); s.Sfx(4, .22f, t => Synth.Sin(t, 1760) * Mathf.Exp(-t * 18) * .35f);
            s.Sfx(5, .18f, t => Synth.Sin(t, 150) * Mathf.Exp(-t * 18) * .8f); s.Sfx(6, .12f, t => Synth.Noise() * Mathf.Sin(Mathf.PI * t / .12f) * .4f); s.Sfx(7, .5f, t => Synth.Noise() * Mathf.Exp(-t * 7) * .4f);
        }
    }
}
