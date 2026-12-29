using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>What Word Wheel looks and sounds like: a small garden of raked sand seen from above. The thumb draws a furrow from stone to stone, the words are laid with stones.</summary>
    public sealed partial class WordWheel
    {
        // ------------------------------------------------------------------ sounds
        /// <summary>1 a letter is reached, one note higher each. 2 the thumb enters the sand. 3 a stone is laid. 4 a word is right. 5 the long word: a bronze bowl. 6 an extra word: a drop of water. 7 no such word. 8 the garden lays a stone. 9 a letter is given back, or a word was there already. 10 the stones change places. 11 the rake. 12 a wheel without help. 13 the end.</summary>
        enum Sfx { Note = 1, Sand, Lay, Right, Bowl, Drop, Wrong, Help, Again, Shuffle, Rake, Clean, End }
        protected override void DefineSounds(Synth s)
        {
            float Pluck(float t, float hz, float d) => t < 0 ? 0 : (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2.003f) * Mathf.Exp(-t * 11) + .28f * Synth.Sin(t, hz * 3.01f) * Mathf.Exp(-t * 19) + .12f * Synth.Sin(t, hz * 5.03f) * Mathf.Exp(-t * 40)) * Mathf.Exp(-t / d) * Mathf.Min(1, t * 900); float Rock(float t, float hz) => t < 0 ? 0 : (Synth.Slide(t, hz * 1.5f, hz, 90) + .4f * Synth.Sin(t, hz * 2.63f) * Mathf.Exp(-t * 60)) * Mathf.Exp(-t * 42) * Mathf.Min(1, t * 1500);
            float Bowl(float t, float hz) => t < 0 ? 0 : (Synth.Sin(t, hz) + .7f * Synth.Sin(t, hz * 1.004f) + .45f * Synth.Sin(t, hz * 2.74f) * Mathf.Exp(-t * 2.4f) + .25f * Synth.Sin(t, hz * 5.2f) * Mathf.Exp(-t * 6)) * Mathf.Exp(-t * 1.5f) * Mathf.Min(1, t * 160) * .5f;
            s.Sfx((int)Sfx.Note, .7f, t => Pluck(t, Synth.Hz(62), .22f) * .5f + Synth.Noise() * Mathf.Exp(-t * 150) * .10f); { float a = 0, b = 0; s.Sfx((int)Sfx.Sand, .4f, t => { a += (Synth.Noise() - a) * .5f; b += (a - b) * .12f; return (a - b) * .5f * Mathf.Min(1, t * 20) * Mathf.Exp(-t * 9); }); }
            s.Sfx((int)Sfx.Lay, .2f, t => Rock(t, 540) * .6f + Synth.Noise() * Mathf.Exp(-t * 130) * .16f); s.Sfx((int)Sfx.Right, 1.1f, t => (Pluck(t, Synth.Hz(74), .3f) + Pluck(t - .08f, Synth.Hz(78), .3f) + Pluck(t - .16f, Synth.Hz(81), .4f)) * .3f); s.Sfx((int)Sfx.Bowl, 2.8f, t => Bowl(t, Synth.Hz(62)) * .62f + Bowl(t - .02f, Synth.Hz(69)) * .26f + Pluck(t - .1f, Synth.Hz(86), .5f) * .13f);
            s.Sfx((int)Sfx.Drop, .5f, t => (Synth.Slide(t, 620, 1500, 26) * Mathf.Exp(-t * 26) + (t > .11f ? Synth.Slide(t - .11f, 880, 1900, 30) * Mathf.Exp(-(t - .11f) * 24) * .6f : 0)) * Mathf.Min(1, t * 500) * .55f); s.Sfx((int)Sfx.Wrong, .3f, t => (Rock(t, 230) + Rock(t - .06f, 200) * .8f + Rock(t - .13f, 215) * .6f) * .6f); s.Sfx((int)Sfx.Help, .5f, t => Rock(t, 380) * .4f + Pluck(t - .02f, Synth.Hz(57), .2f) * .25f); s.Sfx((int)Sfx.Again, .22f, t => Pluck(t, Synth.Hz(57), .07f) * .45f);
            s.Sfx((int)Sfx.Shuffle, .5f, t => { float o = 0; for (int i = 0; i < 6; i++) o += Rock(t - i * .055f, 420 + 60 * (i * 3 % 5)) * .4f; return o; }); { float a = 0, b = 0; s.Sfx((int)Sfx.Rake, 1, t => { a += (Synth.Noise() - a) * .4f; b += (a - b) * .06f; return (a - b) * .55f * Mathf.Sin(Mathf.Clamp01(t) * Mathf.PI) * (.8f + .2f * Mathf.Sin(t * 95)); }); }
            s.Sfx((int)Sfx.Clean, 1.8f, t => { float o = 0; int[] k = { 74, 76, 79, 81, 86 }; for (int i = 0; i < 5; i++) o += Pluck(t - i * .09f, Synth.Hz(k[i]), .5f); return o * .26f + Bowl(t, Synth.Hz(74)) * .2f; }); s.Sfx((int)Sfx.End, 3, t => { float o = 0; int[] k = { 81, 79, 76, 74, 69, 62 }; for (int i = 0; i < 6; i++) o += Pluck(t - i * .2f, Synth.Hz(k[i]), .8f); return o * .25f + Bowl(t - 1, Synth.Hz(50)) * .5f; });
            // long strings, a flute of bamboo, 70 beats, a five-note scale on D
            Song.Voice str = (t, hz, len) => (Synth.Sin(t, hz) + .5f * Synth.Sin(t, hz * 2.002f) * Mathf.Exp(-t * 6) + .25f * Synth.Sin(t, hz * 3.01f) * Mathf.Exp(-t * 12)) * Mathf.Exp(-t * 2.1f) * Mathf.Min(1, t * 400), flute = (t, hz, len) => { float v = hz * (1 + .006f * Mathf.Sin(t * 30) * Mathf.Clamp01(t * 1.6f - .3f)); return (Synth.Sin(t, v) + .18f * Synth.Sin(t, v * 2) + Synth.Noise() * .05f) * Mathf.Min(1, t * 9); };
            var m = new Song { bpm = 70, bars = 8, gain = .42f }; int[] low = { 38, 45, 43, 45, 38, 47, 43, 45 }; int[][] arp = { new[] { 62, 69, 74, 78 }, new[] { 64, 69, 73, 76 }, new[] { 62, 67, 71, 74 }, new[] { 64, 69, 76, 81 } }; for (int q = 0; q < 8; q++) { float o = q * 4; m.Add(Song.Bass, o, 3, low[q], .20f, 1); m.Add(Song.Pad, o, 3.8f, low[q] + 24, .06f, 1); var c = arp[q % 4]; m.Add(str, o, 2, c[0], .16f, 1); m.Add(str, o + 1, 1.5f, c[1], .11f, 1); m.Add(str, o + 1.5f, 1.5f, c[2], .11f, 1); m.Add(str, o + 2.5f, 1.5f, c[3], .12f, 1); }
            foreach (var (w, l, n) in new (float, float, int)[] { (2, 1.5f, 81), (3.5f, .5f, 78), (4, 3, 76), (9, 1, 79), (10, 1, 81), (11, 2.6f, 74), (16, 2, 86), (18, 1, 83), (19, 2.4f, 81), (25, 1, 79), (26, .5f, 78), (26.5f, 3, 76) }) m.Add(flute, w, l, n, .075f, .5f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours and places
        static Color C(string h) => Gfx.Hex(h); static readonly Color Ink = C("#2C3532"), Rock = C("#34423F"), Red = C("#B93A22"), Ivory = C("#FFF8E7"), Pale = C("#C9D3C4"), Moss = C("#4F6B3A"), None = new(0, 0, 0, 0), Sand = C("#EFE4CB");
        float Sc => Mathf.Lerp(.80f, 1, Mathf.InverseLerp(600, 715, Hud.H)); float WR => 133 * Sc; Vector2 WC => new(206, Hud.H - WR - 14 - Mathf.Clamp((Hud.H - 740) * .22f, 0, 40)); float StripY => WC.y - WR - 24 * Sc; float Box0 => Hud.Top + 54; float Box1 => StripY - 23 * Sc; Vector2 Mixer => new(372, WC.y + WR - 36 * Sc);
        float Far => (R.letters.Length == 4 ? 80 : R.letters.Length == 5 ? 87 : 91) * Sc; float Size => (R.letters.Length == 6 ? 71 : 74) * Sc;
        Vector2 Place(int i) { float a = (i / (float)R.letters.Length - .25f) * Mathf.PI * 2; return WC + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * Far; }
        /// <summary>Where the stone with letter k lies.</summary>
        Vector2 Stone(int k) => Place(System.Array.IndexOf(R.slot, k)); int Under(Vector2 p, float reach) { int best = -1; for (int k = 0; k < R.letters.Length; k++) { float d = (p - Stone(k)).magnitude; if (d < reach) { reach = d; best = k; } } return best; }
        float CellSize => Mathf.Min(52, Mathf.Min(384f / R.cols, (Box1 - Box0) / R.rows)); Vector2 Mid => new(206, (Box0 + Box1) / 2); Vector2 Cell(int i) { float z = CellSize; var c = R.cells[i]; return Mid + new Vector2((c.c - (R.cols - 1) / 2f) * z, (c.r - (R.rows - 1) / 2f) * z); }

        // ------------------------------------------------------------------ what moves
        readonly float[] laid = new float[40], pop = new float[8]; readonly bool[] dark = new bool[40]; readonly Vector2[] lies = new Vector2[8]; float sceneT, setT, shown, rip = 9, ripA, shufT = 9, sinceT = 9, wobT, dug, endT; string say = ""; int sayKind; Color sayC; readonly Vector4[] way = new Vector4[8]; int wayN; Material ground, low, mid, top; struct Ring { public Vector2 p; public float t, r; } readonly List<Ring> rings = new();
        protected override void Build() { ground = Page.Mat(2900, "GROUND"); low = Page.Mat(2910); mid = Page.Mat(2920); top = Page.Mat(2940); }
        void LookBegin() { sceneT = endT = 0; shufT = sinceT = rip = 9; wobT = dug = ripA = 0; say = ""; sayKind = level = 0; sayX = 206; at = Vector2.zero; raked = false; wayN = 0; for (int i = 0; i < 8; i++) way[i] = WC; rings.Clear(); shown = R.score; R.said.Clear(); Table(); if (preview) setT = 9; Page.Eye(); }
        void Table() { setT = 0; for (int i = 0; i < 40; i++) { laid[i] = i < R.cells.Count && R.cells[i].by != 0 ? 9 : -99; dark[i] = i < R.cells.Count && R.cells[i].by == 1; } for (int k = 0; k < 8; k++) { pop[k] = 0; lies[k] = k < R.letters.Length ? Stone(k) : WC; } }
        static readonly int[] FIVE = { 0, 2, 5, 7, 9, 12, 14 }; void Touched(int i) { pop[path[^1]] = 1; Snd.Play((int)Sfx.Note, .45f, Mathf.Pow(2, FIVE[Mathf.Min(6, i)] / 12f)); }
        /// <summary>The furrow stays for a moment when the word has been sent.</summary>
        void Keep() { say = Drawn.ToUpperInvariant(); sayKind = 0; sinceT = 0; sayX = 206; }
        float sayX = 206; /// <summary>Where the points stand: right of the word, and both together in the middle.</summary>
        float Beside(string p) { float a = Hud.Width(say, 34), b = Hud.Width(p, 30), l = 206 - (a + 14 + b) / 2; sayX = l + a / 2; return l + a + 14 + b / 2; }
        void Heard(string sent)
        {
            foreach (var e in R.said) switch (e.ev)
            {
                case WheelRules.Ev.Word: { var w = R.words[e.a]; int n = 0; foreach (int i in w.at) { if (laid[i] < 0 && laid[i] > -50) continue; if (!dark[i]) { laid[i] = -.05f - .075f * n; n++; } dark[i] = true; } sayKind = 1; Snd.Play((int)Sfx.Right, .5f); Hud.PopHud("+" + e.n, Beside("+" + e.n), StripY, 30, Moss, Ivory, 1.2f, 14); break; }
                case WheelRules.Ev.Long: rip = 0; ripA = 1; Snd.Play((int)Sfx.Bowl, .7f); Hud.PopHud("+" + e.n, 206, WC.y, 37, Red, Ivory, 1.6f, 10); break;
                case WheelRules.Ev.Extra: sayKind = 2; rings.Add(new Ring { p = new Vector2(206, StripY), r = 60 }); Snd.Play((int)Sfx.Drop, .55f); Hud.PopHud("+" + e.n, Beside("+" + e.n), StripY, 30, Moss, Ivory, 1.2f, 14); break; case WheelRules.Ev.Again: sayKind = 3; Snd.Play((int)Sfx.Again, .5f, .8f); if (e.a >= 0) foreach (int i in R.words[e.a].at) if (laid[i] > .4f) laid[i] = .16f; break;
                case WheelRules.Ev.Wrong: sayKind = 4; wobT = 1; Snd.Play((int)Sfx.Wrong, .55f); break; case WheelRules.Ev.Stone: laid[e.a] = 0; dark[e.a] = false; Snd.Play((int)Sfx.Help, .45f); break;
                case WheelRules.Ev.Clean: Snd.Play((int)Sfx.Clean, .55f); Hud.PopHud("+" + e.n, 206, Mid.y, 58, Red, Ivory, 1.5f, 20); break; case WheelRules.Ev.Full: if (rip > 1) { rip = 0; ripA = .6f; } raked = false; break; case WheelRules.Ev.Wheel: Table(); break;
            }
            R.said.Clear();
        }
        bool raked; const float SWEEP = .85f;
        void Lively(float dt)
        {
            sceneT += dt; setT += dt; rip += dt; shufT += dt; sinceT += dt; wobT = Mathf.MoveTowards(wobT, 0, dt / .8f); if (Over) endT += dt; shown = Mathf.MoveTowards(shown, R.score, Mathf.Max(60, (R.score - shown) * 7) * dt); for (int i = 0; i < R.cells.Count; i++) if (laid[i] > -50) { float was = laid[i]; laid[i] += dt; if (was < .14f && laid[i] >= .14f) { rings.Add(new Ring { p = Cell(i), r = 34 }); Snd.Play((int)Sfx.Lay, .32f, .92f + .05f * (i % 5)); } }
            for (int k = 0; k < R.letters.Length; k++) { bool on = path.Contains(k); pop[k] = Mathf.MoveTowards(pop[k], on ? .45f : 0, dt * 4); lies[k] = Vector2.Lerp(lies[k], Stone(k), Ease.K(13, dt)); } for (int i = rings.Count - 1; i >= 0; i--) { var q = rings[i]; q.t += dt; if (q.t > .5f) rings.RemoveAt(i); else rings[i] = q; }
            if (path.Count > 0) { wayN = 0; foreach (int k in path) way[wayN++] = Stone(k); if (owner != 0 && wayN < 8) way[wayN++] = Vector2.ClampMagnitude(at - WC, WR - 8) + WC; dug = Mathf.MoveTowards(dug, 1, dt * 14); } else dug = Mathf.MoveTowards(dug, 0, dt * 2.6f);
            if (R.full && R.wheel < 2 && R.rest < SWEEP && !raked) { raked = true; Snd.Play((int)Sfx.Rake, .5f); }
        }
        void Ended() { Snd.Duck(.4f, 1, .6f); Snd.Play((int)Sfx.End, .7f); }

        // ------------------------------------------------------------------ the picture
        protected override void Draw()
        {
            Page.Eye(); float z = CellSize, bw = R.cols * z / 2 + 7, bh = R.rows * z / 2 + 7; float day = Mathf.Clamp(R.wheel - 1 + Ease.S(setT / .8f), 0, 2); if (R.wheel == 0) day = 0; if (preview) day = 1; Shader.SetGlobalVector("_WwView", new Vector4(Hud.H, sceneT, WC.y, WR)); Shader.SetGlobalVector("_WwBox", new Vector4(Mid.x, Mid.y, bw, bh)); Shader.SetGlobalVector("_WwRip", new Vector4(rip, ripA, day, dug)); for (int i = wayN; i < 8; i++) way[i] = wayN > 0 ? way[wayN - 1] : (Vector4)WC; Shader.SetGlobalVectorArray("_WwWay", way); Page.Ground(ground, Color.white);
            /* the shadow of a maple twig, down on the left, and up on the right */
            float sw = 3 * Mathf.Sin(sceneT * .7f); (float x, float y, float r, float t)[] leaf = { (14, Hud.H - 26, 62, 20), (54, Hud.H - 12, 50, -34), (10, Hud.H - 74, 46, 70), (398, 74, 58, 200), (360, 60, 42, 150), (404, 118, 36, 240) }; foreach (var l in leaf) Page.Put(low, l.x + sw, l.y + sw * .5f, l.r * 1.5f, l.r * 1.5f, C("#4A3A22").A(.20f), 7, 0, l.t + sw);
            float sweep = R.full && R.wheel < 2 && R.rest < SWEEP ? (float)(1 - R.rest / SWEEP) : 0, edge = sweep > 0 ? Mathf.Lerp(-30, 440, Ease.S(sweep)) : -99;
            for (int i = 0; i < R.cells.Count; i++)
            {
                var p = Cell(i); if (p.x < edge) continue; var c = R.cells[i]; float come = Ease.Back((setT - .15f - .018f * i) / .28f); if (come <= 0) continue; Page.Put(low, p.x, p.y, z + 12, z + 12, C("#8A7553"), 3, 0, 0, come, come); if (laid[i] < 0) { if (!dark[i] || c.by == 0 || laid[i] < -50) continue; if (c.by != 2) continue; }
                float u = laid[i], k = Mathf.Clamp01(u / .14f), big = 1 + .5f * (1 - Ease.In(k)) + (u is > .14f and < .34f ? .07f * Mathf.Sin((u - .14f) / .2f * Mathf.PI) : 0), y = p.y - 20 * (1 - Ease.In(k)); if (R.full && R.wheel == 2) { float h = (float)(WheelRules.LAST - R.rest) * 3.4f - (c.c + c.r) * .22f; if (h is > 0 and < 1) y -= 9 * Mathf.Sin(h * Mathf.PI); } bool d = dark[i] && (c.by == 1 || u >= 0); if (u < 0) { k = 1; big = 1; y = p.y; d = false; } float al = Mathf.Clamp01(k * 2.5f + .1f);
                Page.Put(mid, p.x, y, z + 14, z + 14, (d ? Rock : Pale).A(al), 2, d ? i % 7 : 10 + i % 7, 0, big, big); Page.Word(char.ToUpperInvariant(c.ch).ToString(), p.x, y, z * .80f * big, (d ? Ivory : C("#26302B")).A(al), None);
            }
            if (sweep > 0) Page.Put(mid, edge + 12, Mid.y, 64, 2 * bh + 40, C("#9A6B3C"), 8);
            /* the wheel */
            float wob = wobT > 0 ? Mathf.Sin(wobT * 34) * 6 * wobT : 0; for (int k = 0; k < R.letters.Length; k++) { float come = setT < 1 ? Ease.Out((setT - .1f - .05f * k) / .4f) : 1; var p = Vector2.LerpUnclamped(WC, lies[k], 1 + 1.6f * (1 - come)); p.x += wob * (k % 2 == 0 ? 1 : -1); if (come <= 0) continue; if (R.full && R.wheel < 2 && R.rest < .4f) { float g = 1 - (float)R.rest / .4f; p = Vector2.LerpUnclamped(WC, lies[k], 1 + 2.2f * g * g); } bool on = path.Contains(k); float b = 1 + .10f * pop[k]; Page.Put(mid, p.x, p.y, Size + 26, Size + 26, on ? Red : Rock, 1, k + (on ? 10 : 0), 0, b, b); Page.Word(char.ToUpperInvariant(R.letters[k]).ToString(), p.x, p.y, (R.letters.Length == 6 ? 44 : 47) * Sc * b, Ivory, None); }
            { float b = 1 + .12f * Mathf.Exp(-shufT * 8), a = R.full || Over ? .55f : 1; Page.Put(mid, Mixer.x, Mixer.y, 58 + 26, 58 + 26, C("#F6EFDC").A(a), 5, 0, shufT < .4f ? 180 * Ease.S(shufT / .4f) : 0, b, b); }
            foreach (var q in rings) { float u = q.t / .5f; Page.Put(top, q.p.x, q.p.y, q.r * 2 * (.5f + .6f * u), q.r * 2 * (.5f + .6f * u), C("#7A6542").A(.55f * (1 - u)), 6); }
            /* the word as it grows, what became of the last one */
            if (path.Count > 0) Page.Word(Drawn.ToUpperInvariant(), 206, StripY, 34, Red, Ivory); else if (sinceT < .8f && say.Length > 1) { float u = sinceT / .8f; var c = sayKind switch { 1 or 2 => Moss, 4 => Red, _ => Ink }; Page.Word(say, sayX + (sayKind == 4 ? wob : 0), StripY - (sayKind is 1 or 2 ? 10 * u : 0), 34, c.A(1 - Ease.In(u)), Ivory.A(1 - Ease.In(u))); }
            float ty = Hud.Top + 27; Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, ty, 40, Ink, Sand); for (int i = 0; i < 3; i++) Page.Put(mid, 24 + i * 22, ty, 30, 30, i < R.wheel ? Rock : i == R.wheel ? Red : C("#C9B78F"), 1, i);
            if (Bot || Over || Hud.quiet || setT < .6f || path.Count > 0 || R.full) return;
            if (!wrote && R.wheel == 0) { var w = R.words.FindAll(x => !x.done); if (w.Count == 0) return; w.Sort((a, b) => a.w.Length - b.w.Length); var pts = new List<Vector2>(); var used = new List<int>(); foreach (char ch in w[0].w) for (int k = 0; k < R.letters.Length; k++) if (R.letters[k] == ch && !used.Contains(k)) { used.Add(k); pts.Add(Stone(k) + new Vector2(2, 6)); break; } Teach.Drag(.35f * pts.Count, 1, pts.ToArray()); }
            else if (R.wheel > 0 && !mixed && !mixShown && R.still > 5) { Teach.Tap(Mixer); if (R.still > 7.6) mixShown = true; }
        }
    }
}
