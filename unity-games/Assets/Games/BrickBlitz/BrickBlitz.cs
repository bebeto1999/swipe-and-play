using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Six windows of heavy glass in a dark gallery. A ball of light is kept in the air with a bar under the thumb. A pane cracks and breaks; the panes that rested on it lose their hold, fall, and break what they fall on. Glass that falls on the bar shortens it for a moment.
    /// Everything broken before the ball comes back to the bar counts as one row and pays more each time. A clear prism splits the ball. Three balls, one more after the third window.
    /// </summary>
    public sealed partial class BrickBlitz : Game
    {
        sealed class Pane { public int col, row, colour, hits, most; public float x, y, v, shake, crackAt, crackBy; public bool prism, loose, falling, gone; } sealed class Ball { public Vector2 p, v; public bool held, gone; public float hot; }
        const int COLS = 6, STAGES = 6, MOST = 3; const float PW = 1.52f, PH = .86f, GX = 1.60f, GY = .95f, R = .23f, STEP = 1 / 240f;
        // small letters: one hit; capitals: two; * a prism. Each window from the top down
        static readonly string[][] WINDOWS =
        {
            new[] { "aabbaa", "bccccb", ".c**c." }, new[] { "a.bb.a", "abccba", "dccccd", ".d..d." }, new[] { "ee..ee", "eBBBBe", ".b*db.", "..dd.." },
            new[] { "ccCCcc", "d....d", "dB*b.d", "d.bB.d", "dddddd" }, new[] { "..EE..", ".eaae.", "ea**ae", "EaAAaE", ".e..e." }, new[] { "AabbcC", "D.EE.F", "de**ef", "D.EE.F", "aBbCcD" },
        };
        readonly List<Pane> panes = new(); readonly List<Ball> balls = new(); float barX, barWas, acc, stageT, lone, stall, letGo, waits, entering, barHot; int stage, level, spare, chain, best, broken; bool over, all; bool begun => TouchedYet; string how = ""; float ph = PH, gy = GY, room = 9, lowest; public static float from;
        public override string Hand => "drag"; protected override bool AnyThumb => true; protected override float OverDelay => 1.9f;
        float High => Hud.H / PerUnit; float Top => High / 2 - Hud.Top / PerUnit - 1.15f; float BarY => -High / 2 + Mathf.Lerp(1.9f, 2.5f, Mathf.InverseLerp(14, 17, High)); float Floor => BarY - 1.6f; float BarW => Mathf.Lerp(2.6f, 1.65f, stage / 5f) * (1 - .38f * Ease.S(Mathf.Clamp01(short_ * 4))); float short_; const float REACT = .3f; float Pace => Mathf.Lerp(10.2f, 19.5f, stage / 5f); /** <summary>Never so fast that a ball from the lowest row is at the bar in less than REACT.</summary> */ float Speed => Mathf.Min(Pace * (1 + .012f * Mathf.Min(20, stageT)), room / REACT);

        protected override void Begin() { stage = level = preview ? 1 : Mathf.Clamp((int)from - 1, 0, STAGES - 1); spare = MOST - 1; chain = best = broken = 0; over = all = false; botAim = 0; how = ""; acc = lone = barX = barWas = 0; balls.Clear(); LookBegin(); Open(); }
        void Open()
        {
            panes.Clear(); balls.Clear(); balls.Add(new Ball { held = true }); stageT = stall = letGo = waits = short_ = 0; entering = 1; var w = WINDOWS[stage]; Rows(w.Length); bool flip = rng.F() < .5f; int turn = rng.I(6); for (int r = 0; r < w.Length; r++) for (int c = 0; c < COLS; c++) { char ch = w[r][flip ? COLS - 1 - c : c]; if (ch == '.') continue; int most = ch == '*' ? 1 : char.IsUpper(ch) ? 2 : 1; panes.Add(new Pane { col = c, row = r, colour = ch == '*' ? 6 : (char.ToLower(ch) - 'a' + turn) % 6, prism = ch == '*', hits = most, most = most, x = (c - 2.5f) * GX, y = Top - over_ - ph / 2 - r * gy }); } NewWindow();
        }
        /// <summary>On a short screen the rows are made flatter, as far as it takes to leave the thumb its time under the lowest one.</summary>
        float over_; void Rows(int n) { for (float k = 1; ; k -= .02f) { ph = PH * k; gy = GY * k; over_ = Mathf.Lerp(.5f, .67f, (k - .62f) / .38f); lowest = Top - over_ - ph - (n - 1) * gy; room = lowest - 2 * R - BarY - .22f; if (room >= REACT * 1.08f * Pace || k < .63f) return; } }

        // ------------------------------------------------------------------ the bar goes with the thumb, wherever it is
        void Slide() { foreach (var e in touches) { if (e.type == Bridge.Ev.Down) { lastX = e.x; Serve(); } else if (e.type == Bridge.Ev.Move) { Push((e.x - lastX) / PerUnit * 1.25f); lastX = e.x; } } }
        float lastX; void Push(float d) => barX = Mathf.Clamp(barX + d, -5 + BarW / 2, 5 - BarW / 2);
        protected override void TouchedBack() => lastX = finger.pos.x;
        void Serve() { foreach (var b in balls) if (b.held && entering <= 0) { b.held = false; float a = (barX > 0 ? -1 : 1) * rng.R(.18f, .42f); b.v = new Vector2(Mathf.Sin(a), Mathf.Cos(a)) * Speed; chain = 0; Served(); } }
        protected override void Step(float dt)
        {
            if (!Bot) Slide(); Lively(dt); if (over) { lone += dt; if (preview && lone > 2.6f) Restart(true); return; } if (dt <= 0) return; acc = Mathf.Min(acc + dt, .1f); while (acc >= STEP) { acc -= STEP; Small(); if (over) return; }
        }
        void Small()
        {
            const float h = STEP; if (entering > 0) { entering -= h * 1.5f; } stageT += h; stall += h; short_ = Mathf.Max(0, short_ - h); if (Bot) BotMove(h); barWas = Mathf.Lerp(barWas, barX, .02f);
            foreach (var b in balls) { if (b.held) { b.p = new Vector2(barX, BarY + .22f + R); if (entering <= 0) { waits += h; if (waits > (Bot ? .5f : begun ? 1.6f : 3)) { waits = 0; Serve(); } } continue; } Fly(b, h); }
            balls.AddRange(fresh); fresh.Clear(); for (int i = balls.Count - 1; i >= 0; i--) if (balls[i].gone) balls.RemoveAt(i); if (balls.Count == 0 && !Loose()) { // glass that is on its way down lands first: it may clear the window. A bar that nobody has touched does not get another ball
                if (spare <= 0 || !begun && !Bot) { End("LIGHT OUT"); return; } spare--; waits = 0; chain = 0; balls.Add(new Ball { held = true }); Missed(); }
            int left = 0; Pane low = null; foreach (var p in panes) { if (p.gone) continue; left++; p.shake = Mathf.Max(0, p.shake - h); if (p.loose && !p.falling && p.shake <= 0) p.falling = !Under(p); if (p.falling) Fall(p, h); else if (low == null || p.y < low.y) low = p; }
            // the last ones let go by themselves, and so does the lowest when nothing has broken for a while
            bool flying = false; foreach (var b in balls) flying |= !b.held; if (!flying) stall = 0; if (left > 0 && low != null && !low.loose && flying && (stall > 6 || left <= 4 && (letGo += h) > 1.5f)) { stall = letGo = 0; Loosen(low); }
            panes.RemoveAll(p => p.gone); if (panes.Count == 0) { stage++; level = stage; int pay = 100 * stage; AddScore(pay); Cleared(pay); if (stage >= STAGES) { all = true; stage = STAGES - 1; AddScore((spare + 1) * 300); End("ALL CLEAR"); return; } if (stage % 3 == 0) spare = Mathf.Min(MOST, spare + 1); Open(); }
        }
        bool Loose() { foreach (var p in panes) if (!p.gone && (p.falling || p.loose && (p.shake > 0 || !Under(p)))) return true; return false; }
        void Fly(Ball b, float h)
        {
            float s = Speed, m = b.v.magnitude; b.v *= Mathf.Lerp(1, s / Mathf.Max(.1f, m), h * 6); b.p += b.v * h; b.hot = Mathf.Max(0, b.hot - h * 3); if (b.p.x < -5 + R) { b.p.x = -5 + R; b.v.x = Mathf.Abs(b.v.x); Wall(b); } else if (b.p.x > 5 - R) { b.p.x = 5 - R; b.v.x = -Mathf.Abs(b.v.x); Wall(b); } if (b.p.y > Top - R) { b.p.y = Top - R; b.v.y = -Mathf.Abs(b.v.y); Wall(b); }
            if (b.v.y < 0 && b.p.y < BarY + .22f + R && b.p.y > BarY - .35f && Mathf.Abs(b.p.x - barX) < BarW / 2 + R * .9f) { float off = Mathf.Clamp((b.p.x - barX) / (BarW / 2 + R), -1, 1), a = off * 1.02f; b.v = new Vector2(Mathf.Sin(a), Mathf.Cos(a)) * s; b.p.y = BarY + .22f + R; chain = 0; barHot = 1; b.hot = 1; OnBar(b); }
            if (b.p.y < Floor - 1) { b.gone = true; return; }
            foreach (var p in panes) { if (p.gone) continue; float dx = b.p.x - Mathf.Clamp(b.p.x, p.x - PW / 2, p.x + PW / 2), dy = b.p.y - Mathf.Clamp(b.p.y, p.y - ph / 2, p.y + ph / 2); if (dx * dx + dy * dy > R * R) continue; float ox = PW / 2 + R - Mathf.Abs(b.p.x - p.x), oy = ph / 2 + R - Mathf.Abs(b.p.y - p.y); if (ox < oy) { float d = Mathf.Sign(b.p.x - p.x); b.v.x = d * Mathf.Abs(b.v.x); b.p.x += d * ox; } else { float d = Mathf.Sign(b.p.y - p.y); b.v.y = d * Mathf.Abs(b.v.y); b.p.y += d * oy; } b.hot = 1; Strike(p, b.p, false); break; }
            // never so flat that it only goes to and fro
            float low = .30f * s; if (Mathf.Abs(b.v.y) < low) { b.v.y = low * (b.v.y >= 0 ? 1 : -1); b.v = b.v.normalized * s; }
        }
        bool Under(Pane p) { foreach (var q in panes) if (q != p && !q.gone && q.col == p.col && q.y < p.y && p.y - q.y < gy + .03f) return true; return false; }
        void Fall(Pane p, float h)
        {
            p.v += 26 * h; p.y -= p.v * h; foreach (var q in panes) if (q != p && !q.gone && !q.falling && q.col == p.col && q.y < p.y && p.y - q.y < ph + .02f) { p.y = q.y + gy; p.falling = false; bool hard = p.v > 3; p.v = 0; if (hard) { Strike(q, new Vector2(q.x, q.y + ph / 2), true); if (!p.gone) Strike(p, new Vector2(p.x, p.y - ph / 2), true); } return; }
            bool onBar = Mathf.Abs(p.x - barX) < (BarW + PW) / 2 && p.y - ph / 2 < BarY + .2f && p.y > BarY; if (onBar) { short_ = 3; Hurt(); } if (onBar || p.y < Floor) Break(p, new Vector2(p.x, p.y - ph / 2), true);
        }
        void Strike(Pane p, Vector2 at, bool byFall) { p.hits--; p.crackAt = Mathf.Clamp(at.x - p.x, -.6f, .6f); p.crackBy = Mathf.Clamp((at.y - p.y) * PH / ph, -.3f, .3f); if (p.hits <= 0) Break(p, at, byFall); else { p.shake = Mathf.Max(p.shake, .12f); Cracked(p, at); } }
        void Break(Pane p, Vector2 at, bool byFall)
        {
            if (p.gone) return; p.gone = true; stall = 0; broken++; chain++; best = Mathf.Max(best, chain); int pay = (byFall ? 15 : 10) * Mathf.Min(chain, 10); AddScore(pay); foreach (var q in panes) if (!q.gone && !q.loose && q.col == p.col && q.y > p.y && q.y - p.y < gy + .1f) Loosen(q); Shattered(p, at, pay);
            if (p.prism && !byFall) { Ball b = null; foreach (var k in balls) if (!k.held && !k.gone && (b == null || (k.p - at).sqrMagnitude < (b.p - at).sqrMagnitude)) b = k; if (b != null) for (int i = -1; i <= 1; i += 2) if (balls.Count + fresh.Count < 4) { float a = Mathf.Atan2(b.v.x, b.v.y) + i * .42f; fresh.Add(new Ball { p = b.p, v = new Vector2(Mathf.Sin(a), Mathf.Cos(a)) * Speed, hot = 1 }); } }
        }
        readonly List<Ball> fresh = new();
        /// <summary>A pane that has lost what it rested on trembles for a moment, and so do all that rest on it.</summary>
        void Loosen(Pane p) { if (p.loose) return; p.loose = true; p.shake = .28f; foreach (var q in panes) if (!q.gone && !q.loose && q.col == p.col && q.y > p.y && q.y - p.y < gy + .1f) { Loosen(q); break; } Let(p); }
        void End(string why) { how = why; over = true; lone = 0; Lost(); EndRun(); }

        // ------------------------------------------------------------------ the demo, and what a simulated player goes by
        /// <summary>The ball that comes down first, and where it will cross the bar.</summary>
        bool Coming(out float x, out float when) { x = when = 0; float soon = 99; foreach (var b in balls) { if (b.held || b.v.y > -.5f) continue; float t = (b.p.y - BarY - .45f) / -b.v.y; if (t < 0 || t >= soon) continue; soon = t; float at = b.p.x + b.v.x * t, span = 10 - 2 * R; at = Mathf.Repeat(at + 5 - R, 2 * span); x = (at > span ? 2 * span - at : at) - 5 + R; } when = soon; return soon < 90; }
        float botAim; void BotMove(float h) { if (Coming(out float x, out float t)) { if (t < .05f) botAim = rng.R(-.6f, .6f); barX = Mathf.MoveTowards(barX, Mathf.Clamp(x + botAim, -5 + BarW / 2, 5 - BarW / 2), 11 * h); } }
    }
}
