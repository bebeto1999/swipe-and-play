using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Sneaky Level looks and sounds like: a toy theatre with card scenery, a wooden puppet on strings, red cloth and three kinds of guests.</summary>
    public sealed partial class SneakyLevel
    {
        static readonly Color Ink = Gfx.Hex("#2c1030"), Gold = Gfx.Hex("#ffd348"), Red = Gfx.Hex("#ff4d6a"), Cream = Gfx.Hex("#fff3da"), Cloth = Gfx.Hex("#d3213f"), Cloth2 = Gfx.Hex("#a81638");
        enum Sfx { Jump = 1, Step1, Step2, Land, Pins, Bonk, Squeak, Boing, Roll, Ticket, Past, Door, Won, Curtain, Ran, Out, Heart }

        Mesh quad; float cloth, wordsT, squash, spin, stride, darkness, doorOpen, gasp, tune; int lastFoot, act; string words = "", small = ""; Color wordsCol; bool doorSaid; readonly Vector3[] corners = new Vector3[8];
        struct Bit { public string mesh; public Vector3 p, v, w; public Quaternion q; public float s, t, life; public Color c; } readonly List<Bit> bits = new();
        static readonly int Spot_ = Shader.PropertyToID("_SlSpot"), Time_ = Shader.PropertyToID("_SlTime");

        protected override void Build() { quad = new Mesh { vertices = new[] { new Vector3(-.5f, -.5f, 0), new Vector3(-.5f, .5f, 0), new Vector3(.5f, .5f, 0), new Vector3(.5f, -.5f, 0) }, triangles = new[] { 0, 1, 2, 0, 2, 3 }, normals = new[] { Vector3.back, Vector3.back, Vector3.back, Vector3.back }, name = "quad" }; Lights(0); }
        void Lights(float d) { float k = 1 - .80f * d; Gfx.World(Gfx.Hex("#ffe6d0").Mul(.62f * k), Gfx.Hex("#d98a7a").Mul(.55f * k), Gfx.Hex("#fff0d0").Mul(k), Gfx.Hex("#5a2a6a").Mul(.38f * k), Cream, Cream, 90, 99); Gfx.Sun(new Vector3(.38f, -.72f, .62f), Gfx.Hex("#fff0d6"), 1.05f * k, .55f); Gfx.Lamp(new Vector3(x, y + 1.1f, -1.6f), 4.2f, Gfx.Hex("#ffe2a0"), 1.9f * d); }
        void LookBegin() { bits.Clear(); cloth = 1; wordsT = 9; squash = spin = stride = darkness = doorOpen = gasp = tune = 0; lastFoot = 0; act = level / 3 % 4; words = small = ""; wordsCol = Color.white; doorSaid = false; View(); }
        static float PerPixel() { float asp = 412 / Hud.H; return Mathf.Tan(Rig.hfov * .5f * Mathf.Deg2Rad) * asp / Mathf.Min(asp, .72f) * 2 / 412; }
        void View()
        {
            float tall = Mathf.InverseLerp(500, 880, Hud.H); Rig.hfov = 22; var q = Quaternion.Euler(5, 0, 0); for (int i = 0; i < 8; i++) corners[i] = new Vector3(i % 2 == 0 ? -WIDE - .35f : WIDE + .35f, i < 4 ? -.75f : TOP - .5f, (i & 2) == 0 ? -.5f : .5f);
            float top = Hud.Top + 44 + 30 * tall, low = Mathf.Lerp(20, 120, tall); Rig.rot = q; Rig.pos = Rig.Fit(corners, 8, q, Rig.hfov, 412 / Hud.H, .90f, 1 - 2 * low / Hud.H, 1 - 2 * top / Hud.H);
            // the app's Skip tab lies over the right edge: only cloth hangs there
            var near = Quaternion.Inverse(q) * (new Vector3(WIDE, 2, -.5f) - Rig.pos); float px = near.z * PerPixel(), wall = 206 + near.x / px; if (wall > 350) Rig.pos += q * new Vector3((wall - 350) * px, 0, 0);
        }

        // ------------------------------------------------------------------ what the rules tell the picture
        void Say(string s, string s2, Color c) { words = s; small = s2; wordsT = 0; wordsCol = c; }
        void Toss(string mesh, Vector3 at, Color c, float s, float force) => bits.Add(new Bit { mesh = mesh, p = at, v = new Vector3(Random.Range(-1f, 1f) * force, Random.Range(.6f, 1.2f) * force + 2, -Random.Range(.2f, 1f) * force), q = Random.rotation, w = Random.insideUnitSphere * 600, s = s, life = 1.1f, c = c });
        void Hop() { Snd.Play((int)Sfx.Jump, .5f, 1 + .05f * Random.value); squash = -.22f; Fx.Burst(new Vector3(x, y + .05f, -.2f), 4, Cream, 1.2f, .16f, .3f, 7, 0, 0); }
        void Landed() { Snd.Play((int)Sfx.Land, .32f); squash = .20f; Fx.Burst(new Vector3(x, y + .05f, -.2f), 5, Cream, 1.4f, .16f, .3f, 7, 0, 0); }
        void Springs(Trap t) { Snd.Play((int)Sfx.Pins, .5f); Fx.Burst(new Vector3(t.x, Y(t.floor) + .1f, -.3f), 5, Gold, 2, .09f, .25f, 3, 4); }
        void Rolls(Trap t) => Snd.Play((int)Sfx.Roll, t.k == K.Ball ? .4f : .3f, t.k == K.Ball ? .8f : 1.4f);
        void Squeak(Trap t) { Snd.Play((int)Sfx.Squeak, .5f); Fx.Burst(new Vector3(t.x, Y(t.floor) + .3f, -.3f), 6, Gold, 2, .10f, .35f, 3, 3); }
        void Boing(Trap t) { Snd.Play((int)Sfx.Boing, .7f); squash = -.3f; }
        void Past(Trap t, int pay) { Snd.Play((int)Sfx.Past, .28f, 1 + .06f * Mathf.Min(8, level)); Hud.PopWorld("+" + pay, new Vector3(Inside(t.x, 3.6f), Y(t.floor) + 1.0f, -1), .34f, Color.white, Ink, .6f, .7f); }
        void Took(Vector2 p) { Snd.Play((int)Sfx.Ticket, .6f); var at = new Vector3(p.x, p.y, -.4f); Fx.Burst(at, 10, Gold, 3, .13f, .4f, 4, 3); Fx.Ring(at, Gold, .2f, 1.3f, .25f); Hud.PopWorld("+50", at + Vector3.up * .3f, .42f, Gold, Ink, .7f, .8f); }
        static float Inside(float v, float m) => Mathf.Clamp(v, -m, m);
        void Bonk(Trap t, bool free) { Snd.Play((int)Sfx.Bonk, .85f); Snd.Duck(.4f, .92f, .1f); tune = .7f; gasp = 1; spin = 0; Freeze(.07f); Rig.Shake(.4f); var at = new Vector3(x, y + .6f, -.5f); Fx.Burst(at, 12, Gold, 4, .16f, .5f, 4, 5); Fx.Burst(at, 8, Color.white, 2.4f, .3f, .35f, 7, 0, 0); if (t.k == K.Fake) for (int i = 0; i < 3; i++) Fx.Burst(new Vector3(t.x, y + .5f, 0), 4, Gfx.Hex("#c79558"), 3, .2f, .5f, 6, 6, 0); if (hearts > 0) Hud.PopWorld("FOOLED!", new Vector3(Inside(x, 2.4f), y + 1.55f, -1), .62f, free ? Gold : Red, free ? Ink : Color.white, .95f, .5f); }
        void Lost() { Snd.Play((int)Sfx.Out, .8f); Snd.Duck(.15f, .8f, .5f); }
        void RanOff() { Snd.Play((int)Sfx.Ran, .7f); doorSaid = true; Hud.PopWorld("HEY! COME BACK!", new Vector3(0, Y(3) + 2.1f, -1), .46f, Color.white, Ink, 1.1f, .4f); }
        void Through(int pay, bool heart) { Snd.Play((int)Sfx.Door, .6f); Snd.Play((int)Sfx.Won, clean ? .7f : .45f, clean ? 1 : .9f); if (heart) Snd.Play((int)Sfx.Heart, .7f); for (int i = 0; i < (clean ? 26 : 10); i++) Fx.Add(new Fx.P { pos = new Vector3(Random.Range(-4f, 4f), Random.Range(12f, 14f), -.8f), vel = new Vector3(Random.Range(-1f, 1f), Random.Range(-4f, -1f), 0), grav = 4, drag = 1.2f, life = 1.5f, s0 = .22f, s1 = .16f, spin = Random.Range(-8f, 8f), col = i % 3 == 0 ? Gold : i % 3 == 1 ? Red : Gfx.Hex("#4fd0c0"), kind = 6, add = 0, floor = -99 }); Say(clean ? "NOT FOOLED!" : "THROUGH!", "+" + pay + (heart ? "  +1 HEART" : clean && streak > 1 ? "  " + streak + " IN A ROW" : ""), clean ? Gold : Color.white); }
        void Falls() => Snd.Play((int)Sfx.Curtain, .4f);
        void Rises() { Snd.Play((int)Sfx.Curtain, .4f, 1.15f); act = level / 3 % 4; doorOpen = 0; doorSaid = false; if (dark) Say("LIGHTS OUT!", "ROOM " + (level + 1), Color.white); }

        void Lively(float dt)
        {
            wordsT += dt; if (tune > 0 && (tune -= dt) <= 0 && phase != Phase.Out) Snd.Duck(1, 1, .5f); gasp = Mathf.Max(0, gasp - dt * 1.2f); squash = Mathf.Lerp(squash, 0, Ease.K(14, dt)); darkness = Mathf.MoveTowards(darkness, dark && phase != Phase.Shut && phase != Phase.Out ? 1 : 0, dt * 3);
            float want_ = phase switch { Phase.Shut => 1, Phase.Out => phaseT > .8f ? 1 : 0, Phase.Open => phaseT < .08f ? 1 : 0, _ => 0 }; cloth = Mathf.MoveTowards(cloth, want_, dt * (phase == Phase.Out ? 2.2f : 3.6f)); doorOpen = Mathf.MoveTowards(doorOpen, phase == Phase.Enter ? 1 : 0, dt * 7);
            if (phase == Phase.Play && ground) { stride += WALK * Pace * slow * dt; int foot = Mathf.FloorToInt(stride / .62f); if (foot != lastFoot) { lastFoot = foot; Snd.Play(foot % 2 == 0 ? (int)Sfx.Step1 : (int)Sfx.Step2, .16f); } }
            for (int i = 0; i < tickets.Count; i++) { var k = tickets[i]; k.t += dt; tickets[i] = k; }
            for (int i = bits.Count - 1; i >= 0; i--) { var b = bits[i]; b.t += dt; b.v.y -= 15 * dt; b.p += b.v * dt; b.q = Quaternion.Euler(b.w * dt) * b.q; if (b.t > b.life) bits.RemoveAt(i); else bits[i] = b; } View();
        }

        // ------------------------------------------------------------------ drawing
        void Sheet(float x0, float x1, float y0, float y1, float z, Color c, Vector4 fx) => Gfx.Mesh(quad, Matrix4x4.TRS(new Vector3((x0 + x1) / 2, (y0 + y1) / 2, z), Quaternion.identity, new Vector3(Mathf.Max(.001f, x1 - x0), y1 - y0, 1)), c, fx, art.extra, false);
        protected override void Draw()
        {
            Lights(darkness); Shader.SetGlobalVector(Spot_, new Vector4(x, y + .7f, 3.4f, darkness * .86f)); Shader.SetGlobalFloat(Time_, Real);
            Sheet(-14, 14, -12, 30, 5, Color.white, new Vector4(0, 0, 0, 0)); Sheet(-4.9f, 4.9f, -.3f, TOP, 1.3f, Color.white, new Vector4(1, act, 0, 0));
            for (int f = 0; f < FLOORS; f++) { bool last = f == FLOORS - 1; Gfx.Mesh("board", new Vector3(last ? 0 : X(f, 3.95f), Y(f) - .125f, 0), Quaternion.identity, new Vector3(last ? 1.2f : 1, 1, 1), Color.white); if (!last) for (int s = 0; s < 2; s++) if (Seen(X(f, s * 7 + .4f))) Fx.Line(new Vector3(X(f, s * 7 + .4f), Y(f), .3f), new Vector3(X(f, s * 7 + .4f), TOP, .3f), .05f, Ink.A(.35f), 0, 0); }
            Gfx.Mesh("board", new Vector3(0, -.60f, -.35f), Quaternion.identity, new Vector3(1.32f, 2.8f, 1), Gfx.Hex("#b8607a")); Gfx.Mesh("board", new Vector3(0, TOP + .7f, -.7f), Quaternion.identity, new Vector3(1.5f, 2.2f, 1), Gfx.Hex("#ffd98a"));
            foreach (var t in traps) One(t); foreach (var k in tickets) if (!k.got) { float b = Mathf.Sin(Real * 3 + k.p.x); Gfx.Mesh("ticket", new Vector3(k.p.x, k.p.y + .06f * b, 0), Quaternion.Euler(0, 24 * Mathf.Sin(Real * 2 + k.p.y), -12), Vector3.one * 1.05f, Color.white, new Vector4(0, .22f, 0, 0)); if (Seen(k.p.x)) Fx.Line(new Vector3(k.p.x, k.p.y + .2f, .05f), new Vector3(k.p.x, k.floor == 0 ? TOP : Y(k.floor - 1) - .25f, .05f), .03f, Ink.A(.4f), 0, 0); }
            Door(); if (phase != Phase.Shut) Me(); foreach (var b in bits) Gfx.Mesh(b.mesh, b.p, b.q, Vector3.one * b.s, b.c);
            // cloth: the sides, the closing halves, the scallops above
            float gather = 1 - cloth, edge = Mathf.Lerp(4.75f, -.05f, Ease.S(cloth)); if (cloth > .002f) { Sheet(-4.95f, -edge, -.35f, TOP + .2f, -.72f, Cloth, new Vector4(2, 5, gather, 13)); Sheet(edge, 4.95f, -.35f, TOP + .2f, -.72f, Cloth, new Vector4(2, 5, gather, 13)); }
            Sheet(-9, -4.62f, -.9f, TOP + .6f, -.8f, Cloth2, new Vector4(2, 5, .3f, 14)); Sheet(4.62f, 9, -.9f, TOP + .6f, -.8f, Cloth2, new Vector4(2, 5, .3f, 14)); Sheet(-7.2f, 7.2f, TOP - .85f, TOP + .6f, -.9f, Cloth, new Vector4(3, 9, 0, 0)); Guests(); HudDraw();
        }
        void Guests()
        {
            for (int i = 0; i < 6; i++) { float jump = gasp * Mathf.Abs(Mathf.Sin(gasp * 9 + i)) * .35f + (phase is Phase.Enter or Phase.Shut ? .22f * Mathf.Abs(Mathf.Sin(Real * 9 + i * 1.3f)) : 0); Gfx.Mesh("guest" + (i * 2 + 1) % 3, new Vector3(-4.4f + i * 1.72f, -2.15f + .05f * Mathf.Sin(Real * 1.7f + i * 2) + jump, -1.5f), Quaternion.Euler(0, 14 * Mathf.Sin(Real * .6f + i), 0), Vector3.one * .82f, Color.white.Mul(.62f)); }
        }
        /// <summary>Glows and strings are drawn after the cloth: they only show where the curtain is open.</summary>
        bool Seen(float at) => Mathf.Abs(at) < Mathf.Lerp(4.75f, -.05f, Ease.S(cloth));
        void One(Trap t)
        {
            float b = Y(t.floor); switch (t.k)
            {
                case K.Pins: Gfx.Mesh("slot", new Vector3(t.x, b + .01f, 0), Quaternion.identity, Vector3.one, Color.white); float peek = t.on ? Mathf.Lerp(.2f, 1, Ease.Back(t.pop)) : t.floor == floor && (t.x - x) * dir is > 0 and < 3.6f ? .24f + .05f * Mathf.Sin(Real * 40) : .10f; Gfx.Mesh("pins", new Vector3(t.x, b + .01f, 0), Quaternion.identity, new Vector3(1, peek, 1), Color.white, new Vector4(0, .10f, 0, 0)); break;
                case K.Wheels: Gfx.Mesh("cart", new Vector3(t.x, b, 0), Quaternion.Euler(0, 0, t.on && t.roll < ROLL ? -dir * 9 : 2 * Mathf.Sin(Real * 7)), Vector3.one, Color.white, new Vector4(0, .08f, 0, 0)); break;
                case K.Ball: if (!t.gone) { float r = (t.x0 - t.x) / .44f * Mathf.Rad2Deg; Gfx.Mesh("roller", new Vector3(t.x, b + .44f + (t.on ? 0 : .02f * Mathf.Sin(Real * 9)), 0), Quaternion.Euler(0, 0, r + (t.on ? 0 : 6 * Mathf.Sin(Real * 6))), Vector3.one, Color.white); } break;
                case K.Duck: { float sw = t.hurt ? 26 * Mathf.Sin(Real * 7) * Mathf.Exp(-Mathf.Min(3, phaseT) * 1.4f) : 3 * Mathf.Sin(Real * 1.8f + t.x); var top = new Vector3(t.x, t.floor == 0 ? TOP : b + GAP - .25f, 0); var q = Quaternion.Euler(0, 0, sw); var at = top + q * new Vector3(0, b + 1.38f - top.y, 0); if (Seen(t.x)) Fx.Line(top, at + q * Vector3.up * .5f, .05f, Ink, 0, 0); Gfx.Mesh("lamp", at, q, Vector3.one, Color.white); Gfx.Mesh("bulb", at, q, Vector3.one, Color.white, new Vector4(0, 1.2f, 0, 0)); if (Seen(t.x)) Fx.Quad(at + Vector3.up * .05f, 1.2f, Gfx.Hex("#ffe08a").A(.35f), 0, 1); float k = t.on ? Mathf.Min(t.t * 5, 1) : 0; if (!t.on || t.t < .9f) Gfx.Mesh("duck", new Vector3(t.x + (t.on ? dir * t.t * 3 : 0), b + (t.on ? 5.5f * t.t - 9 * t.t * t.t : 0), t.on ? -t.t * 1.6f : 0), Quaternion.Euler(0, -Dir(t.floor) * 105, t.on ? -dir * t.t * 500 : 0), Vector3.one * (1 + .25f * k), Color.white); break; }
                case K.Fake: { float fall = t.gone ? Mathf.Min(1, t.t * 4) : 0; Gfx.Mesh("fake", new Vector3(t.x, b, t.gone ? .1f : 0), Quaternion.Euler(84 * fall * fall, t.gone ? 0 : 5 * Mathf.Sin(Real * 1.3f), t.gone ? 0 : 3.5f + 1.5f * Mathf.Sin(Real * 2.4f)), Vector3.one, Color.white); break; }
                case K.Spring: { float k = t.on ? .45f * Mathf.Exp(-t.t * 7) * Mathf.Cos(t.t * 34) : .05f * Mathf.Sin(Real * 5); Gfx.Mesh("pad", new Vector3(t.x, b, 0), Quaternion.identity, new Vector3(1, 1 + k, 1), Color.white); float d = Dir(t.floor); for (int i = 0; i < 3; i++) Gfx.Mesh("pins", new Vector3(t.x + d * (STRIP0 + .48f + i * .97f), b, 0), Quaternion.identity, new Vector3(1.14f, .95f, 1), Color.white, new Vector4(0, .10f, 0, 0)); break; }
            }
        }
        void Door()
        {
            float b = Y(3), run = doorRan && doorT < .7f ? 1 : 0, hop = run * Mathf.Abs(Mathf.Sin(doorT * 18)) * .5f + run * 1.5f * Mathf.Sin(Mathf.Min(1, doorT / .7f) * 3.14f); var at = new Vector3(doorX, b + hop + (run > 0 ? .25f : 0), .12f); var q = Quaternion.Euler(0, 0, run * 10 * Mathf.Sin(doorT * 26)); float shy = doorRuns && !doorRan ? 2.2f * Mathf.Sin(Real * 11) * (Mathf.Repeat(Real, 1.6f) < .5f ? 1 : 0) : 0; q *= Quaternion.Euler(0, 0, shy);
            Gfx.Mesh("frame", at, q, Vector3.one * 1.04f, Color.white); if (doorOpen > .01f && Seen(doorX)) Fx.Quad(at + new Vector3(0, .7f, .05f), 2.6f * doorOpen, Gfx.Hex("#ffe9a0").A(.8f * doorOpen), 0, 1); Gfx.Mesh("leaf", at + q * new Vector3(-.42f, .02f, .02f), q * Quaternion.Euler(0, 105 * Ease.Out(doorOpen), 0), Vector3.one, Color.white);
            if (doorRan) for (int s = -1; s <= 1; s += 2) Gfx.Mesh("leg", at + new Vector3(s * .3f, .06f, -.05f), Quaternion.Euler(run * 60 * Mathf.Sin(doorT * 30 + s), 180, 0) , new Vector3(1.2f, run > 0 ? 1.1f : .2f, 1.2f), Color.white);
        }
        void Me()
        {
            float px = x, py = y, tilt = 0, size = 1, z = -.05f; bool limp = false; float face = dir > 0 ? 122 : -122; if (phase is Phase.Flop or Phase.Out)
            {
                float t = phaseT; limp = true; if (t < .45f || phase == Phase.Out) { float u = Mathf.Min(t, phase == Phase.Out ? 1.2f : .45f); px = flopX - dir * u * 1.6f; py = Mathf.Max(Y(floor) + .05f, flopY + 4.2f * u - 12 * u * u); px = Inside(px, 4.1f); tilt = dir * Mathf.Min(1, u * 3) * (phase == Phase.Out ? 90 : 300 * u); } else { float u = Ease.S((t - .45f) / .5f), sx = Inside(flopX - dir * .72f, 4.1f), sy = Mathf.Max(Y(floor) + .05f, flopY + 4.2f * .45f - 12 * .2025f); px = Mathf.Lerp(sx, -dir * 3.95f, u); py = Mathf.Lerp(sy, Y(floor), u) + 1.2f * Mathf.Sin(u * 3.14f); tilt = dir * 135 * (1 - u); }
            }
            else if (phase == Phase.Enter) { float u = Mathf.Min(1, phaseT / .4f); px = Mathf.Lerp(x, doorX, u); py = Mathf.Lerp(y, Y(3), Mathf.Min(1, u * 2)); z = Mathf.Lerp(-.05f, .45f, u); size = 1 - .5f * u * u; face = Mathf.LerpAngle(face, 0, u); }
            float s = Mathf.Sin(stride / .62f * 3.14f), sq = squash; bool air = !ground && phase == Phase.Play; float bob = ground && phase == Phase.Play ? .05f * Mathf.Abs(s) : 0; var root = Matrix4x4.TRS(new Vector3(px, py + bob, z), Quaternion.Euler(0, 0, tilt) * Quaternion.Euler(0, face, 0), new Vector3(1 + sq * .5f, 1 - sq, 1 + sq * .5f) * size * 1.15f);
            void Part(string n, Vector3 at, float swing, float side = 0) => Gfx.Mesh(art[n], root * Matrix4x4.TRS(at, Quaternion.Euler(swing, 0, side), Vector3.one), Color.white); float leg = air ? 38 : limp ? 25 * Mathf.Sin(Real * 9) : phase == Phase.Play ? 36 * s : 0, arm = air ? -130 : limp ? 80 * Mathf.Sin(Real * 7) : phase == Phase.Play ? -34 * s : 0;
            Part("leg", new Vector3(.09f, .35f, 0), leg); Part("leg", new Vector3(-.09f, .35f, 0), air ? -30 : -leg); Part("torso", new Vector3(0, .30f, 0), 5); Part("arm", new Vector3(.21f, .64f, 0), arm, 14); Part("arm", new Vector3(-.21f, .64f, 0), air ? arm + 30 : -arm, -14); Part("head", new Vector3(0, .70f, 0), air ? -8 : 3 * s);
            // its strings
            if (Seen(px)) for (int i = -1; i <= 1; i++) { var a = root.MultiplyPoint3x4(i == 0 ? new Vector3(0, 1.45f, -.15f) : new Vector3(i * .3f, .55f, .1f)); var t = new Vector3(px + i * .28f, Mathf.Min(a.y + 1.5f, TOP), .1f); Fx.Line(a, t, .022f, Color.white.A(.55f), 0, 0); }
            if (Seen(px)) Fx.Flat(new Vector3(px, Y(floor) + .02f, -.1f), Vector3.up, .7f * size, Ink.A(phase == Phase.Enter ? 0 : .35f * Mathf.Clamp01(1 - (py - Y(floor)) * .4f)), 0, 0);
        }

        Vector3 Glass(float gx, float gy, float z) { var c = Gfx.cam.transform; float k = z * PerPixel(); return c.position + c.rotation * new Vector3((gx - 206) * k, (Hud.H / 2 - gy) * k, z); }
        static readonly string[] Lesson = { "JUMP OVER THE PINS", "WALK INTO THE DUCK", "JUMP OVER THE BALL", "JUMP THIS DOOR", "STEP ON THE SPRING", "WAIT, THEN JUMP" };
        void HudDraw()
        {
            float hy = Hud.Top + 14; var cr = Gfx.cam.transform.rotation; float per = 5 * PerPixel(); for (int i = 0; i < HEARTS; i++) { bool full = i < hearts; float s = full ? 12 * (hearts == 1 ? 1 + .14f * Mathf.Sin(Real * 9) : 1) : 9; if (full) Gfx.Mesh("heart", Glass(26 + i * 26, hy, 5.4f), cr, new Vector3(s * 1.34f, s * 1.34f, s * .3f) * per * 1.08f, Ink, default, false); Gfx.Mesh("heart", Glass(26 + i * 26, hy, 5), cr, Vector3.one * s * per, full ? Color.white : Ink, new Vector4(0, full ? .4f + .5f * darkness : 0, 0, 0), false); }
            Hud.Text(Score.ToString(), 206, hy, Mathf.Min(33, 158 / Hud.Width(Score.ToString(), 1)), Color.white, Ink); Hud.Text("ROOM " + (level + 1), 345, hy, 15, Color.white, Ink); if (Hud.quiet) return; var mid = new Vector3(0, 7.5f, -1);
            if (phase == Phase.Out) { if (phaseT > 1.2f) { float k = Ease.Back((phaseT - 1.2f) * 3); Hud.World("THE END", mid, 1.35f * k, Gold, Ink); Hud.World(doors + (doors == 1 ? " DOOR" : " DOORS"), mid + Vector3.down * 1.35f, .75f * k, Color.white, Ink); } return; }
            if (wordsT < 1.35f) { float a = Ease.Elastic(wordsT * 2.2f) * Mathf.Min(1, (1.35f - wordsT) * 6), w = Mathf.Min(1.25f, 8.2f / Mathf.Max(.1f, Hud.Width(words, 1))); Hud.World(words, mid, w * Mathf.Min(1.06f, a), wordsCol, Ink); if (small != "") Hud.World(small, mid + Vector3.down * 1.3f, Mathf.Min(.70f, 8 / Hud.Width(small, 1)) * Mathf.Min(1, a), Color.white, Ink); }
            else if (!Bot && lessonT < 2.6f && phase is Phase.Flop or Phase.Play) { string s = Lesson[(int)lesson]; float a = Mathf.Min(1, lessonT > 0 ? (2.6f - lessonT) * 5 : phaseT * 6); Hud.World(s, new Vector3(0, floor > 0 ? Y(floor - 1) + 1.35f : Y(1) + 1.75f, -1.2f), Mathf.Min(.70f, 7.6f / Hud.Width(s, 1)) * a, Color.white, Ink); }
            else if (!Bot && level == 0 && !met[0] && !told[0]) { float u = Mathf.Repeat(Real * 1.3f, 1); Hud.World("TAP TO JUMP", new Vector3(0, Y(2) + 1.75f, -1), .78f, Color.white, Ink); float r = 40 - 10 * Mathf.Exp(-u * 6); Hud.Box(190, Hud.H * .80f, r, r, r / 2, Color.white.A(.9f), Ink); Hud.Box(190, Hud.H * .80f, 40 + 50 * u, 40 + 50 * u, 20 + 25 * u, Color.clear, Color.white.A(.8f * (1 - u))); }
        }

        // ------------------------------------------------------------------ sounds: wood, springs and tiptoes
        protected override void DefineSounds(Synth s)
        {
            float a = 0; Song.Voice wood = (t, hz, len) => (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2.42f) * Mathf.Exp(-t * 40)) * Mathf.Exp(-t * 26) * Mathf.Min(1, t * 900); Song.Voice reed = (t, hz, len) => { float p = Mathf.Repeat(t * hz, 1), w = Mathf.Sin(p * 6.283f) + .55f * Mathf.Sin(p * 12.566f) + .40f * Mathf.Sin(p * 18.85f) + .2f * Mathf.Sin(p * 31.4f); return w * Mathf.Min(1, t * 50) * Mathf.Exp(-t * 4.2f) * .6f; }; Song.Voice bell = (t, hz, len) => (Synth.Sin(t, hz) + .4f * Synth.Sin(t, hz * 3.01f) * Mathf.Exp(-t * 14)) * Mathf.Exp(-t * 5) * Mathf.Min(1, t * 700);
            s.Sfx((int)Sfx.Jump, .25f, t => Synth.Slide(t, 300, 620, 14) * Mathf.Exp(-t * 13) * .55f + wood(t, 520, 1) * .4f); s.Sfx((int)Sfx.Step1, .12f, t => wood(t, 430, 1)); s.Sfx((int)Sfx.Step2, .12f, t => wood(t, 360, 1)); s.Sfx((int)Sfx.Land, .18f, t => wood(t, 240, 1) + .5f * wood(t, 330, 1));
            s.Sfx((int)Sfx.Pins, .4f, t => { a += (Synth.Noise() - a) * .7f; return a * Mathf.Exp(-t * 40) * .5f + (Synth.Sin(t, 1865) + .7f * Synth.Sin(t, 2793)) * Mathf.Exp(-t * 12) * .32f; });
            s.Sfx((int)Sfx.Bonk, .8f, t => { a += (Synth.Noise() - a) * .25f; float o = wood(t, 180, 1) * 1.2f + a * Mathf.Exp(-t * 26) + Synth.Slide(t, 420, 120, 6) * Mathf.Exp(-t * 7) * .4f; for (int i = 0; i < 4; i++) { float u = t - .14f - i * .07f; if (u > 0) o += wood(u, 520 - 70 * i, 1) * .5f; } return o * .8f; });
            s.Sfx((int)Sfx.Squeak, .35f, t => { float f = t < .12f ? 900 + 5200 * t : 1500 - 2600 * (t - .12f); return (Synth.Sin(t, f) + .4f * Synth.Sin(t, f * 2)) * Mathf.Min(1, t * 200) * Mathf.Exp(-t * 9) * .4f; }); s.Sfx((int)Sfx.Boing, .7f, t => Synth.Sin(t, 210 + 90 * Mathf.Sin(t * 58) + 260 * t) * Mathf.Exp(-t * 5) * .8f);
            s.Sfx((int)Sfx.Roll, .8f, t => { a += (Synth.Noise() - a) * .08f; return a * (1 + .7f * Mathf.Sin(t * 70)) * Mathf.Min(1, t * 20) * Mathf.Exp(-t * 3) * 2.4f; }); s.Sfx((int)Sfx.Ticket, .6f, t => bell(t, 1319, 1) * .5f + (t > .07f ? bell(t - .07f, 1976, 1) * .5f : 0)); s.Sfx((int)Sfx.Past, .2f, t => wood(t, 880, 1) * .7f + wood(t, 1320, 1) * .3f);
            s.Sfx((int)Sfx.Door, .5f, t => Synth.Sin(t, 300 + 160 * t + 14 * Mathf.Sin(t * 90)) * Mathf.Exp(-t * 6) * .35f + (t > .3f ? wood(t - .3f, 200, 1) : 0)); s.Sfx((int)Sfx.Won, 1.3f, t => { float o = 0; int[] n = { 67, 71, 74, 79, 83 }; float[] at = { 0, .09f, .18f, .30f, .30f }; for (int i = 0; i < 5; i++) { float u = t - at[i]; if (u > 0) o += bell(u, Synth.Hz(n[i]), 1); } return o * .34f; });
            s.Sfx((int)Sfx.Curtain, .55f, t => { a += (Synth.Noise() - a) * (.10f + .3f * t); return a * Mathf.Sin(Mathf.Min(1, t / .5f) * 3.14f) * 1.6f; }); s.Sfx((int)Sfx.Ran, .9f, t => { float u = Mathf.Repeat(t, .085f); return wood(u, 520 + 500 * t, 1) * .8f * (1 - t * .6f) + Synth.Sin(t, 700 + 500 * Mathf.Sin(t * 20)) * Mathf.Exp(-t * 8) * .3f; });
            s.Sfx((int)Sfx.Out, 1.9f, t => { float o = 0; int[] n = { 67, 66, 65, 64 }; for (int i = 0; i < 4; i++) { float u = t - i * .30f; if (u > 0) o += reed(u, Synth.Hz(n[i] - 12) * (i == 3 ? 1 + .012f * Mathf.Sin(u * 34) : 1), 1) * (i == 3 ? 1.2f : 1); } return o * .5f; }); s.Sfx((int)Sfx.Heart, .8f, t => { float o = 0; for (int i = 0; i < 3; i++) { float u = t - i * .08f; if (u > 0) o += Song.Pluck(u, Synth.Hz(new[] { 72, 79, 84 }[i]), 1); } return o * .4f; });
            // a tiptoe tune of our own in E minor: a reed below, plucked chords off the beat, and a wooden melody that stops to look round
            var m = new Song { bpm = 118, bars = 8, gain = .42f }; int[] root = { 40, 40, 45, 40, 48, 45, 47, 40 }; int[][] ch = { new[] { 64, 67, 71 }, new[] { 64, 67, 71 }, new[] { 64, 69, 72 }, new[] { 64, 67, 71 }, new[] { 64, 67, 72 }, new[] { 64, 69, 72 }, new[] { 63, 66, 69 }, new[] { 64, 67, 71 } };
            int[][] tune_ = { new[] { 76, 0, 75, 76, 0, 79, 0, 0 }, new[] { 76, 0, 75, 76, 0, 71, 0, 0 }, new[] { 72, 0, 71, 72, 0, 76, 0, 81 }, new[] { 79, 78, 77, 76, 0, 0, 0, 0 }, new[] { 79, 0, 78, 79, 0, 84, 0, 0 }, new[] { 81, 0, 80, 81, 0, 76, 0, 0 }, new[] { 78, 0, 75, 0, 71, 0, 75, 78 }, new[] { 76, 0, 0, 71, 76, 0, 0, 0 } };
            for (int b = 0; b < 8; b++) { float at = b * 4; for (int i = 0; i < 4; i++) { if (i % 2 == 0) m.Add(reed, at + i, .7f, root[b] + (i == 2 ? 7 : 0), .34f, .1f); foreach (int k in ch[b]) if (i % 2 == 1) m.Add(Song.Pluck, at + i, .3f, k, .12f, .2f); } for (int i = 0; i < 8; i++) if (tune_[b][i] > 0) { m.Add(Song.Pluck, at + i * .5f, .4f, tune_[b][i], .30f, .3f); m.Add(wood, at + i * .5f, .3f, tune_[b][i], .14f, .2f); } foreach (float q in new[] { 1f, 3f, 3.5f }) m.Add(Song.Snare, at + q, .1f, 60, .05f, .08f); m.Add(Song.Kick, at, .2f, 40, .26f); }
            s.Music(Snd.MUSIC, m);
        }
    }
}
