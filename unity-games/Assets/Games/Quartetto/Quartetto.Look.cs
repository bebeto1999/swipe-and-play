using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Quartetto looks like: a little opera house, four singers who open their mouths on your notes, and a crowd that warms up.</summary>
    public sealed partial class Quartetto
    {
        // the track lies along +z: the line at z = 0, the singers at its far end; a lane is one unit wide
        float L = 8.5f, lineY = 180, tanV, camA; Vector3 eye; Mesh quad;
        static readonly Color Ink = Gfx.Hex("#1c0c30"), Gold = Gfx.Hex("#ffd348"), Red_ = Gfx.Hex("#ff3b4e"); static readonly Color[] LANE = { Gfx.Hex("#4c84ff"), Gfx.Hex("#37d65c"), Gfx.Hex("#ff8b2c"), Gfx.Hex("#ff5cab") };
        static readonly Color[] HOUSE = { Gfx.Hex("#5a49e0"), Gfx.Hex("#1c8fc4"), Gfx.Hex("#c8489a"), Gfx.Hex("#2ca874"), Gfx.Hex("#e8562e"), Gfx.Hex("#4a5ae8"), Gfx.Hex("#d89a1e") };
        readonly float[] pressed = new float[4], sing = new float[4], sulk = new float[4], red = new float[4]; readonly Spring[] hop = new Spring[4]; Color house;
        struct Fly { public int lane; public float t; } readonly List<Fly> flies = new(); string word = ""; float wordT = 9, warmT = 9; Color wordCol; float hurt, scoreBump, heartBump; int holdsSeen, slidesSeen, goldSeen; readonly Vector4[] bars = new Vector4[24];

        protected override void Build() { quad = new Mesh { name = "quad" }; quad.SetVertices(new[] { new Vector3(-.5f, -.5f), new Vector3(.5f, -.5f), new Vector3(.5f, .5f), new Vector3(-.5f, .5f) }); quad.SetTriangles(new[] { 0, 2, 1, 0, 3, 2 }, 0); quad.bounds = new Bounds(Vector3.zero, Vector3.one * 999); }
        void Dress() { for (int i = 0; i < 4; i++) { pressed[i] = sing[i] = sulk[i] = red[i] = 0; hop[i] = default; } hurt = scoreBump = heartBump = 0; flies.Clear(); word = ""; wordT = warmT = 9; wordCol = Gold; holdsSeen = slidesSeen = goldSeen = preview ? 9 : 0; house = HOUSE[preview ? 4 : 0]; Place(); }
        /// <summary>The camera stands so that on every screen the line is at four fifths of the height, as wide as the glass, and the singers' floor at two fifths.</summary>
        void Place()
        {
            const float HF = 40, LINE = -.60f, FAR = .20f, SMALL = .45f; float th = Mathf.Tan(HF / 2 * Mathf.Deg2Rad); tanV = th / Mathf.Min(cam.aspect, .72f); float d1 = 2 / (.945f * th), d2 = d1 / SMALL, y1 = LINE * tanV * d1, y2 = FAR * tanV * d2;
            L = new Vector2(d2 - d1, y2 - y1).magnitude; camA = Mathf.Atan2(y2 - y1, d2 - d1) * Mathf.Rad2Deg; Rig.hfov = HF; Rig.rot = Quaternion.Euler(camA, 0, 0); Rig.pos = eye = -(Rig.rot * new Vector3(0, y1, d1)); lineY = Hud.H * (1 + LINE) / 2;
        }
        /// <summary>Which lane is under this place of the glass, as a number from 0 to 4: along the picture's own lanes between the line and the middle of the track.</summary>
        float LaneOf(Vector2 p) { float ny = Mathf.Clamp(p.y / Hud.H * 2 - 1, -.60f, -.1f), nx = (p.x / 412 * 2 - 1) * cam.aspect; var d = Rig.rot * new Vector3(nx * tanV, ny * tanV, 1); return eye.x + d.x * (-eye.y / d.y) + 2; }
        Vector2 Spot(float lane) => Glass(new Vector3(lane - 1.5f, 0, 0));
        /// <summary>Where a point of the world is on the glass: 412 wide, y from below.</summary>
        Vector2 Glass(Vector3 w) { var p = Quaternion.Inverse(Rig.rot) * (w - eye); return new Vector2((p.x / p.z / tanV / cam.aspect + 1) * 206, (p.y / p.z / tanV + 1) * Hud.H / 2); }

        // ---- what the rules tell the picture
        void Say(string s, Color c) { word = s; wordCol = c; wordT = 0; }
        void Hit(int lane, int q)
        {
            if (q < 3 && InSong(song)) Snd.Play(TICK, .3f); sing[lane] = 1; sulk[lane] = 0; hop[lane].v += 5 + 2 * q; scoreBump = 1; flies.Add(new Fly { lane = lane }); var at = new Vector3(lane - 1.5f, .15f, 0); var c = q == 3 ? Gold : LANE[lane];
            // the better the touch, the more there is to see
            Fx.Ring(at, c, .3f, q >= 2 ? 1.5f : .9f, .28f); if (q >= 1) Fx.Burst(at, q >= 2 ? 12 : 5, c, q >= 2 ? 4.5f : 3, .14f, .45f, 3, 6); if (q >= 2) Fx.Glow(at, Color.Lerp(c, Color.white, .5f), 1.3f, .2f);
            Say(q == 3 ? "GOLD!" : q == 2 ? "PERFECT" : q == 1 ? "GREAT" : "OK", q >= 2 ? Gold : q == 1 ? Color.white : Gfx.Hex("#b9a8e0")); if (q == 3) Snd.Play(GOLD, .5f);
        }
        void Full(Tile x) { hop[x.lane].v += 6; var at = new Vector3(x.lane - 1.5f, .2f, 0); Fx.Burst(at, 16, LANE[x.lane], 5, .15f, .5f, 3, 6); Say("BRAVO", Gold); }
        void Gift() { Snd.Play(HEART, .6f); heartBump = 1; Say("A HEART BACK", Gfx.Hex("#ff7a94")); }
        void Warmer() { Snd.Play(CHEER, .45f); warmT = 0; for (int i = 0; i < 26; i++) Fx.Add(new Fx.P { pos = new Vector3(Random.Range(-3f, 3f), Random.Range(3f, 4.5f), L), vel = new Vector3(Random.Range(-1f, 1f), Random.Range(-1f, 2f), -Random.Range(0, 3f)), grav = 3.5f, drag = 1, life = 1.5f, s0 = .16f, s1 = .10f, spin = Random.Range(-8f, 8f), col = LANE[i % 4], kind = 4, add = 0, floor = -99 }); for (int i = 0; i < 4; i++) hop[i].v += 7; }
        void Puff(int lane) { Fx.Ring(new Vector3(lane - 1.5f, .1f, 0), Gfx.Hex("#8878b8"), .2f, .7f, .25f); }
        void Red(int lane) { red[lane] = 1; Say("WRONG LANE", Red_); }
        void Sad(int lane) { sulk[lane] = 1; red[lane] = Mathf.Max(red[lane], .8f); Say("MISSED", Red_); }
        void Hurt(int lane) { hurt = 1; heartBump = 1; Rig.Shake(.42f); }

        void Dance(float dt)
        {
            for (int i = 0; i < 4; i++) { pressed[i] = Mathf.Max(0, pressed[i] - dt * 5); sing[i] = Mathf.Max(0, sing[i] - dt * 3.2f); sulk[i] = Mathf.Max(0, sulk[i] - dt * .9f); red[i] = Mathf.Max(0, red[i] - dt * 2.4f); hop[i].Step(0, 2.6f, .42f, dt); }
            foreach (var x in tiles) { if (x.t > song) break; if (x.state == HELD) { int k = x.kind == Kind.Slide ? x.way[Mathf.Min(x.node, x.way.Length - 1) - 1] : x.lane; sing[k] = 1; pressed[k] = 1; if (Random.value < dt * 26) Fx.Burst(new Vector3(HoldX(x) - 1.5f, .15f, 0), 1, LANE[k], 3, .12f, .4f, 3, 5); } }
            for (int i = flies.Count - 1; i >= 0; i--) { var f = flies[i]; f.t += dt / .34f; if (f.t >= 1) { flies.RemoveAt(i); hop[f.lane].v += 1.5f; } else flies[i] = f; }
            wordT += dt; warmT += dt; hurt = Mathf.Max(0, hurt - dt * 2); scoreBump = Mathf.Max(0, scoreBump - dt * 6); heartBump = Mathf.Max(0, heartBump - dt * 2.2f); house = Color.Lerp(house, HOUSE[verses[VerseAt(song)].n % HOUSE.Length], Ease.K(2.5f, dt));
        }
        float HoldX(Tile x) => x.kind != Kind.Slide ? x.lane : Mathf.Lerp(x.way[x.node - 1], x.way[Mathf.Min(x.node, x.way.Length - 1)], Ease.S((song - x.at[x.node - 1]) / Mathf.Max(.05f, x.at[Mathf.Min(x.node, x.way.Length - 1)] - x.at[x.node - 1])));

        float Z(Tile x, float t) => (t - song - SEE) / x.lead * L;
        void Bar(float x0, float z0, float x1, float z1, float w, Color c) { z0 = Mathf.Max(z0, -1.4f); z1 = Mathf.Min(z1, L + .3f); if (z1 <= z0) return; var d = new Vector3(x1 - x0, 0, z1 - z0); Gfx.Mesh("bar", new Vector3((x0 + x1) / 2 - 1.5f, 0, (z0 + z1) / 2), Quaternion.LookRotation(d), new Vector3(w, 1, d.magnitude), c); }
        void Tip(string s, Tile x, ref int seen, int most) { float to = x.t - song; if (seen < most && x.state <= HELD && to < .75f && song < x.End) { var p = Glass(new Vector3(x.lane - 1.5f, 0, Mathf.Max(0, Z(x, x.t)))); Hud.Text(s, Mathf.Clamp(p.x, 52, 330), Mathf.Max(Hud.H - p.y - 44, Hud.H * .47f + 54), 24, Color.white, Ink); } }

        protected override void Draw()
        {
            var v = verses[VerseAt(song)]; float beats = (song - v.from) / v.spb, beat = beats - Mathf.Floor(beats), pulse = Mathf.Exp(-beat * 5), warm = Mathf.Clamp01(energy / 36); var id = Quaternion.identity; float grey = Over ? .55f : 1;
            Gfx.World(Color.Lerp(Gfx.Hex("#8d7ad8"), house, .35f), Gfx.Hex("#3a2450"), Gfx.Hex("#ffe9c0"), Gfx.Hex("#1a0c2c"), Color.black, Color.black, 90, 99); Gfx.Sun(new Vector3(.35f, -1, .55f), Gfx.Hex("#fff0d8"), 1.25f); Gfx.Lamp(new Vector3(0, 3.2f, L - .5f), 7, Color.Lerp(Gfx.Hex("#ffd9a0"), house, .3f), .5f + .5f * warm + .3f * pulse * warm);
            var m = art.extra; var lanes = new Vector4(); var reds = new Vector4(); for (int i = 0; i < 4; i++) { lanes[i] = Mathf.Max(pressed[i], sing[i] * .8f); reds[i] = red[i]; } Shader.SetGlobalVector("_Lanes", lanes); Shader.SetGlobalVector("_Red", reds); Shader.SetGlobalVector("_Show", new Vector4(pulse, warm, Real, beats));
            for (int i = 0; i < 12; i++) { float b = Mathf.Ceil(beats) + i; float z = (b * v.spb + v.from - song - SEE) / v.lead * L; bars[i] = new Vector4(z, z < L ? (Mathf.Repeat(b, v.u.bar) < .5f ? 1 : .35f) : 0, 0, 0); } Shader.SetGlobalVectorArray("_Bars", bars);
            { float far = 40, hh = 2 * far * tanV; var t = cam.transform; Gfx.Mesh(quad, Matrix4x4.TRS(eye + Rig.rot * Vector3.forward * far, Rig.rot, new Vector3(hh * cam.aspect * 1.12f, hh * 1.12f, 1)), house * grey, new Vector4(0, Hud.H * 1.12f, 1.12f, 0), m, false); }
            Gfx.Mesh(quad, Matrix4x4.TRS(new Vector3(0, 0, (L - 1.7f) / 2), Quaternion.Euler(90, 0, 0), new Vector3(4.1f, L + 1.7f, 1)), house * grey, new Vector4(1, L, 0, 0), m, false);
            Gfx.Mesh("stage", new Vector3(0, .42f, L + 1.6f), id, Vector3.one, Color.white);
            float size = 1.62f * Mathf.Clamp((Hud.H * .385f - 58 - Hud.Top) / 92, .6f, 1);
            for (int i = 0; i < 4; i++)
            {
                bool open = sing[i] > .25f && sulk[i] <= 0; float h = Mathf.Max(0, hop[i].x) * .55f, sq = Mathf.Clamp(hop[i].x * .22f, -.16f, .2f), sway = Mathf.Sin((beats + i * .25f) * Mathf.PI) * (4 + 7 * warm), low = Ease.S(sulk[i]);
                var s = new Vector3(1 - sq * .6f, 1 + sq - .14f * low + (Over ? -.10f : .05f * pulse * warm), 1 - sq * .6f) * size; Gfx.Mesh((OPEN[i, open ? 1 : 0]), new Vector3((i - 1.5f) * 1.46f, .43f + h, L + 1.0f), Quaternion.Euler(low * 16 + (Over ? 14 : 0), (1.5f - i) * 5, sway * (1 - low)), s, Color.white);
            }
            foreach (var x in tiles) DrawTile(x, id);
            foreach (var f in flies) { float w = Ease.S(f.t); var a = new Vector3(f.lane - 1.5f, .3f, .3f); var b = new Vector3((f.lane - 1.5f) * 1.46f, 1.8f, L + .4f); Gfx.Mesh("note", Vector3.Lerp(a, b, w) + Vector3.up * Mathf.Sin(w * Mathf.PI) * .9f, Rig.rot * Quaternion.Euler(0, 0, f.t * 50 - 25), Vector3.one * (1.7f - w * .5f), Color.white, default, false); }
            Words(v, beats, warm);
        }
        static readonly string[,] OPEN = { { "s0", "s0o" }, { "s1", "s1o" }, { "s2", "s2o" }, { "s3", "s3o" } };

        void DrawTile(Tile x, Quaternion id)
        {
            if (x.state == DONE) return; float z = Z(x, x.t), z1 = Z(x, x.End); if (z > L + .2f || z1 < -1.3f) return; float gone = x.state == MISSED ? Mathf.Clamp01((song - x.doneAt) * 3) : 0; if (gone >= 1) return;
            var c = LANE[x.lane]; if (x.state == MISSED) c = Color.Lerp(Color.Lerp(c, Gfx.Hex("#3a3048"), .75f), Red_, .2f); float s = 1 - gone * .4f, y = -gone * .3f;
            if (x.kind == Kind.Hold) { bool on = x.state == HELD; float a = on ? 0 : z; Bar(x.lane, a, x.lane, z1, on ? .60f : .50f, on ? Color.Lerp(c, Color.white, .35f) : c.Mul(.80f)); Gfx.Mesh("knob", new Vector3(x.lane - 1.5f, y, z1), id, Vector3.one * .86f, c); if (on) { Gfx.Mesh("tile", new Vector3(x.lane - 1.5f, 0, 0), id, Vector3.one * 1.06f, Color.Lerp(c, Color.white, .3f)); return; } }
            if (x.kind == Kind.Slide)
            {
                int from = x.state == HELD ? x.node : 1; for (int k = from; k < x.way.Length; k++) { float za = Z(x, x.at[k - 1]), xa = x.way[k - 1]; if (x.state == HELD && k == x.node) { xa = HoldX(x); za = 0; } if (Z(x, x.at[k]) > za) Bar(xa, za, x.way[k], Z(x, x.at[k]), .40f, Color.Lerp(LANE[x.way[k - 1]], Color.white, .25f).Mul(x.state == MISSED ? .4f : 1)); }
                for (int k = from; k < x.way.Length; k++) if (Z(x, x.at[k]) < L) { var kc = LANE[x.way[k]]; Gfx.Mesh("knob", new Vector3(x.way[k] - 1.5f, y, Z(x, x.at[k])), id, Vector3.one * 1.05f, x.state == MISSED ? kc.Mul(.35f) : kc); }
                if (x.state == HELD) { Gfx.Mesh("tile", new Vector3(HoldX(x) - 1.5f, 0, 0), id, Vector3.one * 1.06f, Color.white); return; }
            }
            if (z > L) return; Gfx.Mesh(x.kind == Kind.Gold ? "gold" : "tile", new Vector3(x.lane - 1.5f, y + (x.kind == Kind.Gold ? .04f + .04f * Mathf.Sin(Real * 7) : 0), z), id, Vector3.one * s, c);
        }

        void Words(in Verse v, float beats, float warm)
        {
            float H = Hud.H, top = Hud.Top + 22; if (hurt > 0) Hud.Box(206, H / 2, 440, H + 40, 1, Red_.A(hurt * .22f), Color.clear);
            Hud.Text(Score.ToString(), 206, top, 40 + 5 * scoreBump, Color.white, Ink);
            for (int i = 0; i < 3; i++) Heart(34 + i * 27, top, 1 + (heartBump > 0 && (i == hearts || i == hearts - 1) ? .35f * Mathf.Sin(heartBump * 9.4f) : 0), i < hearts);
            Hud.Text("X" + Mult, 368, top, 30 + (warmT < .4f ? 12 * Mathf.Sin(warmT * 7.8f) : 0), Mult == 4 ? Gold : Color.white, Ink); Hud.Box(368, top + 25, 54, 9, 4.5f, Ink.A(.75f), Color.clear); float part = level >= 3 ? 1 : (energy - level * 12) / 12; if (part > .04f) Hud.Box(342 + 25 * part, top + 25, 50 * part, 6, 3, Mult == 4 ? Gold : LANE[1], Color.clear);
            float since = song - v.from + 2 * v.spb; if (Over)
            {
                int done = Mathf.Max(0, VerseAt(song)); if (sung_) done = Mathf.Max(0, done - SONG.Length + 1); Hud.Box(206, H * .53f, 440, 104, 1, Ink.A(.86f), Color.clear); Hud.Text("THE SHOW IS OVER", 206, H * .53f - 20, 32, Color.white, Ink); Hud.Text(done == 0 ? $"{hits} NOTES SUNG" : done == 1 ? $"1 TUNE, {hits} NOTES" : $"{done} TUNES, {hits} NOTES", 206, H * .53f + 22, 22, Gold, Ink); return;
            }
            if (Waits) { if (waitTo - Snd.Song < WAIT - .4f) { Hud.Text("READY", 206, H * .47f, 30, Gold, Ink); for (int i = 0; i < 4; i++) { float d = 8 + 4 * Mathf.Max(0, Mathf.Sin(Real * 3 - i * .8f)); Hud.Box(170 + 24 * i, H * .47f + 32, d, d, d / 2, LANE[i], Color.clear); } } return; }
            if (since < 1.9f && (!InSong(song) || v.n == 0)) { float a = Mathf.Clamp01(Mathf.Min(since * 5, (1.9f - since) * 4)); if (v.n >= TUNES.Length && v.n % TUNES.Length == 0) Hud.Text("ENCORE!", 206, H * .47f - 34, 22, Color.white.A(a), Ink.A(a)); Hud.Text(v.u.name, 206, H * .47f, 30, Gold.A(a), Ink.A(a)); Hud.Text(v.u.by, 206, H * .47f + 28, 17, Color.white.A(a), Ink.A(a)); }
            else if (wordT < .55f) { float a = Mathf.Clamp01((.55f - wordT) * 6); Hud.Text(word, 206, H * .475f - 8 * Ease.Out(wordT * 4), (word == "PERFECT" || word == "GOLD!" ? 27 : 23) + 6 * Mathf.Exp(-wordT * 14), wordCol.A(a), Ink.A(a)); if (clean >= 8 && wordCol != Red_) Hud.Text(clean.ToString(), 206, H * .475f + 21, 18, Color.white.A(a), Ink.A(a)); }
            foreach (var x in tiles) { if (x.t > song + .9f) break; if (x.kind == Kind.Tap) { int s = preview ? 9 : hits; Tip("TAP", x, ref s, 3); } else if (x.kind == Kind.Hold) Tip("HOLD", x, ref holdsSeen, 2); else if (x.kind == Kind.Slide) Tip("GLIDE", x, ref slidesSeen, 2); else Tip("BONUS", x, ref goldSeen, 2); if (x.state >= DONE && song - x.doneAt < .02f) { if (x.kind == Kind.Hold) holdsSeen++; else if (x.kind == Kind.Slide) slidesSeen++; else if (x.kind == Kind.Gold) goldSeen++; } }
        }
        void Heart(float x, float y, float s, bool full) { var c = full ? Gfx.Hex("#f0183e") : Gfx.Hex("#3a2a52"); float d = 4, k = 2 * d * tanV / Hud.H; Gfx.Mesh(Gfx.art["heart"], Matrix4x4.TRS(eye + Rig.rot * new Vector3((x - 206) * k, (Hud.H / 2 - y) * k, d), Rig.rot, Vector3.one * (27 * k * s)), c, default, null, false); }
    }
}
