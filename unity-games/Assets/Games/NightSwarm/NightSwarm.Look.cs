using UnityEngine;

namespace Sap
{
    /// <summary>What Night Swarm looks and sounds like: a dark garden with one warm pool of light, bright creatures, big flowers, and a morning.</summary>
    public sealed partial class NightSwarm
    {
        static readonly Color Ink = Gfx.Hex("#160c33"), Warm = Gfx.Hex("#ffd98a"), Dewy = Gfx.Hex("#7df3ff"), Gold = Gfx.Hex("#ffe14a"), Red = Gfx.Hex("#ff4d6a");
        static readonly Color[] HUE = { Gfx.Hex("#ff7ac0"), Gfx.Hex("#4fd8ff"), Gfx.Hex("#ff9a35"), Gfx.Hex("#b57aff"), Gfx.Hex("#ff4fa0") };
        static readonly string[] BODY = { "mote", "hop", "dash", "puff", "queen" }, NAME = { "SPARKS", "BEES", "THORNS", "SEEDS", "LIGHT", "HEART", "POINTS" }, ICON = { "star", "bee", "thorn", "seed", "lamp", "heart", "drop" };
        static readonly Color[] PETAL = { Gfx.Hex("#ffb52e"), Gfx.Hex("#ffe04a"), Gfx.Hex("#ff6fa8"), Gfx.Hex("#6fe08a"), Gfx.Hex("#ffffff"), Gfx.Hex("#ff5470"), Gfx.Hex("#7df3ff") };
        // grass in the dark, grass in the light, tufts, and the light of the night itself, for one night after the other
        static readonly string[,] NIGHTS = { { "#0d2b3a", "#48a862", "#1c5a58", "#6f8fe0" }, { "#22164a", "#7f62d2", "#3c2a78", "#9a7cf0" }, { "#0c3340", "#1f9a96", "#17605f", "#5ad0e0" }, { "#3a1238", "#a8487a", "#6a2458", "#f08ac0" } };
        enum Sfx { Spark = 1, Tap, Pop, Sip, Hurt, Ring, Boom, Open, Take, Queen, Dawn, Out, Rush, Sting }

        Mesh quad; float dawn, shownWet, beat, flash, wordsT, sipT, lightR, ringT, ringR, bob; string words = ""; Color wordsCol; int sips; Vector2 camP; Spring squash; Color gA, gB, gT, gM; float mePhase;
        static readonly int A_ = Shader.PropertyToID("_NsA"), B_ = Shader.PropertyToID("_NsB"), T_ = Shader.PropertyToID("_NsT"), P_ = Shader.PropertyToID("_NsPool"), D_ = Shader.PropertyToID("_NsDawn");

        protected override void Build() { quad = new Mesh { vertices = new[] { new Vector3(-.5f, 0, -.5f), new Vector3(-.5f, 0, .5f), new Vector3(.5f, 0, .5f), new Vector3(.5f, 0, -.5f) }, triangles = new[] { 0, 1, 2, 0, 2, 3 }, normals = new[] { Vector3.up, Vector3.up, Vector3.up, Vector3.up }, name = "quad" }; }
        void LookBegin() { hoops.Clear(); back_ = 0; dawn = shownWet = beat = flash = sipT = ringR = bob = mePhase = 0; ringT = wordsT = 9; words = ""; wordsCol = Color.white; sips = 0; lightR = Reach; camP = me; squash = new Spring { x = 1 }; Tone(1); View(); }
        void Tone(float k) { int n = level % 4; Color a = Gfx.Hex(NIGHTS[n, 0]), b = Gfx.Hex(NIGHTS[n, 1]), t = Gfx.Hex(NIGHTS[n, 2]), m = Gfx.Hex(NIGHTS[n, 3]); gA = Color.Lerp(gA, a, k); gB = Color.Lerp(gB, b, k); gT = Color.Lerp(gT, t, k); gM = Color.Lerp(gM, m, k); }
        void View() { Rig.hfov = 34; Rig.rot = Quaternion.Euler(58, 0, 0); Rig.pos = V(camP + new Vector2(0, .35f)) - Rig.rot * Vector3.forward * 12.2f; }
        static Vector3 V(Vector2 p, float h = 0) => new(p.x, h, p.y);

        /// <summary>Rings lie on the ground: one that faces the camera would be cut in half by it.</summary>
        struct Hoops { public Vector3 p; public Color c; public float a, b, t, life; } readonly System.Collections.Generic.List<Hoops> hoops = new();
        void Hoop(Vector3 at, Color c, float a, float b, float life) { at.y = .06f; hoops.Add(new Hoops { p = at, c = c, a = a, b = b, life = life }); }

