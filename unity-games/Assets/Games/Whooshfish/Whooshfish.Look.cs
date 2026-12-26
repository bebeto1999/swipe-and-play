using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Whooshfish looks and sounds like: a glowing reef, darkest at the bottom, sunlit on the way up.</summary>
    public sealed partial class Whooshfish
    {
        static readonly Color Ink = Gfx.Hex("#1b1248"), Lemon = Gfx.Hex("#ffe14a"), Pink = Gfx.Hex("#ff7fb8");
        // every forty metres another water: low, top, rays, rock, moss, tubes, fans
        static readonly string[][] SEA =
        {
            new[] { "#1a0a4a", "#1f6f96", "#38e0d0", "#5a46a8", "#28d0b8", "#ff8a3c", "#b6f03c" },
            new[] { "#0b3a74", "#22b4b4", "#90ffe0", "#3a6ab8", "#ffc83c", "#ff5f7a", "#c8ff5a" },
            new[] { "#1c7a90", "#ffc45c", "#fff0a0", "#c8764a", "#9ae04a", "#ff5a8a", "#5ae0d0" },
            new[] { "#7a2a7c", "#ff9a8a", "#ffe0c0", "#a04a90", "#ffd84a", "#4ad0ff", "#ffa0d8" },
            new[] { "#14206a", "#7a6af0", "#d0c8ff", "#4a50b8", "#ff8ad0", "#5affc0", "#ffe06a" },
        };
        static readonly string[] URCHIN = { "#8a2ad0", "#c02a90", "#7a1f6a" };
        Color Sea(int i) { float z = Mathf.Max(0, camY) / 40; int a = (int)z; float f = Ease.S((z - a - .72f) / .28f); return Color.Lerp(Gfx.Hex(SEA[a % 5][i]), Gfx.Hex(SEA[(a + 1) % 5][i]), f); }
        static float Rnd(int i, int k) { uint h = (uint)(i * 374761393 + k * 668265263); h = (h ^ (h >> 13)) * 1274126177u; h ^= h >> 16; return (h & 0xffff) / 65535f; }

        protected override void DefineSounds(Synth s)
        {
            float lp = 0, ph = 0, lp2 = 0;
            s.Sfx((int)Sfx.Pearl, .8f, t => (Synth.Bell(t, 587.3f, 3.5f, 1.3f, .22f) + .35f * Synth.Bell(t, 1174.7f, 2.0f, .5f, .16f)) * .42f);
            // air through rubber lips: a buzz that flutters and sinks
            s.Sfx((int)Sfx.Raspberry, 1.0f, t => { float f = (105 + 75 * Mathf.Exp(-t * 3)) * (1 + .10f * Mathf.Sin(t * 95) + .06f * Mathf.Sin(t * 37)); ph += f / Synth.RATE; float p = ph - Mathf.Floor(ph); float b = p < .32f ? 1 - p / .16f : -.28f; float n = Synth.Noise(); lp += (n - lp) * .3f; float x = b * .7f + lp * .8f * (p < .32f ? 1 : .2f); lp2 += (x - lp2) * .42f; return lp2 * Synth.Env(t, .012f, .27f) * .75f; });
            s.Sfx((int)Sfx.Boing, .4f, t => Synth.Slide(t, 210, 330, 8) * (1 + .4f * Synth.Sin(t, 21)) * Mathf.Exp(-t * 11) * .7f);
            s.Sfx((int)Sfx.Hiccup, .38f, t => t < .10f ? Synth.Slide(t, 380, 980, 26) * Synth.Env(t, .008f, .05f) * .7f : Synth.Slide(t - .13f, 300, 180, 18) * Synth.Env(Mathf.Max(0, t - .13f), .01f, .06f) * .4f);
            s.Sfx((int)Sfx.Sting, .5f, t => Synth.Slide(t, 1250, 260, 10) * (1 + .5f * Synth.Sin(t, 60)) * Mathf.Exp(-t * 9) * .5f + Synth.Noise() * Mathf.Exp(-t * 60) * .35f);
            s.Sfx((int)Sfx.Crack, .7f, t => { float o = 0; for (int i = 0; i < 7; i++) { float u = t - i * i * .011f; if (u > 0) o += Synth.Noise() * Mathf.Exp(-u * 75) * (.6f - i * .06f) + Synth.Sin(u, 620 - i * 60) * Mathf.Exp(-u * 60) * .3f; } return o * .8f; });
            s.Sfx((int)Sfx.Thread, .45f, t => { lp += (Synth.Noise() - lp) * .5f; return lp * Synth.Env(t, .05f, .07f) * .5f + Synth.Slide(t, 500, 1700, 9) * Synth.Env(t, .04f, .10f) * .35f; });
            s.Sfx((int)Sfx.Jelly, .6f, t => Synth.Slide(t, 130, 520, 7) * (1 + .5f * Synth.Sin(t, 17)) * Mathf.Exp(-t * 6) * .65f);
            s.Sfx((int)Sfx.Tickle, .25f, t => (Synth.Sin(t, 720 + 160 * Mathf.Sin(t * 70)) * .5f + Synth.Noise() * .1f) * Synth.Env(t, .01f, .06f) * .6f);
            s.Sfx((int)Sfx.Up, 1.5f, t => { float o = 0; for (int i = 0; i < 6; i++) o += Synth.Bell(t - i * .075f, Synth.Hz(62 + new[] { 0, 7, 12, 16, 19, 24 }[i]), 2.0f, 1.0f, .45f); return o * .17f; });
            s.Sfx((int)Sfx.Out, 1.6f, t => { lp += (Synth.Noise() - lp) * .10f; float o = lp * Synth.Env(t, .12f, .4f) * 1.5f; for (int i = 0; i < 9; i++) { float u = t - .10f - i * .11f; if (u > 0) o += Synth.Slide(u, 300 + 37 * (i * 5 % 7), 900 + 60 * (i * 3 % 5), 18) * Mathf.Exp(-u * 26) * .22f; } return o; });
            // the squeak of a balloon that fills: the game bends it up
            var sq = new Song { bpm = 120, bars = 1, gain = .8f }; float p2 = 0; sq.Add((t, hz, len) => { p2 += 220f / Synth.RATE; float w = p2 - Mathf.Floor(p2); lp2 += (Synth.Noise() - lp2) * .2f; return (Mathf.Sin(w * 6.2832f + 1.2f * Mathf.Sin(w * 12.566f)) * (.55f + .2f * Synth.Sin(t, 12)) + lp2 * .35f) * .7f; }, 0, 4, 60, .7f, .001f); s.Music(PUFF, sq);
            // Slow glass over a round bass, in D with a raised fourth: water.
            var m = new Song { bpm = 104, bars = 8, gain = .46f }; int[][] ch = { new[] { 50, 57, 61, 66 }, new[] { 47, 54, 57, 62 }, new[] { 52, 56, 59, 64 }, new[] { 45, 52, 57, 61 } }; int[] run = { 0, 2, 1, 3, 2, 3, 1, 2 }; int[][] tune = { new[] { 81, -1, -1, 78, 80, -1, 81, -1 }, new[] { 78, -1, -1, 74, -1, 76, 78, -1 }, new[] { 76, -1, 80, -1, -1, 78, 76, -1 }, new[] { 73, -1, -1, 76, -1, -1, -1, -1 }, new[] { 85, -1, -1, 81, 80, -1, 81, -1 }, new[] { 86, -1, -1, 83, -1, 81, 78, -1 }, new[] { 80, -1, 83, -1, -1, 80, 76, -1 }, new[] { 81, -1, -1, -1, 76, -1, -1, -1 } };
            for (int b = 0; b < 8; b++)
            {
                var c = ch[b % 4]; foreach (var k in c) m.Add(Song.Pad, b * 4, 3.9f, k, .085f, .8f); for (int i = 0; i < 4; i++) { m.Add(Song.Bass, b * 4 + i + (i % 2 == 0 ? 0 : .5f), .5f, c[0] - 12 + (i == 3 ? 7 : 0), .36f); if (i % 2 == 0) m.Add(Song.Kick, b * 4 + i, .2f, 40, .40f); else m.Add(Song.Snap, b * 4 + i, .1f, 60, .16f); m.Add(Song.Shaker, b * 4 + i + .5f, .1f, 60, .16f); m.Add(Song.Shaker, b * 4 + i + .75f, .1f, 60, .08f); }
                for (int i = 0; i < 8; i++) { m.Add(Song.Pluck, b * 4 + i * .5f, .3f, c[run[i]] + 12, .11f, .25f); if (tune[b][i] > 0) m.Add(Song.Glass, b * 4 + i * .5f, .6f, tune[b][i], .17f, .6f); }
            }
            s.Music(Snd.MUSIC, m);
        }

        Mesh quad; Material water, foamMat; bool loop; float trail, pop;
        protected override void Build()
        {
            quad = new Mesh { name = "quad", vertices = new Vector3[] { new(-.5f, 0, -.5f), new(-.5f, 0, .5f), new(.5f, 0, .5f), new(.5f, 0, -.5f) }, normals = new[] { Vector3.up, Vector3.up, Vector3.up, Vector3.up }, triangles = new[] { 0, 1, 2, 0, 2, 3 } }; water = new Material(art.extra); water.SetFloat("_Mode", 0); foamMat = new Material(art.extra); foamMat.SetFloat("_Mode", 1);
        }
        void Dress() { trail = 0; blink = 0; threadT = -9; }
        float blink;
        void Animate(float dt)
        {
            squashV += (-squash * 420 - squashV * 15) * dt; squash += squashV * dt; if (!loop && Snd.ready && !Snd.muted) { loop = true; Snd.StartLoop(PUFF); } if (loop) Snd.Loop(PUFF, puffing && !ended ? .10f + .22f * puff : 0, .8f + 1.25f * puff + (puff >= 1 ? .06f * Mathf.Sin(T * 50) : 0));
            if (blown) { trail += v.magnitude * dt; while (trail > .16f) { trail -= .16f; var side = new Vector2(-v.y, v.x).normalized * Mathf.Sin(spin * .0349f) * size * .7f; Bubble(p - v.normalized * size + side, new Vector2(Random.Range(-.3f, .3f), Random.Range(-.2f, .6f)), Random.Range(.05f, .13f), .9f); } }
            if (Random.value < dt * 5) Bubble(new Vector2(Random.Range(-3.4f, 3.4f), foam + .2f), new Vector2(0, Random.Range(1f, 2.4f)), Random.Range(.05f, .14f), 1.6f);
        }
        void Bubble(Vector2 at, Vector2 vel, float s, float life) { Fx.Add(new Fx.P { pos = V(at, -.4f), vel = V(vel), grav = -1.2f, drag = .8f, life = life, s0 = s, s1 = s * 1.3f, col = new Color(.8f, 1, 1, .75f), kind = 2, add = .3f, floor = -9999 }); }
        void Puffs(Vector2 d) { for (int i = 0; i < 10 + power * 14; i++) Bubble(p - d * size, -d * Random.Range(1f, 6f) + Random.insideUnitCircle * 1.6f, Random.Range(.06f, .18f), Random.Range(.5f, 1.1f)); if (power > .6f) Fx.Ring(V(p, -.5f), Color.white.A(.7f), .4f, 2.2f, .4f); Rig.Kick(V(-d * power * 1.4f)); squashDir = d; squashV -= 6 * power; }
        void Dust(Vector2 at, Vector2 n) { for (int i = 0; i < 6; i++) Fx.Add(new Fx.P { pos = V(at, -.4f), vel = V(n * Random.Range(.6f, 2) + Random.insideUnitCircle), drag = 3, life = .6f, s0 = .10f, s1 = .32f, col = new Color(.8f, .9f, 1, .4f), kind = 7, floor = -9999 }); }
        void Glint(Vector2 at, int n) { Fx.Glow(V(at, -.5f), Gfx.Hex("#fff0ff").A(.8f), .5f, .3f); Fx.Burst(V(at, -.5f), 5, n > 4 ? Lemon : Color.white, 3, .13f, .45f, 3); if (n > 1) Hud.PopWorld("+" + n, V(at + Vector2.up * .3f, -1), .26f + .02f * Mathf.Min(8, n), n > 4 ? Lemon : Color.white, Ink, .6f, .7f); }
        void Crumbs(Vector2 at) { for (int i = 0; i < 14; i++) Fx.Add(new Fx.P { pos = V(at, -.3f), vel = V(Random.insideUnitCircle * 5 + Vector2.up * 2), grav = 4, drag = 1.6f, life = Random.Range(.7f, 1.3f), s0 = Random.Range(.07f, .16f), s1 = .05f, rot = Random.value * 6, spin = Random.Range(-9f, 9f), col = Gfx.Hex(i % 3 == 0 ? "#8a4a26" : "#f0b060"), kind = 6, add = 0, floor = -9999 }); }
        void Zone(int z) { Snd.Play((int)Sfx.Up, .7f, 1 + .06f * z); Hud.PopHud(z * 40 + " METRES!", 206, Mathf.Max(Hud.H * .26f, Hud.Top + 100), 31, Lemon, Ink, 1.3f, 20); }
        void Drown() { for (int i = 0; i < 26; i++) Bubble(p + Random.insideUnitCircle, new Vector2(Random.Range(-1.5f, 1.5f), Random.Range(1f, 4f)), Random.Range(.08f, .25f), Random.Range(.8f, 1.6f)); }
        void Say(string s, float size) { var q = cam.WorldToViewportPoint(V(p)); Hud.PopHud(s, Mathf.Clamp(q.x * 412, 110, 302), Mathf.Clamp((1 - q.y) * Hud.H - 60, Hud.Top + 100, Hud.H - 60), size, Color.white, Ink, .9f, 40); }
        static Vector3 V(Vector2 q, float z = 0) => new(q.x, q.y, z);

        protected override void Draw()
        {
            Color low = Sea(0), high = Sea(1), ray = Sea(2), rock = Sea(3); Gfx.World(Color.Lerp(high, Color.white, .15f), Color.Lerp(low, rock, .5f), Color.Lerp(ray, Color.white, .3f), low, Color.Lerp(low, high, .45f), Color.Lerp(low, high, .5f), 13.5f, 27); Gfx.Sun(new Vector3(.35f, -.80f, .50f), Color.Lerp(Color.white, ray, .25f), 1.35f, .7f); Gfx.Lamp(V(p, -1.2f), 4.2f, Lemon, .55f); cam.backgroundColor = low;
            water.SetColor("_Low", low); water.SetColor("_Top", high); water.SetColor("_Ray", ray); float ch = cam.transform.position.y; Gfx.One(quad, Matrix4x4.TRS(new Vector3(0, ch + 1.6f, 16), Quaternion.Euler(-90, 0, 0), new Vector3(26, 1, 44)), water, false, false);
            Reef(rock); Things(rock); Foam(); Fish(); HudDraw();
        }

        // ------------------------------------------------------------------ the reef on both sides, near and far
        void Reef(Color rock)
        {
            int a = Mathf.FloorToInt((camY - 11) / 1.3f), z = a + 18; Color moss = Sea(4), tube = Sea(5), fan = Sea(6);
            for (int i = a; i <= z; i++) for (int s = -1; s <= 1; s += 2)
            {
                int k = i * 2 + (s > 0 ? 1 : 0); float y = i * 1.3f + Rnd(k, 1) * .5f, r = 1.0f + .35f * Rnd(k, 2); Gfx.Mesh("rock", new Vector3(s * (WALL + .62f + .25f * Rnd(k, 3)), y, .5f), Quaternion.Euler(Rnd(k, 4) * 360, Rnd(k, 5) * 360, 0), new Vector3(r, r, r), rock.Mul(.8f + .3f * Rnd(k, 6)));
                if (i % 2 == 0) Gfx.Mesh("rock", new Vector3(s * (WALL + 1.2f - 1.5f * Rnd(k, 7)), y, 5.5f + 2 * Rnd(k, 8)), Quaternion.Euler(Rnd(k, 5) * 360, Rnd(k, 4) * 360, 0), Vector3.one * (1.5f + r * .6f), rock.Mul(.6f));
                float what = Rnd(k, 9), sway = Mathf.Sin(T * 1.6f + k) * 5; var at = new Vector3(s * (WALL + .10f + .2f * Rnd(k, 10)), y + .2f, -.35f + .5f * Rnd(k, 11)); float turn = s * (52 + 26 * Rnd(k, 12)), size = .55f + .35f * Rnd(k, 13); if (Stings(s, at.y)) continue;
                if (what < .24f) Gfx.Mesh("tubes", at, Quaternion.Euler(0, Rnd(k, 14) * 90 - 45, turn), Vector3.one * size, tube); else if (what < .46f) Gfx.Mesh("fan", at, Quaternion.Euler(0, s * -24, turn + sway), Vector3.one * size, fan); else if (what < .60f) for (int j = 0; j < 3; j++) Gfx.Mesh("bud", at + new Vector3(-s * .05f * j, (j - 1) * .34f, -.1f * j), Quaternion.Euler(0, 0, turn), Vector3.one * (.5f + .2f * j), j == 1 ? tube : moss); else if (what < .80f) Gfx.Mesh("grass", at, Quaternion.Euler(0, s * -30, turn * .8f + sway * 1.6f), Vector3.one * size * .9f, moss); else if (what < .87f) Gfx.Mesh("star", at + new Vector3(-s * .05f, 0, -.35f), Quaternion.Euler(0, s * 40, Rnd(k, 15) * 72), Vector3.one * .9f, tube);
            }
            // small fish in the distance
            for (int i = 0; i < 9; i++) { float w = T * (.35f + .1f * (i % 3)) + i * 2.1f, x = Mathf.Repeat(w, 14) - 7, y = Mathf.Repeat(i * 5.3f - camY * .55f + 60000, 20) - 10 + camY + Mathf.Sin(w * 2) * .3f; int d = i % 2 == 0 ? 1 : -1; Gfx.Mesh("minnow", new Vector3(x * d, y, 6.5f + i % 4), Quaternion.Euler(0, (d > 0 ? 0 : 180) + Mathf.Sin(T * 9 + i) * 10, 0), Vector3.one * .55f, i % 3 == 0 ? tube : fan, default, false); }
        }

        /// <summary>No coral grows in front of an urchin near the wall.</summary>
        bool Stings(int s, float y) { foreach (var t in things) if (t.kind == Is.Urchin && t.a.x * s + t.sway > 1.7f && Mathf.Abs(t.a.y - y) < 1.4f) return true; return false; }
        void Things(Color rock)
        {
            Color moss = Sea(4), tube = Sea(5), fan = Sea(6), rk = Color.Lerp(rock, Color.white, .18f);
            foreach (var t in things)
            {
                if (t.gone) continue; float y = t.kind == Is.Shelf ? t.a.y : t.p.y; if (y > camY + 13 || y < camY - 13) continue;
                switch (t.kind)
                {
                    case Is.Shelf:
                    {
                        var ab = t.b - t.a; float len = ab.magnitude; int n = Mathf.Max(1, Mathf.RoundToInt(len / .36f)); int id = Mathf.RoundToInt(t.a.y * 7 + t.a.x * 3); for (int i = 0; i <= n; i++) { var q = t.a + ab * (i / (float)n); float b = Rnd(id + i, 1); Gfx.Mesh("rock", V(q, .05f), Quaternion.Euler(b * 360, Rnd(id + i, 2) * 360, 0), new Vector3(.30f, .285f, .42f), rk.Mul(.9f + .25f * b)); if (i % 2 == 0) Gfx.Mesh("moss", V(q + Vector2.up * .16f), Quaternion.Euler(0, b * 360, 0), new Vector3(.36f, .28f, .42f), moss); }
                        var tip = Mathf.Abs(t.a.x) < Mathf.Abs(t.b.x) ? t.a : t.b; if (Mathf.Abs(t.a.x) > 3 || Mathf.Abs(t.b.x) > 3) { var g = tip + (tip == t.a ? ab : -ab) / Mathf.Max(.01f, len) * Mathf.Min(len, .9f); Gfx.Mesh(id % 2 == 0 ? "tubes" : "fan", V(g + Vector2.up * .2f, .3f), Quaternion.Euler(0, Rnd(id, 3) * 60 - 30, Mathf.Sin(T * 1.3f + id) * 4), Vector3.one * .48f, id % 2 == 0 ? tube : fan); } break;
                    }
                    case Is.Urchin: { bool hit = T - t.t < .5f; float s = t.r * (1 + .04f * Mathf.Sin(T * 5 + t.phase)) * (hit ? 1.15f : 1); Gfx.Mesh("urchin", V(t.p), Quaternion.Euler(0, 180 + Mathf.Sin(T + t.phase) * 14, Mathf.Sin(T * 1.7f + t.phase) * 10), Vector3.one * s, Gfx.Hex(URCHIN[(int)(t.phase * 3) % 3]), new Vector4(0, .25f, 0, 0)); Fx.Quad(V(t.p, .4f), t.r * 2.3f, Gfx.Hex("#ff4ad0").A(.22f)); break; }
                    case Is.Pearl: { float s = .135f * (1 + .07f * Mathf.Sin(T * 4 + t.a.y * 2)); Gfx.Mesh("pearl", V(t.p + Vector2.up * .05f * Mathf.Sin(T * 2.2f + t.a.y)), Quaternion.identity, Vector3.one * s, Gfx.Hex("#fff2fb"), new Vector4(0, .35f, 0, 0), false); Fx.Quad(V(t.p, -.1f), .42f, Gfx.Hex("#ffd8ff").A(.35f)); break; }
                    case Is.Jelly:
                    {
                        float k = T - t.t < .6f && t.t > 0 ? Mathf.Exp(-(T - t.t) * 6) * Mathf.Cos((T - t.t) * 24) * .4f : 0, br = .06f * Mathf.Sin(T * 3 + t.phase); Color c = Color.Lerp(tube, Gfx.Hex("#ff9ae8"), .55f); var s = new Vector3(1 + k - br, 1 - k + br, 1 + k - br) * t.r; Gfx.Mesh("jelly", V(t.p), Quaternion.Euler(-12, 180 + Mathf.Sin(T + t.phase) * 10, 0), s, c); for (int i = 0; i < 5; i++) Gfx.Mesh("tentacle", V(t.p + new Vector2((i - 2) * .30f * t.r, -.12f * t.r)), Quaternion.Euler(0, 0, Mathf.Sin(T * 2.4f + i * .8f + t.phase) * 13 + (i - 2) * 6), new Vector3(.9f, .75f + .2f * (i % 2), .9f) * t.r, c); Fx.Quad(V(t.p, .3f), t.r * 2.5f, c.A(.28f)); break;
                    }
                    case Is.Biscuit: Gfx.Mesh("biscuit", V(t.p), Quaternion.Euler(0, 180, t.phase * 57), new Vector3(1, 1, .7f) * t.r, puffing && puff >= 1 || Mathf.Repeat(T, 1.2f) < .25f ? Gfx.Hex("#ffffff") : Gfx.Hex("#ffe9d0")); if (t.r > .5f) Fx.Quad(V(t.p + Vector2.up * 1.6f, .8f), 3.0f, Gfx.Hex("#fff0b0").A(.22f)); break;
                }
            }
        }
        void Foam()
        {
            foamMat.SetFloat("_Y", foam); float b = foam - 14; if (foam < camY - 14) return; foreach (var z in new[] { 1.6f, -.9f }) { foamMat.SetFloat("_Y", foam + (z > 0 ? .25f : 0)); var m = z > 0 ? Back : foamMat; m.SetFloat("_Y", foam + (z > 0 ? .28f : 0)); Gfx.One(quad, Matrix4x4.TRS(new Vector3(0, b + 7.3f, z), Quaternion.Euler(-90, 0, 0), new Vector3(16, 1, 15.4f)), m, false, false); }
            for (int i = 0; i < 15; i++) { float x = (i - 7) * .55f + .2f * Mathf.Sin(i * 3.1f), s = .16f + .15f * Rnd(i, 1), y = foam + .10f * Mathf.Sin(T * 2.1f + i * 1.7f) + .05f; Gfx.Mesh("pearl", new Vector3(x, y, -.8f + .8f * Rnd(i, 2)), Quaternion.identity, Vector3.one * s * (1 + .12f * Mathf.Sin(T * 3 + i)), Color.Lerp(Pink, Color.white, .25f + .4f * Rnd(i, 3)), default, false); } Fx.Quad(new Vector3(0, foam, -1.2f), 4.6f, Pink.A(.22f));
        }
        Material back; Material Back => back ? back : back = new Material(foamMat);

        // ------------------------------------------------------------------ the fish itself
        void Fish()
        {
            float shake = puffing && puff >= 1 ? Mathf.InverseLerp(FULL, HOLD, held) * .07f + .015f : 0; var at = V(p + Random.insideUnitCircle * shake, -.1f); var dir = Dir(nose); bool ko = stun > 0 && !hic; if (stun <= 0) hic = false;
            var face = (new Vector3(dir.x * .85f, dir.y * .62f, 0) + Vector3.back * (blown ? .85f : 1.05f)).normalized; if (ended) face = new Vector3(0, .15f, -1); var q = Quaternion.LookRotation(face, Vector3.up); if (blown) q = Quaternion.AngleAxis(spin, new Vector3(v.x, v.y, 0).normalized) * q; if (ko) q = Quaternion.Euler(0, 0, stun * 720) * q;
            // stretched along the way it flies, flat against what it hits
            float sq = Mathf.Clamp(squash, -.35f, .35f), fly = blown ? Mathf.Clamp01(v.magnitude / 14) * .28f : 0; var axis = blown && fly > .05f && Mathf.Abs(sq) < .1f ? v.normalized : squashDir; float along = blown && Mathf.Abs(sq) < .1f ? 1 + fly : 1 - sq, across = 1 / Mathf.Sqrt(Mathf.Max(.3f, along)); var turn = Quaternion.FromToRotation(Vector3.up, V(axis)); var m = Matrix4x4.Translate(at) * Matrix4x4.Rotate(turn) * Matrix4x4.Scale(new Vector3(across, along, across) * (size * Mathf.Lerp(1.28f, 1, Mathf.InverseLerp(THIN, FAT, size)))) * Matrix4x4.Rotate(Quaternion.Inverse(turn) * q);
            void Part(string n, Vector3 o, Quaternion r, Vector3 s, Color c) => Gfx.Mesh(art[n], m * Matrix4x4.TRS(o, r, s), c, new Vector4(safe > 0 && !ko && Mathf.Repeat(T * 9, 1) < .5f ? .35f : 0, 0, 0, 0)); Color w = Color.white; float fat = puffing ? puff : Mathf.InverseLerp(THIN, FAT, size);
            Part("fish", Vector3.zero, Quaternion.identity, Vector3.one, w); float flap = Mathf.Sin(T * (blown ? 46 : puffing ? 20 : 8)) * (blown ? 34 : 20), fs = Mathf.Lerp(1.15f, .62f, fat); for (int s = -1; s <= 1; s += 2) Part("fin", new Vector3(s * .90f, -.10f, .10f), Quaternion.Euler(0, s < 0 ? 180 : 0, 0) * Quaternion.Euler(0, 0, flap - 12), Vector3.one * fs, w); Part("tail", new Vector3(0, 0, -.98f), Quaternion.Euler(0, Mathf.Sin(T * (blown ? 40 : 9)) * 24, 0), Vector3.one * fs * 1.15f, w); Part("crest", new Vector3(0, .92f, -.05f), Quaternion.identity, Vector3.one * fs, w);
            float big = 1.18f + .20f * fat, bl = Mathf.Repeat(T * .31f, 1) < .035f && !puffing ? .15f : 1; for (int s = -1; s <= 1; s += 2) { var e = new Vector3(s * .36f, .30f, .80f); Part(ko ? "dizzy" : "eye", e, Quaternion.Euler(-8, s * 14, 0), new Vector3(big, big * bl, big), w); } bool o = puffing || blown; float ms = blown ? 1.5f + .3f * Mathf.Sin(T * 60) : .8f + .5f * fat; if (o || ko) Part("mouth", new Vector3(0, -.16f, .975f), Quaternion.Euler(9, 0, 0), new Vector3(ms, ms, 1), w); else Part("smile", new Vector3(0, -.02f, 1.0f), Quaternion.Euler(6, 0, 0), Vector3.one * 1.25f, w);
            Fx.Quad(V(p, .6f), size * 2.4f, Lemon.A(.20f)); if (puffing) { float k = held / FULL; if (k >= 1) Fx.Quad(V(p, -1.3f), size * (1.24f + .05f * Mathf.Sin(T * 22)), (held > HOLD - .6f ? Pink : Color.white).A(.7f), 2, .6f); }
            // the way it will go: three metres when idle, as far as the breath reaches while it swells
            if (!blown && stun <= 0 && !ended) { float far = puffing ? Mathf.Max(1.2f, REACH * Mathf.Max(.16f, puff)) : 3; int n = Mathf.RoundToInt(far / .36f); for (int i = 1; i <= n; i++) { float d = size + .12f + i * .36f; var g = p + dir * d; if (Mathf.Abs(g.x) > WALL) break; float f = puffing ? 1 : 1 - i / (n + 2f); Fx.Quad(V(g, -.6f), (puffing ? .085f : .072f) * (1 - .35f * i / n), (puffing ? Lemon : Color.white).A(.95f * f), 1, 0); } }
        }

        void HudDraw()
        {
            float top = Hud.Top + 26; Hud.Text(Score.ToString(), 206, top, 40, Color.white, Ink); Hud.Text(height + " m", 206, top + 34, 19, Lemon, Ink); if (chain > 2 && blown) Hud.Text("x" + chain, 396, top, 26, Lemon, Ink, 1);
            float below = camY - 7.4f - foam; if (!ended && !preview && went && p.y - foam < 9) { float near = Mathf.InverseLerp(9, 2, p.y - foam); Hud.Text("FOAM " + Mathf.Max(0, Mathf.CeilToInt(p.y - foam)) + " m", 206, Hud.H - 34, 19 + 7 * near, Color.Lerp(Color.white, Pink, .5f + .5f * Mathf.Sin(T * 9) * near), Ink); }
            if (!preview && !ended && height < 9) Hud.Text(puffing ? puff >= .9f ? "LET GO!" : "PUFF UP..." : "HOLD WHEN IT POINTS UP", 206, Hud.H - 74, 22, Color.white, Ink);
            if (Over && !preview) { float k = Ease.Back(Mathf.Clamp01(endT * 3)); Hud.Text("BUBBLE BATH!", 206, Hud.H * .34f, 36 * k, Color.white, Ink); Hud.Text(height + (height == 1 ? " METRE UP" : " METRES UP"), 206, Hud.H * .34f + 44, 24 * k, Lemon, Ink); }
        }
    }
}
