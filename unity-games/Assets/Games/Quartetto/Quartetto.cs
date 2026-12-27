using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Four small singers and four lanes. Tiles run towards the player on the notes of an old tune; tap them at the line, hold the long ones, glide
    /// along the bent ones. Everything is placed on the song's own time (Snd.Song), which is what one hears: never on added-up frame times.
    /// </summary>
    public sealed partial class Quartetto : Game
    {
        enum Kind { Tap, Hold, Slide, Gold }
        const int WAITS = 0, HELD = 1, DONE = 2, MISSED = 3;
        sealed class Tile
        {
            public Kind kind; public float t, len, lead; public int lane, state, node, by, q; public int[] way; public float[] at; public bool free; public float doneAt = -9, paid;
            public float End => kind == Kind.Slide ? at[at.Length - 1] : t + len;
        }
        struct Verse { public Tune u; public float from, to, spb, lead; public int n; }
        struct Thumb { public bool held; public Vector2 pos; public Tile tile; }

        public const float PERFECT = .065f, GREAT = .120f, EARLY = .300f;
        /// <summary>How late a touch may come: kind at first, less so once the hand has shown its habit.</summary>
        float LATE => InSong(song) ? .22f : Mathf.Max(.13f, .22f - .012f * (verses.Count - 1));
        /// <summary>How early: never less than EARLY, also for a hand that is used to being late.</summary>
        bool Soon(Tile x, float t) => t - x.t - habit > -EARLY - Mathf.Max(0, habit);
        const float SEE = .02f, FIRST = 2.4f;
        readonly List<Tile> tiles = new(); readonly List<Verse> verses = new(); readonly Thumb[] thumbs = new Thumb[2];
        double origin; float song, quietUntil, ducked, mercy, habit, nextVerse; int hearts, clean, level, hits, misses, perfects, wrongs, sung; float energy; bool stopped;
        int Mult => 1 + level;

        protected override float OverDelay => 1.6f;
        public override string Hand => "tap";
        protected override bool DragMode => true;

        // ---- the sung song: it is the first thing one hears in a run, once and at its own speed; the old tunes follow as if its time had passed in them
        bool sung_, late; double waitTo; const float WAIT = 4;
        /// <summary>The run waits for the song, but not for long: then it begins with the old tunes.</summary>
        bool Waits => waitTo > 0;
        /// <summary>Is the sung song what plays then?</summary>
        bool InSong(float t) => sung_ && t < SONG_END;

        // ---- the song's time
        void SetSong(float to) { origin = Snd.Song - to; song = to; if (InSong(to) && !Waits) Snd.PlayTrack(origin + to, to + BEAT0, LOUD); nextNote = 0; while (nextNote < notes.Count && notes[nextNote].t < to) nextNote++; }
        protected override void Halted() { Snd.Cut(); foreach (var x in tiles) if (x.state == HELD) Finish(x); thumbs[0] = thumbs[1] = default; }
        /// <summary>After a pause the tune begins a little earlier than it stopped, so that one is back in it before the next tile. What was due just then is let off.</summary>
        protected override void GoesOn()
        {
            if (Over || Waits) return; float stop = song; foreach (var x in tiles) if (x.state == WAITS && x.t < stop + .12f) { x.state = DONE; x.doneAt = -9; }
            SetSong(Mathf.Max(-FIRST, stop - 1.6f)); quietUntil = song + .5f; Snd.Bus(MELODY, 1, .02f);
        }

        protected override void Begin()
        {
            Snd.Cut(); tiles.Clear(); verses.Clear(); notes.Clear(); thumbs[0] = thumbs[1] = default; hearts = 3; clean = level = hits = misses = perfects = wrongs = sung = 0; energy = preview ? 26 : 0; level = (int)(energy / 12); stopped = false; quietUntil = -99; ducked = -9; mercy = 0; habit = 0; nextVerse = 0;
            hand = default; int file = Snd.Track; sung_ = file == 2; waitTo = file == 1 && !late ? Snd.Song + WAIT : 0; AddVerse(); if (Waits) { tiles.Clear(); notes.Clear(); } SetSong(sung_ ? -1.95f : -FIRST); Snd.Bus(MELODY, 1, .01f); Dress();
        }

        // ---- from tune to tiles
        static float Gap(int n) => n < 2 ? .50f : Mathf.Max(.20f, .50f - .050f * n);
        static float Lead(int n) => Mathf.Max(1.0f, 1.9f - .10f * n);
        void AddVerse()
        {
            if (sung_ && verses.Count < SONG.Length) { AddSong(); return; }
            int n = verses.Count + (preview && !sung_ ? 4 : 0), lap = n / TUNES.Length; var u = TUNES[n % TUNES.Length]; Read(u); float spb = 60 / (u.bpm * Mathf.Min(2.4f, 1 + .045f * n)), t0 = nextVerse, gap = Gap(n), lead = Lead(n); var mix = new Rng(500 + n);
            var v = new Verse { u = u, from = t0, to = t0 + u.beats * spb, spb = spb, lead = lead, n = n }; verses.Add(v); nextVerse = v.to + 2 * spb; int first = notes.Count;
            for (int i = 0; i < 4 && verses.Count == 1; i++) Play(t0 - (4 - i) * spb, TICK, .5f, i == 0 ? 1.3f : 1);
            if (verses.Count > 1) for (int i = 0; i < 4; i++) Play(t0 - (4 - i) * spb / 2, SNARE, .18f + .05f * i, 1 + .05f * i);

            // which notes become tiles: never closer than a thumb can follow
            var pick = new List<(float t, float len, int midi, int from)>(); float free = -9;
            for (int i = 0; i < u.notes.Count; i++) { var (at, len, midi) = u.notes[i]; float t = t0 + at * spb; if (t < free - .01f) continue; float l = len * spb; bool hold = n > 0 && l >= .8f; pick.Add((t, hold ? Mathf.Min(l - .32f, 2.2f) : 0, midi, i)); free = t + (hold ? Mathf.Min(l - .32f, 2.2f) + Mathf.Max(.22f, .46f - .06f * n) : gap); }
            // the higher the note, the further right; the same note always in the same lane, unless that is too far for the time
            var rank = pick.Select(p => p.midi).OrderBy(x => x).ToList(); var mine = Lanes(pick, p => { int lane = Mathf.Clamp((rank.IndexOf(p) + rank.LastIndexOf(p) + 1) * 2 / rank.Count, 0, 3); return lap % 2 == 1 ? 3 - lane : lane; }, n, lead);
            // the melody itself: a piano plays every note, the singer of the lane sings the ones that are tiles
            for (int i = 0; i < u.notes.Count; i++) { var (at, len, midi) = u.notes[i]; int k = pick.FindIndex(p => p.from == i); float t = t0 + at * spb; Play(t, PIANO, k < 0 ? .30f : .36f, Up(midi - 72), 0, MELODY); if (k >= 0) Play(t, (len * spb >= .75f ? LONG : VOICE) + mine[k].lane, .55f, Up(midi - 72), 0, MELODY, (mine[k].lane - 1.5f) * .3f); }
            Backing(u, t0, spb); notes.Sort(first, notes.Count - first, Comparer<Note>.Create((a, b) => a.t.CompareTo(b.t)));

            Grow(mine, n, spb, lead, mix);
        }
        /// <summary>One section of the sung song. Its tiles stand where the notes are heard in the recording, not on the beat; there is no band and no melody of ours.</summary>
        void AddSong()
        {
            int n = verses.Count; const float spb = .6f; float lead = Lead(n), t0 = SONG_FROM[n] * spb; verses.Add(new Verse { u = SUNG, from = t0, to = n + 1 < SONG.Length ? SONG_FROM[n + 1] * spb : SONG_END, spb = spb, lead = lead, n = n }); nextVerse = verses[n].to;
            if (n == 0) for (int i = 0; i < 4; i++) Play(t0 - (4 - i) * spb, TICK, .4f, i == 0 ? 1.3f : 1);
            var pick = new List<(float t, float len, int midi, int from)>(); foreach (var w in SONG[n].Split(' ')) { var p = w.Split('/').Select(q => float.Parse(q, System.Globalization.CultureInfo.InvariantCulture)).ToArray(); pick.Add((p[0] * spb + p[1] / 1000, n > 0 && p.Length > 3 ? p[3] - .32f : 0, (int)p[2], 0)); }
            Grow(Lanes(pick, high => high, n, lead), n, spb, lead, new Rng(500 + n));
        }
        /// <summary>A tile for every note picked, in the lane its height asks for, as far as a thumb gets there in time.</summary>
        List<Tile> Lanes(List<(float t, float len, int midi, int from)> pick, Func<int, int> laneOf, int n, float lead)
        {
            var mine = new List<Tile>(); int last = -1, same = 0;
            for (int i = 0; i < pick.Count; i++)
            {
                var p = pick[i]; int lane = laneOf(p.midi);
                if (last >= 0) { float dt = p.t - pick[i - 1].t - pick[i - 1].len; int far = dt < .42f ? 1 : dt < .62f ? 2 : 3; lane = Mathf.Clamp(lane, last - far, last + far); if (lane == last && ++same >= 3) { lane = last == 3 ? 2 : last == 0 ? 1 : last + (i % 2 == 0 ? 1 : -1); same = 0; } else if (lane != last) same = 0; }
                last = lane; mine.Add(new Tile { kind = p.len > 0 ? Kind.Hold : Kind.Tap, t = p.t, len = p.len, lane = lane, lead = lead, free = n == 0 && i < 10 });
            }
            return mine;
        }
        void Grow(List<Tile> mine, int n, float spb, float lead, Rng mix)
        {
            // our own touch: now and then two or three taps grow together into one bent tile to glide along
            if (n >= 3) for (int i = 0, since = 0; i + 1 < mine.Count; i++)
            {
                var a = mine[i]; if (a.kind != Kind.Tap || ++since < 4) continue; var way = new List<int> { a.lane }; var at = new List<float> { a.t };
                for (int k = i + 1; k < mine.Count && way.Count < (n >= 5 ? 3 : 2); k++) { var b = mine[k]; float dt = b.t - at[^1]; if (b.kind != Kind.Tap || dt < .3f || dt > .8f || Mathf.Abs(b.lane - way[^1]) != 1) break; way.Add(b.lane); at.Add(b.t); }
                if (way.Count < 2) continue; since = 0; a.kind = Kind.Slide; a.way = way.ToArray(); a.at = at.ToArray(); mine.RemoveRange(i + 1, way.Count - 1);
            }
            // gold for a second thumb (or a brave first one): beside a long tile, later also beside a tap; leaving it costs nothing
            if (n >= 1) { int c = 0; foreach (var a in mine.ToArray()) { if (a.kind == Kind.Hold && a.len > spb + .12f && c++ % 2 == 0) mine.Add(new Tile { kind = Kind.Gold, t = a.t + spb, lane = a.lane < 2 ? a.lane + 2 : a.lane - 2, lead = lead }); else if (n >= 4 && a.kind == Kind.Tap && mix.Chance(.07f)) mine.Add(new Tile { kind = Kind.Gold, t = a.t, lane = a.lane < 2 ? a.lane + 2 : a.lane - 2, lead = lead }); } }
            mine.Sort((a, b) => a.t.CompareTo(b.t)); tiles.AddRange(mine);
        }
        int VerseAt(float t) { int i = verses.Count - 1; while (i > 0 && verses[i].from - 2 * verses[i].spb > t) i--; return i; }

        // ---- the run
        protected override void Step(float dt)
        {
            if (Waits) { int file = Snd.Track; if (file == 1 && Snd.Song < waitTo) return; late = file == 1; Begin(); late = false; return; }
            Place(); if (!stopped) song = (float)(Snd.Song - origin); if (Over) { Dance(dt); return; }
            if (song > nextVerse - 5) AddVerse(); mercy -= dt;
            while (nextNote < notes.Count && notes[nextNote].t < song + Snd.Ahead) { var x = notes[nextNote++]; if (x.layer <= level && x.t > song - .05f) Snd.At(x.id, origin + x.t, x.vol, x.pitch, x.bus, x.pan); }
            if (Bot) Autoplay(); else foreach (var e in touches) Touch((int)e.type % 10, e.type >= Bridge.Ev.Down2 ? 1 : 0, new Vector2(e.x, e.y), song - Mathf.Min(e.age, .25f));
            foreach (var x in tiles)
            {
                if (x.t > song + .5f) break;
                if (x.state == HELD) Carry(x, song); else if (x.state == WAITS && song - x.t - habit > LATE + .02f) { if (x.kind == Kind.Gold) { x.state = MISSED; x.doneAt = song; } else Miss(x); if (Over) return; }
            }
            if (tiles.Count > 80 && tiles[0].End < song - 3) tiles.RemoveAll(x => x.End < song - 2 && x.state != HELD);
            if (nextNote > 1500) { int old = 0; while (notes[old].t < song - 4) old++; notes.RemoveRange(0, old); nextNote -= old; }
            Dance(dt);
        }

        void Touch(int what, int id, Vector2 pos, float t)
        {
            ref var f = ref thumbs[id]; f.pos = pos;
            if (what == 1) { if (f.held && f.tile != null && f.tile.state == HELD) Carry(f.tile, t); return; }
            if (what >= 2) { var x = f.tile; f.held = false; f.tile = null; if (x != null && x.state == HELD) LetGo(x, t); return; }
            f.held = true; f.tile = null; if (t < quietUntil || Over) return; Press(id, pos, t);
        }
        void Press(int id, Vector2 pos, float t)
        {
            float at = LaneOf(pos); int lane = Mathf.Clamp(Mathf.FloorToInt(at), 0, 3); pressed[lane] = 1; var x = Due(lane, t); float side = at - lane; if (x == null && side < .2f && lane > 0) x = Due(lane - 1, t); if (x == null && side > .8f && lane < 3) x = Due(lane + 1, t);
            if (x == null)
            {
                foreach (var s in tiles) if (s.kind == Kind.Slide && s.state == HELD && thumbs[s.by].tile != s && s.way[s.node] == lane) { s.by = id; thumbs[id].tile = s; Carry(s, t); return; }
                foreach (var y in tiles) { if (y.t > t + EARLY + .1f) break; if (y.state == WAITS && y.kind != Kind.Gold && y.lane != lane && t - y.t - habit < LATE && Soon(y, t)) { Wrong(lane, y.free); return; } }
                if (level > 0 || energy > 0) energy = Mathf.Max(0, energy - 2); clean = 0; Puff(lane); return;
            }
            float d = t - x.t - habit; int q = Mathf.Abs(d) < PERFECT ? 2 : Mathf.Abs(d) < GREAT ? 1 : 0; if (Mathf.Abs(d) < .20f && !Bot) habit = Mathf.Clamp(habit + d * .12f, -.09f, .09f);
            x.q = q; x.by = id; thumbs[id].tile = x; Snd.Bus(MELODY, 1, .03f);
            if (x.kind == Kind.Gold) { x.state = DONE; x.doneAt = song; Pay(150, x.lane, 3); return; }
            hits++; clean++; if (q == 2) perfects++; energy = Mathf.Min(47, energy + 1); Pay(q == 2 ? 100 : q == 1 ? 60 : 25, x.lane, q); sung++;
            if (x.kind == Kind.Tap) { x.state = DONE; x.doneAt = song; } else { x.state = HELD; x.node = 1; x.paid = 0; }
            if (clean >= (verses.Count < 4 ? 12 : 16 + 2 * verses.Count) && hearts < 3) { hearts++; clean = 0; Gift(); }
        }
        Tile Due(int lane, float t) { foreach (var x in tiles) { if (x.t > t + EARLY + .1f) break; if (x.state == WAITS && x.lane == lane && t - x.t - habit < LATE && Soon(x, t)) return x; } return null; }

        void Carry(Tile x, float t)
        {
            ref var f = ref thumbs[x.by];
            if (x.kind == Kind.Hold) { float got = Mathf.Clamp(t - x.t, 0, x.len); if (got - x.paid > .1f) { int k = Mathf.FloorToInt((got - x.paid) / .1f); x.paid += k * .1f; AddScore(k * 10 * Mult); } if (t >= x.End) Finish(x); return; }
            if (f.held && f.tile == x) while (x.state == HELD && t > x.at[x.node] - .20f && Mathf.Abs(Mathf.Clamp(LaneOf(f.pos), .5f, 3.5f) - x.way[x.node] - .5f) < .72f) { hits++; clean++; energy = Mathf.Min(47, energy + 1); Pay(80, x.way[x.node], 1); sung++; if (++x.node >= x.way.Length) Finish(x); }
            if (x.state == HELD && t - x.at[x.node] - habit > LATE) { x.state = MISSED; x.doneAt = song; Sad(x.way[x.node]); Drop(); }
        }
        void Finish(Tile x) { x.state = DONE; x.doneAt = song; if (thumbs[x.by].tile == x) thumbs[x.by].tile = null; if (x.kind == Kind.Hold) Full(x); }
        void LetGo(Tile x, float t)
        {
            if (x.kind != Kind.Hold) return; float part = (t - x.t) / x.len; if (part > .8f) { Finish(x); return; }
            x.state = MISSED; x.doneAt = song; Sad(x.lane); Drop(); if (part < .3f && sung > 60) Lose(x.lane);
        }
        void Pay(int points, int lane, int q) { AddScore(points * Mult); int was = level; level = Mathf.Min(3, (int)(energy / 12)); if (level > was) Warmer(); Hit(lane, q); }
        void Drop() { energy = Mathf.Max(0, (level - 1) * 12); level = (int)(energy / 12); clean = 0; ducked = song; Snd.Bus(MELODY, .18f, .04f); }
        void Miss(Tile x) { x.state = MISSED; x.doneAt = song; misses++; Sad(x.lane); Drop(); Snd.Play(THUD, .7f); if (!x.free) Lose(x.lane); }
        void Wrong(int lane, bool free) { wrongs++; Red(lane); Drop(); Snd.Play(WRONG, .7f); if (!free) Lose(lane); }
        void Lose(int lane)
        {
            // the first tune cannot be lost by somebody who plays along
            if (mercy > 0 || Over || hearts == 1 && hits >= 6 && song < verses[0].to) return; mercy = verses.Count < 3 ? 2.4f : .8f; hearts--; Hurt(lane); if (hearts > 0) return;
            stopped = true; Snd.Cut(); Snd.Play(END, .8f); EndRun();
        }

        // ---- the demo's thumb: it plays through the same touches as a player
        struct Demo { public float until, x; public bool down; public Tile on; public int seen; public float err; }
        Demo hand; 
        void Autoplay()
        {
            ref var h = ref hand;
            if (h.down)
            {
                var x = h.on; if (x.kind == Kind.Slide && x.state == HELD) { int k = x.node; float a = x.at[k - 1], b = x.at[k], w = Ease.S((song - a) / (b - a)); h.x = Mathf.Lerp(x.way[k - 1], x.way[k], w); Touch(1, 0, Spot(h.x), song); }
                if (song > h.until || (x.kind == Kind.Slide && x.state != HELD && song > x.t + .1f)) { h.down = false; Touch(2, 0, Spot(h.x), song); }
                return;
            }
            Tile n = null; foreach (var x in tiles) if (x.state == WAITS && x.kind != Kind.Gold) { n = x; break; }
            if (n == null) return; if (h.on != n) { h.on = n; h.err = rng.G() * (preview ? .012f : .02f); }
            if (song >= n.t + h.err) { h.down = true; h.x = n.lane; h.until = n.kind == Kind.Hold ? n.End + .02f : n.kind == Kind.Slide ? 1e9f : song + .07f; Touch(0, 0, Spot(h.x), song); }
        }
    }
}
