using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Gridiron Drive looks and sounds like: a sunny toy stadium with full stands, two teams of round players, a drum line and a crowd.</summary>
    public sealed partial class Gridiron
    {
        static readonly Color Ink = Gfx.Hex("#2a1a3e"), Gold = Gfx.Hex("#ffd23c"), Ours = Gfx.Hex("#ff7a2e"), Theirs = Gfx.Hex("#6152d1"), Green = Gfx.Hex("#1fae55"), Red = Gfx.Hex("#ff4d6a"), Cream = Gfx.Hex("#fff6e0");
        enum Sfx { Hike = 1, Throw, Catch, Blocked, Tackle, Step1, Step2, Dive, Beat, Roar, Aww, Passed, Won, Out, Whistle, Miss }
        enum Pose { Run, Ready, Throw, Reach, Dive, Lie, Dance, Push }

        Mesh quad, sky; float camT, loud, wordsT, stride, curtain, danceT; int lastFoot; string words = "", small = ""; Color wordsCol; Vector3 eye, look; readonly float[] strides = new float[3];
        static readonly int Lines_ = Shader.PropertyToID("_GiLines"), Time_ = Shader.PropertyToID("_GiTime");

        protected override void Build() { sky = Shapes.Sphere(24, 16); quad = new Mesh { vertices = new[] { new Vector3(-.5f, -.5f, 0), new Vector3(-.5f, .5f, 0), new Vector3(.5f, .5f, 0), new Vector3(.5f, -.5f, 0) }, triangles = new[] { 0, 1, 2, 0, 2, 3 }, normals = new[] { Vector3.back, Vector3.back, Vector3.back, Vector3.back }, name = "quad" }; Gfx.World(Gfx.Hex("#cfe4ff").Mul(.62f), Gfx.Hex("#a8d890").Mul(.45f), Gfx.Hex("#fff0d0"), Gfx.Hex("#4a4a9a").Mul(.38f), Gfx.Hex("#ffd9b0"), Gfx.Hex("#ffcfa0"), 60, 190); Gfx.Sun(new Vector3(.45f, -.78f, .42f), Gfx.Hex("#fff0d6"), 1.12f, .62f); }
        void LookBegin() { camT = 0; loud = wordsT = 9; loud = .2f; stride = danceT = 0; curtain = 0; lastFoot = 0; words = small = ""; wordsCol = Color.white; hitBy = null; System.Array.Clear(strides, 0, 3); eye = look = default; step_ = clock = 0; }
        void SetUp() { Aim(true); }
        void Aim(bool now)
        {
            Vector3 e, l; if (phase is Phase.Run or Phase.Touch || (phase is Phase.Down or Phase.Out) && end == End.Tackled) { e = new Vector3(me.x * .62f, 9.2f, me.y - 11.5f); l = new Vector3(me.x * .78f, .5f, me.y + 11.5f); } else { e = new Vector3(0, 12.2f, line - 18.5f); l = new Vector3(0, .5f, line + 14f); }
            float k = now || eye == default ? 1 : Ease.K(phase == Phase.Run ? 6 : 4, UnityEngine.Mathf.Max(.001f, step_)); eye = Vector3.Lerp(eye, e, k); look = Vector3.Lerp(look, l, k); Rig.hfov = 41; Rig.Look(eye, look, Vector3.up);
        }
        float step_, clock;
        Vector3 At(Vector2 p, float h = 0) => new(p.x, h, p.y);

        // ------------------------------------------------------------------ what the rules tell the picture
        void Say(string s, string s2, Color c) { words = s; small = s2; wordsT = 0; wordsCol = c; }
        void Hike() { Snd.Play((int)Sfx.Hike, .6f); }
        void Miss() { Snd.Play((int)Sfx.Miss, .35f); }
        void Thrown() { Snd.Play((int)Sfx.Throw, .6f); loud = .5f; Fx.Burst(At(ballFrom, 2), 5, Color.white, 2, .15f, .3f, 7, 0, 0); }
        void Caught() { Snd.Play((int)Sfx.Catch, .8f); Snd.Play((int)Sfx.Roar, .35f); loud = .8f; Freeze(.05f); var at = At(me, 1.6f); Fx.Ring(at, Gold, .4f, 3, .35f); Fx.Burst(at, 12, Gold, 4, .18f, .45f, 4, 5); Hud.PopWorld("CAUGHT!", at + Vector3.up * 1.6f, .85f, Gold, Ink, .8f); Fx.Burst(At(defs[target].p, .3f), 6, Cream, 2, .4f, .4f, 7, 0, 0); stride = 0; }
        void Dives(Def d) { Snd.Play((int)Sfx.Dive, .5f); }
        void Beat(Def d, int pay) { Snd.Play((int)Sfx.Beat, .6f, 1 + .1f * Mathf.Min(5, chain)); loud = Mathf.Min(1, loud + .3f); Fx.Burst(At(d.p, .3f), 8, Cream, 2.4f, .4f, .4f, 7, 0, 0); Hud.PopWorld("+" + pay, At(me, 3.2f), .72f, Color.white, Ink, .7f); }
        void Passed(bool more) { Snd.Play((int)Sfx.Passed, .7f); Say("YELLOW LINE!", more ? "+1 TRY" : "KEEP RUNNING", Gold); loud = 1; for (int i = 0; i < 14; i++) Fx.Burst(new Vector3(-9 + i * 1.4f, .3f, first), 1, Gold, 3, .18f, .5f, 4, 4); }
        void Stopped(End e, int yards)
        {
            Snd.Play((int)Sfx.Whistle, .4f); if (e == End.Tackled) { Snd.Play((int)Sfx.Tackle, .85f); Rig.Shake(.5f); Freeze(.07f); Fx.Burst(At(me, .8f), 12, Cream, 3.5f, .5f, .5f, 7, 0, 0); Fx.Burst(At(me, 1.2f), 8, Gold, 4, .18f, .5f, 4, 5); if (!(passedLine && wordsT < .8f)) Say(yards > 0 ? "+" + yards + (yards == 1 ? " YARD" : " YARDS") : "STOPPED!", Left(), Color.white); }
            else if (e == End.Blocked) { Snd.Play((int)Sfx.Blocked, .8f); Snd.Play((int)Sfx.Aww, .5f); Fx.Burst(At(ballTo, 2), 9, Color.white, 3, .3f, .4f, 7, 0, 0); Say("BLOCKED!", Left(), Red); } else { Snd.Play((int)Sfx.Tackle, .8f); Snd.Play((int)Sfx.Aww, .5f); Rig.Shake(.4f); Fx.Burst(At(new Vector2(0, line - 5), 1), 12, Cream, 3, .5f, .5f, 7, 0, 0); Say("TOO SLOW!", Left(), Red); }
            loud = Mathf.Min(loud, .3f);
        }
        string Left() => tries <= 0 ? "NO TRIES LEFT" : tries == 1 ? "LAST TRY" : tries + " TRIES LEFT";
        void Scored(int pay) { Snd.Play((int)Sfx.Won, .8f); Snd.Play((int)Sfx.Roar, .8f); Snd.Duck(.5f, 1, .2f); loud = 1; danceT = 0; Rig.Shake(.35f); Say("TOUCHDOWN!", "+" + pay, Gold); for (int i = 0; i < 46; i++) Fx.Add(new Fx.P { pos = new Vector3(me.x + Random.Range(-7f, 7f), Random.Range(5f, 12f), me.y + Random.Range(-3f, 9f)), vel = new Vector3(Random.Range(-1.5f, 1.5f), Random.Range(-1f, 3f), 0), grav = 5, drag = 1.2f, life = 2.2f, s0 = .30f, s1 = .24f, spin = Random.Range(-8f, 8f), col = i % 3 == 0 ? Gold : i % 3 == 1 ? Ours : Color.white, kind = 6, add = 0, floor = -99 }); }
        void Lost() { Snd.Play((int)Sfx.Out, .8f); Snd.Duck(.15f, .85f, .5f); }

        void Lively(float dt)
        {
            step_ = dt; clock += dt; wordsT += dt; loud = Mathf.MoveTowards(loud, phase == Phase.Run ? .55f : phase == Phase.Touch ? 1 : .15f, dt * .5f); if (phase == Phase.Touch) { danceT += dt; if (danceT > 1.9f && danceT - dt <= 1.9f) Snd.Duck(1, 1, .4f); }
            curtain = phase == Phase.Touch ? Mathf.Clamp01((phaseT - 2.0f) * 4) : phase == Phase.Down && tries > 0 ? 0 : Mathf.MoveTowards(curtain, 0, dt * 3); if (phase == Phase.Run) { stride += dt * Pace * 9.5f; int f = Mathf.FloorToInt(stride / 3.14f); if (f != lastFoot) { lastFoot = f; Snd.Play(f % 2 == 0 ? (int)Sfx.Step1 : (int)Sfx.Step2, .2f); Fx.Burst(At(me, .08f), 2, Gfx.Hex("#bfe8a0"), 1.2f, .2f, .3f, 7, 0, 0); } }
            foreach (var d in defs) d.stride += dt * Pace * Mathf.Min(8, d.v.magnitude) * 1.5f; Aim(false);
        }

        // ------------------------------------------------------------------ drawing
        void Slab(Vector3 mid, Vector3 right, Vector3 up, float w, float h, Vector4 fx) => Gfx.Mesh(quad, Matrix4x4.TRS(mid, Quaternion.LookRotation(Vector3.Cross(right, up), up), new Vector3(w, h, 1)), Color.white, fx, art.extra, false);
        void Man(Vector2 p, float yaw, float st, Pose pose, Color team, float lift = 0, float tilt = 0, bool ball = false)
        {
            float s = Mathf.Sin(st), c = Mathf.Abs(Mathf.Cos(st)), legA = 0, legB = 0, armA = 0, armB = 0, lean = 0, up = .62f, head = 0, spread = 14; switch (pose)
            {
                case Pose.Run: legA = 52 * s; legB = -legA; armA = -48 * s; armB = -armA; lean = 13; up += .09f * c; head = -8; break; case Pose.Ready: legA = 24; legB = -20; armA = armB = -48; lean = 24; up = .54f + .03f * Mathf.Sin(Real * 7 + p.x); head = -22; break;
                case Pose.Throw: legA = -26; legB = 24; armA = -150; armB = -60; lean = 6; break; case Pose.Reach: armA = armB = -165; lean = 2; up += .12f; legA = 14; legB = -14; break; case Pose.Push: armA = armB = -82; lean = 20; legA = 30 * s; legB = -30 * s; head = -14; break;
                case Pose.Dive: armA = armB = -168; lean = 74; up = .52f; legA = 10; legB = -10; head = -52; break; case Pose.Lie: armA = armB = -160; lean = 88; up = .24f; head = -30; spread = 32; break; case Pose.Dance: armA = -150 + 22 * s; armB = -150 - 22 * s; up += .28f * c; legA = 18 * s; legB = -18 * s; spread = 26; break;
            }
            var root = Matrix4x4.TRS(At(p, lift), Quaternion.Euler(0, yaw, tilt), Vector3.one * 1.12f); var body = root * Matrix4x4.TRS(new Vector3(0, up, 0), Quaternion.Euler(lean, 0, 0), Vector3.one);
            void Part(string n, Matrix4x4 m, Color k) => Gfx.Mesh(art[n], m, k); Part("torso", body, team); Part("helmet", body * Matrix4x4.TRS(new Vector3(0, .62f, 0), Quaternion.Euler(head, 0, 0), Vector3.one), team); var legs = pose is Pose.Dive or Pose.Lie ? body : root * Matrix4x4.Translate(new Vector3(0, up, 0));
            Part("leg", legs * Matrix4x4.TRS(new Vector3(.15f, .02f, 0), Quaternion.Euler(legA, 0, 3), Vector3.one), team); Part("leg", legs * Matrix4x4.TRS(new Vector3(-.15f, .02f, 0), Quaternion.Euler(legB, 0, -3), Vector3.one), team);
            Part("arm", body * Matrix4x4.TRS(new Vector3(.40f, .50f, 0), Quaternion.Euler(ball ? -52 : armA, 0, ball ? -22 : spread), Vector3.one), team); Part("arm", body * Matrix4x4.TRS(new Vector3(-.40f, .50f, 0), Quaternion.Euler(armB, 0, -spread), Vector3.one), team); if (ball) Gfx.Mesh(art["ball"], body * Matrix4x4.TRS(new Vector3(.30f, .24f, .30f), Quaternion.Euler(-40, 12, 0), Vector3.one * .95f), Color.white);
        }
        static float Yaw(Vector2 v, float none) => v.sqrMagnitude < .04f ? none : Mathf.Atan2(v.x, v.y) * Mathf.Rad2Deg;

        protected override void Draw()
        {
            Shader.SetGlobalVector(Lines_, new Vector4(line, first, LEN, loud)); Shader.SetGlobalFloat(Time_, clock); Gfx.One(sky, Matrix4x4.identity, art.sky, false, false); Slab(new Vector3(0, -.02f, 25), Vector3.right, Vector3.forward, 90, 150, new Vector4(0, 90, 150, 0));
            for (int s = -1; s <= 1; s += 2) { Slab(new Vector3(s * 31.5f, 17.6f, 25), Vector3.forward, new Vector3(s * .7f, .72f, 0).normalized, 130, 14, new Vector4(1, 110, 11, 40 + s)); Slab(new Vector3(s * 20f, 7.4f, 25), Vector3.forward, new Vector3(s * .8f, .6f, 0).normalized, 130, 17, new Vector4(1, 110, 13, 10 + s)); Slab(new Vector3(s * 13.1f, .75f, 25), Vector3.forward, Vector3.up, 130, 1.7f, new Vector4(2, 78, 0, 0)); }
            Slab(new Vector3(0, 17.0f, LEN + 32.5f), Vector3.right, new Vector3(0, .72f, .7f), 90, 13, new Vector4(1, 76, 10, 77)); Slab(new Vector3(0, 7.4f, LEN + 21), Vector3.right, new Vector3(0, .6f, .8f), 80, 17, new Vector4(1, 68, 13, 70)); Slab(new Vector3(0, .75f, LEN + 14), Vector3.right, Vector3.up, 60, 1.7f, new Vector4(2, 36, 0, 0));
            Gfx.Mesh("goal", new Vector3(0, 0, LEN + 9.5f), Quaternion.identity, Vector3.one, Color.white); for (int s = -1; s <= 1; s += 2) { for (int k = 0; k < 2; k++) Gfx.Mesh("pylon", new Vector3(s * 9.95f, 0, LEN + 8 * k), Quaternion.identity, Vector3.one, Color.white); for (int k = 0; k < 2; k++) { var at = new Vector3(s * 24, 10, 22 + k * 42); var q = Quaternion.Euler(0, s * (k == 0 ? -115 : -150), 0); Gfx.Mesh("tower", at, q, Vector3.one, Color.white); Gfx.Mesh("lamps", at, q, Vector3.one, Color.white, new Vector4(0, .9f, 0, 0)); } }
            Gfx.Mesh("airship", new Vector3(-16 + Mathf.Repeat(clock * .7f + 28, 44), 33 + .4f * Mathf.Sin(clock * .7f), LEN + 45), Quaternion.Euler(4, 78, 0), Vector3.one * 1.9f, Color.white, default, false);
            Team(); Ball_(); HudDraw(); if (curtain > .01f) Hud.Box(206, Hud.H / 2, 440, Hud.H + 40, 1, Cream.A(curtain), Color.clear);
        }
        void Team()
        {
            // the pocket: three pairs push, the one in the middle breaks through when time is up
            var qb = new Vector2(0, line - 5); bool sacked = phase is Phase.Down or Phase.Out && end == End.Sacked; float u = phase == Phase.Set ? 0 : Mathf.Clamp01(playT / SACK), push = Mathf.Sin(playT * 9); if (phase is Phase.Run or Phase.Touch || end == End.Tackled && phase is Phase.Down or Phase.Out) u = Mathf.Min(u, .6f);
            for (int i = 0; i < 3; i++) { float x = (i - 1) * 2.1f, z = line - .9f - 2.2f * u * u + .12f * push * (i == 1 ? -1 : 1); bool set = phase == Phase.Set; Vector2 r = new Vector2(x * (1 - .25f * u), z + 1.15f), b = new Vector2(r.x, z); if (sacked && i == 1) { float k = Mathf.Min(1, phaseT * 3); r = Vector2.Lerp(new Vector2(r.x + .8f, r.y - 1), qb + new Vector2(0, .5f), k); Man(r, 180, 0, k < 1 ? Pose.Dive : Pose.Lie, Theirs); } else Man(r, 180, playT * 9 + i, set ? Pose.Ready : Pose.Push, Theirs); Man(b, 0, playT * 8 + i, set ? Pose.Ready : Pose.Push, Ours); }
            bool thrown = phase is not (Phase.Set or Phase.Pocket) && !sacked; if (sacked) Man(qb, 0, 0, Pose.Lie, Ours, 0, 0); else Man(qb + new Vector2(0, phase == Phase.Pocket ? -.25f * u : 0), 0, Real * 7, phase == Phase.Touch ? Pose.Dance : thrown ? flyT < .35f ? Pose.Reach : Pose.Ready : phase == Phase.Pocket ? Pose.Throw : Pose.Ready, Ours);
            // the catchers
            for (int i = 0; i < 3; i++)
            {
                bool him = i == target && (phase is Phase.Run or Phase.Touch || end == End.Tackled && phase is Phase.Down or Phase.Out && target >= 0); if (him) { Runner(); continue; } var p = On(path[i], playT); var v = (On(path[i], playT + .05f) - p) * 20; if (phase is Phase.Set or Phase.Down or Phase.Out or Phase.Touch) v = default; bool reach = phase == Phase.Flight && i == target && flyFor - flyT < .35f;
                Man(p, Yaw(v, phase == Phase.Set ? 0 : 180), p.y * 1.5f + p.x, reach ? Pose.Reach : phase == Phase.Touch ? Pose.Dance : v.sqrMagnitude > .3f ? Pose.Run : Pose.Ready, Ours, reach ? .25f : 0); Shade(p);
            }
            foreach (var d in defs)
            {
                var pose = d.m switch { Mode.Dive => Pose.Dive, Mode.Lie => Pose.Lie, Mode.Stand => Pose.Ready, _ => d.v.sqrMagnitude > 1 ? Pose.Run : Pose.Ready }; if (phase == Phase.Flight && target >= 0 && d.who == target && flyFor - flyT < .3f) pose = Pose.Reach; if (phase is Phase.Set) pose = Pose.Ready; float yaw = d.m == Mode.Dive || d.m == Mode.Lie && d.real ? Yaw(d.to - d.from + new Vector2(0, -2.2f), 180) : d.m == Mode.Track ? 180 - Mathf.Clamp(d.v.x * 9, -40, 40) : d.m == Mode.Lie ? 0 : Yaw(d.v, 180); if (phase is Phase.Down or Phase.Out) { if (d == hitBy && end == End.Tackled) pose = Pose.Lie; else if (pose == Pose.Run) pose = Pose.Ready; }
                float lift = d.m == Mode.Dive ? .55f * Mathf.Sin(Mathf.Min(1, d.t / DIVE) * 3.14f) : 0; Man(d.p, yaw, d.stride, pose, Theirs, lift); Shade(d.p);
                if (phase == Phase.Run) { float dz = d.p.y - me.y; if (d.m == Mode.Dive) { Fx.Flat(At(d.to, .05f), Vector3.up, 2.3f, Red.A(.75f), 2, 0); Fx.Flat(At(d.to, .04f), Vector3.up, 2.1f, Red.A(.35f), 0, 0); } else if (d.m == Mode.Track && dz < NEAR + 3 && dz > 0) Hud.World("!", At(d.p, 3.1f), 1.3f, Red, Color.white); }
            }
        }
        void Shade(Vector2 p) => Fx.Flat(At(p, .03f), Vector3.up, 1.5f, Ink.A(.22f), 0, 0);
        void Runner()
        {
            Shade(me); if (phase == Phase.Touch) { Man(me + new Vector2(0, Mathf.Min(3, phaseT * 5)), danceT * 320, danceT * 11, Pose.Dance, Ours, 0, 0, true); return; } if (phase is Phase.Down or Phase.Out) { float u = Mathf.Min(1, phaseT * 4); Man(me + new Vector2(0, u * .8f), 0, 0, u < 1 ? Pose.Dive : Pose.Lie, Ours, .5f * Mathf.Sin(u * 3.14f), 0, true); return; }
            float spin = phaseT < .3f ? 360 * Ease.Out(phaseT / .3f) : 0; Man(me, Mathf.Clamp(vx * 5, -42, 42) + spin, stride, Pose.Run, Ours, 0, -Mathf.Clamp(vx * 2.2f, -18, 18), true); Fx.Flat(At(me, .05f), Vector3.up, 2.1f, Gold.A(.85f), 2, 0);
        }
        void Ball_()
        {
            if (phase == Phase.Pocket) { Gfx.Mesh("ball", new Vector3(.62f, 1.95f, line - 5.1f), Quaternion.Euler(-20, 0, 0), Vector3.one * 1.15f, Color.white); return; } if (phase == Phase.Set) { Gfx.Mesh("ball", new Vector3(0, .9f, line - 4.6f), Quaternion.identity, Vector3.one * 1.1f, Color.white); return; }
            if (phase == Phase.Flight) { float u = Mathf.Clamp01(flyT / flyFor); var p = Fly_(u); var q = Fly_(Mathf.Min(1, u + .02f)); var dir = q - p; Gfx.Mesh("ball", p, (dir.sqrMagnitude > 1e-6f ? Quaternion.LookRotation(dir) : Quaternion.identity) * Quaternion.Euler(0, 0, Real * 900), Vector3.one * 1.5f, Color.white, new Vector4(0, .15f, 0, 0)); Fx.Line(Fly_(Mathf.Max(0, u - .18f)), p, .22f, Color.white.A(.7f), 0, 0); Fx.Flat(At(ballTo, .05f), Vector3.up, 2.6f - u, Gold.A(.9f), 2, 0); }
            else if (phase is Phase.Down or Phase.Out && end == End.Blocked) { float t = phaseT; var p = At(ballTo, 2) + new Vector3(1.6f * t, 5 * t - 11 * t * t, 1.2f * t); p.y = Mathf.Max(.2f, p.y); Gfx.Mesh("ball", p, Quaternion.Euler(t < .7f ? t * 700 : 0, 40, 0), Vector3.one * 1.2f, Color.white); }
        }
        Vector3 Fly_(float u) { var a = At(ballFrom, 2.1f); var b = At(ballTo, 2.0f); var p = Vector3.Lerp(a, b, u); p.y += (1.2f + (b - a).magnitude * .10f) * 4 * u * (1 - u); return p; }

        static float PerPixel() { float asp = 412 / Hud.H; return Mathf.Tan(Rig.hfov * .5f * Mathf.Deg2Rad) * asp / Mathf.Min(asp, .72f) * 2 / 412; }
        Vector3 Glass(float gx, float gy, float z) { var c = Gfx.cam.transform; float k = z * PerPixel(); return c.position + c.rotation * new Vector3((gx - 206) * k, (Hud.H / 2 - gy) * k, z); }
        void HudDraw()
        {
            float hy = Hud.Top + 14; var cr = Gfx.cam.transform.rotation; float per = 4 * PerPixel(); for (int i = 0; i < TRIES; i++) { bool on = i < tries; Gfx.Mesh("ball", Glass(26 + i * 27, hy, 4), cr * Quaternion.Euler(0, 90, 0) * Quaternion.Euler(-35, 0, 0), Vector3.one * (on ? 36 : 22) * per, on ? Color.white : Ink, new Vector4(0, on ? .25f : 0, 0, 0), false); }
            Hud.Text(Score.ToString(), 206, hy, Mathf.Min(33, 158 / Hud.Width(Score.ToString(), 1)), Color.white, Ink); int go = Mathf.CeilToInt(LEN - Mathf.Min(LEN, phase is Phase.Run or Phase.Touch ? Mathf.Max(line, me.y) : line)); Hud.Text(go + " TO GO", 345, hy, 15, Color.white, Ink); if (Hud.quiet) return; float mid = Hud.H * .30f;
            if (phase == Phase.Out) { if (phaseT > .35f) { float k = Ease.Back((phaseT - .35f) * 3); Hud.Text("FULL TIME", 206, mid, 46 * k, Gold, Ink); Hud.Text(touchdowns + (touchdowns == 1 ? " TOUCHDOWN" : " TOUCHDOWNS"), 206, mid + 44, 24 * k, Color.white, Ink); } return; }
            if (phase == Phase.Pocket) { int hint = !Bot && throws == 0 ? Hint() : -1; for (int j = 0; j < 6; j++) { int i = j % 3; var b = Badge(i); bool ok = open[i]; if (ok != j > 2) continue; float r = ok ? 44 + 3 * Mathf.Sin(Real * 9) : 31; if (i == hint) { float u = Mathf.Repeat(Real * 1.4f, 1); Hud.Box(b.x, b.y, 50 + 60 * u, 50 + 60 * u, 25 + 30 * u, Color.clear, Color.white.A(1 - u)); } Hud.Box(b.x, b.y, r, r, r / 2, ok ? Green : Gfx.Hex("#a8324e"), Color.white); Hud.Text(ok ? Mathf.Max(0, Mathf.RoundToInt(On(path[i], playT + Fly(i, playT)).y - line)).ToString() : "X", b.x, b.y, ok ? 20 : 15, Color.white, Ink); } }
            if (phase == Phase.Flight && target >= 0) { var b = Badge(target); Hud.Box(b.x, b.y, 34, 34, 17, willCatch ? Green : Gfx.Hex("#a8324e"), Color.white); }
            if (wordsT < 1.3f) { float a = Ease.Elastic(wordsT * 2.2f) * Mathf.Min(1, (1.3f - wordsT) * 6); bool runs = phase == Phase.Run; if (runs) mid = hy + 44; Hud.Text(words, 206, mid, Mathf.Min(runs ? 27 : 48, 360 / Mathf.Max(.1f, Hud.Width(words, 1))) * Mathf.Min(1.06f, a), wordsCol, Ink); if (small != "") Hud.Text(small, 206, mid + (runs ? 24 : 42), Mathf.Min(runs ? 16 : 24, 340 / Hud.Width(small, 1)) * Mathf.Min(1, a), Color.white, Ink); }
            else if (!Bot && level == 0) { float y = Hud.H * .86f; if (throws == 0 && phase is Phase.Set or Phase.Pocket) Hud.Text("TAP A GREEN CATCHER", 190, y, Mathf.Min(28, 300 / Hud.Width("TAP A GREEN CATCHER", 1)), Color.white, Ink); else if (phase == Phase.Run && steered < 6) { y -= Hud.H * .05f; Hud.Text("DRAG TO DODGE", 190, y, 27, Color.white, Ink); float x = 190 + 58 * Mathf.Sin(Real * 4); Hud.Box(190, y + 44, 150, 8, 4, Color.white.A(.5f), Color.clear); Hud.Box(x, y + 44, 38, 38, 19, Color.white.A(.95f), Ink); } }
        }

        // ------------------------------------------------------------------ sounds: a drum line, brass and a crowd
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0; Song.Voice brass = (t, hz, len) => { float p = Mathf.Repeat(t * hz, 1), o = 0; for (int i = 1; i < 7; i++) o += Mathf.Sin(p * 6.2832f * i) / i * Mathf.Exp(-(i - 1) * (.25f + t * 1.6f)); return o * Mathf.Min(1, t * 45) * Mathf.Min(1, Mathf.Max(0, len - t + .05f) * 22) * .55f; }; Song.Voice stick = (t, hz, len) => { a += (Synth.Noise() - a) * .8f; return (a * .8f + Synth.Sin(t, 330) * .4f) * Mathf.Exp(-t * 48); }; Song.Voice tom = (t, hz, len) => Synth.Slide(t, hz * 1.5f, hz, 30) * Mathf.Exp(-t * 11);
            float Crowd(float t, float bright) { a += (Synth.Noise() - a) * bright; b += (a - b) * .04f; return (a - b) * (1 + .25f * Synth.Sin(t, 5.1f)); }
            s.Sfx((int)Sfx.Hike, .4f, t => tom(t, 110, 1) * .8f + (t > .12f ? tom(t - .12f, 150, 1) : 0) + stick(t, 0, 1) * .4f); s.Sfx((int)Sfx.Throw, .35f, t => { a += (Synth.Noise() - a) * (.1f + 1.2f * t); return a * Mathf.Sin(Mathf.Min(1, t / .3f) * 3.14f) * 1.1f; }); s.Sfx((int)Sfx.Catch, .3f, t => { a += (Synth.Noise() - a) * .4f; return a * Mathf.Exp(-t * 40) + Synth.Slide(t, 240, 110, 20) * Mathf.Exp(-t * 16); });
            s.Sfx((int)Sfx.Blocked, .5f, t => Synth.Slide(t, 320, 90, 14) * Mathf.Exp(-t * 10) + (t > .1f ? Synth.Slide(t - .1f, 210, 80, 14) * Mathf.Exp(-(t - .1f) * 12) * .6f : 0)); s.Sfx((int)Sfx.Tackle, .6f, t => { a += (Synth.Noise() - a) * .22f; return a * Mathf.Exp(-t * 14) * 1.3f + Synth.Slide(t, 170, 48, 12) * Mathf.Exp(-t * 7); });
            s.Sfx((int)Sfx.Step1, .1f, t => { a += (Synth.Noise() - a) * .12f; return a * Mathf.Exp(-t * 45) * 1.6f; }); s.Sfx((int)Sfx.Step2, .1f, t => { a += (Synth.Noise() - a) * .09f; return a * Mathf.Exp(-t * 45) * 1.8f; }); s.Sfx((int)Sfx.Dive, .5f, t => { a += (Synth.Noise() - a) * .16f; return a * Mathf.Sin(Mathf.Min(1, t / .45f) * 3.14f) * 1.3f + Synth.Slide(t, 260, 420, 5) * Mathf.Exp(-t * 8) * .25f; });
            s.Sfx((int)Sfx.Beat, .4f, t => (Synth.Sin(t, 784) + .5f * Synth.Sin(t, 1568)) * Mathf.Exp(-t * 13) * .4f + (t > .07f ? Synth.Sin(t - .07f, 1175) * Mathf.Exp(-(t - .07f) * 11) * .4f : 0)); s.Sfx((int)Sfx.Roar, 2.2f, t => Crowd(t, .30f) * Mathf.Min(1, t * 7) * Mathf.Exp(-t * 1.5f) * 1.5f); s.Sfx((int)Sfx.Aww, 1.1f, t => { float o = 0; for (int i = 0; i < 5; i++) o += Synth.Sin(t, (300 + 37 * i) * (1 - .22f * t) + 3 * Mathf.Sin(t * 30 + i)); return (o * .10f + Crowd(t, .12f) * .5f) * Mathf.Sin(Mathf.Min(1, t / 1.05f) * 3.14f); });
            void Fanfare(int id, float len, int[] n, float[] at, float[] d, float vol) => s.Sfx(id, len, t => { float o = 0; for (int i = 0; i < n.Length; i++) { float u = t - at[i]; if (u > 0 && u < d[i] + .06f) o += brass(u, Synth.Hz(n[i]), d[i]) + .5f * brass(u, Synth.Hz(n[i] - 5), d[i]); } return o * vol; });
            Fanfare((int)Sfx.Passed, .8f, new[] { 65, 70, 74 }, new[] { 0, .11f, .22f }, new[] { .1f, .1f, .4f }, .35f); Fanfare((int)Sfx.Won, 1.8f, new[] { 65, 65, 70, 74, 77, 74, 77 }, new[] { 0, .12f, .24f, .40f, .56f, .74f, .90f }, new[] { .1f, .1f, .14f, .14f, .16f, .14f, .7f }, .34f); Fanfare((int)Sfx.Out, 1.7f, new[] { 70, 68, 65, 58 }, new[] { 0, .28f, .56f, .9f }, new[] { .25f, .25f, .3f, .7f }, .32f);
            s.Sfx((int)Sfx.Whistle, .45f, t => Synth.Sin(t, 2350 + 130 * Mathf.Sin(t * 190)) * Mathf.Min(1, t * 90) * Mathf.Min(1, (.43f - t) * 30) * .4f); s.Sfx((int)Sfx.Miss, .12f, t => Synth.Sin(t, 210) * Mathf.Exp(-t * 30));
            // our own march in B flat: a drum line that never stops, low brass on the beat, a tune with gaps for the crowd
            var m = new Song { bpm = 132, bars = 8, gain = .40f }; int[] root = { 34, 34, 39, 41, 34, 43, 39, 41 }; int[][] tune = { new[] { 70, 0, 70, 74, 0, 77, 0, 0 }, new[] { 74, 0, 72, 70, 0, 0, 65, 0 }, new[] { 67, 0, 67, 70, 0, 75, 0, 0 }, new[] { 72, 0, 69, 65, 0, 0, 0, 0 }, new[] { 70, 0, 70, 74, 0, 77, 0, 82 }, new[] { 79, 0, 77, 74, 0, 70, 0, 0 }, new[] { 75, 74, 72, 70, 67, 0, 70, 0 }, new[] { 72, 0, 77, 0, 0, 0, 0, 0 } };
            for (int k = 0; k < 8; k++) { float at = k * 4; for (int i = 0; i < 16; i++) m.Add(stick, at + i * .25f, .1f, 60, i % 4 == 0 ? .16f : i % 8 == 3 || i % 8 == 6 ? .13f : .05f, .1f); foreach (float q in new[] { 0f, 1.5f, 2f }) m.Add(tom, at + q, .3f, 36, .34f); m.Add(tom, at + 3, .3f, 43, .22f, .2f); m.Add(tom, at + 3.5f, .3f, 46, .2f, -.2f); for (int i = 0; i < 4; i++) m.Add(brass, at + i, .32f, root[k] + (i % 2 == 0 ? 0 : 7), .22f); for (int i = 0; i < 8; i++) if (tune[k][i] > 0) { m.Add(brass, at + i * .5f, .34f, tune[k][i], .17f, .15f); m.Add(brass, at + i * .5f, .34f, tune[k][i] - (tune[k][i] % 12 is 10 or 2 ? 4 : 3), .08f, -.2f); } }
            s.Music(Snd.MUSIC, m);
        }
    }
}
