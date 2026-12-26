using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Haunted Keep looks and sounds like: a clay castle in the moonlight, one warm lamp, round ghosts, a pink morning, and a music box.</summary>
    public sealed partial class HauntedKeep
    {
        static readonly Color Ink = Gfx.Hex("#1d1238"), Gold = Gfx.Hex("#ffd348"), Red = Gfx.Hex("#ff5a5a"), Mint = Gfx.Hex("#9af0d8"), Cream = Gfx.Hex("#fff3da");
        enum Sfx { Come = 1, Pop, Bat, Suit, Angry, Woke, Warn, Dawn, Take, Cat, Out, Card, Leave }
        static readonly string[] Icon = { "lantern", "flame", "candle", "cloud", "heart", "cat" }, Name = { "WIDE LIGHT", "HOT LIGHT", "CANDLE", "SLOW FOG", "NEW HEART", "CAT" }, Tells = { "BIGGER CIRCLE", "MELTS FASTER", "GUARDS THE BED", "SLOWS GHOSTS", "+1 HEART", "CATCHES GHOSTS" };
        static readonly string[] Stone = { "#c86a78", "#5f9ec0", "#b88a4a", "#7a9a5a", "#8a6ac8", "#c0705a", "#5aa090", "#a86aa8", "#6a7ac8" };

        Mesh quad; float day, wordsT, clock, jolt, snore, warnT; string words = "", small = ""; Color wordsCol; readonly Vector3[] corners = new Vector3[8]; Vector2 catAt, catTo; float catJump; struct Puff { public Vector2 p; public float t; public Color c; public string mesh; } readonly List<Puff> puffs = new();
        static readonly int Time_ = Shader.PropertyToID("_HkTime");

        protected override void Build() { quad = new Mesh { vertices = new[] { new Vector3(-.5f, -.5f, 0), new Vector3(-.5f, .5f, 0), new Vector3(.5f, .5f, 0), new Vector3(.5f, -.5f, 0) }, triangles = new[] { 0, 1, 2, 0, 2, 3 }, normals = new[] { Vector3.back, Vector3.back, Vector3.back, Vector3.back }, name = "quad" }; }
        void LookBegin() { day = 0; wordsT = 9; clock = jolt = snore = warnT = 0; words = small = ""; wordsCol = Color.white; catAt = catTo = CatHome; catJump = 9; tuneT = 0; puffs.Clear(); View(); }
        static Vector2 CatHome => new(1.02f, -.95f);
        static float PerPixel() { float asp = 412 / Hud.H; return Mathf.Tan(Rig.hfov * .5f * Mathf.Deg2Rad) * asp / Mathf.Min(asp, .72f) * 2 / 412; }
        void View()
        {
            float tall = Mathf.InverseLerp(500, 880, Hud.H); Rig.hfov = 20; var q = Quaternion.Euler(3, 0, 0); for (int i = 0; i < 8; i++) corners[i] = new Vector3(i % 2 == 0 ? -W - .35f : W + .35f, i < 4 ? -H2 - .5f : H2 + 1.6f + .9f * tall, (i & 2) == 0 ? -1 : .5f); float top = Hud.Top + 36 + 20 * tall, low = Mathf.Lerp(8, 90, tall); Rig.rot = q; Rig.pos = Rig.Fit(corners, 8, q, Rig.hfov, 412 / Hud.H, .885f, 1 - 2 * low / Hud.H, 1 - 2 * top / Hud.H);
            // the app's Skip tab lies over the right edge: the house ends before it
            var near = Quaternion.Inverse(q) * (new Vector3(W + .1f, -3, -1) - Rig.pos); float px = near.z * PerPixel(), wall = 206 + near.x / px; if (wall > 352) Rig.pos += q * new Vector3((wall - 352) * px, 0, 0);
        }
        static Vector3 At(Vector2 p, float z = -1) => new(p.x, p.y, z);

        // ------------------------------------------------------------------ what the rules tell the picture
        void Say(string s, string s2, Color c) { words = s; small = s2; wordsT = 0; wordsCol = c; }
        void Comes(Ghost g) { Snd.Play(g.k == K.Bat ? (int)Sfx.Bat : g.k == K.Suit ? (int)Sfx.Suit : (int)Sfx.Come, .32f, .9f + .2f * Random.value); Fx.Ring(At(g.p), g.k == K.Pump ? Red : Mint, .3f, 1.5f, .5f); }
        static Color Of(K k) => k switch { K.Bat => Gfx.Hex("#b08aff"), K.Suit => Gfx.Hex("#a8b4d4"), K.Pump => Gfx.Hex("#ff7a5a"), _ => Color.white };
        void Popped(Ghost g, int pay) { Snd.Play((int)Sfx.Pop, .6f, 1 + .09f * Mathf.Min(6, combo - 1)); var at = At(g.p, -1.2f); var c = Of(g.k); Fx.Burst(at, 9, c, 2.6f, .34f, .5f, 7, 0, 0); Fx.Burst(at, 9, Gold, 3.4f, .13f, .5f, 4, 2); Fx.Glow(at, Gold.A(.5f), 1.4f, .25f); Hud.PopWorld("+" + pay, at + Vector3.up * .35f, combo > 1 ? .56f : .44f, combo > 1 ? Gold : Color.white, Ink, .7f, .8f); }
        void Leaves(Ghost g) { Snd.Play((int)Sfx.Leave, .2f); Fx.Burst(At(g.p), 7, Of(g.k), 1.4f, .3f, .5f, 7, 0, 0); }
        void Gone(Ghost g) => Fx.Burst(At(g.p), 6, Of(g.k), 2, .3f, .4f, 7, 0, 0);
        void Angry(Ghost g) { Snd.Play((int)Sfx.Angry, .7f); Rig.Shake(.15f); Fx.Ring(At(g.p), Red, .4f, 2, .3f); Hud.PopWorld("GRRR!", At(g.p, -1.2f) + Vector3.up * .5f, .5f, Red, Color.white, .8f, .6f); }
        void Woke(Ghost by) { Snd.Play((int)Sfx.Woke, .85f); Snd.Duck(.4f, .94f, .1f); jolt = 1; tuneT = .9f; Rig.Shake(.45f); Freeze(.07f); Fx.Ring(At(default), Red, .6f, 3.2f, .4f); if (by != null) Fx.Burst(At(by.p), 9, Of(by.k), 3, .34f, .5f, 7, 0, 0); if (hearts > 0) Hud.PopWorld(by == null ? "TOO BRIGHT!" : "BOO!", new Vector3(0, 1.15f, -1.4f), by == null ? .56f : .8f, Red, Color.white, 1.1f, .5f); } float tuneT;
        void Pounce(Ghost g) { Snd.Play((int)Sfx.Cat, .55f); catTo = g.p; catJump = 0; }
        void Morning(int pay) { Snd.Play((int)Sfx.Dawn, .75f); Say(calm ? "SWEET DREAMS!" : "MORNING!", "+" + pay, Gold); for (int i = 0; i < (calm ? 22 : 8); i++) Fx.Add(new Fx.P { pos = new Vector3(Random.Range(-4f, 4f), Random.Range(4f, 7f), -1.4f), vel = new Vector3(Random.Range(-1f, 1f), Random.Range(-2f, .5f), 0), grav = 2.5f, drag = 1.2f, life = 1.8f, s0 = .2f, s1 = .14f, spin = Random.Range(-8f, 8f), col = i % 3 == 0 ? Gold : i % 3 == 1 ? Mint : Red, kind = 6, add = 0, floor = -99 }); }
        void Offered() => Snd.Play((int)Sfx.Card, .5f);
        void Took(int k) { Snd.Play((int)Sfx.Take, .7f); }
        void Lost() { Snd.Play((int)Sfx.Out, .8f); Snd.Duck(.12f, .8f, .5f); }
        void Lively(float dt)
        {
            clock += dt; wordsT += dt; jolt = Mathf.Max(0, jolt - dt * 1.1f); catJump += dt; if (tuneT > 0 && (tuneT -= dt) <= 0 && phase != Phase.Out) Snd.Duck(1, 1, .5f); day = Mathf.MoveTowards(day, phase is Phase.Dawn || phase == Phase.Gift && taken < 0 ? 1 : 0, dt * 1.6f); snore += dt; if ((warnT -= dt) <= 0 && wake > .15f && phase == Phase.Night) { warnT = .22f; Snd.Play((int)Sfx.Warn, .35f, 1 + wake * .6f); } View();
            float a = (1 - day) * (phase == Phase.Out ? .5f : 1); Gfx.World(Color.Lerp(Gfx.Hex("#8f9cf0").Mul(.36f), Gfx.Hex("#ffe6d6").Mul(.66f), day), Color.Lerp(Gfx.Hex("#6a4ab0").Mul(.26f), Gfx.Hex("#ffb090").Mul(.45f), day), Color.Lerp(Gfx.Hex("#a8b8ff").Mul(.7f), Cream, day), Gfx.Hex("#2a2070").Mul(.35f), Cream, Cream, 90, 99); Gfx.Sun(new Vector3(.45f, -.62f, .64f), Color.Lerp(Gfx.Hex("#a8b8ff"), Gfx.Hex("#ffe0b8"), day), Mathf.Lerp(.42f, 1.05f, day), .6f); Gfx.Lamp(new Vector3(lamp.x, lamp.y, -2.1f), Radius * 2.5f, Gfx.Hex("#ffc070"), 3.3f * a);
        }

        // ------------------------------------------------------------------ drawing
        void Disc(Vector2 p, float r, float kind, float d) { float size = r * 2.5f; Gfx.Mesh(quad, Matrix4x4.TRS(At(p, -1.02f), Quaternion.identity, new Vector3(size, size, 1)), Color.white, new Vector4(kind, d, size, r), art.extra, false); }
        protected override void Draw()
        {
            Shader.SetGlobalFloat(Time_, clock); Gfx.Mesh(quad, Matrix4x4.TRS(new Vector3(0, 2, 15), Quaternion.identity, new Vector3(60, 60, 1)), Color.white, new Vector4(0, Ease.S(day), 0, 0), art.extra, false); var id = Quaternion.identity; var one = Vector3.one;
            Gfx.Mesh("hill", new Vector3(0, -H2 - .1f, 0), id, one, Color.white); for (int s = -1; s <= 1; s += 2) { Gfx.Mesh("tree", new Vector3(s * 5.4f, -H2 - .5f, 2.4f), Quaternion.Euler(0, s * 30, 0), one * 1.5f, Color.white); Gfx.Mesh("tower", new Vector3(s * 3.45f, H2 + .1f, .1f), id, new Vector3(1, .92f, 1), Color.white); } for (int k = 0; k < 5; k++) Gfx.Mesh("stone", new Vector3(-3.7f + k * 1.75f, -H2 - .62f - (k % 2) * .62f, -.42f - (k % 2) * .40f), Quaternion.Euler(0, k * 23 - 40, k % 2 == 0 ? 7 : -6), one * (.9f + .12f * (k % 3)), Color.white); Gfx.Mesh("roof", new Vector3(0, H2 + .16f, 0), id, one, Color.white);
            for (int r = 0; r < 3; r++) { Gfx.Mesh("floor", new Vector3(0, -H2 + 3.1f * r - .02f, 0), id, one, Color.white); for (int c = 0; c < 3; c++) Gfx.Mesh("wall", new Vector3((c - 1) * 2.8f, (r - 1) * 3.1f, .85f), id, new Vector3(1.01f, 1.01f, 1), Gfx.Hex(Stone[r * 3 + c]), default, false); for (int c = 0; c < 4; c++) Gfx.Mesh("pillar", new Vector3(-4.2f + c * 2.8f, (r - 1) * 3.1f, 0), id, one, Color.white); }
            void Thing(string n, float x, float y, float s = 1, float z = .3f, float turn = 0, float glow = 0) => Gfx.Mesh(n, new Vector3(x, y, z), Quaternion.Euler(0, turn, 0), one * s, Color.white, new Vector4(0, glow, 0, 0)); float f0 = -H2 + .12f, f1 = -1.43f, f2 = 1.67f;
            Thing("cauldron", -3.0f, f0, 1.25f); Thing("chandelier", 0, -2.65f, .95f); Thing("barrels", 3.0f, f0, 1.05f); Thing("window", -2.3f, -2.6f, .8f, .72f); Thing("window", .0f, -3.35f, .9f, .72f); Thing("shelf", -2.9f, f1, 1.12f, .45f); Thing("portrait", .72f, .92f, .72f, .72f); Thing("window", -.6f, .95f, .72f, .72f); Thing("clock", 3.3f, f1, 1.1f, .4f); Thing("portrait", 2.3f, .35f, .8f, .72f); Thing("window", -3.0f, 3.4f, 1.1f, .72f); Thing("throne", 0, f2, 1.05f, .4f); Thing("shelf", 3.1f, f2, 1.05f, .45f); Thing("barrels", -2.0f, f2, .72f, .4f);
            // the king's bed hangs in the middle of his room, so that every side of it is open
            float bob = .03f * Mathf.Sin(clock * 1.5f), hop = jolt * .45f * Mathf.Abs(Mathf.Sin(jolt * 9)); bool up = jolt > .05f || phase == Phase.Out; Gfx.Mesh("bed", new Vector3(0, -.18f + bob, -.75f), Quaternion.Euler(0, 0, jolt * 5 * Mathf.Sin(clock * 40)), one * .92f, Color.white); Gfx.Mesh(up ? "king2" : "king", new Vector3(-.42f, .02f + bob + hop, -.92f), Quaternion.Euler(0, up ? 0 : 8, up ? 0 : 12 + 3 * Mathf.Sin(clock * 1.5f)), one * (up ? 1.12f : 1.02f), Color.white, new Vector4(0, .12f, 0, 0)); if (!up && phase is Phase.Night or Phase.Dusk) for (int i = 0; i < 2; i++) { float u = Mathf.Repeat(snore * .45f + i * .5f, 1); Hud.World("Z", new Vector3(-.15f + u * .35f, .35f + u * .55f, -1.1f), .16f + .16f * u, Color.white.A(Mathf.Sin(u * 3.14f)), Ink.A(Mathf.Sin(u * 3.14f))); }
            for (int i = 0; i < gifts[2]; i++) { var s = Spots[i]; Gfx.Mesh("candle", At(s, -.6f), id, one * .95f, Color.white); float fl = 1 + .08f * Mathf.Sin(clock * 13 + i * 2); Fx.Quad(At(s, -.8f) + Vector3.up * .3f, 1.9f * fl, Gfx.Hex("#ffb050").A(.34f * (1 - day)), 0, 1); } if (gifts[5] > 0) { float u = Mathf.Clamp01(catJump / .7f), k = Mathf.Sin(u * 3.14f); var p = Vector2.Lerp(CatHome, catTo, k); Gfx.Mesh("cat", At(p, -1.1f) + Vector3.up * (.02f * Mathf.Sin(clock * 3)), Quaternion.Euler(0, 0, catJump < .7f ? (catTo.x > CatHome.x ? -1 : 1) * 60 * k : 0), one * 1.05f, Color.white, new Vector4(0, .10f, 0, 0)); }
            foreach (var g in ghosts) One(g);
            if (phase is Phase.Night or Phase.Dusk or Phase.Out) { bool near = lamp.magnitude < Radius + BED - .02f; Disc(default, BED, 2, wake); if (phase != Phase.Out) { Disc(lamp, Radius, 1, near ? .5f + .5f * wake : 0); Gfx.Mesh("lantern", At(lamp, -1.15f), Quaternion.Euler(0, 0, Mathf.Clamp((aim.x - lamp.x) * -30, -30, 30)), one * .52f, Color.white, new Vector4(0, .5f, 0, 0), false); } }
            HudDraw();
        }
        void One(Ghost g)
        {
            float i = Mathf.Clamp01(g.t / .6f), melt = g.hp / g.max, shake = g.lit * .05f * Mathf.Sin(clock * 55 + g.seed), s = Mathf.Lerp(.55f, 1, melt) * (g.shown ? 1 : i); var at = At(g.p + new Vector2(shake, .05f * Mathf.Sin(g.t * 3 + g.seed)), -1.05f); float side = Mathf.Clamp(-g.p.x * 6, -22, 22); var id = Quaternion.identity; var one = Vector3.one; if (!g.shown) { Fx.Quad(at, 1.5f * i, (g.k == K.Pump ? Red : Mint).A(.5f), 0, 1); }
            float glow = .26f + .35f * g.lit; switch (g.k)
            {
                case K.Boo: Gfx.Mesh("boo", at, Quaternion.Euler(0, side, 5 * Mathf.Sin(g.t * 3)), new Vector3(1 + .12f * g.lit, 1, 1) * s * 1.02f, Color.Lerp(Gfx.Hex("#d8e4ff"), Gfx.Hex("#ffd0a0"), g.lit), new Vector4(0, glow, 0, 0)); break;
                case K.Bat: Gfx.Mesh("bat", at, id, one * s * 1.1f, Color.white, new Vector4(0, glow, 0, 0)); for (int k = -1; k <= 1; k += 2) Gfx.Mesh("wing", at + new Vector3(k * .14f * s, .04f, .03f), Quaternion.Euler(0, k * 55 * Mathf.Sin(g.t * 17), 0), new Vector3(k, 1, 1) * s * 1.1f, Color.white, new Vector4(0, glow * .7f, 0, 0)); break;
                case K.Suit: Gfx.Mesh("suit", at, Quaternion.Euler(0, side, 5 * Mathf.Sin(g.t * 5)), one * s * 1.12f, Color.white, new Vector4(0, glow * .7f, 0, 0)); break;
                default: { float r = Mathf.Clamp01(g.rage / .32f); Gfx.Mesh(g.angry ? "pump1" : "pump0", at, Quaternion.Euler(0, 0, g.angry ? 9 * Mathf.Sin(clock * 30) : r * 8 * Mathf.Sin(clock * 45)), one * s * (g.angry ? 1.12f : 1 + .12f * r), Color.white, new Vector4(0, glow + .3f * r, 0, 0)); if (!g.angry) Hud.World(r > .05f ? "!" : "SHH", at + new Vector3(0, .62f, -.2f), r > .05f ? .5f : .22f, Red, Color.white); break; }
            }
            if (g.lit > .05f && g.shown && (g.k != K.Pump || g.angry) && Random.value < .3f) Fx.Burst(at + new Vector3(0, -.2f, -.1f), 1, Color.white.A(.7f), .7f, .2f, .45f, 7, -1.5f, 0);
        }

        Vector3 Glass(float gx, float gy, float z) { var c = Gfx.cam.transform; float k = z * PerPixel(); return c.position + c.rotation * new Vector3((gx - 206) * k, (Hud.H / 2 - gy) * k, z); }
        void HudDraw()
        {
            float hy = Hud.Top + 14; var cr = Gfx.cam.transform.rotation; float per = 5 * PerPixel(); for (int i = 0; i < HEARTS; i++) { bool full = i < hearts; float s = full ? 12 * (hearts == 1 ? 1 + .14f * Mathf.Sin(Real * 9) : 1) : 9; if (full) Gfx.Mesh("heart", Glass(26 + i * 26, hy, 5.4f), cr, new Vector3(s * 1.3f, s * 1.3f, s * .3f) * per * 1.08f, Ink, default, false); Gfx.Mesh("heart", Glass(26 + i * 26, hy, 5), cr, Vector3.one * s * per, full ? Color.white : Ink, new Vector4(0, full ? .55f : 0, 0, 0), false); }
            Hud.Text(Score.ToString(), 206, hy, Mathf.Min(33, 158 / Hud.Width(Score.ToString(), 1)), Color.white, Ink); Hud.Text("NIGHT " + (level + 1), 345, hy, 15, Color.white, Ink); if (phase == Phase.Night) { float left = Mathf.Clamp01(1 - nightT / NIGHT); Hud.Box(345, hy + 17, 84, 7, 3.5f, Ink.A(.7f), Color.clear); if (left > .06f) Hud.Box(303 + 42 * left, hy + 17, 84 * left, 7, 3.5f, Mint, Color.clear); } if (Hud.quiet) return;
            float mid = Hud.H * .34f; if (phase == Phase.Out) { if (phaseT > .8f) { float k = Ease.Back((phaseT - .8f) * 3); Hud.Text("WIDE AWAKE!", 188, mid, Mathf.Min(40, 310 / Hud.Width("WIDE AWAKE!", 1)) * k, Gold, Ink); Hud.Text(level + (level == 1 ? " NIGHT, " : " NIGHTS, ") + popped + (popped == 1 ? " GHOST" : " GHOSTS"), 188, mid + 40, 20 * k, Color.white, Ink); } return; }
            if (phase == Phase.Gift) { Cards(per); return; }
            if (phase == Phase.Dusk && phaseT < .9f && level > 0) { Hud.Text("NIGHT " + (level + 1), 188, mid, 42 * Mathf.Min(1, phaseT * 5) * Mathf.Min(1, (.9f - phaseT) * 7), Color.white, Ink); return; }
            if (wordsT < 1.3f) { float a = Ease.Elastic(wordsT * 2.2f) * Mathf.Min(1, (1.3f - wordsT) * 6); Hud.Text(words, 188, mid, Mathf.Min(44, 315 / Mathf.Max(.1f, Hud.Width(words, 1))) * Mathf.Min(1.06f, a), wordsCol, Ink); Hud.Text(small, 188, mid + 40, 26 * Mathf.Min(1, a), Color.white, Ink); }
            else if (!Bot && level == 0 && moved < 60) { float hy2 = Hint_; Hud.Text("DRAG THE LIGHT", 188, hy2, Mathf.Min(29, 300 / Hud.Width("DRAG THE LIGHT", 1)), Color.white, Ink); Hud.Text("ONTO THE GHOST", 188, hy2 + 28, 20, Gold, Ink); float x = 188 + 54 * Mathf.Sin(Real * 3.4f); Hud.Box(188, hy2 + 62, 140, 8, 4, Color.white.A(.5f), Color.clear); Hud.Box(x, hy2 + 62, 36, 36, 18, Color.white.A(.95f), Ink); }
            else if (!Bot && level == 0 && wake > .1f) Hud.Text("NOT ON THE BED!", 188, Hint_, 26, Red, Color.white);
        }
        /// <summary>The first words stand on the lawn, or over the top floor where the screen is short.</summary>
        static float Hint_ => Hud.H > 760 ? Hud.H * .82f : Hud.H * .27f;
        void Cards(float per)
        {
            var cr = Gfx.cam.transform.rotation; float cy = CardY; if (taken < 0) { Hud.Text("CHOOSE ONE", 192, cy - 128, 32, Gold, Ink); float left = Mathf.Clamp01(1 - giftT / WAIT); Hud.Box(192, cy + 122, 150, 9, 4.5f, Ink.A(.7f), Color.clear); if (left > .06f) Hud.Box(117 + 75 * left, cy + 122, 150 * left, 9, 4.5f, Gold, Color.clear); }
            for (int i = 0; i < 2; i++) { int k = offer[i]; float a = Mathf.Min(1, Ease.Back(Mathf.Clamp01(giftT * 4 - i * .4f)) * 1.0f); if (taken >= 0) a = i == taken ? 1 + .12f * Mathf.Sin(Mathf.Min(1, phaseT * 4) * 3.14f) : Mathf.Max(0, 1 - phaseT * 5); if (a <= .01f) continue; float x = CardX(i), tilt = (i == 0 ? 2 : -2) + 1.2f * Mathf.Sin(clock * 2 + i * 2); Gfx.Mesh("card", Glass(x, cy, 5), cr * Quaternion.Euler(0, 0, tilt), Vector3.one * 96 * per * a, Color.white, new Vector4(0, .25f, 0, 0), false); Gfx.Mesh(Icon[k], Glass(x, cy - (k == 5 ? 12 : 22), 4.6f), cr * Quaternion.Euler(0, 10 * Mathf.Sin(clock * 2 + i), 0), Vector3.one * (k == 4 ? 40 : k == 5 ? 96 : k == 2 ? 88 : 74) * per * .92f * a, Color.white, new Vector4(0, .3f, 0, 0), false); if (a > .5f) { Hud.Text(Name[k], x, cy + 48, Mathf.Min(21, 126 / Hud.Width(Name[k], 1)), Color.white, Ink); Hud.Text(Tells[k], x, cy + 70, Mathf.Min(13, 126 / Hud.Width(Tells[k], 1)), Gfx.Hex("#7a4a2a"), Color.clear); } }
        }

        // ------------------------------------------------------------------ sounds: a music box, soft boos and a cat
        protected override void DefineSounds(Synth s)
        {
            float a = 0; Song.Voice box = (t, hz, len) => (Synth.Sin(t, hz) + .45f * Synth.Sin(t, hz * 4.02f) * Mathf.Exp(-t * 16) + .2f * Synth.Sin(t, hz * 2)) * Mathf.Exp(-t * 4.2f) * Mathf.Min(1, t * 900); Song.Voice hoo = (t, hz, len) => Synth.Sin(t, hz + 4 * Mathf.Sin(t * 30)) * Mathf.Sin(Mathf.Min(1, t / Mathf.Max(.05f, len)) * 3.14f); Song.Voice bass = (t, hz, len) => (Synth.Sin(t, hz) + .3f * Synth.Sin(t, hz * 2)) * Mathf.Exp(-t * 3.4f) * Mathf.Min(1, t * 200);
            s.Sfx((int)Sfx.Come, .7f, t => Synth.Sin(t, 330 + 90 * Mathf.Sin(t * 5) + 5 * Mathf.Sin(t * 40)) * Mathf.Sin(Mathf.Min(1, t / .68f) * 3.14f) * .4f); s.Sfx((int)Sfx.Bat, .35f, t => Synth.Sin(t, 1500 + 500 * Mathf.Sin(t * 70)) * Mathf.Exp(-t * 11) * .25f); s.Sfx((int)Sfx.Suit, .5f, t => (Synth.Sin(t, 523) + .7f * Synth.Sin(t, 1247) + .5f * Synth.Sin(t, 1893)) * (Mathf.Exp(-t * 16) + (t > .16f ? Mathf.Exp(-(t - .16f) * 18) : 0)) * .25f);
            s.Sfx((int)Sfx.Pop, .45f, t => { a += (Synth.Noise() - a) * .3f; return a * Mathf.Exp(-t * 30) * .6f + Synth.Slide(t, 420, 980, 12) * Mathf.Exp(-t * 11) * .45f + (t > .06f ? box(t - .06f, 1568, 1) * .3f : 0); }); s.Sfx((int)Sfx.Angry, .6f, t => { float p = Mathf.Repeat(t * (95 + 30 * t), 1); return (p * 2 - 1) * Mathf.Sin(Mathf.Min(1, t / .55f) * 3.14f) * (.6f + .4f * Mathf.Sin(t * 120)) * .5f; });
            s.Sfx((int)Sfx.Woke, .9f, t => Synth.Slide(t, 380, 820, 9) * Mathf.Exp(-t * 6) * .5f + Synth.Sin(t, 196 + 8 * Mathf.Sin(t * 45)) * Mathf.Exp(-t * 4.5f) * .5f + (t > .12f ? Synth.Sin(t - .12f, 208) * Mathf.Exp(-(t - .12f) * 5) * .4f : 0)); s.Sfx((int)Sfx.Warn, .14f, t => Synth.Sin(t, 880) * Mathf.Exp(-t * 26) * .6f); s.Sfx((int)Sfx.Leave, .4f, t => { a += (Synth.Noise() - a) * .08f; return a * Mathf.Sin(Mathf.Min(1, t / .38f) * 3.14f) * 2; });
            void Bells(int id, float len, int[] n, float gap, float vol) => s.Sfx(id, len, t => { float o = 0; for (int i = 0; i < n.Length; i++) { float u = t - i * gap; if (u > 0) o += box(u, Synth.Hz(n[i]), 1); } return o * vol; }); Bells((int)Sfx.Dawn, 1.9f, new[] { 69, 73, 76, 81, 85, 88 }, .11f, .34f); Bells((int)Sfx.Take, 1.1f, new[] { 81, 85, 93 }, .08f, .4f); Bells((int)Sfx.Card, .6f, new[] { 76, 81 }, .09f, .4f); Bells((int)Sfx.Out, 2.2f, new[] { 81, 80, 76, 72, 69, 57 }, .24f, .42f);
            s.Sfx((int)Sfx.Cat, .5f, t => { float f = 620 + 420 * Mathf.Sin(Mathf.Min(1, t / .42f) * 3.14f), p = Mathf.Repeat(t * f, 1); return (Mathf.Sin(p * 6.283f) + .5f * Mathf.Sin(p * 12.57f) + .3f * Mathf.Sin(p * 18.85f)) * Mathf.Sin(Mathf.Min(1, t / .45f) * 3.14f) * .32f; });
            // our own night waltz in A minor: a music box that stumbles on purpose, a round bass, a far hoo
            var m = new Song { bpm = 138, bars = 12, gain = .44f }; int[] root = { 45, 45, 41, 40, 45, 48, 50, 40, 41, 43, 40, 45 }; int[] kind = { 3, 3, 4, 4, 3, 4, 3, 4, 4, 4, 4, 3 }; int[][] tune = { new[] { 76, 0, 81 }, new[] { 80, 81, 0 }, new[] { 77, 0, 72 }, new[] { 71, 0, 0 }, new[] { 76, 0, 81 }, new[] { 84, 83, 0 }, new[] { 81, 0, 77 }, new[] { 80, 0, 0 }, new[] { 81, 77, 72 }, new[] { 79, 74, 71 }, new[] { 76, 0, 80 }, new[] { 81, 0, 0 } };
            // the bar of the song counts four beats, so a waltz of 16 bars of three fills twelve
            for (int k = 0; k < 16; k++) { int j = k % 12; float at = k * 3; m.Add(bass, at, .9f, root[j], .42f); foreach (int c in new[] { 12 + kind[j], 19 }) { m.Add(Song.Pluck, at + 1, .3f, root[j] + c, .14f, .2f); m.Add(Song.Pluck, at + 2, .3f, root[j] + c, .11f, -.2f); } for (int i = 0; i < 3; i++) if (tune[j][i] > 0) m.Add(box, at + i, .5f, tune[j][i], .26f, .25f); if (k % 4 == 3) m.Add(hoo, at, 2.4f, root[j] + 24, .10f, -.5f); }
            s.Music(Snd.MUSIC, m);
        }
    }
}
