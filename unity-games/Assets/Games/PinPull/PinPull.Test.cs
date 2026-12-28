#if UNITY_EDITOR
using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and every plate tried in every way.</summary>
    public sealed partial class PinPull
    {
        Rng who1; float nextT; int seenPlate, seenSpare; string plan = "";
        Vector2 MidOf(Bolt b) => Seen((b.a + b.b) / 2);
        /// <summary>Half the players tap the round head, the others the middle of the pin.</summary>
        Vector2 Aim(Bolt b) => who1.F() < .5f ? Seen(b.a) : MidOf(b);
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("idle" or "good" or "human" or "novice" or "poor" or "random" or "spray" or "pulse")) return false; if (t < 0) { who1 = new Rng(500 + run); nextT = 1; seenPlate = -1; seenSpare = 9; plan = ""; return true; } if (who == "idle") return true;
            if (who == "pulse") { if (t > nextT) { nextT = t + .7f; Tap(new Vector2(206, Hud.H * .5f)); } return true; } if (who == "spray") { if (t > nextT) { nextT = t + .18f; Tap(new Vector2(who1.R(30, 380), who1.R(Hud.H * .25f, Hud.H * .9f))); } return true; }
            if (entering > .1f || wonT > 0 || lostT > 0) return true; var up = bolts.FindAll(b => !b.drawn); if (who == "random") { if (t > nextT && up.Count > 0) { nextT = t + who1.R(.6f, 1.6f); Tap(Aim(up[who1.I(up.Count)])); } return true; }
            // thinks, then draws the bolts one by one; a weaker player sometimes has the order wrong, less often on the second try
            (float think, float each, float wrong) m = who switch { "good" => (1.0f, .75f, .02f), "human" => (2.0f, 1.0f, .16f), "novice" => (3.2f, 1.4f, .36f), _ => (4.2f, 1.8f, .62f) };
            if (seenPlate != plate || seenSpare != spare) { bool again = seenPlate == plate; seenPlate = plate; seenSpare = spare; nextT = t + m.think * (again ? .6f : 1) * who1.R(.7f, 1.4f); plan = now.sol; if (plate > 0 && who1.F() < m.wrong * (again ? .5f : 1)) { var ids = ""; foreach (var b in bolts) ids += b.id; var c = ids.ToCharArray(); for (int i = c.Length - 1; i > 0; i--) { int j = who1.I(i + 1); (c[i], c[j]) = (c[j], c[i]); } plan = new string(c); } }
            if (t < nextT || plan == "") return true; char k = plan[0]; plan = plan[1..]; nextT = t + m.each * who1.R(.8f, 1.3f); var q = bolts.Find(b => b.id == k); if (q != null && !q.drawn) Tap(Aim(q) + new Vector2(who1.R(-12, 12), who1.R(-12, 12))); return true;
        }
        /// <summary>`check=Foundry`: each plate at this height, both ways round: does its way work, how fast can it go, how many orders work by luck, how much gold arrives.</summary>
        public void Foundry(System.Action<string> log)
        {
            autoplay = false; log($"FOUNDRY {Hud.H:0} high, stretched {sy:0.00}"); for (int q = from > 1 ? (int)from - 1 : 0; q < PLATES; q++) for (int v = 0; v < SHOP[q].Length; v++)
                {
                    from = q + 1; variant = v; string s = ""; float slowest = 0; foreach (float gap in new[] { .9f, .45f, .2f }) { int won = 0; float gold = 0; for (int k = 0; k < 4; k++) { Setup(k); float t = Way(now.sol, gap); if (t > 0) { won++; gold += inPot / (float)gold0; if (gap > .8f) slowest = Mathf.Max(slowest, t); } else if (gap > .4f) s += " " + last + $" pot {inPot} lava {lavaPot};"; } s += $" gap {gap}: {won}/4 gold {gold / Mathf.Max(1, won):0.00};"; }
                    var r = new Rng(9); int luck = 0; for (int k = 0; k < 24; k++) { Setup(k); var c = new char[bolts.Count]; for (int i = 0; i < c.Length; i++) c[i] = bolts[i].id; for (int i = c.Length - 1; i > 0; i--) { int j = r.I(i + 1); (c[i], c[j]) = (c[j], c[i]); } if (Way(new string(c), .8f) > 0) luck++; }
                    log($"FOUNDRY {q + 1}{(char)('a' + v)} {now.l}|{now.c}|{now.r} way {now.sol}, {bolts.Count} bolts:{s} slowest {slowest:0.0} s of {fuseAll:0}; by luck {luck}/24");
                }
            variant = -1; from = 0; seedOverride = 0;
        }
        void Setup(int k) { seedOverride = 40 + k; Restart(false); for (int i = 0; i < 60; i++) Sim(1 / 60f); }
        float Way(string ids, float gap) { float t = 0, n = 0; int i = 0; while (t < 24) { if (i < ids.Length && t >= n) { var b = bolts.Find(q => q.id == ids[i]); i++; n = t + gap; if (b != null) Tap(MidOf(b)); } Sim(1 / 60f); t += 1 / 60f; if (wonT > 0) return t; if (lostT > 0 || over) { last = why; return -1; } } last = "never"; return -1; } string last = "";
        /// <summary>`check=Heads`: taps all over every head and shank of every plate, both ways round: the pin that is tapped is drawn and no other, and a second tap on the same place, at once or a second later, draws nothing.</summary>
        public void Heads(System.Action<string> log)
        {
            autoplay = false; int taps = 0, wrong = 0, none = 0, twice = 0, beside = 0, lost = 0; string gone = ""; string first = ""; float close = 99; var seen = new HashSet<string>(); for (int q = 0; q < PLATES; q++) for (int v = 0; v < SHOP[q].Length; v++) { bool[] did = new bool[2]; for (int k = 0; k < 12 && !(did[0] && did[1]); k++)
                    {
                        from = q + 1; variant = v; Setup(k); if (did[mirror ? 1 : 0]) continue; did[mirror ? 1 : 0] = true; foreach (var b in bolts) foreach (var o in bolts) if (o != b) close = Mathf.Min(close, Mathf.Min((b.a - o.a).magnitude - 2 * HEAD, ToLine(b.a, o.a, o.end, out _) - HEAD - BOLT));
                        foreach (var b in bolts)
                        {
                            var at = new List<Vector2>(); for (int i = 0; i < 17; i++) { float a = i * 2.4f, r = HEAD * .98f * Mathf.Sqrt(i / 16f); at.Add(b.a + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r); } var d = (b.end - b.a).normalized; var n = new Vector2(-d.y, d.x) * BOLT * .95f; for (int i = 1; i <= 12; i++) for (int s = -1; s <= 1; s++) at.Add(Vector2.Lerp(b.a, b.end, i / 12f) + n * s);
                            foreach (var p in at)
                            {
                                foreach (var o in bolts) { o.drawn = false; o.open = 0; } fuse = fuseAll; wonT = lostT = 0; over = false; var seenAt = Seen(p); void Hit() { Thumb(Bridge.Ev.Down, seenAt); Thumb(Bridge.Ev.Up, seenAt); foreach (var e in new[] { 0, 1 }) { Pump_(); } } Hit(); taps++; int out_ = 0; foreach (var o in bolts) if (o.drawn) out_++; if (!b.drawn) { if (out_ == 0) none++; else wrong++; if (first == "") first = $"plate {q + 1}{(char)('a' + v)} pin {b.id} at {p - b.a}"; } Hit(); int now_ = 0; foreach (var o in bolts) if (o.drawn) now_++; if (now_ > Mathf.Max(1, out_)) twice++;
                            }
                        }
                        // beside a head, after a neighbour was drawn and is no longer seen: the pin that is still there is drawn
                        foreach (var b in bolts) foreach (var o in bolts) if (o != b) for (int i = 0; i < 48; i++)
                        {
                            float a = i * .3927f, r = HEAD + .12f + .16f * (i / 16); var p = b.a + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * r; foreach (var x in bolts) { x.drawn = false; x.open = 0; } bool mine = (p - o.a).magnitude > r; foreach (var x in bolts) if (x != b && x != o && Off(x, p) <= Off(b, p)) mine = false; if (!mine) continue;
                            fuse = fuseAll; wonT = lostT = 0; over = false; o.tapped = o.a; o.drawn = true; o.open = 1; var at = Seen(p); Thumb(Bridge.Ev.Down, at); Thumb(Bridge.Ev.Up, at); Pump_(); Pump_(); beside++; if (!b.drawn) { lost++; if (gone == "") gone = $" (plate {q + 1}{(char)('a' + v)}, {o.id} out, beside {b.id} at {p - b.a})"; }
                        }
                    } }
            log($"HEADS {Hud.H:0} high: {taps} taps, {wrong} drew another pin, {none} drew nothing, {twice} second taps drew a neighbour, {lost} of {beside} taps beside a head were swallowed by a pin that is out{gone}; {first} the nearest pin is {close * PerUnit:0} px from a head"); variant = -1; from = 0; seedOverride = 0;
        }
        void Pump_() { foreach (var e in Bridge.queue) if (e.type == Bridge.Ev.Down) Touch(OnPlane(new Vector2(e.x, Hud.H - e.y))); Bridge.queue.Clear(); }
        /// <summary>`check=Late`: the last pin is drawn with so much time left: does the pour still count? And with nothing pouring, does the clock end the plate at once?</summary>
        public void Late(System.Action<string> log)
        {
            autoplay = false; int won = 0, all_ = 0; float most = 0; string bad = ""; for (int q = 0; q < PLATES; q++) for (int v = 0; v < SHOP[q].Length; v++) foreach (float left in new[] { .9f, .5f, .2f, .05f })
                    {
                        from = q + 1; variant = v; Setup(41 - 40); string ids = now.sol; for (int i = 0; i < ids.Length; i++) { if (i == ids.Length - 1) fuse = left; var b = bolts.Find(o => o.id == ids[i]); Tap(MidOf(b)); for (int f = 0; f < (i == ids.Length - 1 ? 0 : 54); f++) Sim(1 / 60f); } float t = 0, z = 0; while (wonT <= 0 && lostT <= 0 && t < 9) { Sim(1 / 60f); t += 1 / 60f; if (fuse <= 0) z += 1 / 60f; } all_++; if (wonT > 0) { won++; most = Mathf.Max(most, z); } else bad += $" {q + 1}{(char)('a' + v)} with {left}: {why};";
                    }
            log($"LATE {won} of {all_} plates cast when the last pin is drawn .9 to .05 s before the end, the pour went on for up to {most:0.0} s;{bad}"); float wait = 0; int n = 0; for (int q = 0; q < PLATES; q++) for (int v = 0; v < SHOP[q].Length; v++) { from = q + 1; variant = v; Setup(1); fuse = .5f; float t = 0; while (lostT <= 0 && t < 9) { Sim(1 / 60f); t += 1 / 60f; } wait = Mathf.Max(wait, t - .5f); n++; } log($"LATE nothing drawn: the plate ends at most {wait:0.00} s after the clock, {n} plates");
            foreach (int v in new[] { 0, 1 }) { from = 9; variant = v; Setup(1); string s = v == 0 ? "ye" : "xa"; foreach (char c in s) { Tap(MidOf(bolts.Find(o => o.id == c))); for (int f = 0; f < 60; f++) Sim(1 / 60f); } float t = 0; while (lostT <= 0 && t < 20) { Sim(1 / 60f); t += 1 / 60f; } log($"LATE plate 9{(char)('a' + v)} with its water thrown away: \"{why}\" after {t + 1:0.0} s"); } variant = -1; from = 0; seedOverride = 0;
        }
        /// <summary>`check=Same`: frame rates, the pause.</summary>
        public void Same(System.Action<string> log)
        {
            autoplay = false; from = 7; variant = 0; foreach (float fps in new[] { 30f, 60f, 120f }) { seedOverride = 5; Restart(false); for (int i = 0; i < fps; i++) Sim(1 / fps); int k = 0; for (int i = 0; i < fps * 6; i++) { if (i % (int)fps == 0 && k < now.sol.Length) { var b = bolts.Find(q => q.id == now.sol[k]); k++; Tap(MidOf(b)); } Sim(1 / fps); } log($"SAME at {fps}: score {Score}, plate {plate + 1}, fuse {fuse:0.00}, gold {inPot}, drops {drops.Count}"); }
            seedOverride = 5; Restart(false); for (int i = 0; i < 60; i++) Sim(1 / 60f); Tap(MidOf(bolts[0])); for (int i = 0; i < 20; i++) Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); float f0 = fuse; Vector2 a = drops[0].p; for (int i = 0; i < 30; i++) Sim(1 / 60f); log($"SAME pause: fuse {f0:0.00} -> {fuse:0.00} half a second after coming back, drop moved {(drops[0].p - a).magnitude:0.00}"); from = 0; variant = -1; seedOverride = 0;
        }
    }
}
#endif
