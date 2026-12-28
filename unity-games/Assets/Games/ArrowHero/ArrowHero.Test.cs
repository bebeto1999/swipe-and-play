#if UNITY_EDITOR
using System.IO;
using UnityEngine;

namespace Sap
{
    public sealed partial class ArrowHero
    {
        /// <summary>`check=Gate`: a tap on the open gate, nothing touched afterwards: he goes through, and in the next room he stays at the entrance until the next touch.</summary>
        public void Gate(System.Action<string> log)
        {
            int went = 0, tries = 0; float worst = 0; for (int k = 0; k < 8; k++)
            {
                seedOverride = 40 + k; autoplay = true; Restart(false); for (int i = 0; i < 60 * 90 && !(R.doorOpen && R.state != ArrowRules.State.Pick) && !R.over; i++) Sim(1 / 60f); if (!R.doorOpen) continue; autoplay = false; tries++; int room = R.room; var g = Seen(new Vector3(0, 8.7f, 0)); Thumb(Bridge.Ev.Down, g); Sim(1 / 60f); Thumb(Bridge.Ev.Up, g);
                for (int i = 0; i < 60 * 8 && R.room == room; i++) Sim(1 / 60f); if (R.room == room) continue; went++; Sim(1 / 60f); double x = R.hero.x, z = R.hero.z; for (int i = 0; i < 60 * 3 && !R.over; i++) { Sim(1 / 60f); worst = Mathf.Max(worst, (float)System.Math.Sqrt((R.hero.x - x) * (R.hero.x - x) + (R.hero.z - z) * (R.hero.z - z))); }
            }
            seedOverride = 0; log($"GATE {went} of {tries} taps on the gate led through it; in the 3 s after that he moved {worst:0.00} units by himself at most");
        }
        /// <summary>
        /// `check=Port`: the old game's rules and these, step by step with the same input. The old side comes from `npx vite-node unity-games/tools/port-arrow.ts -- Out/port/arrow.bin`; every number of the state is compared after every frame.
        /// </summary>
        public void Port(System.Action<string> log)
        {
            var raw = File.ReadAllBytes("Out/port/arrow.bin"); var v = new double[raw.Length / 8]; System.Buffer.BlockCopy(raw, 0, v, 0, raw.Length); int at = 0, runs = (int)v[at++]; double all = 0; long frames = 0; int broken = 0; string[] what = { "x", "z", "hp", "max hp", "facing", "next shot", "safe", "state", "room", "beaten", "shots", "over", "won", "enemies", "their x", "their z", "their hp", "their clocks", "their moods", "arrows", "arrows' x", "arrows' z", "orbs", "orbs' place" };
            for (int q = 0; q < runs; q++)
            {
                int ci = (int)v[at++], rooms = (int)v[at++]; bool god = v[at++] > 0; int n = (int)v[at++]; var r = new ArrowRules(ci) { rooms = rooms }; double worst = 0; int first = -1, which = 0; for (int i = 0; i < n; i++, at += 28)
                {
                    if (god) r.hero.hp = r.hero.maxHp; if (v[at + 3] >= 0) r.Choose((int)v[at + 3]); r.Step(v[at], v[at + 1], v[at + 2]); r.events.Clear(); var h = r.hero; double fx = 0, fz = 0, fh = 0, ft = 0, fm = 0, ax = 0, az = 0, o = 0; for (int k = 0; k < r.foes.Count; k++) { var f = r.foes[k]; fx += f.x * (k + 1); fz += f.z * (k + 1); fh += f.hp; ft += f.modeT; fm += (int)f.mode * (k + 1); } for (int k = 0; k < r.arrows.Count; k++) { ax += r.arrows[k].x * (k + 1); az += r.arrows[k].z * (k + 1); } for (int k = 0; k < r.orbs.Count; k++) o += (r.orbs[k].x + 2 * r.orbs[k].z) * (k + 1);
                    double[] now = { h.x, h.z, h.hp, h.maxHp, h.face, h.cd, h.inv, (int)r.state, r.room, r.kills, r.shots, r.over ? 1 : 0, r.won ? 1 : 0, r.foes.Count, fx, fz, fh, ft, fm, r.arrows.Count, ax, az, r.orbs.Count, o }; for (int k = 0; k < 24; k++) { double d = System.Math.Abs(now[k] - v[at + 4 + k]); if (k == 4) d = System.Math.Min(d, 360 - d); if (d > worst) worst = d; if (d > 1e-6 && first < 0) { first = i; which = k; } }
                }
                frames += n; all = System.Math.Max(all, worst); if (first >= 0) { broken++; log($"PORT run {q} (chapter {ci + 1}): apart from frame {first} of {n} on, first in {what[which]}"); }
            }
            log($"PORT {runs} runs, {frames} frames: {runs - broken} alike to the end, the largest difference of any number {all:0.0e0}");
        }