        // ------------------------------------------------------------------ what the rules tell the picture
        void Say(string s, Color c) { words = s; wordsT = 0; wordsCol = c; }
        void Shoot(int n) { Snd.Play((int)Sfx.Spark, .28f, .94f + .05f * Random.value + .03f * n); squash.v -= .5f; Fx.Glow(V(Lantern, .8f), Warm, .5f, .16f); }
        void Struck(Foe f) { Snd.Play((int)Sfx.Tap, .22f, 1.2f - .15f * (int)f.k); Fx.Burst(V(f.p, .5f), 3, HUE[(int)f.k], 2.4f, .10f, .25f); }
        void Gone(Foe f, bool morning)
        {
            var at = V(f.p, .5f); var c = HUE[(int)f.k]; int k = (int)f.k; if (morning) { for (int i = 0; i < 4 + 6 * k; i++) Fx.Add(new Fx.P { pos = at + Random.insideUnitSphere * f.r, vel = new Vector3(Random.Range(-1f, 1f), Random.Range(1.2f, 3.2f), Random.Range(.2f, 1.4f)), grav = -.4f, drag = .6f, life = Random.Range(.9f, 1.8f), s0 = .20f, s1 = .10f, spin = Random.Range(-5f, 5f), col = Color.Lerp(c, Color.white, .3f), kind = 5, add = 0, floor = -9999 }); return; }
            Snd.Play((int)Sfx.Pop, k == 4 ? .9f : .34f, k == 4 ? .6f : 1.25f - .16f * k + .06f * Random.value); Fx.Burst(at, 7 + 4 * k, c, 3.2f + k, .16f + .03f * k, .45f, 5, 3, 0, Vector3.up * .5f); Hoop(at, c, f.r * .6f, f.r * 2.4f, .22f);
            if (k == 4) { Rig.Shake(.5f); Freeze(.10f); Fx.Burst(at, 44, Gold, 7, .24f, 1.1f, 5, 4, 0); Hoop(at, Color.white, .5f, 5, .5f); Hud.PopWorld("+" + PAY[4] * (level + 1), at + Vector3.up, .75f, Gold, Ink, 1.3f); Snd.Play((int)Sfx.Boom, .8f, .7f); Say("QUEEN DOWN!", Gold); }
        }
        void Points(Foe f) { Snd.Play((int)Sfx.Rush, f.k == K.Queen ? .7f : .4f, f.k == K.Queen ? .6f : 1); }
        void QueenComes() { Say("THE MOTH QUEEN!", HUE[4]); Snd.Play((int)Sfx.Queen, .8f); }
        void Hit() { Snd.Play((int)Sfx.Hurt, .9f); Snd.Duck(.4f, .92f, .1f); Rig.Shake(.55f); Freeze(.09f); Slow(.25f, 1.5f); flash = 1; squash.v += 6; Hoop(V(me, .4f), Color.white, .3f, 3.4f, .4f); Fx.Burst(V(me, .6f), 16, Warm, 5, .18f, .5f); if (hearts > 0) back_ = .7f; }
        float back_;
        void Lost() { Snd.Play((int)Sfx.Out, .9f); Snd.Duck(.18f, .8f, .5f); }
        void Stung(Vector2 b) { Snd.Play((int)Sfx.Sting, .22f, 1 + .1f * Random.value); Fx.Burst(V(b, .5f), 3, Gold, 2, .10f, .2f); }
        void Ring(float r) { ringT = 0; ringR = r; Snd.Play((int)Sfx.Ring, .3f); }
        void Pop(Vector2 p, float r) { Snd.Play((int)Sfx.Boom, .42f, 1.1f + .1f * Random.value); var at = V(p, .3f); Fx.Burst(at, 12, Gfx.Hex("#8dff9a"), 3.6f, .2f, .4f, 5, 5, 0, Vector3.up * .6f); Hoop(at, Gfx.Hex("#b8ffb0"), .3f, r * 2, .28f); }
        void Drink() { sips = sipT < .5f ? Mathf.Min(sips + 1, 14) : 0; sipT = 0; Snd.Play((int)Sfx.Sip, .26f, Snd.Step5(sips)); Fx.Glow(V(me, .7f), Dewy.A(.5f), .4f, .15f); }
        void Opens() { Snd.Play((int)Sfx.Open, .7f); foreach (var f in flowers) Fx.Burst(V(f.p, .5f), 10, PETAL[(int)f.g], 2.6f, .16f, .6f, 5, 2, 0, Vector3.up); }
        void Taken(G g, Vector2 at) { Snd.Play((int)Sfx.Take, .8f); squash.v += 5; Fx.Burst(V(at, .7f), 26, PETAL[(int)g], 4.5f, .2f, .8f, 5, 3, 0, Vector3.up); Hoop(V(at, .3f), PETAL[(int)g], .4f, 3, .4f); Hud.PopWorld(g == G.Dew ? "+" + 500 * (level + 1) : g == G.Heart ? "+1 HEART" : NAME[(int)g] + (have[(int)g] > 1 ? " " + have[(int)g] : ""), V(me + new Vector2(0, -1.5f), .3f), .5f, PETAL[(int)g], Ink, 1.2f, .3f); }
        void Dawned() { Say("DAWN! +" + 1000 * (level + 1), Gold); Snd.Play((int)Sfx.Dawn, .95f); Hoop(V(me, .3f), Warm, .5f, 14, 1); Rig.Shake(.2f); }
        void Night() { Say("NIGHT " + (level + 1), Color.white); Snd.Play((int)Sfx.Open, .5f, .5f); }

