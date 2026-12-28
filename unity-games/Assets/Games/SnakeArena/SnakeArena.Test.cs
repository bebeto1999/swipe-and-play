#if UNITY_EDITOR
using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: hands that play through real touch events, `check=Aim` and `check=Dash`.</summary>
    public sealed partial class SnakeArena
    {
        float next; bool on, second; System.Random hand; double hx;
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "novice" or "hasty" or "idle")) return false; if (t < 0) { next = .4f; on = second = false; hand = new System.Random(run * 7 + 1); return true; } if (who == "idle" || R.over || (next -= 1 / 60f) > 0) return true;
            var (re, sk, er) = who switch { "learned" => (.1f, 1.0, .05), "novice" => (.35f, .25, .35), _ => (.3f, 0.0, .2) }; next = re * (.7f + .6f * (float)hand.NextDouble()); var m = R.me; bool go; if (who == "hasty") { double top = -1; foreach (var o in R.orbs) { if (!o.on) continue; double dx = o.x - m.x, dy = o.y - m.y, d = System.Math.Sqrt(dx * dx + dy * dy); if (d < 9 && o.v / (d + 1) > top) { top = o.v / (d + 1); hx = System.Math.Atan2(dy, dx); } } if (System.Math.Sqrt(m.x * m.x + m.y * m.y) > R.Rim - 3) hx = System.Math.Atan2(-m.y, -m.x); go = m.mass > 16; }
            else { var d = R.Steer(m, sk); hx = d.ang; go = who == "learned" && (d.boost || R.free > .5); } hx += (hand.NextDouble() + hand.NextDouble() - 1) * er; var p = new Vector2(206 + 120 * Mathf.Cos((float)hx), Hud.H / 2 - 120 * Mathf.Sin((float)hx)); if (on) Thumb(Bridge.Ev.Move, p); else { Thumb(Bridge.Ev.Down, p); on = true; }
            if (go != second) { second = go; Thumb(go ? Bridge.Ev.Down2 : Bridge.Ev.Up2, 356, Hud.H - 96); } return true;
        }
        /// <summary>`check=Shows`: which runs are worth a look? The preview is played for 20 s with every number: no crash, a rival put out early, a long snake.</summary>
        public void Shows(System.Action<string> log) { int was = show; var all = new List<(double s, string l)>(); for (show = 1; show <= 60; show++) { Restart(true); float a = R.Length; int k0 = R.kills, sk = R.skins; float first = 99, safe = 99; for (int i = 0; i < 1200; i++) { Sim(1 / 60f); if (R.kills > k0 && first > 90) first = i / 60f; if (R.skins < sk || R.over) { safe = i / 60f; break; } if (R.kills < k0) { safe = i / 60f; break; } } all.Add((Mathf.Min(safe, 20) * 10 - Mathf.Min(first, 20) * 6 + (R.kills - k0) * 25 + Mathf.Min(300, a) * .2f, $"{show}: from {a:0}, first rival out after {first:0.0} s, {R.kills - k0} in all, safe for {safe:0.0} s, {R.Length:0} at the end")); } show = was; all.Sort((x, y) => y.s.CompareTo(x.s)); for (int i = 0; i < 6; i++) log("SHOW " + all[i].l); }
        static float Off(double a, double b) => Mathf.Abs((float)System.Math.IEEERemainder(a - b, System.Math.PI * 2)) * Mathf.Rad2Deg;
        /// <summary>`check=Aim`: a touch anywhere: does the snake turn there? Then the thumb goes round in a circle, near and far from the middle, low and high: how far is the heading from the way the thumb points?</summary>
        public void Aim(System.Action<string> log)
        {
            autoplay = false; float land = 0; for (int i = 0; i < 24; i++) { Restart(false); float a = i * Mathf.PI / 12; Thumb(Bridge.Ev.Down, 206 + 90 * Mathf.Cos(a), Hud.H / 2 - 90 * Mathf.Sin(a)); Sim(1 / 60f); land = Mathf.Max(land, Off(want, a)); Thumb(Bridge.Ev.Up, 206, 300); Sim(1 / 60f); }
            string line = ""; foreach (var (x, y, r, n) in new[] { (206f, Hud.H / 2, 60f, "round the snake, near"), (206f, Hud.H / 2, 120f, "round the snake, far"), (206f, Hud.H - 170, 45f, "low on the glass, as a stick") }) { Restart(false); R.me.ang = 0; float worst = 0, sum = 0; int c = 0; Thumb(Bridge.Ev.Down, x + r, y); Sim(1 / 60f); for (int k = 1; k < 240; k++) { float a = k * Mathf.PI / 60; Thumb(Bridge.Ev.Move, x + r * Mathf.Cos(a), y - r * Mathf.Sin(a)); Sim(1 / 60f); if (R.over) break; if (k < 60) continue; float o = Off(want, a); worst = Mathf.Max(worst, o); sum += o; c++; } line += $"; {n}: {sum / Mathf.Max(1, c):0} on average, {worst:0} at most"; Thumb(Bridge.Ev.Up, x, y); Sim(1 / 60f); }
            log($"AIM {Hud.H:0} high: a landing turns the snake there within {land:0} degrees{line}");
        }
        /// <summary>`check=Dash`: pad, second finger, tap twice and hold: does each dash, and does it stop? Then a change of thumbs without a gap.</summary>
        public void Dash(System.Action<string> log)
        {
            autoplay = false; void New() { Restart(false); Thumb(Bridge.Ev.Down, 206, Hud.H / 2 - 100); Sim(1 / 60f); R.me.mass = 60; } string s = ""; void Say(string n, bool ok) => s += $" {n} {(ok ? "ok" : "WRONG")};"; void Run(int k) { for (int i = 0; i < k; i++) Sim(1 / 60f); }
            New(); Thumb(Bridge.Ev.Down2, 356, Hud.H - 96); Run(6); bool a = R.me.fast; Thumb(Bridge.Ev.Up2, 356, Hud.H - 96); Run(3); Say("pad", a && !R.me.fast); New(); Thumb(Bridge.Ev.Down2, 100, Hud.H - 300); Run(6); a = R.me.fast; Thumb(Bridge.Ev.Up2, 100, Hud.H - 300); Run(3); Say("second finger", a && !R.me.fast);
            New(); Thumb(Bridge.Ev.Up, 206, Hud.H / 2 - 100); Run(6); Thumb(Bridge.Ev.Down, 206, Hud.H / 2 - 90); Run(6); a = R.me.fast; Thumb(Bridge.Ev.Up, 206, 300); Run(3); Say("tap twice", a && !R.me.fast); New(); Run(60); Thumb(Bridge.Ev.Up, 206, 300); Run(6); Thumb(Bridge.Ev.Down, 206, Hud.H / 2 - 90); Run(6); Say("lifted after steering and set down is no dash", !R.me.fast); New(); Thumb(Bridge.Ev.Up, 206, 300); Run(6); Thumb(Bridge.Ev.Down, 60, Hud.H / 2 + 60); Run(6); Say("a tap elsewhere is no dash", !R.me.fast); New(); Thumb(Bridge.Ev.Up, 206, 300); Run(40); Thumb(Bridge.Ev.Down, 356, Hud.H - 96); Run(3); a = dash; Thumb(Bridge.Ev.Move, 326, Hud.H - 96); Run(3); Say("a thumb that slides off the pad steers", a && !dash && Off(want, Mathf.PI) < 5); Thumb(Bridge.Ev.Up, 206, 300);
            Restart(false); Run(1800); Say($"30 s without a touch: {Score} points", Score == 10); bool grown = false; foreach (var q in R.snakes) grown |= q.bot && q.mass > 24; Say("nobody grows", !grown); int food = 0; foreach (var o in R.orbs) if (o.on && R.t + endT - o.born > .3) food++; Say("the food is there", food >= 150); Thumb(Bridge.Ev.Down, 356, Hud.H - 96); Run(4); Say("a first touch in the corner steers", !dash && !R.waiting); Thumb(Bridge.Ev.Up, 206, 300);
            foreach (bool rests in new[] { false, true }) { var lives = new List<float>(); for (int k = 0; k < 24; k++) { seedOverride = 900 + k; Restart(false); Thumb(Bridge.Ev.Down, 206 + 90 * Mathf.Cos(k), Hud.H / 2 - 90 * Mathf.Sin(k)); Sim(1 / 60f); if (!rests) Thumb(Bridge.Ev.Up, 206, 300); int i = 0; while (R.skins > 0 && !R.over && i++ < 1200) Sim(1 / 60f); if (R.over || R.skins > 0) { if (rests) Thumb(Bridge.Ev.Up, 206, 300); continue; } double at = R.t; i = 0; while (!R.over && i++ < 1200) Sim(1 / 60f); lives.Add((float)(R.t - at)); if (rests) { Thumb(Bridge.Ev.Up, 206, 300); Sim(1 / 60f); } } lives.Sort(); s += $" second life {(rests ? "with a resting thumb" : "without a touch")}: {lives[lives.Count / 10]:0.0} / {lives[lives.Count / 2]:0.0} / {lives[lives.Count * 9 / 10]:0.0} s of {lives.Count};"; } seedOverride = 0;
            New(); Thumb(Bridge.Ev.Up, 206, 300); Run(40); Thumb(Bridge.Ev.Down, 206, 300); Run(6); Say("a slow second touch is no dash", !R.me.fast);
            New(); Thumb(Bridge.Ev.Down2, 120, 500); Run(3); Thumb(Bridge.Ev.Up, 206, 300); Run(3); Thumb(Bridge.Ev.Move2, 60, 500); Run(3); Say("the other thumb steers on", Off(want, Mathf.PI) < 12 && !dash); log("DASH" + s);
        }
    }
}
#endif
