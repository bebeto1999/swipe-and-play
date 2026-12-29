using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>Words are drawn from stone to stone in a sand garden; three wheels, each with a small crossword. The rules are in WheelRules, what it looks and sounds like in WordWheel.Look.</summary>
    public sealed partial class WordWheel : Game
    {
        WheelRules R; int level; static bool wrote, mixed, mixShown; /* what this player has done since the page was opened */ System.Random dice; float think; string botWord; int botAt;
        /// <summary>The word under way: which stones, whose finger draws it, where that finger is, how long nothing has moved; tapped: the letters are touched one by one.</summary>
        readonly List<int> path = new(); int owner; bool moved, tapped; int pressed = -2, presser, early; Vector2 at; float quiet, pressT;
        public override string Hand => "drag"; protected override bool WaitsBack => false; protected override float OverDelay => 1.5f; /* a pause in the middle of a word: let go of it */ protected override void Halted() => Drop();
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 21 : 1 + rng.I(1 << 30); R = new WheelRules((uint)seed); dice = new System.Random(seed); Drop(); think = preview ? .5f : 1; botWord = null;
            if (preview) { foreach (var w in R.words.ToArray()) R.Send(w.w); while (R.wheel == 0) R.Step(.05); R.Send(R.words[1].w); R.Send(R.words[2].w); R.said.Clear(); } LookBegin();
        }
        void Drop() { path.Clear(); owner = 0; moved = tapped = false; pressed = -2; early = 0; quiet = 0; }
        string Drawn { get { var s = ""; foreach (int k in path) s += R.letters[k]; return s; } }
        void Add(int k) { path.Add(k); quiet = 0; Touched(path.Count - 1); }
        void Send() { string w = Drawn; Keep(); Drop(); if (w.Length < 3) return; bool right = R.Send(w); if (right && !Bot) wrote = true; Heard(w); }
        void Mix() { if (R.full || R.over || shufT < .3f) return; Drop(); R.Shuffle(); shufT = 0; if (!Bot) mixed = true; Snd.Play((int)Sfx.Shuffle, .5f); }
        void Down(int id, Vector2 p)
        {
            if ((p - Mixer).magnitude < 36) { if (owner == 0) Mix(); return; } int k = Under(p, 42 * Sc); if (R.Locked || R.full) return;
            if (owner != 0)
            {
                if (path.Count != 1 || k < 0) return; if (quiet < .4f && !moved) { /* two thumbs in turn: the first tap is done when the second one lands */ early = owner; owner = 0; tapped = true; pressed = -2; } else if (quiet < .4f) return; else Drop();
            }
            if (tapped) { if (pressed >= 0 && presser != id && pressT < .4f && k >= 0) Letter(pressed); if (!tapped) { owner = id; path.Clear(); moved = false; at = p; Add(k); return; } if (k < 0 && pressed >= 0 && presser != id) return; /* a second finger on bare sand */ pressed = k; presser = id; pressT = 0; return; } if (k < 0) return; owner = id; path.Clear(); moved = false; at = p; Add(k); Snd.Play((int)Sfx.Sand, .3f);
        }
        void Move(int id, Vector2 p)
        {
            if (early == id && tapped && path.Count == 1 && (p - Stone(path[0])).magnitude > 50 * Sc) { /* it was no tap but the start of a swipe */ int k = path[0]; Drop(); owner = id; at = Stone(k); Add(k); } if (tapped && pressed >= 0 && presser == id && (p - Stone(pressed)).magnitude > 50 * Sc) { int k = pressed; Drop(); owner = id; at = Stone(k); Add(k); } if (owner != id) return; var from = at; int n = Mathf.Max(1, Mathf.CeilToInt((p - from).magnitude / 9)); if ((p - from).magnitude > 1.5f) quiet = 0;
            for (int i = 1; i <= n; i++) { at = Vector2.Lerp(from, p, i / (float)n); int k = Under(at, 32 * Sc); if (k < 0) { moved |= (at - Stone(path[^1])).magnitude > 46 * Sc; continue; } if (path.Count > 1 && path[^2] == k) { path.RemoveAt(path.Count - 1); quiet = 0; Snd.Play((int)Sfx.Again, .25f); } else if (!path.Contains(k)) { moved = true; Add(k); } }
        }
        /// <summary>A stone was tapped: one more letter, or the last one taken back.</summary>
        void Letter(int k) { int i = path.IndexOf(k); if (i < 0) Add(k); else if (i == path.Count - 1) { path.RemoveAt(i); if (path.Count == 0) tapped = false; } }
        void Up(int id, bool gone)
        {
            if (early == id) early = 0;             if (tapped && pressed > -2 && presser == id) { int k = pressed; pressed = -2; if (gone) return; if (k < 0) { Send(); return; } Letter(k); return; }
            if (owner != id) return; if (gone) { Drop(); return; } if (path.Count == 1 && !moved) { owner = 0; tapped = true; return; } Send();
        }
        void Demo(float dt)
        {
            if (R.full || R.Locked) { botWord = null; Drop(); think = .7f; return; } if (botWord == null) { if ((think -= dt) > 0) return; var open = R.words.FindAll(w => !w.done); if (open.Count == 0) return; open.Sort((a, b) => a.w.Length != b.w.Length ? a.w.Length - b.w.Length : string.CompareOrdinal(a.w, b.w)); botWord = open[preview ? open.Count - 1 : 0].w; if (!preview && dice.NextDouble() < clumsy * .4) { think = 1.5f; botWord = null; return; } botAt = 0; Drop(); owner = 9; think = 0; at = Stone(Next()); Add(Next()); return; }
            int to = path.Count < botWord.Length ? Next() : -1; if (to < 0) { if ((think -= dt) > 0) return; botWord = null; Send(); think = preview ? .8f : .9f + (float)dice.NextDouble() * 1.4f; return; } think = .22f; var p = Vector2.MoveTowards(at, Stone(to), (preview ? 620 : 900) * dt); quiet = 0; at = p; if ((p - Stone(to)).magnitude < 14) Add(to);
        }
        int Next() { char c = botWord[path.Count]; for (int k = 0; k < R.letters.Length; k++) if (R.letters[k] == c && !path.Contains(k)) return k; return 0; }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0) Demo(dt); }
            else foreach (var e in touches) { bool two = e.type >= Bridge.Ev.Down2; int id = two ? 2 : 1; var p = new Vector2(e.x, Hud.H - e.y); switch (two ? e.type - 10 : e.type) { case Bridge.Ev.Down: Down(id, p); break; case Bridge.Ev.Move: Move(id, p); break; case Bridge.Ev.Up: Up(id, false); break; default: Up(id, true); break; } }
            if (path.Count > 0) { quiet += dt; pressT += dt; if (quiet > 4 && owner == 0 && pressed == -2) { Keep(); Drop(); } else if (tapped && pressed == -2 && quiet > .9f && path.Count > 2) { string w = Drawn; if (!R.got.Contains(w) && (R.extra.Contains(w) || R.words.Exists(x => x.w == w))) Send(); } }
            if (dt > 0) { int old = R.wheel; R.Step(dt, path.Count > 1); if (R.wheel != old) Drop(); /* other letters now */ } if (R.said.Count > 0) Heard(null); Lively(dt); SetScore(R.score); level = R.wheel; if (!R.over) return; if (preview) Restart(true); else { Ended(); EndRun(); }
        }
    }
}