        void Lively(float dt)
        {
            for (int i = hoops.Count - 1; i >= 0; i--) { var h = hoops[i]; h.t += dt; if (h.t > h.life) hoops.RemoveAt(i); else hoops[i] = h; }
            wordsT += dt; sipT += dt; ringT += dt; bob += dt * (2 + vel.magnitude * 3.2f); flash = Mathf.Max(0, flash - dt * 2.2f); if (back_ > 0 && (back_ -= dt) <= 0 && phase != Phase.Out) Snd.Duck(1, 1, .5f); squash.Step(1, 3, .25f, dt); shownWet = Mathf.Lerp(shownWet, wet / (float)need, Ease.K(12, dt)); mePhase = Mathf.LerpAngle(mePhase, Yaw(face), Ease.K(12, dt));
            dawn = Mathf.MoveTowards(dawn, phase == Phase.Dawn && phaseT < DAWN - .9f ? 1 : 0, dt * (phase == Phase.Dawn ? 1.3f : 1)); if (phase != Phase.Dawn) Tone(Ease.K(3, dt)); lightR = Mathf.Lerp(lightR, phase == Phase.Out ? .35f : Reach, Ease.K(phase == Phase.Out ? 2.6f : 6, dt)); camP = Vector2.Lerp(camP, me + vel * .16f, Ease.K(7, dt)); foreach (var f in foes) f.yaw = Mathf.LerpAngle(f.yaw, Yaw(f.mode > 0 || f.v.sqrMagnitude < .1f ? f.dir : f.v), Ease.K(9, dt)); View();
        }
        /// <summary>Turned to where it goes, but never so far that the face cannot be seen.</summary>
        static float Yaw(Vector2 d) => Mathf.Clamp(Mathf.Atan2(-d.x, -d.y) * Mathf.Rad2Deg, -68, 68);