        Rng dice; float again; Vector2 thumb, at0; bool held; double wx, wz; int ran;
        /// <summary>Simulated players with a real thumb on the glass. They know what the preview's archer would do, and see it late and walk it crookedly; "tapper" only taps where to go, "still" never walks but takes the cards and the gate.</summary>
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("idle" or "still" or "random" or "good" or "human" or "poor" or "tapper")) return false; if (t < 0) { dice = new Rng(900 + run); again = 0; held = false; wx = wz = 0; ran = run; return true; } if (who == "idle" || R.over || t < .5f) return true;
            void Lift() { if (held) Thumb(Bridge.Ev.Up, thumb); held = false; } if (R.state == ArrowRules.State.Pick) { Lift(); if (pickT > .7f) { int n = who == "good" ? R.DemoChoice() : dice.I(R.choices.Length); Tap(CardRect(n).center); } return true; }
            if (t >= again) { again = t + who switch { "good" => .05f, "human" => .16f, "poor" => .34f, _ => .5f }; if (who == "random") { float a = dice.R(0, 6.28f); bool go = dice.F() < .5f || R.state == ArrowRules.State.Door; wx = go ? Mathf.Cos(a) : 0; wz = go ? Mathf.Sin(a) : 0; if (R.state == ArrowRules.State.Door && dice.F() < .7f) R.Demo(1 / 60f, out wx, out wz); } else if (who == "still") { wx = wz = 0; if (R.state == ArrowRules.State.Door) R.Demo(1 / 60f, out wx, out wz); } else R.Demo(1 / 60f, out wx, out wz); float off = who switch { "human" => .35f, "poor" => .9f, _ => 0 } * (dice.F() * 2 - 1); (wx, wz) = (wx * Mathf.Cos(off) - wz * Mathf.Sin(off), wx * Mathf.Sin(off) + wz * Mathf.Cos(off)); if (who == "tapper") { Lift(); if (wx * wx + wz * wz > .1) { var to = R.state == ArrowRules.State.Door ? P(0, ArrowRules.TOP) : P(R.hero.x + wx * 1.6, R.hero.z + wz * 1.6); Tap(Seen(to)); } return true; } }
            if (who == "tapper") return true; if (wx * wx + wz * wz < .02) { Lift(); return true; } if (!held) { at0 = new Vector2(dice.R(120, 290), Hud.H * dice.R(.66f, .85f)); thumb = at0; held = true; Thumb(Bridge.Ev.Down, thumb); } var goal = at0 + new Vector2((float)wx, (float)wz) * STICK; thumb = Vector2.MoveTowards(thumb, goal, who == "poor" ? 9 : 18); Thumb(Bridge.Ev.Move, thumb); return true;
        }
        /// <summary>`check=Turning`: the change of chapter: how long, that touches in it do nothing, what a thumb left on the glass does afterwards, the score that goes on, a pause in the middle, a new run after a fall in chapter 3.</summary>
        public void Turning(System.Action<string> log)
        {
            autoplay = false; from = 0; chapter = 1; seedOverride = 5; float y = Hud.H * .8f; void F(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); }
            void Finish() { for (int i = 0; i < 40000 && turnT <= 0 && !Over; i++) { foreach (var f in R.foes) f.hp = System.Math.Min(f.hp, 1); R.hero.hp = R.hero.maxHp; if (R.state == ArrowRules.State.Pick) { if (pickT > .2f) Choose(0); } else if (R.state == ArrowRules.State.Door) { R.hero.x = 0; R.hero.z = ArrowRules.TOP + .1; } F(1); } }
            string Now() => $"chapter {R.ci + 1} room {R.room} {R.state}, score {Score}, health {R.hero.hp:0}/{R.hero.maxHp:0}, skills {string.Join("", R.skills)}, hero ({R.hero.x:0.00}, {R.hero.z:0.00}), stick {stick}, walking {walking}, turn {turnT:0.00}";
            Restart(false); Finish(); log("TURNING starts: " + Now()); int n = 0; Thumb(Bridge.Ev.Down, 206, y); while (turnT > 0) { n++; if (n == 20) Thumb(Bridge.Ev.Move, 300, y); if (n == 40) Thumb(Bridge.Ev.Up, 300, y); if (n == 60) Tap(new Vector2(100, 300)); if (n == 80) Tap(CardRect(1).center); F(1); } log($"TURNING took {n / 60f:0.00} s with a drag and two taps in it: " + Now()); F(80); log("TURNING 1.3 s later: " + Now());
            Finish(); F(30); Send(Bridge.Ev.Pause, 0, 0); F(60); log("TURNING paused in the middle: " + Now()); Send(Bridge.Ev.Resume, 0, 0); F(10); Thumb(Bridge.Ev.Down, 206, y); while (turnT > 0) F(1); F(60); log("TURNING thumb down since the pause, not moved: " + Now()); Thumb(Bridge.Ev.Move, 150, y); F(20); log("TURNING moved left: " + Now()); Thumb(Bridge.Ev.Up, 150, y); F(2);
            int s = Score; R.hero.inv = 0; R.hero.hp = .5; for (int i = 0; i < 6000 && !Over; i++) { R.hero.hp = System.Math.Min(R.hero.hp, .5); if (R.foes.Count > 0) { R.hero.x = R.foes[0].x; R.hero.z = R.foes[0].z; } F(1); } log($"TURNING fell in chapter 3 ({Over}, {how}), score {s} -> {Score}"); F(200); Restart(false); F(2); log("TURNING a new run: " + Now()); Finish(); while (turnT > 0) F(1); Finish(); while (turnT > 0) F(1); Finish(); log($"TURNING all three won: over {Over}, {how}, score {Score}"); seedOverride = 0;
        }
        /// <summary>`check=Again`: every number of a new run after a fall in chapter 3, a run left while the cloth is rolled, a whole run won and the preview, against the first run's; and what ten whole runs do to the memory.</summary>
        public void Again(System.Action<string> log)
        {
            autoplay = false; from = 0; chapter = 1; System.Collections.Generic.Dictionary<string, string> New() { Bridge.queue.Clear(); seedOverride = 6; Random.InitState(5); Restart(false); return (System.Collections.Generic.Dictionary<string, string>)System.Type.GetType("Sap.Fresh, Sap.Harness").GetMethod("State").Invoke(null, new object[] { this }); }
            void Go(System.Func<bool> until, bool die) { for (int i = 0; i < 60000 && !Over && !until(); i++) { if (die && R.ci == 2 && R.room > 1) { if (R.foes.Count > 0 && R.state == ArrowRules.State.Fight) { R.hero.hp = System.Math.Min(R.hero.hp, .5); R.hero.x = R.foes[0].x; R.hero.z = R.foes[0].z; } } else { R.hero.hp = R.hero.maxHp; foreach (var f in R.foes) f.hp = System.Math.Min(f.hp, 1); } if (R.state == ArrowRules.State.Pick) { if (pickT > .1f) Choose(0); } else if (R.state == ArrowRules.State.Door) { R.hero.x = 0; R.hero.z = ArrowRules.TOP + .1; } Sim(1 / 60f); } }
            var first = New(); void Same(string after) { var now = New(); string s = ""; int n = 0; foreach (var k in first.Keys) if (!now.TryGetValue(k, out var v) || v != first[k]) { if (n++ < 6) s += $" {k} {(now.TryGetValue(k, out v) ? v : "-")}/{first[k]}"; } foreach (var k in now.Keys) if (!first.ContainsKey(k)) n++; log($"AGAIN after {after}: {n} of {first.Count} numbers differ{s}"); }
            Go(() => false, true); string h = how; Same("a run that " + h); Go(() => turnT > 1.2f, false); Same("a run left while the cloth goes up"); Go(() => R.ci == 1 && turnT is > 0 and < .5f, false); Same("a run left while the next comes down"); Go(() => R.ci == 2 && turnT is > 0 and < .5f, false); Same("one left before chapter 3"); Go(() => false, false); h = how; for (int i = 0; i < 200; i++) Sim(1 / 60f); Same("a run " + h); Restart(true); for (int i = 0; i < 60 * 200; i++) Sim(1 / 60f); Same("200 s of preview");
            long Mem() { System.GC.Collect(); System.GC.WaitForPendingFinalizers(); System.GC.Collect(); return System.GC.GetTotalMemory(true) / 1024; } long m0 = Mem(); int things = Resources.FindObjectsOfTypeAll<Object>().Length; string all = ""; for (int q = 0; q < 10; q++) { New(); Go(() => false, false); for (int i = 0; i < 140; i++) Sim(1 / 60f); if (q % 3 == 0) all += $" {Mem() - m0:+0;-0;0} KB"; } log($"AGAIN memory after whole runs 1, 4, 7, 10 against before:{all}; Unity objects {things} -> {Resources.FindObjectsOfTypeAll<Object>().Length}"); seedOverride = 0;
        }
        /// <summary>`check=Stuck`: who stands where when a room takes longer than a minute.</summary>
        public void Stuck(System.Action<string> log)
        {
            autoplay = false; from = 0; chapter = 1; foreach (var who in new[] { "good", "tapper", "human" }) for (int run = 0; run < 3; run++)
            {
                Restart(false); Plays(who, run, -1); int room = -1; float since = 0, t = 0; int shots = 0; while (t < 300 && !Over) { Plays(who, run, t); Sim(1 / 60f); t += 1 / 60f; if (level != room || turnT > 0) { room = level; since = t; shots = R.shots; } if (t - since > 60) break; } if (Over || t >= 300) { log($"STUCK {who} {run}: no, {how} after {t:0} s"); continue; }
                string Box() { string o = ""; foreach (var b in R.boxes) o += $" [{b.x:0.0},{b.z:0.0} {b.hx:0.0}x{b.hz:0.0}{(b.low ? " pool" : "")}]"; return o; } for (int k = 0; k < 4; k++) { string s = ""; foreach (var f in R.foes) s += $" {f.kind}({f.x:0.00},{f.z:0.00}) {f.mode} hp {f.hp:0} seen {R.Clear(R.hero.x, R.hero.z, f.x, f.z, .12)}"; log($"STUCK {who} {run}: chapter {R.ci + 1} room {R.room} {R.state} after {t - since:0.0} s, {R.shots - shots} shots, hero ({R.hero.x:0.00},{R.hero.z:0.00}) hp {R.hero.hp:0} moving {R.hero.moving};{s};{(k == 0 ? Box() : "")}"); for (int i = 0; i < 40; i++) { Plays(who, run, t); Sim(1 / 60f); t += 1 / 60f; } }
            }
        }
        /// <summary>`check=Hands`: which way the thumb walks him, the short tap, two thumbs, a pause before the first touch and while walking, the cards.</summary>
        public void Hands(System.Action<string> log)
        {
            autoplay = false; from = 0; seedOverride = 5; void F(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } string Go(int n) { double x = R.hero.x, z = R.hero.z; F(n); return $"({R.hero.x - x:0.00}, {R.hero.z - z:0.00})"; } float y = Hud.H * .8f;
            Restart(false); F(60); Thumb(Bridge.Ev.Down, 206, y); Thumb(Bridge.Ev.Move, 206, y - 60); log($"HANDS up {Go(20)}"); Thumb(Bridge.Ev.Move, 270, y - 60); log($"HANDS then right {Go(20)}"); Thumb(Bridge.Ev.Up, 270, y - 60); F(2); log($"HANDS let go {Go(20)}");
            Restart(false); F(60); var spot = new Vector2((float)R.hero.x - 1.5f, -(float)R.hero.z + 1.5f); Tap(Seen(spot)); F(80); log($"HANDS tap at ({spot.x:0.00}, {-spot.y:0.00}): stands at ({R.hero.x:0.00}, {R.hero.z:0.00})"); Restart(false); F(60); Thumb(Bridge.Ev.Down, 206, y); F(30); Thumb(Bridge.Ev.Up, 206, y); log($"HANDS a long press, not moved {Go(40)}");
            Restart(false); F(60); Thumb(Bridge.Ev.Down, 300, y); Thumb(Bridge.Ev.Move, 300, y - 40); F(5); Thumb(Bridge.Ev.Down2, 100, y); log($"HANDS second thumb lands while walking up {Go(10)}"); Thumb(Bridge.Ev.Up, 300, y - 40); log($"HANDS first lifted {Go(10)}"); Thumb(Bridge.Ev.Move2, 60, y); log($"HANDS second slides left {Go(20)}"); Thumb(Bridge.Ev.Up2, 60, y); F(2); log($"HANDS both up {Go(20)}, stick {stick}");
            Restart(false); F(30); Send(Bridge.Ev.Pause, 0, 0); F(2); Send(Bridge.Ev.Resume, 0, 0); F(20); Thumb(Bridge.Ev.Down, 206, y); Thumb(Bridge.Ev.Move, 150, y); log($"HANDS paused before the first touch, then left {Go(20)}"); Send(Bridge.Ev.Pause, 0, 0); F(2); double ox = R.hero.x; F(30); Send(Bridge.Ev.Resume, 0, 0); F(30); log($"HANDS paused while walking: moved {R.hero.x - ox:0.00}, stick {stick}"); Thumb(Bridge.Ev.Down, 206, y); Thumb(Bridge.Ev.Move, 260, y); log($"HANDS then right {Go(30)}"); Thumb(Bridge.Ev.Up, 260, y); F(1);
            for (int c = 0; c < 3; c++) { Restart(false); for (int i = 0; i < 6000 && R.state != ArrowRules.State.Pick; i++) { foreach (var f in R.foes) f.hp = System.Math.Min(f.hp, 1); R.hero.hp = R.hero.maxHp; F(1); } F(30); var k = R.choices[c]; int had = R.skills[(int)k]; var m = CardRect(c); Thumb(Bridge.Ev.Down, m.center); F(2); Thumb(Bridge.Ev.Move, new Vector2(m.center.x, m.yMax + 60)); F(2); Thumb(Bridge.Ev.Up, new Vector2(m.center.x, m.yMax + 60)); F(2); bool slid = R.state == ArrowRules.State.Pick; Tap(m.center); F(2); log($"HANDS card {c}: slid off keeps the choice {slid}, tapped takes {k}: {had} -> {R.skills[(int)k]}, state {R.state}"); }
            void ToCards() { Restart(false); for (int i = 0; i < 6000 && R.state != ArrowRules.State.Cleared; i++) { foreach (var f in R.foes) f.hp = System.Math.Min(f.hp, 1); R.hero.hp = R.hero.maxHp; F(1); } }
            { ToCards(); Thumb(Bridge.Ev.Down, 206, y); Thumb(Bridge.Ev.Move, 206, y - 50); for (int i = 0; i < 300 && R.state != ArrowRules.State.Pick; i++) F(1); F(20); Thumb(Bridge.Ev.Move, 206, y - 56); F(5); Thumb(Bridge.Ev.Up, 206, y - 56); F(5); Tap(CardRect(0).center); F(2); var s = R.state; log($"HANDS a drag held when the cards come, lifted, card 1 tapped: state {s}, stick {stick}, then he walks {Go(120)}"); }
            { ToCards(); Thumb(Bridge.Ev.Down, 100, y); Thumb(Bridge.Ev.Move, 100, y - 50); for (int i = 0; i < 300 && R.state != ArrowRules.State.Pick; i++) F(1); F(20); var m = CardRect(1).center; Thumb(Bridge.Ev.Down2, m.x, m.y); F(2); Thumb(Bridge.Ev.Up2, m.x, m.y); F(2); var s = R.state; log($"HANDS the first thumb rests, the second taps card 2: state {s}, then he walks {Go(60)}"); Thumb(Bridge.Ev.Up, 100, y - 50); F(2); Thumb(Bridge.Ev.Down, 206, y); Thumb(Bridge.Ev.Move, 206, y + 60); log($"HANDS then a new drag down: he walks {Go(20)}"); Thumb(Bridge.Ev.Up, 206, y + 60); F(2); }
            { ToCards(); for (int i = 0; i < 300 && R.state != ArrowRules.State.Pick; i++) F(1); F(30); Send(Bridge.Ev.Pause, 0, 0); F(2); Send(Bridge.Ev.Resume, 0, 0); F(5); bool wait = Hud.quiet; Tap(CardRect(2).center); F(2); log($"HANDS paused while the cards hang: waits for a touch {wait}, the first tap on card 3 gives state {R.state}"); } seedOverride = 0;
        }
    }
}
#endif
