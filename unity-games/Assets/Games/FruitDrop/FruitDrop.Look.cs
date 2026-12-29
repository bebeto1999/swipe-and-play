using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Fruit Drop looks and sounds like: an orchard in the late morning, a branch, a glass jar on a table and ripe fruit.</summary>
    public sealed partial class FruitDrop
    {
        // ------------------------------------------------------------------ sounds: every number is one clear sound
        /// <summary>1 a fruit is let go. 2 it lands. 3 two become one, lower the bigger it is. 4 another at once: a note, higher each time. 5 a golden fruit hangs on the branch. 6 gold has merged. 7 gold has gone out. 8 a fruit this run has not had yet. 9 two watermelons burst. 10 the jar is too full. 11 the end.</summary>
        enum Sfx { Drop = 1, Land, Merge, Row, Gold, Golden, Lost, Big, Melon, Warn, End }
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0; float Pluck(float t, float hz, float d) { if (t < 0) return 0; float o = 0; for (int k = 1; k <= 6; k++) o += Synth.Sin(t, hz * k * (1 + .0003f * k * k)) * Mathf.Exp(-t * (2.2f + k * 2.6f) / d) / (k * (k % 2 == 0 ? 1.7f : 1)); return o * .42f * Mathf.Min(1, t * 900); } float Bell(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2.756f) * Mathf.Exp(-t * 9) + .25f * Synth.Sin(t, hz * 5.404f) * Mathf.Exp(-t * 22)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 800) * .5f; float Hiss(float t, float open, float d) { if (t < 0) return 0; float n = Synth.Noise(); a += (n - a) * open; b += (a - b) * .06f; return (a - b) * Mathf.Exp(-t * d) * Mathf.Min(1, t * 500); } float Pop(float t, float f0, float f1, float d) => t < 0 ? 0 : Synth.Slide(t, f0, f1, 26) * Mathf.Exp(-t * d) * Mathf.Min(1, t * 700);
            s.Sfx((int)Sfx.Drop, .22f, t => Pluck(t, 330, .16f) * .5f + Hiss(t, .5f, 40) * .35f); s.Sfx((int)Sfx.Land, .16f, t => Pop(t, 260, 120, 34) * .8f + Hiss(t, .35f, 90) * .4f); s.Sfx((int)Sfx.Merge, .30f, t => Pop(t, 300, 760, 17) * .62f + Pop(t - .03f, 520, 1150, 26) * .28f + Hiss(t, .85f, 24) * .42f); s.Sfx((int)Sfx.Row, .6f, t => Pluck(t, 784, .5f) * .6f + Bell(t, 1568, .16f) * .22f);
            s.Sfx((int)Sfx.Gold, .9f, t => { float o = 0; int[] k = { 79, 83, 86, 91 }; for (int i = 0; i < 4; i++) o += Bell(t - i * .06f, Synth.Hz(k[i]), .30f); return o * .42f; }); s.Sfx((int)Sfx.Golden, .8f, t => Bell(t, 1174.7f, .30f) * .5f + Bell(t - .05f, 1760, .28f) * .4f + Pop(t, 300, 700, 16) * .35f); s.Sfx((int)Sfx.Lost, .5f, t => Bell(t, 587, .12f) * .4f + Bell(t - .1f, 440, .14f) * .4f);
            s.Sfx((int)Sfx.Big, 1.1f, t => { float o = 0; int[] k = { 67, 71, 74, 79 }; for (int i = 0; i < 4; i++) o += Pluck(t - i * .085f, Synth.Hz(k[i]), .9f) + .4f * Bell(t - i * .085f, Synth.Hz(k[i] + 12), .2f); return o * .42f; }); s.Sfx((int)Sfx.Melon, 1.6f, t => { float o = Pop(t, 180, 60, 7) * .9f + Hiss(t, .9f, 7) * .5f; int[] k = { 67, 71, 74, 79, 83, 86, 91 }; for (int i = 0; i < 7; i++) o += Bell(t - .08f - i * .06f, Synth.Hz(k[i]), .35f) * .32f; return o; }); s.Sfx((int)Sfx.Warn, .35f, t => (Bell(t, 1318, .07f) + Bell(t - .13f, 1318, .07f)) * .7f);
            s.Sfx((int)Sfx.End, 1.8f, t => { float o = Hiss(t, .3f, 8) * .3f; int[] k = { 74, 71, 67, 62 }; for (int i = 0; i < 4; i++) o += Pluck(t - i * .16f, Synth.Hz(k[i]), 1) * .5f; foreach (int c in new[] { 55, 59, 62, 67 }) o += Pluck(t - .72f, Synth.Hz(c), 1.7f) * .35f; return o; });
            // two small guitars and a bass in the shade, in G
            Song.Voice gtr = (t, hz, len) => Pluck(t, hz, .62f), lead = (t, hz, len) => Pluck(t, hz, .95f) + .10f * Bell(t, hz * 2, .12f), bass = (t, hz, len) => (Synth.Sin(t, hz) + .35f * Synth.Sin(t, hz * 2)) * Mathf.Exp(-t * 3.2f) * Mathf.Min(1, t * 200) * .8f, shake = (t, hz, len) => Synth.Noise() * Mathf.Exp(-t * 60) * Mathf.Min(1, t * 300) * .35f; var m = new Song { bpm = 104, bars = 8, gain = .42f }; int[] root = { 43, 40, 36, 38, 43, 40, 36, 38 }; int[][] ch = { new[] { 55, 59, 62, 67 }, new[] { 52, 55, 59, 64 }, new[] { 52, 55, 60, 64 }, new[] { 54, 57, 62, 66 } };
            for (int q = 0; q < 8; q++) { float o = q * 4; var c = ch[q % 4]; m.Add(bass, o, 1.4f, root[q], .42f, 0); m.Add(bass, o + 1.5f, .5f, root[q] + 12, .20f, 0); m.Add(bass, o + 2, 1.4f, root[q] + 7, .34f, 0); int[] pat = { 0, 2, 1, 3, 2, 1, 3, 2 }; for (int h = 0; h < 8; h++) m.Add(gtr, o + h * .5f, .6f, c[pat[h]], h % 2 == 0 ? .15f : .10f, .12f); for (int h = 0; h < 4; h++) m.Add(shake, o + h + .5f, .2f, 60, .10f, .05f); }
            (float, float, int)[] tune = { (0, 1, 74), (1, .5f, 71), (1.5f, .5f, 74), (2, 1.5f, 79), (4, 1, 76), (5, .5f, 74), (5.5f, .5f, 71), (6, 1.5f, 67), (8, .5f, 67), (8.5f, .5f, 69), (9, .5f, 71), (9.5f, 1, 72), (11, .5f, 76), (11.5f, .5f, 74), (12, 1, 74), (13, .5f, 72), (13.5f, .5f, 69), (14, 1.5f, 66), (16, 1, 74), (17, .5f, 71), (17.5f, .5f, 74), (18, 1, 79), (19, 1, 83), (20, 1, 81), (21, .5f, 79), (21.5f, .5f, 76), (22, 1.5f, 71), (24, .5f, 72), (24.5f, .5f, 76), (25, .5f, 79), (25.5f, 1, 76), (27, .5f, 74), (27.5f, .5f, 72), (28, 1, 74), (29, .5f, 69), (29.5f, .5f, 66), (30, 1.5f, 67) }; foreach (var (w, l, n) in tune) m.Add(lead, w, l, n, .21f, .2f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours and places
        static Color C(string h) => Gfx.Hex(h); static readonly Color Cream = C("#fff6de"), Ink = C("#2c1a10"), Gold = C("#ffd34a"), Red = C("#ff5a3c"); const float PX = .02f;
        static readonly Color[] JUICE = { C("#e0203a"), C("#6f86d8"), C("#ffb04a"), C("#a6d83c"), C("#b06ac8"), C("#ff9a28"), C("#f04a34"), C("#f4ead2"), C("#ffd83c"), C("#ffb060"), C("#ff5a5a") };
        struct Bit { public Vector2 p, v; public float t, life, size, turn, spin, a, b; public Color c; public int kind; } readonly List<Bit> bits = new(); readonly Dictionary<int, float> bump = new(); struct Twig { public Vector2 p; public float size, turn, phase; public Color c; } readonly List<Twig> leaves = new();
        Mesh quad; Material back, fruit, jar, thing; float sceneT, endT, shown, heldT, ghostT, warnT, puff, stamp; int heldWas; string said = "", plus = ""; float plusT; int chain, aimed; Rng luck = new(5);
        protected override void Build()
        {
            var w = Color.white; quad = new Mesh { name = "quad", vertices = new Vector3[] { new(-.5f, -.5f), new(.5f, -.5f), new(.5f, .5f), new(-.5f, .5f) }, normals = new[] { Vector3.back, Vector3.back, Vector3.back, Vector3.back }, colors = new[] { w, w, w, w }, triangles = new[] { 0, 2, 1, 0, 3, 2 } }; quad.SetUVs(0, new Vector4[4]); quad.RecalculateBounds(); Material M(int q, string k) { var m = new Material(art.extra) { renderQueue = q }; if (k != null) m.EnableKeyword(k); return m; } back = M(2900, "BACK"); thing = M(2910, null); fruit = M(2920, "FRUIT"); jar = M(2930, "JAR"); over = M(2940, null); Teach.skin = Cream; Teach.edge = Ink; Teach.ring = Cream;
        }
        Material over;
        float FY => Hud.H - Mathf.Max(66, .20f * Hud.H); float S => Mathf.Min(48.5f, (FY - Hud.Top - 58) / (float)(FruitRules.DEEP + 1.6 + .75)); /* the jar stands a little to the left, clear of the feed's Skip tab */ float MX => 206 - Mathf.Max(0, 3.3f * S - 150); float X(float px) => (px - MX) / S; Vector2 At(double x, double y) => new(MX + (float)x * S, FY - (float)y * S); float Branch => At(0, R.Hold).y - 1.18f * S; float Rim => At(0, FruitRules.DEEP + .42).y; Vector2 NextAt => new(352, Branch - 40);
        void LookBegin()
        {
            said = plus = ""; plusT = -9; chain = aimed = 0; bits.Clear(); bump.Clear(); luck = new Rng(5); sceneT = endT = ghostT = warnT = puff = stamp = 0; heldT = 1; heldWas = R.held; shown = R.score; leaves.Clear(); var g = new Rng(17); string[] cs = { "#3f7d22", "#5c9a2c", "#7fb83a", "#2f6420", "#96c24a" };
            for (int i = 0; i < 34; i++) { bool low = i < 12; float x = low ? 14 + i * 35 + 14 * g.G() : -10 + 430 * g.F(), y = low ? -8 - 14 * g.F() : -34 - (Mathf.Max(60, Branch - Hud.Top - 20)) * g.F() * (x > 110 && x < 300 ? .45f : 1); leaves.Add(new Twig { p = new Vector2(x, y), size = 34 + 26 * g.F(), turn = 110 * g.G(), phase = 6 * g.F(), c = C(cs[g.I(5)]) }); }
            Eye();
        }
        void Eye() { float unit = 2 * Mathf.Tan(15 * Mathf.Deg2Rad) / 412 / Mathf.Min(1, .72f * Hud.H / 412); Rig.hfov = 30; Rig.pos = new Vector3(0, 0, -PX / unit); Rig.rot = Quaternion.identity; }
        float WordY => Mathf.Max(Branch - 26, Hud.Top + 74); /* never into NEXT on the right */ void Say(string t, float y, float size, Color c, float life = 1.1f) { Hud.Unsay(said); float w = Hud.Width(t, size); if (w > 292) { size *= 292 / w; w = 292; } Hud.PopHud(said = t, Mathf.Min(206, 312 - w / 2), y, size, c, Ink, life, 12); }
        void Juice(Vector2 p, float r, Color c, int n) { for (int i = 0; i < n && bits.Count < 170; i++) { float an = luck.F() * 6.283f, v = 60 + 190 * luck.F(); bits.Add(new Bit { p = p + r * .7f * new Vector2(Mathf.Cos(an), Mathf.Sin(an)), v = new Vector2(Mathf.Cos(an) * v, Mathf.Sin(an) * v - 90), life = .45f + .4f * luck.F(), size = 5 + 9 * luck.F(), c = c, kind = 0 }); } }
        void Glints(Vector2 p, float r, int n) { for (int i = 0; i < n && bits.Count < 180; i++) { float an = luck.F() * 6.283f, d = r * (.4f + .9f * luck.F()); bits.Add(new Bit { p = p + d * new Vector2(Mathf.Cos(an), Mathf.Sin(an)), v = new Vector2(0, -24), life = .4f + .5f * luck.F(), size = 22 + 26 * luck.F(), c = Gold, kind = 4, turn = 45 * luck.F() }); } }
        void Heard()
        {
            foreach (var e in R.events) { var p = At(e.x, e.y); float r = e.lvl > 0 ? (float)FruitRules.Rad(Mathf.Min(11, e.lvl)) * S : 20; switch (e.e)
            {
                case FruitRules.Ev.Drop: Snd.Play((int)Sfx.Drop, .5f, 1.15f - .06f * e.lvl); for (int i = 0; i < 2; i++) bits.Add(new Bit { p = new Vector2(p.x, Branch + 6), v = new Vector2(40 * luck.G(), 30), life = 1.1f, size = 20, kind = 1, c = C("#6fa834"), turn = 90 * luck.G(), spin = 160 * luck.G() }); break;
                case FruitRules.Ev.Land: Snd.Play((int)Sfx.Land, .22f + .05f * e.lvl, 1.35f - .07f * e.lvl); break;
                case FruitRules.Ev.Merge:
                {
                    var c = JUICE[Mathf.Min(10, e.lvl - 1)]; Snd.Play((int)(e.gold > 0 ? Sfx.Golden : Sfx.Merge), .5f + .03f * e.lvl, e.gold > 0 ? Snd.Step5(Mathf.Min(9, e.gold - 1)) : 1.5f - .075f * e.lvl); if (e.combo > 1) Snd.Play((int)Sfx.Row, .4f, Snd.Step5(Mathf.Min(10, e.combo - 2))); Juice(p, r, c, 7 + e.lvl); bits.Add(new Bit { p = p, life = .34f, size = r * 2.2f, a = r * 4.4f, c = Color.Lerp(c, Cream, .5f), kind = 3 }); if (e.gold > 0) Glints(p, r + 14, 8); if (e.aimed) { Glints(p, r + 6, 4); if (aimed++ < 3 && !preview && e.combo < 3) Say("GOOD AIM ×" + FruitRules.AIMED, WordY, 28, Gold, .9f); } foreach (var b in R.pile.list) if (b.lvl == e.lvl + 1 && R.t - b.born < .03) bump[b.id] = 1;
                    chain = e.combo > 1 ? chain + e.pts : e.pts; if (preview && chain < 15) break; float sz = Mathf.Clamp(22 + chain * .16f, 23, 46); if (sceneT - plusT < 1) Hud.Unsay(plus); plusT = sceneT; plus = "+" + chain; float hw = Hud.Width(plus, sz) * .72f + 6; Hud.PopHud(plus, Mathf.Clamp(p.x, hw, 352 - hw), Mathf.Max(Rim + 40, p.y - r * .4f), sz, e.gold > 0 ? Gold : Cream, Ink, .85f, 30); if (e.combo >= 3) Say("×" + e.combo, WordY, 38, Cream, .8f); break;
                }
                case FruitRules.Ev.Biggest: if (e.lvl < 7) break; Snd.Play((int)Sfx.Big, .6f); Say(NAMES[e.lvl - 1] + "!", WordY, 36, JUICE[e.lvl - 1], 1.4f); Glints(p, r, 6); break; case FruitRules.Ev.Gold: Snd.Play((int)Sfx.Gold, .5f); Glints(p, 34, 7); break; case FruitRules.Ev.GoldLost: Snd.Play((int)Sfx.Lost, .3f); break;
                case FruitRules.Ev.Melon: Snd.Play((int)Sfx.Melon, .8f); Juice(p, r, C("#ff5a5a"), 46); Glints(p, r * 1.4f, 14); puff = 1; Say("MELONS BURST!", WordY, 38, Gold, 1.6f); if (!Bridge.calm) Rig.Shake(.35f); break; case FruitRules.Ev.Warn: Snd.Play((int)Sfx.Warn, .6f); break;
            } }
            R.events.Clear();
        }
        static readonly string[] NAMES = { "CHERRY", "BLUEBERRY", "APRICOT", "LIME", "PLUM", "ORANGE", "APPLE", "COCONUT", "YELLOW MELON", "NET MELON", "WATERMELON" };
        void Ended() { Snd.Duck(0, .8f, .6f); Snd.Play((int)Sfx.End, .8f); Hud.Clear(); if (!Bridge.calm) Rig.Shake(.25f); }
        void Lively(float dt)
        {
            sceneT += dt; if (Over) endT += dt; shown = Mathf.MoveTowards(shown, R.score, Mathf.Max(20, Mathf.Abs(R.score - shown) * 9) * dt); if (R.held != heldWas) { heldWas = R.held; heldT = 0; } heldT += dt; puff = Mathf.MoveTowards(puff, 0, dt); warnT = Mathf.Lerp(warnT, R.danger > .3 && !Over ? 1 : 0, Ease.K(7, dt)); foreach (var b in R.pile.list) if (bump.TryGetValue(b.id, out float k)) { if (k <= 0) bump.Remove(b.id); else bump[b.id] = k - dt * 3; }
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.t += dt; if (b.t >= b.life) { bits.RemoveAt(i); continue; } if (b.kind < 2) b.v.y += (b.kind == 0 ? 720 : 130) * dt; if (b.kind == 1) b.v.x += Mathf.Sin(b.t * 7 + b.size) * 160 * dt; b.p += b.v * dt; b.turn += b.spin * dt; bits[i] = b; }
            bool gone = !taught && !Bot && !thumb && Teach.Gone >= 1 && !Teach.Down; ghostT = gone ? ghostT + dt : 0;
        }

        // ------------------------------------------------------------------ the picture
        static Vector3 W(Vector2 p) => new((p.x - 206) * PX, (Hud.H / 2 - p.y) * PX, 0); void Put(Vector2 p, float w, float h, float turn, Color c, Vector4 fx, Material m) => Gfx.Mesh(quad, Matrix4x4.TRS(W(p), Quaternion.Euler(0, 0, turn), new Vector3(w * PX, h * PX, 1)), c, fx, m, false);
        void Ball(Vector2 p, float r, int lvl, float turn, float gold, float a, float flash, float sx = 1, float sy = 1) => Put(p, r * 3 * sx, r * 3 * sy, 0, Color.white.A(a), new Vector4(lvl, turn, gold, flash), fruit);
        protected override void Draw()
        {
            Eye(); var l = At(FruitRules.L, 0); var r = At(FruitRules.R, 0); float br = Branch, ly = At(0, R.Line).y; float gl = 0; foreach (var b in R.pile.list) if (b.gold > 0) gl = 1; Shader.SetGlobalVector("_FdNow", new Vector4(Bridge.calm ? 0 : sceneT, warnT, gl, 0)); Shader.SetGlobalVector("_FdJar", new Vector4(l.x, r.x, FY, Rim)); Shader.SetGlobalVector("_FdView", new Vector4(Hud.H, FY - 44, br, ly)); Put(new Vector2(206, Hud.H / 2), 1400, Mathf.Max(1400, Hud.H + 200), 0, Color.white, default, back);
            // the branch and its leaves
            float air = Bridge.calm ? 0 : 1; for (int i = 12; i < leaves.Count; i++) Leaf(leaves[i], br, air); Put(new Vector2(206, br), 460, 26, 0, Color.white, new Vector4(0, 0, 2, 0), thing); for (int i = 0; i < 12; i++) Leaf(leaves[i], br, air);
            // the next one waits on the branch, the one in hand hangs from it
            if (!Over) { float nr = (float)FruitRules.Rad(R.next) * S; var n = NextAt; Put(new Vector2(n.x, br - 14), 5, 30, 0, C("#5a3a1c"), new Vector4(0, 0, 9, 0), thing); Ball(new Vector2(n.x, br - 24 - nr * .8f), nr * .8f, R.next, .1f * Mathf.Sin(sceneT * 1.3f), -1, 1, 0); }
            float ax = (float)R.aim; if (R.held > 0) { double rad = FruitRules.Rad(R.held); ax = (float)FruitRules.Clamp(R.aim, rad); float hr = (float)rad * S, pop = Ease.Back(Mathf.Min(1, heldT * 5)); var h = At(ax, R.Hold); float a = ghostT > 0 ? .25f : 1, last = Mathf.Clamp01((float)(R.hung - FruitRules.FALL) / 1.6f + 1); /* before it falls by itself its stalk trembles */ if (!R.grip) h.x += 3 * last * Mathf.Sin(sceneT * 42); Put(new Vector2(h.x, (br + h.y - hr) / 2), 4.5f, h.y - hr - br + 10, 0, C("#5a3a1c").A(a), new Vector4(0, 0, 9, 0), thing); float top = At(ax, R.Top(ax, rad)).y - hr; for (float y = h.y + hr + 12; y < top - 6; y += 17) Put(new Vector2(h.x, y), 5, 5, 0, Cream.A(.5f * Mathf.Clamp01((y - h.y - hr) / 40)), default, thing); Ball(h, hr * pop, R.held, 0, R.heldGold ? 1 : -1, a, 0); if (ghostT > 0) { float gy = Mathf.Min(FY - hr, h.y + 900 * ghostT * ghostT + 60 * ghostT); Ball(new Vector2(h.x, gy), hr, R.held, 0, -1, .75f, 0); } }
            foreach (var b in R.pile.list) { bump.TryGetValue(b.id, out float k); float w = 1 + .16f * Mathf.Sin(k * 9) * Mathf.Max(0, k); bool blink = b.gold > 0 && b.goldT < 1.6 && Mathf.Repeat((float)b.goldT * 4, 1) > .55f; float over_ = !Over && R.t - b.born > 1.1 && b.y + b.r > R.Line ? .35f * warnT * (.5f + .5f * Mathf.Sin(sceneT * 14)) : 0; Ball(At(b.x, b.y), (float)b.r * S, b.lvl, (float)b.angle, b.gold > 0 ? blink ? .06f : 1 : -1, 1, Mathf.Max(over_, .5f * Mathf.Max(0, k - .6f)), w, 2 - w); }
            Put(new Vector2(206, (Rim + FY) / 2), 460, FY - Rim + 80, 0, Color.white, default, jar); Put(new Vector2(MX, ly), r.x - l.x - 14, 7, 0, Color.Lerp(Cream.A(.62f), Red, warnT), new Vector4(0, 0, 5, 0), over);
            foreach (var b in bits) { float k = b.t / b.life; if (b.kind == 3) { float d = Mathf.Lerp(b.size, b.a, Ease.Out(k)); Put(b.p, d, d, 0, b.c.A(1 - k), new Vector4(.10f * (1 - k), 0, 3, 0), over); } else if (b.kind == 4) { float d = b.size * Mathf.Sin(k * 3.14f); Put(b.p, d, d, b.turn, b.c, new Vector4(0, 0, 4, 0), over); } else if (b.kind == 1) Put(b.p, b.size * .8f, b.size, b.turn, b.c.A(1 - k * k), new Vector4(0, 0, 1, 0), over); else Put(b.p, b.size * (1 - k * .6f), b.size * (1 - k * .6f), 0, b.c, default, over); }
            if (warnT > .05f && !Over) Put(new Vector2(MX, ly - 30), 46, 46, 0, Red.A(warnT), new Vector4(1 - Mathf.Clamp01((float)(R.danger / FruitRules.FULL)), 0, 6, 0), over); HudDraw(ly);
        }
        void Leaf(Twig q, float br, float air) { float s = air * 7 * Mathf.Sin(sceneT * 1.1f + q.phase); Put(q.p + new Vector2(s * .3f, br), q.size * .95f, q.size * 1.25f, q.turn + s, q.c, new Vector4(0, 0, 1, 0), thing); }
        void HudDraw(float ly)
        {
            float y = Hud.Top + 26; Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, y, 50, Cream, Ink); if (preview) return; if (!Over) { float nr = (float)FruitRules.Rad(R.next) * S; Hud.Text("NEXT", NextAt.x, Branch - 38 - nr * 1.6f, 17, Cream, Ink); }
            if (Over) { float k = Mathf.Clamp01((endT - .35f) * 3); if (k > 0) { float cy = Hud.H * .40f; Hud.Text("THE JAR IS FULL", 206, cy, 42 * (.8f + .2f * Ease.Back(k)), Cream.A(k), Ink.A(k)); Hud.Text(R.bestGold > 1 ? $"BEST GOLD ×{R.bestGold}" : NAMES[R.biggest - 1], 206, cy + 44, 28, Gold.A(k), Ink.A(k)); } return; }
            if (Bot || Hud.quiet) return; if (!taught && !thumb && R.held > 0) { float hy = FY - 2.6f * S; Teach.Drag(.95f, 1, new Vector2(MX - 1.9f * S, hy), new Vector2(MX + 1.5f * S, hy)); }
        }
    }
}