        // ------------------------------------------------------------------ drawing
        static readonly Quaternion Lean = Quaternion.Euler(34, 0, 0);
        protected override void Draw()
        {
            Color night = gM; float d = Ease.S(dawn); Gfx.World(Color.Lerp(night.Mul(.36f), Gfx.Hex("#ffd9b0").Mul(.75f), d), Color.Lerp(gA.Mul(.9f), Gfx.Hex("#c08a6a").Mul(.6f), d), Color.Lerp(night, Gfx.Hex("#ffe0a0"), d), Color.Lerp(gA, Gfx.Hex("#7a5a90"), d).Mul(.5f), gA, gA, 90, 99);
            Gfx.Sun(new Vector3(.45f, -.8f, Mathf.Lerp(.4f, -.2f, d)), Color.Lerp(night, Gfx.Hex("#ffd08a"), d), Mathf.Lerp(.34f, 1.15f, d), .8f); float flick = 1 + .03f * Mathf.Sin(Real * 11) + .02f * Mathf.Sin(Real * 27); var lamp = V(Lantern, 1.0f); Gfx.Lamp(lamp + new Vector3(0, .3f, -.2f), lightR * 1.45f, Warm, 1.9f * flick);
            Shader.SetGlobalColor(A_, gA.linear); Shader.SetGlobalColor(B_, gB.linear); Shader.SetGlobalColor(T_, gT.linear); Shader.SetGlobalVector(P_, new Vector4(me.x, me.y, lightR * (1 + .008f * Mathf.Sin(Real * 9)), flash)); Shader.SetGlobalFloat(D_, d);
            Gfx.Mesh(quad, Matrix4x4.TRS(V(camP + new Vector2(0, 3)), Quaternion.identity, new Vector3(40, 1, 60)), Color.white, default, art.extra, false);
            Garden(); foreach (var f in foes) One(f); Things(); Sprout(); HudDraw();
        }
        /// <summary>The same garden wherever one walks: what stands in a square of the ground follows from its place.</summary>
        void Garden()
        {
            int cx = Mathf.RoundToInt(camP.x / 1.7f), cy = Mathf.RoundToInt(camP.y / 1.7f); for (int y = -5; y <= 8; y++) for (int x = -4; x <= 4; x++)
            {
                uint h = (uint)((cx + x) * 73856093 ^ (cy + y) * 19349663 ^ level % 4 * 83492791); h ^= h >> 13; h *= 1274126177; h ^= h >> 16; if ((h & 7) > 4) continue; float a = (h >> 3 & 255) / 255f, b = (h >> 11 & 255) / 255f, c = (h >> 19 & 255) / 255f; var p = new Vector2((cx + x + a - .5f) * 1.7f, (cy + y + b - .5f) * 1.7f); int k = (int)(h >> 27) % 6; if (k == 3 && c > .45f) k = 1; string n = k < 2 ? "tuft" : k == 2 ? "fern" : k == 3 ? "stone" : k == 4 ? "stool" : "bell"; float s = .75f + .5f * c; float near = (p - me).magnitude; var q = Quaternion.Euler(near < .6f ? 26 * (.6f - near) : Mathf.Sin(Real * 1.3f + a * 9) * 3, c * 360, 0);
                Gfx.Mesh(n, V(p), q, Vector3.one * s, k == 3 ? Color.Lerp(gT, Gfx.Hex("#a8a8b8"), .45f) : k == 4 ? Color.Lerp(gT, Gfx.Hex("#ffe0f0"), .35f) : Color.Lerp(gB, Color.white, .12f), new Vector4(0, k >= 4 ? .06f : .01f, 0, 0));
            }
        }
        /// <summary>Whoever is as far away as they come from is still in the dark: on a tall phone one sees further than that.</summary>
        float Dark(Vector2 p) { var d = p - camP; return Mathf.SmoothStep(0, 1, Mathf.InverseLerp(.84f, .98f, Mathf.Max(Mathf.Abs(d.x) / 5.3f, d.y > 0 ? d.y / 8.2f : -d.y / 6.2f))) * (1 - Ease.S(dawn)); }
        void One(Foe f)
        {
            float dim = Dark(f.p); if (dim >= .99f) return;
            int k = (int)f.k; float s = f.r * (f.k == K.Queen ? 1.3f : 1.5f) * (f.t < .3f && f.k != K.Queen ? Ease.Back(f.t / .3f) : 1), air = f.k switch { K.Mote => .55f + .10f * Mathf.Sin(f.t * 5 + f.seed), K.Hop => .22f + (f.mode == 1 ? Mathf.Sin(Mathf.Clamp01(1 - f.cd / .42f) * 3.14f) * .75f : 0), K.Puff => .42f + .05f * Mathf.Sin(f.t * 2 + f.seed), K.Queen => 1.0f + .12f * Mathf.Sin(f.t * 3), _ => .28f };
            var p = V(f.p, air); Fx.Flat(V(f.p, .02f), Vector3.up, f.r * 2.3f, Ink.A(.42f * (1 - dim)), 0, 0); float sy = 1, sx = 1; if (f.k == K.Hop) { sy = f.mode == 1 ? 1.15f : 1 - .22f * Mathf.Sin(Mathf.Clamp01(1 - f.cd / .3f) * 1.57f); sx = 2 - sy; } else if (f.k == K.Puff) sx = sy = 1 + .05f * Mathf.Sin(f.t * 4 + f.seed); bool points = f.mode == 1 && (f.k == K.Dash || f.k == K.Queen); if (points) p += Random.insideUnitSphere * .05f;
            var q = Lean * Quaternion.Euler(f.mode == 2 ? -14 : 0, f.yaw, f.k == K.Mote ? Mathf.Sin(f.t * 6) * 8 : 0); var fx = new Vector4(f.hit > 0 ? (f.k == K.Queen ? .12f : .7f) : points ? .25f + .25f * Mathf.Sin(Real * 30) : 0, .34f * (1 - dim), dim, 0); Gfx.Mesh(BODY[k], p, q, new Vector3(sx, sy, sx) * s, Color.white, fx, false);
            if (f.k == K.Mote || f.k == K.Queen) { float w = f.k == K.Queen ? Mathf.Sin(f.t * 9) * 32 : Mathf.Sin(f.t * 26 + f.seed) * 42; string m = f.k == K.Queen ? "qwing" : "wing"; Gfx.Mesh(m, p, q * Quaternion.Euler(0, 0, w), Vector3.one * s, Color.white, fx, false); Gfx.Mesh(m, p, q * Quaternion.Euler(0, 180, w), Vector3.one * s, Color.white, fx, false); }
            if (points) { var a = V(f.p, .06f); var b = V(f.p + f.dir * (f.k == K.Queen ? 5.4f : 5.0f), .06f); var c = HUE[k]; Fx.Line(a, b, f.r * 1.5f, c.A(.30f + .15f * Mathf.Sin(Real * 24)), 0, 1); }
            if (dim < .3f && (f.k == K.Queen || f.k == K.Puff && f.hp < f.max)) { float w = f.k == K.Queen ? 1.8f : .8f; var at = V(f.p, air) + new Vector3(0, .2f, f.r * 1.5f + .2f); Fx.Line(at + Vector3.left * w * .54f, at + Vector3.right * w * .54f, .22f, Ink.A(.8f), 1, 0); Bar(at, w, Mathf.Clamp01(f.hp / f.max), HUE[k]); }
        }
        static void Bar(Vector3 at, float w, float u, Color c) { for (int i = 0; i < 8; i++) if (i < u * 8) Fx.Quad(at + new Vector3((i - 3.5f) * w / 8, .02f, -.01f), w / 8.5f, c, 1, 0); }
        void Things()
        {
            foreach (var h in hoops) { float u = h.t / h.life; Fx.Flat(h.p, Vector3.up, Mathf.Lerp(h.a, h.b, Ease.Out(u)), h.c.A(h.c.a * (1 - u)), 2, 1); }
            foreach (var s in shots) { var p = V(s.p, .75f); var b = p - V(s.v).normalized * .5f; Fx.Line(b, p, .24f, Warm.A(.9f), 0, 1); Fx.Quad(p, .34f, Color.white, 0, 1); Fx.Quad(p, .16f, Color.white, 1, 0); }
            foreach (var w in dew) { float a = Mathf.Min(1, w.t * 5), up = .16f + .06f * Mathf.Sin(Real * 4 + w.p.x * 3) + .8f * Mathf.Max(0, .25f - w.t); Gfx.Mesh("drop", V(w.p, up), Quaternion.Euler(26, Real * 90 + w.p.y * 50, 0), Vector3.one * .15f * Ease.Back(a), Dewy, new Vector4(0, .75f, 0, 0), false); }
            foreach (var s in seeds) Gfx.Mesh("seed", V(s.p, .14f), Quaternion.Euler(0, s.t * 60, 0), Vector3.one * (.22f + .02f * Mathf.Sin(s.t * 14)) * Ease.Back(s.t * 5), Color.white, new Vector4(0, .45f, 0, 0), false);
            if (have[1] > 0 && phase != Phase.Out) for (int i = 0; i < Bees; i++) { var p = Bee(i); var a = p - me; Gfx.Mesh("bee", V(p, .55f + .06f * Mathf.Sin(Real * 9 + i)), Lean * Quaternion.Euler(0, Yaw(Turn(a, 90)), Mathf.Sin(Real * 30 + i) * 6), Vector3.one * .27f, Color.white, new Vector4(0, .45f, 0, 0), false); }
            if (ringT < .42f) { float u = Ease.Out(ringT / .42f), r = ringR * u; for (int i = 0; i < 12; i++) { var o = Turn(new Vector2(r, 0), i * 30 + ringR * 90); Gfx.Mesh("thorn", V(me + o, .1f), Quaternion.Euler(0, -Mathf.Atan2(o.y, o.x) * Mathf.Rad2Deg, 0), Vector3.one * .42f * (1 - Ease.In(ringT / .42f)), Color.white, new Vector4(0, .4f, 0, 0), false); } Fx.Flat(V(me, .05f), Vector3.up, r * 2.1f, PETAL[2].A(.7f * (1 - u)), 2, 1); }
            foreach (var f in flowers)
            {
                float u = f.gone == 0 ? Ease.Elastic(f.t * 1.6f) : f.gone == 1 ? 1 + f.t : Mathf.Max(0, 1 - f.t * 2.6f), z = f.gone == 1 ? Mathf.Clamp01(f.t * 2.6f) : 0; var at = V(f.p); var c = PETAL[(int)f.g]; Gfx.Mesh("bloom", at, Quaternion.Euler(-14, Mathf.Sin(Real * 1.4f) * 8, 0), Vector3.one * u, c, new Vector4(0, .42f, z, 0)); if (f.gone > 0) continue; float up = 1.0f + .08f * Mathf.Sin(Real * 3); Fx.Quad(at + Vector3.up * .5f, 2.4f, c.A(.35f), 0, 1);
                Gfx.Mesh(ICON[(int)f.g], V(f.p, up * u), Quaternion.Euler(40, Mathf.Sin(Real * 2) * 24, 0), Vector3.one * (f.g == G.Spark || f.g == G.Heart ? .40f : f.g == G.Light ? .55f : .44f) * u, f.g == G.Dew ? Dewy : Color.white, new Vector4(0, .5f, 0, 0), false); Hud.World(NAME[(int)f.g], V(f.p, .1f) + new Vector3(0, 0, -1.05f), .44f * Mathf.Min(1, u), Color.white, Ink);
            }
        }
        void Sprout()
        {
            float hop = Mathf.Abs(Mathf.Sin(bob * 1.6f)) * .10f * Mathf.Min(1, vel.magnitude), sy = squash.x * (1 + .03f * Mathf.Sin(Real * 3)); var p = V(me, hop); Fx.Flat(V(me, .02f), Vector3.up, .85f, Ink.A(.5f), 0, 0); bool blink = safe > 0 && hurtT > .12f && Mathf.Repeat(Real * 9, 1) < .4f; float fall = phase == Phase.Out ? Ease.Out(phaseT * 1.6f) : 0; var q = Lean * Quaternion.Euler(0, mePhase, fall * 80 + Mathf.Sin(bob * 1.6f) * 5 * Mathf.Min(1, vel.magnitude)); var fx = new Vector4(hurtT < .12f && T > .2f && hearts < HEARTS ? .7f : 0, phase == Phase.Out ? .02f : .10f, 0, 0);
            if (!blink) { Gfx.Mesh("me", p, q, new Vector3(2 - sy, sy, 2 - sy) * .60f, Color.white, fx); float wag = Mathf.Sin(bob * 1.6f + 1) * 9 + Mathf.Sin(Real * 2) * 4; var top = p + q * new Vector3(0, .88f * sy, 0); Gfx.Mesh("leaf", top, q * Quaternion.Euler(0, 0, 34 + wag), Vector3.one * .60f, Color.white, fx); Gfx.Mesh("leaf", top, q * Quaternion.Euler(0, 180, 34 - wag), Vector3.one * .60f, Color.white, fx); }
            var l = V(Lantern, .62f + hop); float on = phase == Phase.Out ? Mathf.Max(0, 1 - phaseT * 1.5f) : 1; Gfx.Mesh("lamp", l, Quaternion.Euler(24, 0, Mathf.Sin(bob * 1.6f) * 14), Vector3.one * .42f, Color.white, new Vector4(0, .2f + .9f * on, 0, 0)); if (on > 0) { Fx.Quad(l, 1.3f, Warm.A(.55f * on), 0, 1); }
        }
        Vector3 Glass(float x, float y, float z) { var c = Gfx.cam.transform; float asp = 412 / Hud.H, k = z * Mathf.Tan(Rig.hfov * .5f * Mathf.Deg2Rad) * asp / Mathf.Min(asp, .72f) * 2 / 412; return c.position + c.rotation * new Vector3((x - 206) * k, (Hud.H / 2 - y) * k, z); }
        void HudDraw()
        {
            float y = Hud.Top + 20, H = Hud.H; var cr = Gfx.cam.transform.rotation; float per = 5 * Mathf.Tan(Rig.hfov * .5f * Mathf.Deg2Rad) * 2 / 412 * (412 / H) / Mathf.Min(412 / H, .72f); int all = Mathf.Max(HEARTS, hearts);
            for (int i = 0; i < all; i++) { bool full = i < hearts; float s = full ? (all > 3 ? 9.5f : 11.5f) * (hearts == 1 ? 1 + .14f * Mathf.Sin(Real * 9) : 1) : 9; Gfx.Mesh("heart", Glass(all > 3 ? 22 + i * 19 : 26 + i * 25, y, 5), cr, Vector3.one * s * per, full ? Color.white : Ink, new Vector4(0, full ? .85f : .1f, 0, 0), false); }
            Hud.Text(Score.ToString(), 206, y, Mathf.Min(33, 158 / Hud.Width(Score.ToString(), 1)), Color.white, Ink); float a = phase == Phase.Dawn ? 1 : clock / NIGHT; Hud.Box(342, y - 5, 92, 8, 4, Ink.A(.7f), Color.clear); Hud.Box(296 + 46 * a, y - 5, 92 * a + .1f, 8, 4, Color.Lerp(Gfx.Hex("#8aa4ff"), Gold, a), Color.clear); Hud.Box(388, y - 5, 20, 20, 10, Gold, Ink); Hud.Box(296 + 92 * a, y - 5, 17, 17, 8.5f, Color.white, Ink); Hud.Text("NIGHT " + (level + 1), 342, y + 14, 14, Color.white, Ink);
            float full_ = owed > 0 && flowers.Count > 0 ? 1 : shownWet; Hud.Box(206, y + 32, 190, 11, 5.5f, Ink.A(.75f), Color.clear); if (full_ > .02f) Hud.Box(111 + 95 * full_, y + 32, 190 * full_, 11, 5.5f, flowers.Count > 0 ? Color.Lerp(Dewy, Color.white, .5f + .5f * Mathf.Sin(Real * 10)) : Dewy, Color.clear);
            if (stick.on || stick2.on) { var s = stick.on ? stick : stick2; if (!Bot) { Hud.Box(s.from.x, H - s.from.y, 96, 96, 48, Color.white.A(.09f), Color.clear); Hud.Box(s.at.x, H - s.at.y, 42, 42, 21, Color.white.A(.26f), Color.clear); } }
            if (Hud.quiet) { } else if (wordsT < 1.5f && phase != Phase.Out) { float k = Ease.Elastic(wordsT * 2) * Mathf.Min(1, (1.5f - wordsT) * 5); float z = Mathf.Min(38, 344 / Mathf.Max(.1f, Hud.Width(words, 1))); Hud.Text(words, 206, y + 76, z * Mathf.Min(1.06f, k), wordsCol, Ink); }
            else if (!Bot && phase == Phase.Night && level == 0 && clock < 12 && walked + me.magnitude < 1.2f) { Hud.Text("DRAG TO WALK", 206, y + 76, 30, Color.white, Ink); float t = Real * 2.2f; Hud.Box(190, H * .80f, 96, 96, 48, Color.white.A(.12f), Color.clear); Hud.Box(190 + 34 * Mathf.Sin(t), H * .80f + 22 * Mathf.Cos(t), 44, 44, 22, Color.white.A(.9f), Ink); }
            else if (!Bot && first && flowers.Count > 0) Hud.Text("WALK INTO ONE", 206, y + 76, 30, Gold, Ink);
            if (phase == Phase.Out && phaseT > .7f) { float k = Ease.Back((phaseT - .7f) * 3); Hud.Box(206, H * .36f, 316, 116, 24, Ink.A(.82f * Mathf.Min(1, k)), Color.clear); Hud.Text("LIGHTS OUT!", 206, H * .36f - 22, 34 * k, Color.white, Ink.A(0)); string t = level == 0 ? Mathf.CeilToInt(NIGHT - clock) + " S TO DAWN" : level + (level == 1 ? " DAWN SEEN" : " DAWNS SEEN"); Hud.Text(t, 206, H * .36f + 22, 21 * k, Gold, Ink.A(0)); }
        }

