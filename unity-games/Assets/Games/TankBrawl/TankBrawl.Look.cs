using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Tank Brawl looks and sounds like: a felt mat between pencils on a sunny table, wooden blocks, and tin tanks with a key in their back.</summary>
    public sealed partial class TankBrawl
    {
        static readonly Color Ink = Gfx.Hex("#2a1c3e"), Gold = Gfx.Hex("#ffd93b"), Blue = Gfx.Hex("#2f9bff"), Red = Gfx.Hex("#ff4a55"), Cream = Gfx.Hex("#fff3da");
        static readonly Color[] HUE = { Gfx.Hex("#ff5148"), Gfx.Hex("#ffb01e"), Gfx.Hex("#a25cff"), Gfx.Hex("#2fbf6b") }, BLOCK = { Gfx.Hex("#ff8a7a"), Gfx.Hex("#ffd05a"), Gfx.Hex("#7ad0ff"), Gfx.Hex("#a6e07a"), Gfx.Hex("#d9a8ff") };
        static readonly string[] TOP = { "tin", "dart", "banker", "big" }, MATS = { "#5fc48a", "#6aa8f0", "#f59ab8", "#f0b860", "#9a8af0" };
        enum Sfx { Bang = 1, Pop, Ping, Clang, Wreck, Boom, Crumb, Hurt, Wind, Lay, Won, Bank, Got, Out, Parry }

        Mesh quad; Spring lean, kickS; float yaw, wordsT, flash, shownMat, count, winT, roll; string words = "", small = ""; Color wordsCol, mat; int wonQuick; readonly Vector3[] corners = new Vector3[8];
        struct Bit { public string mesh; public Vector3 p, v; public Quaternion q; public Vector3 w; public float s, t, life; public Color c; } readonly List<Bit> bits = new();
        struct Hoops { public Vector3 p; public Color c; public float a, b, t, life; } readonly List<Hoops> hoops = new();
        static readonly int Mat_ = Shader.PropertyToID("_TbMat"), Sides_ = Shader.PropertyToID("_TbSides");

        protected override void Build() { quad = new Mesh { vertices = new[] { new Vector3(-.5f, 0, -.5f), new Vector3(-.5f, 0, .5f), new Vector3(.5f, 0, .5f), new Vector3(.5f, 0, -.5f) }, triangles = new[] { 0, 1, 2, 0, 2, 3 }, normals = new[] { Vector3.up, Vector3.up, Vector3.up, Vector3.up }, name = "quad" }; Gfx.World(Gfx.Hex("#b9d3ff").Mul(.62f), Gfx.Hex("#d9a27a").Mul(.55f), Gfx.Hex("#fff0d0"), Gfx.Hex("#6a4a8a").Mul(.35f), Cream, Cream, 90, 99); Gfx.Sun(new Vector3(.5f, -.82f, .32f), Gfx.Hex("#ffedc8"), 1.12f, .72f); Gfx.Lamp(Vector3.one * 999, 1, Color.black, 0); }
        void LookBegin() { bits.Clear(); hoops.Clear(); lean = default; kickS = default; yaw = 0; wordsT = winT = 9; flash = count = roll = 0; words = small = ""; wordsCol = Color.white; wonQuick = 0; tune = shownMat = 0; mat = Gfx.Hex(MATS[level / 3 % 5]); View(); }
        void View()
        {
            float tall = Mathf.InverseLerp(500, 880, Hud.H); Rig.hfov = 26; var q = Quaternion.Euler(Mathf.Lerp(57, 72, tall), 0, 0); float x = HX + .42f, y = HY + .42f; for (int i = 0; i < 8; i++) corners[i] = new Vector3(i % 2 == 0 ? -x : x, i < 4 ? 0 : .7f, (i & 2) == 0 ? -y : y);
            float top = Hud.Top + 46, low = Mathf.Lerp(16, 150, tall); Rig.rot = q; Rig.pos = Rig.Fit(corners, 8, q, Rig.hfov, 412 / Hud.H, .913f, 1 - 2 * low / Hud.H, 1 - 2 * top / Hud.H);
            // the app's Skip tab stands over the right edge: the table's right wall stays clear of it (352 is where the tab begins on the narrowest phone)
            var near = Quaternion.Inverse(q) * (new Vector3(HX, 0, -HY) - Rig.pos); float px = near.z * PerPixel(), wall = 206 + near.x / px; if (wall > 350) Rig.pos += q * new Vector3((wall - 350) * px, 0, 0);
        }
        /// <summary>World units to a pixel of the 412 wide screen, at a distance of one.</summary>
        static float PerPixel() { float asp = 412 / Hud.H; return Mathf.Tan(Rig.hfov * .5f * Mathf.Deg2Rad) * asp / Mathf.Min(asp, .72f) * 2 / 412; }
        static Vector3 V(Vector2 p, float h = 0) => new(p.x, h, p.y); static float Yaw(Vector2 d) => Mathf.Atan2(d.x, d.y) * Mathf.Rad2Deg;

        // ------------------------------------------------------------------ what the rules tell the picture
        void Say(string s, string s2, Color c) { words = s; small = s2; wordsT = 0; wordsCol = c; }
        void Hoop(Vector3 at, Color c, float a, float b, float life) { at.y = .05f; hoops.Add(new Hoops { p = at, c = c, a = a, b = b, life = life }); }
        void Toss(string mesh, Vector3 at, Color c, float s, float force, float life = 1.1f) => bits.Add(new Bit { mesh = mesh, p = at, v = new Vector3(Random.Range(-1f, 1f) * force, Random.Range(.7f, 1.3f) * force + 2, Random.Range(-1f, 1f) * force), q = Random.rotation, w = Random.insideUnitSphere * 700, s = s, life = life * Random.Range(.8f, 1.2f), c = c });
        void Laid() { Snd.Play((int)Sfx.Lay, .6f); if (level > 0 && !preview) Say("TABLE " + (level + 1), "", Color.white); }
        void Bang(Vector2 p, Vector2 d, bool mine) { Snd.Play(mine ? (int)Sfx.Bang : (int)Sfx.Pop, mine ? .55f : .4f, mine ? 1 + .06f * Random.value : .8f); var at = V(p, .45f); Fx.Burst(at, 6, mine ? Cream : Gold, 2.6f, .20f, .3f, 7, 0, 0, V(d), .5f); Fx.Glow(at, Gold, .5f, .10f); if (mine) { kickS.v += 9; Rig.Kick(-V(d) * .25f); } }
        void Ping(Vector2 p, Vector2 n) { Snd.Play((int)Sfx.Ping, .4f, 1 + .12f * Random.value); Fx.Burst(V(p, .42f), 5, Gold, 3, .10f, .25f, 3, 4, 1, V(n)); }
        void Puff(Vector2 p) { Fx.Burst(V(p, .42f), 5, Color.white, 1.4f, .22f, .35f, 7, 0, 0); }
        void Parry(Vector2 p, int pay) { Snd.Play((int)Sfx.Parry, .6f); var at = V(p, .45f); Fx.Burst(at, 12, Gold, 4, .13f, .4f, 3, 3); Hoop(at, Color.white, .2f, 1.3f, .25f); if (pay > 0) Hud.PopWorld("+" + pay, at, .45f, Color.white, Ink, .8f); }
        void Clang(Tank f) { Snd.Play((int)Sfx.Clang, .7f); Fx.Burst(V(f.p, .5f), 9, Gold, 3.4f, .12f, .35f, 3, 5); Rig.Shake(.15f); }
        void Wrecked(Tank f, int k, int pay, bool blown)
        {
            var at = V(f.p, .4f); var c = HUE[(int)f.k]; Snd.Play((int)Sfx.Wreck, .8f, f.k == K.Big ? .75f : 1); Rig.Shake(.32f); Freeze(k > 1 ? .09f : .05f); Fx.Burst(at, 14, Color.Lerp(c, Color.white, .5f), 3.4f, .34f, .5f, 7, 0, 0); Fx.Burst(at, 12, Gold, 6, .13f, .5f, 3, 7); Hoop(at, Color.white, .4f, 3, .3f); Toss(TOP[(int)f.k], at, c, f.r * 1.15f, 2.2f, 1.4f); Toss("key", at, Gold, .5f, 3); for (int i = 0; i < 5; i++) Toss("cog", at, i % 2 == 0 ? c : Cream, Random.Range(.10f, .17f), 3);
            Hud.PopWorld("+" + pay, V(Inside(f.p, 3.0f), .7f), k > 1 ? .72f : .55f, k > 1 ? Gold : Color.white, Ink, 1.1f); if (k > 1) { Snd.Play((int)Sfx.Bank, .8f, k == 3 ? 1.26f : 1); Say(blown ? "FIZZ BOOM! ×2" : k == 3 ? "DOUBLE BANK! ×3" : "BANK SHOT! ×2", "", Gold); Slow(.45f, 2.2f); }
        }
        void Crumbs(Vector2 p) { Snd.Play((int)Sfx.Crumb, .6f, .9f + .2f * Random.value); for (int i = 0; i < 9; i++) Toss("crumb", V(p + Random.insideUnitCircle * .3f, .3f), Color.white, Random.Range(.08f, .2f), 1.7f, .8f); Fx.Burst(V(p, .3f), 6, Gfx.Hex("#ffe0a8"), 1.6f, .3f, .4f, 7, 0, 0); }
        void Boom(Vector2 p) { Snd.Play((int)Sfx.Boom, .9f); var at = V(p, .4f); Rig.Shake(.5f); flash = .5f; Fx.Burst(at, 26, Gfx.Hex("#ff9ac0"), 6, .30f, .7f, 4, 8, 0, Vector3.up * .5f); Fx.Burst(at, 20, Color.white, 4, .4f, .55f, 7, 0, 0); Hoop(at, Gfx.Hex("#ffd0e4"), .4f, 3.3f, .35f); Toss("can", at, Color.white, 1, 3.6f, 1.2f); }
        /// <summary>Kept away from the sides, so that a text does not run off the screen.</summary>
        static Vector2 Inside(Vector2 p, float x) => new(Mathf.Clamp(p.x, -x, x), p.y);
        void Late() => Say("HURRY UP!", "LATE TANKS PAY NOTHING", Color.white);
        void Winds(Tank f) => Snd.Play((int)Sfx.Wind, .4f, f.k == K.Banker ? .8f : 1);
        void Hit() { Snd.Play((int)Sfx.Hurt, .9f); Snd.Duck(.4f, .92f, .1f); tune = .6f; Rig.Shake(.6f); Freeze(.09f); Slow(.3f, 1.6f); flash = 1; var at = V(me, .5f); Fx.Burst(at, 16, Blue, 4.5f, .16f, .5f, 3, 6); Hoop(at, Color.white, .3f, 2.6f, .35f); } float tune;
        void Lost() { Snd.Play((int)Sfx.Out, .9f); Snd.Duck(.18f, .8f, .5f); var at = V(me, .4f); Toss("hero", at, Blue, ME * 1.2f, 2.4f, 2); Toss("key", at, Gold, .5f, 3, 2); for (int i = 0; i < 6; i++) Toss("cog", at, i % 2 == 0 ? Blue : Cream, .15f, 3, 1.6f); }
        void Won(int quick) { wonQuick = quick; winT = 0; Snd.Play((int)Sfx.Won, .85f); Say("TABLE CLEAR!", "+" + (100 * (level + 1)) + (quick > 0 ? "  FAST +" + quick : ""), Color.white); for (int i = 0; i < 34; i++) Fx.Add(new Fx.P { pos = new Vector3(Random.Range(-4f, 4f), Random.Range(3f, 6f), Random.Range(-5f, 5f)), vel = new Vector3(Random.Range(-1f, 1f), Random.Range(-1f, 1f), Random.Range(-1f, 1f)), grav = 3.4f, drag = 1.4f, life = 1.7f, s0 = .22f, s1 = .16f, spin = Random.Range(-8f, 8f), col = BLOCK[i % 5], kind = 6, add = 0, floor = .05f }); }
        void Got(Gift g) { Snd.Play((int)Sfx.Got, .8f); Hoop(V(g.p), Gold, .3f, 2, .35f); Hud.PopWorld(g.k == 1 ? "+1 HEART" : "TRIPLE!", V(Inside(g.p, 2.5f), .8f), .55f, g.k == 1 ? Red : Gold, Ink, 1); }

        void Lively(float dt)
        {
            wordsT += dt; winT += dt; flash = Mathf.Max(0, flash - dt * 2.4f); if (tune > 0 && (tune -= dt) <= 0 && phase != Phase.Out) Snd.Duck(1, 1, .5f); kickS.Step(0, 4, .35f, dt); roll += vel.magnitude * dt; if (vel.sqrMagnitude > .05f) yaw = Mathf.LerpAngle(yaw, Yaw(vel), Ease.K(13, dt)); mat = Color.Lerp(mat, Gfx.Hex(MATS[level / 3 % 5]), Ease.K(4, dt)); for (int i = hoops.Count - 1; i >= 0; i--) { var h = hoops[i]; h.t += dt; if (h.t > h.life) hoops.RemoveAt(i); else hoops[i] = h; }
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.t += dt; b.v.y -= 15 * dt; b.p += b.v * dt; if (b.p.y < .08f && b.v.y < 0) { b.p.y = .08f; b.v = new Vector3(b.v.x * .6f, -b.v.y * .45f, b.v.z * .6f); b.w *= .6f; } b.q = Quaternion.Euler(b.w * dt) * b.q; if (b.t > b.life) bits.RemoveAt(i); else bits[i] = b; } View();
        }

        // ------------------------------------------------------------------ drawing
        protected override void Draw()
        {
            Shader.SetGlobalColor(Mat_, mat.linear); Shader.SetGlobalVector(Sides_, new Vector4(HX, HY, flash, 0)); Gfx.Mesh(quad, Matrix4x4.TRS(new Vector3(0, 0, 2), Quaternion.identity, new Vector3(40, 1, 50)), Color.white, default, art.extra, false); Frame_();
            for (int i = 0; i < map.Length; i++) { if (map[i] == 0) continue; float u = Mathf.Clamp01(fall[i] / .34f); if (fall[i] < 0) continue; float y = (1 - u * u) * 5, sq = fall[i] > .34f && fall[i] < .6f ? 1 - .16f * Mathf.Sin((fall[i] - .34f) / .26f * 3.14f) : 1; int c = i % W, r = i / W, h = (Mathf.Min(c, 7 - c) * 7 + r * 13 + lastTable * 5) % 5; if (h < 0) h += 5; Gfx.Mesh(map[i] == 1 ? "block" : map[i] == 2 ? "biscuit" : "can", V(Mid(i), y), Quaternion.Euler(0, map[i] == 1 ? h % 4 * 90 : h * 31, 0), new Vector3(1, sq, 1), map[i] == 1 ? BLOCK[h] : Color.white); }
            foreach (var h in hoops) { float u = h.t / h.life; Fx.Flat(h.p, Vector3.up, Mathf.Lerp(h.a, h.b, Ease.Out(u)), h.c.A(1 - u), 2, 1); }
            foreach (var b in bits) Gfx.Mesh(b.mesh, b.p, b.q, Vector3.one * b.s * Mathf.Min(1, (b.life - b.t) * 4), b.c); foreach (var f in foes) One(f); Me();
            foreach (var s in shells) { var p = V(s.p, .42f); Color c = s.mine ? s.hops > 0 ? Gold : Color.white : Red; Fx.Flat(V(s.p, .03f), Vector3.up, .34f, Ink.A(.4f), 0, 0); Fx.Line(p - V(s.v).normalized * .55f, p, .22f, c.A(.75f), 0, 0); Gfx.Mesh("ball", p, Quaternion.identity, Vector3.one * (s.mine ? .15f : .18f), c, new Vector4(0, .45f, 0, 0)); if (!s.mine) Fx.Quad(p, .62f, Red.A(.45f), 0, 1); }
            foreach (var g in gifts) { float a = g.t > 9 && Mathf.Repeat(g.t * 6, 1) < .4f ? 0 : 1, y = .45f + .10f * Mathf.Sin(Real * 4); if (a > 0) { Gfx.Mesh(g.k == 1 ? "heart" : "three", V(g.p, y), Quaternion.Euler(34, Mathf.Sin(Real * 2) * 30, 0), Vector3.one * .36f * Ease.Back(g.t * 3), Color.white, new Vector4(0, .25f, 0, 0)); Fx.Flat(V(g.p, .04f), Vector3.up, 1.1f + .1f * Mathf.Sin(Real * 6), Gold.A(.6f), 2, 0); } } HudDraw();
        }
        void Frame_()
        {
            for (int s = -1; s <= 1; s += 2) { for (int i = 0; i < 2; i++) Gfx.Mesh("pencil", new Vector3((i - .5f) * 4.1f, .13f, s * (HY + .20f)), Quaternion.Euler(0, i == 0 ? 90 : -90, 0), Vector3.one * 1.02f, BLOCK[(i + (s > 0 ? 2 : 0)) % 5]); for (int i = 0; i < 3; i++) Gfx.Mesh("pencil", new Vector3(s * (HX + .20f), .13f, (i - 1) * 3.72f), Quaternion.Euler(0, i % 2 * 180, 0), Vector3.one * .92f, BLOCK[(i + (s > 0 ? 1 : 3)) % 5]); }
            // toys that were put aside
            Gfx.Mesh("ball", new Vector3(-2.7f, .42f, -HY - 2.0f), Quaternion.identity, Vector3.one * .42f, Gfx.Hex("#4fd0c0")); Gfx.Mesh("ball", new Vector3(-1.6f, .28f, -HY - 1.5f), Quaternion.identity, Vector3.one * .28f, Gfx.Hex("#ff8ab0")); Gfx.Mesh("pencil", new Vector3(1.9f, .13f, -HY - 2.1f), Quaternion.Euler(0, 68, 0), Vector3.one * .9f, Gfx.Hex("#ff7a5a")); if (Hud.H < 790) return; Gfx.Mesh("block", new Vector3(2.9f, 0, HY + 1.7f), Quaternion.Euler(0, 24, 0), Vector3.one, BLOCK[2]); Gfx.Mesh("biscuit", new Vector3(-2.6f, 0, HY + 1.6f), Quaternion.Euler(0, 40, 0), Vector3.one, Color.white);
        }
        void Body(Vector2 p, float s, float hullYaw, Vector2 d, string top, Color c, float hit, float kick, float key, float drop)
        {
            var at = V(p, drop); Fx.Flat(V(p, .02f), Vector3.up, s * 3.0f, Ink.A(.30f), 0, 0); var fx = new Vector4(hit > 0 ? .7f : 0, 0, 0, 0); var q = Quaternion.Euler(0, hullYaw, 0); float jig = .02f * Mathf.Sin(key * 40); Gfx.Mesh("hull", at + Vector3.up * jig, q, Vector3.one * s, c, fx); Gfx.Mesh("key", at + q * new Vector3(0, .55f * s, -1.02f * s), q * Quaternion.Euler(0, 0, key * 220), Vector3.one * s, Gold, fx); var t = Quaternion.Euler(0, Yaw(d), 0); Gfx.Mesh(top, at + Vector3.up * (.62f * s + jig) - t * Vector3.forward * kick * s, t, Vector3.one * s, c, fx);
        }
        void One(Tank f)
        {
            float t = f.t; if (t < 0) { Fx.Flat(V(f.p, .04f), Vector3.up, 1.2f + .5f * Mathf.Repeat(-t * 3, 1), HUE[(int)f.k].A(.7f), 2, 0); return; } float drop = Mathf.Max(0, 1 - t / .3f); drop = drop * drop * 0 + (t < .3f ? (1 - t * t / .09f) * 5 : t < .5f ? .25f * Mathf.Sin((t - .3f) / .2f * 3.14f) : 0);
            float s = f.r * 1.12f; if (f.wind > 0) { s *= 1 + .05f * Mathf.Sin(Real * 40); Dots(f.line, HUE[(int)f.k], .13f, 1 - f.wind * .8f, null); } Body(f.p, s, Yaw(f.dir), f.aim, TOP[(int)f.k], HUE[(int)f.k], f.hit, .25f * f.back, f.roll + f.t * .15f, drop); if (f.k == K.Big && f.hp < 3 && t > .5f) for (int i = 0; i < 3; i++) Fx.Quad(V(f.p + new Vector2((i - 1) * .24f, .75f), .9f), .20f, i < f.hp ? HUE[3] : Ink, 1, 0);
        }
        void Me()
        {
            if (phase == Phase.Out) return; if (safe > 0 && hurtT > .1f && Mathf.Repeat(Real * 9, 1) < .4f) return; Body(me, ME * 1.2f, yaw, aim, "hero", Blue, hurtT < .1f ? 1 : 0, kickS.x * .4f, roll + Real * .15f, 0); if (triple > 0) Fx.Flat(V(me, .05f), Vector3.up, 1.5f, Gold.A(triple < 2 && Mathf.Repeat(Real * 6, 1) < .5f ? .2f : .8f), 2, 0);
            if (phase == Phase.Fight && (stick.on || stick2.on || Bot)) Dots(line, load > 0 ? new Color(1, 1, 1, .5f) : marked != null ? Gold : Color.white, .15f, 1, marked); if (marked != null && marked.t > 0 && phase == Phase.Fight && (stick.on || stick2.on || Bot)) { Fx.Flat(V(marked.p, .06f), Vector3.up, marked.r * 3.5f + .1f * Mathf.Sin(Real * 12), Gold, 2, 0); if (markedHops > 0) Hud.World("×" + (1 + Mathf.Min(2, markedHops)), V(marked.p + new Vector2(0, .95f), .5f), .42f, Gold, Ink); }
        }
        /// <summary>The line of flight: dots that run along it.</summary>
        void Dots(List<Vector2> l, Color c, float size, float a, Tank end) { float run = Mathf.Repeat(Real * 1.6f, .36f), gone = 0; for (int i = 0; i + 1 < l.Count; i++) { var d = l[i + 1] - l[i]; float m = d.magnitude; if (m < 1e-4f) continue; d /= m; for (float x = run; x < m; x += .36f) { float k = a * Mathf.Clamp01(1.15f - (gone + x) / 13); var p = V(l[i] + d * x, .30f); Fx.Quad(p, size * 1.55f, Ink.A(.55f * k * c.a), 1, 0); Fx.Quad(p, size, c.A(k * c.a), 1, 0); } gone += m; run = Mathf.Repeat(run - m, .36f); } }

        Vector3 Glass(float x, float y, float z) { var c = Gfx.cam.transform; float asp = 412 / Hud.H, k = z * Mathf.Tan(Rig.hfov * .5f * Mathf.Deg2Rad) * asp / Mathf.Min(asp, .72f) * 2 / 412; return c.position + c.rotation * new Vector3((x - 206) * k, (Hud.H / 2 - y) * k, z); }
        void HudDraw()
        {
            float y = Hud.Top + 14, HH = Hud.H; var cr = Gfx.cam.transform.rotation; float per = 5 * Mathf.Tan(Rig.hfov * .5f * Mathf.Deg2Rad) * 2 / 412 * (412 / HH) / Mathf.Min(412 / HH, .72f); int all = Mathf.Max(HEARTS, hearts); for (int i = 0; i < all; i++) { bool full = i < hearts; float s = full ? 12 * (hearts == 1 ? 1 + .14f * Mathf.Sin(Real * 9) : 1) : 9; Gfx.Mesh("heart", Glass(26 + i * 26, y, 5), cr, Vector3.one * s * per, full ? Color.white : Ink, new Vector4(0, full ? .4f : 0, 0, 0), false); }
            Hud.Text(Score.ToString(), 206, y, Mathf.Min(33, 158 / Hud.Width(Score.ToString(), 1)), Color.white, Ink); Hud.Text("TABLE " + (level + 1), 350, y - 7, 17, Color.white, Ink); int n = foes.Count; for (int i = 0; i < n; i++) Hud.Box(350 + (i - (n - 1) * .5f) * 14, y + 13, 11, 11, 3, HUE[(int)foes[i].k], Ink);
            float mid = HH * .42f; if (stick.on || stick2.on) { var s = stick.on ? stick : stick2; if (!Bot) { Hud.Box(s.from.x, HH - s.from.y, 90, 90, 45, Ink.A(.12f), Color.clear); Hud.Box(s.at.x, HH - s.at.y, 42, 42, 21, Color.white.A(.34f), Color.clear); } }
            if (Hud.quiet) { } else if (wordsT < 1.25f && phase != Phase.Out) { float k = Ease.Elastic(wordsT * 2.2f) * Mathf.Min(1, (1.25f - wordsT) * 6), z = Mathf.Min(40, 330 / Mathf.Max(.1f, Hud.Width(words, 1))); Hud.Text(words, 196, mid, z * Mathf.Min(1.06f, k), wordsCol, Ink); if (small != "") Hud.Text(small, 196, mid + 38, Mathf.Min(24, 320 / Hud.Width(small, 1)) * Mathf.Min(1, k), Gold, Ink); }
            else if (!Bot && level == 0 && phase == Phase.Fight && downed == 0)
            {
                float hy = HH * .70f; if (driven < 1.0f && !fired) { Hud.Text("DRAG TO DRIVE", 196, mid, 32, Color.white, Ink); if (!stick.on) { float u = Mathf.Repeat(Real * .7f, 1); Hud.Box(150 + 90 * Ease.S(u * 1.3f), hy, 46, 46, 23, Color.white.A(.92f * Mathf.Min(1, (1 - u) * 6)), Ink.A(Mathf.Min(1, (1 - u) * 6))); } } else if (!fired) Hud.Text("LET GO TO FIRE", 196, mid, 32, Gold, Ink); else if (roundT < 14 && load < -.6f && foes.Count > 0) Hud.Text("SHELLS BOUNCE!", 196, mid, 28, Color.white, Ink);
            }
            if (phase == Phase.Out && phaseT > .8f) { float k = Ease.Back((phaseT - .8f) * 3); Hud.Box(206, mid, 316, 116, 24, Ink.A(.86f * Mathf.Min(1, k)), Color.clear); Hud.Text("WOUND DOWN!", 206, mid - 22, Mathf.Min(33, 286 / Hud.Width("WOUND DOWN!", 1)) * k, Color.white, Ink.A(0)); string t = downed + (downed == 1 ? " TANK" : " TANKS") + ", TABLE " + (level + 1); Hud.Text(t, 206, mid + 22, Mathf.Min(21, 286 / Hud.Width(t, 1)) * k, Gold, Ink.A(0)); }
        }

        // ------------------------------------------------------------------ sounds: pop guns, tin and wood
        protected override void DefineSounds(Synth s)
        {
            float a = 0; Song.Voice tin = (t, hz, len) => (Synth.Sin(t, hz) + .6f * Synth.Sin(t, hz * 2.76f) * Mathf.Exp(-t * 12) + .35f * Synth.Sin(t, hz * 5.4f) * Mathf.Exp(-t * 24)) * Mathf.Exp(-t * 6) * Mathf.Min(1, t * 700); Song.Voice tuba = (t, hz, len) => { float p = Mathf.Repeat(t * hz, 1), w = Mathf.Sin(p * 6.283f) + .4f * Mathf.Sin(p * 12.566f) + .2f * Mathf.Sin(p * 18.85f); return w * Mathf.Min(1, t * 40) * Mathf.Exp(-t * 3.2f) * .8f; };
            s.Sfx((int)Sfx.Bang, .3f, t => { a += (Synth.Noise() - a) * .5f; return Synth.Slide(t, 520, 130, 26) * Mathf.Exp(-t * 16) * .9f + a * Mathf.Exp(-t * 40) * .9f; }); s.Sfx((int)Sfx.Pop, .3f, t => { a += (Synth.Noise() - a) * .3f; return Synth.Slide(t, 330, 95, 20) * Mathf.Exp(-t * 14) * .8f + a * Mathf.Exp(-t * 30) * .8f; });
            s.Sfx((int)Sfx.Ping, .3f, t => tin(t, 1318.5f, 1) * Mathf.Exp(-t * 8) * .5f); s.Sfx((int)Sfx.Clang, .6f, t => (tin(t, 392, 1) + .6f * tin(t, 587, 1)) * .5f); s.Sfx((int)Sfx.Parry, .4f, t => (tin(t, 1760, 1) + tin(t, 2217, 1)) * .35f);
            s.Sfx((int)Sfx.Wreck, .9f, t => { a += (Synth.Noise() - a) * .35f; float o = Synth.Slide(t, 260, 60, 14) * Mathf.Exp(-t * 9) + a * Mathf.Exp(-t * 14); for (int i = 0; i < 5; i++) { float u = t - .08f - i * .085f; if (u > 0) o += tin(u, 700 + 260 * ((i * 3) % 5), 1) * .22f; } return o * .7f; });
            s.Sfx((int)Sfx.Boom, 1.1f, t => { a += (Synth.Noise() - a) * Mathf.Lerp(.5f, .06f, Mathf.Min(1, t * 3)); return Synth.Slide(t, 180, 42, 8) * Mathf.Exp(-t * 5) + a * Synth.Env(t, .008f, .28f) * 1.5f; }); s.Sfx((int)Sfx.Crumb, .35f, t => { float n = Mathf.PerlinNoise(t * 90, 3) > .5f ? 1 : .15f; a += (Synth.Noise() - a) * .6f; return a * n * Mathf.Exp(-t * 13) * .9f; });
            s.Sfx((int)Sfx.Hurt, .8f, t => { a += (Synth.Noise() - a) * .15f; return Synth.Slide(t, 300, 60, 9) * Mathf.Exp(-t * 6) * .9f + a * Mathf.Exp(-t * 9) * 1.2f + tin(t, 311, 1) * .35f; }); s.Sfx((int)Sfx.Wind, .5f, t => { float u = Mathf.Repeat(t, .06f); return tin(u, 900 + 700 * t, 1) * Mathf.Exp(-u * 60) * .5f * (1 - t); });
            s.Sfx((int)Sfx.Lay, .9f, t => { float o = 0; for (int i = 0; i < 7; i++) { float u = t - .30f - i * .05f - (i % 3) * .013f; if (u > 0) o += (Synth.Sin(u, 280 + 90 * (i * 5 % 4)) + .4f * Synth.Sin(u, 760 + 100 * i)) * Mathf.Exp(-u * 42); } return o * .4f; });
            s.Sfx((int)Sfx.Won, 1.4f, t => { float o = 0; int[] n = { 67, 72, 76, 79, 84 }; float[] at = { 0, .12f, .24f, .36f, .52f }; for (int i = 0; i < 5; i++) { float u = t - at[i]; if (u > 0) o += tin(u, Synth.Hz(n[i]), 1); } return o * .34f; }); s.Sfx((int)Sfx.Bank, .9f, t => { float o = 0; for (int i = 0; i < 4; i++) { float u = t - i * .06f; if (u > 0) o += tin(u, Synth.Hz(new[] { 79, 84, 88, 91 }[i]), 1); } return o * .3f; });
            s.Sfx((int)Sfx.Got, .8f, t => { float o = 0; for (int i = 0; i < 3; i++) { float u = t - i * .07f; if (u > 0) o += Song.Pluck(u, Synth.Hz(new[] { 72, 79, 84 }[i]), 1); } return o * .4f; }); s.Sfx((int)Sfx.Out, 1.8f, t => { float o = 0; int[] n = { 72, 68, 65, 60 }; for (int i = 0; i < 4; i++) { float u = t - i * .24f; if (u > 0) o += tin(u, Synth.Hz(n[i]), 1); } float k = Mathf.Repeat(t, .05f + .09f * t); return o * .38f + Mathf.Exp(-k * 160) * Synth.Sin(k, 1400) * .25f * Mathf.Exp(-t * 1.4f); });
            // a toy march of our own in C: tuba on the beat, chords after it, a tin glockenspiel above and a small drum
            var m = new Song { bpm = 126, bars = 8, gain = .42f }; int[] root = { 36, 36, 41, 43, 45, 41, 43, 36 }; int[][] ch = { new[] { 60, 64, 67 }, new[] { 60, 64, 67 }, new[] { 60, 65, 69 }, new[] { 59, 62, 67 }, new[] { 60, 64, 69 }, new[] { 60, 65, 69 }, new[] { 59, 62, 65 }, new[] { 60, 64, 67 } };
            int[][] tune = { new[] { 76, 0, 79, 0, 84, 0, 79, 76 }, new[] { 77, 0, 76, 0, 72, 0, 0, 0 }, new[] { 81, 0, 84, 0, 81, 0, 77, 79 }, new[] { 79, 0, 74, 0, 71, 0, 0, 74 }, new[] { 76, 0, 81, 0, 84, 0, 83, 81 }, new[] { 81, 0, 77, 0, 72, 0, 0, 77 }, new[] { 79, 77, 74, 0, 71, 74, 77, 0 }, new[] { 76, 0, 72, 0, 72, 0, 0, 0 } };
            for (int b = 0; b < 8; b++) { float at = b * 4; for (int i = 0; i < 4; i++) { m.Add(tuba, at + i, .8f, root[b] + (i % 2 == 1 ? (b == 3 || b == 6 ? -5 : 7) : 0), .40f, .2f); foreach (int k in ch[b]) m.Add(Song.Pluck, at + i + .5f, .3f, k, .09f, .15f); } for (int i = 0; i < 8; i++) { if (tune[b][i] > 0) m.Add(tin, at + i * .5f, .5f, tune[b][i], .24f, .5f); } foreach (float q in new[] { 0f, 1f, 1.5f, 2f, 3f, 3.25f, 3.5f }) m.Add(Song.Snare, at + q, .1f, 60, q % 1 == 0 ? .10f : .05f, .08f); m.Add(Song.Kick, at, .2f, 40, .36f); m.Add(Song.Kick, at + 2, .2f, 40, .32f); }
            s.Music(Snd.MUSIC, m);
        }
    }
}
