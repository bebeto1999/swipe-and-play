using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Pin Pull looks and sounds like: brushed steel, brass, gold and lava that really flow. Every sound is metal or heat.</summary>
    public sealed partial class PinPull
    {
        enum Sfx { Draw = 1, Tink, Hiss, Sizzle, Cast, Pure, Ruin, Dull, Slide, End, All, Tick }
        static readonly Color Ink = C("#171b22"), Shine = C("#f3f7ff"), Hot = C("#ffd27a"), Red = C("#ff5a2a"); static Color C(string h) => Gfx.Hex(h);
        const int TW = 120, TH = 192, GW = 25, GH = 40; Texture2D flow, warm; Color32[] px, wpx; float[] dens, heat; Mesh sheet; Material over_; readonly Vector4[] wv = new Vector4[16], bv = new Vector4[2]; float tinkAt, hissAt, sizzAt, flash, shakeT, wrongT, wordT; int tinks; bool pureNow; int payNow; Vector2 wrongAt; float slideT; readonly List<int> cast = new();

        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0; float Bar(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) * Mathf.Exp(-t / d) + .45f * Synth.Sin(t, hz * 2.756f) * Mathf.Exp(-t / d * 1.8f) + .25f * Synth.Sin(t, hz * 5.404f) * Mathf.Exp(-t / d * 3.4f)) * Mathf.Min(1, t * 1500);
            s.Sfx((int)Sfx.Draw, .6f, t => { float n = Synth.Noise(); a += (n - a) * .55f; b += (a - b) * .2f; float e = Mathf.Min(1, t * 40) * Mathf.Exp(-Mathf.Max(0, t - .10f) * 22); return (a - b) * e * .7f + Synth.Sin(t, 1900 + 2600 * t) * e * .10f + Bar(t - .13f, 640, .10f) * .55f + Bar(t - .13f, 1710, .16f) * .22f; });
            s.Sfx((int)Sfx.Tink, .5f, t => Bar(t, 880, .10f) * .4f); s.Sfx((int)Sfx.Hiss, .7f, t => { float n = Synth.Noise(); a += (n - a) * .3f; return (n - a) * Mathf.Min(1, t * 30) * Mathf.Exp(-t * 6) * .35f; });
            s.Sfx((int)Sfx.Sizzle, .5f, t => { float n = Synth.Noise(); a += (n - a) * .5f; b += (a - b) * .12f; return (a - b) * (.4f + .6f * Mathf.Abs(Mathf.Sin(t * 130))) * Mathf.Exp(-t * 8) * .55f; });
            s.Sfx((int)Sfx.Cast, 1.8f, t => { float n = Synth.Noise() * Mathf.Exp(-t * 120) * .5f, o = Bar(t, 415, .5f) * .4f; int[] k = { 74, 78, 81, 86 }; for (int i = 0; i < 4; i++) o += Bar(t - .12f - i * .07f, Synth.Hz(k[i]), .55f) * .2f; return n + o; }); s.Sfx((int)Sfx.Pure, 1.4f, t => { float o = 0; int[] k = { 90, 93, 98 }; for (int i = 0; i < 3; i++) o += Bar(t - i * .06f, Synth.Hz(k[i]), .4f) * .16f; return o; });
            s.Sfx((int)Sfx.Ruin, 1.3f, t => (Synth.Slide(t, 180, 62, 9) * .7f + Bar(t, 131, .30f) * .5f + Bar(t, 187, .25f) * .4f) * Mathf.Exp(-t * 2.4f) + Synth.Noise() * Mathf.Exp(-t * 50) * .4f); s.Sfx((int)Sfx.Dull, .2f, t => Bar(t, 220, .035f) * .5f);
            s.Sfx((int)Sfx.Slide, .7f, t => { float n = Synth.Noise(); a += (n - a) * .12f; b += (a - b) * .04f; return (a - b) * Mathf.Sin(Mathf.Min(1, t / .42f) * Mathf.PI) * 1.5f + Bar(t - .42f, 165, .09f) * .8f; }); s.Sfx((int)Sfx.Tick, .08f, t => Bar(t, 1320, .02f) * .5f);
            s.Sfx((int)Sfx.End, 2.0f, t => (Bar(t, 294, .6f) + Bar(t - .22f, 247, .6f) + Bar(t - .44f, 196, .9f)) * .32f); s.Sfx((int)Sfx.All, 3.0f, t => { float o = 0; int[] k = { 62, 69, 74, 78, 81, 86, 90, 93 }; for (int i = 0; i < 8; i++) o += Bar(t - i * .11f, Synth.Hz(k[i]), 1.0f); return o * .17f; });
            // the shop at work: a hammer on the anvil that keeps time, bellows, and a slow bass line on iron
            Song.Voice anvil = (t, hz, len) => Bar(t, hz, .11f), iron = (t, hz, len) => (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2) * Mathf.Exp(-t * 6) + .2f * Synth.Sin(t, hz * 5.4f) * Mathf.Exp(-t * 30)) * Mathf.Exp(-t * 4) * Mathf.Min(1, t * 200), bellows = (t, hz, len) => { float n = Synth.Noise(); b += (n - b) * .05f; return b * Mathf.Sin(Mathf.Clamp01(t / len) * Mathf.PI) * 2.2f; };
            var m = new Song { bpm = 104, bars = 8, gain = .46f }; int[] root = { 38, 38, 41, 43, 38, 38, 45, 43 }; for (int q = 0; q < 8; q++) { int r = root[q]; m.Add(iron, q * 4, .8f, r, .60f, .2f); m.Add(iron, q * 4 + 1.5f, .6f, r, .38f, .2f); m.Add(iron, q * 4 + 2.5f, .6f, r + 7, .42f, .2f); m.Add(iron, q * 4 + 3.5f, .5f, r + 12, .34f, .2f); m.Add(anvil, q * 4 + 1, .4f, 86, .16f, .5f); m.Add(anvil, q * 4 + 3, .4f, 86, .16f, .5f); if (q % 2 == 1) { m.Add(anvil, q * 4 + 3.25f, .3f, 93, .09f, .5f); m.Add(anvil, q * 4 + 3.5f, .3f, 86, .11f, .5f); } if (q % 2 == 0) m.Add(bellows, q * 4, 3.6f, 60, .30f, .3f); }
            s.Music(Snd.MUSIC, m);
        }

        protected override void Build()
        {
            flow = new Texture2D(TW, TH, TextureFormat.RGBA32, false, true) { wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear }; warm = new Texture2D(GW, GH, TextureFormat.RGBA32, false, true) { wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear }; px = new Color32[TW * TH]; wpx = new Color32[GW * GH]; dens = new float[TW * TH * 4]; heat = new float[GW * GH];
            sheet = new Mesh { name = "sheet", vertices = new Vector3[] { new(-.5f, -.5f), new(.5f, -.5f), new(.5f, .5f), new(-.5f, .5f) }, triangles = new[] { 0, 2, 1, 0, 3, 2 } }; sheet.RecalculateBounds(); over_ = new Material(art.extra) { renderQueue = 2900 }; over_.SetFloat("_Src", 5); over_.SetFloat("_Dst", 10); over_.SetFloat("_Zw", 0);
        }
        void Eye() { Rig.hfov = 24; Rig.Look(new Vector3(0, 0, -5 / Mathf.Tan(12 * Mathf.Deg2Rad)), Vector3.zero, Vector3.up); }
        void LookBegin() { Eye(); cast.Clear(); potWas = tickWas = payNow = 0; botT = 0; pureNow = false; wrongAt = Vector2.zero; tinkAt = hissAt = sizzAt = flash = shakeT = wrongT = wordT = 0; tinks = 0; }

        // ------------------------------------------------------------------ what happens
        static readonly int[] UP = { 0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24 }; int potWas;
        void NewPlate() { potWas = 0; tinks = 0; pureNow = false; if (!Bot || plate > 0) Snd.Play((int)Sfx.Slide, .5f); }
        void InPot() { if (inPot > potWas && Real - tinkAt > .055f && wonT <= 0 && lostT <= 0) { tinkAt = Real; float k = Mathf.Clamp01(inPot / (float)Mathf.Max(1, need)); Snd.Play((int)Sfx.Tink, .30f, Mathf.Pow(2, UP[Mathf.Clamp((int)(k * 10), 0, 10)] / 12f), .01f); } potWas = inPot; }
        void Pulled(Bolt b) { Snd.Play((int)Sfx.Draw, .75f, 1, .05f, b.a.x / 12); } void Missed(Vector2 p) { wrongT = .3f; wrongAt = p; Snd.Play((int)Sfx.Dull, .35f); }
        void Burnt(Vector2 p) { if (Real - sizzAt > .06f) { sizzAt = Real; Snd.Play((int)Sfx.Sizzle, .55f, 1, .15f, p.x / 12); } Fx.Burst(new Vector3(p.x, p.y, -.3f), 2, Red.A(.8f), 2.6f, .13f, .5f, 0, 3); }
        void Steam(Vector2 p) { if (Real - hissAt > .07f) { hissAt = Real; Snd.Play((int)Sfx.Hiss, .5f, 1, .1f, p.x / 12); } Fx.Add(new Fx.P { pos = new Vector3(p.x, p.y, -.3f), vel = new Vector3(Random.Range(-.6f, .6f), Random.Range(1.5f, 3), 0), life = Random.Range(.5f, .9f), s0 = .3f, s1 = 1.2f, col = new Color(.85f, .92f, 1, .16f), kind = 0, add = .5f, floor = -9999 }); }
        void Done(int pay, bool pure) { Snd.Play((int)Sfx.Cast, .9f); if (pure) Snd.Play((int)Sfx.Pure, .7f); flash = 1; pureNow = pure; payNow = pay; Rig.Shake(.12f); }
        void Ruined() { Snd.Play((int)Sfx.Ruin, .9f); Rig.Shake(.3f); shakeT = 1; } void Closed() { Snd.Duck(.35f, 1, .3f); Snd.Play((int)(all ? Sfx.All : Sfx.End), .8f); }
        int tickWas; void Lively(float dt) { if (dt <= 0) return; flash = Mathf.MoveTowards(flash, 0, dt * 2); shakeT = Mathf.MoveTowards(shakeT, 0, dt * 2); wrongT -= dt; int k = Mathf.CeilToInt(fuse); if (k < 5 && k != tickWas && !over && wonT <= 0 && lostT <= 0 && entering <= 0) Snd.Play((int)Sfx.Tick, .5f, k == 1 ? 1.5f : 1); tickWas = k; if (wonT > 1.3f && cast.Count <= plate && !over) cast.Add(plate); }

        // ------------------------------------------------------------------ the picture
        void Paint()
        {
            System.Array.Clear(dens, 0, dens.Length); System.Array.Clear(heat, 0, heat.Length); const float S = TW / 10f, RAD = .40f, WR = 1.9f; float y0 = baseY - 1.5f; bool taken = wonT > .28f; float pot = V(0, 2.1f).y;
            foreach (var d in drops)
            {
                if (taken && d.kind == GOLD && Mathf.Abs(d.p.x) < 1.5f && d.p.y < pot) continue; float fx = (d.p.x + 5) * S - .5f, fy = (d.p.y - y0) * S - .5f, r = RAD * S; int x0 = Mathf.Max(0, Mathf.CeilToInt(fx - r)), x1 = Mathf.Min(TW - 1, Mathf.FloorToInt(fx + r)), ya = Mathf.Max(0, Mathf.CeilToInt(fy - r)), yb = Mathf.Min(TH - 1, Mathf.FloorToInt(fy + r));
                for (int y = ya; y <= yb; y++) for (int x = x0; x <= x1; x++) { float q = 1 - ((x - fx) * (x - fx) + (y - fy) * (y - fy)) / (r * r); if (q > 0) dens[(y * TW + x) * 4 + d.kind] += q * q; }
                if (d.kind != LAVA) continue; const float W = GW / 10f; fx = (d.p.x + 5) * W - .5f; fy = (d.p.y - y0) * W - .5f; r = WR * W; for (int y = Mathf.Max(0, (int)(fy - r)); y <= Mathf.Min(GH - 1, (int)(fy + r) + 1); y++) for (int x = Mathf.Max(0, (int)(fx - r)); x <= Mathf.Min(GW - 1, (int)(fx + r) + 1); x++) { float q = 1 - ((x - fx) * (x - fx) + (y - fy) * (y - fy)) / (r * r); if (q > 0) heat[y * GW + x] += q * q * .045f; }
            }
            for (int i = 0; i < px.Length; i++) { int k = i * 4; px[i] = new Color32(B(dens[k]), B(dens[k + 1]), B(dens[k + 2]), B(dens[k + 3])); } for (int i = 0; i < wpx.Length; i++) { byte v = (byte)Mathf.Min(255, heat[i] * 127); wpx[i] = new Color32(v, v, v, 255); } flow.SetPixels32(px); flow.Apply(false); warm.SetPixels32(wpx); warm.Apply(false);
        }
        static byte B(float v) => (byte)Mathf.Min(255, v * 85);
        void Put(Vector3 p, float turn, float w, float h, Color c, Vector4 fx, bool top = true) => Gfx.Mesh(sheet, Matrix4x4.TRS(p, Quaternion.Euler(0, 0, turn), new Vector3(w, h, 1)), c, fx, top ? over_ : art.extra, false);
        float ShelfY => (baseY - .75f - High / 2) / 2; bool Shelf => baseY - .75f + High / 2 > 1.5f; Vector3 Socket(int i) { bool two = baseY - .75f + High / 2 > 2.4f; return two ? new Vector3((i % 6 - 2.5f) * 1.45f, ShelfY + (i < 6 ? .58f : -.58f), -.02f) : new Vector3((i - 5.5f) * .76f, ShelfY, -.02f); } float SocketR => baseY - .75f + High / 2 > 2.4f ? .44f : .32f;
        protected override void Draw()
        {
            Eye(); cam.backgroundColor = C("#596069"); Paint(); float off = entering > 0 ? Ease.S(Mathf.Clamp01(entering)) * 11 : wonT > 1.2f && !over ? -Ease.S(Mathf.Clamp01((wonT - 1.2f) / .3f)) * 11 : 0; if (lostT > 0) off += Mathf.Sin(Real * 70) * .06f * shakeT;
            for (int i = 0; i < 16; i++) wv[i] = i < walls.Count ? new Vector4(walls[i].a.x, walls[i].a.y, walls[i].b.x, walls[i].b.y) : new Vector4(99, 99, 99, 98); for (int i = 0; i < 2; i++) bv[i] = i < solid.Count ? solid[i] : new Vector4(98, 98, 99, 99); Shader.SetGlobalTexture("_PpFlow", flow); Shader.SetGlobalTexture("_PpWarm", warm); Shader.SetGlobalVectorArray("_PpWall", wv); Shader.SetGlobalVectorArray("_PpBox", bv); Shader.SetGlobalVector("_PpAt", new Vector4(off, baseY, baseY + TALL * sy, Real)); Shader.SetGlobalVector("_PpMore", new Vector4(walls.Count, flash * .8f, 0, 0));
            Put(new Vector3(0, 0, .1f), 0, 14, High + 4, Color.white, new Vector4(0, 0, 1, 0), false); var o = new Vector3(off, 0, 0);
            foreach (var b in bolts)
            {
                var tip = Vector2.Lerp(b.end, b.a, Ease.S(b.open)); var mid = (Vector3)((b.a + tip) / 2) + o; var e = tip - b.a; float len = e.magnitude, turn = Mathf.Atan2(b.b.y - b.a.y, b.b.x - b.a.x) * Mathf.Rad2Deg; float call = !Bot && !begun && plate == 0 ? .5f + .5f * Mathf.Sin(Real * 6) : 0;
                if (len > .05f) { Put(mid + new Vector3(.10f, -.22f, .02f), turn, len + .5f, .62f, new Color(0, 0, 0, .55f), new Vector4(0, 0, 5, 0)); Put(mid, turn, len + 2 * BOLT, 2 * BOLT, Hot, new Vector4(len, BOLT, 2, call * .35f)); }
                var cap = (Vector3)b.a + o; Put(cap + new Vector3(.07f, -.13f, .01f), 0, 1.05f, 1.05f, new Color(0, 0, 0, .6f), new Vector4(0, 0, 5, 0)); Put(cap + new Vector3(0, 0, -.01f), 0, .74f, .74f, b.drawn ? new Color(.62f, .62f, .66f) : Color.white, new Vector4(turn * Mathf.Deg2Rad + Ease.S(b.open) * 1.57f, call, 4, 0));
            }
            // the mark to fill up to: a notch on each side of the mould
            float full = V(0, .1f).y + WALL + need * .0865f / (3 - 2 * WALL); for (int i = -1; i <= 1; i += 2) { var q = new Vector3(i * 1.5f + off, full, -.05f); Put(q, 0, .42f, .11f, Hot, new Vector4(.31f, .055f, 2, inPot >= need ? 1.2f : .25f)); }
            if (Shelf) for (int i = 0; i < PLATES; i++) { var q = Socket(i); float r = SocketR * 2; if (cast.Contains(i)) { Put(q + new Vector3(.05f, -.09f, 0), 0, r * 1.15f, r * 1.15f, new Color(0, 0, 0, .5f), new Vector4(0, 0, 5, 0)); Put(q, 0, r, r, Hot, new Vector4(i, i * .3f, 3, 0)); } else Put(q, 0, r, r, Color.white, new Vector4(i, 0, 6, 0)); }
            if (wonT > .25f && cast.Count <= plate) { float up = Ease.Back(Mathf.Clamp01((wonT - .25f) / .35f)), fly = Ease.S(Mathf.Clamp01((wonT - .95f) / .35f)); var a = new Vector3(0, V(0, 1).y, -.4f); var m = new Vector3(0, V(0, 4.6f).y, -.4f); var z = Shelf ? Socket(plate) : new Vector3(4.3f, High / 2 - 2, -.4f); var q = Vector3.Lerp(Vector3.Lerp(a, m, up), z, fly); float r = Mathf.Lerp(Mathf.Lerp(.7f, 3.3f, up), Shelf ? SocketR * 2 : .4f, fly); Put(q + new Vector3(.12f, -.25f, .05f), 0, r * 1.25f, r * 1.25f, new Color(0, 0, 0, .6f), new Vector4(0, 0, 5, 0)); Put(q, Mathf.Sin(wonT * 5) * 5 * (1 - fly), r, r, Hot, new Vector4(plate, wonT * .35f, 3, Mathf.Max(0, .5f - wonT) * 1.6f)); }
            foreach (var d in drops) if (d.kind == LAVA && Random.value < .004f) Fx.Burst(new Vector3(d.p.x + off, d.p.y, -.2f), 1, Red.A(.9f), 1.6f, .09f, .8f, 0, -2); if (wrongT > 0) Fx.Quad(new Vector3(wrongAt.x, wrongAt.y, -.3f), .5f + (.3f - wrongT) * 2, Shine.A(wrongT), 2); HudDraw(off);
        }
        /// <summary>Cut into the steel: the dark of the groove, and light on its lower lip.</summary>
        static void Cut(string s, float x, float y, float size, float align = .5f, float k = 1) { Hud.Text(s, x + .4f, y + 1.3f, size, Shine.A(.75f * k), Color.clear, align); Hud.Text(s, x, y, size, Ink.A(.93f * k), Color.clear, align); }
        static void Fit(string s, float x, float y, float size, float wide) => Cut(s, x, y, Mathf.Min(size, wide / Hud.Width(s, 1)));
        void HudDraw(float off)
        {
            float hy = Hud.Top + 12; string sc = Score.ToString(); Cut(sc, 206, hy, Mathf.Min(34, 170 / Hud.Width(sc, 1))); for (int i = 0; i < MOST - 1; i++) { float x = 26 + i * 30; bool on = i < spare; Hud.Box(x, hy, 22, 16, 3, on ? Ink : Ink.A(.25f), Shine.A(.5f)); if (on) Hud.Box(x, hy + 2, 15, 9, 2, C("#e9a61c"), Color.clear); } Cut((plate + 1) + "/" + PLATES, 394, hy, 19, 1);
            // the time: a strip of steel that is white hot, and cools
            float k = Mathf.Clamp01(fuse / fuseAll), wide = 330; Hud.Box(206, hy + 30, wide + 8, 13, 6.5f, Ink, Shine.A(.5f)); var heat = k > .5f ? Color.Lerp(C("#ffb52e"), C("#fff0c0"), (k - .5f) * 2) : Color.Lerp(C("#c21d0a"), C("#ffb52e"), k * 2); if (k > .02f) Hud.Box(206 - wide / 2 + wide * k / 2, hy + 30, wide * k, 7, 3.5f, heat, Color.clear);
            if (solid.Count > 0 && Mathf.Abs(off) < 10) { var b = solid[0]; var c = Seen(new Vector3((b.x + b.z) / 2 + off, (b.y + b.w) / 2)); string[] say = plate == 0 ? new[] { "TAP", "THE", "PIN" } : plate == 1 ? new[] { "KEEP", "LAVA", "OUT" } : plate == 3 ? new[] { "MIND", "THE", "SLOPE" } : plate == 6 ? new[] { "WATER", "COOLS", "LAVA" } : new[] { "CAST", (plate + 1).ToString(), "OF 12" }; if (!Bot || plate > 3) for (int i = 0; i < 3; i++) Fit(say[i], c.x, c.y + (i - 1) * 36, 27, 96); if (plate == 0 && solid.Count > 1) { b = solid[1]; c = Seen(new Vector3((b.x + b.z) / 2 + off, (b.y + b.w) / 2)); string[] t = { "FILL", "THE", "MOULD" }; for (int i = 0; i < 3; i++) Fit(t[i], c.x, c.y + (i - 1) * 36, 27, 96); } }
            if (Hud.quiet) return; float my = Hud.H * .5f; var edge = Ink.A(.92f); if (over) { if (lone > .4f) { float a = Mathf.Clamp01((lone - .4f) * 2.5f); string end = all ? "ALL CAST" : "SHOP CLOSED"; Hud.Box(206, my + 12, 372, 118, 14, Ink.A(.88f * a), Shine.A(.5f * a)); Hud.Text(end, 206, my - 8, Mathf.Min(40, 336 / Hud.Width(end, 1)), Hot.A(a), Color.clear); string l = all ? "TWELVE PIECES OF GOLD" : how; Hud.Text(l, 206, my + 38, Mathf.Min(18, 330 / Hud.Width(l, 1)), Shine.A(a), Color.clear); } return; }
            if (wonT > .3f && wonT < 1.25f) { float py = Seen(new Vector3(0, V(0, 2.4f).y)).y; Hud.Text("+" + payNow, 206, py, 36, Hot, edge); if (pureNow) Hud.Text("EVERY DROP", 206, py + 32, 18, Shine, edge); } if (lostT > 0) { Hud.Box(206, my, 372, 56, 12, Ink.A(.88f), Red.A(.8f)); Hud.Text(why, 206, my, Mathf.Min(24, 340 / Hud.Width(why, 1)), Shine, Color.clear); }
        }
    }
}
