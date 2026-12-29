using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>What Five Letters looks and sounds like: the split-flap board of a station hall with pale green tiles, and a counter of enamel keys below it.</summary>
    public sealed partial class FiveLetters
    {
        // ------------------------------------------------------------------ sounds
        /// <summary>1 a key. 2 a letter taken back. 3 enter. 4 a flap runs. 5 it stops: right. 6 elsewhere. 7 not in the word. 8 that is no word. 9 the word is found. 10 the board is cleared. 11 the clue comes. 12 not found. 13 both found.</summary>
        enum Sfx { Key = 1, Back, Enter, Run, Right, Near, Not, No, Found, Clear, Clue, Missed, Both }
        protected override void DefineSounds(Synth s)
        {
            float Clack(float t, float hz) => t < 0 ? 0 : (Synth.Slide(t, hz * 1.7f, hz, 120) * .7f + Synth.Noise() * .55f * Mathf.Exp(-t * 90)) * Mathf.Exp(-t * 70) * Mathf.Min(1, t * 2500); float Vibe(float t, float midi, float d) { if (t < 0) return 0; float hz = Synth.Hz(midi); return (Synth.Sin(t, hz) + .22f * Synth.Sin(t, hz * 4) * Mathf.Exp(-t * 9) + .06f * Synth.Sin(t, hz * 10) * Mathf.Exp(-t * 30)) * Mathf.Exp(-t / d) * (1 + .12f * Mathf.Sin(t * 34)) * Mathf.Min(1, t * 900); }
            s.Sfx((int)Sfx.Key, .1f, t => Clack(t, 700) * .5f); s.Sfx((int)Sfx.Back, .12f, t => Clack(t, 420) * .5f); s.Sfx((int)Sfx.Enter, .22f, t => (Clack(t, 520) + Clack(t - .05f, 360)) * .55f); s.Sfx((int)Sfx.Run, .36f, t => { float o = 0; for (int i = 0; i < 7; i++) o += Clack(t - i * .046f, 900 + 90 * (i * 3 % 4)) * (.5f - .03f * i); return o; });
            s.Sfx((int)Sfx.Right, .9f, t => Clack(t, 480) * .35f + Vibe(t, 81, .35f) * .42f + Vibe(t, 88, .2f) * .12f); s.Sfx((int)Sfx.Near, .5f, t => Clack(t, 480) * .35f + Vibe(t, 74, .16f) * .38f); s.Sfx((int)Sfx.Not, .22f, t => Clack(t, 210) * .8f); s.Sfx((int)Sfx.No, .34f, t => (Clack(t, 180) + Clack(t - .09f, 160) + Clack(t - .18f, 180) * .7f) * .75f);
            s.Sfx((int)Sfx.Found, 1.9f, t => { float o = 0; int[] k = { 69, 72, 76, 81, 84 }; for (int i = 0; i < 5; i++) o += Vibe(t - .08f * i, k[i], .55f) * .28f + Clack(t - .08f * i, 800) * .22f; return o; }); s.Sfx((int)Sfx.Clear, .75f, t => { float o = 0; for (int i = 0; i < 15; i++) o += Clack(t - i * .043f, 760 + 130 * (i * 5 % 7) / 2f) * .3f; return o; }); s.Sfx((int)Sfx.Clue, .8f, t => (Vibe(t, 72, .3f) + Vibe(t - .1f, 79, .35f)) * .32f);
            s.Sfx((int)Sfx.Missed, 2.2f, t => { float o = 0; int[] k = { 76, 72, 69, 65 }; for (int i = 0; i < 4; i++) o += Vibe(t - .2f * i, k[i], .6f); return o * .3f; }); s.Sfx((int)Sfx.Both, 2.8f, t => { float o = 0; int[] k = { 65, 69, 72, 76, 79, 84, 88 }; for (int i = 0; i < 7; i++) o += Vibe(t - .1f * i, k[i], .9f) * .22f; for (int i = 0; i < 30; i++) o += Clack(t - i * .05f, 700 + 160 * (i * 5 % 7) / 2f) * .16f; return o; });
            // brushes, a plucked bass and a vibraphone, 92 beats, F major
            Song.Voice vib = (t, hz, len) => (Synth.Sin(t, hz) + .18f * Synth.Sin(t, hz * 4) * Mathf.Exp(-t * 10)) * Mathf.Exp(-t * 2.2f) * (1 + .14f * Mathf.Sin(t * 33)) * Mathf.Min(1, t * 500), brush = (t, hz, len) => Synth.Noise() * .32f * Mathf.Min(1, t * 26) * Mathf.Exp(-t * 11);
            var m = new Song { bpm = 92, bars = 8, gain = .42f }; int[] root = { 41, 38, 43, 36, 41, 46, 43, 36 }; int[][] ch = { new[] { 64, 69, 72 }, new[] { 65, 69, 72 }, new[] { 65, 70, 74 }, new[] { 64, 70, 74 }, new[] { 64, 69, 72 }, new[] { 65, 70, 74 }, new[] { 65, 70, 74 }, new[] { 64, 70, 72 } }; int[][] walk = { new[] { 0, 4, 7, 9 }, new[] { 0, 3, 7, 3 }, new[] { 0, 3, 7, 10 }, new[] { 0, 4, 7, 4 } };
            for (int q = 0; q < 8; q++) { float o = q * 4; for (int i = 0; i < 4; i++) { m.Add(Song.Bass, o + i, .8f, root[q] + walk[q % 4][i], .22f, .25f); m.Add(brush, o + i, .5f, 60, i % 2 == 1 ? .20f : .10f); if (i % 2 == 1) m.Add(brush, o + i + .66f, .3f, 60, .09f); } foreach (int n in ch[q]) { m.Add(vib, o + .66f, .5f, n, .055f, .4f); m.Add(vib, o + 2.66f, 1, n, .05f, .5f); } }
            foreach (var (w, l, n) in new (float, float, int)[] { (0, .6f, 81), (.66f, .3f, 79), (1, 1.6f, 76), (4.66f, .3f, 77), (5, .6f, 76), (5.66f, 1.4f, 74), (8, .6f, 77), (8.66f, .3f, 79), (9, 1.6f, 82), (12.66f, .3f, 81), (13, .6f, 79), (13.66f, 1.6f, 76), (16, .6f, 84), (16.66f, .3f, 81), (17, 1.6f, 79), (20.66f, .3f, 77), (21, 2, 74), (24.66f, .3f, 77), (25, .6f, 79), (25.66f, 1.6f, 82), (28.66f, .3f, 79), (29, 2.4f, 77) }) m.Add(vib, w, l, n, .13f, .5f); s.Music(Snd.MUSIC, m);
        }

        // ------------------------------------------------------------------ colours and places
        static Color C(string h) => Gfx.Hex(h); static readonly Color Ink = C("#2A2C31"), Ivory = C("#FFF6DF"), Right = C("#1E7F4C"), Near = C("#F5B82E"), Not = C("#4A4D55"), KeyC = C("#FFFDF5"), Used = C("#D8D2C2"), None = new(0, 0, 0, 0), Tile = C("#CFE0DA"), Red = C("#A32A1C"); static readonly string[] ROWS = { "qwertyuiop", "asdfghjkl", "zxcvbnm" };
        float Low => Hud.H - 9 - Mathf.Clamp((Hud.H - 740) * .2f, 0, 34); float KeyH => Mathf.Clamp((Low - (Hud.H * .62f + 36)) / 3, 48, 66); float KeyTop => Low - 3 * KeyH; const float KW = 40.6f;
        Vector2 KeyAt(int k) { if (k >= 26) return new Vector2(k == 26 ? 33.5f : 378.5f, KeyTop + 2.5f * KeyH); char c = (char)('a' + k); for (int r = 0; r < 3; r++) { int i = ROWS[r].IndexOf(c); if (i >= 0) return new Vector2(206 + (i - (ROWS[r].Length - 1) / 2f) * KW, KeyTop + (r + .5f) * KeyH); } return default; }
        int Under(Vector2 p) { if (p.y < KeyTop - 5) return -1; int best = -1; float near = 1e9f; for (int k = 0; k < 28; k++) { var q = KeyAt(k); float dx = Mathf.Max(0, Mathf.Abs(p.x - q.x) - (k >= 26 ? 30 : 19)), dy = Mathf.Max(0, Mathf.Abs(p.y - q.y) - KeyH / 2 + 2), d = dx * dx + dy * dy + .001f * (p - q).sqrMagnitude; if (d < near) { near = d; best = k; } } return near < 900 ? best : -1; }
        float PY => Mathf.Min(66, (KeyTop - 18 - (Hud.Top + 58)) / 6); float PX => Mathf.Min(60.5f, PY * 1.0f + 6); float Row0 => Hud.Top + 58 + (KeyTop - 18 - (Hud.Top + 58) - 6 * PY) / 2 + PY / 2; Vector2 Flap(int r, int i) => new(206 + (i - 2) * PX, Row0 + r * PY);

        // ------------------------------------------------------------------ what moves: the board follows the rules a little later
        sealed class Row { public FiveRules.Guess g; public float t; public int landed; public bool Long => g.mark[0] == 2 && g.mark[1] == 2 && g.mark[2] == 2 && g.mark[3] == 2 && !g.clue; public float At(int i) => i * .15f + .32f + (i == 4 && Long ? .42f : 0); public float All => At(4) + .08f; } readonly List<Row> view = new();
        enum Turn { None, Found, Clear, Clue, Both, Missed } Turn turn; float turnT, sceneT, shown, shakeT, hopT = 9, plate; readonly int[] known = new int[26]; readonly float[] push = new float[28], land = new float[26]; int seen, bonus; FiveRules.Guess clue; string answerShown; Material ground, low, mid, line; bool Done => turn is Turn.Both && turnT > 2.1f || turn == Turn.Missed && turnT > 3; bool Blocked => turn != Turn.None || hopNext;
        bool hopNext; Turn wait;
        protected override void Build() { ground = Page.Mat(2900, "GROUND"); low = Page.Mat(2910); mid = Page.Mat(2920); line = Page.Mat(3950); }
        void LookBegin() { view.Clear(); turn = wait = Turn.None; hopNext = false; turnT = sceneT = shakeT = plate = 0; hopT = 9; seen = bonus = level = 0; clue = default; shown = 0; answerShown = null; for (int i = 0; i < 26; i++) { known[i] = -1; land[i] = 0; } System.Array.Clear(push, 0, 28); R.said.Clear(); Page.Eye(); }
        void Heard()
        {
            foreach (var e in R.said) switch (e.ev)
            {
                case FiveRules.Ev.Short: case FiveRules.Ev.Unknown: shakeT = 1; refused = e.ev == FiveRules.Ev.Unknown; Snd.Play((int)Sfx.No, .5f); break; case FiveRules.Ev.Row: view.Add(new Row { g = R.last }); Snd.Play((int)Sfx.Enter, .5f); break;
                case FiveRules.Ev.Found: hopNext = true; bonus = e.n; wait = e.a == 1 ? Turn.Both : Turn.Found; break; case FiveRules.Ev.Next: clue = R.rows[0]; break; case FiveRules.Ev.Missed: hopNext = true; wait = Turn.Missed; answerShown = R.Answer; break;
            }
            R.said.Clear();
        }
        void Lively(float dt)
        {
            sceneT += dt; turnT += dt; hopT += dt; shakeT = Mathf.MoveTowards(shakeT, 0, dt * 2.6f); plate = Mathf.MoveTowards(plate, R.word == 1 && turn is not (Turn.Found or Turn.None) || view.Count > 0 && view[0].g.clue ? 1 : 0, dt * 3); for (int i = 0; i < 28; i++) push[i] = Mathf.MoveTowards(push[i], 0, dt * 6); for (int i = 0; i < 26; i++) land[i] = Mathf.MoveTowards(land[i], 0, dt * 3); shown = Mathf.MoveTowards(shown, seen, Mathf.Max(80, (seen - shown) * 7) * dt);
            bool still = true; for (int r = 0; r < view.Count; r++)
            {
                var v = view[r]; float was = v.t; v.t += dt; for (int i = 0; i < 5; i++) { float go = v.At(i) - .32f - (i == 4 && v.Long ? .42f : 0); if (was <= go && v.t > go && dt > 0) { Snd.Play((int)Sfx.Run, .34f, 1 + .02f * i); if (i == 4 && v.Long) Snd.Play((int)Sfx.Run, .34f, 1.05f); } }
                while (v.landed < 5 && v.t >= v.At(v.landed)) { int i = v.landed++, m = v.g.mark[i], k = v.g.w[i] - 'a'; if (m > known[k]) { known[k] = m; land[k] = 1; } seen += v.g.pay[i]; Snd.Play((int)(m == 2 ? Sfx.Right : m == 1 ? Sfx.Near : Sfx.Not), m == 0 ? .4f : .45f, m == 2 ? Mathf.Pow(2, new[] { 0, 2, 4, 5, 7 }[i] / 12f) : 1); if (i == 4) { int sum = 0; foreach (int q in v.g.pay) sum += q; if (sum > 0) { /* beside the row, between the edge of the glass and the frame */ string q = sum < 100 ? "+" + sum : sum.ToString(); float free = Flap(r, 0).x - PX / 2 - 14; Hud.PopHud(q, free / 2 + 1, Flap(r, 0).y, Mathf.Min(23, 23 * (free - 7) / Hud.Width(q, 23)), Ink, Tile, 1.5f, 12); } } } if (v.t < v.All) still = false;
            }
            if (hopNext && still) { hopNext = false; turn = wait; turnT = 0; if (turn == Turn.Missed) Snd.Play((int)Sfx.Missed, .55f); else { hopT = 0; seen += bonus; Hud.PopHud("+" + bonus, 322, Hud.Top + 22, 36, Right, Tile, 1.6f, 8); Snd.Play((int)(turn == Turn.Both ? Sfx.Both : Sfx.Found), .6f); } }
            if (turn == Turn.Found && turnT > 1.15f) { turn = Turn.Clear; turnT = 0; Snd.Play((int)Sfx.Clear, .5f); } if (turn == Turn.Clear && turnT > .55f) { turn = Turn.Clue; turnT = 0; for (int i = 0; i < 26; i++) known[i] = -1; view.Clear(); view.Add(new Row { g = clue }); Snd.Play((int)Sfx.Clue, .5f); } if (turn == Turn.Clue && turnT > .95f) turn = Turn.None;
        }

        // ------------------------------------------------------------------ the picture
        static float Hash(int a, int b, int c) { uint h = (uint)(a * 73856093 ^ b * 19349663 ^ c * 83492791); h ^= h >> 13; h *= 1274126177; return (h >> 8) / 16777216f; }
        /// <summary>One flap. mark: -1 plain, 0 not in the word, 1 elsewhere, 2 right. run: it runs through other letters.</summary>
        void Card(Vector2 p, char c, int mark, bool run, float a = 1, float big = 1, int seed = 0)
        {
            float w = (PX - 5) * big, h = (PY - 5) * big, fold = 0; if (run) { float u = sceneT / .046f + seed * .37f; int n = (int)u; fold = u - n; c = (char)('a' + (int)(Hash(n, seed, 5) * 26)); mark = -1; } var col = mark switch { 2 => Right, 1 => Near, 0 => Not, _ => Ink }; if (mark == 0) p.y += 1.5f;
            Page.Put(mid, p.x, p.y, w + 8, h + 8, col.A(a), 1, (mark < 0 ? 0 : mark) + (run ? .5f * fold + .1f : 0)); if (c >= 'a') { float sy = run ? .35f + .65f * Mathf.Abs(1 - 2 * fold) : 1; Page.Word(char.ToUpperInvariant(c).ToString(), p.x, p.y + (mark == 2 ? 2 : mark == 1 ? -2 : 0), Mathf.Min(w * .84f, h * .79f), (mark == 1 ? Ink : mark == 0 ? Color.white : mark == 2 ? Color.white : Ivory).A(a), None, 1, 1, sy); } Page.Put(line, p.x, p.y, w + 2, 5, Color.black.A(a), 5);
        }
        protected override void Draw()
        {
            Page.Eye(); int rows = 6; float bx = 2.5f * PX + 11, y0 = Row0 - PY / 2 - 9, y1 = Row0 + (rows - .5f) * PY + 9; Shader.SetGlobalVector("_FlView", new Vector4(Hud.H, sceneT, KeyTop, 0)); Shader.SetGlobalVector("_FlBoard", new Vector4(206, (y0 + y1) / 2, bx, (y1 - y0) / 2)); Page.Ground(ground, Color.white);
            bool clear = turn == Turn.Clear; int ghost = -1;
            bool quiet = Bot || Over || Hud.quiet || Blocked; if (!quiet && !typedOnce && view.Count == 0 && sceneT > .7f) ghost = Teach.Taps(.46f, 1, KeyAt('s' - 'a') + new Vector2(2, 6), KeyAt('t' - 'a') + new Vector2(2, 6), KeyAt('o' - 'a') + new Vector2(2, 6), KeyAt('n' - 'a') + new Vector2(2, 6), KeyAt('e' - 'a') + new Vector2(2, 6), KeyAt(26) + new Vector2(2, 6)); else if (!quiet && full > 2.5f && !refused && !entered) Teach.Tap(KeyAt(26) + new Vector2(2, 6)); else if (!quiet && refused && !backed && shakeT <= 0) Teach.Tap(KeyAt(27) + new Vector2(2, 6));
            for (int r = 0; r < rows; r++) for (int i = 0; i < 5; i++)
            {
                var p = Flap(r, i); if (r == 5 && plate > 0) { if (i == 2) Page.Put(mid, 206, p.y + PY * .5f * (1 - Ease.S(plate)), 5 * PX + 2, (PY - 3) * Ease.S(plate), C("#5C626B"), 6); if (plate >= 1) continue; }
                if (r < view.Count) { var v = view[r]; bool on = i < v.landed; float go = v.At(i) - .32f - (i == 4 && v.Long ? .42f : 0); if (hopT < 1.6f && (r == view.Count - 1 || turn == Turn.Both)) { float u = hopT * 3.6f - i * .28f - (turn == Turn.Both ? (view.Count - 1 - r) * .35f : 0); if (u is > 0 and < 1) p.y -= 11 * Mathf.Sin(u * Mathf.PI); } bool run = !on && v.t >= go || clear; Card(p, v.g.w[i], on ? v.g.mark[i] : -1, run, 1, on && v.t - v.At(i) < .14f ? 1.06f : 1, r * 7 + i); }
                else if (r == view.Count && !Blocked) { bool has = i < R.typed.Length; if (shakeT > 0) p.x += 6 * shakeT * Mathf.Sin(shakeT * 26); Card(p, has ? R.typed[i] : ' ', -1, false, refused ? .62f : 1); if (!has && ghost > i) Page.Word("STONE"[i].ToString(), p.x, p.y, Mathf.Min((PX - 5) * .84f, (PY - 5) * .79f), Ivory.A(.42f * Teach.Seen), None); if (i == R.typed.Length && ghost < 0) Page.Put(line, p.x, p.y + PY * .5f - 10, 22, 4, Ivory.A(.35f + .3f * Mathf.Sin(sceneT * 5)), 5, 1); }
                else Card(p, ' ', -1, clear && r < view.Count);
            }
            if (refused && !Blocked && view.Count < rows) { /* no such word: a red sign beside the row until a letter changes */ var p = new Vector2((Flap(0, 0).x - PX / 2 - 14) / 2 + 2, Flap(view.Count, 0).y); float big = 1 + .25f * shakeT; Page.Put(mid, p.x, p.y, 38 * big, 38 * big, Red, 1); foreach (float t in new[] { -45f, 45 }) Page.Put(line, p.x, p.y, 19 * big, 4.5f, Color.white, 5, 1, t); }
            if (view.Count > 0 && view[0].g.clue) Page.Put(mid, Flap(0, 0).x - PX / 2 - 21, Row0, 30, PY - 4, C("#5C626B"), 7);
            float ty = Hud.Top + 22; Hud.Text(Mathf.RoundToInt(shown).ToString(), 206, ty, 40, Ink, Tile); for (int i = 0; i < 2; i++) Page.Put(mid, 28 + i * 27, ty, 28, 24, i < R.word || R.won ? Right : i == R.word ? Ink : C("#9DB5AD"), 1, i < R.word || R.won ? 2 : 0);
            float up = turn == Turn.Missed && turnT > .35f ? Ease.Back((turnT - .35f) / .35f) : 0, plateY = Mathf.Lerp(Hud.H + 80, KeyTop + 1.45f * KeyH, up);
            for (int k = 0; k < 28; k++)
            {
                var p = KeyAt(k); float see = up <= 0 ? 1 : Mathf.Abs(p.y - plateY) < PY / 2 + 25 && Mathf.Abs(p.x - 206) < 2.5f * PX + 30 ? 0 : 1 - .6f * Mathf.Clamp01(up); /* letters lie above all plates */ float d = push[k], w = k >= 26 ? 60 : 37.6f, h = KeyH - 5; p.y += 2.5f * d; int st = k < 26 ? known[k] : -1; float pop = k < 26 ? 1 + .12f * land[k] : 1; bool ready = k == 26 && R.typed.Length == 5 && !Blocked && !refused; var c = st switch { 2 => Right, 1 => Near, 0 => Used, _ => ready ? Right : KeyC }; if (st == 0) p.y += 1.5f;
                Page.Put(mid, p.x, p.y, w + 10, h + 10, Color.Lerp(c, Color.black, .10f * d), k == 27 ? 4 : 2, st == 2 ? 2 : st == 1 ? 1 : st == 0 ? 3 : 0, 0, pop, pop); if (k < 26) Page.Word(((char)('A' + k)).ToString(), p.x, p.y, 31 * pop, (st == 2 ? Color.white : st == 0 ? C("#6E6A5E") : Ink).A(see), None); else if (k == 26) Page.Word("ENTER", p.x, p.y, 17.5f, (ready ? Color.white : Ink).A(see), None, .86f);
            }
            if (turn == Turn.Missed && turnT > .35f) { float u = up, y = plateY; Page.Put(low, 206, KeyTop + 1.6f * KeyH, 1400, 3.6f * KeyH + 30, C("#1B1D22").A(.55f * Mathf.Clamp01(u)), 8); Page.Put(mid, 206, y, 5 * PX + 28, PY + 26, C("#5C626B"), 6); for (int i = 0; i < 5; i++) { bool run = turnT < .8f + i * .13f; Card(new Vector2(206 + (i - 2) * PX, y), answerShown[i], 2, run, 1, 1, 90 + i); } }
        }
    }
}
