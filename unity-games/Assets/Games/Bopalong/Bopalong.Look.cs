using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Bopalong looks like: a striped ball, a road of little drums high in the sky, and a new sky with every song.</summary>
    public sealed partial class Bopalong
    {
        // the road lies along +z, the ball always at z = 0
        float L = 15, V = 5, tanV; Vector3 eye; Mesh quad;
        static readonly Color Ink = Gfx.Hex("#1a1440"), Gold = Gfx.Hex("#ffd348"), Red_ = Gfx.Hex("#ff3b4e");
        static readonly Color[] VOICE = { Gfx.Hex("#ff8b2c"), Gfx.Hex("#4fd8ff"), Gfx.Hex("#ffd022"), Gfx.Hex("#58e070"), Gfx.Hex("#c98bff"), Gfx.Hex("#ff5470") };
        static readonly Color[] TONE = { Gfx.Hex("#ff4a5c"), Gfx.Hex("#ff8b2c"), Gfx.Hex("#ffc81e"), Gfx.Hex("#3fd063"), Gfx.Hex("#22c4d8"), Gfx.Hex("#4c84ff"), Gfx.Hex("#b45cff") };
        struct Sky { public Color top, mid, low, sun, puff; public float night, sunX; public string[] things; }
        static Sky W(string a, string b, string c, string s, string p, float night, float x, params string[] things) => new() { top = Gfx.Hex(a), mid = Gfx.Hex(b), low = Gfx.Hex(c), sun = Gfx.Hex(s), puff = Gfx.Hex(p), night = night, sunX = x, things = things };
        static readonly Sky[] SKY =
        {
            W("#2f8df0", "#9fe0ff", "#5fb4f4", "#fff6c8", "#ffffff", 0, -.5f, "cloud", "balloon", "cloud"), W("#14a7b8", "#c9f7d8", "#3cc7b4", "#fffbe0", "#f4fff4", 0, .55f, "isle", "cloud", "balloon"),
            W("#5a3cc4", "#ffb27a", "#b8509c", "#fff0b0", "#ffd9c4", .15f, .1f, "balloon", "isle", "cloud"), W("#8a3ab8", "#ffc08a", "#7a3cae", "#fff3b8", "#ffb0a0", .1f, -.35f, "isle", "lantern", "cloud"),
            W("#0f1550", "#5a4bc8", "#22237a", "#e8efff", "#7a78d8", 1, .5f, "lantern", "isle", "lantern"), W("#1c0a3c", "#c03c9c", "#3a1260", "#ffd0f0", "#8a3a9c", .9f, -.45f, "lantern", "cloud", "balloon"),
            W("#0c4a6a", "#7af0c8", "#0e6e7c", "#f4ffe0", "#a8f4e0", .45f, .2f, "isle", "balloon", "lantern"),
        };
        Sky SkyOf(Verse v) => SKY[(v.i + (v.k - v.i) / 2) % SKY.Length]; // a sky for every song, and another one the next time round
        Color skyTop, skyMid, skyLow, sun, puff; float night, sunX; readonly Vector3[] trail = new Vector3[16]; int trailN; float trailT, roll, flash, hurt, scoreBump, starBump, cloudBump, warmT, wordT, turnT, moved; Spring squash; Tile ringed; string word = ""; Color wordCol;

        protected override void Build() { quad = new Mesh { name = "quad" }; quad.SetVertices(new[] { new Vector3(-.5f, -.5f), new Vector3(.5f, -.5f), new Vector3(.5f, .5f), new Vector3(-.5f, .5f) }); quad.SetTriangles(new[] { 0, 2, 1, 0, 3, 2 }, 0); quad.bounds = new Bounds(Vector3.zero, Vector3.one * 999); }
        void Dress() { trailN = 0; System.Array.Clear(trail, 0, trail.Length); trailT = roll = flash = hurt = scoreBump = starBump = cloudBump = moved = 0; warmT = wordT = turnT = 9; squash = default; word = ""; wordCol = Gold; Blend(SkyOf(verses[0]), 1); Place(); by = 3; }
        void Blend(in Sky s, float k) { skyTop = Color.Lerp(skyTop, s.top, k); skyMid = Color.Lerp(skyMid, s.mid, k); skyLow = Color.Lerp(skyLow, s.low, k); sun = Color.Lerp(sun, s.sun, k); puff = Color.Lerp(puff, s.puff, k); night = Mathf.Lerp(night, s.night, k); sunX = Mathf.Lerp(sunX, s.sunX, k); }
        /// <summary>On every screen the ball lands at 72 % of the height, the road is as wide as the glass there, and ends just under the horizon: so three drums ahead are always in sight.</summary>
        void Place()
        {
            const float HF = 40, LINE = -.45f, SMALL = .33f; float FAR = Hud.H < 600 ? .30f : .40f; float th = Mathf.Tan(HF / 2 * Mathf.Deg2Rad); tanV = th / Mathf.Min(cam.aspect, .72f); float d1 = 2.45f / (.96f * th), d2 = d1 / SMALL, y1 = LINE * tanV * d1, y2 = FAR * tanV * d2;
            L = new Vector2(d2 - d1, y2 - y1).magnitude; V = L / SEE_T; Rig.hfov = HF; Rig.rot = Quaternion.Euler(Mathf.Atan2(y2 - y1, d2 - d1) * Mathf.Rad2Deg, 0, 0); Rig.pos = eye = -(Rig.rot * new Vector3(0, y1, d1));
        }
        float Z(float t) => (t - song) * V;
        Vector2 Glass(Vector3 w) { var p = Quaternion.Inverse(Rig.rot) * (w - eye); return new Vector2((p.x / p.z / tanV / cam.aspect + 1) * 206, (p.y / p.z / tanV + 1) * Hud.H / 2); }

        // ---- what the rules tell the picture
        void Say(string s, Color c) { word = s; wordCol = c; wordT = 0; }
        Color Tone(Tile k) => k.side != 0 ? VOICE[k.fork.voice[k.side < 0 ? 0 : 1]] : TONE[(k.midi % 7 + 7) % 7];
        void Bounce(Tile k, int q)
        {
            squash.v -= k.kind == Kind.Pad ? 9 : 6; if (k.kind == Kind.Pad && !k.intro) Snd.Play(SPRING, .35f, k == tiles[^1] ? .9f : 1); if (k.intro) return; var c = Tone(k); var at = new Vector3(k.hitX, .08f, 0);
            // the better the landing, the more there is to see and to hear
            if (q == 2) { scoreBump = 1; Fx.Ring(at, Color.Lerp(c, Color.white, .4f), .3f, 1.5f + .03f * Mathf.Min(streak, 20), .3f); Fx.Burst(at, 8 + Mathf.Min(streak, 16), c, 4.2f, .13f, .45f, 3, 8, 1, Vector3.up, .8f); Fx.Glow(at, Color.Lerp(c, Color.white, .5f), 1.1f, .2f); Say("PERFECT", Gold); if (streak % 10 == 0) { flash = .6f; Rig.Shake(.12f); } }
            else if (q == 1) { Fx.Ring(at, c, .25f, .9f, .25f); Say("GOOD", Color.white); } else { Snd.Play(WOBBLE, .3f); Fx.Burst(at, 4, Color.white, 2, .1f, .3f, 0, 6, 0); Say("JUST", Gfx.Hex("#ffb0a0")); }
        }
        void Spark(bool fine) { Fx.Burst(new Vector3(bx, .1f, 0), fine ? 3 : 1, fine ? Gold : Color.white, 3, .11f, .35f, 3, 6, 1, Vector3.up, .8f); }
        void Turned(Fork f, int side) { turnT = 0; flash = .5f; Snd.Play(TURN, .45f); Say(side == f.starry ? "MORE STARS" : "WIDE ROAD", VOICE[voice]); Fx.Burst(new Vector3(side * 1.22f, .4f, 0), 24, VOICE[voice], 6, .16f, .6f, 3, 6); }
        void Warmer() { warmT = 0; for (int i = 0; i < 26; i++) Fx.Add(new Fx.P { pos = new Vector3(Random.Range(-3f, 3f), Random.Range(2f, 4f), Random.Range(3f, 7f)), vel = new Vector3(Random.Range(-1f, 1f), Random.Range(0, 2f), -Random.Range(0, 3f)), grav = 3.5f, drag = 1, life = 1.4f, s0 = .15f, s1 = .10f, spin = Random.Range(-8f, 8f), col = TONE[i % 7], kind = 4, add = 0, floor = -99 }); }
        void Saved(float x) { Snd.Play(CLOUD, .8f); cloudBump = 1; hurt = .5f; Rig.Shake(.3f); Say("SAVED!", Color.white); Fx.Burst(new Vector3(x, 0, 0), 26, Color.white, 4, .35f, .7f, 0, 1, 0); }
        void NewCloud() { Snd.Play(CLOUD, .5f, 1.3f); cloudBump = 1; Say("A CLOUD TO CATCH YOU", Color.white); }
        void Got(Star s) { starBump = 1; Snd.Play(STAR, .32f, Snd.Step5(starSum % 5), .02f); var at = new Vector3(s.x, s.y, 0); Fx.Burst(at, 9, Gold, 4, .13f, .4f, 3, 5); Fx.Glow(at, Gold, .8f, .2f); }
        void Fell() { hurt = 1; Rig.Shake(.5f); Say("", Color.white); }

        void Dance(float dt)
        {
            var k = cur; bool on = k != null && song <= k.End; if (stopped) by -= (1.5f + 16 * fallT) * dt; else if (k == null) by = Mathf.Max(.24f, .24f + (next.t - song) * 9); else if (on || next == null) by = .24f + (k.q < 0 ? 0 : 0); else { float d = next.t - k.End, u = Mathf.Clamp01((song - k.End) / d); by = Arc(d, u, k.kind == Kind.Pad && k.state == LANDED, k.kind == Kind.Drum ? k.boost : 1); if (k.flies && k.starry && u > .5f && ringed != k) { ringed = k; flash = 1; Rig.Shake(.1f); Fx.Ring(new Vector3(bx, by, 0), Gold, .6f, 3.2f, .5f); Fx.Burst(new Vector3(bx, by, 0), 30, Gold, 6, .16f, .7f, 3, 6); } }
            squash.Step(0, 3.2f, .4f, dt); roll += dt * (on && k != null && k.kind == Kind.Glide ? V / .26f : 6.5f); if (song > savedAt && song > autoTo && savedAt > -5) savedAt = -9;
            trailT += dt; for (int i = 0; i < trailN; i++) trail[i].z -= stopped ? 0 : V * dt; if (trailT > .022f) { trailT = 0; for (int i = trail.Length - 1; i > 0; i--) trail[i] = trail[i - 1]; trail[0] = new Vector3(bx, by, 0); trailN = Mathf.Min(trailN + 1, trail.Length); }
            flash = Mathf.Max(0, flash - dt * 3); hurt = Mathf.Max(0, hurt - dt * 1.8f); scoreBump = Mathf.Max(0, scoreBump - dt * 6); starBump = Mathf.Max(0, starBump - dt * 4); cloudBump = Mathf.Max(0, cloudBump - dt * 1.2f); warmT += dt; wordT += dt; turnT += dt; moved += Mathf.Abs(bx - bxWas);
            Blend(SkyOf(verses[VerseAt(song)]), Ease.K(2.4f, dt));
        }

        protected override void Draw()
        {
            var v = verses[VerseAt(song)]; float beat = v.Beat(song); var kick = v.u.Last(beat, true); var clap = v.u.Last(beat, false); hill = Hill(song); snare = Mathf.Exp(-clap.ago * 9) * clap.how; float pulse = Mathf.Exp(-kick.ago * 9) * kick.how, warm = Mathf.Clamp01(energy / 36), grey = Over ? .75f : 1; var id = Quaternion.identity;
            Gfx.World(Color.Lerp(skyMid, Color.white, .25f).Mul(.62f), Color.Lerp(skyLow, Color.white, .1f).Mul(.55f), Color.Lerp(sun, Color.white, .3f), Color.Lerp(skyTop, Ink, .4f), skyMid, skyMid, 90, 99); Gfx.Sun(new Vector3(-sunX * .7f, -1, .45f), Color.Lerp(sun, Color.white, .5f), .92f - .22f * night); Gfx.Lamp(new Vector3(bx, by + .2f, -.2f), 2.6f, VOICE[voice], .25f + .8f * night + .6f * warm);
            var mat = art.extra; mat.SetColor("_Top", skyTop * grey); mat.SetColor("_Mid", skyMid * grey); mat.SetColor("_Low", skyLow * grey); mat.SetColor("_Sun", sun); mat.SetColor("_Puff", puff * grey); mat.SetVector("_Show", new Vector4(night, sunX, Real, song * V / L)); mat.SetVector("_Beat", new Vector4(pulse * (.3f + .7f * warm), warm, flash, 0));
            { float far = 60, hh = 2 * far * tanV; Gfx.Mesh(quad, Matrix4x4.TRS(eye + Rig.rot * Vector3.forward * far, Rig.rot, new Vector3(hh * cam.aspect * 1.12f, hh * 1.12f, 1)), Color.white, new Vector4(0, Hud.H * 1.12f, 1.12f, 0), mat, false); }
            Things(); Tile a = null; foreach (var k in tiles) { if (k.t - song > SEE_T + .3f) break; DrawTile(k, a, pulse, warm); if (k.state != GONE && k.side <= 0) a = k; }
            foreach (var s in stars) { float z = Z(s.t); if (z > L) break; if (s.taken || z < -1.5f || s.side != 0 && s.fork.chosen == -s.side) continue; float f = Mathf.Clamp01((L - z) / 1.5f) * (s.lost ? .6f : 1); Gfx.Mesh("star", new Vector3(s.x, s.y + Hill(s.t) - hill + .05f * Mathf.Sin(Real * 5 + s.t * 3), z), Quaternion.Euler(0, 42 * Mathf.Sin(Real * 3 + s.t * 2), 0), Vector3.one * f, Color.white, default, false); }
            // the ball, its ribbon and its shadow: what lies under it is where it will come down
            var rib = VOICE[voice]; for (int i = 1; i < trailN; i++) { float f = 1 - (float)i / trail.Length; Fx.Line(trail[i - 1], trail[i], (.05f + .13f * f) * (1 + .5f * warm), rib.A(f * f * (.35f + .4f * warm)), 0, .6f); }
            if (!stopped) { Fx.Flat(new Vector3(bx, .05f, 0), Vector3.up, .42f - .06f * Mathf.Min(by, 2.5f), Ink.A(.55f), 0, 0); Fx.Flat(new Vector3(bx, .06f, 0), Vector3.up, .30f, Color.white.A(.35f), 2, 0); }
            float sq = Mathf.Clamp(squash.x * .5f, -.34f, .3f); if (by > -9) Gfx.Mesh(art["ball"], Matrix4x4.TRS(new Vector3(bx, by + sq * .12f, 0), id, new Vector3(1 - sq * .5f, 1 + sq, 1 - sq * .5f) * 1.18f) * Matrix4x4.Rotate(Quaternion.Euler(roll * Mathf.Rad2Deg, 0, (bxWas - bx) * 60)), Color.white);
            if (song < autoTo && savedAt > -5) Gfx.Mesh("cloud", new Vector3(bx, by - .42f, 0), id, new Vector3(.62f, .5f, .6f), Color.white, default, false);
            Words(v, warm);
        }
        void Things()
        {
            const float STEP = 3.4f; float way = song * V; int first = Mathf.FloorToInt(way / STEP) - 1; for (int i = first; i < first + (int)(L * 1.5f / STEP) + 2; i++)
            {
                float z = i * STEP - way, r = Hash(i, 1), r2 = Hash(i, 2), side = (i & 1) == 0 ? 1 : -1; var w = SkyOf(verses[VerseAt(song + z / V)]); string what = w.things[(int)(Hash(i, 3) * 2.99f)]; float s = (what == "balloon" ? 1.5f : what == "isle" ? 1.5f : what == "lantern" ? .8f : 1.7f) * (.8f + .6f * r) * Mathf.Clamp01((L * 1.5f - z) / 3);
                Gfx.Mesh(what, new Vector3(side * (3.9f + 3.2f * r), -1.9f + 2.9f * r2 + .15f * Mathf.Sin(Real + i), z), Quaternion.Euler(0, r2 * 360 * (what == "cloud" ? 0 : 1), 3 * Mathf.Sin(Real * .8f + i)), Vector3.one * s, what == "cloud" ? puff : TONE[(i % 7 + 7) % 7], default, false);
            }
        }
        static float Hash(int i, int k) { float x = Mathf.Sin(i * 12.9898f + k * 78.233f) * 43758.547f; return x - Mathf.Floor(x); }

        float hill, snare;
        void DrawTile(Tile k, Tile a, float pulse, float warm)
        {
            float z = Z(k.t), z1 = Z(k.End), age = song - k.doneAt; if (z1 < -3.4f || z > L) return; float s = Ease.Back(Mathf.Clamp01((L - z) / 1.6f)), y = Hill(k.t) - hill; var c = Tone(k); bool off = k.state == GONE; if (off) { y -= 7 * age * age; s *= Mathf.Clamp01(1 - age * 1.2f); if (s <= 0) return; }
            if (k.state == LANDED && age >= 0 && k.kind != Kind.Glide) y -= (k.kind == Kind.Pad ? .30f : .16f) * Mathf.Exp(-age * 7) * Mathf.Cos(age * 22); if (z < -1) y -= (z + 1) * (z + 1) * .35f; if (k.state == MISSED) c = Color.Lerp(c, Red_, .6f);
            // a faint line of beads shows the way to it
            if (a != null && k.state == WAITS && k.t > song && k.side <= 0 && a.End < k.t) { for (int side = k.side < 0 ? -1 : 0; side <= (k.side < 0 ? 1 : 0); side += 2) for (int q = 1; q < 4; q++) { float u = q * .25f, zz = Mathf.Lerp(Z(a.End), z, u); if (zz > .1f) Fx.Flat(new Vector3(Mathf.Lerp(a.kind == Kind.Glide ? a.x1 : a.x, k.side < 0 ? (side < 0 ? k.x : k.x + (k.fork.t == k.t ? 2.1f : 2.44f)) : k.x, u), Hill(song + zz / V) - hill, zz), Vector3.up, .09f, Color.white.A(.5f), 0, .4f); if (k.side == 0 && q == 3) side = 9; } }
            float x = k.X(song), w = k.half / .6f * s, lit = k.state == LANDED ? Mathf.Exp(-Mathf.Max(0, age) * 5) : 0; c = Color.Lerp(c, Color.white, Mathf.Max(.45f * lit, k.state == WAITS ? .38f * snare : 0));
            if (k.fork != null && k.fork.t == k.t && !off && z > -1.5f) { Gfx.Mesh("gate", new Vector3(k.x, y, z + .1f), Quaternion.identity, new Vector3(1, 1, 1) * s, VOICE[k.fork.voice[k.side < 0 ? 0 : 1]], default, false); if (k.starry) for (int i = -1; i <= 1; i++) Gfx.Mesh("star", new Vector3(k.x + i * .42f, y + 2.05f - .12f * i * i, z), Quaternion.Euler(0, 0, -i * 14), Vector3.one * (1.25f * s), Color.white, default, false); }
            if (k.kind == Kind.Glide)
            {
                int n = Mathf.Max(3, Mathf.RoundToInt(k.len * V / .46f)); for (int i = 0; i <= n; i++) { float t = Mathf.Lerp(k.t, k.End, (float)i / n), zz = Z(t); if (zz > L || zz < -3) continue; bool past = t < song && k.state == LANDED; float pop = past ? Mathf.Exp(-(song - t) * 7) : 0; Gfx.Mesh("key", new Vector3(k.X(t), y + Hill(t) - Hill(k.t) - .10f * pop - (zz < -1 ? (zz + 1) * (zz + 1) * .35f : 0), zz), Quaternion.identity, new Vector3(k.half * 2 * (off ? s : 1), 1, 1), Color.Lerp(k.side != 0 ? c : TONE[(i + k.midi) % 7], Color.white, .7f * pop), default, i % 2 == 0); } return;
            }
            float hum = k.state == WAITS ? .03f * pulse * warm : 0; Gfx.Mesh(k.kind == Kind.Pad ? "spring" : "drum", new Vector3(x, y, z), Quaternion.identity, new Vector3(w * (1 + hum), s * (k.half < .45f ? 1.25f : 1), Mathf.Min(w, 1.05f) * (1 + hum)), c);
            // the ring in the air on the way into the next song
            if (k.flies && k.starry && next is { } && VerseAt(k.End) >= 0) { var to = verses[Mathf.Min(verses.Count - 1, VerseAt(k.t) + 1)]; float d = to.from - k.t, zz = Z(k.t + d / 2); if (d > 0 && zz > -1.5f && zz < L) Gfx.Mesh("gate", new Vector3(k.x / 2, Arc(d, .5f, true) - 1.75f + Hill(k.t + d / 2) - hill, zz), Quaternion.identity, new Vector3(1.6f, 1.6f, 1.6f) * Mathf.Clamp01((L - zz) / 1.6f), Gold, default, false); }
            if (k.kind == Kind.Moving && !off) for (int i = -1; i <= 1; i += 2) Gfx.Mesh("wing", new Vector3(x + i * k.half * .92f, y - .15f, z), Quaternion.Euler(0, i < 0 ? 180 : 0, 18 + 26 * Mathf.Sin(Real * 13)), Vector3.one * s, Color.white, default, false);
        }

        void Icon(string mesh, float x, float y, float size, Color c, float turn = 0) { float d = 4, k = 2 * d * tanV / Hud.H; Gfx.Mesh(art[mesh], Matrix4x4.TRS(eye + Rig.rot * new Vector3((x - 206) * k, (Hud.H / 2 - y) * k, d), Rig.rot * Quaternion.Euler(0, turn, 0), Vector3.one * (size * k)), c, default, null, false); }
        void Words(Verse v, float warm)
        {
            float H = Hud.H, top = Hud.Top + 22, line = Mathf.Max(top + 47, H * .215f); if (hurt > 0) Hud.Box(206, H / 2, 440, H + 40, 1, Red_.A(hurt * .16f), Color.clear);
            string points = Score.ToString(); Hud.Text(points, 214, top, Mathf.Min(40, 160 / Hud.Width(points, 1)) + 5 * scoreBump, Color.white, Ink); Icon("star", 28, top, 56 + 14 * starBump, Color.white, 20 * Mathf.Sin(Real * 2)); Hud.Text(cloud > 0 ? "FULL" : starCount.ToString(), 48, top, cloud > 0 ? 16 : 24 + 4 * starBump, Gold, Ink, 0);
            bool has = Rescue; Icon("cloud", 36, top + 34, (has ? 30 : 24) + 10 * Mathf.Sin(cloudBump * 9.4f) * cloudBump, has ? Color.white : Color.Lerp(skyTop, Ink, .5f)); if (!has) { Hud.Box(84, top + 34, 50, 8, 4, Ink.A(.6f), Color.clear); float f = starCount / (float)price; if (f > .04f) Hud.Box(60 + 23 * f, top + 34, 46 * f, 5, 2.5f, Gold, Color.clear); }
            Hud.Text("X" + Mult, 368, top, 30 + (warmT < .4f ? 12 * Mathf.Sin(warmT * 7.8f) : 0), Mult == 4 ? Gold : Color.white, Ink); Hud.Box(368, top + 25, 54, 9, 4.5f, Ink.A(.6f), Color.clear); float part = level >= 3 ? 1 : (energy - level * 12) / 12; if (part > .04f) Hud.Box(342 + 25 * part, top + 25, 50 * part, 6, 3, Mult == 4 ? Gold : TONE[3], Color.clear);
            if (Over) { Hud.Box(206, H * .45f, 440, 104, 1, Ink.A(.86f), Color.clear); Hud.Text("OFF THE ROAD", 206, H * .45f - 20, 32, Color.white, Ink); Hud.Text(v.n == 0 ? $"{landed} HOPS, {starSum} STARS" : $"{v.n + 1} SONGS, {landed} HOPS", 206, H * .45f + 20, 21, Gold, Ink); return; }
            if (Waits) { if (waitTo - Snd.Song < WAIT - .4f) { Hud.Text("READY", 206, line, 28, Gold, Ink); for (int i = 0; i < 3; i++) { float d = 9 + 4 * Mathf.Max(0, Mathf.Sin(Real * 3 - i)); Hud.Box(182 + 24 * i, line + 30, d, d, d / 2, Color.white, Ink); } } return; }
            Fork near = null; foreach (var f in forks) if (f.chosen == 0 && f.t - song < 2.7f) { near = f; break; }
            float since = song - v.from + .9f; if (near != null) { float a = Mathf.Clamp01((2.7f - near.t + song) * 4); for (int i = 0; i < 2; i++) { bool mine = bx < 0 == (i == 0); string name = near.starry == i * 2 - 1 ? "MORE STARS" : "WIDE ROAD"; Hud.Text(name, 106 + 200 * i, line, Mathf.Min(mine ? 25 : 21, (mine ? 178 : 160) / Hud.Width(name, 1)), VOICE[near.voice[i]].A(a), Ink.A(a)); } }
            else if (since > 0 && since < 2.1f && turnT > .7f && !v.again) { float a = Mathf.Clamp01(Mathf.Min(since * 5, (2.1f - since) * 4)); Hud.Text(v.u.name, 206, line, 22, Gold.A(a), Ink.A(a)); }
            else if (wordT < .6f && word != "") { float a = Mathf.Clamp01((.6f - wordT) * 6); Hud.Text(word, 206, line, (word == "PERFECT" ? 27 : 24) + 6 * Mathf.Exp(-wordT * 14), wordCol.A(a), Ink.A(a)); if (streak >= 3 && word == "PERFECT") Hud.Text(streak + " IN A ROW", 206, line + 23, 15, Color.white.A(a), Ink.A(a)); }
            if (!preview && moved < 2.2f && song < 6) { float w = Mathf.Sin(Real * 3.2f), y = H * .875f; Hud.Text("SLIDE TO STEER", 206, y, 24, Color.white, Ink); Hud.Box(206, y + 26, 150, 6, 3, Color.white.A(.45f), Color.clear); Hud.Box(206 + 62 * w, y + 26, 22, 22, 11, Color.white, Ink); }
        }
    }
}
