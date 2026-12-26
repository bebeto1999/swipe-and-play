using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Idle Mine looks and sounds like: an old engraving of the earth cut open, ink on sepia paper with thin washes; a village dance on fiddle and squeeze box, a music box for the finds.</summary>
    public sealed partial class IdleMine
    {
        enum Sfx { Pling = 1, Gem, Whole, Tok, Rock, Worm, Bell, Oil, Low, Treasure, End, All, Bore }
        static readonly Color Ink = C("#2b1a10"), Paper = C("#f3e6c6"), Red = C("#c8321e"), Lamp = C("#ffcf4a"); static readonly Color[] FIND = { C("#e8641e"), C("#12a05c"), C("#1f62d8"), C("#f0b010"), C("#d81e4a") }, RARE = { C("#d8642c"), C("#e0a83a"), C("#2f9a78"), C("#f0dcb0"), C("#e9d6a8"), C("#e0203c") }; static Color C(string h) => Gfx.Hex(h);
        static readonly string[] LAND = { "TOPSOIL", "SAND", "LIMESTONE", "COAL", "BASALT", "THE HOT DEEP" }, GOODS = { "OLD JUG", "SEA SNAIL", "STONE BUG", "BONE FISH", "OLD KING", "RED HEART" };
        const int TW = 112, TH = 256; const float PX = TH / 24f; Texture2D dug; byte[] px; Mesh sheet; Material over_; int cleared; float wordT, boreAt, lowAt, pingT; string word = "", small = ""; int run_; float runAt;

        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0; float Box(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) * Mathf.Exp(-t / d) + .35f * Synth.Sin(t, hz * 4.02f) * Mathf.Exp(-t / d * 3) + .12f * Synth.Sin(t, hz * 9.1f) * Mathf.Exp(-t * 60)) * Mathf.Min(1, t * 900); float Wood(float t, float hz) => t < 0 ? 0 : Synth.Slide(t, hz * 1.3f, hz, 60) * Mathf.Exp(-t * 34);
            s.Sfx((int)Sfx.Pling, .7f, t => Box(t, 587.3f, .20f) * .42f); s.Sfx((int)Sfx.Gem, 1.0f, t => (Box(t, 1174.7f, .35f) + Box(t - .06f, 1760, .35f)) * .26f); s.Sfx((int)Sfx.Whole, 1.6f, t => { float o = 0; int[] k = { 74, 78, 81, 86, 90 }; for (int i = 0; i < 5; i++) o += Box(t - i * .075f, Synth.Hz(k[i]), .45f); return o * .22f; });
            s.Sfx((int)Sfx.Tok, .2f, t => Wood(t, 720) * .5f + Wood(t - .045f, 930) * .25f); s.Sfx((int)Sfx.Rock, .7f, t => { float n = Synth.Noise(); a += (n - a) * .22f; return a * (Mathf.Exp(-t * 12) + .5f * Mathf.Exp(-Mathf.Max(0, t - .09f) * 16) * (t > .09f ? 1 : 0)) * 1.3f + Synth.Slide(t, 130, 48, 18) * Mathf.Exp(-t * 9) * .8f; });
            s.Sfx((int)Sfx.Worm, .8f, t => { float w = 1 + .35f * Mathf.Sin(t * 58); float n = Synth.Noise(); b += (n - b) * .3f; return (Synth.Slide(t, 210, 85, 6) * w * .6f + b * .4f) * Mathf.Exp(-t * 4) * Mathf.Min(1, t * 60); }); s.Sfx((int)Sfx.Bell, 1.6f, t => (Synth.Sin(t, 440) + .6f * Synth.Sin(t, 1056) * Mathf.Exp(-t * 3) + .4f * Synth.Sin(t, 1392) * Mathf.Exp(-t * 5)) * Mathf.Exp(-t * 2.6f) * Mathf.Min(1, t * 700) * .3f);
            s.Sfx((int)Sfx.Oil, .6f, t => { float o = 0; for (int i = 0; i < 3; i++) { float u = t - i * .10f; if (u > 0) o += Synth.Slide(u, 240 + 90 * i, 520 + 130 * i, 16) * Mathf.Exp(-u * 17) * Mathf.Min(1, u * 120); } return o * .5f; }); s.Sfx((int)Sfx.Low, .25f, t => Wood(t, 330) * .6f);
            s.Sfx((int)Sfx.Treasure, 2.4f, t => { float o = 0; int[] k = { 62, 69, 74, 78, 81, 86, 90 }; for (int i = 0; i < 7; i++) o += Box(t - i * .09f, Synth.Hz(k[i]), .8f); return o * .2f + (Synth.Sin(t, 293.7f) + .5f * Synth.Sin(t, 440)) * Mathf.Exp(-t * 2) * .16f; }); s.Sfx((int)Sfx.Bore, .22f, t => { float n = Synth.Noise(); a += (n - a) * .10f; return a * Mathf.Sin(Mathf.Clamp01(t / .22f) * Mathf.PI) * .9f; });
            s.Sfx((int)Sfx.End, 2.2f, t => (Box(t, 440, .5f) + Box(t - .28f, 349.2f, .5f) + Box(t - .56f, 293.7f, .9f)) * .34f); s.Sfx((int)Sfx.All, 3.4f, t => { float o = 0; int[] k = { 62, 66, 69, 74, 78, 81, 86, 90, 93, 98 }; for (int i = 0; i < 10; i++) o += Box(t - i * .11f, Synth.Hz(k[i]), 1.1f); return o * .2f; });
            // a jig in D: squeeze box on the beat, fiddle on top, a foot on the floor
            Song.Voice reed = (t, hz, len) => { float e = Mathf.Min(1, t * 40) * Mathf.Clamp01((len - t) * 18), o = 0; for (int h = 1; h < 7; h += 2) o += Synth.Sin(t, hz * h * 1.0015f) / h + .6f * Synth.Sin(t, hz * h * .997f) / h; return o * e * .5f; }, fiddle = (t, hz, len) => { float v = 1 + .004f * Mathf.Sin(t * 36) * Mathf.Min(1, t * 5), o = 0; for (int h = 1; h < 8; h++) o += Synth.Sin(t, hz * h * v) / (h * (h % 2 == 0 ? 1.1f : 1.4f)); return o * Mathf.Min(1, t * 28) * Mathf.Clamp01((len - t) * 14) * .6f; }, foot = (t, hz, len) => Synth.Slide(t, 95, 52, 30) * Mathf.Exp(-t * 20);
            var m = new Song { bpm = 116, bars = 8, gain = .42f }; int[] root = { 50, 50, 55, 57, 50, 47, 55, 57 }; string tune = "adfAfd adfgfe gbgdgb aeceac adfAfd bdfbfd gbgfed eacdxx"; int Note(char c) => c switch { 'c' => 73, 'd' => 74, 'e' => 76, 'f' => 78, 'g' => 79, 'a' => 69, 'b' => 71, 'A' => 81, _ => 0 };
            var bars = tune.Split(' '); for (int q = 0; q < 8; q++) { for (int i = 0; i < 2; i++) { float t0 = q * 4 + i * 2; m.Add(foot, t0, .5f, 40, .7f, .1f); m.Add(reed, t0, .55f, root[q] - 12, .22f, .1f); foreach (int c in new[] { 0, 4, 7 }) m.Add(reed, t0 + 1.33f, .4f, root[q] + c + (root[q] == 47 && c == 4 ? -1 : 0), .075f, .1f); } for (int i = 0; i < 6; i++) { int n = Note(bars[q][i]); if (n > 0) m.Add(fiddle, q * 4 + i * 2 / 3f, i % 3 == 0 ? .62f : .5f, n, i % 3 == 0 ? .17f : .125f, .35f); } }
            s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ what has been dug, on a strip that is used round and round
        protected override void Build()
        {
            dug = new Texture2D(TW, TH, TextureFormat.R8, false, true) { filterMode = FilterMode.Bilinear, wrapModeU = TextureWrapMode.Clamp, wrapModeV = TextureWrapMode.Repeat }; px = new byte[TW * TH]; sheet = new Mesh { name = "sheet", vertices = new Vector3[] { new(-.5f, -.5f), new(.5f, -.5f), new(.5f, .5f), new(-.5f, .5f) }, triangles = new[] { 0, 2, 1, 0, 3, 2 } }; sheet.RecalculateBounds();
            over_ = new Material(art.extra) { renderQueue = 2900 }; over_.SetFloat("_Src", 5); over_.SetFloat("_Dst", 10); over_.SetFloat("_Zw", 0);
        }
        static int Mod(int a, int m) => (a % m + m) % m; void Clean() { int to = Mathf.FloorToInt((dig + High / 2 + Y0 + 1.2f) * PX); for (; cleared < to; cleared++) System.Array.Clear(px, Mod(cleared + 1, TH) * TW, TW); }
        void Carve(Vector2 p, float r)
        {
            Clean(); const float soft = .28f; float far = r + soft; int y0 = Mathf.FloorToInt((p.y - far) * PX), y1 = Mathf.CeilToInt((p.y + far) * PX), x0 = Mathf.Max(0, (int)((p.x - far + 5.25f) * PX)), x1 = Mathf.Min(TW - 1, (int)((p.x + far + 5.25f) * PX) + 1); if (y1 > cleared) y1 = cleared; if (y0 < cleared - TH + 2) y0 = cleared - TH + 2;
            for (int y = y0; y <= y1; y++) { int row = Mod(y, TH) * TW; float dy = (y + .5f) / PX - p.y; for (int c = x0; c <= x1; c++) { float dx = (c + .5f) / PX - 5.25f - p.x; float v = (far - Mathf.Sqrt(dx * dx + dy * dy)) / (2 * soft); if (v <= 0) continue; byte q = (byte)(Mathf.Min(1, v) * 255); if (q > px[row + c]) px[row + c] = q; } }
        }
        void Eye() { Rig.hfov = 24; Rig.Look(new Vector3(0, 0, -5 / Mathf.Tan(12 * Mathf.Deg2Rad)), Vector3.zero, Vector3.up); }
        void LookBegin() { Eye(); System.Array.Clear(px, 0, px.Length); cleared = Mathf.FloorToInt((dig + High / 2 + Y0 + 1.2f) * PX); wordT = boreAt = lowAt = pingT = 0; word = small = ""; run_ = 0; runAt = -9; zoneWas = Zone; }

        // ------------------------------------------------------------------ what happens
        int zoneWas; static readonly int[] UP = { 0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24 }; Vector3 On(Vector2 p, float z = 0) => new(p.x, Y0 + dig - p.y, z); void Say(string a, string b, float t) { word = a; small = b; wordT = t; }
        void Crumbs(Vector2 p, int n, Color c, float v) { for (int i = 0; i < n; i++) Fx.Add(new Fx.P { pos = On(p, -.3f), vel = new Vector3(Random.Range(-1f, 1f) * v, Random.Range(-.2f, 1.2f) * v, 0), life = Random.Range(.3f, .7f), s0 = Random.Range(.08f, .2f), s1 = .03f, col = c, kind = 3, add = 0, grav = 9, floor = -9999 }); }
        void Took(Find f, int pay, bool mine, bool whole)
        {
            var col = f.kind == TREASURE ? RARE[f.colour] : FIND[f.colour]; Crumbs(f.p, mine ? 6 : 3, col, 2.6f); if (!mine) { Snd.Play((int)Sfx.Tok, .35f, 1, .08f, f.p.x / 10); if (!preview) Hud.PopWorld("+" + pay, On(f.p, -.5f), .30f, Ink, Paper, .6f, .6f); return; }
            if (Real - runAt > 1.1f) run_ = 0; runAt = Real; if (f.kind == TREASURE) { Snd.Play((int)Sfx.Treasure, .9f); Say(GOODS[f.colour], "+" + pay, 1.8f); Rig.Shake(.12f); } else if (whole) { Snd.Play((int)Sfx.Whole, .8f); Hud.PopWorld("WHOLE VEIN +" + pay, new Vector3(Mathf.Clamp(f.p.x, -2.6f, 2.6f), Y0 - 2.6f, -.5f), .38f, Red, Paper, 1.0f, -.5f); } else { Snd.Play((int)(f.kind == GEM ? Sfx.Gem : Sfx.Pling), .6f, f.kind == GEM ? 1 : Mathf.Pow(2, UP[Mathf.Min(run_, 10)] / 12f), .005f, f.p.x / 10); if (!preview || f.kind == GEM) Hud.PopWorld("+" + pay, On(f.p, -.5f), .36f, Ink, Paper, .7f, .9f); } run_++;
        }
        void Oiled(Find f) { Snd.Play((int)Sfx.Oil, .8f); pingT = 1; Crumbs(f.p, 8, Lamp, 2.5f); } void Crushed(Rock r) { Snd.Play((int)Sfx.Rock, .9f, 1, .06f); Rig.Shake(.35f); Crumbs(r.p, 14, C("#5b4a3a"), 4); run_ = 0; } void Bitten(Worm w) { Snd.Play((int)Sfx.Worm, .9f); Rig.Shake(.35f); run_ = 0; }
        static string Name(Gift g) => g switch { Gift.Crew => "ONE MORE\nMINER", Gift.Drill => "WIDER\nDRILL", Gift.Oil => "FULL\nLAMP", Gift.Magnet => "STRONG\nMAGNET", _ => "BETTER\nPRICES" };
        void Chosen(Fork f, Gift g) { Snd.Play((int)Sfx.Bell, .8f); Say(Name(g).Replace('\n', ' '), "", 1.5f); if (g == Gift.Oil) pingT = 1; } void Ended() { Snd.Duck(.35f, 1, .3f); Snd.Play((int)(all ? Sfx.All : Sfx.End), .85f); }
        void Lively(float dt)
        {
            if (dt <= 0) return; wordT -= dt; pingT = Mathf.MoveTowards(pingT, 0, dt * 2); foreach (var f in forks) if (f.done) f.t += dt; if (over) return; if (Zone != zoneWas) zoneWas = Zone;
            if (dig > 0 && Real > boreAt) { boreAt = Real + .19f; Snd.Play((int)Sfx.Bore, .16f, 1 + .25f * dig / DEEP, .1f, x / 12); Crumbs(new Vector2(x + Random.Range(-.3f, .3f), dig + .3f), 1, C("#6b4a2c"), 2); } if (oil < .25f && Real > lowAt) { lowAt = Real + Mathf.Lerp(.28f, .6f, oil * 4); Snd.Play((int)Sfx.Low, .6f); }
        }

        // ------------------------------------------------------------------ the picture
        void Put(Vector3 p, float turn, float w, float h, Color c, float kind, float a = 0, float b = 0, float lit = 0) => Gfx.Mesh(sheet, Matrix4x4.TRS(p, Quaternion.Euler(0, 0, turn), new Vector3(w, h, 1)), c, new Vector4(a, b, kind, lit), kind < 1.5f ? art.extra : over_, false);
        bool See(float y) => y > dig - High / 2 + Y0 - 1.5f && y < dig + High / 2 + Y0 + 1.5f;
        protected override void Draw()
        {
            Eye(); cam.backgroundColor = Paper; dug.LoadRawTextureData(px); dug.Apply(false); var me = On(new Vector2(x, dig), -.12f);
            Shader.SetGlobalTexture("_ImDug", dug); Shader.SetGlobalVector("_ImAt", new Vector4(dig + Y0, Real, Mathf.Lerp(1.6f, 13, Ease.S(Mathf.Clamp01(oil * 2.2f))), 0)); Shader.SetGlobalVector("_ImMe", new Vector4(me.x, me.y, hurt * 2, over && !all ? 0 : .6f + .4f * Mathf.Clamp01(oil * 3))); Put(new Vector3(0, 0, 1), 0, 14, High + 4, Color.white, 1);
            if (dig < 9) { Put(On(new Vector2(0, -2.0f), .5f), 0, 3.0f, 4.2f, Color.white, 11, Real * 2); Put(On(new Vector2(-3.5f, -.62f), .5f), 0, 1.7f, 1.6f, Color.white, 14); Put(On(new Vector2(3.2f, -.72f), .5f), 0, 2.0f, 1.8f, Color.white, 14); Put(On(new Vector2(-3.3f, 6.6f), .5f), 8, 2.1f, 2.1f, Color.white, 12); }
            foreach (var f in finds) { if (f.gone || !See(f.p.y)) continue; var p = On(f.p, f.kind == TREASURE ? .02f : 0); if (f.kind == NUGGET) Put(p, 0, .66f, .66f, FIND[f.colour], 2, f.p.y * 7); else if (f.kind == GEM) Put(p, 0, .92f, .92f, FIND[f.colour], 3, f.p.y); else if (f.kind == CAN) { Put(p + new Vector3(0, 0, .02f), 0, 2.3f, 2.3f, Paper.A(.85f), 15); Put(p, Mathf.Sin(Real * 4) * 6, 1.15f, 1.15f, Lamp, 4); } else { Put(p + new Vector3(0, 0, .02f), 0, 4.2f, 4.2f, Paper.A(.9f), 15); Put(p, Mathf.Sin(Real * 2) * 4, 1.9f, 1.9f, RARE[f.colour], 8, f.colour); } }
            foreach (var r in rocks) if (!r.gone && See(r.p.y)) Put(On(r.p), 0, r.r * 2.3f, r.r * 2.3f, Color.white, 5, r.turn); foreach (var w in worms) if (See(w.y)) for (int i = 6; i >= 0; i--) { var a = w.At(time, i * .16f); var b = w.At(time, i * .16f - .05f); float s = i == 0 ? 1.12f : .92f - .06f * i; Put(On(a, -.02f - .002f * (6 - i)), Mathf.Atan2(-(b.y - a.y), Mathf.Abs(b.x - a.x)) * Mathf.Rad2Deg * (b.x > a.x ? 1 : -1), s, s, Color.white, 9, i == 0 ? 1 : 0, b.x > a.x ? 1 : -1, w.hit ? .25f : 0); }
            foreach (var f in forks) if (See(f.y) && f.t < 1.2f) for (int i = -1; i <= 1; i += 2) { bool took = f.done && f.side == i; if (f.done && !took) continue; var p = On(new Vector2(i * 2.45f, f.y - (took ? 1.4f * Ease.Out(Mathf.Clamp01(f.t * 2)) : 0)), -.04f); float a = took ? Mathf.Clamp01((1.2f - f.t) * 3) : 1; Put(p, i * 1.2f, 4.1f, 2.5f, Color.white.A(a), 10, 2.05f, 1.25f, took ? .7f : 0); var g = i < 0 ? f.l : f.r; var q = p + new Vector3(-1.30f, 0, -.01f); if (g == Gift.Crew) Put(q, 0, 1.4f, 1.4f, FIND[2].A(a), 7, Real * 9, 1); else if (g == Gift.Drill) Put(q, 0, 1.2f, 1.45f, Red.A(a), 6, Real * 9); else if (g == Gift.Oil) Put(q, 0, 1.3f, 1.3f, Lamp.A(a), 4); else if (g == Gift.Magnet) Put(q, 0, 1.2f, 1.2f, Color.white.A(a), 13); else Put(q, 0, 1.2f, 1.2f, FIND[3].A(a), 3, 0); }
            if (dig > DEEP - 16) { var p = On(new Vector2(0, DEEP + 2.2f), .02f); Put(p + new Vector3(0, 0, .02f), 0, 12, 12, Lamp.A(.9f), 15); float s = 4.4f + .2f * Mathf.Sin(Real * 5); Put(p, 0, s, s, RARE[5], 8, 5); }
            for (int i = crew.Count - 1; i >= 0; i--) { var c = crew[i]; Put(On(c.p, -.08f - .002f * i), 0, .98f, .98f, FIND[(i + 2) % 5], 7, Real * 11 + i, c.face, 0); } float lean = Mathf.Clamp((aim - x) * 14, -22, 22), sz = 1.95f * Wide / .5f; Put(me, lean + (hurt > 0 ? Mathf.Sin(Real * 80) * 6 : 0), sz, sz * 1.2f, Red, 6, over ? 0 : Real * 14, 0, hurt > 0 ? .3f * hurt : 0); HudDraw();
        }
        void HudDraw()
        {
            float hy = Hud.Top + 14; var halo = Paper.A(.9f); string sc = Score.ToString(); Hud.Box(206, hy, 142, 40, 9, Paper, Ink); Hud.Box(206, hy, 132, 31, 5, Paper, Ink); Hud.Text(sc, 206, hy + 1, Mathf.Min(27, 116 / Hud.Width(sc, 1)), Ink, Color.clear);
            // the lamp
            float k = Mathf.Clamp01(oil); bool low = oil < .25f && Mathf.Sin(Real * 14) > 0; Hud.Box(70, hy, 108, 21, 5, Paper, Ink); if (k > .03f) Hud.Box(20 + 100 * k / 2, hy, 100 * k, 13, 3, Color.Lerp(low ? Red : C("#f0a818"), Color.white, pingT * .7f), Color.clear); Hud.Text("LAMP", 70, hy + .5f, 13, low ? Paper : Ink, Color.clear); string m = Mathf.Max(0, Mathf.Min(1000, Mathf.RoundToInt(dig * DEEP_M))) + " M"; Hud.Box(345, hy, 98, 21, 5, Paper, Ink); Hud.Text(m, 345, hy + .5f, 14, Ink, Color.clear);
            foreach (var f in forks) if (See(f.y) && !f.done) for (int i = -1; i <= 1; i += 2) { var at = Seen(On(new Vector2(i * 2.45f + .55f, f.y))); float sx = at.x, sy = at.y, fit = PerUnit / 41.2f; if (sy < hy + 40) continue; var l = Name(i < 0 ? f.l : f.r).Split('\n'); for (int j = 0; j < 2; j++) Hud.Text(l[j], sx, sy + (j - .5f) * 25 * fit, Mathf.Min(19, 96 / Hud.Width(l[j], 1)) * fit, Ink, Color.clear); }
            if (Hud.quiet) return; if (over) { if (lone > .4f) { float a = Mathf.Clamp01((lone - .4f) * 2.5f); float y = Hud.H * .52f; Hud.Box(206, y + 10, 368, 138, 12, Paper.A(a), Ink.A(a)); Hud.Box(206, y + 10, 356, 126, 8, Paper.A(a), Ink.A(a)); string e = all ? "ROCK BOTTOM" : "LIGHTS OUT"; Hud.Text(e, 206, y - 18, Mathf.Min(38, 320 / Hud.Width(e, 1)), (all ? Red : Ink).A(a), Color.clear); Hud.Text(how, 206, y + 22, Mathf.Min(17, 320 / Hud.Width(how, 1)), Ink.A(a), Color.clear); string t = nuggets + " FINDS, " + crewGot + " BY THE CREW"; Hud.Text(t, 206, y + 50, Mathf.Min(16, 320 / Hud.Width(t, 1)), Ink.A(a * .8f), Color.clear); } return; }
            float wy = Hud.H / 2 - (Y0 - 3.4f) * PerUnit; if (!Bot && !begun) { float hy2 = Hud.H * .82f; Hud.Box(206, hy2 + 12, 352, 74, 10, Paper, Ink); Hud.Box(206, hy2 + 12, 342, 64, 7, Paper, Ink); Hud.Text("SLIDE TO STEER", 206, hy2, 26, Ink, Color.clear); string l = "FOLLOW THE VEINS, MIND THE ROCKS"; Hud.Text(l, 206, hy2 + 28, 318 / Hud.Width(l, 1), Ink, Color.clear); }
            else if (wordT > 0 && !Bot) { float a = Mathf.Clamp01(wordT * 3); Hud.Text(word, 206, Hud.H * .80f, Mathf.Min(27, 340 / Hud.Width(word, 1)), Red.A(a), halo.A(a)); if (small != "") Hud.Text(small, 206, Hud.H * .80f + 30, 20, Ink.A(a), halo.A(a)); }
        }
        const float DEEP_M = 1000 / DEEP;
    }
}
