using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Pizza Rush looks and sounds like: a trattoria at night, lit by its own fires, lamps and candles, rain on the street beside it. It grows richer with everything bought.</summary>
    public sealed partial class PizzaRush
    {
        enum K { Paint, Floor, Marble, Metal, Wood, Wall, Cloth, Street, X8, Fire, Slate, Glass }
        enum Sfx { Music, Take, Drop, Pop, Coin, Pay, Cheer, Fail, Car, Bell, Plate, Bake, Over, Fire, Voices, Rain }
        static Color C(string h) => Gfx.Hex(h); static readonly Color Cream = C("#ffedcb"), Gold = C("#ffc65a"), Ink = C("#2a0f14"), Wine = C("#4a0f1c"), Copper = C("#d9733c"), Brass = C("#e0a04a"), Red = C("#ff5a3c"), Oak = C("#a8693a"), Green = C("#2c4a3a");
        static readonly Color[] COAT = { C("#2b3f6e"), C("#a81f34"), C("#5b4a3c"), C("#1f6a5c") }, CAR = { C("#b01526"), C("#cfd6dc") }, GLASS = { C("#1f4a2c"), C("#4a0f1c"), C("#1c3a26"), C("#7a5a1c") };
        static Vector3 P(double x, double z, float h = 0) => new((float)x, h, -(float)z); static Quaternion Yaw(double y) => Quaternion.Euler(0, 180 - (float)y, 0);
        Mesh quad; Material mat; readonly Vector4[] lampP = new Vector4[9], lampC = new Vector4[9]; readonly Dictionary<int, float> turn = new(), step = new(); readonly Dictionary<int, Vector2> stood = new(); bool goes; float paidAt; readonly List<(string s, Vector3 at, float t)> said = new();
        float camX, camZ, cashShown, cashKick, padShown, unlockT, servedKick; readonly float[] ovenHot = new float[3]; Vector3 unlockAt; int steamAt;

        protected override void Build()
        {
            quad = new Mesh { name = "quad", vertices = new Vector3[] { new(-.5f, 0, -.5f), new(-.5f, 0, .5f), new(.5f, 0, .5f), new(.5f, 0, -.5f) }, triangles = new[] { 0, 1, 2, 0, 2, 3 }, normals = new[] { Vector3.up, Vector3.up, Vector3.up, Vector3.up }, colors = new[] { Color.white, Color.white, Color.white, Color.white }, uv = new Vector2[4] }; mat = art.extra;
            Gfx.World(C("#46507a").Mul(.55f), C("#3a2018").Mul(.5f), C("#ffb070"), C("#201830"), C("#0a0d18"), C("#0a0d18"), 60, 80); Gfx.Sun(new Vector3(.34f, -.86f, .30f), C("#ffd2a0"), .62f, .85f);
        }
        void LookBegin() { System.Array.Clear(lampP, 0, 9); System.Array.Clear(lampC, 0, 9); turn.Clear(); step.Clear(); stood.Clear(); goes = false; paidAt = -9; voices = 0; said.Clear(); camX = 0; camZ = -1.5f; cashShown = R.cash; if (!preview) Snd.Play((int)Sfx.Bell, .45f); cashKick = servedKick = 0; padShown = 0; unlockT = 0; unlockAt = default; steamAt = 0; for (int k = 0; k < 3; k++) ovenHot[k] = 0; Walks(-1, false, R.me.yaw, 9); Walks(-2, false, R.helper.yaw, 9); Eye(9); }
        /// <summary>The old game's camera to the last number, so that a thumb's way and what is in sight stay the same.</summary>
        void Eye(float dt)
        {
            float gx = Mathf.Clamp((float)R.me.x * .6f, -2.2f, 2.2f), gz = Mathf.Clamp((float)R.me.z, -6.2f, 3.2f), k = Mathf.Min(1, dt * 5); camX += (gx - camX) * k; camZ += (gz - camZ) * k; Rig.hfov = 2 * Mathf.Rad2Deg * Mathf.Atan(.57735f * Mathf.Min(412 / Hud.H, .72f)); Rig.pos = P(camX, camZ + 10.5f, 16); Rig.rot = Quaternion.Euler(56, 0, 0);
        }

        // ------------------------------------------------------------------ what happens is seen and heard
        void React()
        {
            foreach (var e in R.events)
            {
                var at = P(e.x, e.z); var me = P(R.me.x, R.me.z); switch (e.e)
                {
                    case PizzaRules.Ev.Take: Snd.Play((int)Sfx.Take, .5f, 1 + R.me.stack.Count * .06f); break;
                    case PizzaRules.Ev.Drop: Snd.Play((int)Sfx.Drop, .55f, 1 + R.counter.Count * .03f); break;
                    case PizzaRules.Ev.WindowDrop: Snd.Play((int)Sfx.Drop, .55f, .9f); break;
                    case PizzaRules.Ev.PayPad: Snd.Play((int)Sfx.Pay, .25f, 1 + .5f * R.paid / Mathf.Max(1, R.Next?.cost ?? 1), .07f); break;
                    case PizzaRules.Ev.Unlock: unlockT = 1; unlockAt = at; Snd.Play((int)Sfx.Cheer, .8f); Hud.PopHud(PizzaRules.UNLOCKS[e.id].name.ToUpperInvariant() + "!", 206, Hud.H * .34f, 38, Gold, Wine, 1.6f); for (int i = 0; i < 3; i++) Fx.Burst(at + Vector3.up, 12, i == 0 ? Gold : i == 1 ? Red : Cream, 4, .13f, 1.1f, 3, -6); break;
                    case PizzaRules.Ev.Collect: cashKick = 1; Snd.Play((int)Sfx.Coin, .6f); if (Real - paidAt > 1.5f) Hud.PopWorld("+$" + e.n, at + Vector3.up * 1.2f, .62f, Gold, Wine); break;
                    case PizzaRules.Ev.Bake: ovenHot[e.id] = 1; Snd.Play((int)Sfx.Bake, .2f); break;
                    case PizzaRules.Ev.Serve: Snd.Play((int)Sfx.Plate, .4f); break;
                    case PizzaRules.Ev.Paid: paidAt = Real; servedKick = 1; Snd.Play((int)Sfx.Coin, .5f, 1.2f); Hud.PopWorld("+$" + e.n, P(R.piles[0].x, R.piles[0].z, 1.0f), .74f, Gold, Wine, 1.5f); break; // over the money, so that one sees where it lies
                    case PizzaRules.Ev.Angry: Snd.Play((int)Sfx.Fail, .6f); Say("TOO SLOW!", P(PizzaRules.QX + 2.7, PizzaRules.QZ, 1.2f), Red); break;
                    case PizzaRules.Ev.Tip: Say("+$" + e.n, P(PizzaRules.TABLEX[e.id], PizzaRules.TABLEZ[e.id], 1.5f)); Snd.Play((int)Sfx.Coin, .25f, 1.4f); break;
                    case PizzaRules.Ev.Car: Snd.Play((int)Sfx.Car, .5f); break;
                    case PizzaRules.Ev.CarServe: Snd.Play((int)Sfx.Plate, .3f); break;
                    case PizzaRules.Ev.CarPaid: paidAt = Real; servedKick = 1; Snd.Play((int)Sfx.Coin, .5f); Hud.PopWorld("+$" + e.n, P(R.piles[1].x, R.piles[1].z, 1.0f), .74f, Gold, Wine, 1.5f); break;
                    case PizzaRules.Ev.CarAngry: Snd.Play((int)Sfx.Fail, .5f); Say("TOO SLOW!", P(PizzaRules.LANEX, PizzaRules.CARZ, 1.6f), Red); break;
                    case PizzaRules.Ev.DayOver: bool met = R.stars > 0; Hud.Clear(); Snd.Play((int)Sfx.Over, .9f); if (met) { Snd.Play((int)Sfx.Cheer, .8f); for (int i = 0; i < 3; i++) Fx.Burst(me + Vector3.up * 2, 26, i == 0 ? Gold : i == 1 ? Red : Cream, 6, .24f, 2, 4, -5); } Hud.PopHud("BUONA NOTTE!", 206, Hud.H * .38f, 44, met ? Gold : Cream, Wine, 2.4f, 8); Hud.PopHud(met ? "GOAL REACHED: " + R.served + " GUESTS" : R.served + (R.served == 1 ? " GUEST" : " GUESTS") + " SERVED, THE GOAL WAS " + R.goal, 206, Hud.H * .38f + 48, 24, Cream, Wine, 2.4f, 8); break;
                }
            }
            R.events.Clear();
        }
        void Say(string s, Vector3 at, Color? c = null) => Hud.PopWorld(s, at, .46f, c ?? Cream, Wine, 1.1f);
        bool loops; float voices;
        void Lively(float dt)
        {
#if UNITY_EDITOR
            Dusk();
#endif
            if (!loops && Snd.ready && !Snd.muted) { loops = true; Snd.StartLoop((int)Sfx.Fire); Snd.StartLoop((int)Sfx.Voices); Snd.StartLoop((int)Sfx.Rain); } if (loops) { int guests = 0; foreach (var c in R.cust) if (c.state != PizzaRules.Is.Leave) guests++; voices = Mathf.MoveTowards(voices, Mathf.Min(1, guests / 7f), dt * .4f); float near = Mathf.InverseLerp(4, -7, (float)R.me.z); Snd.Loop((int)Sfx.Fire, .10f + .16f * near, 1); Snd.Loop((int)Sfx.Voices, .05f + .30f * voices, 1); Snd.Loop((int)Sfx.Rain, .13f - .07f * near, 1); }
            Eye(dt); cashShown = Mathf.MoveTowards(cashShown, R.cash, dt * Mathf.Max(60, Mathf.Abs(R.cash - cashShown) * 6)); cashKick = Mathf.Max(0, cashKick - dt * 4); servedKick = Mathf.Max(0, servedKick - dt * 4); unlockT = Mathf.Max(0, unlockT - dt * .8f); for (int k = 0; k < 3; k++) ovenHot[k] = Mathf.Max(0, ovenHot[k] - dt * 1.5f);
            padShown = Mathf.MoveTowards(padShown, R.Next == null ? 0 : R.paid / (float)R.Next.cost, dt * 3); if (dt > 0) { foreach (var c in R.cust) Walks(c.id, Goes(c.id, c.x, c.z, dt), c.yaw, dt); goes = Goes(-1, R.me.x, R.me.z, dt); Walks(-1, goes, R.me.yaw, dt); Walks(-2, Goes(-2, R.helper.x, R.helper.z, dt), R.helper.yaw, dt); }
        }
        /// <summary>Legs move only with the way really made: not against the counter, not after closing time.</summary>
        bool Goes(int id, double x, double z, float dt) { var now = new Vector2((float)x, (float)z); bool go = stood.TryGetValue(id, out var was) && !R.over && (now - was).magnitude > .3f * dt; stood[id] = now; return go; }
        void Walks(int id, bool moving, double yaw, float dt) { float y = 180 - (float)yaw; turn[id] = turn.TryGetValue(id, out float t) ? Mathf.LerpAngle(t, y, Mathf.Min(1, dt * 14)) : y; step.TryGetValue(id, out float s); step[id] = moving ? s + dt * 10.5f : Mathf.MoveTowards(s, Mathf.Round(s / Mathf.PI) * Mathf.PI, dt * 9); }

        // ------------------------------------------------------------------ the picture
        void Put(string mesh, Vector3 at, Quaternion q, Vector3 s, Color c, K kind = K.Paint, float a = 0, float white = 0, float d = 0, bool cast = true) => Gfx.Mesh(art[mesh], Matrix4x4.TRS(at, q, s), c, new Vector4((int)kind, a, white, d), mat, cast);
        void Put(string mesh, Vector3 at, Color c, K kind = K.Paint) => Put(mesh, at, Quaternion.identity, Vector3.one, c, kind);
        void Block(double x, double z, float h, float w, float hi, float deep, Color c, K kind, bool cast = true) => Put("cube", P(x, z, h), Quaternion.identity, new Vector3(w, hi, deep), c, kind, 0, 0, 0, cast);
        void Lamp(int i, Vector3 at, float r, Color c, float power) { lampP[i] = new Vector4(at.x, at.y, at.z, 1 / r); var l = c.linear * power; lampC[i] = new Vector4(l.r, l.g, l.b, 0); }
        static float Flick(float t, float s) => .86f + .14f * Mathf.PerlinNoise(t * 5, s) + .10f * Mathf.Sin(t * 13 + s * 7) * Mathf.PerlinNoise(t * 2, s + 9);

        void Person(int id, Vector3 at, string body, string head, Color coat, Color legs, bool holds, bool sits = false, Color? hat = null)
        {
            turn.TryGetValue(id, out float yaw); step.TryGetValue(id, out float s); var q = Quaternion.Euler(0, yaw, 0); float sw = Mathf.Sin(s), up = sits ? -.30f : Mathf.Abs(Mathf.Cos(s)) * .035f - .035f; var b = at + Vector3.up * up; const float big = 1.12f; var one = Vector3.one * big; Vector3 L(float x, float y, float z) => b + q * new Vector3(x, y, z) * big;
            if (!sits) for (int k = -1; k <= 1; k += 2) Put("leg", L(k * .085f, .80f, 0), q * Quaternion.Euler(-k * sw * 30, 0, 0), one, legs); Put(body, b, q * Quaternion.Euler(holds ? -2 : 3 * Mathf.Abs(sw), 0, sw * 1.5f), one, coat); Put(head, b, q, one, hat ?? coat);
            for (int k = -1; k <= 1; k += 2) Put("arm", L(k * .20f, 1.22f, 0), q * Quaternion.Euler(holds || sits ? -34 : k * sw * 26, k * (holds ? -16 : 6), 0), one, body == "dress" ? C("#efbd96") : body == "chef" ? C("#fbf6ec") : coat);
        }
        void Pizzas(Vector3 at, int n, float sway = 0) { for (int i = 0; i < n; i++) Put("pizza", at + new Vector3(Mathf.Sin(i * 1.3f + Real * 7) * sway * i, i * .095f, 0), Quaternion.Euler(0, i * 47, 0), Vector3.one, Color.white); }
        void Steam(Vector3 at, float k) { if (Random.value < k * .10f) Fx.Burst(at, 1, new Color(1, .93f, .82f, .13f), .35f, .34f, 1.3f, 0, .9f, 0, Vector3.up, .4f); }

        protected override void Draw()
        {
            float T = Real; matLit = Mathf.MoveTowards(matLit, R.me.stack.Count > 0 && R.counter.Count < PizzaRules.COUNTER_MAX && !R.over ? 1 : 0, Time.deltaTime * 4); int rich = R.next; bool drive = R.Has(PizzaRules.Buy.Drive), sign = R.Has(PizzaRules.Buy.Sign);
            // the lamps
            for (int k = 0; k < 3; k++) Lamp(k, P(PizzaRules.OVENX[k], -7.35, 1.15f), 5.4f, R.Has(PizzaRules.Buy.Fast) ? C("#ff9a48") : C("#ff7a2a"), R.OvenOpen(k) ? (2.6f + ovenHot[k] * 1.4f) * Flick(T, k * 3.1f) : 0);
            Lamp(3, P(-1.25, -3, 2.35f), 5.2f, C("#ffc888"), 1.45f); Lamp(4, P(1.25, -3, 2.35f), 5.2f, C("#ffc888"), 1.45f); bool tr = R.TableOpen(0), tl = R.TableOpen(2); Lamp(5, P(3.5, 2.1, 2.3f), tr ? 5.6f : 5, C("#ffb870"), tr ? 1.7f * Flick(T * .7f, 4) : 1.0f); Lamp(6, P(-3.5, 2.1, 2.3f), tl ? 5.6f : 5, C("#ffb870"), tl ? 1.7f * Flick(T * .7f, 8) : 1.0f);
            float headZ = 99; foreach (var c in R.cars) headZ = Mathf.Min(headZ, (float)c.z); Lamp(7, headZ < 50 ? P(PizzaRules.LANEX, headZ - 2.4, .7f) : P(-8.5, 1.5, 3.2f), headZ < 50 ? 4.6f : 6, headZ < 50 ? C("#fff0cc") : C("#ffb060"), headZ < 50 ? 2.6f : 1.2f); Lamp(8, P(0, 6.9, 2.2f), sign ? 7.5f : 5, sign ? C("#ff3f6a") : C("#ffc080"), sign ? 2.4f * (.93f + .07f * Mathf.Sin(T * 47)) : 1.2f);
            Shader.SetGlobalVectorArray("_PzL", lampP); Shader.SetGlobalVectorArray("_PzC", lampC); Shader.SetGlobalVector("_PzT", new Vector4(T, Mathf.Clamp01(rich / 8f), matLit * (.75f + .25f * Mathf.Sin(T * 5)), 0)); cam.backgroundColor = C("#0a0d18");
            Shop(T, rich, drive, sign); Stuff(T, drive); People(); if (R.Next != null) Slate(); Rain(T); Words();
        }
        void Shop(float T, int rich, bool drive, bool sign)
        {
            var o = Quaternion.identity; Gfx.Mesh(quad, Matrix4x4.TRS(P(0, -1), o, new Vector3(11.2f, 1, 16)), Color.white, new Vector4((int)K.Floor, 0, 0, 0), mat, false); Gfx.Mesh(quad, Matrix4x4.TRS(P(-12, 0, -.12f), o, new Vector3(12.2f, 1, 40)), Color.white, new Vector4((int)K.Street, 0, 0, 0), mat, false); Gfx.Mesh(quad, Matrix4x4.TRS(P(4, 13.2, -.12f), o, new Vector3(20, 1, 12)), Color.white, new Vector4((int)K.Street, 0, 0, 0), mat, false);
            // walls: the back and the right one stand high, the street sides only to the sill so that one sees out
            Block(0, -9.15, 3.4f, 11.8f, 6.8f, .3f, Color.white, K.Wall); for (int k = -1; k <= 1; k++) { double wx = -.5 + k * 3 + 1.5 * (k == 1 ? .9 : k == -1 ? .9 : 1); Block(wx, -8.98, 3.95f, 1.62f, 2.5f, .06f, Color.white, K.Glass, false); Block(wx, -8.95, 2.66f, 1.86f, .09f, .22f, Oak, K.Wood); Block(wx, -8.95, 5.24f, 1.86f, .09f, .14f, Oak, K.Wood); for (int e = -1; e <= 1; e += 2) Block(wx + e * .86, -8.95, 3.95f, .11f, 2.6f, .12f, Oak, K.Wood); } Block(5.75, -1, 1.5f, .3f, 3, 16.6f, Color.white, K.Wall); Block(-5.75, -8.1, .5f, .3f, 1, 2.4f, Color.white, K.Wall); Block(-5.75, 1.35, .5f, .3f, 1, 11.3f, Color.white, K.Wall); Block(-3.4, 7.15, .4f, 4.6f, .8f, .3f, Color.white, K.Wall); Block(3.4, 7.15, .4f, 4.6f, .8f, .3f, Color.white, K.Wall);
            Block(-5.75, 1.35, 1.03f, .42f, .06f, 11.3f, Oak, K.Wood); Block(-3.4, 7.15, .83f, 4.6f, .06f, .42f, Oak, K.Wood); Block(3.4, 7.15, .83f, 4.6f, .06f, .42f, Oak, K.Wood); for (int k = -1; k <= 1; k += 2) Block(k * 1.12, 7.15, 1.1f, .16f, 2.2f, .3f, Green, K.Wood);
            // the window to the street: boarded until it is bought
            if (drive) { Block(-5.68, -5.6, .93f, .62f, .08f, 2.5f, Color.white, K.Marble); Block(-5.75, -5.6, .45f, .3f, .9f, 2.5f, Color.white, K.Wall); Put("shade", P(-5.7, -5.6, 2.1f), Copper, K.Paint); } else { for (int i = 0; i < 6; i++) Block(-5.75, -6.65 + i * .42, .62f, .12f, 1.24f, .39f, Oak.Mul(.8f), K.Wood); }
            // ovens; where one is still to come, a walled-up arch
            for (int k = 0; k < 3; k++)
            {
                double x = PizzaRules.OVENX[k]; if (!R.OvenOpen(k)) { Block(x, -8.97, .75f, 1.5f, 1.5f, .08f, Color.white, K.Wall); Block(x, -8.94, .55f, 1.1f, 1.1f, .08f, Oak.Mul(.6f), K.Wood); continue; }
                float born = R.next - 1 == (k == 1 ? (int)PizzaRules.Buy.Oven2 : k == 2 ? (int)PizzaRules.Buy.Oven3 : -9) ? 1 + .18f * Mathf.Sin(unlockT * 9) * unlockT : 1; Put("oven", P(x, -8.4), o, Vector3.one * born, Color.white); Put("rod", P(x, -8.6, 4.1f), o, new Vector3(.40f, 5, .40f), Copper, K.Metal); Put("rod", P(x, -8.6, 3.2f), o, new Vector3(.47f, .08f, .47f), Brass, K.Metal); Put("rod", P(x, -8.6, 1.80f), o, new Vector3(.62f, .10f, .62f), Brass, K.Metal); if (R.Has(PizzaRules.Buy.Fast)) { Put("rod", P(x + .5, -8.3, 1.55f), Quaternion.Euler(0, 0, 38), new Vector3(.16f, .9f, .16f), Brass, K.Metal); Put("rod", P(x - .5, -8.3, 1.55f), Quaternion.Euler(0, 0, -38), new Vector3(.16f, .9f, .16f), Brass, K.Metal); }
                Put("cube", P(x, -8.08, 1.02f), Quaternion.Euler(24, 0, 0), new Vector3(.76f, .50f, .02f), Color.white, K.Fire, (.8f + ovenHot[k] * .5f) * Flick(T, k * 3.1f), 0, k * 7, false); Fx.Quad(P(x, -7.7, 1.05f), 2.5f, new Color(1, .42f, .10f, .20f * Flick(T, k * 3.1f)), 0, 1); if (Random.value < .02f) Fx.Burst(P(x, -7.8, 1), 1, C("#ffb040"), 1.2f, .05f, .8f, 0, .8f, 1, Vector3.up, .6f);
            }
            // copper pans between the ovens, then a clock of brass, more pictures: the shop gets richer
            for (int i = 0; i < 2 + Mathf.Min(6, rich); i++) { float x = i < 4 ? -2.35f + i * .36f + (i > 1 ? 2.3f : 0) : 4.1f + (i - 4) * .34f; float r = .34f - i % 3 * .05f; Put("rod", P(x, -8.92, 2.05f + i % 2 * .12f), Quaternion.Euler(90, 0, 0), new Vector3(r, .07f, r), i % 3 == 2 ? Brass : Copper, K.Metal); Block(x, -8.95, 2.42f, .03f, .40f, .03f, Brass, K.Metal, false); }
            // the counter
            Block(0, -3, .44f, 3.9f, .88f, .82f, Green, K.Wood); for (int i = 0; i < 7; i++) Block(-1.65 + i * .55, -2.57, .46f, .44f, .60f, .03f, rich > 3 ? Green.Mul(1.5f) : Green.Mul(1.2f), K.Wood, false); Block(0, -3, .92f, 4.14f, .08f, 1.02f, Color.white, K.Marble); Put("rod", P(0, -2.42, .30f), Quaternion.Euler(0, 0, 90), new Vector3(.06f, 3.9f, .06f), Brass, K.Metal);
            for (int k = -1; k <= 1; k += 2) { Put("shade", P(k * 1.25, -3.05, 2.55f), rich > 5 ? Brass : C("#8c1c28"), K.Paint); Put("rod", P(k * 1.25, -3.05, 3.4f), o, new Vector3(.025f, 1.5f, .025f), Brass, K.Metal, 0, 0, 0, false); Fx.Quad(P(k * 1.25, -3.05, 2.4f), 1.7f, new Color(1, .75f, .40f, .16f), 0, 1); }
            // wine along the right wall, a bottle or three more with everything bought
            for (int s = 0; s < 3; s++) { Block(5.44, -2.6, .80f + s * .62f, .30f, .05f, 7.6f, Oak, K.Wood); int n = Mathf.Min(22, 5 + rich * 2 + s); for (int i = 0; i < n; i++) if ((i * 7 + s * 3) % 11 != 0) Put("bottle", P(5.44, -6.2 + i * .335, .83f + s * .62f), Quaternion.Euler(0, 90, 0), Vector3.one * 1.12f, GLASS[(i * 5 + s) % 4]); }
            string[] pic = { "#8a4a2a", "#2f5a6a", "#7a2a34", "#4a5a2a" }; for (int i = 0; i < Mathf.Clamp(1 + rich / 2, 1, 4); i++) { Block(5.58, 2.1 + i * 1.25, 1.95f, .05f, .95f, .78f, Brass, K.Metal, false); Block(5.55, 2.1 + i * 1.25, 1.95f, .05f, .80f, .64f, C(pic[i]), K.Paint, false); }
            Put("plant", P(5.05, 6.45), o, Vector3.one * 1.05f, Color.white); if (rich > 0) Put("plant", P(-5.2, 6.45), Quaternion.Euler(0, 70, 0), Vector3.one * 1.1f, Color.white); if (rich > 3) Put("plant", P(5.2, -8.4), Quaternion.Euler(0, 140, 0), Vector3.one * 1.1f, Color.white); if (rich > 6) Put("plant", P(-5.2, -2.6), Quaternion.Euler(0, 200, 0), Vector3.one, Color.white);
            // little lamps on strings from wall to wall, one string more with every few things
            for (int s = 0; s < 1 + Mathf.Min(2, rich / 3); s++) { double z = s == 0 ? 1.6 : s == 1 ? 5.2 : -1.2; Vector3 last = default; for (int i = 0; i <= 14; i++) { float u = i / 14f, y = 3.1f - 1.1f * 4 * u * (1 - u) * .55f; var at = P(-5.6 + 11.2 * u, z + (i % 2 == 0 ? 0 : .02), y); if (i > 0) Gfx.Mesh(art["cube"], Matrix4x4.TRS((at + last) / 2, Quaternion.FromToRotation(Vector3.right, at - last), new Vector3((at - last).magnitude, .018f, .018f)), C("#1a1210"), new Vector4((int)K.Paint, 0, 0, 0), mat, false); if (i > 0 && i < 14) { Put("ball", at + Vector3.down * .09f, o, Vector3.one * .12f, C("#ffe2a8"), K.Paint, 0, .95f, 0, false); Fx.Quad(at + Vector3.down * .09f, .55f, new Color(1, .68f, .30f, .30f * (.85f + .15f * Mathf.Sin(T * 2 + i * 2.1f + s))), 0, 1); } last = at; } }
            // tables
            for (int k = 0; k < 4; k++) if (R.TableOpen(k)) { var at = P(PizzaRules.TABLEX[k], PizzaRules.TABLEZ[k]); float s = PizzaRules.TABLEX[k] > 0 ? 1 : -1; Put("table", at, o, Vector3.one, rich > 7 ? C("#7a1422") : C("#b01c26"), K.Cloth); Put("laid", at, Color.white); Put("chair", at + new Vector3(-.95f * s, 0, 0), Quaternion.Euler(0, 90 * s, 0), Vector3.one * 1.08f, Color.white); Put("chair", at + new Vector3(.95f * s, 0, 0), Quaternion.Euler(0, -90 * s, 0), Vector3.one * 1.08f, Color.white); Fx.Quad(at + new Vector3(0, 1.02f, -.16f), .8f * Flick(T, k * 5), new Color(1, .66f, .26f, .75f), 0, 1); }
            // the sign over the door throws its red light into the rain
            if (sign) { Hud.On("PIZZERIA", P(0, 7.1, 2.45f), Vector3.right, new Vector3(0, .83f, .56f), .62f, C("#ff7a94"), C("#ff2a55")); Fx.Quad(P(0, 7.2, 2.4f), 5, new Color(1, .16f, .34f, .16f), 0, 1); }
        }
        void Stuff(float T, bool drive)
        {
            for (int k = 0; k < 3; k++) if (R.OvenOpen(k)) { var at = P(PizzaRules.OVENX[k], -7.88, .82f); int n = R.ovens[k].stack.Count; Pizzas(at, n); if (n > 0) Steam(at + Vector3.up * n * .1f, 1); }
            for (int i = 0; i < R.counter.Count; i++) Put("pizza", P(-1.5 + i % 5 * .75, -3, .97f + i / 5 * .1f), Quaternion.Euler(0, i * 47, 0), Vector3.one, Color.white); if (R.counter.Count > 0) Steam(P(Random.Range(-1.4f, 1.4f), -3, 1.05f), .5f); if (drive) for (int i = 0; i < R.window.Count; i++) Put("pizza", P(-5.62, -6.2 + i % 2 * .8, .98f + i / 2 * .095f), Quaternion.Euler(0, i * 47, 0), Vector3.one * .82f, Color.white);
            for (int q = 0; q < 6; q++) { var p = R.piles[q]; if (p.amt <= 0) continue; int n = Mathf.Clamp(Mathf.CeilToInt(p.amt / 3f), 1, 30); for (int i = 0; i < n; i++) Put("notes", P(p.x - .19 + i % 2 * .38, p.z - .24 + i / 2 % 3 * .24, .02f + i / 6 * .095f), Quaternion.Euler(0, i * 31 % 17 - 8, 0), new Vector3(1.6f, 1.9f, 1.7f), new Color(1.35f, 2.1f, .6f), K.Paint, 1.1f); Fx.Flat(P(p.x, p.z, .03f), Vector3.up, 2.0f + .16f * Mathf.Sin(T * 4), new Color(1, .82f, .35f, .55f), 0, 1); }
            // where the hands go, until the first guests have been served
            if ((R.served < 3 || R.next == 0 && R.piles[0].amt > 0) && !R.over && !preview) { bool full = R.me.stack.Count > 0; var at = !full && R.piles[0].amt > 0 ? P(R.piles[0].x, R.piles[0].z, .04f) : full ? P(PizzaRules.PADX, PizzaRules.PADZ, .04f) : P(PizzaRules.OVENX[0], PizzaRules.PICKUPZ, .04f); float f = Mathf.Repeat(T, 1.1f) / 1.1f; Fx.Flat(at, Vector3.up, 1 + f * 1.3f, new Color(1, .8f, .4f, .8f * (1 - f)), 2, 1); }
        }
        void People()
        {
            var me = P(R.me.x, R.me.z); bool has = R.me.stack.Count > 0; Person(-1, me, "chef", "head0", C("#b3202c"), C("#23252e"), has); Put("toque", me + Vector3.up * (Mathf.Abs(Mathf.Cos(step[-1])) * .035f - .035f), Quaternion.Euler(0, turn[-1], 0), Vector3.one * 1.12f, Color.white); if (has) { var q = Quaternion.Euler(0, turn[-1], 0); Pizzas(me + q * new Vector3(0, 1.06f, .50f), R.me.stack.Count, goes ? .004f : 0); Put("rod", me + q * new Vector3(0, 1.04f, .50f), q, new Vector3(.86f, .02f, .86f), C("#cfd4dc"), K.Metal); }
            if (R.Has(PizzaRules.Buy.Helper)) { var h = P(R.helper.x, R.helper.z); bool f = R.helper.stack.Count > 0; Person(-2, h, "chef", "head1", C("#26463a"), C("#23252e"), f); if (f) Pizzas(h + Quaternion.Euler(0, turn[-2], 0) * new Vector3(0, 1.06f, .50f), R.helper.stack.Count); }
            if (R.Has(PizzaRules.Buy.Cashier)) { turn[-3] = 180; Person(-3, P(1.3, -3.9), "coat", "head3", C("#6a1a30"), C("#1d1f2c"), true); }
            foreach (var c in R.cust)
            {
                bool eats = c.state == PizzaRules.Is.Eat; var at = P(c.x, c.z); Person(c.id, at, c.look % 2 == 0 ? "coat" : "dress", "head" + c.look, COAT[(c.look + c.id / 4) % 4], C("#241c22"), c.got.Count > 0 && !eats, eats, C("#2a2228")); var hd = Quaternion.Euler(0, turn.TryGetValue(c.id, out float y) ? y : 0, 0); if (c.got.Count > 0) Pizzas(at + (eats ? new Vector3(c.x > 0 ? .61f : -.61f, .80f, 0) : hd * new Vector3(0, 1.06f, .46f)), eats ? 1 : c.got.Count);
                if (c.state != PizzaRules.Is.Queue) continue; int left = c.want - c.got.Count; var col = c.mood > .5 ? Cream : c.mood > .25 ? Gold : Red; float beat = c.mood < .25 ? 1 + .12f * Mathf.Sin(T * 14) : 1; Hud.World("×" + left, at + new Vector3(.20f, 2.42f, 0), .52f * beat, col, Wine); Put("pizza", at + new Vector3(-.24f, 2.38f, 0), Quaternion.Euler(-34, 0, 0), Vector3.one * .56f * beat, Color.white, K.Paint, 0, 0, 0, false);
            }
            foreach (var c in R.cars) { var at = P(PizzaRules.LANEX, c.z, -.1f); Put("car" + c.look, at, Quaternion.identity, new Vector3(1, 1.05f, 1), CAR[c.look]); for (int k = -1; k <= 1; k += 2) { Fx.Flat(at + new Vector3(k * .40f, .05f, 2.5f), Vector3.up, 2.3f, new Color(1, .92f, .70f, .30f), 0, 1); Fx.Flat(at + new Vector3(k * .40f, .05f, -1.9f), Vector3.up, 1.3f, new Color(1, .10f, .05f, .5f), 0, 1); } if (!c.leaving && c.z < 8) { int left = c.want - c.got.Count; double m = 1 - c.wait / PizzaRules.CAR_PATIENCE; Hud.World("×" + left, at + new Vector3(.55f, 1.75f, 0), .56f, m > .5 ? Cream : m > .25 ? Gold : Red, Wine); } }
        }
        float T => Real;
        void Slate()
        {
            var u = R.Next; double ux = u.x - (u.id == PizzaRules.Buy.Tray ? .45 : 0); /* clear of the lamp over the counter */ bool can = R.cash >= u.cost - R.paid; Gfx.Mesh(quad, Matrix4x4.TRS(P(ux, u.z, .015f), Quaternion.identity, new Vector3(1.84f, 1, 1.34f)), Color.white, new Vector4((int)K.Slate, padShown, 0, 0), mat, false); string n = u.name.ToUpperInvariant(); float s = Mathf.Min(.34f, 1.62f / Hud.Width(n, 1)); Hud.Under(n, P(ux, u.z - .28, .04f), Vector3.right, Vector3.forward, s, Cream, Ink); Hud.Under("$" + (u.cost - R.paid), P(ux, u.z + .22, .04f), Vector3.right, Vector3.forward, .54f, Cream, Ink);
            if (can) Fx.Flat(P(u.x, u.z, .04f), Vector3.up, 2.9f + .2f * Mathf.Sin(T * 5), new Color(1, .7f, .25f, .22f), 0, 1);
        }
        void Rain(float T)
        {
            for (int i = 0; i < 34; i++) { float a = Mathf.Repeat(i * .618f, 1), b = Mathf.Repeat(i * .3819f + .2f, 1), f = Mathf.Repeat(T * (1.5f + .5f * a) + i * .37f, 1); var at = i % 4 == 0 ? P(-5 + 11 * a, 8 + 4 * b, 5 * (1 - f)) : P(-6.4 - 3.4 * a, -13 + 24 * b, 5 * (1 - f)); Fx.Line(at, at + new Vector3(.05f, .55f, 0), .022f, new Color(.65f, .78f, 1, .30f), 0, 1); }
        }
        void Words()
        {
            float y = Hud.Top + 26; Hud.Text("$" + Mathf.RoundToInt(cashShown), 18, y, 34 * (1 + .14f * cashKick), Gold, Wine, 0); string s = R.served + "/" + R.goal; Hud.Text(s, 394, y, 34 * (1 + .14f * servedKick), R.served >= R.goal ? C("#b8f0a0") : Cream, Wine, 1); Hud.Text("SERVED", 394, y + 31, 12, C("#e8c79a"), Wine, 1);
            Hud.Text("DAY " + R.day, 206, y - 8, 20, Cream, Wine); float k = Mathf.Clamp01((float)(R.t / PizzaRules.DAY_LEN)); Hud.Box(206, y + 12, 132, 9, 4.5f, C("#1a0c12"), Wine); if (k > .02f) Hud.Box(206 - 66 + 66 * k, y + 12, 132 * k, 9, 4.5f, k > .85f ? Red : Gold, Color.clear);
            if (R.Next != null && !R.over) Hud.Text("NEXT: " + R.Next.name.ToUpperInvariant() + " $" + (R.Next.cost - R.paid), 206, y + 33, 14, C("#e8c79a"), Wine);
            if (stick && moved && !Bot) { var a = OnGlass(hub); float u = 3.464f / Hud.H; /* one pixel of the picture, three units before the camera */ Fx.Quad(a, STICK / .855f * u, new Color(1, .86f, .6f, .30f), 2, 1); Fx.Quad(OnGlass(knob), 32 * u, new Color(1, .86f, .6f, .5f), 0, 1); }
            if ((!walked || R.t < 3) && !preview && !R.over && R.served == 0) Hud.Text("DRAG TO WALK: OVEN, THEN COUNTER", 206, Hud.H - 54, 17, Cream, Wine);
        }
        Vector3 OnGlass(Vector2 up) { var r = cam.ViewportPointToRay(new Vector3(up.x / 412, up.y / Hud.H, 0)); return r.origin + r.direction * 3; }

        // ------------------------------------------------------------------ every sound of the game, one list: each can be swapped for a file
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0, c = 0, d = 0; float Hiss(float k) { a += (Synth.Noise() - a) * k; b += (a - b) * .06f; return a - b; } float China(float t, float hz) => t < 0 ? 0 : (Synth.Sin(t, hz) * Mathf.Exp(-t * 14) + .6f * Synth.Sin(t, hz * 1.59f) * Mathf.Exp(-t * 20) + .4f * Synth.Sin(t, hz * 2.83f) * Mathf.Exp(-t * 34)) * Mathf.Min(1, t * 1500);
            float Till(float t, float hz) => t < 0 ? 0 : (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2.76f) * Mathf.Exp(-t * 6) + .25f * Synth.Sin(t, hz * 5.4f) * Mathf.Exp(-t * 14)) * Mathf.Exp(-t * 5) * Mathf.Min(1, t * 1200); float Knock(float t, float hz) => t < 0 ? 0 : Synth.Slide(t, hz * 1.7f, hz, 60) * Mathf.Exp(-t * 26) * Mathf.Min(1, t * 700);
            // a plucked string of six tones, each dying away faster than the one below: made once per pitch into a table, tone by tone as a swinging and slowing pendulum (two products a sample in place of a sine and a power)
            var strings = new Dictionary<(float, float), float[]>(); float[] Strung(float hz, float k)
            {
                if (strings.TryGetValue((hz, k), out var o)) return o; o = new float[(int)(Mathf.Min(2.6f, 2.3f / k) * Synth.RATE)]; for (int h = 1; h < 7; h++) { double w = 6.283185307179586 * hz * h * (1 + .0003 * h * h) / Synth.RATE, r = System.Math.Exp(-(2.2 + h * 1.9) * k / Synth.RATE), c1 = 2 * r * System.Math.Cos(w), c2 = -r * r, y1 = 0, y2 = -System.Math.Sin(w) / r; float vol = .5f / (h * .9f); for (int i = 0; i < o.Length; i++) { o[i] += (float)y1 * vol; double y = c1 * y1 + c2 * y2; y2 = y1; y1 = y; if (i % 1600 == 0 && System.Math.Exp(-(2.2 + h * 1.9) * k * i / Synth.RATE) < 1e-4) break; } }
                for (int i = 0; i < Synth.RATE / 800; i++) o[i] *= i * 800f / Synth.RATE; return strings[(hz, k)] = o;
            }
            float Pull(float[] o, float t) { int i = (int)(t * Synth.RATE + .5f); return t >= 0 && i < o.Length ? o[i] : 0; } float strHz = 0, strK = 0; float[] str = null; float String(float t, float hz, float k) { if (t < 0) return 0; if (hz != strHz || k != strK) { str = Strung(hz, k); strHz = hz; strK = k; } return Pull(str, t); }
            s.Sfx((int)Sfx.Take, .22f, t => Hiss(.45f) * Mathf.Exp(-t * 20) * .9f + Knock(t, 190) * .45f + China(t - .02f, 1480) * .12f);            // off the oven's stone onto the peel
            s.Sfx((int)Sfx.Drop, .28f, t => Knock(t, 145) * .6f + China(t - .01f, 1180) * .28f + Hiss(.3f) * Mathf.Exp(-t * 30) * .4f);              // onto marble
            s.Sfx((int)Sfx.Pop, .2f, t => Knock(t, 320) * .5f);
            s.Sfx((int)Sfx.Coin, .7f, t => Till(t, 2093) * .22f + Till(t - .07f, 2794) * .24f + Hiss(.8f) * Mathf.Exp(-t * 40) * .3f);                // coins in the till
            s.Sfx((int)Sfx.Pay, .10f, t => Hiss(.7f) * Mathf.Exp(-t * 55) * .9f + Till(t, 1568) * .10f);                                               // notes counted down
            int[] up = { 67, 71, 74, 79, 83 }, night = { 55, 62, 67, 71, 74, 79 }; var hi = new float[5][]; var lo = new float[5][]; var end = new float[6][];
            s.Sfx((int)Sfx.Cheer, 2.2f, t => { float o = 0; for (int i = 0; i < 5; i++) o += Pull(hi[i] ??= Strung(Synth.Hz(up[i]), .6f), t - i * .07f) + Pull(lo[i] ??= Strung(Synth.Hz(up[i] - 12), .5f), t - .5f - i * .012f) * .8f; return o * .36f + Till(t - .42f, 1568) * .15f; });
            s.Sfx((int)Sfx.Fail, .6f, t => (String(t, 185, .9f) + String(t - .16f, 147, .8f)) * .55f);
            s.Sfx((int)Sfx.Car, 1.5f, t => { float e = Mathf.Sin(Mathf.Clamp01(t / 1.5f) * Mathf.PI); c += (Synth.Noise() - c) * (.05f + .14f * e); d += (c - d) * .02f; return (c - d) * e * 1.7f + Synth.Sin(t, 62 - 9 * t) * e * .14f; }); // tyres on a wet street
            s.Sfx((int)Sfx.Bell, 1.1f, t => Till(t, 1760) * .3f + Till(t - .16f, 1397) * .3f); s.Sfx((int)Sfx.Plate, .5f, t => China(t, 1660) * .30f + China(t - .06f, 2210) * .22f + China(t - .17f, 1910) * .08f);
            s.Sfx((int)Sfx.Bake, .6f, t => Hiss(.5f) * Mathf.Sin(Mathf.Clamp01(t / .6f) * Mathf.PI) * .8f);
            s.Sfx((int)Sfx.Over, 3, t => { float o = 0; for (int i = 0; i < 6; i++) o += Pull(end[i] ??= Strung(Synth.Hz(night[i]), .45f), t - .5f - i * .10f); return o * .42f + (Till(t, 1047) + Till(t - .26f, 1047)) * .16f; });
            // three that go on and on; each fades into its own beginning
            IEnumerable<float[]> Round(float secs, System.Func<float, float> f) { int n = (int)(secs * Synth.RATE), x = n / 8; var o = new float[n]; for (int i = 0; i < n + x; i++) { float v = Mathf.Clamp(f(i / (float)Synth.RATE), -1, 1); if (i < x) o[i] = v * Mathf.Sqrt(i / (float)x); else if (i < n) o[i] = v; else o[i - n] += v * Mathf.Sqrt(1 - (i - n) / (float)x); if (i % 500 == 499 && Synth.Late) yield return null; } yield return o; }
            float crack = 0, low = 0, low2 = 0; s.Loop((int)Sfx.Fire, Round(3.2f, t => { if (Synth.Noise() > .99965f) crack = .5f + .5f * Mathf.Abs(Synth.Noise()); crack *= .985f; float n = Synth.Noise(); low += (n - low) * .035f; low2 += (low - low2) * .01f; return (low - low2) * 2.2f * (.8f + .2f * Mathf.Sin(t * 9)) + n * crack * .55f; }));
            float r1 = 0, r2 = 0; s.Loop((int)Sfx.Rain, Round(2.6f, t => { float n = Synth.Noise(); r1 += (n - r1) * .5f; r2 += (r1 - r2) * .12f; return (r1 - r2) * .5f; }));
            // a room full of people: eight throats, each with its own pitch, vowels and pauses; no word can be made out
            // Loudness, pitch and vowel change slowly: they are worked out every 16th sample, with a straight line between.
            float[] ph = new float[8], f1 = new float[8], g1 = new float[8], f2 = new float[8], g2 = new float[8], e0 = new float[8], e1 = new float[8], h0 = new float[8], h1 = new float[8], w1 = new float[8], w2 = new float[8];
            float Loud(int k, float t) { float talk = Mathf.Clamp01(Mathf.PerlinNoise(t * .9f, k * 9.1f) * 3 - 1.1f); return talk <= 0 ? 0 : Mathf.Pow(Mathf.Abs(Mathf.Sin((t * (3.1f + .37f * k) + k * 1.7f) * Mathf.PI)), .7f) * talk; } float High(int k, float t) => (k % 2 == 0 ? 112 + k * 7 : 196 + k * 9) * (1 + .10f * (Mathf.PerlinNoise(t * 2.4f, k * 3.3f) - .5f));
            s.Loop((int)Sfx.Voices, Round(6.4f, t =>
            {
                float o = 0; int i = (int)(t * Synth.RATE + .5f), q = i % 16; for (int k = 0; k < 8; k++)
                {
                    if (q == 0) { float then = (i + 16) / (float)Synth.RATE; e0[k] = i == 0 ? Loud(k, 0) : e1[k]; e1[k] = Loud(k, then); h0[k] = i == 0 ? High(k, 0) : h1[k]; h1[k] = High(k, then); float v = Mathf.PerlinNoise(Mathf.Floor(t * (3.1f + .37f * k) + k * 1.7f) * .73f, k * 5.7f); w1[k] = 6.283f * Mathf.Lerp(330, 760, v) / Synth.RATE; w2[k] = 6.283f * Mathf.Lerp(1900, 950, v) / Synth.RATE; }
                    float u = q / 16f, env = e0[k] + (e1[k] - e0[k]) * u; if (env < .01f) continue; ph[k] += (h0[k] + (h1[k] - h0[k]) * u) / Synth.RATE; if (ph[k] >= 1) ph[k] -= 1; float src = ph[k] * 2 - 1;
                    g1[k] += w1[k] * (src - f1[k] - .16f * g1[k]); f1[k] += w1[k] * g1[k]; g2[k] += w2[k] * (src - f2[k] - .12f * g2[k]); f2[k] += w2[k] * g2[k]; o += (g1[k] * .8f + g2[k] * .35f) * env;
                }
                return o * .10f;
            }));
            // a slow waltz: a mandolin that trembles on the long notes, a guitar under it, sixteen bars in G
            Song.Voice mand = (t, hz, len) => { float o = 0; int n = Mathf.Max(1, Mathf.RoundToInt(len / .105f)); for (int i = Mathf.Max(0, (int)(t / .105f) - 4); i < n && i * .105f <= t; i++) o += String(t - i * .105f, hz, 1.6f) * (i == 0 ? 1 : .62f); return o; }, gui = (t, hz, len) => String(t, hz, .75f); var m = new Song { bpm = 138, bars = 12, gain = .60f };
            int[] bass = { 43, 43, 48, 43, 50, 50, 43, 43, 48, 48, 43, 40, 45, 50, 43, 43 }; string[] ch = { "gbd", "gbd", "gce", "gbd", "fac", "fac", "gbd", "gbd", "gce", "gce", "gbd", "gbe", "gac", "fac", "gbd", "gbd" }; int Nt(char q) => q switch { 'c' => 60, 'd' => 62, 'e' => 64, 'f' => 66, 'g' => 67, 'a' => 69, 'b' => 71, _ => 67 };
            for (int q = 0; q < 16; q++) { m.Add(gui, q * 3, 1.2f, bass[q], .42f, .8f); for (int k = 1; k < 3; k++) foreach (char n in ch[q]) m.Add(gui, q * 3 + k, .5f, Nt(n) - (Nt(n) > 66 ? 12 : 0), .11f, .4f); }
            (float at, float len, int n)[] air = { (0, 2, 71), (2, 1, 74), (3, 2, 79), (5, 1, 78), (6, 1, 76), (7, 1, 79), (8, 1, 76), (9, 3, 74), (12, 2, 72), (14, 1, 69), (15, 2, 78), (17, 1, 76), (18, 2, 74), (20, 1, 71), (21, 3, 67), (24, 2, 76), (26, 1, 79), (27, 2, 84), (29, 1, 83), (30, 1, 81), (31, 1, 79), (32, 1, 78), (33, 3, 79), (36, 1, 76), (37, 1, 74), (38, 1, 72), (39, 2, 78), (41, 1, 69), (42, 5, 67) }; foreach (var n in air) m.Add(mand, n.at, n.len * .95f, n.n, .20f, .5f); s.Music(Snd.MUSIC, m); Snd.musicVol = .34f;
        }
    }
}