        // ------------------------------------------------------------------ sounds: glass, wood and wings
        protected override void DefineSounds(Synth s)
        {
            float a = 0; s.Sfx((int)Sfx.Spark, .22f, t => (Synth.Slide(t, 1500, 620, 26) * .5f + Synth.Sin(t, 2350) * Mathf.Exp(-t * 60) * .3f) * Mathf.Exp(-t * 20) * Mathf.Min(1, t * 400)); s.Sfx((int)Sfx.Tap, .09f, t => (Synth.Noise() * .4f + Synth.Sin(t, 420)) * Mathf.Exp(-t * 55) * .6f);
            s.Sfx((int)Sfx.Pop, .3f, t => { a += (Synth.Noise() - a) * .3f; return Synth.Slide(t, 300, 760, 24) * Synth.Env(t, .008f, .05f) * .8f + a * Synth.Env(t, .01f, .07f) * .6f; }); s.Sfx((int)Sfx.Sip, .4f, t => Synth.Bell(t, 1046.5f, 2.0f, .7f, .16f) * .5f);
            s.Sfx((int)Sfx.Hurt, .7f, t => { a += (Synth.Noise() - a) * .12f; return Synth.Slide(t, 260, 62, 9) * Mathf.Exp(-t * 6) * .9f + a * Mathf.Exp(-t * 9) * 1.4f + Synth.Bell(t, 330, 1.41f, 2, .25f) * .25f; }); s.Sfx((int)Sfx.Ring, .5f, t => { a += (Synth.Noise() - a) * Mathf.Lerp(.35f, .08f, t * 2); return a * Synth.Env(t, .05f, .10f) * 1.3f + Synth.Slide(t, 340, 190, 7) * Synth.Env(t, .02f, .10f) * .3f; });
            s.Sfx((int)Sfx.Boom, .5f, t => { a += (Synth.Noise() - a) * .22f; return Synth.Slide(t, 230, 70, 16) * Mathf.Exp(-t * 10) * .9f + a * Mathf.Exp(-t * 16) * 1.1f; }); s.Sfx((int)Sfx.Sting, .12f, t => { float p = Mathf.Repeat(t * 310, 1) - .5f; return p * Synth.Env(t, .01f, .03f) * .7f; });
            s.Sfx((int)Sfx.Open, 1.3f, t => { float o = 0; int[] n = { 74, 77, 81, 84, 89 }; for (int i = 0; i < 5; i++) o += Synth.Bell(t - i * .07f, Synth.Hz(n[i]), 2, .8f, .45f); return o * .24f; }); s.Sfx((int)Sfx.Take, 1.0f, t => { float o = 0; int[] n = { 69, 74, 78, 81, 86 }; for (int i = 0; i < 5; i++) { float u = t - i * .045f; if (u > 0) o += Song.Pluck(u, Synth.Hz(n[i]), 1); } return o * .34f; });
            s.Sfx((int)Sfx.Queen, 1.6f, t => { float w = 1 + .05f * Mathf.Sin(t * 60); return (Synth.Sin(t, 92 * w) + .5f * Synth.Sin(t, 138 * w) + .35f * Synth.Sin(t, 97)) * Synth.Env(t, .25f, .45f) * .6f; }); s.Sfx((int)Sfx.Rush, .5f, t => { float p = Mathf.Repeat(t * (170 + 260 * t), 1) - .5f; return p * Mathf.Min(1, t * 8) * Mathf.Exp(-Mathf.Max(0, t - .35f) * 24) * .5f; });
            s.Sfx((int)Sfx.Dawn, 3.2f, t => { float o = 0; int[] n = { 62, 66, 69, 74, 78, 81, 86 }; for (int i = 0; i < 7; i++) { float u = t - i * .09f; if (u > 0) o += Synth.Bell(u, Synth.Hz(n[i]), 1, .5f, 1.1f) * .7f; } for (int i = 0; i < 6; i++) { float u = t - .7f - i * .31f - (i % 2) * .08f; if (u > 0 && u < .12f) o += Synth.Slide(u, 2500 + 300 * (i % 3), 3400, 20) * Synth.Env(u, .02f, .04f) * .5f; } return o * .26f; });
            s.Sfx((int)Sfx.Out, 2.0f, t => { float o = 0; int[] n = { 74, 70, 67, 62 }; for (int i = 0; i < 4; i++) { float u = t - i * .22f; if (u > 0) o += Song.Pluck(u, Synth.Hz(n[i]), 1); } a += (Synth.Noise() - a) * .05f; return o * .42f + a * Synth.Env(t, .05f, .4f) * .6f; });
            // a night tune of our own in D minor: glass arpeggios over a walking bass, brushes and a slow heartbeat
            var m = new Song { bpm = 124, bars = 8, gain = .42f }; int[] root = { 38, 38, 34, 41, 43, 38, 33, 38 }; int[][] ch = { new[] { 62, 65, 69, 74 }, new[] { 62, 65, 69, 72 }, new[] { 62, 65, 70, 74 }, new[] { 60, 65, 69, 72 }, new[] { 62, 67, 70, 74 }, new[] { 62, 65, 69, 74 }, new[] { 61, 64, 69, 73 }, new[] { 62, 65, 69, 74 } }; int[] arp = { 0, 2, 1, 3, 2, 3, 1, 2 };
            int[][] tune = { new[] { 81, 0, 0, 77, 0, 74, 0, 0 }, new[] { 76, 0, 77, 0, 72, 0, 0, 0 }, new[] { 74, 0, 0, 77, 0, 82, 0, 0 }, new[] { 81, 0, 79, 0, 77, 0, 0, 0 }, new[] { 79, 0, 0, 82, 0, 86, 0, 84 }, new[] { 81, 0, 0, 77, 0, 74, 0, 0 }, new[] { 76, 0, 73, 0, 76, 0, 81, 0 }, new[] { 74, 0, 0, 0, 0, 0, 0, 0 } };
            for (int b = 0; b < 8; b++) { float at = b * 4; foreach (int k in ch[b]) m.Add(Song.Pad, at, 4, k - 12, .05f, .5f); for (int i = 0; i < 4; i++) m.Add(Song.Bass, at + i, .8f, root[b] + (i == 1 ? 7 : i == 2 ? 12 : i == 3 ? 10 : 0), i == 0 ? .5f : .3f); for (int i = 0; i < 8; i++) { m.Add(Song.Glass, at + i * .5f, .4f, ch[b][arp[i]] + 12, .10f, .5f); if (tune[b][i] > 0) m.Add(Song.Marimba, at + i * .5f, .6f, tune[b][i], .34f, .5f); m.Add(Song.Shaker, at + i * .5f, .1f, 60, i % 2 == 1 ? .11f : .05f, .05f); } m.Add(Song.Kick, at, .2f, 40, .42f); m.Add(Song.Kick, at + .5f, .2f, 40, .20f); m.Add(Song.Kick, at + 2, .2f, 40, .36f); m.Add(Song.Snap, at + 1, .1f, 60, .16f, .1f); m.Add(Song.Snap, at + 3, .1f, 60, .18f, .1f); }
            s.Music(Snd.MUSIC, m);
        }
    }
}
