using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>What Colour Match looks and sounds like: jelly patches on a paper sky, eyes that follow the finger, and a family of finished monsters below.</summary>
    public sealed partial class ColourMatch
    {
        static readonly Color Ink = Gfx.Hex("#2b1748"), Gold = Gfx.Hex("#ffe14a"); static readonly Color[] JELLY = { Gfx.Hex("#ff4560"), Gfx.Hex("#ffc21f"), Gfx.Hex("#35c866"), Gfx.Hex("#2f8dff"), Gfx.Hex("#a452f5") };
        enum Sfx { Pick = 1, Splash, Join, No, Glad, Wish, Wash, Tick, Up, Come, Hop }
        struct Mini { public int c; public float t; public bool crowned; } readonly List<Mini> family = new();
        Mesh quad; Texture2D cells; readonly Color32[] px = new Color32[12 * 12]; int[] back = new int[0], front = new int[0]; Vector2 waveAt; float waveR = 99, waveTo, waveAmp; Spring sqx, sqy; float cellPx = 50, U = 50, dist = 14, wordsT = 9, wordsBig, bump, blink = 2, sad; string words = ""; Vector2 centre; Vector3 look; int note;
        static readonly int CellsId = Shader.PropertyToID("_Cells"), BodyId = Shader.PropertyToID("_Body"), WaveId = Shader.PropertyToID("_Wave"), ClockId = Shader.PropertyToID("_Clock"), FromId = Shader.PropertyToID("_From");

        protected override void Build()
        {
            quad = new Mesh { vertices = new[] { new Vector3(-.5f, -.5f), new Vector3(-.5f, .5f), new Vector3(.5f, .5f), new Vector3(.5f, -.5f) }, triangles = new[] { 0, 1, 2, 0, 2, 3 }, name = "quad" };
            cells = new Texture2D(12, 12, TextureFormat.RGBA32, false, true) { filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp }; for (int i = 0; i < N; i++) Shader.SetGlobalColor("_J" + i, JELLY[i]);
            Gfx.World(Gfx.Hex("#dfeaff"), Gfx.Hex("#b9a4d8"), Gfx.Hex("#ffffff"), Gfx.Hex("#5a3f9a").Mul(.35f), Gfx.Hex("#dfe9ff"), Gfx.Hex("#dfe9ff"), 60, 200); Gfx.Sun(new Vector3(.35f, -.75f, .62f), Gfx.Hex("#fff3dd"), 1.05f, .5f); Gfx.Lamp(Vector3.one * 999, 1, Color.black, 0);
        }
        void LookBegin() { sqx = sqy = new Spring { x = 1 }; waveR = 99; waveAmp = waveTo = wordsBig = 0; waveAt = default; root = default; System.Array.Clear(px, 0, px.Length); wordsT = 9; bump = 0; blink = 2; sad = 0; note = 0; look = Vector3.zero; words = ""; Place(); }

        // ------------------------------------------------------------------ places: a fixed camera, bodies as large as the screen lets them be
        float TopY => Hud.Top + 18; float BodyTop => TopY + 66; float BodyLow => Hud.H - Mathf.Max(92, Hud.H * .17f);
        void Place()
        {
            Rig.hfov = 30; Rig.pos = new Vector3(0, 0, -dist); Rig.rot = Quaternion.identity; float asp = 412 / Hud.H; U = 412 / (2 * dist * Mathf.Tan(15 * Mathf.Deg2Rad) * asp / Mathf.Min(asp, .72f));
            if (W > 0) { cellPx = Mathf.Min(66, Mathf.Min(312f / W, (BodyLow - BodyTop) / (H + 1.35f))); centre = new Vector2(181, (BodyTop + BodyLow) / 2 + cellPx * .22f); }
        }
        /// <summary>Where something must stand at depth z to be seen at this place of the picture (y from above).</summary>
        Vector3 Spot(float x, float y, float z = 0) { float k = (dist + z) / dist / U; return new Vector3((x - 206) * k, (Hud.H / 2 - y) * k, z); }
        /// <summary>The middle of a cell on the glass, y from below as fingers have it.</summary>
        Vector2 Glass(int i) => new(centre.x + (i % W - (W - 1) * .5f) * cellPx, Hud.H - centre.y + (i / W - (H - 1) * .5f) * cellPx);
        int Cell(Vector2 p, bool near)
        {
            float x = (p.x - centre.x) / cellPx + W * .5f, y = (p.y - (Hud.H - centre.y)) / cellPx + H * .5f; int i = At(Mathf.FloorToInt(x), Mathf.FloorToInt(y)); if (i >= 0 && on[i]) return i; if (!near) return -1;
            int best = -1; float d = .6f; for (int k = 0; k < col.Length; k++) if (on[k]) { float e = new Vector2(Mathf.Max(0, Mathf.Abs(k % W + .5f - x) - .5f), Mathf.Max(0, Mathf.Abs(k / W + .5f - y) - .5f)).magnitude; if (e < d) { d = e; best = k; } } return best;
        }
        Vector3 In(float c, float r, float z = -.3f) { float s = cellPx / U; return root + new Vector3((c - (W - 1) * .5f) * s * sqx.x, ((r + .5f) * sqy.x - H * .5f) * s, z * s); }
        Vector3 root;

        // ------------------------------------------------------------------ what the rules tell the picture
        void Arrive() { back = (int[])col.Clone(); front = (int[])col.Clone(); waveR = 99; waveAmp = 0; note = 0; sqx = new Spring { x = .8f }; sqy = new Spring { x = 1.25f }; Snd.Play((int)Sfx.Come, .5f); }
        void Touched(int cell) { Snd.Play((int)Sfx.Pick, .5f, Snd.Step5(col[cell])); sqy.v += .4f; }
        void Nothing(int cell) { Snd.Play((int)Sfx.No, .4f); sqx.v += .8f; }
        void Wave(int[] into, int entry, int c) { System.Array.Copy(front, back, back.Length); foreach (int q in into) front[q] = c; waveAt = new Vector2(entry % W + .5f, entry / W + .5f); waveR = 0; waveTo = 0; foreach (int q in into) waveTo = Mathf.Max(waveTo, (new Vector2(q % W + .5f, q / W + .5f) - waveAt).magnitude + .9f); waveAmp = 1; }
        void Splash(int[] into, int c, int joined)
        {
            float s = cellPx / U; Snd.Play((int)Sfx.Splash, .75f, 1.15f - .02f * into.Length); for (int i = 0; i < Mathf.Min(joined, 6); i++) Snd.Play((int)Sfx.Join, .34f, Snd.Step5(note++), 0); sqx.v += .9f; sqy.v -= 1.3f; Rig.Shake(.10f + .012f * into.Length);
            var at = In(waveAt.x - .5f, waveAt.y - .5f, -.6f); Fx.Burst(at, 12 + into.Length, JELLY[c], 5.5f * s * 2, .17f * s * 2, .6f, 4, 9, 0, Vector3.back * .3f, 1, 1.2f); Fx.Ring(at, Color.Lerp(JELLY[c], Color.white, .5f), .2f * s, waveTo * s, .35f);
            if (joined >= 3) Say(joined == 3 ? "NICE!" : joined == 4 ? "GREAT!" : "WOW!", .1f * joined);
        }
        void Sad() { sad = 1.1f; Say(splashes > 0 ? "TOO FEW DROPS" : "OUT OF PAINT", -.3f); wordsUp = true; Hud.PopHud("-" + LOST + "S", 62, TopY + 32, 20, JELLY[0], Ink, 1.2f, -10); Snd.Play((int)Sfx.Wash, .7f); }
        void Washed() { System.Array.Copy(front, back, back.Length); System.Array.Copy(first, front, front.Length); waveAt = new Vector2(W * .5f, H + .5f); waveR = 0; waveTo = H + 2; waveAmp = .6f; sqy.v -= 1; }
        void Happy(int points, float more, int c)
        {
            sqy.v += 4.5f; bump = 1; Snd.Play((int)Sfx.Glad, .8f); if (wished) Snd.Play((int)Sfx.Wish, .7f); Say(wished ? "JUST AS WISHED!" : streak >= 3 ? streak + " IN A ROW!" : "ONE COLOUR!", wished ? .5f : .2f);
            Hud.PopHud("+" + points, 206, TopY + 38, 24, Gold, Ink, 1.2f, 10); Hud.PopHud("+" + Mathf.RoundToInt(more) + "S", 62, TopY + 32, 20, Color.white, Ink, 1.2f, 10);
            for (int i = 0; i < (wished ? 46 : 24); i++) Fx.Add(new Fx.P { pos = In(Random.Range(-.5f, W - .5f), Random.Range(0f, H), -1), vel = new Vector3(Random.Range(-3f, 3f), Random.Range(1f, 6f), 0), grav = 7, drag = .8f, life = 1.3f, s0 = .13f, s1 = .08f, spin = Random.Range(-8f, 8f), col = wished ? Color.Lerp(JELLY[i % 5], Color.white, .15f) : Color.Lerp(JELLY[c], Color.white, .3f), kind = wished ? 6 : 4, add = 0, floor = -9999 });
        }
        void Tick() => Snd.Play((int)Sfx.Tick, .6f, left < 2 ? 1.25f : 1);
        void Finish() { sad = wordsT = 9; Snd.Play((int)Sfx.Up, .8f); Snd.Duck(.35f, 1, .3f); mine.on = other.on = false; }
        void Say(string s, float big) { words = s; wordsT = 0; wordsBig = big; wordsUp = false; } bool wordsUp;

        void Lively(float dt)
        {
            wordsT += dt; bump = Mathf.Max(0, bump - dt * 2.4f); sad = Mathf.Max(0, sad - dt); blink -= dt; if (blink < -.14f) blink = Random.Range(1.4f, 3.6f); sqx.Step(1, 2.6f, .20f, dt); sqy.Step(1, 2.4f, .18f, dt); waveR += dt * (5 + waveTo * 2.4f); waveAmp = Mathf.Max(0, waveAmp - dt * 1.9f); for (int i = 0; i < family.Count; i++) { var m = family[i]; m.t += dt; family[i] = m; }
            Vector3 to = default; Vector2 f = finger.held ? finger.pos : bot.on ? Vector2.Lerp(bot.a, bot.b, bot.t / .3f) : new Vector2(181, Hud.H * .4f); var eye = Glass(eyeA.x + eyeA.y * W); to = Vector2.ClampMagnitude((f - eye) / 160, 1); look = Vector3.Lerp(look, to, Ease.K(12, dt));
            float s = cellPx / U, u = phase == Phase.Comes ? 1 - Ease.Back(phaseT / .42f) : phase == Phase.Goes ? Ease.In(phaseT / .3f) : 0; var home = Spot(centre.x, centre.y); root = home; float jump = phase == Phase.Glad ? Mathf.Abs(Mathf.Sin(phaseT / .85f * 6.283f)) * .9f * s : 0; root.y += jump;
            if (phase == Phase.Comes) root += new Vector3(-7 * u, 0, 0); else if (phase == Phase.Goes) root += new Vector3(7 * u, 1.5f * u, 0); if (phase == Phase.Wash && phaseT < .45f) root.x += Mathf.Sin(phaseT * 42) * .10f * s;
        }

        // ------------------------------------------------------------------ drawing
        protected override void Draw()
        {
            float s = cellPx / U; bool whole = phase == Phase.Glad || phase == Phase.Goes && tries < 2; Shader.SetGlobalFloat(ClockId, Real); Shader.SetGlobalVector(BodyId, new Vector4(W, H, level, whole ? 1 : 0)); var bg = Mathf.Max(20, 30f); Gfx.Mesh(quad, Matrix4x4.TRS(new Vector3(0, 0, 6), Quaternion.identity, new Vector3(bg, bg, 1)), JELLY[wish], new Vector4(0, 0, 0, 0), art.extra, false);
            // the picture of cells: where the paint has been already, and where it is on its way
            var hand = mine.on ? mine : other; int src = bot.on ? bot.from : hand.on && hand.looked ? hand.src : -1, to = bot.on ? (bot.t > .2f ? bot.to : -1) : hand.on ? hand.cur : -1; for (int i = 0; i < px.Length; i++) px[i] = default;
            for (int i = 0; i < col.Length; i++) if (on[i]) px[i % W + 2 + (i / W + 2) * 12] = new Color32((byte)(back[i] + 1), (byte)(front[i] + 1), 0, 255);
            if (phase == Phase.Play) { if (src >= 0 && col[src] >= 0) { Flood(col, src, tmp); foreach (int q in tmp) px[q % W + 2 + (q / W + 2) * 12].b = 1; } if (to >= 0 && src >= 0) { Flood(col, to, tmp); foreach (int q in tmp) px[q % W + 2 + (q / W + 2) * 12].b = 2; } }
            cells.SetPixels32(px); cells.Apply(false); Shader.SetGlobalTexture(CellsId, cells); Shader.SetGlobalVector(WaveId, new Vector4(waveAt.x, waveAt.y, waveR, waveAmp)); Shader.SetGlobalVector(FromId, src >= 0 && col[src] >= 0 ? (Vector4)JELLY[col[src]].linear : Vector4.one);
            float sx = sqx.x * s, sy = sqy.x * s; var mid = root + new Vector3(0, H * .5f * s * (sqy.x - 1), 0);
            Gfx.Mesh(quad, Matrix4x4.TRS(mid, Quaternion.identity, new Vector3((W + 2) * sx, (H + 2) * sy, 1)), Color.white, new Vector4(1, 0, 0, 0), art.extra, false);
            // ears, feet and eyelids have the colour it wishes for; once it is whole they have its own
            int me = whole ? col[eyeA.x + eyeA.y * W] : wish; Color own = JELLY[me]; Quaternion q0 = Quaternion.identity, flip = Quaternion.Euler(0, 180, 0), back180 = Quaternion.Euler(0, 60, 0); var sc = Vector3.one * s;
            string ear = "ear" + (level + body) % 4; float wag = Mathf.Sin(Real * 3) * 5 + (sqy.x - 1) * 60; int l = 0, r = W - 1; for (int c = 0; c < W; c++) if (on[c + (H - 1) * W]) { l = c; break; } for (int c = W - 1; c >= 0; c--) if (on[c + (H - 1) * W]) { r = c; break; }
            bool tight = eyeA.x == l; float ex = tight ? .48f : .10f, ey = tight ? .95f : .62f, ez = tight ? 58 : 22; Gfx.Mesh(ear, In(l - ex, H - ey, .12f), Quaternion.Euler(0, 0, ez + wag) * flip, sc, own); Gfx.Mesh(ear, In(r + ex, H - ey, .12f), Quaternion.Euler(0, 0, -ez - wag), sc, own);
            { var at = ((level + body) % 4) switch { 0 => new Vector3(0, .24f, -.34f), 1 => new Vector3(0, .33f, -.34f), 2 => new Vector3(.10f, .72f, -.34f), _ => new Vector3(.02f, .20f, -.34f) }; float big = ((level + body) % 4 == 2 ? .46f : .58f) * s; for (int side = -1; side <= 1; side += 2) { var tilt = Quaternion.Euler(0, 0, side < 0 ? ez + wag : -ez - wag); var o = tilt * new Vector3(at.x * side, at.y, 0); Gfx.Mesh(quad, Matrix4x4.TRS((side < 0 ? In(l - ex, H - ey, .12f) : In(r + ex, H - ey, .12f)) + (o + Vector3.forward * at.z) * s, Quaternion.identity, new Vector3(big, big, 1)), Color.white, new Vector4(2, me + 1, 0, 0), art.extra, false); } }
            int fl = 9, fr = 0; for (int c = 0; c < W; c++) if (on[c]) { fl = Mathf.Min(fl, c); fr = Mathf.Max(fr, c); } float step = phase == Phase.Comes ? Mathf.Sin(phaseT * 40) * 24 : 0; Gfx.Mesh("foot", In(fl + .15f, -.62f, -.05f), Quaternion.Euler(step, 0, 0) * back180, sc, own); Gfx.Mesh("foot", In(fr - .15f, -.62f, -.05f), Quaternion.Euler(-step, 0, 0), sc, own);
            foreach (var e in new[] { eyeA, eyeB })
            {
                var at = In(e.x, e.y + .52f, -.30f); Gfx.Mesh("eye", at, q0, sc, Color.white); var p = new Vector3(look.x * .15f, look.y * .15f - .02f, -.33f) * s; if (whole) p = new Vector3(0, .04f, -.33f) * s; Gfx.Mesh("pupil", at + p, q0, sc * (whole ? 1.18f : phase == Phase.Play && left < 6 ? .8f : 1), Color.white);
                float shut = blink < 0 ? 1 : sad > 0 ? .45f : whole ? 0 : .16f; Gfx.Mesh("lid", at, Quaternion.Euler(Mathf.Lerp(62, -14, shut), 0, sad > 0 ? (e == eyeA ? 14 : -14) : 0), sc * 1.04f, own);
            }
            if (whole) { float o = Ease.Elastic(phaseT * 2 + (phase == Phase.Goes ? 1 : 0)); Gfx.Mesh("smile", In((W - 1) * .5f, H - 2.1f, -.30f), q0, sc * (1.15f * o), Color.white); }
            Family(); HudDraw(src);
            if (bot.on) { var p = Vector2.Lerp(bot.a, bot.b, Ease.S(bot.t / .3f)); Finger(p, 1); } else if (!Bot && level == 0 && phase == Phase.Play && !mine.on && planAt < plan.Count) { float u = Mathf.Repeat(phaseT, 1.5f); int e = plan[0].to; Flood(col, e, tmp); e = Entry(plan[0].from, tmp.ToArray()); int o = e; for (int d = 0; d < 4; d++) { int n = At(e % W + DX[d], e / W + DY[d]); if (n >= 0 && col[n] == col[plan[0].from]) o = n; } var a = Glass(o); var b = Glass(e); a = a + (a - b) * .4f; b = b + (b - Glass(o)) * .5f; Finger(Vector2.Lerp(a, b, Ease.S((u - .25f) / .6f)), Mathf.Clamp01(u * 6) * Mathf.Clamp01((1.35f - u) * 5)); }
        }
        void Finger(Vector2 p, float a) { var at = Spot(p.x, Hud.H - p.y, -1.2f); Fx.Quad(at, 30 / U, Color.white.A(.95f * a), 1, 0); Fx.Quad(at, 40 / U, Ink.A(.8f * a), 2, 0); }
        void Family()
        {
            int n = family.Count, show = Mathf.Min(n, 9); float y = Hud.H - 30, s = 15 / U; for (int i = 0; i < show; i++) { var m = family[n - show + i]; float x = 34 + i * 38, u = Mathf.Min(1, m.t / .5f), hop = whole_ ? Mathf.Abs(Mathf.Sin(phaseT * 7 + i)) * 7 : Mathf.Max(0, Mathf.Sin(Real * 2.2f + i * 1.7f) - .8f) * 12; var at = Spot(Mathf.Lerp(330, x, Ease.Out(u)), y - hop - Mathf.Sin(u * 3.14f) * 60, -.5f); var q = Quaternion.Euler(0, 0, Mathf.Sin(Real * 2 + i) * 5); Gfx.Mesh("mini", at, q, Vector3.one * s, JELLY[m.c]); if (m.crowned) Gfx.Mesh("crown", at + q * new Vector3(0, 1.02f * s, 0), q, Vector3.one * s, Color.white); }
        }
        bool whole_ => phase == Phase.Glad;
        void HudDraw(int src)
        {
            float y = TopY; Hud.Text(Score.ToString(), 206, y, 34 + 6 * bump, Color.white, Ink); if (Mult > 1) Hud.Text("X" + Mult, 372, y, 25, Gold, Ink); else if (streak > 0 || done > 0) Hud.Text("X1", 372, y, 25, Color.white, Ink);
            bool hot = left < 6 && phase == Phase.Play; float beat = hot ? 1 + .16f * (1 - Mathf.Repeat(left, 1)) : 1; Hud.Box(54, y, 76 * beat, 34 * beat, 17 * beat, hot ? JELLY[0] : Ink, Color.clear); Hud.Text(Mathf.CeilToInt(left).ToString(), 54, y, 25 * beat, Color.white, Ink.A(0));
            // splashes left, as drops under the monster
            if (phase != Phase.Ended && phase != Phase.Goes) { int all = need + spare; float w = Mathf.Min(30, 250f / all), py = Mathf.Min(BodyLow + 14, Hud.H - 74); for (int i = 0; i < all; i++) { bool full = i < splashes; Gfx.Mesh(full ? "drop" : "spent", Spot(181 + (i - (all - 1) * .5f) * w, py, -.8f), Quaternion.Euler(0, 0, full ? Mathf.Sin(Real * 3 + i) * 6 : 0), Vector3.one * (full ? 13.5f : 11) / U, src >= 0 && col[src] >= 0 ? JELLY[col[src]] : Color.white); } }
            if (Hud.quiet) { } else if (wordsT < 1.1f) { float a = Ease.Elastic(wordsT * 2.2f) * Mathf.Min(1, (1.1f - wordsT) * 6), z = 25 + 14 * wordsBig; z = Mathf.Min(z, 322 / Mathf.Max(.1f, Hud.Width(words, 1))); Hud.Text(words, !wordsUp ? 181 : 244, !wordsUp ? centre.y + cellPx * .2f : Mathf.Max(148, centre.y - (H * .5f + 1.15f) * cellPx), z * Mathf.Min(1.08f, a), wished && phase == Phase.Glad ? Gold : Color.white, Ink); }
            else if (!Bot && level == 0 && phase == Phase.Play) Hud.Text("SLIDE TO PAINT", 181, BodyTop - 14, 24, Color.white, Ink);
            else if (!Bot && level == 1 && phase == Phase.Play && splashes == need + spare) Hud.Text("MATCH ITS EARS: X2", 181, BodyTop - 14, 22, Color.white, Ink);
            if (phase == Phase.Ended && endT > .3f) { float a = Ease.Back((endT - .3f) * 3); Hud.Box(181, centre.y, 326, 122, 26, Ink.A(.88f * Mathf.Min(1, a)), Color.clear); Hud.Text("TIME IS UP!", 181, centre.y - 22, 32 * a, Color.white, Ink.A(0)); Hud.Text(done + (done == 1 ? " MONSTER" : " MONSTERS") + (twice > 0 ? ", " + twice + " AS WISHED" : ""), 181, centre.y + 20, Mathf.Min(19, 296 / Hud.Width(done + " MONSTERS, " + twice + " AS WISHED", 1)) * a, Gold, Ink.A(0)); }
        }

        // ------------------------------------------------------------------ sounds: wet paint, bubbles and a kalimba
        protected override void DefineSounds(Synth s)
        {
            float a = 0; Song.Voice thumb = (t, hz, len) => (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2.0f) * Mathf.Exp(-t * 9) + .22f * Synth.Sin(t, hz * 5.4f) * Mathf.Exp(-t * 30)) * Mathf.Exp(-t * 4.2f) * Mathf.Min(1, t * 600);
            s.Sfx((int)Sfx.Pick, .22f, t => Synth.Slide(t, 300, 520, 30) * Synth.Env(t, .006f, .05f) * .5f);
            s.Sfx((int)Sfx.Splash, .6f, t => { a += (Synth.Noise() - a) * Mathf.Lerp(.55f, .06f, Mathf.Min(1, t * 4)); float o = a * Synth.Env(t, .012f, .11f) * 1.3f; for (int i = 0; i < 4; i++) { float u = t - .04f - i * .055f; if (u > 0) o += Synth.Slide(u, 260 + 90 * i, 700 + 160 * i, 24) * Synth.Env(u, .008f, .026f) * .30f; } return o + Synth.Slide(t, 210, 85, 16) * Mathf.Exp(-t * 14) * .5f; });
            s.Sfx((int)Sfx.Join, .7f, t => thumb(t, 523.25f, 1) * .5f); s.Sfx((int)Sfx.No, .16f, t => Synth.Slide(t, 230, 170, 20) * Mathf.Exp(-t * 24) * .5f);
            s.Sfx((int)Sfx.Glad, 1.2f, t => { float o = 0; int[] n = { 72, 76, 79, 84 }; for (int i = 0; i < 4; i++) { float u = t - i * .075f; if (u > 0) o += thumb(u, Synth.Hz(n[i]), 1); } return o * .34f; });
            s.Sfx((int)Sfx.Wish, 1.5f, t => { float o = 0; for (int i = 0; i < 6; i++) o += Synth.Bell(t - .3f - i * .055f, Synth.Hz(new[] { 84, 88, 91, 96, 100, 103 }[i]), 2.76f, 1, .32f); return o * .2f; });
            s.Sfx((int)Sfx.Wash, .8f, t => { a += (Synth.Noise() - a) * (.10f + .12f * Mathf.Sin(t * 30)); return a * Synth.Env(t, .12f, .22f) * 1.2f + Synth.Slide(t, 420, 150, 5) * Mathf.Exp(-t * 5) * .4f; });
            s.Sfx((int)Sfx.Tick, .09f, t => (Synth.Sin(t, 1180) + .5f * Synth.Sin(t, 1770)) * Mathf.Exp(-t * 70) * .5f); s.Sfx((int)Sfx.Come, .4f, t => { float u = Mathf.Repeat(t, .13f); return Synth.Slide(u, 180, 320, 30) * Synth.Env(u, .01f, .035f) * .5f * (1 - t * 1.6f); });
            s.Sfx((int)Sfx.Up, 1.5f, t => { float o = 0; int[] n = { 79, 76, 72, 67 }; for (int i = 0; i < 4; i++) { float u = t - i * .17f; if (u > 0) o += thumb(u, Synth.Hz(n[i]), 1); } return o * .42f; });
            // a hopping tune of our own in F for thumb piano, plucked bass and finger snaps
            var m = new Song { bpm = 116, bars = 8, gain = .44f }; int[] root = { 41, 46, 48, 41, 38, 46, 48, 41 }; int[][] ch = { new[] { 65, 69, 72 }, new[] { 65, 70, 74 }, new[] { 64, 67, 72 }, new[] { 65, 69, 72 }, new[] { 65, 69, 74 }, new[] { 65, 70, 74 }, new[] { 64, 67, 70 }, new[] { 65, 69, 72 } };
            int[][] tune = { new[] { 77, 0, 81, 77, 0, 84, 0, 81 }, new[] { 82, 0, 79, 0, 77, 0, 74, 0 }, new[] { 76, 0, 79, 76, 0, 84, 0, 82 }, new[] { 81, 0, 77, 0, 72, 0, 0, 0 }, new[] { 74, 0, 77, 81, 0, 86, 0, 84 }, new[] { 82, 0, 86, 82, 0, 79, 0, 77 }, new[] { 76, 79, 82, 0, 79, 0, 76, 0 }, new[] { 77, 0, 0, 84, 0, 0, 0, 0 } };
            for (int b = 0; b < 8; b++) { float at = b * 4; m.Add(Song.Bass, at, 1, root[b], .5f); m.Add(Song.Bass, at + 1.5f, .5f, root[b] + 12, .22f); m.Add(Song.Bass, at + 2, 1, root[b] + (b == 1 || b == 5 ? -5 : 7), .42f); for (int i = 0; i < 8; i++) { if (tune[b][i] > 0) m.Add(thumb, at + i * .5f, .5f, tune[b][i], .30f, .7f); if (i % 2 == 1) foreach (int k in ch[b]) m.Add(Song.Pluck, at + i * .5f, .3f, k, .07f, .2f); m.Add(Song.Shaker, at + i * .5f, .1f, 60, i % 2 == 1 ? .10f : .05f, .05f); } m.Add(Song.Kick, at, .2f, 40, .34f); m.Add(Song.Kick, at + 2.5f, .2f, 40, .22f); m.Add(Song.Snap, at + 1, .1f, 60, .22f, .1f); m.Add(Song.Snap, at + 3, .1f, 60, .22f, .1f); }
            s.Music(Snd.MUSIC, m);
        }
    }
}
