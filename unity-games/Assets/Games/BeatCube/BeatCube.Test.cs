#if UNITY_EDITOR
using System.Collections.Generic;
using System.Linq;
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
            if (who is not ("good" or "human" or "novice" or "poor")) return false; if (over) return true; while (mine < gone) { mine++; Pick(who); } while (mine - gone < notes.Count && song > notes[mine - gone].t + off) { if (!skips) Tick(); mine++; Pick(who); if (mine - gone < notes.Count && song > notes[mine - gone].t + .3f) continue; break; }
            // now and then one jumps where nobody should
            if (falls) foreach (var q in things) if (q.hang && !q.hit && Mathf.Abs(q.t - AIR / 2 - song) < .01f) { Tick(); falls = false; break; } return true;
        }
        void Pick(string who) { (float s, float miss, float jump) m = who switch { "good" => (.030f, .003f, .005f), "human" => (.052f, .02f, .03f), "novice" => (.085f, .06f, .10f), _ => (.12f, .12f, .2f) }; float a = who1.F() + who1.F() + who1.F() + who1.F() - 2; off = a * 1.73f * m.s - .02f; skips = who1.F() < m.miss; falls = who1.F() < m.jump; }
        readonly System.Collections.Generic.List<(Vector2 a, Vector2 b)> seen = new();
        // ---- checks
        static readonly System.Globalization.CultureInfo IC = System.Globalization.CultureInfo.InvariantCulture;
        void AllLegs(int n) { while (legs.Count < n) { AddLeg(); Lay(legs[^1]); } }
        /// <summary>`check=Script`: the taps of a perfect player, for the listening check in the real page (its clock is held, which gives this seed): all songs come; the second is late; the second is left out.</summary>
        public void Script(System.Action<string> log)
        {
            foreach (var way in new[] { "", "AGAIN", "SKIP" }) { seedOverride = 229277696; Bridge.songState = i => way == "AGAIN" && i > 0 ? 1 : 2; autoplay = false; Restart(false); if (way == "SKIP") skip = 1; if (way == "AGAIN") legs[0].sounding = true; AllLegs(way == "" ? 4 : 2); string o = string.Join(";", notes.Select(n => n.t.ToString("0.000", IC))); for (int i = 0; i < o.Length; i += 800) log("TAPS" + way + "|" + o.Substring(i, Mathf.Min(800, o.Length - i))); if (way == "") log("SONGS|" + string.Join(";", legs.Select(v => System.FormattableString.Invariant($"{v.u.name},{v.from:0.000},{v.to:0.000},{v.a * v.u.spb:0.0000}")))); }
            Bridge.songState = null; seedOverride = 0;
        }
        /// <summary>`check=Chart`: of every song, in the first round and the second: what the jumps stand on, how close they are, the words.</summary>
        public void Chart(System.Action<string> log)
        {
            string o = ""; int all = 0, deaf = 0; autoplay = false; const int R = 12; for (int k = 0; k < 15; k++)
            {
                int n = 0, kick = 0, snare = 0, voice = 0, land = 0, gaps = 0, twins = 0, steps = 0, hang = 0, silent = 0, words = 0, over_ = 0; float close = 9, far = 0, secs = 0, wclose = 999; string said = ""; Leg v = null; for (int run = 0; run < R; run++)
                {
                    seedOverride = 60 + run; Restart(false); AllLegs(k + 1); v = legs[k]; secs += v.to - v.from; Note a = null; foreach (var x in notes)
                    {
                        if (x.t < v.from - .001f || x.t >= v.to) continue; n++; int q = Mathf.RoundToInt(v.Beat(x.t) * 4); if (!v.u.Heard(q) || Mathf.Abs(v.Beat(x.t) * 4 - q) > .02f) silent++; if (v.u.Low(q) >= .3f) kick++; if (v.u.High(q) >= .3f) snare++; if (v.u.Voice(q) >= 0) voice++; float lb = v.Beat(x.t + AIR) * 4; int lq = Mathf.RoundToInt(lb); if (v.u.Heard(lq) && Mathf.Abs(lb - lq) * v.u.spb / 4 < .03f) land++;
                        if (x.kind == Kind.Gap) gaps++; if (x.kind == Kind.Twin) twins++; if (x.kind == Kind.Step) steps++; if (a != null) { close = Mathf.Min(close, x.t - a.t); far = Mathf.Max(far, x.t - a.t); } a = x;
                    }
                    hang += things.Count(x => x.hang && x.t >= v.from && x.t < v.to); var ws = Spoken(v); words += ws.Count; for (int i = 1; i < ws.Count; i++) wclose = Mathf.Min(wclose, (ws[i].q - ws[i - 1].q) / 4f); if (run == 0) said = string.Join(" ", ws.Select(w => w.w + "@" + (w.q / 4f).ToString("0.##", IC))); foreach (var w in ws) foreach (var x in notes) { float s = v.At(w.q / 4f); if (x.t + AIR > s + .02f && x.t < s + w.len - .02f) over_++; }
                }
                all += n; deaf += silent; o += $"\n  {k + 1} {v.u.name}: {n / R} jumps ({n / secs:0.00} a second), {silent} on nothing heard, kick {100 * kick / n} %, snare {100 * snare / n} %, voice {100 * voice / n} %, landing on something too {100 * land / n} %; shortest {close:0.00} s, longest {far:0.0} s; gaps {gaps / R}, twins {twins / R}, steps {steps / R}, hanging {hang / R}; words {words / R} (closest {wclose:0} beats, jumps over them {over_}): {said}";
            }
            seedOverride = 0; log($"CHART {all} jumps, {deaf} on nothing heard{o}");
        }
        /// <summary>`check=Track`: taps early and late: is every jump possible, and by how much may one be off?</summary>
        public void Track(System.Action<string> log)
        {
            Bridge.songState = i => 2; autoplay = false; string first = ""; foreach (float d in new[] { -.12f, -.09f, -.06f, 0, .06f, .09f, .12f })
            {
                var by = new int[4]; var bad = new int[4]; var per = new int[7]; for (int k = 0; k < 4; k++)
                {
                    seedOverride = 40 + k; Restart(false); int i = 0, h0 = 0; while (!over && song < 1250) { layers = 3; while (i - gone >= 0 && i - gone < notes.Count && song + 1 / 120f >= notes[i - gone].t + d) { by[(int)notes[i - gone].kind]++; i++; Tick(); } if (i < gone) i = gone; Sim(1 / 60f); if (hits > h0) { h0 = hits; Note n = null; foreach (var x in notes) if (x.t <= song + .02f) n = x; per[Now.i]++; bad[n == null ? 0 : (int)n.kind]++; safe = Mathf.Min(safe, .4f); if (d == 0 && first.Length < 1500) first += $"\n  {lastWhy} seed {seedOverride} in {Now.u.name} at beat {Now.Beat(song):0.0}, note {n?.kind} at {(n == null ? 0 : Now.Beat(n.t)):0.00}, height {y:0.0}"; } }
                }
                string s = ""; for (int k = 0; k < 4; k++) s += $" {(Kind)k} {bad[k]}/{by[k]}"; log($"TRACK taps {d * 1000:0} ms off: hits{s}; by song {string.Join(" ", per)}");
            }
            if (first != "") log("TRACK perfect taps that hit:" + first); seedOverride = 0; Bridge.songState = null;
        }
        /// <summary>`check=Sight` (at every size): is the cube in the picture and clear of the header and of words, how far ahead does one see?</summary>
        public void Sight(System.Action<string> log)
        {
            Bridge.songState = i => 2; for (int q = 0; q < 7; q++)
            {
                int hidden = 0, blocked = 0, tall = 0; int frames = 0, away = 0, head = 0, under = 0, second = 0, few = 0; float least = 99, left = 9, low = 99; string at = ""; for (int k = 0; k < 2; k++)
                {
                    from = q + 1; seedOverride = 60 + k; autoplay = true; Restart(false); while (leg == 0 && !over)
                    {
                        Sim(1 / 60f); if (leg > 0) break; frames++; HudDraw(); seen.Clear(); Talk(Hud.Top + 40); seen.AddRange(strip); strip.Clear(); texts.Clear(); boxes.Clear(); var c = P(0, y + .46f); float foot = Px(0, Hud.Top + 40).y; left = Mathf.Min(left, c.x + 5); low = Mathf.Min(low, c.y + High / 2); if (Mathf.Abs(c.x) > 4.75f || Mathf.Abs(c.y) > High / 2 - .2f) { away++; if (at == "") at = $" (first at beat {Now.Beat(song):0.0})"; } if (c.y + .4f > foot) head++;
                        foreach (var (a, b) in seen) { Vector2 A = Px(a.x, a.y), Z = Px(b.x, b.y); if (c.x > A.x - .4f && c.x < Z.x + .4f && c.y < A.y + .4f && c.y > Z.y - .4f) { under++; break; } }
                        // the layer in front: does it lie over the cube (which is printed after it) or over one of the next two obstacles while they matter?
                        counting = true; close.Clear(); Listen(Now); Front(Now, Look_(Now)); Flush(); counting = false; bool Under(Vector2 z) { foreach (var o in close) if (z.x > o.x && z.x < o.z && z.y > o.y && z.y < o.w) return true; return false; } if (Under(c)) hidden++; { int m = 0; bool bad = false; foreach (var n in notes) { float d = n.t + AIR / 2 - song; if (d < 0) continue; if (++m > 2 || d > 1) break; for (int e = -1; e < 2; e++) if (Under(P((d + e * .06f) * V, Ground(n.t + AIR / 2, true) + .1f))) bad = true; } if (bad) blocked++; } foreach (var o in close) if (o.w >= Half) { tall++; break; }
                        // how much of the way ahead is in the picture, and are the next two obstacles in it when they are close enough to matter
                        float s = 0; while (s < 16) { var g = P(s, Ground(song + s / V, true)); if (g.x > 5 || g.y > foot || g.y < -High / 2) break; s += .25f; } if (Now.Beat(song) < Now.u.end - 6) least = Mathf.Min(least, s / V); int nth = 0; foreach (var n in notes) { float d = n.t + AIR / 2 - song; if (d < 0) continue; if (++nth == 2) { second++; if (d * V > s) few++; break; } }
                    }
                }
                log($"SIGHT {Hud.H:0} {SONGS[q].name}: cube out of the picture {away}{at} of {frames} frames, under the header {head}, under words {under}; in front: behind the cube {hidden}, over the next two obstacles within a second {blocked}, something tall in the picture {tall}, {Crossings(legs[0]).Count} crossings (beats {string.Join(" ", Crossings(legs[0]).GetRange(0, Mathf.Min(6, Crossings(legs[0]).Count)).ConvertAll(q => legs[0].Beat(q).ToString("0.0")))}); {left:0.0} from the left, {low:0.0} from the bottom at least; one sees at least {least:0.00} s ahead; the obstacle after the next is not yet in the picture in {100 * few / Mathf.Max(1, second)} %");
            }
            from = 0; seedOverride = 0; autoplay = false; Bridge.songState = null;
        }
        /// <summary>`check=Taps`: slow frames, a tap in the still picture after a hit, a tap right after a pause, hammering.</summary>
        public void Taps_(System.Action<string> log)
        {
            void Aged(float age) { Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Down, x = 206, y = 100, age = age }); Thumb(Bridge.Ev.Up, 206, Hud.H * .8f); } autoplay = false; Bridge.songState = i => 2; from = 4; beat = 64;
            foreach (float slow in new[] { 1 / 30f, .1f, .2f }) { int spot_ = 0, all_ = 0; float worst = 0; for (int k = 0; k < 6; k++) { seedOverride = 70 + k; Restart(false); int i = 0, took = 0; while (!over && took < 14) { layers = 3; safe = 1; float end = song + (notes[i].t - song < .5f && notes[i].t > song ? slow : 1 / 60f), dt = end - song; bool hit = false; var nn = notes[i]; int g0 = gone; if (nn.t <= end) { Aged(end - nn.t); i++; hit = true; } Sim(dt); i -= gone - g0; if (hit) { took++; all_++; worst = Mathf.Max(worst, Mathf.Abs(nn.err)); if (nn.played && Mathf.Abs(nn.err) < SPOT) spot_++; } } } log($"TAPS exactly on the note, frames of {slow * 1000:0} ms: {spot_} of {all_} spot on, at most {worst * 1000:0} ms off"); }
            { int ok = 0, n_ = 0; for (int k = 0; k < 20; k++) { seedOverride = 80 + k; Restart(false); int h0 = hits, i = 0; while (!over && hits == h0) Sim(1 / 60f); if (over) continue; while (i < notes.Count && notes[i].t < song + .75f) i++; var nn = notes[i]; Sim(1 / 60f); Tick(); Sim(1 / 60f); bool kept = wish > 0 || air; for (int m = 0; m < 5; m++) Sim(1 / 60f); int s0 = Score; if (i < notes.Count) { while (song + 1 / 60f < nn.t) Sim(1 / 60f); Tick(); for (int m = 0; m < 34; m++) Sim(1 / 60f); } n_++; if (kept && Score > s0) ok++; } log($"TAPS after a hit: a tap in the still picture kept and the next note paid in {ok} of {n_}"); }
            { int ok = 0; for (int k = 0; k < 20; k++) { seedOverride = 90 + k; Restart(false); int i = 0; while (i < 3) { if (song + 1 / 60f >= notes[i].t) { i++; Tick(); } Sim(1 / 60f); } while (song + .05f < notes[i].t) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); Sim(1 / 60f); Tick(); Sim(1 / 60f); while (song + .08f < notes[i].t) Sim(1 / 60f); int h0 = hits; Tick(); for (int m = 0; m < 40; m++) Sim(1 / 60f); if (notes[i].played && hits == h0) ok++; } log($"TAPS 80 ms early for the first note after a pause: counted in {ok} of 20"); }
            { float high = 0; seedOverride = 95; Restart(false); while (!over) Sim(1 / 60f); fell = 40; Restart(false); while (!over) { if (Mathf.Repeat(T, .1f) < 1 / 60f) Tick(); Sim(1 / 60f); high = Mathf.Max(high, y); } log($"TAPS hammered in the run after: highest {high:0.0} (one jump is {TALL:0.0}), score {Score}"); }
            from = beat = 0; seedOverride = 0; Bridge.songState = null;
        }
        /// <summary>`check=Songs`: which file is heard when. The demo hand plays; the files come as told: at once, slowly, not at all, broken; the sound goes off and on; a pause at the worst moment.</summary>
        public void Songs(System.Action<string> log)
        {
            Snd.ready = true; bool was = Snd.muted; Snd.muted = false; double now() => Snd.Time; var heard = new List<(int i, double at, float from, double end, float fade)>(); var asked_ = new List<(int i, double at)>(); var coming = new Dictionary<int, double>(); System.Func<int, int, float> slow = (i, nth) => .4f; int asks = 0; var tries = new Dictionary<int, int>(); var kept = new List<int>(); int most = 0;
            // what the page does: the last one asked for and those that sound are kept; one that does not come answers 3 after its time
            bool Sounds(int i) => heard.Any(h => h.i == i && h.end + h.fade > now());
            Bridge.songState = i => { if (!coming.TryGetValue(i, out var at)) return 0; return now() < System.Math.Abs(at) ? 1 : at < 0 ? 3 : 2; };
            Bridge.onSongs = (kind, i, wait, x, vol) => { if (kind == "want") { asks++; kept = kept.Where(j => j != i && Sounds(j)).Append(i).ToList(); most = Mathf.Max(most, kept.Count); foreach (var j in coming.Keys.ToList()) if (!kept.Contains(j) && coming[j] > 0) coming.Remove(j); if (!coming.TryGetValue(i, out var c) || c < 0 && now() > -c) { tries[i] = tries.GetValueOrDefault(i) + 1; float d = slow(i, tries[i]); coming[i] = d < 0 ? -(now() - d) : now() + d; } } else if (kind == "add") heard.Add((i, now() + wait, x, 1e9, 0)); else { var h = heard[^1]; heard[^1] = (h.i, h.at, h.from, now() + wait, x); } };
            int cuts = 0; Bridge.onTrack = (w, f, v) => { if (v > 0) log("SONGS an old single song was asked for!"); else { cuts++; for (int i = 0; i < heard.Count; i++) if (heard[i].end + heard[i].fade > now()) heard[i] = (heard[i].i, heard[i].at, heard[i].from, now(), .06f); } };
            int synth = 0; Bridge.onSong = (i, w, v, p, x) => { synth++; };
            void New(System.Func<int, int, float> how) { heard.Clear(); coming.Clear(); tries.Clear(); kept.Clear(); asks = cuts = synth = most = 0; slow = how; seedOverride = 11; autoplay = true; Restart(false); }
            void To(float t) { int guard = 0; while (song < t && guard++ < 200000) { if (Over) return; layers = 3; safe = Mathf.Max(safe, .02f); Sim(1 / 60f); } }
            // every song that sounds must have its beat 0 where the road says; between the first and the last there must be no silence
            string Look() { double gap = 0, off = 0; string bad = ""; var hs = heard.OrderBy(h => h.at).ToList(); for (int i = 0; i < hs.Count; i++) { var h = hs[i]; var u = SONGS[h.i]; double beat0 = h.at + u.first - h.from; float best = 9; foreach (var v in legs) if (v.i == h.i) best = Mathf.Min(best, Mathf.Abs((float)(origin + v.from - v.a * v.u.spb - beat0))); if (h.end > h.at) off = System.Math.Max(off, best); if (i > 0) { double g = h.at - hs[i - 1].end; gap = System.Math.Max(gap, g); if (g > .001) bad += $" [{g:0.00} s before {u.name}]"; } } return $"{hs.Count} starts, longest silence {gap:0.000} s{bad}, beat 0 off by at most {off * 1000:0.0} ms, notes of a band {synth}, songs unpacked at once at most {most}"; }
            New((i, n) => .4f); To(1700); log($"SONGS three rounds and more, {song:0} s, over {Over}: {string.Join(" ", legs.Select(v => v.u.name + (v.again ? "(again)" : "")))}\n  {Look()}, kept: ground {segs.Count}, things {things.Count}, notes {notes.Count}, songs {legs.Count}");
            foreach (float d in new[] { 3f, 20f, 40f }) { New((i, n) => i == 1 ? d : .4f); To(150); log($"SONGS the second one takes {d:0} s: {string.Join(" ", legs.Select(v => v.u.name + (v.again ? "(again)" : "")))}; {Look()}"); }
            New((i, n) => i == 1 ? -.5f : .4f); To(220); log($"SONGS the second one never comes: {string.Join(" ", legs.Select(v => v.u.name + (v.again ? "(again)" : "")))}; asked {tries.GetValueOrDefault(1)} times; {Look()}");
            New((i, n) => i == 1 && n < 3 ? -.5f : .4f); To(150); log($"SONGS the second one comes at the third try: {string.Join(" ", legs.Select(v => v.u.name + (v.again ? "(again)" : "")))}; {Look()}");
            New((i, n) => i > 0 ? -.5f : .4f); To(150); log($"SONGS the line is gone after the first: {string.Join(" ", legs.Select(v => v.u.name + (v.again ? "(again)" : "")))}; asked {asks} times; {Look()}");
            New((i, n) => 9); int w0 = 0; while (Waits && w0 < 900) { Sim(1 / 60f); w0++; } float went = w0 / 60f; To(60); log($"SONGS the first one takes 9 s: waits {went:0.0} s, then goes; heard from inside: {(heard.Count > 0 ? $"second {heard[0].from:0.0} of the file at {heard[0].at - origin:0.0} s of the run" : "never")}; {Look()}");
            New((i, n) => -.5f); To(100); log($"SONGS none ever comes: {string.Join(" ", legs.Select(v => v.u.name + (v.again ? "(again)" : "")))}; starts {heard.Count}, notes of the synth's {synth}");
            Snd.muted = true; New((i, n) => .4f); To(30); Snd.muted = false; To(31); int h0 = heard.Count; To(60); log($"SONGS sound off at the start, on at 30 s: {heard.Count} starts ({h0} within a second), the first from inside at {(heard.Count > 0 ? heard[0].from : -1):0.0} s of the file; {Look()}");
            New((i, n) => .4f); To(40); Snd.muted = true; To(50); int h1 = heard.Count; Snd.muted = false; To(52); log($"SONGS sound off over the first change, on again after it: {h1} starts before, {heard.Count} after, {Now.u.name} {(Now.sounding ? "is heard" : "is silent")}");
            foreach (float back in new[] { 9f, 6f, 5.2f, 1f, .1f, -.3f, -1.2f, -2.5f }) { New((i, n) => .4f); To(legs[0].to - back); float s0 = song; Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); int live = heard.Count(h => h.end + h.fade > now() + .1f); for (int i = 0; i < 90; i++) Snd.Step(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int i = 0; i < 30; i++) Sim(1 / 60f); int early = heard.Count(h => h.end + h.fade > now() + .1f); autoplay = false; Tap(new Vector2(206, Hud.H * .8f)); Sim(1 / 60f); Sim(1 / 60f); autoplay = true; var on = heard.Where(h => h.end + h.fade > now()).ToList(); To(s0 + 8); log($"SONGS a pause {back:0.0} s before the change ({s0:0.0} of {legs[0].to:0.0}): sounding in the pause {live}, before the touch {early}, then {string.Join(" and ", on.Select(h => $"{SONGS[h.i].name} from {h.from:0.0} s"))}; beat 0 off by {on.Max(h => { var u = SONGS[h.i]; return legs.Where(v => v.i == h.i).Min(v => Mathf.Abs((float)(origin + v.from - v.a * v.u.spb - (h.at + u.first - h.from)))); }) * 1000:0.0} ms, over {Over}"); }
            autoplay = false; seedOverride = 0; Snd.muted = was; Bridge.songState = null; Bridge.onSongs = null; Bridge.onTrack = null; Bridge.onSong = null;
        }
    }
}
#endif
