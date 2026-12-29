using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>One day of 45 pieces on a small terrace; full rows and columns sink away. The rules are in DropRules, what it looks and sounds like in BlockDrop.Look.</summary>
    public sealed partial class BlockDrop : Game
    {
        DropRules R; int level; static bool laidOne; /* what this player has done since the page was opened */ System.Random dice; float think;
        /// <summary>The piece in the hand: whose finger, which slot, where the finger is, where it began, whether it has left its pad; and the piece that was only tapped.</summary>
        int owner, slot = -1, chosen = -1; Vector2 at, began; bool moved; int aimAt = -1; Vector2 to; float held, tapT; int tapped = -1;
        public override string Hand => "drag"; protected override bool WaitsBack => false; protected override float OverDelay => R.whole ? 2.6f : 3.4f; protected override void Halted() => Drop();
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 3 : 1 + rng.I(1 << 30); R = new DropRules((uint)seed); dice = new System.Random(seed); owner = 0; System.Array.Clear(on, 0, on.Length); System.Array.Clear(landed, 0, landed.Length); System.Array.Clear(landT, 0, landT.Length); System.Array.Clear(now, 0, now.Length); slot = chosen = aimAt = tapped = -1; tapT = 0; moved = false; think = preview ? .4f : 1; if (preview) Ahead(33); LookBegin();
        }
        /// <summary>Plays on by itself until so many pieces lie: the preview shows the golden hour.</summary>
        void Ahead(int n) { for (int guard = 0; guard < 4000 && R.placed < n && !R.over; guard++) { if (R.wait > 0) { R.Step(.1); continue; } Best(out int s, out int c, 0); if (s < 0) break; R.Place(s, c); } for (int i = 0; i < 20 && R.wait > 0; i++) R.Step(.1); if (R.over) { R = new DropRules(3); for (int i = 0; i < 20; i++) R.Step(.1); } }
        void Drop() { if (slot >= 0) Return(slot, moved); owner = 0; slot = aimAt = -1; moved = false; System.Array.Clear(on, 0, on.Length); }
        /// <summary>A second thumb that landed on a piece while the first was busy: it waits, and takes its piece when the first lifts, or at once if the first only lies there and this one begins to pull.</summary>
        readonly bool[] on = new bool[10]; readonly Vector2[] landed = new Vector2[10], now = new Vector2[10]; readonly float[] landT = new float[10]; /* when it landed: a thumb that has rested long chooses nothing when it lifts */
        void Take(int id, Vector2 p) { on[id] = false; int s = Pad(p); if (s < 0 || R.piece[s] < 0) return; owner = id; slot = s; at = began = p; moved = false; held = 0; if (!R.Open(s)) { Shake(s); owner = 0; slot = -1; } else Snd.Play((int)Sfx.Lift, .45f); }
        /// <summary>Upper left cell of the piece in the hand, in cells, not rounded.</summary>
        Vector2 Corner(int s, Vector2 p) { int k = R.piece[s]; var m = Hang(k, p); return new Vector2((m.x - BoardX) / Cell - DropRules.Wide(k) / 2f, (m.y - BoardY) / Cell - DropRules.High(k) / 2f); }
        void Aim() { if (slot < 0 || !moved) { aimAt = -1; return; } var c = Corner(slot, at); aimAt = R.wait > 0 || R.over ? -1 : R.Near(R.piece[slot], c.x, c.y); }
        void Down(int id, Vector2 p)
        {
            if (R.over) return; landT[id] = sceneT; int s = Pad(p); if (owner != 0 && (moved || held < .4f)) { on[id] = s >= 0; landed[id] = now[id] = p; return; } if (owner != 0) Drop(); /* a thumb that only lies on a piece gives way */ if (s >= 0 && R.piece[s] >= 0) { Take(id, p); return; }
            if (chosen < 0 || R.piece[chosen] < 0 || !OnBoard(p)) return; int k = R.piece[chosen]; int c = R.wait > 0 ? -1 : R.Near(k, (p.x - BoardX) / Cell - DropRules.Wide(k) / 2f, (p.y - BoardY) / Cell - DropRules.High(k) / 2f, 1.1); if (c < 0) { Shake(chosen); return; } int was = chosen; chosen = -1; Lay(was, c);
        }
        void Move(int id, Vector2 p)
        {
            if (on[id] && owner != id) { now[id] = p; if (owner == 0 || moved || (p - landed[id]).magnitude <= 9) return; var a = landed[id]; Drop(); Take(id, a); } if (owner != id || slot < 0) return; at = p; if (!moved && (p - began).magnitude > 9) { moved = true; chosen = -1; } Aim();
        }
        void Up(int id, bool lost)
        {
            on[id] = false; if (owner != id) return; int s = slot; Aim(); int c = aimAt; bool went = moved; owner = 0; slot = aimAt = -1; moved = false; if (s >= 0) Let(s, c, went, lost, sceneT - landT[id] >= .6f); int o = 3 - id; if (o is 1 or 2 && on[o] && owner == 0 && !R.over) { var a = landed[o]; Take(o, a); if (owner == o) Move(o, now[o]); }
        }
        void Let(int s, int c, bool went, bool lost, bool rested)
        {
            if (lost) { Return(s, went); return; } if (!went) { bool twice = tapped == s && sceneT - tapT < .32f; if (!twice && !rested) { chosen = chosen == s ? -1 : s; tapped = s; tapT = sceneT; } /* a double tap is one tap, a long press none */ Return(s, false); return; } if (c < 0) { Return(s, true); Snd.Play((int)Sfx.Back, .4f); return; } Lay(s, c);
        }
        void Lay(int s, int c) { if (R.Place(s, c)) { if (!Bot) laidOne = true; chosen = tapped = -1; } Heard(); }
        /// <summary>A sensible place: many lines, few holes and edges, room for the 3 by 3. care: how much luck is in it.</summary>
        void Best(out int bs, out int bc, double care)
        {
            bs = bc = -1; double best = -1e9; for (int s = 0; s < 3; s++) { int p = R.piece[s]; if (p < 0) continue; for (int r = 0; r + DropRules.High(p) <= 8; r++) for (int c = 0; c + DropRules.Wide(p) <= 8; c++) if (R.Fits(p, c, r)) { double v = Value(s, p, c, r) + care * (dice.NextDouble() - .5); if (v > best) { best = v; bs = s; bc = r * 8 + c; } } }
        }
        double Value(int s, int p, int c, int r)
        {
            ulong b = DropRules.With(R.board, p, c, r), f = DropRules.Full(b, out int n); b &= ~f; bool B(int x, int y) => x < 0 || y < 0 || x > 7 || y > 7 || (b >> (y * 8 + x) & 1) != 0; int edge = 0, hole = 0; for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) { bool me = B(x, y); if (x < 7 && me != B(x + 1, y)) edge++; if (y < 7 && me != B(x, y + 1)) edge++; if (!me && B(x - 1, y) && B(x + 1, y) && B(x, y - 1) && B(x, y + 1)) hole++; } double v = n * n * 14 - edge * 1.6 - hole * 9; for (int q = 0; q < 3; q++) if (q != s && R.piece[q] >= 0 && !DropRules.Any(b, R.piece[q])) v -= 60; if (!DropRules.Any(b, 30)) v -= 8; return v;
        }
        void Demo(float dt)
        {
            if (R.over) { if (owner != 0) Drop(); return; } if (owner == 0) { if (R.wait > 0 || (think -= dt) > 0) return; Best(out int s, out int c, 14 * clumsy); if (s < 0) return; Down(9, PadAt(s) + new Vector2((float)(dice.NextDouble() - .5) * 30, 14)); if (slot < 0) { think = .5f; return; } int k = R.piece[s]; var m = new Vector2(BoardX + (c % 8 + DropRules.Wide(k) / 2f) * Cell, BoardY + (c / 8 + DropRules.High(k) / 2f) * Cell); to = m + new Vector2((float)(dice.NextDouble() - .5) * .5f * Cell, Below(k) + (float)(dice.NextDouble() - .5) * .5f * Cell); return; }
            held += dt; var d = to - at; float v = Mathf.Clamp(d.magnitude * 9, 120, preview ? 800 : 950); Move(9, Vector2.MoveTowards(at, to, v * dt)); if ((to - at).magnitude < 2 && held > .3f) { Up(9, false); think = preview ? .38f : .9f + 1.1f * (float)dice.NextDouble(); }
        }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0) Demo(dt); }
            else foreach (var e in touches) { bool two = e.type >= Bridge.Ev.Down2; int id = two ? 2 : 1; var p = new Vector2(e.x, Hud.H - e.y); switch (two ? e.type - 10 : e.type) { case Bridge.Ev.Down: Down(id, p); break; case Bridge.Ev.Move: Move(id, p); break; case Bridge.Ev.Up: Move(id, p); Up(id, false); break; default: Up(id, true); break; } }
            if (owner != 0 && !Bot) held += dt; if (dt > 0) R.Step(dt); if (R.events.Count > 0) Heard(); Lively(dt); SetScore(R.score); level = R.set; if (!R.over) return; Drop(); if (preview) { if (endT > 1.6f) Restart(true); } else { Ended(); EndRun(); }
        }
    }
}
