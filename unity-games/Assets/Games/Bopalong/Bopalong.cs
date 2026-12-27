using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A ball hops along a road of drums in the sky, one drum for each note of an old tune. The thumb slides it left and right. Where the road forks,
    /// the side one lands on decides which instrument plays on; one side is broad, the other narrow and full of stars. Everything is placed on the
    /// song's own time (Snd.Song), which is what one hears; where the ball is seen at the moment it lands is what counts.
    /// </summary>
    public sealed partial class Bopalong : Game
    {
        enum Kind { Drum, Moving, Glide, Pad }
        const int WAITS = 0, LANDED = 1, GONE = 2, MISSED = 3;
        sealed class Tile
        {
            public Kind kind; public float t, len, x, x1, half, amp, hitX, off, paid, doneAt = -9; public int side, state, midi, q; public Fork fork; public bool intro, starry;
            public float End => t + len;
            /// <summary>Where its middle is at that time: a moving drum comes to rest exactly when the ball is due.</summary>
            public float X(float at) => kind == Kind.Glide ? Mathf.Lerp(x, x1, Ease.S((at - t) / len)) : kind == Kind.Moving && at < t ? x + amp * (1 - Mathf.Cos((t - at) * 4.4f)) * .5f : x;
        }
        sealed class Fork { public float t; public readonly int[] voice = new int[2]; public int starry, chosen; }
        sealed class Star { public float t, x, y; public int side; public Fork fork; public bool taken, lost; }
        struct Verse { public Tune u; public float from, to, spb; public int n; }

        const float FIRST = 2.6f, SEE_T = 3.1f, SKIN = .15f, ROAD = 1.7f, FREE = 20; const int CLOUD_AT = 20; int price;
        readonly List<Tile> tiles = new(); readonly List<Star> stars = new(); readonly List<Verse> verses = new(); readonly List<Fork> forks = new();
        double origin; float song, before, bx, bxWas, tx, by, nextFrom, autoTo, savedAt, fallT; Vector2 last, last2; bool thumb, thumb2, stopped, freeCloud; int cloud, starCount, starSum, streak, bestStreak, landed, perfects, voice, level; float energy;
        Tile cur, next;

        protected override float OverDelay => 1.7f;
        public override string Hand => "drag";
        bool Rescue => cloud > 0 || freeCloud && song < FREE;
        int Mult => 1 + level;

        // ---- the sung song: it is the first thing one hears in a run, once and at its own speed; the old tunes follow as if its time had passed in them
        bool sung_, late; double waitTo; const float WAIT = 4;
        /// <summary>The run waits for the song, but not for long: then it begins with the old tunes.</summary>
        bool Waits => waitTo > 0;
        bool InSong(float t) => sung_ && t < SONG_END;

        // ---- the song's time
        void SetSong(float to) { origin = Snd.Song - to; song = before = to; if (InSong(to) && !Waits) Snd.PlayTrack(origin + to, to + BEAT0, LOUD); nextNote = 0; while (nextNote < notes.Count && notes[nextNote].t < to) nextNote++; }
        protected override void Halted() { Snd.Cut(); thumb = thumb2 = false; }
        /// <summary>After a pause the tune begins a little earlier than it stopped. Until then the ball repeats the hops it had made; from the last drum on it is the thumb's again.</summary>
        protected override void GoesOn()
        {
            if (Over || Waits) return; float stop = song; SetSong(Mathf.Max(-FIRST, stop - 1.6f)); autoTo = Mathf.Max(autoTo, cur != null ? cur.t : -FIRST); if (autoTo < song) autoTo = song; Snd.Bus(MELODY, 1, .02f); Find(); bx = bxWas = tx = AutoX(song);
        }
        protected override void TouchedBack() { thumb = true; last = finger.pos; }

        protected override void Begin()
        {
            Snd.Cut(); tiles.Clear(); stars.Clear(); verses.Clear(); notes.Clear(); forks.Clear(); bx = bxWas = tx = by = nextFrom = fallT = 0; autoTo = savedAt = -9; last = last2 = default; thumb = thumb2 = stopped = false; freeCloud = true; price = CLOUD_AT; cloud = starCount = starSum = streak = bestStreak = landed = perfects = 0; voice = preview ? TRUMPET : MARIMBA; energy = preview ? 26 : 0; level = (int)(energy / 12); cur = next = null; aim = default; merge = false; lastVoice = voice;
            int file = Snd.Track; sung_ = file == 2; waitTo = file == 1 && !late ? Snd.Song + WAIT : 0;
            for (int i = 0; i < 5; i++) { float t = sung_ ? (i - 5) * 60 / SUNG[0].bpm : -FIRST + .1f + i * .5f; tiles.Add(new Tile { t = t, half = .8f, intro = true, midi = 72 }); if (i > 0) Play(t, HAT, .5f, 1); } if (preview) tiles.RemoveRange(0, 2);
            AddVerse(); if (Waits) { tiles.RemoveAll(k => !k.intro); stars.Clear(); forks.Clear(); notes.Clear(); } SetSong(preview ? -1.5f : -FIRST); Snd.Bus(MELODY, 1, .01f); Find(); Dress();
        }

        // ---- from tune to road
        static float Gap(int n) => Mathf.Max(.30f, .455f - .020f * n);
        static float Sideways(int n) => Mathf.Min(4.4f, 1.75f + .27f * n);
        static float Half(int n) => n == 0 ? .74f : Mathf.Max(.24f, .66f - .036f * n);
        void AddVerse()
        {
            int n = verses.Count + (preview && !sung_ ? 3 : 0); bool own = sung_ && n < SUNG.Length; var u = own ? SUNG[n] : TUNES[n % TUNES.Length]; Read(u); float spb = 60 / (own ? u.bpm : u.bpm * Mathf.Min(2.8f, 1 + .06f * n)); var mix = new Rng(700 + n * 31 + (preview ? 0 : rng.I(100000))); float gap = Gap(n);
            // which notes get a drum: a longer note rather than the short one just before it
            var pick = new List<int>(); float lastAt = -9; for (int i = 0; i < u.notes.Count; i++)
            {
                float at = u.notes[i].at * spb; if (at - lastAt < gap - .001f) continue; if (i + 1 < u.notes.Count && (u.notes[i + 1].at - u.notes[i].at) * spb < gap * .7f && u.notes[i + 1].len > u.notes[i].len + .01f) continue; pick.Add(i); lastAt = at;
            }
            float first = u.notes[pick[0]].at * spb, prevEnd = verses.Count == 0 ? own ? -spb : -.5f : tiles[^1].End, t0 = own ? SONG_FROM[n] * spb : verses.Count == 0 ? -first + .02f : prevEnd + 1.5f - first; verses.Add(new Verse { u = u, from = t0, to = t0 + u.beats * spb, spb = spb, n = n });
            if (!own) Backing(u, t0, spb); if (!own) foreach (var (at, len, midi) in u.notes) notes.Add(new Note { t = t0 + at * spb, len = len * spb, id = -1, vol = 1, pitch = Up(midi - 72), bus = MELODY });
            float x = 0; int was = u.notes[pick[0]].midi, same = 0, from1 = Mathf.RoundToInt(pick.Count * (n < 2 ? .42f : .24f)), from2 = n < 2 ? 9999 : Mathf.RoundToInt(pick.Count * .64f), long_ = pick.Count > 26 ? 8 : 6, left = 0; int ForkAt(int j) { for (j = Mathf.Max(j, 1); j < pick.Count - long_; j++) { float d = (u.notes[pick[j]].at - u.notes[pick[j - 1]].at) * spb; if (d >= (n < 5 ? .4f : .299f) && d < 1.3f) return j; } return 9999; }
            from1 = ForkAt(from1); from2 = from2 == 9999 ? from2 : ForkAt(Mathf.Max(from2, from1 + long_ + 1)); float xl = 0, xr = 0; Fork fork = null; float half = Half(n), side1 = Sideways(n);
            for (int j = 0; j < pick.Count; j++)
            {
                var note = u.notes[pick[j]]; float t = t0 + note.at * spb, hop = t - prevEnd, until = j + 1 < pick.Count ? (u.notes[pick[j + 1]].at - note.at) * spb : 0; bool lastOne = j == pick.Count - 1;
                if (left == 0 && fork != null) fork = null; if (left == 0 && (j == from1 || j == from2))
                {
                    fork = new Fork { t = t, starry = mix.Chance(.5f) ? 1 : -1 }; left = long_; xl = xr = 0; int a = mix.I(VOICES - 1); fork.voice[0] = a >= lastVoice ? a + 1 : a; do fork.voice[1] = mix.I(VOICES); while (fork.voice[1] == fork.voice[0] || fork.voice[1] == lastVoice); lastVoice = fork.voice[0]; forks.Add(fork);
                }
                if (left > 0)
                {
                    left--; float wave = Mathf.Sin(j * 2.1f) * Mathf.Min(.62f, side1 * hop * .6f); for (int s = -1; s <= 1; s += 2)
                    {
                        bool rich = s == fork.starry; var k = new Tile { t = t, side = s, fork = fork, x = s * (fork.t == t ? 1.05f : 1.22f) + (fork.t == t ? 0 : wave), half = rich ? Mathf.Max(.36f, half * .72f) : Mathf.Min(.62f, half + .04f), midi = note.midi, starry = rich }; if (until > .85f) { k.kind = Kind.Glide; k.len = until - .42f; k.x1 = k.x - s * .15f; }
                        tiles.Add(k); if (rich && fork.t < t) stars.Add(new Star { t = (prevEnd + t) / 2, x = (k.x + (s < 0 ? xl : xr)) / 2, y = Arc(hop, .5f), side = s, fork = fork }); if (rich && k.len > 0) for (int q = 1; q <= 2; q++) stars.Add(new Star { t = t + k.len * q / 2.4f, x = k.X(t + k.len * q / 2.4f), y = .34f, side = s, fork = fork }); if (s < 0) xl = k.kind == Kind.Glide ? k.x1 : k.x; else xr = k.kind == Kind.Glide ? k.x1 : k.x;
                    }
                    prevEnd = tiles[^1].End; x = 0; was = note.midi; if (left == 0) merge = true; continue;
                }
                // the road goes right when the tune goes up and left when it goes down, never further than a thumb can follow
                int step = note.midi - was; was = note.midi; float far = side1 * Mathf.Min(hop, 1), go = 0; if (step != 0) { go = Mathf.Sign(step) * Mathf.Min(far, .50f + .13f * Mathf.Abs(step)); same = 0; } else if (++same >= 2) { go = (x > 0 ? -1 : 1) * Mathf.Min(far, .9f); same = 0; }
                float to = x + go; if (Mathf.Abs(to) > ROAD) to = x - go; if (n == 0 && j < 8) to = Mathf.Clamp(to, x - .5f, x + .5f); int fk = j < from1 ? from1 : j < from2 ? from2 : 9999; float Room(float at) => fk == 9999 ? ROAD : Mathf.Min(ROAD, .2f + side1 * .7f * Mathf.Max(0, t0 + u.notes[pick[fk - 1]].at * spb - at)); to = Mathf.Clamp(to, -Room(t), Room(t)); // back to the middle in time for a fork
                if (merge || j == 0) to = 0; var z = new Tile { t = t, x = to, half = merge ? Mathf.Clamp(1.5f - side1 * hop * .7f, .8f, 1.2f) : j == 0 ? .8f : half, midi = note.midi }; bool eased = !merge && j > 2;
                if (lastOne) { z.kind = Kind.Pad; z.half = Mathf.Max(z.half, .62f); }
                else if (until > .85f && (n > 0 || j > 12)) { if (mix.Chance(n == 0 ? .75f : .6f)) { z.kind = Kind.Glide; z.len = until - Mathf.Max(.40f, gap); z.x1 = Mathf.Clamp(to + (to > 0 ? -1 : 1) * mix.R(.4f, 1.1f) * Mathf.Min(1, z.len * 1.6f), -Room(t + z.len), Room(t + z.len)); } else z.kind = Kind.Pad; }
                else if (eased && n >= 2 && hop > .4f && mix.Chance(Mathf.Min(.45f, .10f + .03f * n))) { z.kind = Kind.Moving; z.amp = (to > 0 ? -1 : 1) * mix.R(.7f, 1.2f); }
                else if (eased && n >= 1 && mix.Chance(Mathf.Min(.4f, .08f + .03f * n))) z.half *= .68f;
                tiles.Add(z); merge = false;
                // stars: now and then beside the straight way, along a glide, and three in the air above a spring
                if (j > 1 && hop > .4f && hop < 1.2f && mix.Chance(n == 0 ? .16f : .24f)) { float aside = Mathf.Min(.62f, side1 * hop * .28f); float sx = (x + to) / 2 + (mix.Chance(.5f) ? aside : -aside); if (Mathf.Abs(sx) < 2) stars.Add(new Star { t = (prevEnd + t) / 2, x = sx, y = Arc(hop, .5f) }); }
                if (z.kind == Kind.Glide) for (int q = 1; q <= 2; q++) { float st = t + z.len * q / 2.4f; stars.Add(new Star { t = st, x = z.X(st), y = .34f }); }
                if (z.kind == Kind.Pad) { float d = lastOne ? own && n + 1 < SUNG.Length ? SONG_FROM[n + 1] * spb - note.at * spb - t0 : 1.5f : until, sw = mix.Chance(.5f) ? 1 : -1; for (int q = 1; q <= 3; q++) stars.Add(new Star { t = t + d * q * .25f, x = to * (1 - q * .25f) + sw * new[] { .3f, .7f, .35f }[q - 1], y = Arc(d, q * .25f, true) }); }
                x = z.kind == Kind.Glide ? z.x1 : to; prevEnd = z.End;
            }
            nextFrom = prevEnd; tiles.Sort((a, b) => a.t != b.t ? a.t.CompareTo(b.t) : a.side.CompareTo(b.side)); stars.Sort((a, b) => a.t.CompareTo(b.t)); notes.Sort((a, b) => a.t.CompareTo(b.t));
            foreach (var k in tiles) if (k.t >= t0 && k.side <= 0) notes.Add(new Note { t = k.t, id = BOP, vol = .28f, pitch = 1 }); notes.Sort((a, b) => a.t.CompareTo(b.t));
        }
        bool merge; int lastVoice;
        int VerseAt(float t) { int i = verses.Count - 1; while (i > 0 && verses[i].from - .9f > t) i--; return i; }

        /// <summary>How high the ball is over the road, u of the way through a hop that lasts d seconds.</summary>
        static float Arc(float d, float u, bool pad = false) => (pad ? 1.05f + 1.15f * Mathf.Min(d, 1.5f) : .30f + 1.45f * Mathf.Min(d, 1.1f)) * 4 * u * (1 - u) + .24f;
        /// <summary>The drum the ball left last, and the one it is on its way to.</summary>
        void Find() { cur = next = null; foreach (var k in tiles) { if (k.state == GONE) continue; if (k.t <= song) { if (cur == null || k.t > cur.t || k.state == LANDED) cur = k; } else { next = k; break; } } if (next != null && next.side != 0 && next.fork.chosen == 0 && bx > 0) foreach (var k in tiles) if (k.t == next.t && k.side > 0) next = k; }
        float AutoX(float at)
        {
            Tile a = null, b = null; foreach (var k in tiles) { if (k.state == GONE) continue; if (k.side != 0 && k.fork.chosen == 0 && k.side > 0 != bx > 0) continue; if (k.t <= at) a = k; else { b = k; break; } } if (a == null) return b?.x ?? 0; float ax = a.kind == Kind.Glide ? a.X(at) : a.state == LANDED ? a.hitX : a.x; if (at < a.End || b == null) return ax;
            return Mathf.Lerp(a.kind == Kind.Glide ? a.x1 : ax, b.state == LANDED ? b.hitX : b.x, Ease.S((at - a.End) / (b.t - a.End)));
        }
        /// <summary>Which instrument plays the melody at that time: at a fork that is not decided yet, the one of the side the ball is over.</summary>
        int VoiceAt(float t) { foreach (var f in forks) if (f.chosen == 0 && t >= f.t - .01f) return f.voice[bx < 0 ? 0 : 1]; return voice; }

        // ---- the run
        protected override void Step(float dt)
        {
            if (Waits) { int file = Snd.Track; if (file == 1 && Snd.Song < waitTo) return; late = file == 1; Begin(); late = false; return; }
            Place(); if (stopped) { fallT += dt; Dance(dt); if (preview && fallT > 1.4f) Restart(true); return; }
            before = song; song = (float)(Snd.Song - origin); if (song < before - .2f) before = song; if (song > nextFrom - 5) AddVerse();
            while (nextNote < notes.Count && notes[nextNote].t < song + Snd.Ahead) { var x = notes[nextNote++]; if (x.layer > level || x.t < song - .05f) continue; if (x.id >= 0) { Snd.At(x.id, origin + x.t, x.vol, x.pitch, x.bus, x.pan); continue; } int v = VoiceAt(x.t); bool held = x.len > .5f && (v == TRUMPET || v == WHISTLE || v == ACCORDION); Snd.At((held ? LONG : SHORT) + v, origin + x.t, VOICE_VOL[v], x.pitch, MELODY); }
            // every touch in its order: what a quick flick moves within one frame counts in full. Each finger steers by what it moves itself, so one thumb can
            // take over from the other while both are on the glass, and a palm that rests there changes nothing
            float reach = 1 / (Hud.H < 600 ? 62f : 72f); foreach (var e in touches)
            {
                var p = new Vector2(e.x, e.y); if (e.type == Bridge.Ev.Down) { thumb = true; last = p; } else if (e.type == Bridge.Ev.Move && thumb) { Drag((p.x - last.x) * reach); last = p; } else if (e.type == Bridge.Ev.Up || e.type == Bridge.Ev.Cancel) { if (thumb && e.type == Bridge.Ev.Up) Drag((p.x - last.x) * reach); thumb = false; }
                else if (e.type == Bridge.Ev.Down2) { thumb2 = true; last2 = p; } else if (e.type == Bridge.Ev.Move2 && thumb2) { Drag((p.x - last2.x) * reach); last2 = p; } else if (e.type == Bridge.Ev.Up2 || e.type == Bridge.Ev.Cancel2) { if (thumb2 && e.type == Bridge.Ev.Up2) Drag((p.x - last2.x) * reach); thumb2 = false; }
            }
            if (Bot) Autoplay(dt);
            bxWas = bx; if (song < autoTo) bx = tx = AutoX(song); else bx = Mathf.Lerp(bx, tx, Ease.K(45, dt));
            foreach (var s in stars) { if (s.t > song) break; if (s.taken || s.lost || s.t <= before) continue; float x = At(s.t); if (s.side != 0 && s.fork.chosen != s.side || Mathf.Abs(x - s.x) > .46f) { s.lost = true; continue; } s.taken = true; Take(s); }
            for (int i = 0; i < tiles.Count; i++)
            {
                var k = tiles[i]; if (k.t > song) break; if (k.state == WAITS) { if (k.side < 0 && k.fork.chosen == 0) { Tile r = tiles[i + 1], l = k; float x = At(k.t); Land(x < 0 ? l : r); } else Land(k); if (stopped) return; }
                else if (k.state == LANDED && k.kind == Kind.Glide && song >= autoTo && before < k.End) Glide(k, dt); if (stopped) return;
            }
            Find(); if (tiles.Count > 90) { tiles.RemoveAll(k => k.End < song - 6 && k != cur); stars.RemoveAll(s => s.t < song - 6); forks.RemoveAll(f => f.t < song - 9 && f.chosen != 0); }
            if (nextNote > 1500) { int old = 0; while (notes[old].t < song - 5) old++; notes.RemoveRange(0, old); nextNote -= old; }
            Dance(dt);
        }
        void Drag(float d) { if (song >= autoTo) { float far = song < -.7f ? .5f : 2.15f; tx = Mathf.Clamp(tx + d, -far, far); } }
        /// <summary>Where the ball was at a moment within this step, so that slow phones land like fast ones.</summary>
        float At(float t) => song - before < 1e-4f ? bx : Mathf.Lerp(bxWas, bx, (t - before) / (song - before));

        void Land(Tile k)
        {
            float x = At(k.t), d = Mathf.Abs(x - k.X(k.t)); if (k.fork != null && k.fork.chosen == 0) Choose(k.fork, k.side);
            if (k.state == GONE) return; if (d > k.half + SKIN && !(k.intro)) { Miss(k, x); return; }
            k.state = LANDED; k.hitX = x; k.doneAt = k.t; if (k.intro) { Bounce(k, 0); return; }
            landed++; k.q = d < k.half * .36f ? 2 : d < k.half * .8f ? 1 : 0; if (k.q == 2) { perfects++; streak++; bestStreak = Mathf.Max(bestStreak, streak); energy = Mathf.Min(47, energy + 1); } else { streak = k.q == 1 ? streak / 2 : 0; energy = Mathf.Max(0, energy - (k.q == 1 ? 1 : 3)); }
            int was = level; level = Mathf.Min(3, (int)(energy / 12)); AddScore((k.q == 2 ? 10 + Mathf.Min(streak, 20) : k.q == 1 ? 10 : 5) * Mult); Bounce(k, k.q); if (level > was) Warmer();
        }
        void Choose(Fork f, int side) { f.chosen = side; voice = f.voice[side < 0 ? 0 : 1]; foreach (var k in tiles) if (k.fork == f && k.side != side && k.state == WAITS) { k.state = GONE; k.doneAt = song; } foreach (var g in forks) if (g.chosen == 0) { for (int i = 0; i < 2; i++) while (g.voice[i] == voice || i == 1 && g.voice[1] == g.voice[0]) g.voice[i] = (g.voice[i] + 1) % VOICES; if (g.voice[0] == g.voice[1]) g.voice[1] = (g.voice[1] + 1) % VOICES; break; } Turned(f, side); }
        void Miss(Tile k, float x)
        {
            streak = 0; if (!Rescue) { k.state = MISSED; k.doneAt = song; bx = x; stopped = true; Snd.Cut(); Snd.Play(FALL, .8f); Fell(); EndRun(); return; }
            // a cloud catches the ball and carries it over the next drum
            if (freeCloud && song < FREE) freeCloud = false; else cloud--; k.state = LANDED; k.hitX = x; k.q = -1; k.doneAt = k.t; k.len = 0; if (k.kind == Kind.Glide) k.kind = Kind.Drum; energy = Mathf.Max(0, energy - 8); level = (int)(energy / 12); Find(); savedAt = song; autoTo = next != null ? next.t + .02f : song + .5f; Saved(x);
        }
        void Glide(Tile k, float dt)
        {
            float d = Mathf.Abs(bx - k.X(Mathf.Min(song, k.End))); if (d > k.half + SKIN) { k.off += dt; if (k.off > .16f) { k.t = song; Miss(k, bx); } return; } k.off = 0; float got = Mathf.Clamp(song - k.t, 0, k.len); int n = 0; while (got - k.paid > .1f) { k.paid += .1f; n++; } if (n > 0) { AddScore(n * (d < k.half * .4f ? 5 : 2) * Mult); Spark(d < k.half * .4f); }
        }
        void Take(Star s)
        {
            starCount++; starSum++; AddScore(15 * Mult); Got(s); if (starCount >= price && cloud == 0) { starCount = 0; cloud = 1; price += 10; NewCloud(); } else if (cloud > 0) starCount = 0;
        }

        // ---- the demo's thumb
        struct Demo { public Tile on; public float err; public int side; }
        Demo aim;
        void Autoplay(float dt)
        {
            if (cur != null && cur.kind == Kind.Glide && song < cur.End - .05f) { tx = Mathf.MoveTowards(tx, cur.X(song + .03f), 7 * dt); return; }
            Tile n = null; foreach (var k in tiles) if (k.t > song && k.state == WAITS) { n = k; break; } if (n == null) return; if (n.fork != null && n.fork.chosen == 0) { if (aim.on != n) aim.side = n.fork.starry; foreach (var k in tiles) if (k.t == n.t && k.side == aim.side) { n = k; break; } }
            if (aim.on != n) { aim.on = n; aim.err = rng.G() * n.half * (preview ? .10f : .14f + .25f * clumsy); } float to = n.x + aim.err, left = n.t - song; foreach (var s in stars) if (s.t > song && s.t < n.t && !s.lost && (s.side == 0 || s.side == n.side) && Mathf.Abs(s.x - n.x) < 5 * (n.t - s.t)) { to = s.x; left = s.t - song; break; }
            tx = Mathf.MoveTowards(tx, to, Mathf.Max(2.6f, Mathf.Abs(to - tx) / Mathf.Max(.06f, left * .75f)) * dt);
        }
    }
}
