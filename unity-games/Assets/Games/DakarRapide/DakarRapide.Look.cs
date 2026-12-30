using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    public sealed partial class DakarRapide
    {
        protected override void DefineSounds(Synth s) { }
        static Color C(string h) => Gfx.Hex(h); static readonly Color[] PLACE = { C("#ff8a1f"), C("#19b8e6"), C("#f2425f"), C("#35c25a"), C("#a266ff") }; static readonly Color Ink = C("#2a1a12"), White = Color.white, Gold = C("#ffcf33");
        Mesh cube, sheet; Material ground; float sceneT, camA, camH, fov, shown, blockT; Vector2 camP; Texture2D sdf; readonly List<(Vector3 at, Vector3 size, float turn, Color c)> houses = new();
        void Make()
        {
            cube = Shapes.Cube(); sdf = new Texture2D(DakarMap.W, DakarMap.H, TextureFormat.RHalf, false, true) { filterMode = FilterMode.Bilinear, wrapMode = TextureWrapMode.Clamp }; var h = new ushort[DakarMap.W * DakarMap.H]; for (int i = 0; i < h.Length; i++) h[i] = Mathf.FloatToHalf(map.d[i]); sdf.SetPixelData(h, 0); sdf.Apply(false);
            ground = new Material(art.extra); ground.SetTexture("_DkMap", sdf); sheet = new Mesh { vertices = new Vector3[] { new(-1, 0, -1), new(-1, 0, 1), new(1, 0, 1), new(1, 0, -1) }, triangles = new[] { 0, 1, 2, 0, 2, 3 } }; sheet.bounds = new Bounds(Vector3.zero, Vector3.one * 9999);
            var r = new Rng(3); Color[] cs = { C("#f0d9b0"), C("#e8b98a"), C("#dfe6e0"), C("#e79a76"), C("#9cc7c9") }; for (float y = -30; y < 210; y += 9.5f) for (float x = -14; x < 165; x += 9.5f) { var p = new Vector2(x + r.R(-1, 1), y + r.R(-1, 1)); float d = map.D(p); if (d < 7.2f || d > 40) continue; float hi = r.R(3, 7); houses.Add((new Vector3(p.x, hi / 2, p.y), new Vector3(8, hi, 8), 0, cs[r.I(5)])); }
        }
        void LookBegin()
        {
            sceneT = 0; camA = R.car.h; camP = R.car.p; fov = 44; shown = 0; blockT = 0; Gfx.World(C("#9fc4ee").Mul(.55f), C("#e09a5c").Mul(.50f), C("#ffe0b0").Mul(.4f), C("#3a4a86").Mul(.32f), C("#ffd2a0"), C("#ffd9a8"), 70, 260); Gfx.Lamp(Vector3.zero, 1, Color.black, 0); Eye(0);
        }
        static float Turnto(float from, float to) => Mathf.Repeat(to - from + Mathf.PI, 2 * Mathf.PI) - Mathf.PI;
        void Eye(float dt)
        {
            var c = R.car; float want = c.a + c.slip * .35f; camA += Turnto(camA, want) * (dt <= 0 ? 1 : Ease.K(c.sp < 2 ? 2.2f : 4.2f, dt)); camP = Vector2.Lerp(camP, c.p, dt <= 0 ? 1 : Ease.K(14, dt)); fov = Mathf.Lerp(fov, 42 + 5 * Mathf.Clamp01(c.sp / DakarCar.TOP) + (c.push > 0 ? 7 : 0), dt <= 0 ? 1 : Ease.K(4, dt)); Rig.hfov = fov;
            var f = new Vector3(Mathf.Sin(camA), 0, Mathf.Cos(camA)); var p = new Vector3(camP.x, 0, camP.y); float tall = Mathf.InverseLerp(1.35f, 2.1f, Hud.H / 412); Rig.Look(p - f * 10.2f + Vector3.up * 8.8f, p + f * Mathf.Lerp(4.5f, 7.5f, tall), Vector3.up);
        }
        void Lively(float dt) { sceneT += dt; shown = Mathf.Lerp(shown, R.francs, Ease.K(9, dt)); if (dt > 0) Eye(dt); var c = R.car; if (c.drift != 0 && (blockT -= dt) < 0) { blockT = .03f; for (int k = -1; k <= 1; k += 2) { var q = c.p - c.F * 1.7f + c.R * k; Fx.Add(new Fx.P { pos = new Vector3(q.x, .3f, q.y), vel = new Vector3(0, 1, 0), life = .6f, s0 = .4f, s1 = 1.6f, col = c.level == 3 ? C("#ff5ad0") : c.level == 2 ? C("#ff9a2a") : c.level == 1 ? C("#58c8ff") : C("#e8d2b0").A(.6f), kind = 7, floor = -9 }); } } }
        void Heard()
        {
            foreach (var e in R.events) switch (e.kind)
            {
                case DakarRules.Ev.Drop: Hud.PopHud("+" + e.pay + (e.fast ? " FAST" : "") + (e.smooth ? " SMOOTH" : "") + (e.full ? " FULL" : ""), 206, Hud.H * .3f, 30, PLACE[e.n], Ink, 1.4f); break;
                case DakarRules.Ev.Push: pushes++; Rig.Kick(new Vector3(0, 0, -2)); break; case DakarRules.Ev.Crash: case DakarRules.Ev.Bump: if (e.kind == DakarRules.Ev.Bump) bumps++; Rig.Shake(.4f); Fx.Burst(new Vector3(e.at.x, 1, e.at.y), 12, White, 7, .25f, .5f); break;
            }
        }
        void Ended() { }
        static Vector3 V(Vector2 p, float y = 0) => new(p.x, y, p.y);
        void Block(Vector3 at, Vector3 size, float turn, Color c) => Gfx.Mesh(cube, Matrix4x4.TRS(at, Quaternion.Euler(0, turn * Mathf.Rad2Deg, 0), size), c);
        protected override void Draw()
        {
            Gfx.Sun(new Vector3(.62f, -.62f, .30f), C("#ffdca8"), 1.0f, .8f); Shader.SetGlobalVector("_DkBox", new Vector4(DakarMap.X0, DakarMap.Y0, 1f / DakarMap.W, 1f / DakarMap.H)); Gfx.Mesh(sheet, Matrix4x4.TRS(V(camP), Quaternion.identity, Vector3.one * 420), White, default, ground, false);
            foreach (var h in houses) if (((Vector2)new Vector2(h.at.x, h.at.z) - camP).sqrMagnitude < 150 * 150) Block(h.at, h.size, h.turn, h.c); Block(V(DakarMap.N[DakarMap.ROUND], 3), new Vector3(3, 6, 3), .4f, C("#8a6a4a"));
            var c = R.car; var body = Quaternion.Euler(0, c.h * Mathf.Rad2Deg, 0) * Quaternion.Euler(-c.pitch.x * Mathf.Rad2Deg, 0, c.roll.x * Mathf.Rad2Deg); var at = V(c.p, .55f + c.lift.x * .12f); void Part(Vector3 o, Vector3 s, Color k) => Gfx.Mesh(cube, Matrix4x4.TRS(at + body * o, body, s), k); Part(new Vector3(0, .75f, -.2f), new Vector3(2.1f, 1.5f, 4.0f), C("#ffcf33")); Part(new Vector3(0, .3f, -.2f), new Vector3(2.14f, .7f, 4.04f), C("#1c5fb8")); Part(new Vector3(0, .5f, 2.1f), new Vector3(1.8f, .9f, .9f), C("#1c5fb8")); Part(new Vector3(0, 1.55f, -.2f), new Vector3(1.9f, .1f, 3.6f), White); for (int i = 0; i < 4; i++) { var o = new Vector3(i % 2 == 0 ? -.95f : .95f, .35f, i < 2 ? 1.6f : -1.5f); var q = Quaternion.Euler(0, c.h * Mathf.Rad2Deg + (i < 2 ? c.steer * 26 : 0), 0); Gfx.Mesh(cube, Matrix4x4.TRS(V(c.p) + Quaternion.Euler(0, c.h * Mathf.Rad2Deg, 0) * o, q, new Vector3(.3f, .7f, .7f)), Ink); }
            for (int i = 0; i < R.others.Length; i++) { var o = R.others[i]; Block(V(o.p, .7f), o.kind == 2 ? new Vector3(1.4f, 1.2f, 2.6f) : new Vector3(1.8f, 1.3f, 3.6f), o.h, o.kind == 2 ? C("#8a5a34") : o.kind == 1 ? C("#e8e4da") : C("#f4b51e")); }
            for (int i = 0; i < 5; i++) { bool want = false; foreach (var r in R.riders) want |= r.to == i; Fx.Flat(V(R.placeAt[i], .06f), Vector3.up, DakarRules.RING, PLACE[i].A(want ? 1 : .35f), 2, 0); Block(V(R.placeStand[i], want ? 4 : 2), new Vector3(1, want ? 8 : 4, 1), 0, PLACE[i]); }
            for (int i = 0; i < 2; i++) { Fx.Flat(V(R.pumpAt[i], .06f), Vector3.up, DakarRules.RING, White.A(.7f), 2, 0); Block(V(R.pumpStand[i], 1.5f), new Vector3(1.4f, 3, 1.4f), 0, White); }
            for (int i = 0; i < DakarRules.WAIT; i++) if (R.clients[i].on) { var q = R.clients[i]; Fx.Flat(V(q.stop, .06f), Vector3.up, DakarRules.RING, PLACE[q.to], 2, 0); Block(V(q.p, 1 + .15f * Mathf.Abs(Mathf.Sin(sceneT * 6 + i))), new Vector3(.8f, 2, .8f), 0, PLACE[q.to]); }
            foreach (var t in R.things) Gfx.Mesh(cube, Matrix4x4.TRS(V(t.p, .8f), Quaternion.Euler(0, sceneT * 160, 0), Vector3.one * (t.kind == 0 ? .7f : 1)), t.kind == 0 ? Gold : t.kind == 1 ? C("#ff7a2a") : C("#6b3a1e"));
            // the way
            if (aim >= 0) { var k = aim >= 20 ? White : aim >= 10 ? PLACE[R.clients[aim - 10].to] : PLACE[aim]; float run = 0, mark = 7 + 4 - sceneT * 7 % 4; for (int i = 1; i < way.Count && run < 70; i++) { var a = way[i - 1]; var b = way[i]; float l = (b - a).magnitude; while (mark < run + l) { var q = Vector2.Lerp(a, b, (mark - run) / l); var d = (b - a) / l; for (int s = -1; s <= 1; s += 2) { var tip = q + d * .8f; var tail = q - d * .3f + new Vector2(d.y, -d.x) * (s * 1.1f); Gfx.Mesh(cube, Matrix4x4.TRS(V((tip + tail) / 2, .07f), Quaternion.LookRotation(V(tip - tail)), new Vector3(.45f, .03f, (tip - tail).magnitude)), k, new Vector4(0, .5f, 0, 0), null, false); } mark += 4; } run += l; } }
            Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, 92, 44, White, Ink); Hud.Box(206, 130, 160, 14, 7, C("#00000066"), Ink); float fu = R.fuel / 100; Hud.Box(206 - 76 * (1 - fu), 130, 152 * fu, 9, 4.5f, fu < .28f ? C("#ff4a3a") : C("#ffcf33"), Color.clear); for (int i = 0; i < R.riders.Count; i++) Hud.Box(150 + i * 36, 156, 26, 26, 13, PLACE[R.riders[i].to], White);
        }
    }
}
