#if UNITY_EDITOR
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated players who press real touches, each with their own habits.</summary>
    public sealed partial class Quartetto
    {
        public float HeartsLeft => hearts; Tile want; float lastEnd, wantErr, wantUntil, pressNext, wantX; int wantHow; bool wantDown; Rng who1;
        public override bool Plays(string who, int run, float t)
        {
            // spread of the hand, its usual lateness, how often a tile is overlooked, how often the neighbour is hit
            (float s, float late, float skip, float off) m = who switch { "good" => (.028f, .01f, .003f, .002f), "human" => (.045f, .02f, .015f, .01f), "novice" => (.07f, .03f, .05f, .03f), "poor" => (.10f, .04f, .11f, .06f), "late" => (.045f, .10f, .015f, .01f), "taponly" => (.045f, .02f, .015f, .01f), "mash" or "onelane" or "cycle" or "idle" => (0, 0, 0, 0), _ => (-1, 0, 0, 0) };
            if (m.s < 0) return false; if (t < 0) { want = null; wantDown = false; pressNext = 1; lastEnd = -9; who1 = new Rng(900 + run); return true; }
            if (who == "idle" || Over) return true;
            if (m.s == 0)
            {
                if (t < pressNext) return true; int lane = who == "mash" ? who1.I(4) : who == "cycle" ? (int)(t * 1000) % 4 : run % 4; pressNext = t + (who == "mash" ? who1.R(.05f, .25f) : who == "cycle" ? .1f : .2f + .05f * (run % 10)); var q = Spot(lane); Send(Bridge.Ev.Down, q.x, q.y); Send(Bridge.Ev.Up, q.x, q.y); return true;
            }
            if (wantDown)
            {
                if (want.kind == Kind.Slide && want.state == HELD) { int k = want.node; wantX = Mathf.Lerp(want.way[k - 1], want.way[k], Ease.S((song - want.at[k - 1] - wantErr) / (want.at[k] - want.at[k - 1]))); var p = Spot(wantX); Send(Bridge.Ev.Move, p.x, p.y); }
                if (song > wantUntil || want.kind == Kind.Slide && want.state != HELD && song > want.t + .3f) { wantDown = false; var p = Spot(wantX); Send(Bridge.Ev.Up, p.x, p.y); } return true;
            }
            Tile n = null; foreach (var x in tiles) if (x.state == WAITS && x.kind != Kind.Gold && x.t > song - .15f && !(x == want && wantHow != 0)) { n = x; break; }
            if (n == null) return true; if (n != want) { want = n; float gap = n.t - lastEnd, reach = who == "good" ? .30f : who == "novice" ? .52f : who == "poor" ? .62f : .40f, load = Mathf.Max(0, reach - gap) / reach; lastEnd = n.End; wantErr = who1.G() * m.s * (1 + 1.5f * load) + m.late; wantHow = who1.Chance(m.skip + load * .45f) ? 1 : 0; wantX = n.lane + (who1.Chance(m.off) ? (n.lane == 3 ? -1 : 1) : who1.R(-.3f, .3f)); }
            if (wantHow == 0 && song + .016f >= n.t + wantErr) { wantDown = true; wantHow = 2; wantUntil = who != "taponly" && n.kind == Kind.Hold ? n.End + wantErr * .5f : n.kind == Kind.Slide && who != "taponly" ? 1e9f : song + .08f; var p = Spot(wantX); Send(Bridge.Ev.Down, p.x, p.y + 20 * who1.G()); }
            return true;
        }
        /// <summary>`check=Script`: the way through the song, for the listening check in the real page (tools/song.ts): second, lane, seconds held, lanes to glide to.</summary>
        public void Script(System.Action<string> log)
        {
            Bridge.songFile = 2; string first = ""; foreach (int seed in new[] { 3, 77 }) { seedOverride = seed; Restart(false); while (verses.Count < SONG.Length) AddVerse(); string o = string.Join(";", tiles.Where(x => x.kind != Kind.Gold).Select(x => System.FormattableString.Invariant($"{x.t:0.000},{x.lane},{x.End - x.t:0.00}") + (x.kind == Kind.Slide ? "," + string.Join(",", x.way.Skip(1).Select((l, i) => System.FormattableString.Invariant($"{x.at[i + 1]:0.000}:{l}"))) : ""))); if (first == "") first = o; else log("SCRIPT same for another seed: " + (o == first)); }
            for (int i = 0; i < first.Length; i += 800) log("SCRIPT|" + first.Substring(i, Mathf.Min(800, first.Length - i))); Bridge.songFile = 0; seedOverride = 0;
        }
        /// <summary>`check=Sung`: the tiles of the song, the wait for it, the pause, and what follows it.</summary>
        public void Sung(System.Action<string> log)
        {
            autoplay = false; Snd.ready = true; int starts = 0, cuts = 0, tones = 0; float at = 0, from_ = 0; Bridge.onSong = (i, w, v, p, x) => { if (i != TICK && InSong(song + w)) tones++; }; Bridge.onTrack = (w, f, v) => { if (v > 0) { starts++; at = w; from_ = f; } else cuts++; }; string o = "";
            Bridge.songFile = 2; seedOverride = 5; Restart(false); log($"SUNG start: song started {starts} time, second {from_:0.000} of the file at run {song:0.000}, so beat 0 at {from_ - song:0.000}"); while (verses.Count < SONG.Length + 2) AddVerse();
            foreach (var v in verses) { var ts = tiles.Where(x => x.kind != Kind.Gold && x.t >= v.from - .1f && x.t < v.to).ToList(); float gap = 9, most = 0; for (int i = 1; i < ts.Count; i++) { gap = Mathf.Min(gap, ts[i].t - ts[i - 1].End); most = Mathf.Max(most, ts[i].t - ts[i - 1].End); } o += $"\n  {v.n + 1} {v.u.name} {v.from:0.0}-{v.to:0.0}: {ts.Count} tiles, {ts.Count(x => x.kind == Kind.Hold)} long, {ts.Count(x => x.kind == Kind.Slide)} bent, first at {ts[0].t:0.00}, last ends {ts[^1].End:0.00}, gaps {gap:0.00} to {most:0.00}, lanes {string.Join(" ", ts.GroupBy(x => x.lane).OrderBy(g => g.Key).Select(g => g.Count()))}, times {string.Join(" ", ts.Take(4).Select(x => x.t.ToString("0.00")))}"; }
            log("SUNG" + o); o = "";
            Bridge.songFile = 1; starts = 0; Restart(false); for (int i = 0; i < 90; i++) Sim(1 / 60f); log($"SUNG waits {Waits} after 1.5 s, started {starts}, tiles there {tiles.Count}"); Bridge.songFile = 2; Sim(1 / 60f); log($"SUNG it came: waits {Waits}, in the song {InSong(song)}, started {starts}, run at {song:0.00}, tiles {tiles.Count}");
            Bridge.songFile = 1; starts = 0; Restart(false); float w0 = 0; while (Waits && w0 < 9) { Sim(1 / 60f); w0 += 1 / 60f; } log($"SUNG it never came: goes on after {w0:0.00} s with {verses[0].u.name}, song started {starts}, tiles {tiles.Count}");
            Bridge.songFile = 1; Restart(false); for (int i = 0; i < 30; i++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); Sim(1 / 60f); Bridge.songFile = 2; starts = 0; Tap(new Vector2(206, Hud.H * .8f)); for (int i = 0; i < 20; i++) Sim(1 / 60f); log($"SUNG a pause in the wait: waits {Waits}, started {starts}, run at {song:0.00}");
            autoplay = true; foreach (float when in new[] { 2f, 25f, SONG_END - 3f, SONG_END + .6f, SONG_END + 6f }) { Restart(false); tones = 0; int guard = 0; while (song < when && !Over && guard++ < 9000) Sim(1 / 60f); float s0 = song; starts = cuts = 0; int t0 = tones; Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); int c0 = cuts; Send(Bridge.Ev.Resume, 0, 0); for (int i = 0; i < 40; i++) Sim(1 / 60f); int early = starts; autoplay = false; Tap(new Vector2(206, Hud.H * .8f)); Sim(1 / 60f); Sim(1 / 60f); autoplay = true; log($"SUNG a pause at {s0:0.00}{(Over ? " (over!)" : "")}: cut {c0}, silent until the touch {early == 0}, song started {starts} time{(starts > 0 ? $" from second {from_:0.00}, {s0 - from_ + BEAT0:0.00} s back" : "")}; our own notes in the song so far {t0}"); }
            autoplay = false; Bridge.songFile = 0; Bridge.onSong = null; Bridge.onTrack = null; seedOverride = 0;
        }
        /// <summary>`check=Quick`: a whole tap within one frame, a lift that comes together with the next tap, and a glide whose moves come as one: does each tile count as with slow fingers?</summary>
        public void Quick(System.Action<string> log)
        {
            foreach (float hz in new[] { 60f, 30f }) for (int way = 0; way < 3; way++)
            {
                seedOverride = 5; autoplay = false; Restart(false); bool down = false; Tile on = null; Vector2 p = default; int taps = 0, glides = 0, tiles0 = 0, gl0 = 0; var seen = new HashSet<Tile>();
                for (int i = 0; i < 100 * hz && !Over; i++)
                {
                    float now = song + 1 / hz; Tile n = null; foreach (var x in tiles) if (x.state == WAITS && x.kind != Kind.Gold && x.t <= now) { n = x; break; }
                    if (down && on.kind == Kind.Slide && on.state == HELD && now >= on.at[on.node] - .1f) { p = Spot(on.way[on.node]); Send(Bridge.Ev.Move, p.x, p.y); if (on.node == on.way.Length - 1 && way != 1) { Send(Bridge.Ev.Up, p.x, p.y); down = false; } }
                    else if (down && on.state != HELD && (way != 1 || n != null)) { Send(Bridge.Ev.Up, p.x, p.y); down = false; }
                    if (n != null && !down) { p = Spot(n.lane); Send(Bridge.Ev.Down, p.x, p.y); down = true; on = n; if (seen.Add(n)) { tiles0++; if (n.kind == Kind.Slide) gl0++; } if (way == 0 && n.kind == Kind.Tap) { Send(Bridge.Ev.Up, p.x, p.y); down = false; } }
                    Sim(1 / hz); foreach (var x in seen) if (x.state == DONE && x.doneAt > song - .5f / hz) { taps++; if (x.kind == Kind.Slide) glides++; }
                }
                log($"QUICK {hz} frames a second, {(way == 0 ? "a tap within one frame" : way == 1 ? "lift and next tap in one frame" : "lift one frame later")}: {tiles0} tiles, {misses} missed, {wrongs} wrong, {sung} notes sung, glides {glides} of {gl0}, hearts {hearts}, score {Score}");
            }
            seedOverride = 0;
        }
        /// <summary>`check=Tunes`: how many tiles of which kind each verse has, how dense they are and how far the thumb must jump.</summary>
        public void Tunes(System.Action<string> log)
        {
            Restart(false); while (verses.Count < 15) AddVerse(); string o = "";
            foreach (var v in verses.Take(15))
            {
                var ts = tiles.Where(x => x.t >= v.from - .01f && x.t < v.to && x.kind != Kind.Gold).ToList(); var gaps = new List<float>(); float worst = 0; for (int i = 1; i < ts.Count; i++) { float g = ts[i].t - ts[i - 1].End; gaps.Add(g); int a = ts[i - 1].way?.Last() ?? ts[i - 1].lane; worst = Mathf.Max(worst, Mathf.Abs(ts[i].lane - a) / g); }
                o += $"\n  {v.n + 1} {v.u.name}: {v.to - v.from:0.0} s, {v.u.beats} beats, {v.u.harmony.Count} chords, taps {ts.Count(x => x.kind == Kind.Tap)} holds {ts.Count(x => x.kind == Kind.Hold)} slides {ts.Count(x => x.kind == Kind.Slide)} gold {tiles.Count(x => x.kind == Kind.Gold && x.t >= v.from - .01f && x.t < v.to)}, closest {gaps.Min():0.00} s, lanes a second at worst {worst:0.0}, lanes {string.Join("", ts.Select(x => x.kind == Kind.Slide ? "(" + string.Join("", x.way) + ")" : x.kind == Kind.Hold ? x.lane + "_" : x.lane.ToString()))}";
            }
            log("TUNES" + o); foreach (string name in new[] { "THE MOUNTAIN KING", "TURKISH MARCH" }) { var u = System.Array.Find(TUNES, z => z.name == name); log($"{name}: " + string.Join(" ", u.notes.Select(z => $"{z.midi}@{z.at}"))); }
            preview = true; Restart(true); while (verses.Count < 3) AddVerse(); log("PREVIEW " + string.Join(", ", verses.Select(v => $"{v.u.name} {v.from + FIRST:0.0}-{v.to + FIRST:0.0}, bar 5 at {v.from + FIRST + 16 * v.spb:0.0}"))); preview = false;
        }
    }
}
#endif
