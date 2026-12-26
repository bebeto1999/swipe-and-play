#if UNITY_EDITOR
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated players with a thumb on the glass, and small measurements.</summary>
    public sealed partial class Bopalong
    {
        public float HeartsLeft => Rescue ? 2 : 1; Rng who1; Tile want; float handX, wantErr, wantFrom; int wantSide; float lastT;
        public override bool Plays(string who, int run, float t)
        {
            // how fast the thumb is, how far it misses, how long it looks at the last landing before it moves on, how often it does not see a drum in time
            (float v, float s, float wait, float skip) m = who switch { "good" => (6.5f, .07f, .02f, .000f), "human" => (5f, .13f, .06f, .004f), "novice" => (3.8f, .20f, .13f, .02f), "poor" => (3.0f, .28f, .20f, .05f), "idle" or "sweep" or "jump" => (0, 0, 0, 0), _ => (-1, 0, 0, 0) };
            if (m.v < 0) return false; if (t < 0) { want = null; handX = 206; lastT = 0; who1 = new Rng(800 + run); wantFrom = 0; return true; } if (t < 1 / 60f) { Send(Bridge.Ev.Down, handX, 200); return true; } if (who == "idle" || Over) return true; float dt = Mathf.Clamp(t - lastT, .001f, .1f), px = Hud.H < 600 ? 62 : 72;
            lastT = t; if (m.v == 0) { float to = who == "sweep" ? 206 + 125 * Mathf.Sin(t * (1 + run % 12 * .5f)) : Mathf.Repeat(t, .9f) < .45f ? 206 - 20 * (run % 7) : 206 + 20 * (run % 7); handX = to; Send(Bridge.Ev.Move, handX, 200); return true; }
            Tile n = null; if (cur != null && cur.kind == Kind.Glide && song < cur.End - .05f) n = cur; else foreach (var k in tiles) if (k.t > song && k.state == WAITS) { n = k; break; } if (n == null) return true;
            if (n != want) { if (n.fork != null && n.fork.chosen == 0) { wantSide = who == "good" || who1.Chance(.5f) ? n.fork.starry : -n.fork.starry; } want = n; wantErr = who1.G() * m.s * (who1.Chance(m.skip) ? 4 : 1) * (1 + .45f * Mathf.Abs(n.x - tx) / Mathf.Max(.2f, n.t - song)); wantFrom = song + m.wait * who1.R(.5f, 1.4f); }
            if (n.fork != null && n.fork.chosen == 0) foreach (var k in tiles) if (k.t == n.t && k.side == wantSide) { n = k; break; } if (song < wantFrom) return true;
            float go = Mathf.Clamp(n.X(n == cur ? song + .02f : n.t) + wantErr - tx, -m.v * dt, m.v * dt); if (Mathf.Abs(go) > .002f) { handX += go * px; Send(Bridge.Ev.Move, handX, 200); } return true;
        }
        /// <summary>`check=Road`: is every drum in reach of a thumb, are the next three always on the glass, and what is each tune made of?</summary>
        public void Road(System.Action<string> log)
        {
            for (int run = 0; run < 12; run++)
            {
                seedOverride = 60 + run; Restart(false); while (verses.Count < 14) AddVerse(); string o = ""; float worst3 = 0; var main = tiles.Where(k => k.side <= 0 && !k.intro).ToList(); for (int i = 0; i + 3 < main.Count; i++) worst3 = Mathf.Max(worst3, main[i + 3].t - main[i].End);
                foreach (var v in verses)
                {
                    var ts = main.Where(k => k.t >= v.from - .01f && k.t < v.to).ToList(); float fast = 0, close = 9; foreach (int side in new[] { -1, 1 }) { Tile a = null; foreach (var k in tiles) { if (k.intro || k.side == -side || k.t < v.from - .01f || k.t >= v.to) continue; if (a != null) { float hop = k.t - a.End, d = Mathf.Max(0, Mathf.Abs(k.x - (a.kind == Kind.Glide ? a.x1 : a.x)) - k.half * .5f); fast = Mathf.Max(fast, d / hop); close = Mathf.Min(close, hop); } a = k; } }
                    o += $"\n  {v.n + 1} {v.u.name}: {v.to - v.from:0.0} s, drums {ts.Count} (moving {ts.Count(k => k.kind == Kind.Moving)}, narrow {ts.Count(k => k.kind == Kind.Drum && k.half < Half(v.n) * .8f && k.side == 0)}, springs {ts.Count(k => k.kind == Kind.Pad)}, glides {ts.Count(k => k.kind == Kind.Glide)}), forks {forks.Count(f => f.t >= v.from && f.t < v.to)}, stars {stars.Count(s => s.t >= v.from && s.t < v.to)}, shortest hop {close:0.00} s, fastest thumb {fast:0.0}";
                }
                log($"ROAD seed {run}: three landings ahead take at most {worst3:0.00} s of {SEE_T}" + (run == 0 ? o : "")); 
            }
            seedOverride = 0;
        }
        /// <summary>`check=Cloud`: a drum is taken away while a cloud is ready, many times, also just before a fork: does the ball land on the next one, and on the side it was on?</summary>
        public void Cloud(System.Action<string> log)
        {
            int saves = 0, good = 0, mid = 0, before_ = 0, side = 0, atFork = 0; string bad = "";
            foreach (int hz in new[] { 120, 60, 30, 0 }) for (int run = 0; run < 30; run++)
            {
                autoplay = true; seedOverride = 400 + run; Restart(false); var q = new Rng(run + hz); float wait = 1; Tile gone = null, then = null; int was = 0; for (float t = 0; t < 110 && !Over; )
                {
                    float dt = hz == 0 ? q.R(.008f, .045f) : 1f / hz; t += dt; cloud = 1; Sim(dt);
                    if (gone == null) { if (song < wait) continue; Tile a = null, b = null; foreach (var k in tiles) if (k.t > song + .1f && k.state == WAITS) { if (a == null) a = k; else if (k.t > a.t) { b = k; break; } } if (a == null || b == null || a.fork != null && a.fork.chosen == 0) continue; bool f = b.fork != null && b.fork.chosen == 0; if (!f && q.Chance(.6f)) { wait = a.t; continue; } gone = a; then = b; a.half = -1; a.kind = Kind.Drum; a.len = 0; continue; }
                    if (gone.state == WAITS) continue; if (was == 0) { was = gone.hitX > 0 ? 1 : -1; if (then.side != 0 && then.fork.chosen == 0) before_++; else if (then.side != 0) { } }
                    if (then.state == WAITS) continue; if (then.state == GONE) foreach (var k in tiles) if (k.t == then.t && k.side == -then.side) then = k; saves++; if (then.state == LANDED && then.q >= 0) good++; else if (bad.Length < 200) bad += $" [{hz} Hz run {run} at {song:0.0}: drum {then.x:0.00}, ball {then.hitX:0.00}]"; if (then.q == 2) mid++; if (then.fork != null && then.t == then.fork.t) { atFork++; if (then.side == was) side++; else if (bad.Length < 400) bad += $" [side: ball was at {gone.hitX:0.000}]"; } gone = null; was = 0; wait = song + q.R(.5f, 4);
                }
            }
            autoplay = false; seedOverride = 0; log($"CLOUD {saves} drums taken away: the next landing works {good} times, in its middle {mid}; just before a fork {atFork}, on the side the ball was on {side}{bad}");
        }
        /// <summary>`check=Still`: how many drums in a row does a thumb that never moves land on, at the best place for it, on the road and on a fork's two sides?</summary>
        public void Still(System.Action<string> log)
        {
            const int V = 16; var road = new (int n, float s, float x)[V]; var broad = new int[V]; var rich = new int[V]; var whole = new int[V]; string o = ""; int forksAll = 0, none = 0;
            for (int run = 0; run < 25; run++)
            {
                seedOverride = 60 + run; Restart(false); while (verses.Count < V) AddVerse(); bool On(Tile k, float x) => Mathf.Abs(k.x - x) <= k.half + SKIN && (k.kind != Kind.Glide || Mathf.Abs(k.x1 - x) <= k.half + SKIN);
                for (int v = 0; v < V; v++)
                {
                    var ts = tiles.Where(k => !k.intro && k.t >= verses[v].from - .01f && k.t < verses[v].to).ToList(); int fs = forks.Count(f => f.t >= verses[v].from && f.t < verses[v].to); forksAll += fs; if (fs == 0) none++;
                    for (float x = -2.15f; x <= 2.16f; x += .05f) { int c = 0; float from = 0; foreach (var k in ts) { if (k.side != 0) { c = 0; continue; } if (!On(k, x)) { c = 0; continue; } if (c++ == 0) from = k.t; if (c > road[v].n) road[v] = (c, k.t - from, x); } }
                    foreach (var f in forks) if (f.t >= verses[v].from && f.t < verses[v].to) for (int s = -1; s <= 1; s += 2) { var way = ts.Where(k => k.fork == f && k.side == s).ToList(); int most = 0; for (float x = -2.15f; x <= 2.16f; x += .05f) most = Mathf.Max(most, way.TakeWhile(k => On(k, x)).Count()); if (s == f.starry) { rich[v] = Mathf.Max(rich[v], most); whole[v] = way.Count; } else broad[v] = Mathf.Max(broad[v], most); }
                }
            }
            for (int v = 0; v < V; v++) o += $"\n  {v + 1} {verses[v].u.name}: road {road[v].n} drums, {road[v].s:0.0} s at {road[v].x:0.00}; fork of {whole[v]}: broad side {broad[v]}, starry side {rich[v]}"; seedOverride = 0; log($"STILL the longest over 25 seeds; {forksAll} forks, verses without one {none}{o}");
        }
        /// <summary>`check=Quick`: does a slide move the ball just as far however its events are spread over the frames, and does it come back at once from the edge? And does a pause change anything?</summary>
        public void Quick(System.Action<string> log)
        {
            autoplay = false;
            foreach (int way in new[] { 0, 1, 2 }) { seedOverride = 3; Restart(false); for (int i = 0; i < 125; i++) Sim(1 / 60f); float was = tx; Send(Bridge.Ev.Down, 200, 200); if (way == 0) for (int i = 1; i <= 8; i++) { Sim(1 / 60f); Send(Bridge.Ev.Move, 200 + 10 * i, 200); } else if (way == 1) Send(Bridge.Ev.Move, 280, 200); Send(Bridge.Ev.Up, 280, 200); Sim(1 / 60f); log($"QUICK {(way == 0 ? "over eight frames" : way == 1 ? "down, move and up in one frame" : "down and up in one frame, no move between")}: the ball goes {tx - was:0.000}"); }
            { Restart(false); for (int i = 0; i < 125; i++) Sim(1 / 60f); float was = tx; Send(Bridge.Ev.Down, 300, 200); Sim(1 / 60f); Send(Bridge.Ev.Down2, 100, 200); Sim(1 / 60f); Send(Bridge.Ev.Up, 300, 200); Sim(1 / 60f); Send(Bridge.Ev.Move2, 140, 200); Sim(1 / 60f); float one = tx - was; Send(Bridge.Ev.Down, 300, 200); Send(Bridge.Ev.Up2, 140, 200); Send(Bridge.Ev.Move, 260, 200); Sim(1 / 60f); log($"QUICK the other thumb takes over: 40 px go {one:0.000}, and back again {tx - was - one:0.000}"); }
            Restart(false); for (int i = 0; i < 125; i++) Sim(1 / 60f); Send(Bridge.Ev.Down, 10, 200); Send(Bridge.Ev.Move, 400, 200); Send(Bridge.Ev.Move, 390, 200); Sim(1 / 60f); log($"QUICK beyond the edge and 10 px back: {tx:0.000} (edge 2.150)");
            autoplay = true; int over = 0; float worst = 0; for (int run = 0; run < 20; run++) { seedOverride = 30 + run; Restart(false); var q = new Rng(run); float next = 5; for (float t = 0; t < 60 && !Over; t += 1 / 60f) { Sim(1 / 60f); if (t > next) { next = t + q.R(4, 9); int s = Score; float at = song; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Sim(1 / 60f); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Sim(1 / 60f); Send(Bridge.Ev.Down, 200, 200); for (int i = 0; i < 80; i++) { Sim(1 / 60f); if (song < at - .1f) worst = Mathf.Max(worst, Score - s); } } } if (Over) over++; } autoplay = false; seedOverride = 0;
            log($"QUICK paused again and again: {over} of 20 demo runs ended, points paid while the tune repeats itself {worst}");
        }
    }
}
#endif
