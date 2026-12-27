using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A ball hops along a road of drums in the sky, through one sung song after another without an end. Every drum stands where one hears something: a sung word, a kick, a
    /// chord. The thumb slides the ball left and right. Where the road forks, one side is broad, the other narrow and full of stars. Everything is placed on the
    /// song's own time (Snd.Song), which is what one hears; where the ball is seen at the moment it lands is what counts.
    /// </summary>
    public sealed partial class Bopalong : Game
    {
        enum Kind { Drum, Moving, Glide, Pad }
        const int WAITS = 0, LANDED = 1, GONE = 2, MISSED = 3;
        sealed class Tile
        {
            public Kind kind; public float t, len, x, x1, half, amp, hitX, off, paid, boost = 1, doneAt = -9; public int side, state, midi, q; public Fork fork; public bool intro, starry, flies;
            public float End => t + len;
            /// <summary>Where its middle is at that time: a moving drum comes to rest exactly when the ball is due.</summary>
            public float X(float at) => kind == Kind.Glide ? Mathf.Lerp(x, x1, Ease.S((at - t) / len)) : kind == Kind.Moving && at < t ? x + amp * (1 - Mathf.Cos((t - at) * 4.4f)) * .5f : x;
        }
        sealed class Fork { public float t; public readonly int[] voice = new int[2]; public int starry, chosen; }
        sealed class Star { public float t, x, y; public int side; public Fork fork; public bool taken, lost; }
        /// <summary>One song in the run, or (again) its last bars once more. k: its place in the endless list, i: which song, a: the beat it begins with.</summary>
        sealed class Verse { public Sung u; public float from, to, fade; public int n, k, i, a; public bool again, sounding; public float Beat(float t) => (t - from) / u.spb + a; }

        const float FIRST = 2.6f, SEE_T = 3.1f, SKIN = .15f, ROAD = 1.7f, FREE = 20; const int CLOUD_AT = 20; int price;
        readonly List<Tile> tiles = new(); readonly List<Star> stars = new(); readonly List<Verse> verses = new(); readonly List<Fork> forks = new();
        double origin; float song, before, bx, bxWas, tx, by, autoTo, savedAt, fallT; Vector2 last, last2; bool thumb, thumb2, stopped, freeCloud; int cloud, starCount, starSum, streak, bestStreak, landed, perfects, voice, level; float energy;
        Tile cur, next;

        protected override float OverDelay => 1.7f;
        public override string Hand => "drag";
        bool Rescue => cloud > 0 || freeCloud && song < FREE;
        int Mult => 1 + level;

        // ---- the songs: one after another without a gap, by tempo, and after the last one round again from the second. Never an older tune, never a band.
        // The page fetches the next one from the middle of the present one on. When it is not there in time the last 16 bars come once more; without any sound
        // (switched off, data saver) the road goes on by itself, and a song that comes later is joined from inside.
        double waitTo; const float WAIT = 4; static readonly float[] LOUD = { 1.12f, 1.5f, 1.47f, 1.5f, 1.6f, 1.62f, 1.53f }; /* measured in the finished sound: all at the same level */ int asked, skip, lot; float askedAt;
        bool Waits => waitTo > 0;
        static int SongOf(int k) => k < SONGS.Length ? k : 1 + (k - 1) % (SONGS.Length - 1);
        void Ask(int i) { if (i == asked && song - askedAt < 4 && song >= askedAt) return; asked = i; askedAt = song; Snd.Want(i); }
        void Songs()
        {
            Verse v = verses[0]; foreach (var w in verses) if (w.from <= song) v = w; if (!v.sounding && !verses[^1].sounding && Snd.State(v.i) == 2) Sound(v); if (v != verses[^1] && !verses[^1].sounding && Snd.State(verses[^1].i) == 2) Sound(verses[^1]);
            if (v != verses[^1] || Snd.State(v.i) == 0 || !v.again && song < (v.from + v.to) / 2) { if (Snd.State(v.i) != 2) Ask(v.i); return; }
            int next = SongOf(v.k + 1 + skip); if (Snd.State(next) == 3 && asked == next && song - askedAt > 3.9f) { skip = (skip + 1) % 3; next = SongOf(v.k + 1 + skip); } if (Snd.State(next) != 2) Ask(next); // one that does not come: another one, and later this one again
        }
        /// <summary>Plans its song on the clock, from its beginning (a word before the first beat is sung over the end of the old one), or from inside when that is past.</summary>
        void Sound(Verse v)
        {
            if (v.sounding || Waits || Snd.State(v.i) != 2) return; v.sounding = true; float pre = v.again ? .02f : v.u.first; Snd.AddSong(v.i, origin + v.from - pre, v.u.first + v.a * v.u.spb - pre, LOUD[v.i]); if (v.fade > 0) Snd.EndSong(origin + v.to, v.fade);
        }

        // ---- the song's time
        void SetSong(float to) { origin = Snd.Song - to; song = before = to; foreach (var v in verses) { v.sounding = false; if (v.to + v.fade > to) Sound(v); } nextNote = 0; while (nextNote < notes.Count && notes[nextNote].t < to) nextNote++; }
        protected override void Halted() { Snd.Cut(); thumb = thumb2 = false; }
        /// <summary>After a pause the tune begins a little earlier than it stopped. Until then the ball repeats the hops it had made; from the last drum on it is the thumb's again.</summary>
        protected override void GoesOn()
        {
            if (Over || Waits) return; float stop = song; SetSong(Mathf.Max(-FIRST, stop - 1.6f)); autoTo = Mathf.Max(autoTo, cur != null ? cur.t : -FIRST); if (autoTo < song) autoTo = song; Find(); bx = bxWas = tx = AutoX(song);
        }
        protected override void TouchedBack() { thumb = true; last = finger.pos; }

        protected override void Begin()
        {
            Snd.Cut(); tiles.Clear(); stars.Clear(); verses.Clear(); notes.Clear(); forks.Clear(); bx = bxWas = tx = by = fallT = 0; autoTo = savedAt = -9; last = last2 = default; thumb = thumb2 = stopped = false; freeCloud = true; price = CLOUD_AT; cloud = starCount = starSum = streak = bestStreak = landed = perfects = 0; voice = preview ? 2 : 0; energy = preview ? 26 : 0; level = (int)(energy / 12); cur = next = null; aim = default; merge = false; lastVoice = voice;
            lot = rng.I(100000); asked = -1; skip = 0; askedAt = -99; Ask(0); waitTo = Snd.State(0) == 1 ? Snd.Song + WAIT : 0;
            for (int i = 0; i < 5; i++) { float t = (i - 5) * SONGS[0].spb; tiles.Add(new Tile { t = t, half = .8f, intro = true }); if (i > 0) Play(t, HAT, .5f); } if (preview) tiles.RemoveRange(0, 2);
            AddVerse(); SetSong(preview ? -1.5f : -FIRST); Find(); Dress();
        }

        // ---- how wide and how far
        static float Sideways(float n) => Mathf.Min(4.4f, 1.75f + .27f * n);
        static float Half(float n) => n < 1 ? Mathf.Lerp(.74f, .63f, n) : Mathf.Max(.24f, .66f - .036f * n);
        /// <summary>How hard it is at that second of a run.</summary>
        float Hard(float t) => (preview ? 2.5f : 0) + Mathf.Max(0, t) / 18;
        void AddVerse()
        {
            Verse old = verses.Count > 0 ? verses[^1] : null, v = new Verse(); if (old != null)
            {
                int next = old.k + 1 + skip, state = Snd.State(SongOf(next)); v.again = old.sounding && (state == 1 || state == 3); v.k = v.again ? old.k : next; v.n = v.again ? old.n : old.n + 1; v.from = old.to; if (!v.again) skip = 0;
                old.fade = v.again ? .03f : 4 * old.u.spb; if (old.sounding) Snd.EndSong(origin + old.to, old.fade);
            }
            v.i = SongOf(v.k); v.u = SONGS[v.i]; if (v.again) v.a = v.u.end - 64; v.to = v.from + (v.u.end - v.a) * v.u.spb; verses.Add(v); foreach (var k in tiles) if (k.flies && k.t < v.from && k.t > v.from - 4) k.starry = !v.again; Sound(v); Lay(v);
        }

        // ---- from song to road: which of all one hears gets a drum
        struct Pick { public int q, len, high; public bool loud, quick; }
        /// <summary>The best way through the song: sung words first, then kicks, then whatever is heard, never closer than the level allows, never long without a landing, and none where there is nothing to hear.</summary>
        List<Pick> Choose(Verse v, float hard, Rng mix)
        {
            var u = v.u; int a = v.a * 4, n = u.end * 4 - a; float qs = u.spb / 4; var worth = new float[n]; var gap = new int[n]; var note = new int[n]; int inside = -1; // until where a long note is held
            for (int i = 0; i < n; i++)
            {
                int q = a + i; float L = u.Low(q), S = u.High(q), F = u.Fresh(q), e = u.parts[u.Part(q / 4f)].energy, h = hard + i * qs / 18; note[i] = u.Voice(q); bool on = q % 4 == 0, half = q % 2 == 0;
                gap[i] = Mathf.Max(3, Mathf.CeilToInt((h < .8f ? Mathf.Lerp(.72f, .50f, h / .8f) : Mathf.Max(.30f, .47f - .018f * h)) * (1.15f - .2f * e) / qs - .35f)); worth[i] = -99; if (i == 0) { worth[i] = 9; continue; } if (!u.Heard(q)) continue;
                float w = .15f + L * .9f * (on ? 1.15f : half ? .8f : .35f) + S * .3f * (on ? 1 : .7f) + (F > 2.6f ? .25f : 0); if (note[i] >= 0) { int len = u.sung[note[i]].len; w += .9f + Mathf.Min(len, 8) * .06f; if (len >= 5) inside = Mathf.Max(inside, i + Mathf.Min(len, 16)); } else { if (!half) w -= .7f; if (i < inside) w -= .5f; }
                worth[i] = w - Mathf.Max(.05f, Mathf.Lerp(.75f, .32f, e) - .02f * h) + mix.R(-.10f, .10f);
            }
            var best = new float[n, 2]; var back = new int[n, 2]; for (int i = 0; i < n; i++) for (int k = 0; k < 2; k++) { best[i, k] = i == 0 && k == 0 ? 0 : -999; back[i, k] = -1; }
            float Long(int i) { if (note[i] < 0) return 0; float l = u.sung[note[i]].len * qs; return l >= .6f ? l : 0; }
            for (int i = 1; i < n; i++) if (worth[i] > -50) for (int j = Mathf.Max(0, i - 30); j < i; j++)
            {
                if (worth[j] < -50) continue; float d = (i - j) * qs, held = Mathf.Min(Long(j), 2.2f), cost = Mathf.Max(0, d - Mathf.Max(1, held + .8f)) * 1.5f + (held > 0 && d < held - .05f ? .8f : 0); bool quick = i - j < gap[i];
                if (quick && (i - j < 2 || d < .2f || hard + i * qs / 18 < 1 || note[i] < 0 || note[j] < 0 || j == 0)) continue;
                for (int k = 0; k < (quick ? 1 : 2); k++) { float w = best[j, k] + worth[i] - cost; if (w > best[i, quick ? 1 : 0]) { best[i, quick ? 1 : 0] = w; back[i, quick ? 1 : 0] = j * 2 + k; } }
            }
            // the last one throws the ball over into the next song: three to five beats before its first beat
            int end = -1, at = 0; float top = -998; for (int i = n - 20; i <= n - 12; i++) if (i > 0) for (int k = 0; k < 2; k++) { float w = best[i, k] - .12f * Mathf.Abs(n - 16 - i) - Mathf.Max(0, (n - i) * qs - 2) * 3; if (w > top) { top = w; end = i; at = k; } }
            var way = new List<Pick>(); while (end >= 0) { int q = a + end; way.Add(new Pick { q = q, len = note[end] < 0 ? 0 : u.sung[note[end]].len, high = note[end] < 0 ? -1 : u.sung[note[end]].high, quick = at == 1, loud = u.Low(q) > .85f && u.parts[u.Part(q / 4f)].energy > .75f }); int b = back[end, at]; if (b < 0) break; end = b / 2; at = b % 2; } way.Reverse(); return way;
        }
        void Lay(Verse v)
        {
            var u = v.u; float spb = u.spb, qs = spb / 4, t0 = v.from - v.a * spb; var mix = new Rng(700 + v.k * 31 + (v.again ? 7 : 0) + (preview ? 0 : lot)); float hard = Hard(v.from); var pick = Choose(v, hard, mix); float At(int j) => t0 + pick[j].q * qs; float Energy(int q) => u.parts[u.Part(q / 4f)].energy;
            // a fork where a chorus begins, a second one later on; the thumb must have time to choose, and the two ways must end before the song does
            const int LONG_ = 8; var forkAt = new List<int>(); void Fork_(float beat) { if (forkAt.Count >= (hard < 2 ? 1 : 2) + (hard > 9 ? 1 : 0)) return; for (int j = 6; j < pick.Count - LONG_ - 2; j++) { if (pick[j].q < beat * 4 - .1f || pick[j].quick) continue; float d = At(j) - At(j - 1); if (d < (hard < 5 ? .4f : .299f) || d > 1.3f) continue; foreach (int f in forkAt) if (Mathf.Abs(f - j) < LONG_ + 6) return; forkAt.Add(j); return; } }
            for (int p = 1; p < u.parts.Length; p++) if (u.parts[p].at > v.a && u.parts[p].kind is "drop" or "chorus" && (u.parts[p - 1].kind != u.parts[p].kind || p == u.parts.Length - 2)) Fork_(u.parts[p].at); Fork_(v.a + (u.end - v.a) * .4f); Fork_(v.a + (u.end - v.a) * .7f); forkAt.Sort();
            float x = 0, prevEnd = tiles.Count == 0 ? -spb : tiles[^1].End, xl = 0, xr = 0, wave = 0; int left = 0, same = 0, swing = mix.Chance(.5f) ? 1 : -1; Fork fork = null; merge = false;
            for (int j = 0; j < pick.Count; j++)
            {
                var k = pick[j]; float t = At(j), hop = t - prevEnd, hd = hard + (t - v.from) / 18, half = Half(hd), side1 = Sideways(hd), e = Energy(k.q); bool lastOne = j == pick.Count - 1; float until = (lastOne ? v.to : At(j + 1)) - t, held = k.len * qs; int tone = k.high >= 0 ? k.high * 2 : (k.q / 4) % 7;
                if (left == 0 && forkAt.Contains(j))
                {
                    fork = new Fork { t = t, starry = mix.Chance(.5f) ? 1 : -1 }; left = LONG_; xl = xr = 0; int a = mix.I(VOICES - 1); fork.voice[0] = a >= lastVoice ? a + 1 : a; do fork.voice[1] = mix.I(VOICES); while (fork.voice[1] == fork.voice[0] || fork.voice[1] == lastVoice); lastVoice = fork.voice[0]; forks.Add(fork);
                }
                if (left > 0)
                {
                    left--; if (!k.quick) wave = Mathf.Sin(j * 2.1f) * Mathf.Min(.62f, side1 * hop * .6f); for (int s = -1; s <= 1; s += 2)
                    {
                        bool rich = s == fork.starry; var z = new Tile { t = t, side = s, fork = fork, x = s * (fork.t == t ? 1.05f : 1.22f) + (fork.t == t ? 0 : wave), half = rich ? Mathf.Max(.36f, half * .72f) : Mathf.Min(.62f, half + .04f), midi = tone, starry = rich, boost = k.loud ? 1.2f : 1 }; if (until > .85f) { z.kind = Kind.Glide; z.len = Mathf.Min(until - .42f, Mathf.Max(held, .5f)); z.x1 = z.x - s * .15f; }
                        tiles.Add(z); if (rich && fork.t < t) stars.Add(new Star { t = (prevEnd + t) / 2, x = (z.x + (s < 0 ? xl : xr)) / 2, y = Arc(hop, .5f), side = s, fork = fork }); if (rich && z.len > 0) for (int q = 1; q <= 2; q++) stars.Add(new Star { t = t + z.len * q / 2.4f, x = z.X(t + z.len * q / 2.4f), y = .34f, side = s, fork = fork }); if (s < 0) xl = z.kind == Kind.Glide ? z.x1 : z.x; else xr = z.kind == Kind.Glide ? z.x1 : z.x;
                    }
                    prevEnd = tiles[^1].End; x = 0; if (left == 0) { merge = true; fork = null; } continue;
                }
                // the road turns with the voice: high notes to the right, low ones to the left; where only the band plays it swings with the kick. Wide in a chorus, narrow in a verse, and never further than a thumb can follow
                float far = side1 * Mathf.Min(hop, 1), wide = Mathf.Lerp(.75f, ROAD, e), want = k.high >= 0 ? (k.high - 1.5f) / 1.5f * wide : (swing = -swing) * wide * mix.R(.25f, .95f), to = x + Mathf.Clamp(want - x, -far, far) * (k.high >= 0 ? .85f : 1);
                if (k.quick) to = x + Mathf.Clamp(to - x, -.16f, .16f); else if (Mathf.Abs(to - x) < .15f) { if (++same >= 2) { to = x + (x > 0 ? -1 : 1) * Mathf.Min(far, .9f); same = 0; } } else same = 0; if (hd < 1 && j < 10) to = Mathf.Clamp(to, x - .5f, x + .5f);
                int fk = 9999; foreach (int f in forkAt) if (f > j) { fk = f; break; } float Room(float at) => fk == 9999 ? ROAD : Mathf.Min(ROAD, .2f + side1 * .7f * Mathf.Max(0, At(fk - 1) - at)); to = Mathf.Clamp(to, -Room(t), Room(t)); // back to the middle in time for a fork
                if (merge || j == 0) to = 0; var o = new Tile { t = t, x = to, half = merge ? Mathf.Clamp(1.5f - side1 * hop * .7f, .8f, 1.2f) : j == 0 ? .8f : half, midi = tone, boost = k.loud ? 1.25f : 1 }; bool eased = !merge && j > 2; if (j + 1 < pick.Count && pick[j + 1].quick) { o.boost = .55f; o.half = Mathf.Max(o.half, Mathf.Min(.6f, half * 1.15f)); }
                if (lastOne) { o.kind = Kind.Pad; o.half = Mathf.Max(o.half, .62f); o.flies = true; }
                else if (held >= .55f && until > .85f) { float len = Mathf.Min(held, until - Mathf.Max(.36f, .46f - .02f * hd)); if (len > .4f && hd > .3f && (until > 1.7f || mix.Chance(.55f))) { o.kind = Kind.Glide; o.len = len; o.x1 = Mathf.Clamp(to + (to > 0 ? -1 : 1) * mix.R(.4f, 1.1f) * Mathf.Min(1, len * 1.6f), -Room(t + len), Room(t + len)); } else o.kind = Kind.Pad; }
                else if (until > 1.05f) o.kind = Kind.Pad;
                else if (eased && !k.quick && hd >= 2 && hop > .4f && mix.Chance(Mathf.Min(.45f, .10f + .03f * hd))) { o.kind = Kind.Moving; o.amp = (to > 0 ? -1 : 1) * mix.R(.7f, 1.2f); }
                else if (eased && hd >= 1 && o.boost > .6f && mix.Chance(Mathf.Min(.4f, .08f + .03f * hd))) o.half *= .68f;
                tiles.Add(o); merge = false; float up = j > 0 && tiles.Count > 1 && tiles[^2].side == 0 ? tiles[^2].boost : 1; bool sprung = tiles.Count > 1 && tiles[^2].kind == Kind.Pad;
                // stars: where a hat ticks in the middle of a hop, along a glide, and three in the air above a spring
                if (j > 1 && hop > .4f && hop < 1.05f && !sprung) { int mid = 0; float how = 0; for (int q = pick[j - 1].q + 1; q < k.q; q++) { float at = (t0 + q * qs - prevEnd) / hop; if (at > .28f && at < .72f && u.Heard(q) && u.High(q) + u.Fresh(q) * .1f > how) { how = u.High(q) + u.Fresh(q) * .1f; mid = q; } } if (how > .3f && mix.Chance(.34f)) { float aside = Mathf.Min(.62f, side1 * hop * .28f), st = t0 + mid * qs, f = (st - prevEnd) / hop, sx = Mathf.Lerp(x, to, f) + (mix.Chance(.5f) ? aside : -aside); if (Mathf.Abs(sx) < 2) stars.Add(new Star { t = st, x = sx, y = Arc(hop, f, false, up) }); } }
                if (o.kind == Kind.Glide) for (int q = 1; q <= 2; q++) { float st = t + o.len * q / 2.4f; stars.Add(new Star { t = st, x = o.X(st), y = .34f }); }
                if (o.kind == Kind.Pad) { float d = until, sw = mix.Chance(.5f) ? 1 : -1; for (int q = 1; q <= 3; q++) stars.Add(new Star { t = t + d * q * .25f, x = to * (1 - q * .25f) + (lastOne && q == 2 ? 0 : sw * new[] { .3f, .7f, .35f }[q - 1]), y = Arc(d, q * .25f, true) }); }
                x = o.kind == Kind.Glide ? o.x1 : to; prevEnd = o.End;
            }
            tiles.Sort((a, b) => a.t != b.t ? a.t.CompareTo(b.t) : a.side.CompareTo(b.side)); stars.Sort((a, b) => a.t.CompareTo(b.t));
            foreach (var k in tiles) if (k.t >= v.from - .001f && k.side <= 0) Play(k.t, BOP, .28f); notes.Sort((a, b) => a.t.CompareTo(b.t));
        }
        /// <summary>The road climbs through a build and to the end of a song, and falls away at the drop and into the next one: how high it lies at that time.</summary>
        float Hill(float t)
        {
            var v = verses[0]; int n = 0; for (int i = 1; i < verses.Count; i++) if (verses[i].from <= t) { v = verses[i]; n = i; } float b = v.Beat(t), h = 0; if (t < 0) return 0; int p = v.u.Part(b); float at = v.u.parts[p].at, to = p + 1 < v.u.parts.Length ? v.u.parts[p + 1].at : v.u.end;
            if (v.u.parts[p].kind == "build" && at >= v.a) h = 2 * Ease.S(Mathf.Clamp01((b - at) / (to - at))); else if (p > 0 && v.u.parts[p - 1].kind == "build" && v.u.parts[p - 1].at >= v.a) h = 2 * (1 - Ease.S(Mathf.Clamp01((b - at) / 4)));
            if (b > v.u.end - 12) h += 1.6f * Ease.S(Mathf.Clamp01((b - v.u.end + 12) / 8)); if (n > 0 && b < v.a + 5) h += 1.6f * (1 - Ease.S(Mathf.Clamp01((b - v.a) / 5))); return h;
        }
        bool merge; int lastVoice;
        int VerseAt(float t) { int i = verses.Count - 1; while (i > 0 && verses[i].from - .9f > t) i--; return i; }

        /// <summary>How high the ball is over the road, u of the way through a hop that lasts d seconds.</summary>
        static float Arc(float d, float u, bool pad = false, float boost = 1) => (pad ? 1.05f + 1.15f * Mathf.Min(d, 1.5f) : .30f + 1.45f * Mathf.Min(d, 1.1f)) * boost * 4 * u * (1 - u) + .24f;
        /// <summary>The drum the ball left last, and the one it is on its way to.</summary>
        void Find() { cur = next = null; foreach (var k in tiles) { if (k.state == GONE) continue; if (k.t <= song) { if (cur == null || k.t > cur.t || k.state == LANDED) cur = k; } else { next = k; break; } } if (next != null && next.side != 0 && next.fork.chosen == 0 && bx > 0) foreach (var k in tiles) if (k.t == next.t && k.side > 0) next = k; }
        float AutoX(float at)
        {
            Tile a = null, b = null; foreach (var k in tiles) { if (k.state == GONE) continue; if (k.side != 0 && k.fork.chosen == 0 && k.side > 0 != bx > 0) continue; if (k.t <= at) a = k; else { b = k; break; } } if (a == null) return b?.x ?? 0; float ax = a.kind == Kind.Glide ? a.X(at) : a.state == LANDED ? a.hitX : a.x; if (at < a.End || b == null) return ax;
            return Mathf.Lerp(a.kind == Kind.Glide ? a.x1 : ax, b.state == LANDED ? b.hitX : b.x, Ease.S((at - a.End) / (b.t - a.End)));
        }

        // ---- the run
        protected override void Step(float dt)
        {
            if (Waits) { if (Snd.State(0) == 1 && Snd.Song < waitTo) return; waitTo = 0; SetSong(song); return; }
            Place(); if (stopped) { fallT += dt; Dance(dt); if (preview && fallT > 1.4f) Restart(true); return; }
            before = song; song = (float)(Snd.Song - origin); if (song < before - .2f) before = song; Songs(); if (song > verses[^1].to - 5) AddVerse();
            while (nextNote < notes.Count && notes[nextNote].t < song + Snd.Ahead) { var x = notes[nextNote++]; if (x.t >= song - .05f) Snd.At(x.id, origin + x.t, x.vol, 1); }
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
