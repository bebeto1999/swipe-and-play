using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Spice Spill looks and sounds like: a slate board in the low sun of a kitchen window, carved troughs, chalk, and a plate that gets a ring of spices for every tray.</summary>
    public sealed partial class SpiceSpill
    {
        // ------------------------------------------------------------------ sounds: every number is one clear sound
        /// <summary>1 a peppercorn, 2 a grain of rice, 3 an anise star, 4 a thread of saffron falls into its trough. 5 one in a wrong trough. 6 grains slide over slate: a short piece, played again and again while they move. 7 a portion is tipped on the board. 8 one single clean note, played at several pitches while a sweep brings grains home, and three at once after a large sweep (16 points and more). 9 a clean tray. 10 a tray is done, but not clean. 11 spice runs onto the plate. 12 the last seconds, a tick. 13 the end.</summary>
        enum Sfx { Pepper = 1, Rice, Star, Saffron, Wrong, Slide, Pour, Note, Clean, Done, Plate, Tick, End }
        protected override void DefineSounds(Synth s)
        {
            float a = 0, b = 0; float Wood(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) * Mathf.Exp(-t / d) + .4f * Synth.Sin(t, hz * 2.71f) * Mathf.Exp(-t / d * 2.2f)) * Mathf.Min(1, t * 1200); float Reed(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .30f * Synth.Sin(t, hz * 2) * Mathf.Exp(-t * 7) + .16f * Synth.Sin(t, hz * 5.4f) * Mathf.Exp(-t * 26)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 700);
            s.Sfx((int)Sfx.Pepper, .09f, t => Wood(t, 980, .014f) * .6f + Synth.Noise() * Mathf.Exp(-t * 160) * .25f); s.Sfx((int)Sfx.Rice, .06f, t => Wood(t, 2150, .008f) * .5f + Synth.Noise() * Mathf.Exp(-t * 220) * .3f); s.Sfx((int)Sfx.Star, .2f, t => Wood(t, 410, .032f) * .8f + Synth.Noise() * Mathf.Exp(-t * 90) * .3f); s.Sfx((int)Sfx.Saffron, .3f, t => Reed(t, 1760, .07f) * .35f);
            s.Sfx((int)Sfx.Wrong, .3f, t => Wood(t, 138, .07f) * .9f + Wood(t - .06f, 116, .07f) * .5f); s.Sfx((int)Sfx.Slide, .16f, t => { float n = Synth.Noise(); a += (n - a) * .45f; b += (a - b) * .10f; return (a - b) * Mathf.Sin(Mathf.PI * Mathf.Clamp01(t / .16f)) * .7f; });
            s.Sfx((int)Sfx.Pour, .8f, t => { float n = Synth.Noise(); a += (n - a) * .5f; return (n - a) * Mathf.Min(1, t * 20) * Mathf.Exp(-t * 5) * .5f * (.6f + .4f * Mathf.Abs(Mathf.Sin(t * 61 + Mathf.Sin(t * 170)))); }); s.Sfx((int)Sfx.Note, .6f, t => Reed(t, 587.33f, .15f) * .5f);
            s.Sfx((int)Sfx.Clean, 1.6f, t => { float o = 0; int[] k = { 74, 78, 81, 86 }; for (int i = 0; i < 4; i++) o += Reed(t - i * .08f, Synth.Hz(k[i]), .4f) * .3f; return o; }); s.Sfx((int)Sfx.Done, .8f, t => (Reed(t, Synth.Hz(69), .2f) + Reed(t - .12f, Synth.Hz(66), .25f)) * .35f);
            s.Sfx((int)Sfx.Plate, 1.1f, t => { float n = Synth.Noise(); a += (n - a) * .3f; b += (a - b) * .06f; return (a - b) * Mathf.Sin(Mathf.PI * Mathf.Clamp01(t / 1.1f)) * .55f; }); s.Sfx((int)Sfx.Tick, .06f, t => Wood(t, 1500, .010f) * .5f); s.Sfx((int)Sfx.End, 2.6f, t => { float o = 0; int[] k = { 62, 69, 74, 78, 81, 86 }; for (int i = 0; i < 6; i++) o += Reed(t - i * .13f, Synth.Hz(k[i]), .8f); return o * .24f; });
            // a quiet kitchen: a plucked line in D with a flat second, a hand drum
            Song.Voice pluck = (t, hz, len) => (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2) * Mathf.Exp(-t * 5) + .3f * Synth.Sin(t, hz * 3) * Mathf.Exp(-t * 9) + .15f * Synth.Sin(t, hz * 4) * Mathf.Exp(-t * 14)) * Mathf.Exp(-t * 3.2f) * Mathf.Min(1, t * 400), low = (t, hz, len) => (Synth.Sin(t, hz) + .3f * Synth.Sin(t, hz * 2)) * Mathf.Exp(-t * 2) * Mathf.Min(1, t * 120), dum = (t, hz, len) => Synth.Sin(t, 82 - 14 * Mathf.Min(1, t * 9)) * Mathf.Exp(-t * 13), tak = (t, hz, len) => (Synth.Noise() * .5f + Synth.Sin(t, 720)) * Mathf.Exp(-t * 55);
            var m = new Song { bpm = 88, bars = 8, gain = .40f }; int[] bass = { 38, 38, 39, 38, 43, 38, 39, 38 }; int[][] line = { new[] { 62, 66, 69, 66 }, new[] { 67, 66, 63, 62 }, new[] { 63, 67, 70, 67 }, new[] { 66, 63, 62, 57 }, new[] { 67, 70, 74, 70 }, new[] { 69, 66, 63, 62 }, new[] { 63, 66, 67, 63 }, new[] { 62, 57, 62, 62 } };
            for (int q = 0; q < 8; q++) { m.Add(low, q * 4, 2, bass[q], .50f, .1f); m.Add(low, q * 4 + 2.5f, 1, bass[q] + 7, .30f, .1f); float[] when = { 0, 1.5f, 2, 3 }; for (int i = 0; i < 4; i++) m.Add(pluck, q * 4 + when[i], 1, line[q][i], .28f, .3f); m.Add(dum, q * 4, .5f, 40, .5f, 0); m.Add(dum, q * 4 + 2.5f, .5f, 40, .4f, 0); m.Add(tak, q * 4 + 1, .3f, 60, .16f, .2f); m.Add(tak, q * 4 + 3, .3f, 60, .16f, .2f); m.Add(tak, q * 4 + 3.5f, .3f, 60, .09f, .2f); } s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ what happens
        static Color C(string h) => Gfx.Hex(h); static readonly Color Chalk = C("#f4efe2"), Gold = C("#ffc94f"), Rust = C("#ff7a52"), Burn = C("#2a0f05"), Cream = C("#ffeccb"), Red = C("#ff4a2a"); static readonly string[] NAME = { "PEPPER", "RICE", "ANISE", "SAFFRON" };
        static readonly string[] SAY = { "SWEEP EACH SPICE TO ITS SIDE", "FLICK: ONLY PEPPER ROLLS", "FLICK: ANISE IS TOO HEAVY", "SLOWLY FIRST, THEN FIRMLY", "ROUND THE MORTAR", "FLICK, SWEEP, STROKE SLOWLY", "THE LAST TRAY" };
        struct Lying { public SpiceRules.Kind k; public Vector2 from, p; public float a, id, t, age; public bool ok; }
        readonly List<Lying> lying = new(); readonly Vector4[] ring = new Vector4[7]; readonly int[] gain = new int[4], lose = new int[4]; readonly float[] quiet = new float[4], plusT = new float[4], lessT = new float[4]; readonly int[] plusN = new int[4], lessN = new int[4]; readonly string[] plus = { "", "", "", "" }, less = { "", "", "", "" }; Rng eye = new(3); Mesh sheet; Material over_; int trayWas, tickWas, notes, minus; Vector4 glow; float told, rub, noteT, lift, fade, sinceLay, endT, flash, sceneT; Vector2 brushAt, lean, paleLean; bool poured; SpiceRules dream; SpiceSweeper shows; float idle, pale; int seenWrong;
        protected override void Build() { sheet = new Mesh { name = "sheet", vertices = new Vector3[] { new(-.5f, -.5f), new(.5f, -.5f), new(.5f, .5f), new(-.5f, .5f) }, triangles = new[] { 0, 2, 1, 0, 3, 2 } }; sheet.RecalculateBounds(); over_ = new Material(art.extra) { renderQueue = 2900 }; over_.SetFloat("_Src", 5); over_.SetFloat("_Dst", 10); over_.SetFloat("_Zw", 0); }
        void LookBegin() { lying.Clear(); for (int i = 0; i < 7; i++) { ring[i] = Ring(i); ring[i].z = i < R.tray ? 1.001f : 0; ring[i].w = 1; } for (int i = 0; i < 4; i++) { gain[i] = lose[i] = plusN[i] = lessN[i] = 0; quiet[i] = 0; plusT[i] = lessT[i] = 9; plus[i] = less[i] = ""; } eye = new Rng(3); trayWas = R.tray; tickWas = notes = minus = 0; glow = default; told = rub = noteT = lift = fade = sinceLay = endT = flash = sceneT = 0; brushAt = lean = paleLean = default; poured = false; dream = null; shows = null; idle = 1.6f; pale = 0; seenWrong = 0; Eye(); }
        float px = 45, mid;
        /// <summary>The board fits between the numbers above and the line of chalk below, on every phone.</summary>
        void Eye() { float top = Hud.Top + 44, foot = 36, tall = 2 * SpiceRules.H + 2 * DEEP + .10f; px = Mathf.Min(412 / (2 * SpiceRules.W + 2 * DEEP + .16f), (Hud.H - top - foot) / tall); float spare = Hud.H - top - foot - tall * px, cy = Hud.H - foot - spare * .22f - tall * px / 2; mid = (cy - Hud.H / 2) / px; Rig.hfov = 17; float a = Mathf.Min(cam.aspect, .72f); Rig.Look(new Vector3(0, mid, -(Hud.H / px * a) / 2 / Mathf.Tan(8.5f * Mathf.Deg2Rad)), new Vector3(0, mid, 0), Vector3.up); }
        const float DEEP = .95f; float Room => Hud.H - (Hud.Top + 44) - 36 - (2 * SpiceRules.H + 2 * DEEP + .10f) * px; bool Corner => Room > 130;
        Vector2 Up(float x, float y) => new((x - 206) / px, mid + (Hud.H / 2 - y) / px);
        static int SideOf(Vector2 p) => p.x < -SpiceRules.W ? 0 : p.x > SpiceRules.W ? 1 : p.y > 0 ? 2 : 3;
        void Heard()
        {
            if (R.tray != trayWas && R.rest <= 0) { trayWas = R.tray; lying.Clear(); sinceLay = told = 0; poured = false; tickWas = 0; for (int i = 0; i < 4; i++) gain[i] = lose[i] = 0; }
            if (R.poured && sinceLay > .2f || sinceLay == 0) Snd.Play((int)Sfx.Pour, .5f, 1, .04f);
            foreach (var f in R.fell)
            {
                int i = SideOf(f.p); var o = SpiceRules.OUT[i]; bool tall = i < 2; float half = (tall ? SpiceRules.H : SpiceRules.W) - .3f, u = tall ? f.p.y : f.p.x; u = Mathf.Clamp(u + eye.R(-.3f, .3f), -half, half); /* neither on the picture nor on the name */ float lo = Middle(i) - Long(i) - .26f, hi = Name(i) + NameLong(i) / 2 + .24f; if (u > lo && u < hi) { float under = Mathf.Max(0, lo + half), over = Mathf.Max(0, half - hi), x = eye.F() * (under + over); u = x < under ? -half + x : hi + x - under; } float v = (tall ? SpiceRules.W : SpiceRules.H) + DEEP / 2 + eye.R(-.20f, .20f);
                lying.Add(new Lying { k = f.k, from = f.p, p = tall ? new Vector2(o.x * v, u) : new Vector2(u, o.y * v), a = eye.R(0, 360), id = eye.F(), ok = f.ok }); quiet[i] = 0; int worth = SpiceRules.Worth(f.k); if (f.ok) gain[i] += worth; else lose[i] += 2 * worth;
                if (!f.ok) { Snd.Play((int)Sfx.Wrong, .5f, 1, .03f, o.x * .5f); flash = 1; continue; } Snd.Play((int)f.k + 1, f.k == SpiceRules.Kind.Star ? .55f : .38f, 1, .05f, o.x * .6f); notes++; if (notes % 3 == 1 && Real - noteT > .05f) { noteT = Real; int[] up = { 0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24 }; Snd.Play((int)Sfx.Note, .30f, Mathf.Pow(2, up[Mathf.Min(10, notes / 3)] / 12f), 0, o.x * .3f); }
            }
            if (Real - noteT > .7f && R.fell.Count == 0) notes = 0; rub -= 1 / 60f; if (R.moving > 3 && rub <= 0) { rub = .085f; Snd.Play((int)Sfx.Slide, Mathf.Min(.55f, .10f + R.moving * .024f), Mathf.Clamp(.8f + R.speed * .022f, .8f, 1.25f), .04f, R.brush.x / 9); }
            int left = Mathf.CeilToInt(SpiceRules.LONG - R.t); if (R.rest <= 0 && left <= 5 && left != tickWas) { tickWas = left; Snd.Play((int)Sfx.Tick, .5f); }
        }
        /// <summary>Tray 1, while nobody touches: a pale hand sweeps the free pepper home; once something is home, it strokes slowly and only saffron comes along, then firmly and the pepper comes. It plays on a copy of the rules, so it shows what the same stroke of a thumb would do. After a shove that went wrong it is back sooner.</summary>
        void Show(float dt)
        {
            if (dt <= 0) return; pale = Mathf.MoveTowards(pale, dream != null && dream.down ? 1 : 0, dt * 6); if (dream != null) paleLean = Vector2.Lerp(paleLean, dream.down ? Vector2.ClampMagnitude(dream.vb / 14, 1) : default, Ease.K(12, dt));
            if (Bot || Over || R.tray != 0 || R.rest > 0 || R.leftOf[(int)SpiceRules.Kind.Saffron] < 3) { dream = null; pale = 0; return; } if (held) { dream = null; pale = 0; idle = 0; return; }
            if (R.trayWrong > seenWrong) { seenWrong = R.trayWrong; idle = Mathf.Max(idle, 1.6f); } if (dream == null) { idle += dt; if (idle > 2.4f) { dream = new SpiceRules(R); shows = new SpiceSweeper("show", 3); } return; }
            dream.Step(dt, shows.Next(dream, dt)); if (shows.lesson > 0 && shows.strokes >= shows.lesson && !dream.down) { idle += dt; if (idle > 3.4f) { dream = null; idle = 1.4f; } } else idle = 2.4f;
        }
        /// <summary>What the brush is about to take trembles under it: saffron at any speed, the others the more, the nearer the stroke comes to a firm one.</summary>
        float Shiver(in SpiceRules.Grain g)
        {
            var r = dream ?? R; if (!r.down || g.held || g.home || g.air > 0 || (g.p - r.brush).sqrMagnitude > SpiceRules.B * SpiceRules.B * 1.2f || g.v.sqrMagnitude > 1) return 0; float k = g.k == SpiceRules.Kind.Saffron ? 1 : Mathf.Clamp01((r.speed - 1.2f) / (SpiceRules.GENTLE - 1.2f)) * (g.k == SpiceRules.Kind.Star ? .5f : 1); return k * Mathf.Sin(sceneT * 58 + g.id * 2.4f);
        }
        void Lively(float dt)
        {
            Show(dt);
            sinceLay += dt; sceneT += dt; flash = Mathf.MoveTowards(flash, 0, dt * 3); if (Over) endT += dt; bool on = R.down && R.rest <= 0; if (on) { if (lift <= .01f) brushAt = R.brush; brushAt = R.brush; } lift = Mathf.MoveTowards(lift, on ? 1 : 0, dt * (on ? 14 : 6)); lean = Vector2.Lerp(lean, on ? Vector2.ClampMagnitude(R.vb / 14, 1) : default, Ease.K(12, dt));
            for (int i = 0; i < lying.Count; i++) { var l = lying[i]; l.t = Mathf.Min(1, l.t + dt * 6); l.age += dt; lying[i] = l; } if (R.trayRight > 0 && sinceLay > 2.5f) told += dt; Near(dt);
            for (int i = 0; i < 4; i++) { quiet[i] += dt; plusT[i] += dt; lessT[i] += dt; if (quiet[i] < .34f && R.rest <= 0 || gain[i] == 0 && lose[i] == 0) continue; var o = SpiceRules.OUT[i]; bool big = gain[i] >= 16; if (big) foreach (float up in new[] { 1, 1.4983f, 2 }) Snd.Play((int)Sfx.Note, .32f, up, 0, o.x * .3f);
                // every side has one place for what came home and one for what went astray: a new number takes the place of the last and counts on from it
                var at_ = new Vector3(o.x * (SpiceRules.W - .9f), o.y * (SpiceRules.H - .9f), -.5f); bool side = i < 2; float rest = R.rest > 0 ? .55f : 1; Vector3 home = side ? Vector3.up * (i == 1 ? 1.6f /* above the feed's tab */ : .9f) : Vector3.left * 1.4f, stray = side ? Vector3.up * (i == 1 ? 3 : -.9f) - Vector3.right * o.x * .3f : Vector3.right * 1.4f;
                if (gain[i] > 0) { Hud.Unsay(plus[i]); if (plusT[i] > .9f) plusN[i] = 0; plusN[i] += gain[i]; plusT[i] = 0; Hud.PopWorld(plus[i] = "+" + plusN[i] + (char)(1 + i) /* no letter: tells the sides apart */, at_ + home, big ? 1.05f : .66f, big ? Gold : Chalk, C("#1a2430").A(.8f), .9f * rest, .5f); }
                if (lose[i] > 0) { Hud.Unsay(less[i]); if (lessT[i] > 1.6f) lessN[i] = 0; lessN[i] += lose[i]; lessT[i] = 0; Hud.PopWorld(less[i] = "-" + lessN[i] + (char)(1 + i), at_ + stray, 1.05f, C("#ff5a3c"), C("#1c0503"), 1.6f * rest * (rest < 1 ? .6f : 1), .25f); } gain[i] = lose[i] = 0; }
            if (R.rest > 0) { float u = SpiceRules.REST - R.rest; var g = Ring(R.tray); float full = g.w > .5f ? 1.001f : Mathf.Clamp01(R.trayRight / (float)Mathf.Max(1, R.all)) * .97f; if (!poured && u > .45f) { poured = true; Snd.Play((int)(g.w > .5f ? Sfx.Clean : Sfx.Done), .6f); Snd.Play((int)Sfx.Plate, .5f); } g.z = Ease.S(Mathf.Clamp01((u - .45f) / 1.0f)) * full; ring[R.tray] = g; }
            else if (Over) { var g = Ring(R.tray); if (R.left == 0 || R.trayRight > 0) { g.z = g.w > .5f ? 1.001f : R.trayRight / (float)Mathf.Max(1, R.all) * .97f; ring[R.tray] = g; } }
        }
        Vector4 Ring(int n) { int[,] two = { { 3, 0 }, { 1, 0 }, { 2, 0 }, { 3, 1 }, { 0, 2 }, { 1, 3 }, { 3, 2 } }; return new Vector4(two[n, 0], two[n, 1], 0, R.left == 0 && R.trayWrong <= SpiceRules.NEAT ? 1 : 0); }
        void Ended() { Snd.Duck(.35f, 1, .3f); Snd.Play((int)Sfx.End, .8f); }

        // ------------------------------------------------------------------ the picture
        void Put(Vector2 p, float z, float turn, float w, float h, Color c, Vector4 fx, bool top = true) => Gfx.Mesh(sheet, Matrix4x4.TRS(new Vector3(p.x, p.y, z), Quaternion.Euler(0, 0, turn), new Vector3(w, h, 1)), c, fx, top ? over_ : art.extra, false);
        // away from the sun, as far as a thing is high: the shadows of a low sun are long
        static readonly Vector2 AWAY = new Vector2(.70f, -.55f).normalized; const float FLAT = -38.16f; static readonly float[] HIGH = { .34f, .20f, .22f, .07f }, WIDE = { .19f, .16f, .34f, .10f }, QUAD = { .50f, .66f, 1.02f, 1.08f };
        void Shade(SpiceRules.Kind k, Vector2 p, float turn, float air, float dim)
        {
            int i = (int)k; float r = WIDE[i], len = HIGH[i] * 2.5f / r; float far = air * 3.2f; float a = dim * (1 - Mathf.Clamp01(air) * .6f);
            if (k == SpiceRules.Kind.Rice || k == SpiceRules.Kind.Saffron) { var d = new Vector2(Mathf.Cos(turn * Mathf.Deg2Rad), Mathf.Sin(turn * Mathf.Deg2Rad)) * (k == SpiceRules.Kind.Rice ? .16f : .27f); for (int s = -1; s <= 1; s++) One(p + d * s, a * .62f); } else One(p, a);
            void One(Vector2 q, float al) => Put(q + AWAY * (len * r / 2 + far), 0, FLAT, (len + 2) * r, 2 * r, Color.white.A(al), new Vector4(len, 0, 3, 0));
        }
        void Spice(SpiceRules.Kind k, Vector2 p, float turn, float id, float air, float size = 1, float solid = 1) => Put(p + new Vector2(0, air * 1.6f), 0, turn, QUAD[(int)k] * size * (1 + air * .7f), QUAD[(int)k] * size * (1 + air * .7f), Color.white.A(solid), new Vector4((int)k, id, 2, air));
        /// <summary>Which side the brush could serve now: the wood of a side shines a little while spices of its kind lie under the hair.</summary>
        void Near(float dt)
        {
            var r = dream ?? R; for (int i = 0; i < 4; i++) { float want = 0; if (r.sides[i].any && r.down && r.rest <= 0) foreach (var g in r.grains) if (g.k == r.sides[i].k && !g.home && g.air <= 0 && (g.held || (g.p - r.brush).sqrMagnitude < SpiceRules.B * SpiceRules.B)) { want = 1; break; } glow[i] = Mathf.MoveTowards(glow[i], want, dt * (want > 0 ? 9 : 3)); }
        }
        /// <summary>Half the length of the picture of a side and where its middle is: in the middle of a long side, at the left end of a short one, so that the name has its place; how many grains are in it, how much larger than life, how far apart, how they turn.</summary>
        float Long(int i) => i == 0 ? 2.05f : i == 1 ? 1.24f : 1.70f; /** <summary>On the right the app's Skip tab hangs over the edge, 60 px high, its middle at 62 % of the height: picture and name stand above it.</summary> */ float Middle(int i) => i == 0 ? 0 : i == 1 ? Up(0, Hud.H * .62f - 38).y + Long(1) : -SpiceRules.W + Long(i) + .10f; /** <summary>How large the name is: on the right as large as there is room for.</summary> */ float NameSize(int i) => i != 1 ? .44f : Mathf.Min(.44f, (SpiceRules.H - .20f - .14f - 2 * Long(1) - Up(0, Hud.H * .62f - 38).y) / Hud.Width(NAME[(int)R.sides[i].k], 1)); float NameLong(int i) => Hud.Width(NAME[(int)R.sides[i].k], NameSize(i)); /** <summary>The middle of the name.</summary> */ float Name(int i) => Middle(i) + Long(i) + .14f + NameLong(i) / 2; static readonly int[] MANY = { 5, 4, 4, 5 }; static readonly float[] BIG = { 1.72f, 1.80f, .88f, 1.18f }, APART = { .78f, .95f, .97f, .66f }, TURN = { 0, 24, 0, 13 };
        /// <summary>Who belongs here, seen at a glance: big grains of the kind let into the wood, each with a light edge, on the colour of the kind.</summary>
        void Sign(int i)
        {
            var s = R.sides[i]; int k = (int)s.k; bool tall = i < 2; var o = SpiceRules.OUT[i]; var mid_ = o * ((tall ? SpiceRules.W : SpiceRules.H) + DEEP / 2); var along = tall ? Vector2.up : Vector2.right; float turn = tall ? 90 : 0, half = Long(i); mid_ += along * Middle(i); int many = i == 1 ? 3 : MANY[k] - (!tall && MANY[k] == 5 ? 1 : 0); float apart = APART[k] * (i == 1 ? k == 2 ? .80f : k == 1 ? .84f : 1 : tall ? 1 : k == 0 ? 1 : .86f); Put(mid_, 0, turn, 2 * half, DEEP - .04f, Color.white, new Vector4(k, glow[i], 8, half / (DEEP / 2 - .02f)));
            for (int pass = 0; pass < 3; pass++) for (int n = 0; n < many; n++)
            {
                var p = mid_ + along * ((n - (many - 1) / 2f) * apart); float id = Id(n * 5 + k * 3 + 1), a = turn + TURN[k] * (s.k == SpiceRules.Kind.Saffron && n % 2 == 1 ? -1 : 1) + (k is 0 or 2 ? n * 73 : (id - .5f) * 10); float large = BIG[k] * (i == 1 && k == 1 ? .82f : 1), q = QUAD[k] * large;
                if (pass == 0) Put(p + AWAY * .10f, 0, a, q, q, new Color(0, 0, 0, .55f), new Vector4(k, id, 9, 0)); else if (pass == 1) for (int e = 0; e < 8; e++) Put(p + new Vector2(Mathf.Cos(e * .7854f), Mathf.Sin(e * .7854f)) * .034f, 0, a, q, q, Cream, new Vector4(k, id, 9, 0)); else Spice(s.k, p, a, id, 0, large);
            }
        }
        static float Id(int i) => (i * .61803f + .13f) % 1;
        protected override void Draw()
        {
            Eye(); cam.backgroundColor = C("#1c130d"); Vector4 k = new(-1, -1, -1, -1); for (int i = 0; i < 4; i++) if (R.sides[i].any) k[i] = (int)R.sides[i].k; Shader.SetGlobalVector("_SpSide", k); Shader.SetGlobalVector("_SpGlow", glow); Shader.SetGlobalVector("_SpAt", new Vector4(SpiceRules.W, SpiceRules.H, Bridge.calm ? 0 : sceneT, 0)); Shader.SetGlobalVectorArray("_SpRing", ring);
            float high = Hud.H / px + 1; Put(new Vector2(0, mid), .1f, 0, 412 / px * 1.5f + 1, high, Color.white, new Vector4(0, 0, 1, 0), false);
            foreach (var (p, r) in R.stones) { Put(p + AWAY * .75f, 0, 0, r * 2.5f, r * 2.5f, Color.white.A(.8f), new Vector4(.45f, 0, 6, 0)); Put(p, 0, 0, r * 2.04f, r * 2.04f, Color.white, new Vector4(0, 0, 7, 0)); }
            for (int i = 0; i < 4; i++) { var s = R.sides[i]; if (!s.any) continue; bool tall = i < 2; var o = SpiceRules.OUT[i]; float v = (tall ? SpiceRules.W : SpiceRules.H) + DEEP / 2; float half = Name(i); var at_ = tall ? new Vector2(o.x * v, half) : new Vector2(half, o.y * v); Hud.On(NAME[(int)s.k], new Vector3(at_.x, at_.y, -.1f), tall ? Vector3.up * -Mathf.Sign(-o.x) : Vector3.right, tall ? Vector3.right * Mathf.Sign(-o.x) : Vector3.up, NameSize(i), C("#fff0d2"), Burn.A(.95f)); }
            foreach (var l in lying) Shade(l.k, Vector2.Lerp(l.from, l.p, Ease.Out(l.t)), l.a, 0, .55f); foreach (var l in lying) Spice(l.k, Vector2.Lerp(l.from, l.p, Ease.Out(l.t)), l.a, l.id, 0, l.k == SpiceRules.Kind.Star ? .78f : .92f);
            for (int i = 0; i < 4; i++) if (R.sides[i].any) Sign(i);
            foreach (var l in lying) if (!l.ok && l.age is > .15f and < .85f) { float q = QUAD[(int)l.k] * (l.k == SpiceRules.Kind.Star ? .84f : 1.15f); Put(l.p, 0, l.a, q, q, Red.A(Mathf.Sin((l.age - .15f) / .7f * Mathf.PI)), new Vector4((int)l.k, l.id, 9, 0)); }
            foreach (var g in R.grains) Shade(g.k, g.p, g.a * Mathf.Rad2Deg, Mathf.Max(0, g.air), 1);
            for (int top = 0; top < 2; top++) foreach (var g in R.grains) if ((g.k == SpiceRules.Kind.Saffron) == (top == 1)) { float q = Shiver(g); Spice(g.k, g.p + new Vector2(.045f, .025f) * q, g.a * Mathf.Rad2Deg + q * 6, Id(g.id), Mathf.Max(0, g.air)); }
            if (dream != null) foreach (var g in dream.grains) if (g.held || g.v.sqrMagnitude > .3f) Spice(g.k, g.p, g.a * Mathf.Rad2Deg, Id(g.id), 0, 1, .62f);
            if (pale > .01f && dream != null) Bristles(dream.brush, paleLean, pale, .60f);
            if (lift > .01f) Bristles(brushAt, lean, lift, 1);
            Dish(); HudDraw();
        }
        void Bristles(Vector2 brushAt, Vector2 lean, float lift, float solid)
        {
                float up = 1 - lift, s = 1 + .25f * up; lift *= solid; var p = brushAt - lean * .16f + Vector2.up * up * .4f; Put(brushAt + AWAY * (.42f + up * .5f), 0, 0, 2.5f, 2.5f, Color.white.A(.55f * lift), new Vector4(.25f, 0, 6, 0)); Put(p, 0, 0, SpiceRules.B * 2.16f * s, SpiceRules.B * 2.16f * s, Color.white.A(lift), new Vector4(lean.x, lean.y, 4, 0));
                var h = new Vector2(.42f, -.91f); float turn = Mathf.Atan2(h.y, h.x) * Mathf.Rad2Deg; var c = brushAt + lean * .10f + Vector2.up * up * .4f + h * 1.22f; Put(c + AWAY * .55f, 0, turn, 2.7f, .85f, Color.white.A(.35f * lift), new Vector4(.2f, 0, 6, 0)); Put(c, 0, turn, 2.7f, .62f, Color.white.A(lift), new Vector4(0, 0, 4, 1));
        }
        /// <summary>The plate: small above the board where a phone has the room, and large in the middle while a tray's spices run onto it.</summary>
        void Dish()
        {
            float u = R.rest > 0 ? SpiceRules.REST - R.rest : Over ? 9 : 0, big = Over ? 1 : R.rest > 0 ? Ease.S(Mathf.Clamp01((u - .10f) / .35f)) * Ease.S(Mathf.Clamp01(R.rest / .35f)) : 0; float r0 = Mathf.Min(Room * .78f - 34, 150) / px, top = Hud.Top + 44 + Room * .39f; var home = Corner ? Up(206, top) : new Vector2(0, -SpiceRules.H - 6); if (!Corner) r0 = 5; if (big <= 0 && !Corner) return;
            float d = Mathf.Lerp(r0, 7.3f, big); var p = Vector2.Lerp(home, new Vector2(0, Over ? .5f : 0), big); if (big > 0) Put(new Vector2(0, mid), 0, 0, 40, 40, Color.white.A(.55f * big), new Vector4(.99f, 0, 6, 0)); Put(p + AWAY * d * .055f, 0, 0, d * 1.16f, d * 1.16f, Color.white.A(.8f), new Vector4(.70f, 0, 6, 0)); Put(p, 0, 0, d, d, Color.white, new Vector4(0, 0, 5, 0));
        }
        void HudDraw()
        {
            float y = Hud.Top + 20; var edge = C("#120b07").A(.55f); Hud.Text(Score.ToString(), 206, y, 44, Chalk, edge); if (preview) return;
            if (!Over) { Hud.Text((R.tray + 1) + "/" + SpiceRules.TRAYS, 20, y, 27, Chalk.A(.9f), edge, 0); if (R.rest <= 0) { int left = Mathf.CeilToInt(Mathf.Max(0, SpiceRules.LONG - R.t)); Hud.Text(left.ToString(), 392, y, 27, left <= 10 ? Rust : Chalk.A(.9f), edge, 1); } }
            if (R.rest > 0 && !Over) { float u = SpiceRules.REST - R.rest; if (u > .5f) { bool neat = R.left == 0 && R.trayWrong <= SpiceRules.NEAT; float k = Ease.Back(Mathf.Clamp01((u - .5f) * 4)) * Mathf.Clamp01(R.rest * 4); float cy = Hud.H / 2 + (mid - 4.45f) * px; Hud.Text(neat ? R.trayWrong == 0 ? "SPOTLESS!" : "CLEAN!" : R.left > 0 ? "TIME IS UP" : R.trayWrong + " ASTRAY", 206, cy, (neat ? 46 : 36) * k, neat ? Gold : Chalk, edge); if (R.trayPoints > 0) Hud.Text("+" + R.trayPoints, 206, Hud.H / 2 + (mid + 4.45f) * px, 34 * k, Chalk, edge); } }
            else if (!Over && dream != null && pale > 0 && shows.lesson == 2) Hud.Text(shows.strokes < 2 ? "SLOWLY" : "FIRMLY", 206, Hud.H - 20, 28, Chalk.A(pale), edge);
            else if (!Over && told < .5f) Hud.Text(SAY[R.tray], 206, Hud.H - 20, 24, Chalk.A(Mathf.Clamp01(sinceLay * 3) * (1 - told * 2)), edge);
            if (Over) { float k = Ease.Back(Mathf.Clamp01((endT - .3f) * 3)); if (k > 0) { string say = R.clean == 7 ? "A PERFECT PLATE" : R.clean + (R.clean == 1 ? " CLEAN TRAY" : " CLEAN TRAYS"); Hud.Text(say, 206, Hud.H / 2 + (mid - 4.58f) * px, Mathf.Min(.58f * px, 7.2f * px / Hud.Width(say, 1)) * k /* on the slate between frame and plate: a frame may carry a picture at the top */, R.clean > 3 ? Gold : Chalk, edge); say = R.right + " HOME   " + R.wrong + " ASTRAY"; Hud.Text(say, 206, Hud.H / 2 + (mid + 4.0f) * px, Mathf.Min(19, 7.0f * px / Hud.Width(say, 1)) * k, Chalk, edge); } }
        }
    }
}
