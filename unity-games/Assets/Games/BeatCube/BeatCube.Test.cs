#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class BeatCube
    {
        Rng who1; int mine; float nextT, off; bool skips, falls;
        void Tick() { Thumb(Bridge.Ev.Down, 206, Hud.H * .8f); Thumb(Bridge.Ev.Up, 206, Hud.H * .8f); }
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("idle" or "pulse" or "half" or "random" or "beat" or "good" or "human" or "novice" or "poor")) return false; if (t < 0) { who1 = new Rng(500 + run); mine = 0; nextT = .3f; off = who1.R(0, B); Pick(who); return true; }
            if (who is "idle") return true; if (who is "pulse" or "half" or "random") { if (t > nextT + (who == "pulse" ? off : 0)) { Tick(); nextT += who == "pulse" ? B : who == "half" ? .13f : who1.R(.2f, 1); } return true; }
            // `beat`: jumps on every single beat, exactly in time
            if (who == "beat") { int k = Mathf.FloorToInt(song / B); if (k != mine && song > 0) { mine = k; Tick(); } return true; }
            if (who is not ("good" or "human" or "novice" or "poor")) return false; if (over) return true; while (mine < notes.Count && song > notes[mine].t + off) { if (!skips) Tick(); mine++; Pick(who); if (mine < notes.Count && song > notes[mine].t + .3f) continue; break; }
            // now and then one jumps where nobody should
            if (falls) foreach (var q in things) if (q.hang && !q.hit && Mathf.Abs(q.t - AIR / 2 - song) < .01f) { Tick(); falls = false; break; } return true;
        }
        void Pick(string who) { (float s, float miss, float jump) m = who switch { "good" => (.030f, .003f, .005f), "human" => (.052f, .02f, .03f), "novice" => (.085f, .06f, .10f), _ => (.12f, .12f, .2f) }; float a = who1.F() + who1.F() + who1.F() + who1.F() - 2; off = a * 1.73f * m.s - .02f; skips = who1.F() < m.miss; falls = who1.F() < m.jump; }
        readonly System.Collections.Generic.List<(Vector2 a, Vector2 b, Color c)> seen = new();
        /// <summary>`check=Sight` (run it at every size): is the cube inside the picture and clear of header and words all the time, in every part; is what comes next covered by words?</summary>
        public void Sight(System.Action<string> log)
        {
            autoplay = false; for (int q = 0; q < PARTS; q++)
            {
                int frames = 0, away = 0, head = 0, under = 0, cover = 0, talk = 0, wasOut = 0, wasHead = 0; float left = 9, top = 99; string first = ""; for (int k = 0; k < 8; k++)
                {
                    from = q + 1; seedOverride = 60 + k; Restart(false); int i = 0; for (float t = 0; t < 24 && !over && part == q; t += 1 / 60f)
                    {
                        layers = 3; if (i < notes.Count && song + 1 / 60f >= notes[i].t) { i++; Tick(); } Sim(1 / 60f); if (over || part != q) break; frames++; HudDraw(); var c = P(0, y + .46f); float foot = Px(0, Hud.Top + 40).y; left = Mathf.Min(left, c.x + 5); top = Mathf.Min(top, foot - c.y); if (seen.Count > 1) talk++; var o = P(0, y + .46f + rise); if (Mathf.Abs(o.x) > 4.8f) wasOut++; if (o.y + .5f > foot) wasHead++; if (Mathf.Abs(c.x) > 4.8f || Mathf.Abs(c.y) > High / 2) away++; if (c.y + .5f > foot) head++;
                        bool Over_(Vector2 p, float r) { for (int j = 1; j < seen.Count; j++) { Vector2 a = Px(seen[j].a.x, seen[j].a.y), b = Px(seen[j].b.x, seen[j].b.y); if (p.x > a.x - r && p.x < b.x + r && p.y < a.y + r && p.y > b.y - r) return true; } return false; }
                        if (Over_(c, .5f)) { under++; if (first == "") first = $" first at beat {song / B % BEATS:0.0} ({word})"; } bool hid = false; foreach (var e in things) { float s = (e.t - song) * V; if (!e.hang && s is > .3f and < 4.3f && Over_(P(s, e.h + .5f), 0)) hid = true; } foreach (var g in segs) { float s = (g.b - song) * V; if (s is > .3f and < 4.3f && Over_(P(s, g.h), 0)) hid = true; } if (hid) cover++;
                    }
                }
                log($"SIGHT {Hud.H:0} part {q + 1}: {frames} frames; cube out of the picture {away}, under the header {head}, under words {under}{first}; next {.54f:0.00} s of track covered {cover}; middle at least {left:0.0} from the left edge, {top:0.0} below the header; words up in {talk} frames; without the moving poster {wasOut} out, {wasHead} under the header");
            }
            from = 0; seedOverride = 0;
        }
        /// <summary>`check=Taps`: slow frames, a tap while the picture stands still, a tap right after a hit, a tap just after a pause, taps in the air in a second run.</summary>
        public void Taps_(System.Action<string> log)
        {
            void Aged(float age) { Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Down, x = 206, y = 100, age = age }); Thumb(Bridge.Ev.Up, 206, Hud.H * .8f); } autoplay = false;
            foreach (float slow in new[] { 1 / 30f, .1f, .2f }) { int spot_ = 0, all_ = 0; float worst = 0; for (int k = 0; k < 6; k++) { from = 5; seedOverride = 70 + k; Restart(false); int i = 0; while (!over && i < notes.Count && i < 14) { layers = 3; safe = 1; float end = song + (notes[i].t - song < .5f && notes[i].t > song ? slow : 1 / 60f), dt = end - song; int j = i; if (notes[i].t <= end) { Aged(end - notes[i].t); i++; } Sim(dt); if (j != i) { all_++; worst = Mathf.Max(worst, Mathf.Abs(notes[j].err)); if (notes[j].played && Mathf.Abs(notes[j].err) < SPOT) spot_++; } } } log($"TAPS exactly on the note, frames of {slow * 1000:0} ms: {spot_} of {all_} spot on, at most {worst * 1000:0} ms off"); }
            { int ok = 0, n_ = 0; for (int k = 0; k < 20; k++) { from = 2; seedOverride = 80 + k; Restart(false); int h0 = hits, i = 0; while (!over && hits == h0) Sim(1 / 60f); if (over) continue; while (i < notes.Count && notes[i].t < song + .15f) i++; Sim(1 / 60f); Tick(); Sim(1 / 60f); bool kept = wish > 0; for (int m = 0; m < 5; m++) Sim(1 / 60f); int s0 = Score; if (i < notes.Count) { while (song + 1 / 60f < notes[i].t) Sim(1 / 60f); Tick(); for (int m = 0; m < 34; m++) Sim(1 / 60f); } n_++; if (kept && Score > s0) ok++; } log($"TAPS after a hit: a tap in the still picture kept and the next note paid in {ok} of {n_}"); }
            { int ok = 0; for (int k = 0; k < 20; k++) { from = 1; seedOverride = 90 + k; Restart(false); int i = 0; while (i < 3) { if (song + 1 / 60f >= notes[i].t) { i++; Tick(); } Sim(1 / 60f); } while (song + .05f < notes[i].t) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); Sim(1 / 60f); Tick(); Sim(1 / 60f); while (song + .08f < notes[i].t) Sim(1 / 60f); int h0 = hits; Tick(); for (int m = 0; m < 40; m++) Sim(1 / 60f); if (notes[i].played && hits == h0) ok++; } log($"TAPS 80 ms early for the first note after a pause: counted in {ok} of 20"); }
            { float high = 0; from = 1; seedOverride = 95; Restart(false); while (!over) Sim(1 / 60f); fell = 40; Restart(false); while (!over) { if (Mathf.Repeat(T, .1f) < 1 / 60f) Tick(); Sim(1 / 60f); high = Mathf.Max(high, y); } log($"TAPS hammered in the run after: highest {high:0.0} (one jump is {TALL:0.0})"); }
            from = 0; seedOverride = 0;
        }
        /// <summary>`check=Sung`: the run with the recorded song against the one without it (same score, same jumps, no note of the band), the wait for it, a pause in the wait and in the run.</summary>
        public void Sung(System.Action<string> log)
        {
            autoplay = false; Snd.ready = true; int band = 0, sounds = 0; float at = -1, from_ = -1, vol = 0; int starts = 0, cuts = 0; Bridge.onSong = (i, w, v, p, x) => band++; Bridge.onSound = (k, i, v, p, x) => { if (k == "play" && i >= (int)Snds.LeadA) sounds++; }; Bridge.onTrack = (w, f, v) => { if (v > 0) { starts++; at = w; from_ = f; vol = v; } else cuts++; };
            string Whole(int file, int seed, string who) { Bridge.songFile = file; seedOverride = seed; band = sounds = starts = 0; Restart(false); Plays(who, seed, -1); string way = ""; float t = 0; while (!over && t < 130) { Plays(who, seed, t); Sim(1 / 60f); t += 1 / 60f; if (Mathf.Repeat(t, 5) < 1 / 60f) way += $"{Score}/{hits}/{y:0.000} "; } return $"{Score} {how} {hits} {t:0.00} {way}"; }
            foreach (string who in new[] { "good", "human", "poor", "idle" }) { int same = 0; string last_ = ""; for (int k = 0; k < 6; k++) { string a = Whole(0, 300 + k, who); int b0 = band, s0 = sounds; string b = Whole(2, 300 + k, who); if (a == b) same++; last_ = $"score {Score}, {how}; without the song {b0} notes of the band and {s0} of the tap, with it {band} and {sounds}, song started {starts} time"; } log($"SUNG {who}: {same} of 6 runs the same with the song and without; last {last_}"); }
            // the wait
            Bridge.songFile = 1; seedOverride = 5; starts = 0; Restart(false); float s1 = song; for (int i = 0; i < 90; i++) { if (i % 10 == 0) Tick(); Sim(1 / 60f); } log($"SUNG waits: after 1.5 s the run stands at {song:0.00} (from {s1:0.00}), started {starts}"); Bridge.songFile = 2; Sim(1 / 60f); log($"SUNG it came: starts {starts}, in {at:0.000} s from second {from_:0.000} of the file, run at {song:0.000}, beat 0 at {from_ - song:0.000} of the file"); for (int i = 0; i < 60; i++) Sim(1 / 60f); log($"SUNG a second later the run is at {song:0.000}");
            Bridge.songFile = 1; Restart(false); starts = band = 0; float w0 = 0; while (Waits && w0 < 9) { Sim(1 / 60f); w0 += 1 / 60f; } for (int i = 0; i < 120; i++) Sim(1 / 60f); log($"SUNG it never came: the run begins after {w0:0.00} s, song started {starts}, notes of the band {band}");
            Bridge.songFile = 1; Restart(false); starts = band = 0; for (int i = 0; i < 30; i++) Sim(1 / 60f); Bridge.songFile = 0; Sim(1 / 60f); Sim(1 / 60f); log($"SUNG it failed after half a second: waits {Waits}, notes of the band {band}");
            Bridge.songFile = 1; Restart(false); for (int i = 0; i < 60; i++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); Sim(1 / 60f); Bridge.songFile = 2; starts = 0; Tick(); for (int i = 0; i < 30; i++) Sim(1 / 60f); log($"SUNG a pause in the wait: waits {Waits}, started {starts}, run at {song:0.00}");
            // a pause in the run
            foreach (float when in new[] { 1f, 20f, 55f, 100f }) { Bridge.songFile = 2; seedOverride = 41; from = Mathf.FloorToInt(when / At(BEATS)) + 1; Restart(false); while (song < when) { layers = 3; Sim(1 / 60f); } starts = cuts = 0; float s0 = song; Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); int c0 = cuts; Send(Bridge.Ev.Resume, 0, 0); for (int i = 0; i < 40; i++) Sim(1 / 60f); int early = starts; Tick(); Sim(1 / 60f); log($"SUNG a pause at {s0:0.00}: cut {c0}, silent until the touch {early == 0}, then from second {from_:0.000} of the file, {(s0 - (from_ - FIRST)) / B:0.00} beats back"); }
            Bridge.songFile = 0; Bridge.onSong = null; Bridge.onSound = null; Bridge.onTrack = null; from = 0; seedOverride = 0;
        }
        /// <summary>`check=Track`: is every note's jump possible, and how early or late may it be; frame rates; the pause.</summary>
        public void Track(System.Action<string> log)
        {
            autoplay = false; string first = ""; foreach (float d in new[] { -.13f, -.11f, -.09f, -.06f, 0, .06f, .09f, .11f, .13f, .15f }) { var by = new int[6]; var bad = new int[6]; string why = ""; for (int k = 0; k < 6; k++) { seedOverride = 40 + k; from = 0; Restart(false); int i = 0, h0 = 0; float t = 0; while (!over && t < 130) { layers = 3; if (i < notes.Count && song + 1 / 240f >= notes[i].t + d) { by[(int)notes[i].kind]++; i++; Tick(); } Sim(1 / 120f); t += 1 / 120f; if (hits > h0) { h0 = hits; var n = notes[Mathf.Max(0, i - 1)]; bad[(int)n.kind]++; safe = Mathf.Min(safe, .5f); if (d == 0) first += $"\n  {lastWhy} part {part + 1} beat {song / B % BEATS:0.0}, note {n.kind} at {n.t / B % BEATS:0.0}, ground {y:0.0}"; } } why = how; } string s = ""; for (int k = 0; k < 6; k++) s += $" {(Kind)k} {bad[k]}/{by[k]}"; log($"TRACK taps {d * 1000:0} ms off: hits{s}; ends {why}"); } if (first != "") log("TRACK perfect taps that hit:" + first);
            foreach (float fps in new[] { 30f, 60f, 120f }) { seedOverride = 41; Restart(false); int i = 0; for (int k = 0; k < fps * 20; k++) { if (i < notes.Count && song + 1 / fps >= notes[i].t) { i++; Tick(); } Sim(1 / fps); } log($"TRACK at {fps}: after 20 s hits {hits}, score {Score}"); }
            { seedOverride = 41; Restart(false); int i = 0, gone = 0; bool jumpedBack = false; for (int k = 0; k < 60 * 16; k++) { if (k is 300 or 517 or 700) { float s = song; int l = layers; Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int j = 0; j < 90; j++) Sim(1 / 60f); if (Mathf.Abs(song - s) > .05f) jumpedBack = true; Tick(); Sim(1 / 60f); Sim(1 / 60f); log($"TRACK pause at {s:0.00}: goes on from {song:0.00}, waits {!jumpedBack}"); while (song < autoTo && gone++ < 600) Sim(1 / 60f); while (i < notes.Count && notes[i].t < song) i++; } if (i < notes.Count && song + 1 / 60f >= notes[i].t) { i++; Tick(); } Sim(1 / 60f); } log($"TRACK with three pauses: hits {hits}, score {Score}, streak {streak}"); }
            from = 0; seedOverride = 0;
        }
    }
}
#endif
