#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that steer with a real thumb on the glass, as well as people do; and `check=Thumb`: does the painter go where the thumb means?</summary>
    public sealed partial class PaintGrab
    {
        System.Random hand; float next, wait; bool down; Vector2 mid; double aim;
        void Turn(double a) { var o = new Vector2(Mathf.Cos((float)a), -Mathf.Sin((float)a) * Mathf.Sin(TILT * Mathf.Deg2Rad)) * STICK; if (!down) { mid = new Vector2(230, Hud.H * .80f); down = true; Thumb(Bridge.Ev.Down, mid); mid -= new Vector2(Mathf.Cos((float)R.me.ang), -Mathf.Sin((float)R.me.ang) * Mathf.Sin(TILT * Mathf.Deg2Rad)) * (STICK * .5f); } Thumb(Bridge.Ev.Move, mid + o); }
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "hasty" or "random" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); next = 0; wait = .7f; down = false; return true; } if (who == "idle" || R.over || (wait -= 1 / 60f) > 0) return true; if (!R.me.alive) { /* every other run the thumb stays on the glass through a cut, as most people's does */ if (down && run % 2 == 0) { Thumb(Bridge.Ev.Up, mid); down = false; } return true; }
            R.care = who == "learned" ? 6 : who == "human" ? 5 : who == "novice" ? 3 : 2; double w = R.Painter(who switch { "learned" => 1, "human" => .95, "novice" => .7, _ => 1.5 }, who != "novice"); if (R.t < next) return true; next = (float)R.t + (who switch { "learned" => .1f, "human" => .18f, "novice" => .35f, "hasty" => .25f, _ => .6f }) * (.6f + .8f * (float)hand.NextDouble()); aim = who == "random" ? hand.NextDouble() * 6.28 : w + (hand.NextDouble() - .5) * (who switch { "learned" => .1, "human" => .3, "novice" => .8, _ => .5 }); Turn(aim); return true;
        }
        void Thumb(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } double Off(double a) => System.Math.Abs(Mathf.DeltaAngle((float)(a * 57.29578), (float)(R.me.want * 57.29578)));
            Restart(false); Go(300); Ok("waits for the first touch", !began && R.t == 0); float worst = 0; for (int i = 0; i < 16; i++) { Restart(false); down = false; double a = i * System.Math.PI / 8; Turn(a); Go(2); worst = Mathf.Max(worst, (float)Off(a)); } Ok($"the stick (off by {worst:0.0} degrees at most)", worst < 3);
            worst = 0; for (int i = 0; i < 12; i++) { Restart(false); Go(1); double a = i * System.Math.PI / 6; var to_ = Seen(new Vector3((float)(R.me.x + 5 * System.Math.Cos(a)), 0, (float)(R.me.y + 5 * System.Math.Sin(a)))); if (Hud.H - to_.y < Hud.H * LOW) continue; Thumb(Bridge.Ev.Down, to_); Go(2); worst = Mathf.Max(worst, (float)Off(a)); Thumb(Bridge.Ev.Up, to_); Go(2); } Ok($"a tap on a place (off by {worst:0.0})", worst < 8);
            Restart(false); down = false; Turn(0); Go(5); Thumb(Bridge.Ev.Down2, new Vector2(80, Hud.H * .8f)); Go(2); Thumb(Bridge.Ev.Up, mid); Go(2); Thumb(Bridge.Ev.Move2, new Vector2(80, Hud.H * .8f - 90)); Go(2); Ok("a change of thumbs steers on", Off(System.Math.PI / 2) < 45); Thumb(Bridge.Ev.Up2, new Vector2(80, Hud.H * .7f)); Go(20); Ok("goes straight on without a thumb", R.me.alive && began);
            Restart(false); down = false; Turn(0); Go(30); double t = R.t; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); Ok("a pause stands still", R.t - t < .05); Thumb(Bridge.Ev.Down, new Vector2(230, Hud.H * .8f)); Go(3); Ok("a touch goes on", R.t > t); log($"THUMB {Hud.H:0} high:{s}");
        }
        public void Steer(System.Action<string> log) => Thumb(log);
        /// <summary>`check=Cut`: does the thumb still steer after a lost brush, and does a short tap low on the glass mean its place?</summary>
        public void Cut(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } double Off(double a) => System.Math.Abs(Mathf.DeltaAngle((float)(a * 57.29578), (float)(R.me.want * 57.29578)));
            // straight on into the wall and round into one's own line is the surest way to lose a brush
            bool Lose() { int l = R.lives; for (int i = 0; i < 900 && R.lives == l; i++) { Turn(R.me.isOut && R.me.trail.Count > 6 ? R.me.ang + 1.2 : System.Math.PI / 2); Go(1); } return R.lives < l; }
            float worst = 0; int lost = 0; for (int i = 0; i < 8; i++) { Restart(false); down = false; if (!Lose()) continue; lost++; double a = i * System.Math.PI / 4; Turn(a); while (!R.me.alive) Go(1); Go(1); worst = Mathf.Max(worst, (float)Off(a)); } Ok($"set to a side while the tin is gone, in {lost} of 8 runs (off by {worst:0.0})", lost > 5 && worst < 3);
            worst = 0; lost = 0; for (int i = 0; i < 8; i++) { Restart(false); down = false; if (!Lose()) continue; lost++; while (!R.me.alive) Go(1); Go(6); double a = i * System.Math.PI / 4; Turn(a); Go(2); worst = Mathf.Max(worst, (float)Off(a)); } Ok($"the thumb never lifted steers on, in {lost} (off by {worst:0.0})", lost > 5 && worst < 3);
            Restart(false); down = false; bool cut = Lose(); Thumb(Bridge.Ev.Up, mid); down = false; Go(5); var low = new Vector2(230, Hud.H * .8f); Thumb(Bridge.Ev.Down, low); while (!R.me.alive) Go(1); Go(3); Ok("set down meanwhile and not moved: straight on", cut && System.Math.Abs(Mathf.DeltaAngle((float)R.me.want * 57.3f, (float)R.me.ang * 57.3f)) < 2); Thumb(Bridge.Ev.Move, low + new Vector2(60, 0)); Go(2); Ok("and a slide turns", Off(0) < 25);
            foreach (var (n, x, y) in new[] { ("below", 206f, .86f), ("low on the left", 60f, .80f), ("low on the right", 350f, .80f) }) { Restart(false); Go(1); var p = new Vector2(x, Hud.H * y); var me = Seen(new Vector3((float)R.me.x, 0, (float)R.me.y)); double a = System.Math.Atan2((me.y - p.y) / Mathf.Sin(TILT * Mathf.Deg2Rad), p.x - me.x); Thumb(Bridge.Ev.Down, p); Go(4); Thumb(Bridge.Ev.Up, p); Go(2); Ok($"a tap {n} (off by {Off(a):0.0})", Off(a) < 12); }
            Restart(false); Go(1); Thumb(Bridge.Ev.Down, low); Go(40); Thumb(Bridge.Ev.Up, low); Go(2); Ok("a thumb that only rested turns nothing", Off(System.Math.PI / 2) < 1); log($"CUT {Hud.H:0} high:{s}");
        }
        /// <summary>`check=Paid`: is every cell of a loop paid, and none twice? Counted from outside.</summary>
        public void Paid(System.Action<string> log)
        {
            foreach (var (who, care, legs) in new[] { ("learned", 6.0, 1.0), ("human", 5.0, .95), ("novice", 3.0, .7) })
            {
                int loops = 0, wrong = 0, most_ = 0; for (int run = 0; run < 60; run++)
                {
                    var r = PaintRules.Open(run * 77 + 5); r.care = care; float think_ = 0; var was = new bool[PaintRules.N * PaintRules.N]; void Mine(bool[] m) { for (int i = 0; i < m.Length; i++) m[i] = r.cells[i] == 1; foreach (var u in r.units) if (u != r.me) foreach (var b in u.trail) if (b.prev == 1 && r.At(b.c, b.r) == u.id + 8) m[b.r * PaintRules.N + b.c] = true; }
                    var before = new bool[was.Length]; while (!r.over) { if ((think_ -= 1 / 60f) <= 0) { think_ = .1f; r.me.want = r.Painter(legs, who != "novice"); } Mine(before); r.events.Clear(); r.Step(1 / 60.0); double got = 0; bool any = false; foreach (var e in r.events) if (e.e == PaintRules.Ev.Claim && e.who == 1) { got += e.gain * PaintRules.N * PaintRules.N / 100; any = true; } if (!any) continue; Mine(was); int n = 0; for (int i = 0; i < was.Length; i++) if (was[i] && !before[i]) n++; loops++; int off = Mathf.Abs(n - (int)System.Math.Round(got)); if (off > 0) { wrong++; log($"  run {run} at {r.t:0.0}: new {n}, paid {got:0}: {string.Join(" ", r.events.ConvertAll(e => e.e + ":" + e.who + "/" + e.by + "=" + (e.gain * 23.04).ToString("0")))}"); } most_ = Mathf.Max(most_, off); }
                }
                log($"PAID {who}: {loops} loops, {wrong} paid wrongly, by {most_} cells at most");
            }
        }
    }
}
#endif
