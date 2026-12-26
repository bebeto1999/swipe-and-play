using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Clatterline looks and sounds like.</summary>
    public sealed partial class Clatterline
    {
        static readonly Color Ink = Gfx.Hex("#2c1040"), Gold = Gfx.Hex("#ffd23a"), Blue = Gfx.Hex("#62c8ff"), Mint = Gfx.Hex("#7ef0b0");
        static readonly string[] TOY = { "bell", "cups", "jack", "yarn" }, SPINE = { "#c8443c", "#2f7f8f", "#e0a030", "#5a4fae", "#3f8f5a", "#d86a8c" };
        Mesh cloth, sky; float tw1;
        static Color Rainbow(float u) => Color.HSVToRGB(Mathf.Repeat(u, 1), .68f, 1);

        protected override void DefineSounds(Synth s)
        {
            s.Sfx((int)Sfx.Click, .14f, t => (Synth.Sin(t, 523) * Mathf.Exp(-t * 38) + .5f * Synth.Sin(t, 1420) * Mathf.Exp(-t * 90) + Synth.Noise() * Mathf.Exp(-t * 260) * .5f) * .55f);
            s.Sfx((int)Sfx.Bell, 1.0f, t => (Synth.Bell(t, 1175, 2.76f, 1.8f, .35f) + .6f * Synth.Bell(t - .09f, 1175, 2.76f, 1.8f, .4f)) * .38f);
            s.Sfx((int)Sfx.Cups, .8f, t => { float o = 0; for (int i = 0; i < 6; i++) { float q = t - i * .055f - i * i * .006f; if (q > 0) o += (Synth.Sin(q, 760 + 170 * (i * 5 % 4)) * Mathf.Exp(-q * 34) + Synth.Noise() * Mathf.Exp(-q * 90) * .4f) * .42f; } return o; });
            s.Sfx((int)Sfx.Jack, .8f, t => { float f = 240 + 520 * Mathf.Min(1, t * 6) + 90 * Mathf.Sin(t * 46) * Mathf.Exp(-t * 3); ph += f / Synth.RATE; return Mathf.Sin(ph * 6.2832f + .8f * Mathf.Sin(ph * 12.566f)) * Synth.Env(t, .01f, .24f) * .42f; });
            s.Sfx((int)Sfx.Ball, .6f, t => { float o = 0; for (int i = 0; i < 4; i++) { float q = t - .13f * i + .012f * i * i; if (q > 0) o += Synth.Slide(q, 330 + 60 * i, 170, 30) * Mathf.Exp(-q * 20) * (1 - .2f * i); } return o * .5f; });
            s.Sfx((int)Sfx.Gold, 1.4f, t => { float o = 0; for (int i = 0; i < 6; i++) o += Synth.Bell(t - i * .055f, Synth.Hz(74 + new[] { 0, 4, 7, 11, 14, 19 }[i]), 2, 1.4f, .34f); return o * .22f; });
            s.Sfx((int)Sfx.Bump, .22f, t => Synth.Slide(t, 190, 95, 26) * Mathf.Exp(-t * 22) * .8f + Synth.Noise() * Mathf.Exp(-t * 80) * .25f);
            s.Sfx((int)Sfx.Phew, .9f, t => (Synth.Bell(t, 660, 2, 1.2f, .16f) + Synth.Bell(t - .14f, 523, 2, 1.2f, .16f) + Synth.Bell(t - .34f, 784, 2, 1.2f, .25f)) * .34f);
            s.Sfx((int)Sfx.Last, 2.2f, t => Synth.Bell(t, 440, 2.76f, 1.1f, .8f) * .5f + Synth.Bell(t - .02f, 220, 2, .6f, .9f) * .25f);
            s.Sfx((int)Sfx.Shuffle, .07f, t => { float n = Synth.Noise(); hp += (n - hp) * .4f; return (n - hp) * Synth.Env(t, .006f, .016f) * .8f; });
            s.Sfx((int)Sfx.Final, 2.6f, t => { float o = 0; int[] m = { 62, 66, 69, 74, 78, 81, 86 }; for (int i = 0; i < 7; i++) o += Synth.Bell(t - i * .08f, Synth.Hz(m[i]), 2, 1.6f, .7f) + (t > .7f ? Synth.Bell(t - .7f, Synth.Hz(m[i]), 2.76f, 1.2f, .8f) * .6f : 0); return o * .15f; });
            // Quiet clockwork in D: pizzicato, a soft bass and a brushed tick, so the clatter stays in front.
            var m = new Song { bpm = 120, bars = 8, gain = .40f }; int[][] ch = { new[] { 62, 66, 69 }, new[] { 59, 62, 66 }, new[] { 55, 59, 62 }, new[] { 57, 61, 64 } }; int[] arp = { 0, 1, 2, 1, 3, 2, 1, 2 };
            for (int b = 0; b < 8; b++)
            {
                var c = ch[b % 4]; for (int i = 0; i < 8; i++) { int a = arp[(i + b / 4) % 8], k = a == 3 ? c[0] + 12 : c[a]; m.Add(Song.Pluck, b * 4 + i * .5f, .3f, k + 12, i % 4 == 0 ? .30f : .20f, .2f); m.Add(Song.Shaker, b * 4 + i * .5f, .1f, 60, i % 2 == 0 ? .12f : .22f, .05f); } m.Add(Song.Bass, b * 4, 1.4f, c[0] - 24, .5f); m.Add(Song.Bass, b * 4 + 2, .6f, c[0] - 24, .36f); m.Add(Song.Bass, b * 4 + 3, .6f, c[2] - 24, .32f); m.Add(Song.Click, b * 4 + 1, .1f, 60, .10f, .05f); m.Add(Song.Click, b * 4 + 3, .1f, 60, .10f, .05f); foreach (var k in c) m.Add(Song.Pad, b * 4, 3.6f, k, .05f, .5f);
                if (b >= 4) { int[] t = { c[2] + 12, c[1] + 24, c[0] + 24 }; m.Add(Song.Glass, b * 4 + .5f, .5f, t[0], .12f, .3f); m.Add(Song.Glass, b * 4 + 1.5f, .5f, t[1], .12f, .3f); m.Add(Song.Glass, b * 4 + 3, .8f, t[2], .12f, .4f); }
            }
            s.Music(Snd.MUSIC, m);
        }
        float ph, hp;

        protected override void Build()
        {
            sky = Shapes.Sphere(16, 12); cloth = new Mesh { name = "cloth" }; cloth.vertices = new[] { new Vector3(-60, 0, -60), new Vector3(-60, 0, 60), new Vector3(60, 0, 60), new Vector3(60, 0, -60) }; cloth.normals = new[] { Vector3.up, Vector3.up, Vector3.up, Vector3.up }; cloth.triangles = new[] { 0, 1, 2, 0, 2, 3 }; cloth.bounds = new Bounds(Vector3.zero, Vector3.one * 9999);
        }

        protected override void Draw()
        {
            var w = WaveAt; Gfx.World(Gfx.Hex("#7a5a9c"), Gfx.Hex("#3a1f52"), Gfx.Hex("#ffb98a"), Gfx.Hex("#3b1c55"), Gfx.Hex("#3a1a48"), Gfx.Hex("#1a0a26"), 18, 34); Gfx.Sun(new Vector3(.55f, -.68f, .48f), Gfx.Hex("#ffd2a0"), ended && why == "caught" ? Mathf.Max(.55f, 1.05f - endT) : 1.05f, .95f); Gfx.Lamp(w + new Vector3(0, 2.6f, 1), 9, Gfx.Hex("#ffb066"), 1.1f);
            Gfx.One(sky, Matrix4x4.identity, art.sky, false, false); Gfx.One(cloth, Matrix4x4.Translate(new Vector3(0, 0, Mathf.Round(camZ / 8) * 8)), art.extra, false);
            for (int i = 0; i < line.Count; i++)
            {
                var d = line[i]; if (d.p.z < camZ - 8) continue; float up = d.born < -9 ? 1 : Ease.Back((T - d.born) * 7); if (up <= 0) continue; float f = d.fell < 0 ? 0 : Mathf.Min(1, (T - d.fell) * 5.5f), fall = f * f * 66 * (1 - .06f * Mathf.Sin(f * 9)); if (i == line.Count - 1) fall = f * f * 86; var q = Quaternion.Euler(0, d.yaw * Mathf.Rad2Deg, 0) * Quaternion.Euler(fall + (1 - up) * -70, 0, 0); bool hot = d.fell < 0 && gone + i - wave < 1.5f;
                Gfx.Mesh("domino", d.p, q, Vector3.one, Rainbow(hue + d.hue * .012f), new Vector4(hot ? .25f : 0, d.fell >= 0 && T - d.fell < .3f ? .5f * (1 - (T - d.fell) / .3f) : 0, 0, 0));
            }
            Edge(); foreach (var b in blocks) { if (b.kind == 0) { Gfx.Mesh("book", new Vector3(b.x, 0, b.z), Quaternion.identity, new Vector3(b.hx, 1, b.hz / .5f), Gfx.Hex(SPINE[b.look])); if (b.look % 2 == 0) Gfx.Mesh("book", new Vector3(b.x, .46f, b.z), Quaternion.Euler(0, 4 - b.look * 2, 0), new Vector3(b.hx * .92f, .8f, b.hz / .55f), Gfx.Hex(SPINE[(b.look + 3) % 6])); } else Gfx.Mesh("mug", new Vector3(b.x, 0, b.z), Quaternion.Euler(0, b.look * 60, 0), Vector3.one * b.hx, Gfx.Hex(SPINE[b.look])); }
            foreach (var t in toys) Toys(t); if (!ended) { Fx.Quad(w + Vector3.up * .7f, 1.5f, new Color(1, .72f, .35f, .34f)); Fx.Quad(w + Vector3.up * .8f, .5f, new Color(1, .9f, .6f, .5f)); if (!finale) Pen(); } HudDraw();
        }
        /// <summary>Sewing things lie along both borders, out of the line's way.</summary>
        void Edge()
        {
            for (int i = Mathf.FloorToInt((camZ - 9) / 2.7f); i < (camZ + 30) / 2.7f; i++) for (int s = -1; s <= 1; s += 2) { int h = Mathf.Abs(i * 73 + s * 31) % 11; if (h > 7) continue; string[] n = { "button", "star", "spool", "pencil" }; var p = new Vector3(s * (5.5f + h % 3 * .5f), 0, i * 2.7f + h * .16f); Gfx.Mesh(n[h % 4], p, Quaternion.Euler(0, h * 47 + i * 29, 0), Vector3.one * (h % 4 == 3 ? .85f : 1.1f), Rainbow(h * .13f + i * .21f).Mul(.92f)); }
        }
        void Toys(Toy t)
        {
            var p = new Vector3(t.x, 0, t.z); float a = t.t < 0 ? 0 : T - t.t; Color tint = t.gold ? Gold : Color.white; if (t.t < 0 && !t.missed) { float pul = .5f + .5f * Mathf.Sin(T * 5); Fx.Flat(p + Vector3.up * .03f, Vector3.up, 1.0f + .08f * pul, (t.at >= 0 ? Mint : t.gold ? Gold : Color.white).A(t.at >= 0 ? .8f : .35f + .2f * pul), 2); if (t.gold) Fx.Quad(p + Vector3.up * .8f, 1.5f, new Color(1, .75f, .2f, .22f)); }
            if (t.kind == 0) { Gfx.Mesh("bellpost", p, Quaternion.identity, Vector3.one, tint); Gfx.Mesh("bell", p + Vector3.up * 1.45f, Quaternion.Euler(0, 0, a > 0 ? Mathf.Sin(a * 22) * 46 * Mathf.Exp(-a * 1.8f) : 0), Vector3.one, tint); }
            else if (t.kind == 1) { for (int i = 0; i < 6; i++) { int row = i < 3 ? 0 : i < 5 ? 1 : 2, col = i < 3 ? i : i < 5 ? i - 3 : 0; var o = new Vector3((col - (2 - row) * .5f) * .46f, row * .44f, 0); var q = Quaternion.identity; if (a > 0) { float k = Mathf.Min(a, .9f); var v = new Vector3((i * 37 % 7 - 3) * .7f, 2.2f + row * 1.2f, 1.2f + i % 3); o += v * k; o.y = Mathf.Max(.18f, o.y - 7 * k * k); q = Quaternion.Euler(k * 300 * (i % 2 == 0 ? 1 : -1), i * 60, k * 200); } Gfx.Mesh("cup", p + o, q, Vector3.one, t.gold ? Gold : Rainbow(i / 6f)); } }
            else if (t.kind == 2) { Gfx.Mesh("box", p, Quaternion.identity, Vector3.one, tint); float o = a > 0 ? Ease.Elastic(Mathf.Min(1, a * 1.3f)) : 0; Gfx.Mesh("lid", p + new Vector3(0, .82f, .42f), Quaternion.Euler(a > 0 ? 110 * Mathf.Min(1, a * 8) : 0, 0, 0), Vector3.one, tint); if (a > 0) Gfx.Mesh("clown", p + Vector3.up * (.1f + .75f * o), Quaternion.Euler(0, 180, Mathf.Sin(a * 14) * 16 * Mathf.Exp(-a * 1.5f)), new Vector3(1, Mathf.Max(.2f, o), 1), Color.white); }
            else { float roll = a > 0 ? 3.4f * (1 - Mathf.Exp(-a * 1.6f)) : 0, s = t.x > 0 ? 1 : -1; var c = p + new Vector3(s * roll, .5f, roll * .3f); Gfx.Mesh("yarn", c, Quaternion.Euler(0, 0, -s * roll * 115), Vector3.one, t.gold ? Gold : Gfx.Hex("#ff7fa8")); if (a > 0 && a < 2.6f) { float x = s * (roll + 1.4f - 1.2f * Mathf.Sin(Mathf.Min(1, a * 1.6f) * Mathf.PI)); Gfx.Mesh("paw", p + new Vector3(x + s * 1.1f, 0, roll * .3f), Quaternion.Euler(0, s * -90, 0), Vector3.one, Color.white); } }
        }
        void Pen()
        {
            var c = mult == 3 ? Gold : mult == 2 ? Mint : Blue; var p = pen + Quaternion.Euler(0, heading, 0) * Vector3.forward * .35f + Vector3.up * .5f; if (blocked && T - bumpT < .4f) p.x += Mathf.Sin(T * 60) * .06f; Fx.Quad(p, .9f, c.A(.55f)); Fx.Quad(p, .24f, Color.white, 1, .8f); Fx.Flat(p - Vector3.up * .46f, Vector3.up, .7f, c.A(.6f), 2); if (Random.value < .5f) Fx.Add(new Fx.P { pos = p, vel = Random.insideUnitSphere * 1.2f, drag = 2, life = .5f, s0 = .06f, s1 = 0, col = c, kind = 1, add = 1, floor = -99 });
        }
        void HudDraw()
        {
            float top = Hud.Top + 26; Hud.Text(Score.ToString(), 206, top, 40, Color.white, Ink); var c = mult == 3 ? Gold : mult == 2 ? Mint : Blue; float pop = 1 + .5f * Mathf.Exp(-Mathf.Max(0, T - multT) * 7); Hud.Text("x" + mult, 206, top + 42, 26 * pop, c, Ink);
            if (!preview && clock < 4 && !ended && dragged < 60) { float yy = Hud.H - 60; Hud.Text("DRAG: KEEP THE LINE GOING", 206, yy, 20, Color.white, Ink); }
            if (Over && endT > .5f) { Hud.Text(why == "finale" ? "WHAT A LINE!" : "THE WAVE CAUGHT YOU!", 206, Hud.H * .32f, 32, Color.white, Ink); Hud.Text((Count - 1) + " DOMINOES", 206, Hud.H * .32f + 44, 26, Gold, Ink); }
        }
    }
}
