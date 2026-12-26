using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Snowplop looks and sounds like.</summary>
    public sealed partial class Snowplop
    {
        static readonly Color Ink = Gfx.Hex("#22306b"), Gold = Gfx.Hex("#ffd23a"), Ice = Gfx.Hex("#8fd8ff");
        static readonly string[] MESH = { "twig", "carrot", "hat", "scarf", "sledge", "penguin", "rock", "logs", "fir", "kicker", "sledge" };
        const int TW = 64, TH = 512, COLS = 30; const float MAPX = 1.35f;
        Mesh hill, trail, sky; Material snow, groove; Texture2D map; int seen, trailN; readonly Vector3[] tp = new Vector3[90]; readonly float[] tw = new float[90]; float flurry, flake, puff; float w1, w2;
        readonly List<Vector3> v = new(), nn = new(); readonly List<Vector2> uv = new(); readonly List<int> tri = new();

        protected override void DefineSounds(Synth s)
        {
            // sleigh bells: a handful of high partials that beat against each other
            s.Sfx((int)Sfx.Pick, .35f, t => (Synth.Bell(t, 1568, 1.51f, 1.2f, .10f) + Synth.Bell(t - .03f, 2093, 1.37f, 1.4f, .09f) + .6f * Synth.Bell(t - .06f, 2637, 1.2f, 1, .08f)) * .26f);
            s.Sfx((int)Sfx.Knock, .4f, t => Synth.Slide(t, 210, 80, 24) * Mathf.Exp(-t * 14) * .8f + Synth.Noise() * (Mathf.Exp(-t * 50) * .5f + Synth.Env(t, .03f, .08f) * .22f));
            s.Sfx((int)Sfx.Hiss, .9f, t => { float n = Synth.Noise(); w1 += (n - w1) * .5f; return (n - w1) * Synth.Env(t, .02f, .26f) * .9f; });
            s.Sfx((int)Sfx.Plop, 1.0f, t => { w2 += (Synth.Noise() - w2) * .10f; return Synth.Slide(t, 130, 44, 12) * Mathf.Exp(-t * 6) * .95f + w2 * Synth.Env(t, .01f, .15f) * 1.5f; });
            s.Sfx((int)Sfx.Fly, .9f, t => Synth.Slide(t, 330, 880, 3.2f) * Synth.Env(t, .06f, .28f) * .30f * (1 + .3f * Synth.Sin(t, 9)));
            s.Sfx((int)Sfx.Gold, 1.1f, t => { float o = 0; for (int i = 0; i < 4; i++) o += Synth.Bell(t - i * .07f, Synth.Hz(76 + new[] { 0, 3, 7, 12 }[i]), 2, 1.3f, .30f); return o * .22f; });
            s.Sfx((int)Sfx.Wake, .35f, t => (Synth.Slide(t, 300, 900, 18) * Mathf.Exp(-t * 14) + .6f * Synth.Slide(t - .12f, 420, 1200, 18) * (t > .12f ? Mathf.Exp(-(t - .12f) * 16) : 0)) * .5f);
            // the snowman's own tune, a small brass band
            s.Sfx((int)Sfx.Tune, 2.6f, t => { int[] m = { 60, 60, 64, 67, 64, 67, 72 }; float[] at = { 0, .18f, .36f, .54f, .90f, 1.08f, 1.26f }, ln = { .15f, .15f, .15f, .30f, .15f, .15f, .80f }; float o = 0; for (int i = 0; i < 7; i++) { float q = t - at[i]; if (q < 0 || q > ln[i] + .2f) continue; float e = Mathf.Min(1, q * 45) * (q < ln[i] ? 1 : 1 - (q - ln[i]) / .2f), hz = Synth.Hz(m[i]); for (int k = 1; k < 7; k++) o += Synth.Sin(q, hz * k * (1 + .003f * Mathf.Sin(q * 34))) / k * Mathf.Min(1, q * 60 / k) * e * .15f; for (int k = 1; k < 4; k++) o += Synth.Sin(q, hz * .5f * k) / k * e * .10f; } return o; });
            s.Sfx((int)Sfx.Pop, .18f, t => Synth.Slide(t, 900, 260, 30) * Mathf.Exp(-t * 26) * .6f);
            s.Sfx((int)Sfx.Thud, .4f, t => Synth.Slide(t, 150, 60, 20) * Mathf.Exp(-t * 12) * .8f + Synth.Noise() * Synth.Env(t, .005f, .05f) * .35f);
            // snow under a rolling weight: soft noise broken into crunches
            float a1 = 0, a2 = 0, g = 0; int hold = 0; s.Sfx(ROLL, 2f, t => { if (--hold <= 0) { hold = 260 + (int)(Mathf.Abs(Synth.Noise()) * 900); g = .25f + Mathf.Abs(Synth.Noise()); } a1 += (Synth.Noise() * g - a1) * .16f; a2 += (a1 - a2) * .5f; return a2 * 1.9f * Mathf.Min(1, Mathf.Min(t, 2 - t) * 12 + .4f); });
            // A sleigh trot: bells on every eighth, tuba and off-beat, a clear tune in F.
            var m = new Song { bpm = 138, bars = 8, gain = .40f }; int[][] ch = { new[] { 53, 57, 60 }, new[] { 50, 53, 57 }, new[] { 58, 62, 65 }, new[] { 55, 60, 64 } };
            int[] tune = { 72, -1, 77, 76, 77, -1, 72, -1, 69, -1, 74, 72, 69, -1, 65, -1, 70, -1, 74, 72, 70, -1, 74, -1, 72, 70, 67, 64, 67, -1, 72, -1 };
            for (int b = 0; b < 8; b++)
            {
                var c = ch[b % 4]; for (int i = 0; i < 4; i++) { m.Add(Song.Bass, b * 4 + i, .5f, c[0] - 12 + (i % 2 == 0 ? 0 : 7) - (c[0] > 56 ? 12 : 0), i % 2 == 0 ? .55f : .38f); foreach (var k in c) m.Add(Song.Pluck, b * 4 + i + .5f, .14f, k + 12, .13f, .1f); m.Add(Song.Glass, b * 4 + i, .1f, 101, .05f, .15f); m.Add(Song.Glass, b * 4 + i + .5f, .1f, 98, .035f, .12f); m.Add(Song.Shaker, b * 4 + i + .5f, .1f, 60, .35f, .05f); }
                m.Add(Song.Kick, b * 4, .2f, 40, .45f); m.Add(Song.Kick, b * 4 + 2, .2f, 40, .38f); for (int i = 0; i < 8; i++) { int k = tune[(b * 8 + i) % 32]; if (k > 0) m.Add(b < 4 ? Song.Marimba : Song.Glass, b * 4 + i * .5f, .4f, k, b < 4 ? .34f : .15f, .2f); }
            }
            s.Music(Snd.MUSIC, m);
        }

        protected override void Build()
        {
            hill = new Mesh { name = "hill", indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 }; trail = new Mesh { name = "trail" }; trail.MarkDynamic(); sky = Shapes.Sphere(24, 16); map = new Texture2D(TW, TH, TextureFormat.RGBA32, false, true) { wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear };
            snow = art.extra; snow.SetFloat("_Mode", 0); groove = new Material(art.extra); groove.SetFloat("_Mode", 1); snow = new Material(art.extra); snow.SetTexture("_Map", map);
        }
        /// <summary>The ground everywhere: the run, its lip, and the yard below it.</summary>
        float Floor(float px, float at) { float h = Ground(px, Mathf.Min(at, L)), y = Yard.y; if (at <= L + .6f) return h; float o = Mathf.Max(0, Mathf.Abs(px) - 6); return Mathf.Lerp(h, y + .10f * o + .05f * Mathf.Sin(px * .5f + at * .3f), Ease.S((at - L - .6f) / 2.2f)); }
        void DrawHill()
        {
            v.Clear(); nn.Clear(); uv.Clear(); tri.Clear(); int rows = 0; float step = .55f, end = L + 60; for (float at = -9; at < end; at += at > L - 1 && at < L + 4 ? .25f : at > L + 4 ? 1.6f : step, rows++) for (int c = 0; c <= COLS; c++)
            {
                float u = c / (float)COLS * 2 - 1, w = Wide(at), half = w * 1.1f + 24; float px = Mathf.Sign(u) * (Mathf.Abs(u) < .6f ? Mathf.Abs(u) / .6f * w * 1.2f : Mathf.Lerp(w * 1.2f, half, Mathf.Pow((Mathf.Abs(u) - .6f) / .4f, 1.7f))); v.Add(new Vector3(px, Floor(px, at), at));
                const float e = .15f; nn.Add(new Vector3(Floor(px - e, at) - Floor(px + e, at), 2 * e, Floor(px, at - e) - Floor(px, at + e)).normalized); uv.Add(new Vector2(px / (w * MAPX) * .5f + .5f, at / L));
            }
            for (int y = 0; y < rows - 1; y++) for (int c = 0; c < COLS; c++) { int o = y * (COLS + 1) + c; tri.Add(o); tri.Add(o + COLS + 1); tri.Add(o + 1); tri.Add(o + 1); tri.Add(o + COLS + 1); tri.Add(o + COLS + 2); }
            hill.Clear(); hill.SetVertices(v); hill.SetNormals(nn); hill.SetUVs(0, uv); hill.SetTriangles(tri, 0); hill.bounds = new Bounds(Vector3.zero, Vector3.one * 9999);
            // the map says where powder and ice lie: .5 is their edge
            var px8 = new Color32[TW * TH]; for (int y = 1; y < TH - 1; y++) { float at = (y + .5f) / TH * L, w = Wide(at) * MAPX; for (int xx = 1; xx < TW - 1; xx++) { float px = ((xx + .5f) / TW * 2 - 1) * w, a = 0, b = 0; foreach (var p in patches) { float dx = (px - p.x) / p.rx, dz = (at - p.z) / p.rz, q = Mathf.Clamp01(1.5f - Mathf.Sqrt(dx * dx + dz * dz)); if (p.ice) b = Mathf.Max(b, q); else a = Mathf.Max(a, q); } px8[y * TW + xx] = new Color32((byte)(a * 255), (byte)(b * 255), 0, 255); } }
            map.SetPixels32(px8); map.Apply(false);
        }
        void Trail(int on)
        {
            if (air > 0) return; var c = new Vector3(x, Ground(x, z) + .012f + .010f * r, z); if (trailN > 0 && (c - tp[trailN - 1]).magnitude < r * .28f) return;
            if (trailN == tp.Length) { System.Array.Copy(tp, 1, tp, 0, trailN - 1); System.Array.Copy(tw, 1, tw, 0, trailN - 1); trailN--; } tp[trailN] = c; tw[trailN++] = r * (on < 0 ? .12f : on > 0 ? .82f : .60f);
        }
        void DrawTrail()
        {
            if (trailN < 3 || st != St.Roll && st != St.Fly) return; v.Clear(); nn.Clear(); uv.Clear(); tri.Clear();
            for (int i = 0; i < trailN; i++) { var d = tp[Mathf.Min(i + 1, trailN - 1)] - tp[Mathf.Max(i - 1, 0)]; d.y = 0; var s = Vector3.Cross(Vector3.up, d.normalized) * tw[i]; var a = tp[i] - s; var b = tp[i] + s; a.y = Ground(a.x, a.z) + .012f + .01f * tw[i]; b.y = Ground(b.x, b.z) + .012f + .01f * tw[i]; v.Add(a); v.Add(b); nn.Add(Vector3.up); nn.Add(Vector3.up); uv.Add(new Vector2(-1, 0)); uv.Add(new Vector2(1, 0)); if (i > 0) { int o = i * 2; tri.Add(o - 2); tri.Add(o); tri.Add(o - 1); tri.Add(o - 1); tri.Add(o); tri.Add(o + 1); } }
            trail.Clear(); trail.SetVertices(v); trail.SetNormals(nn); trail.SetUVs(0, uv); trail.SetTriangles(tri, 0); trail.bounds = new Bounds(Vector3.zero, Vector3.one * 9999); Gfx.One(trail, Matrix4x4.identity, groove, false);
        }
        void Spray(float dt) { puff += dt * 34; while (puff > 1) { puff--; float s = Random.value < .5f ? -1 : 1; Fx.Add(new Fx.P { pos = new Vector3(x + s * r * .45f, Ground(x, z) + r * .12f, z + r * .1f), vel = new Vector3(s * Random.Range(.4f, 1.3f), Random.Range(.6f, 1.6f), Random.Range(.2f, .8f) * Speed * .4f) * (.5f + r), grav = 4 * (.5f + r), drag = 1.5f, life = .5f, s0 = .10f + .12f * r, s1 = .20f + .22f * r, col = new Color(1, 1, 1, .7f), kind = 7, floor = -9999 }); } }
        /// <summary>Snowfall round the camera, smoke and sparks of the fires, and the quick white-out when a new ball starts.</summary>
        void Lively(float dt)
        {
            flurry = Mathf.MoveTowards(flurry, 0, dt * 2.2f); if (ducked > 0 && (ducked -= dt) <= 0) Snd.Duck(1, 1, .4f);
            flake += dt * 26; var f = Rig.rot * Vector3.forward; while (flake > 1) { flake--; float d = Random.Range(4f, 14f); Fx.Add(new Fx.P { pos = camP + f * d + new Vector3(Random.Range(-.5f, .5f) * d, Random.Range(.1f, .9f) * d, 0), vel = new Vector3(Random.Range(-.3f, .3f), -.8f, st == St.Roll ? Speed * .35f : 0), life = 2.2f, s0 = .009f + .003f * d, s1 = .008f + .003f * d, col = new Color(1, 1, 1, .85f), kind = 1, floor = -9999 }); }
            foreach (var i in items) if (i.k == K.Fire && !i.gone && i.z > z - 3 && i.z < z + 26 && Random.value < dt * 16) { var at = new Vector3(i.x + Random.Range(-.4f, .4f) * i.s, Ground(i.x, i.z) + i.s * .9f, i.z); Fx.Add(new Fx.P { pos = at, vel = new Vector3(Random.Range(-.3f, .3f), Random.Range(1.2f, 2.4f), 0), drag = .6f, life = Random.Range(.5f, 1.1f), s0 = .05f * (1 + i.s), s1 = 0, col = Gfx.Hex("#ffb050"), kind = 1, add = 1, floor = -9999 }); }
        }

        Vector3 lamp;
        protected override void Draw()
        {
            if (drawnHill != hillNo) { drawnHill = hillNo; DrawHill(); }
            var moon = new Vector3(-.15f, .235f, .95f).normalized; Gfx.World(Gfx.Hex("#6f88dc"), Gfx.Hex("#4a4f9c"), Gfx.Hex("#a9c6ff"), Gfx.Hex("#3a3f92"), Gfx.Hex("#6d7fce"), Gfx.Hex("#c99ac4"), 10 + 14 * camR, 70 + 40 * camR); Gfx.Sun(new Vector3(.55f, -.75f, .25f), Gfx.Hex("#ffd9c0"), .92f, .85f);
            Gfx.One(sky, Matrix4x4.identity, art.sky, false, false); Gfx.One(hill, Matrix4x4.identity, snow, false); DrawTrail();
            var far = camP + moon * 150; Fx.Quad(far, 42, new Color(.75f, .8f, 1, .34f)); Fx.Quad(far, 10.5f, new Color(1, .97f, .86f, 1), 1, 0);
            while (seen < items.Count && items[seen].z < camP.z - 2.5f) seen++; float best = 1e9f, reach = st == St.Roll ? camP.z + 34 + 30 * camR : 1e9f; lamp = new Vector3(0, -999, 0);
            for (int k = seen; k < items.Count; k++)
            {
                var i = items[k]; if (i.gone) continue; if (i.z > reach) break; float y = Floor(i.x, i.z); var p = new Vector3(i.x, y, i.z); float since = T - i.hit, wob = since < .8f ? Mathf.Sin(since * 26) * Mathf.Exp(-since * 5) * 14 : 0, s = i.s;
                if (i.k <= K.Penguin) { bool fits = s < r; float b = Mathf.Sin(T * 3 + i.z); if (st == St.Roll && i.z < z + 9 + 5 * r && i.z > z) Fx.Flat(p + Vector3.up * .03f, Vector3.up, s * .75f, fits ? new Color(1, .86f, .35f, .55f) : new Color(.35f, .45f, .95f, .35f), 2, fits ? 1 : 0); Gfx.Mesh(MESH[(int)i.k], p + Vector3.up * (fits ? .05f + .06f * s * (1 + b) : 0), Quaternion.Euler(wob, i.yaw * .15f + 180 + b * 12, 0), Vector3.one * s, Color.white); continue; }
                if (i.k == K.Fire) { float d = (p - Centre).sqrMagnitude; if (d < best) { best = d; lamp = p + Vector3.up * s; } Gfx.Mesh("logs", p, Quaternion.Euler(0, i.yaw, 0), Vector3.one * s, Color.white); for (int q = 0; q < 3; q++) { float u = Mathf.Sin(T * (7 + q * 2.3f) + i.z * 3 + q); Fx.Quad(p + new Vector3((q - 1) * .32f * s, s * (.75f + .12f * u + (q == 1 ? .28f : 0)), 0), s * (q == 1 ? .62f : .42f), Gfx.Hex(q == 1 ? "#ffd060" : "#ff7a2a"), 4, .6f); } Fx.Quad(p + Vector3.up * s * .7f, s * 2.6f, new Color(1, .55f, .2f, .30f)); continue; }
                if (i.k == K.Runaway) { Gfx.Mesh("sledge", p, Quaternion.Euler(0, i.yaw, Mathf.Sin(T * 9) * 4), Vector3.one * s, Gfx.Hex("#ff8f8f")); continue; }
                Gfx.Mesh(MESH[(int)i.k], p, Quaternion.Euler(wob, i.k == K.Kicker ? 0 : i.yaw, wob), i.k == K.Kicker ? new Vector3(s, 1, 1) : Vector3.one * s, Color.white, new Vector4(0, 0, i.k == K.Fir ? .75f * Mathf.InverseLerp(z + .2f, camP.z + 1.5f, i.z) : 0, 0));
            }
            Gfx.Lamp(lamp, 5 + 5 * camR, Gfx.Hex("#ff9a40"), 1.5f); Scenery(); if (st == St.Roll || st == St.Fly) Ball(ball, st == St.Fly ? fly == default ? flyA : fly : Centre, r); Man(); HudDraw();
        }
        int drawnHill;
        void Ball(Part p, Vector3 c, float rad, bool face = false)
        {
            float q = Mathf.Clamp(p.sq.x, -.35f, .35f) * .8f; var sq = Matrix4x4.TRS(c + Vector3.up * q * rad, Quaternion.identity, new Vector3(1 - q * .5f, 1 + q, 1 - q * .5f)) * Matrix4x4.Rotate(p.q); Gfx.Mesh(art["ball"], sq * Matrix4x4.Scale(Vector3.one * rad), gold && p == ball && st == St.Roll ? Color.Lerp(Color.white, Gfx.Hex("#ffe9a0"), .35f + .25f * Mathf.Sin(T * 8)) : Color.white);
            foreach (var s in p.on) { if (face && (p.q * s.n).z < -.25f) continue; float pop = Ease.Back((T - s.born) * 5), size = SIZE[(int)s.k] * pop; var wig = Quaternion.Euler(0, 0, s.k == K.Penguin ? Mathf.Sin(T * 18 + s.spin) * 14 : 0); var rot = Quaternion.FromToRotation(Vector3.up, s.n) * Quaternion.Euler(0, s.spin, 0) * wig; Gfx.Mesh(art[MESH[(int)s.k]], sq * Matrix4x4.TRS(s.n * (rad - size * .18f), rot, Vector3.one * size), Color.white); }
        }
        void Scenery()
        {
            var o = new Vector3(0, Floor(0, Mathf.Min(camP.z, L)) - 22, camP.z + 118); for (int i = 0; i < 7; i++) { float px = (i - 3) * 27 + (i * 31 % 7); Gfx.Mesh("peak", o + new Vector3(px, 0, i * 17 % 23), Quaternion.Euler(0, i * 77, 0), new Vector3(24, 20 + i * 13 % 11, 24), new Color(.62f, .60f, .95f), new Vector4(0, .25f, 0, 0), false); }
            for (int i = 0; i < 9; i++) { float at = i * 26 + 8; if (at < camP.z - 4 || at > L + 4 || at > camP.z + 90) continue; float s = i % 2 == 0 ? 1 : -1, px = s * (Wide(at) + 5.5f + i % 3); Gfx.Mesh("cabin", new Vector3(px, Floor(px, at) - .1f, at), Quaternion.Euler(0, s * -70, 0), Vector3.one * 1.5f, Color.white, new Vector4(0, 0, 0, 0)); }
            for (float at = Mathf.Max(6, Mathf.Floor((camP.z + 2) / 9) * 9); at < Mathf.Min(L, camP.z + 60); at += 9) for (int s = -1; s <= 1; s += 2) { float px = s * (Wide(at) + .55f); var p = new Vector3(px, Floor(px, at), at); Gfx.Mesh("lamp", p, Quaternion.identity, Vector3.one * (.55f + .5f * camR), Color.white); Fx.Quad(p + Vector3.up * 1.32f * (.55f + .5f * camR), .5f + .4f * camR, new Color(1, .66f, .3f, .38f)); }
            var y = Yard; if (camP.z < y.z - 90) return; for (int i = 0; i < 7; i++) { float a = (i - 3) * .42f; var p = y + new Vector3(Mathf.Sin(a) * 17, 0, Mathf.Cos(a) * 13 + 1); p.y = Floor(p.x, p.z) - .1f; if (i % 2 == 1) Gfx.Mesh("cabin", p, Quaternion.Euler(0, 180 + a * 57, 0), Vector3.one * 2.4f, Color.white); else Gfx.Mesh("fir", p, Quaternion.Euler(0, i * 50, 0), Vector3.one * 3f, Color.white); }
            for (int i = 0; i < 6; i++) { float px = (i - 2.5f) * 3; var p = y + new Vector3(px, 0, 6 - Mathf.Abs(px) * .5f); p.y = Floor(p.x, p.z); Gfx.Mesh("lamp", p, Quaternion.identity, Vector3.one * 1.3f, Color.white); Fx.Quad(p + Vector3.up * 1.72f, .9f, new Color(1, .66f, .3f, .45f)); }
        }
        /// <summary>The snowman, as far as it has come.</summary>
        void Man()
        {
            int n = st == St.Wake ? 3 : st == St.Plop ? level + 1 : level; if (n == 0 || camP.z < L - 60) return; var g = Yard; bool dancing = st == St.Wake && measured; float beat = dance * 8.4f; int kind = golds >= 3 ? 2 : golds > 0 ? 1 : 0;
            // small parts dance small and every part rests on the one below, however flat that is just now: the snowman never comes apart
            float swing = Mathf.Min(1, Mathf.Min(parts[0].r, Mathf.Min(parts[1].r, parts[2].r)) / .85f), sunk = 0;
            for (int i = 0; i < n; i++)
            {
                var p = parts[i]; var c = new Vector3(0, p.y, g.z); if (dancing) { float a = Mathf.Min(1, dance * 3); c.x += Mathf.Sin(beat + (kind == 1 ? i * 1.2f : 0)) * (i == 1 ? .26f : i == 0 ? -.10f : .08f) * a * swing * (kind == 0 ? .7f : 1.1f); c.y += Mathf.Abs(Mathf.Sin(beat)) * (.10f + .12f * i) * a * swing * (kind == 2 ? 1.6f : 1); }
                c.y += sunk; sunk += Mathf.Clamp(p.sq.x, -.35f, .35f) * 1.6f * p.r; Ball(p, c, p.r, i == 2); at[i] = c;
            }
            if (st != St.Wake || showing && stT < .1f) return; var head = at[2]; float r2 = parts[2].r, r1 = parts[1].r; float turn = dancing ? Mathf.Sin(beat * .5f) * (kind == 2 ? 26 : 14) : 0; var hq = Quaternion.Euler(0, 180 + turn, dancing ? Mathf.Sin(beat) * 8 : 0);
            Vector3 On(Vector3 c, Quaternion q, float rad, float yaw, float pitch) => c + q * (Quaternion.Euler(-pitch, yaw, 0) * Vector3.forward) * rad;
            float drop(float t0) => stT < t0 ? 99 : Mathf.Max(0, 1 - (stT - t0) / .3f); void Fall(int bit, float t0) { if (stT >= t0 + .3f && (landed & 1 << bit) == 0) { landed |= 1 << bit; if (T > 0) { Snd.Play((int)Sfx.Pop, .6f, 1 + .15f * bit); parts[bit < 2 ? 1 : 2].sq.v -= 2; } } }
            float d0 = drop(.10f), d1 = drop(.20f), d2 = drop(.32f), d3 = drop(.44f); Fall(0, .10f); Fall(1, .20f); Fall(2, .32f); Fall(3, .44f);
            if (stT < .05f) landed = 0; if (d0 < 9) { float lift = dancing ? 30 + 32 * Mathf.Sin(beat) : 14; Gfx.Mesh("arm", at[1] + new Vector3(r1 * .86f, r1 * .25f + d0 * 9, -r1 * .1f), Quaternion.Euler(0, 0, lift - 90), Vector3.one * r1 * 1.25f, Color.white); } if (d1 < 9) { float lift = dancing ? 30 - 32 * Mathf.Sin(beat) : 14; Gfx.Mesh("arm", at[1] + new Vector3(-r1 * .86f, r1 * .25f + d1 * 9, -r1 * .1f), Quaternion.Euler(0, 0, 90 - lift), Vector3.one * r1 * 1.25f, Color.white); }
            if (d2 < 9) Gfx.Mesh("nose", On(head, hq, r2 * .93f, 0, -4) + Vector3.up * d2 * 9, hq, Vector3.one * r2, Color.white); if (d3 < 9) Gfx.Mesh(things % 2 == 0 ? "bucket" : "tophat", head + hq * new Vector3(0, r2 * .84f, 0) + Vector3.up * d3 * 9, hq * Quaternion.Euler(0, 0, 9), Vector3.one * r2, Color.white);
            if (eyes) { float blink = Mathf.Repeat(stT, 2.3f) < .12f && !dancing ? .12f : 1, open = Ease.Back((stT - .75f) * 5); for (int s = -1; s <= 1; s += 2) Gfx.Mesh("eye", On(head, hq, r2 * .95f, s * 21, 17), hq * Quaternion.Euler(-17, s * 21, 0), new Vector3(1, blink, 1) * r2 * open, Color.white); Gfx.Mesh("smile", On(head, hq, r2 * .93f, 0, -24), hq * Quaternion.Euler(24, 0, 0), Vector3.one * r2 * open, Color.white); }
            for (int b = 0; b < 3; b++) Gfx.Mesh("coal", at[1] + new Vector3(0, r1 * (.45f - .38f * b), -Mathf.Sqrt(Mathf.Max(0, 1 - Mathf.Pow(.45f - .38f * b, 2))) * r1 * .99f), Quaternion.identity, Vector3.one * r1 * .10f, Color.white);
        }
        readonly Vector3[] at = new Vector3[3]; int landed;

        void HudDraw()
        {
            float top = Hud.Top + 26; Hud.Text(Score.ToString(), 206, top, 40, Color.white, Ink);
            // three outlines at the side: how big each part should get
            float hx = 38, hy = Hud.H * .30f; float[] rad = { 27, 21, 16 }; float y = hy + 60; for (int i = 0; i < 3; i++)
            {
                bool done = i < level || st == St.Wake || i == level && st != St.Roll; float f = i > level && !done ? 0 : done ? parts[i].r / GOLD[i] : Mathf.Clamp01((r - R0 * .5f) / (GOLD[i] - R0 * .5f)); bool g = done ? was[i] || showing || preview : i == level && gold; float q = rad[i]; if (i > 0) y -= rad[i - 1] * .72f + q * .92f; Hud.Box(hx, y, q * 2, q * 2, q, Ink.A(.45f), i == level && st == St.Roll ? Color.white.A(.95f) : Color.white.A(.4f)); float w = q * 2 * Mathf.Clamp01(f) * (g ? 1 : .92f); if (w > 3) Hud.Box(hx, y, w, w, w / 2, g ? Gold : Color.white, g ? Gfx.Hex("#ff9d2a") : Ice);
            }
            if (st == St.Wake && eyes) Hud.Text(Mathf.RoundToInt(shownCm) + " cm", 206, top + 60, measured ? 46 : 40, golds == 3 ? Gold : Color.white, Ink);
            if (!preview && level == 0 && st == St.Roll && dragged < 40 && stT < 6) { float u = Mathf.Sin(stT * 3) * 60, yy = Hud.H - 96; Hud.Text("DRAG TO STEER", 206, yy - 46, 22, Color.white, Ink); Hud.Box(206, yy, 150, 8, 4, Color.white.A(.35f), Ink.A(.2f)); Hud.Box(206 + u, yy, 34, 34, 17, Color.white, Ink); }
            if (flurry > 0) Hud.Box(206, Hud.H / 2, 440, Hud.H + 40, 1, new Color(.93f, .96f, 1, Mathf.Min(1, flurry * 1.2f)), Color.clear);
        }
    }
}
