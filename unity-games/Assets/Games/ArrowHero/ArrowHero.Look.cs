using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Everything is thread: the floor and walls are woven row by row on a loom, the creatures are padded cloth sewn on with cream stitches, the hero is gold thread, an arrow pulls a thread, a beaten enemy comes undone into loose yarn.
    /// Flat quads seen straight from the front, all in Shaders/ArrowHero.shader; the ground's z is the picture's -y. _Fx.x says what a quad is (M).
    /// </summary>
    public sealed partial class ArrowHero
    {
        enum M { Hero, Slime, Mage, Blob, Blobling, Bat, Golem, King, Orb, Block, Pool, Ring, Thread, Gate, Bow, Arrow, Bar, Hoop, Knob, Card, Cloth, Veil, Icon }
        enum Sfx { Music, Pluck, Hit, Undo, Tear, Take, Tell, Cast, Slam, Hurt, Clear, Room, Boss, Fall, Won, Burn, Roll }
        static Color C(string h) => Gfx.Hex(h); static readonly Color Cream = C("#f6e9c8"), Gold = C("#ffc53a"), Ink = C("#24131c"), Red = C("#e8362c"), Hem = C("#2a1220");
        static readonly Color[] Yarn = { C("#ffc53a"), C("#ff7488"), C("#8a63ee"), C("#ff8a2c"), C("#ffb04a"), C("#6a4696"), C("#a9b0bd"), C("#e2283a") };
        sealed class Strand { public readonly Vector2[] p = new Vector2[9], v = new Vector2[9]; public Color c; public float life, w; }
        sealed class Trail { public readonly List<Vector2> p = new(); public float gone; public ArrowRules.Arrow a; }
        readonly List<Strand> strands = new(); readonly List<Trail> trails = new(); readonly Dictionary<int, float> flash = new(); readonly List<int> keys = new();
        Mesh sheet; Material cloth, under, folk, over_; float gateT, enterT, hurtT, shotT, hitX, hitY, hitT, wide, midY, hpShown, bossShown, walk; bool bossOn; double bossMax;
        static Vector3 P(double x, double z, float up = 0) => new((float)x, up - (float)z, 0);

        protected override void Build()
        {
            sheet = new Mesh { name = "sheet", vertices = new Vector3[] { new(-.5f, -.5f), new(.5f, -.5f), new(.5f, .5f), new(-.5f, .5f) }, triangles = new[] { 0, 2, 1, 0, 3, 2 } }; sheet.RecalculateBounds(); cloth = new Material(art.extra) { renderQueue = 2895 }; cloth.EnableKeyword("CLOTH"); under = new Material(art.extra) { renderQueue = 2900 }; folk = new Material(art.extra) { renderQueue = 2905 }; folk.EnableKeyword("FOLK"); over_ = new Material(art.extra) { renderQueue = 2910 };
        }
        void LookBegin() { strands.Clear(); trails.Clear(); flash.Clear(); keys.Clear(); order.Clear(); gateT = enterT = hurtT = shotT = hitT = walk = 0; hitX = hitY = 0; hpShown = 1; bossShown = 1; bossOn = false; bossMax = 1; Eye(); }
        void LookTurn() { strands.Clear(); trails.Clear(); flash.Clear(); keys.Clear(); order.Clear(); gateT = hurtT = shotT = hitT = walk = 0; bossOn = false; }
        /// <summary>How far the cloth is rolled up while the chapter changes, 0 to 1.</summary>
        float Rolled => turnT <= 0 ? 0 : Ease.S(turnT > TURN / 2 ? (TURN - turnT) / (TURN / 2) : turnT / (TURN / 2));
        /// <summary>The whole room always fits below the app's own bar and two lines of words: 9.3 across on a phone, more on a short or wide screen.</summary>
        void Eye()
        {
            Rig.hfov = 24; float head = Hud.Top + 62, room = Hud.H - head; wide = Mathf.Max(9.3f, 14.3f * 412 / room); float px = wide / 412, high = Hud.H * px; midY = 9 + (head + Mathf.Max(0, room - 14.3f / px) * .3f) * px - high / 2; Rig.pos = new Vector3(0, midY, -wide / (2 * Mathf.Tan(12 * Mathf.Deg2Rad))); Rig.rot = Quaternion.identity;
        }

        // ------------------------------------------------------------------ what happens is seen and heard
        void React()
        {
            foreach (var e in R.events)
            {
                var at = P(e.x, e.z); switch (e.e)
                {
                    case ArrowRules.Ev.Room: walking = false; /* a tap on the gate leads through it, not on into the next room's enemies */ gateT = 0; enterT = 1; trails.Clear(); if (e.n == 1) { if (turnT > 0) Hud.Clear(); else enterT = 1; float y = Hud.H / 2 + (midY - .6f) * 412 / wide; /* on the free floor between the enemies and the hero */ Hud.PopHud("CHAPTER " + (R.ci + 1) + " OF 3", 206, y, 34, Gold, Ink, 1.7f); Hud.PopHud(R.C.name.ToUpperInvariant(), 206, y + 40, 24, Cream, Ink, 1.7f); if (R.ci > 0 && keep <= 0) Hud.PopHud("SKILLS START ANEW, HEALTH IS FULL", 206, y + 70, 17, C("#a8f59a"), Ink, 2.6f); Snd.Play((int)Sfx.Room, .7f); break; } Hud.PopHud(e.big ? "BOSS ROOM" : "ROOM " + e.n, 206, Hud.H * .47f, 46, e.big ? C("#ff7a5a") : Cream, Ink, 1.2f); Snd.Play((int)(e.big ? Sfx.Boss : Sfx.Room), .7f); if (e.big) Rig.Shake(.3f); else bossOn = false; break;
                    case ArrowRules.Ev.Boss: bossOn = true; bossMax = R.boss.maxHp; bossShown = 1; break;
                    case ArrowRules.Ev.Shoot: shotT = 1; Snd.Play((int)Sfx.Pluck, .5f, Snd.Step5(R.shots % 5) * .75f); break;
                    case ArrowRules.Ev.Hit: flash[e.id] = 1; Hud.PopWorld(((int)e.d).ToString(), at + Vector3.up * .75f, .50f, e.big ? C("#ffb03a") : Color.white, Ink, .55f, .8f); Snd.Play((int)Sfx.Hit, .5f); Tug(at, .5f); break;
                    case ArrowRules.Ev.Burn: Fx.Burst(at, 4, C("#ff7a1a"), 1, .14f, .4f, 0, -3); Snd.Play((int)Sfx.Burn, .25f, 1, .2f); break;
                    case ArrowRules.Ev.Kill: if (e.kind == ArrowRules.Kind.Slime && R.room == ArrowRules.ROOMS) helpers++; Undo(at, Yarn[1 + (int)e.kind], e.big ? 16 : 6, e.big ? 1.9f : 1); Tug(at, e.big ? 1.6f : 1); Snd.Play((int)(e.big ? Sfx.Tear : Sfx.Undo), e.big ? .9f : .6f); if (e.big) { Rig.Shake(.6f); slowT = 1; } break;
                    case ArrowRules.Ev.Tell: flash[e.id] = e.big ? 3 : 2; Snd.Play((int)Sfx.Tell, e.big ? .6f : .35f, e.big ? .7f : 1); break;
                    case ArrowRules.Ev.Cast: Snd.Play((int)Sfx.Cast, .4f); break;
                    case ArrowRules.Ev.Slam: Rig.Shake(.35f); Tug(at, 1.6f); Snd.Play((int)Sfx.Slam, .6f); break;
                    case ArrowRules.Ev.Summon: Hud.PopWorld("RISE!", at + Vector3.up * 1.8f, .7f, C("#ff7a5a"), Ink); break;
                    case ArrowRules.Ev.Bounce: Fx.Ring(at, C("#8af4ff"), .2f, .8f, .25f); break;
                    case ArrowRules.Ev.Thunk: Tug(at, .3f); break;
                    case ArrowRules.Ev.Hurt: hurtT = 1; Rig.Shake(.4f); Hud.PopWorld("-" + (int)e.d, at + Vector3.up * 1.2f, .66f, C("#ff6a5a"), Ink); Snd.Play((int)Sfx.Hurt, .8f); break;
                    case ArrowRules.Ev.Cleared: Hud.PopHud(e.n % 5 == 0 ? "BOSS DOWN!" : "CLEAR!", 206, Hud.H * .45f, 54, Gold, Ink, 1.2f); Snd.Play((int)Sfx.Clear, .8f); for (int i = 0; i < 5; i++) Undo(new Vector3(-3 + i * 1.5f, 5 - i % 2 * 1.6f, 0), new[] { Gold, C("#7ce07a"), C("#5ab4ff") }[i % 3], 2, 1.2f); break;
                    case ArrowRules.Ev.Pick: Hud.Clear(); stick = false; press = -1; LetGo(); break;
                    case ArrowRules.Ev.Skill: Hud.PopWorld(ArrowRules.Names[e.n].ToUpperInvariant() + "!", at + Vector3.up * 1.5f, .62f, C("#8af4ff"), Ink, 1.2f); Hud.PopHud("GO THROUGH THE GATE", 206, Hud.H - Seen(new Vector3(0, 6.9f, 0)).y < 0 ? 200 : Seen(new Vector3(0, 6.9f, 0)).y, 23, C("#a8f59a"), Ink, 2.2f, 6); break;
                    case ArrowRules.Ev.Dead: slowT = .4f; Undo(at, Gold, 9, 1.3f); Rig.Shake(.6f); Hud.PopHud("FALLEN IN CHAPTER " + (R.ci + 1) + ", ROOM " + R.room, 206, Hud.H * .42f, 27, C("#ff7a5a"), Ink, 2.6f, 8); Hud.PopHud("STAND STILL TO SHOOT, MOVE TO DODGE", 206, Hud.H * .42f + 40, 17, Cream, Ink, 2.6f, 8); Snd.Play((int)Sfx.Fall, .9f); break;
                    case ArrowRules.Ev.Won: Hud.Clear(); if (R.ci < 2) { Hud.PopHud("CHAPTER " + (R.ci + 1) + " CLEAR!", 206, Hud.H * .45f, 42, Gold, Ink, .95f); Snd.Play((int)Sfx.Won, .7f); Snd.Play((int)Sfx.Roll, .8f); break; } Hud.PopHud("ALL 3 CHAPTERS CLEAR!", 206, Hud.H * .42f, 36, Gold, Ink, 2.6f, 8); Hud.PopHud(Beaten + " ENEMIES, " + Mathf.RoundToInt((float)(R.hero.hp / R.hero.maxHp * 100)) + "% HP LEFT", 206, Hud.H * .42f + 42, 20, Cream, Ink, 2.6f, 8); Snd.Play((int)Sfx.Won, .9f); break;
                }
            }
            R.events.Clear();
        }
        /// <summary>The cloth gives a little where something strikes it.</summary>
        void Tug(Vector3 at, float k) { if (k < hitT * .6f) return; hitX = at.x; hitY = at.y; hitT = k; }
        void Undo(Vector3 at, Color c, int n, float k)
        {
            for (int i = 0; i < n && strands.Count < 26; i++)
            {
                var s = new Strand { c = c * Random.Range(.85f, 1.08f), life = Random.Range(.9f, 1.3f), w = .085f * Mathf.Lerp(1, k, .3f) }; s.c.a = 1; float a = Random.value * 6.28f, turn = Random.Range(-1f, 1f) > 0 ? .9f : -.9f; Vector2 p = (Vector2)at, d = new(Mathf.Cos(a), Mathf.Sin(a));
                for (int j = 0; j < 9; j++) { s.p[j] = p + new Vector2(Mathf.Cos(a + j * turn), Mathf.Sin(a + j * turn)) * .22f * k; s.v[j] = d * (2.2f + j * .28f) * k + Random.insideUnitCircle * 1.2f + Vector2.up * 1.4f; } strands.Add(s);
            }
        }
        void Lively(float dt)
        {
            Eye(); gateT = Mathf.MoveTowards(gateT, R.doorOpen ? 1 : 0, dt / .6f); enterT = Mathf.Max(0, enterT - dt * 2.4f); hurtT = Mathf.Max(0, hurtT - dt * 4); shotT = Mathf.Max(0, shotT - dt * 4.5f); hitT = Mathf.Max(0, hitT - dt * 2.6f); if (R.hero.moving) walk += dt * 9; else walk = 0;
            hpShown = Mathf.MoveTowards(hpShown, (float)(R.hero.hp / R.hero.maxHp), dt * 1.5f); if (R.boss != null) bossShown = Mathf.MoveTowards(bossShown, Mathf.Max(0, (float)(R.boss.hp / bossMax)), dt * 1.5f); else if (bossOn) { bossShown = Mathf.MoveTowards(bossShown, 0, dt * 2); if (bossShown <= 0) bossOn = false; }
            keys.Clear(); keys.AddRange(flash.Keys); foreach (int k in keys) { float f = flash[k] - dt * 5; if (f <= 0) flash.Remove(k); else flash[k] = f; }
            for (int i = strands.Count - 1; i >= 0; i--)
            {
                var s = strands[i]; if ((s.life -= dt) <= 0) { strands.RemoveAt(i); continue; } for (int j = 0; j < 9; j++) { s.v[j] += Vector2.down * (7 * dt); s.v[j] *= 1 - 1.8f * dt; s.p[j] += s.v[j] * dt; }
                for (int go = 0; go < 2; go++) for (int j = 1; j < 9; j++) { var e = s.p[j] - s.p[j - 1]; float l = e.magnitude, x = (l - .20f) * .5f; if (l > 1e-4f) { e *= x / l; s.p[j - 1] += e; s.p[j] -= e; } }
            }
            // every arrow pulls its thread from where it was shot, over each turn it makes
            foreach (var a in R.arrows) { Trail t = null; foreach (var q in trails) if (q.a == a) t = q; if (t == null) { t = new Trail { a = a }; t.p.Add(new Vector2((float)R.hero.x, .1f - (float)R.hero.z)); t.p.Add(new Vector2((float)a.x, -(float)a.z)); trails.Add(t); } var now = new Vector2((float)a.x, -(float)a.z); var last = t.p[^1] - t.p[^2]; var add = now - t.p[^1]; if (add.sqrMagnitude > 1e-4f && last.sqrMagnitude > 1e-4f && Vector2.Dot(add.normalized, last.normalized) < .98f && t.p.Count < 5) t.p.Add(now); else t.p[^1] = now; }
            for (int i = trails.Count - 1; i >= 0; i--) { var t = trails[i]; if (R.arrows.Contains(t.a)) continue; t.gone += dt * 5; if (t.gone >= 1) trails.RemoveAt(i); }
        }

        // ------------------------------------------------------------------ the picture
        void Put(Material m, Vector3 at, float turn, float w, float h, Color c, M what, float a = 0, float b = 0, float d = 0) => Gfx.Mesh(sheet, Matrix4x4.TRS(at, Quaternion.Euler(0, 0, turn), new Vector3(w, h, 1)), c, new Vector4((int)what, a, b, d), m, false);
        void Line(Vector2 a, Vector2 b, float w, Color c, Material m = null) { var e = b - a; float l = e.magnitude; if (l > .01f) Put(m ? m : over_, (a + b) / 2, Mathf.Atan2(e.y, e.x) * 57.29578f, l + w * .6f, w * 1.5f, c, M.Thread, l + w * .6f, w); }
        Rect CardRect(int i) { float y0 = Mathf.Max(Hud.H * .5f - 40, Hud.Top + 156), gap = Hud.H < 640 ? 9 : 14, h = Mathf.Min(92, (Hud.H - 14 - y0 - 2 * gap) / 3); return new Rect(20, y0 + i * (h + gap), 326, h); /* the app's Skip tab hangs at the right edge, 52 wide */ }
        /// <summary>Which card is at a place of the picture (y from the top), or -1.</summary>
        int CardAt(Vector2 seen) { if (R.choices != null && pickT > .15f) for (int i = 0; i < R.choices.Length; i++) if (CardRect(i).Contains(seen)) return i; return -1; }
        Vector3 At(float x, float y) => OnPlane(new Vector2(x, y));

        protected override void Draw()
        {
            Eye(); var h = R.hero; float high = wide / (412 / Hud.H); int ci = R.ci; Color[] fl = ci == 0 ? new[] { C("#648f45"), C("#58833f"), C("#2b2146"), C("#d9b45c") } : ci == 1 ? new[] { C("#74302a"), C("#5e2524"), C("#17100f"), C("#ff8a2c") } : new[] { C("#c9cfe0"), C("#b8c1d8"), C("#4a5684"), C("#f4f6ff") };
            Shader.SetGlobalVector("_AhAt", new Vector4(Real, midY, wide / 2, high / 2)); Shader.SetGlobalVector("_AhHit", new Vector4(hitX, hitY, hitT, ci)); Shader.SetGlobalFloat("_AhRoom", R.room); float up = Rolled; Shader.SetGlobalVector("_AhRoll", new Vector4(Mathf.Lerp(-5.3f, 8.75f, up), .16f + .5f * Mathf.Sqrt(up), turnT > 0 ? 1 : 0, 0)); Shader.SetGlobalColor("_AhA", fl[0].linear); Shader.SetGlobalColor("_AhB", fl[1].linear); Shader.SetGlobalColor("_AhW", fl[2].linear); Shader.SetGlobalColor("_AhG", fl[3].linear); cam.backgroundColor = C("#120a0c");
            Put(cloth, new Vector3(0, midY, .2f), 0, Mathf.Max(wide, high * cam.aspect) + 2, high + 2, Color.white, M.Cloth, gateT);
            foreach (var b in R.boxes) Put(under, P(b.x, b.z), 0, (float)b.hx * 2 + 1, (float)b.hz * 2 + 1.1f, ci == 0 ? b.low ? C("#2f86d8") : C("#c9b48c") : ci == 1 ? b.low ? C("#ff6a1c") : C("#8c6a5a") : b.low ? C("#3f9ce0") : C("#7f95c4"), b.low ? M.Pool : M.Block, (float)b.hx, (float)b.hz);
            Put(under, new Vector3(0, 8.7f, 0), 0, 2.6f, 1.5f, C("#e8d3a0"), M.Gate, Ease.S(gateT));
            if (h.target != null) Put(under, P(h.target.x, h.target.z), 0, (float)h.target.r * 3.4f, (float)h.target.r * 3.4f, Red, M.Ring, (float)h.target.r * 1.35f);
            foreach (var t in trails) { var c = Color.Lerp(t.a.fire > 0 ? C("#ff9a2c") : C("#ffe08a"), Color.white, .1f); c.a = 1 - t.gone; float left = 3.2f; for (int i = t.p.Count - 1; i > 0 && left > 0; i--) { var e = t.p[i - 1] - t.p[i]; float l = e.magnitude; if (l < .01f) continue; float take = Mathf.Min(left, l); Line(t.p[i], t.p[i] + e / l * take, .07f, c, under); left -= take; } }
            // the lower one stands in front
            order.Clear(); order.AddRange(R.foes); order.Sort((a, b) => a.z.CompareTo(b.z)); bool done = false; foreach (var f in order) { if (!done && f.z > h.z) { Archer(); done = true; } Foe(f); } if (!done) Archer();
            foreach (var a in R.arrows) Put(over_, P(a.x, a.z), (float)-ArrowRules.Yaw(a.vx, -a.vz), .6f, 1.4f, a.fire > 0 ? C("#ff8a2c") : Cream, M.Arrow, a.fire);
            foreach (var o in R.orbs) Put(over_, P(o.x, o.z), 0, 1, 1, C("#ff3fb4"), M.Orb, .25f, o.id * 1.7f);
            foreach (var s in strands) { var c = s.c; c.a = Mathf.Clamp01(s.life * 3); for (int j = 1; j < 9; j++) Line(s.p[j - 1], s.p[j], s.w, c); }
            Words();
        }
        readonly List<ArrowRules.Foe> order = new();
        void Foe(ArrowRules.Foe f)
        {
            float t = (float)f.t, r = (float)f.r, hop = f.kind is ArrowRules.Kind.Slime or ArrowRules.Kind.Blob or ArrowRules.Kind.Blobling ? Mathf.Abs(Mathf.Sin(t * 5)) * .18f : f.kind == ArrowRules.Kind.Bat ? .22f + Mathf.Sin(t * 6) * .1f : 0; float sq = f.mode is ArrowRules.Mode.Aim or ArrowRules.Mode.Cast or ArrowRules.Mode.Ring ? .82f : f.mode == ArrowRules.Mode.Charge ? 1.15f : 1 + Mathf.Sin(t * 10) * .04f;
            float hot = f.mode is ArrowRules.Mode.Aim or ArrowRules.Mode.Charge or ArrowRules.Mode.Ring or ArrowRules.Mode.Cast ? .55f + .45f * Mathf.Sin(Real * 26) : 0, white = flash.TryGetValue(f.id, out float w) && w <= 1 ? w : 0; var c = Yarn[1 + (int)f.kind]; float look = Mathf.Clamp((float)(R.hero.x - f.x), -1, 1);
            if (f.burn > 0 && Random.value < .15f) Fx.Burst(P(f.x, f.z) + (Vector3)Random.insideUnitCircle * r, 1, C("#ff8a2c"), .6f, .16f, .4f, 0, -2); float k = f.kind == ArrowRules.Kind.Mage ? 1.25f : 1.12f; Put(folk, P(f.x, f.z, hop * .6f), 0, r * k * 4 / Mathf.Sqrt(sq), r * k * 4 * sq, Color.Lerp(c, Color.white, white * .7f), (M)(1 + (int)f.kind), r * k, hot, f.kind == ArrowRules.Kind.Bat ? Mathf.Sin(t * 22) : look);
            if (f.hp < f.maxHp && !f.boss) { var a = P(f.x, f.z, r * k * 1.25f + .28f); Put(over_, a, 0, .95f, .30f, Red, M.Bar, (float)(f.hp / f.maxHp), .36f, .055f); }
        }
        void Archer()
        {
            var h = R.hero; if (R.over && !R.won) return; bool blink = h.inv > 0 && Mathf.FloorToInt((float)R.t * 12) % 2 != 0; float bob = h.moving ? Mathf.Abs(Mathf.Sin(walk)) * .07f : 0, lean = h.moving ? Mathf.Sin(walk) * 5 : 0; var at = P(h.x, h.z, .16f + bob); var c = Color.Lerp(C("#ffb21a"), Red, hurtT * .7f); c.a = blink ? .45f : 1; float f = (float)h.face * Mathf.Deg2Rad; var d = new Vector3(Mathf.Sin(f), -Mathf.Cos(f), 0); bool behind = d.y > .3f;
            void Bow() => Put(folk, at + d * (behind ? .62f : .18f) + Vector3.down * (behind ? 0 : .06f), Mathf.Atan2(-d.x, d.y) * 57.29578f, 1.9f, 1.9f, new Color(1, 1, 1, c.a), M.Bow, h.moving ? 0 : 1 - shotT, h.moving ? 0 : 1); if (behind) Bow(); Put(folk, at, lean, 2.1f, 2.1f, c, M.Hero, .50f, Mathf.Clamp(d.x * 1.4f, -1, 1), h.moving ? walk : 0); if (!behind) Bow();
        }

        // ------------------------------------------------------------------ words are sewn into the hem above the room; skills hang below
        void Words()
        {
            float u = 412 / wide, top = Seen(new Vector3(0, 9, 0)).y, low = Seen(new Vector3(0, -4.6f, 0)).y, y = top - 60; var h = R.hero; Hud.Text("CHAPTER " + (R.ci + 1) + "/3", 16, y - 14, 15, C("#e8cf94"), Hem, 0); string rm = "ROOM " + R.room + "/" + R.rooms; Hud.Text(rm, 16, y + 12, Mathf.Min(23, 166 / Hud.Width(rm, 1)), Cream, Hem, 0);
            float bw = 190; Put(over_, At(300, y + 14), 0, bw / u + .5f, 40 / u, C("#58c94e"), M.Bar, hpShown, bw / u / 2, 9.3f / u); Hud.Text(Mathf.CeilToInt((float)h.hp) + "/" + (int)h.maxHp, 300, y + 14, 17, Color.white, Ink); Put(over_, At(206, y + 14), 0, 33 / u, 33 / u, Red, M.Icon, 5, 13.3f / u, 1);
            if (bossOn) { Put(over_, At(300, y - 15), 0, bw / u + .5f, 27 / u, Red, M.Bar, bossShown, bw / u / 2, 5.8f / u); Hud.Text("BOSS", 300, y - 15, 15, Color.white, Ink); }
            int n = 0; for (int k = 0; k < 8; k++) if (R.skills[k] > 0 && k != 5) n++; float x = 206 - (n - 1) * 24, sy = Mathf.Min(low + 34, Hud.H - 26); for (int k = 0; k < 8; k++) if (R.skills[k] > 0 && k != 5) { Put(over_, At(x, sy), 0, 51 / u, 51 / u, Tone[k], M.Icon, k, 18.6f / u); if (R.skills[k] > 1) Hud.Text(R.skills[k].ToString(), x + 16, sy + 13, 17, Color.white, Ink); x += 48; }
            if (R.room == 1 && R.ci == 0 && n == 0 && !preview && R.state != ArrowRules.State.Pick) Hud.Text("DRAG TO MOVE, LET GO TO SHOOT", 206, sy, 18, C("#e8cf94"), Hem);
            if (!R.over && h.hp <= 25) Put(over_, new Vector3(0, midY, 0), 0, 40, 60, new Color(.55f, .01f, .03f, .62f + .18f * Mathf.Sin(Real * 5)), M.Veil, 1);
            if (stick && R.state != ArrowRules.State.Pick && !Bot) { float px = 1 / u; Put(over_, At(hub.x, Hud.H - hub.y), 0, STICK * 2.5f * px, STICK * 2.5f * px, new Color(1, 1, 1, .62f), M.Hoop, STICK * px); var o = Vector2.ClampMagnitude(knob - hub, STICK); Put(over_, At(hub.x + o.x, Hud.H - hub.y - o.y), 0, 1.6f, 1.6f, new Color(1, 1, 1, .8f), M.Knob, .5f); }
            if (R.state == ArrowRules.State.Pick && R.choices != null)
            {
                float a = Mathf.Clamp01(pickT * 5); Put(over_, new Vector3(0, midY, 0), 0, 40, 60, new Color(.05f, .02f, .04f, .66f * a), M.Veil); var r0 = CardRect(0); Hud.Text("ROOM CLEARED!", 206, r0.y - 74, 40, Gold.A(a), Ink.A(a)); Hud.Text("CHOOSE A SKILL", 206, r0.y - 32, 21, Cream.A(a), Ink.A(a));
                for (int i = 0; i < R.choices.Length; i++) { int k = (int)R.choices[i]; var c = CardRect(i); float drop = (1 - Ease.Back(Mathf.Clamp01(pickT * 4 - i * .25f))) * 60; var m = c.center + Vector2.up * drop; Put(over_, At(m.x, m.y), press == i ? -1.5f : 0, c.width / u + .7f, c.height / u + .7f, press == i ? C("#fff3cf") : C("#efe0b8"), M.Card, c.width / u / 2, c.height / u / 2); Put(over_, At(c.x + 50, m.y), 0, 98 / u, 98 / u, Tone[k], M.Icon, k, Mathf.Min(33, c.height * .37f) / u); Hud.Text(ArrowRules.Names[k].ToUpperInvariant(), c.x + 96, m.y - 13, 25, Ink, Color.clear, 0); string about = ArrowRules.Abouts[k].ToUpperInvariant(); Hud.Text(about, c.x + 96, m.y + 17, Mathf.Min(16, 216 / Hud.Width(about, 1)), C("#7a3a34"), Color.clear, 0); }
            }
            if (enterT > .5f && R.room > 1) Put(over_, new Vector3(0, midY, 0), 0, 40, 60, new Color(.05f, .02f, .04f, (enterT - .5f) * 1.8f), M.Veil);
        }
        static readonly Color[] Tone = { C("#3f8fd6"), C("#23a08c"), C("#7a5be0"), C("#ee5a22"), C("#e0a21c"), C("#e2384a"), C("#b8433a"), C("#d8437e") };

        // ------------------------------------------------------------------ a lute, a wooden loom, cloth
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0; float Lute(float t, float hz, float d) { if (t < 0) return 0; float o = 0; for (int h = 1; h < 8; h++) o += Synth.Sin(t, hz * h * (1 + .0004f * h * h)) * Mathf.Exp(-t * (1.6f + h * 1.7f) / d) / (h * .8f + .4f) * (h % 4 == 0 ? .3f : 1); return o * Mathf.Min(1, t * 900) * .55f; } float Wood(float t, float hz) => t < 0 ? 0 : (Synth.Slide(t, hz * 1.25f, hz, 70) + .4f * Synth.Sin(t, hz * 2.76f)) * Mathf.Exp(-t * 42);
            float Cloth(float t, float from, float len) { float n = Synth.Noise(); a += (n - a) * from * .42f; b += (a - b) * .09f; return (a - b) * Mathf.Sin(Mathf.Clamp01(t / len) * Mathf.PI) * 1.9f; }
            s.Sfx((int)Sfx.Pluck, .5f, t => Lute(t, 293.7f, .5f) * .7f + Cloth(t, .6f, .12f) * .4f); s.Sfx((int)Sfx.Hit, .16f, t => Wood(t, 240) * .5f + Cloth(t, .35f, .1f) * .9f); s.Sfx((int)Sfx.Undo, .6f, t => { float o = Cloth(t, .5f, .5f) * (.6f + .4f * Mathf.Sin(t * 150)); for (int i = 0; i < 4; i++) o += Lute(t - i * .055f, 587 - i * 90, .3f) * .35f; return o; });
            s.Sfx((int)Sfx.Tear, 1.5f, t => Cloth(t, .7f, 1.1f) * (.6f + .4f * Mathf.Sin(t * 210)) + Synth.Slide(t, 120, 42, 6) * Mathf.Exp(-t * 4) * .5f); s.Sfx((int)Sfx.Take, .9f, t => (Lute(t, 293.7f, 1) + Lute(t - .07f, 440, 1) + Lute(t - .14f, 587.3f, 1.2f)) * .5f); s.Sfx((int)Sfx.Tell, .3f, t => (Wood(t, 520) + Wood(t - .09f, 520)) * .6f);
            s.Sfx((int)Sfx.Cast, .4f, t => Synth.Slide(t, 380, 760, 12) * Mathf.Exp(-t * 9) * Mathf.Min(1, t * 90) * .4f + Cloth(t, .4f, .3f) * .5f); s.Sfx((int)Sfx.Slam, .6f, t => Wood(t, 88) * .55f + Wood(t - .03f, 130) * .3f + Cloth(t, .5f, .4f) * .6f); s.Sfx((int)Sfx.Hurt, .4f, t => (Lute(t, 155.6f, .4f) + Lute(t, 164.8f, .4f)) * .36f + Cloth(t, .6f, .2f) * .5f); s.Sfx((int)Sfx.Room, .6f, t => Wood(t, 190) * .7f + Wood(t - .16f, 240) * .6f + Cloth(t, .3f, .5f) * .6f);
            s.Sfx((int)Sfx.Clear, 1.6f, t => { float o = 0; int[] k = { 62, 65, 69, 74, 77 }; for (int i = 0; i < 5; i++) o += Lute(t - i * .08f, Synth.Hz(k[i]), 1.3f); return o * .4f; }); s.Sfx((int)Sfx.Boss, 1.6f, t => (Lute(t, 73.4f, 1.6f) + Lute(t, 110, 1.4f) + Lute(t - .22f, 77.8f, 1.6f)) * .34f + Wood(t, 80) * .4f); s.Sfx((int)Sfx.Fall, 2, t => { float o = 0; int[] k = { 69, 65, 62, 57, 50 }; for (int i = 0; i < 5; i++) o += Lute(t - i * .2f, Synth.Hz(k[i]), 1.3f); return o * .42f; });
            s.Sfx((int)Sfx.Won, 2.8f, t => { float o = 0; int[] k = { 62, 66, 69, 74, 78, 81, 86 }; for (int i = 0; i < 7; i++) o += Lute(t - i * .11f, Synth.Hz(k[i]), 1.8f); return o * .36f; }); s.Sfx((int)Sfx.Roll, 1.9f, t => Cloth(t % .95f, .34f, .95f) * (.75f + .25f * Mathf.Sin(t * 60)) + (Wood(t - .90f, 150) + Wood(t - 1.80f, 120)) * .5f); s.Sfx((int)Sfx.Burn, .3f, t => Cloth(t, 1.4f, .25f) * .4f);
            // a dance in D dorian for one lute, over a treadle and a shuttle
            Song.Voice lute = (t, hz, len) => Lute(t, hz, 1), wood = (t, hz, len) => Wood(t, hz); var m = new Song { bpm = 104, bars = 8, gain = .78f }; int[] root = { 50, 50, 48, 50, 53, 48, 45, 50 }; string[] tune = { "d.fed.a.", "A.gfe.d.", "e.gfe.c.", "f.edc.d.", "a.bCA.f.", "g.eCb.g.", "a.gfe.c.", "d.....x." }; int N(char c) => c switch { 'c' => 72, 'd' => 74, 'e' => 76, 'f' => 77, 'g' => 79, 'a' => 69, 'A' => 81, 'b' => 71, 'C' => 84, _ => 0 };
            for (int q = 0; q < 8; q++) { for (int i = 0; i < 4; i++) { m.Add(wood, q * 4 + i, .2f, i % 2 == 0 ? 43 : 55, i % 2 == 0 ? .30f : .16f, .1f); m.Add(wood, q * 4 + i + .5f, .1f, 79, .035f, .1f); } m.Add(lute, q * 4, 2, root[q] - 12, .34f, 1); m.Add(lute, q * 4 + 1, 1, root[q] + 7, .13f, .6f); m.Add(lute, q * 4 + 2, 2, root[q], .22f, 1); m.Add(lute, q * 4 + 3, 1, root[q] + 7, .13f, .6f); for (int i = 0; i < 8; i++) { int n = N(tune[q][i]); if (n > 0) m.Add(lute, q * 4 + i * .5f, .5f, n, i % 4 == 0 ? .24f : .18f, .8f); } } s.Music(Snd.MUSIC, m);
        }
    }
}
