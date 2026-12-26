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
        /// <summary>`check=Tunes`: how many tiles of which kind each verse has, how dense they are and how far the thumb must jump.</summary>
        public void Tunes(System.Action<string> log)
        {
            Restart(false); while (verses.Count < 15) AddVerse(); string o = "";
            foreach (var v in verses.Take(15))
            {
                var ts = tiles.Where(x => x.t >= v.from - .01f && x.t < v.to && x.kind != Kind.Gold).ToList(); var gaps = new List<float>(); float worst = 0; for (int i = 1; i < ts.Count; i++) { float g = ts[i].t - ts[i - 1].End; gaps.Add(g); int a = ts[i - 1].way?.Last() ?? ts[i - 1].lane; worst = Mathf.Max(worst, Mathf.Abs(ts[i].lane - a) / g); }
                o += $"\n  {v.n + 1} {v.u.name}: {v.to - v.from:0.0} s, {v.u.beats} beats, {v.u.harmony.Count} chords, taps {ts.Count(x => x.kind == Kind.Tap)} holds {ts.Count(x => x.kind == Kind.Hold)} slides {ts.Count(x => x.kind == Kind.Slide)} gold {tiles.Count(x => x.kind == Kind.Gold && x.t >= v.from - .01f && x.t < v.to)}, closest {gaps.Min():0.00} s, lanes a second at worst {worst:0.0}, lanes {string.Join("", ts.Select(x => x.kind == Kind.Slide ? "(" + string.Join("", x.way) + ")" : x.kind == Kind.Hold ? x.lane + "_" : x.lane.ToString()))}";
            }
            log("TUNES" + o);
        }
    }
}
#endif
