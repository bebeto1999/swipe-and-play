using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// A pop-up book of eight pages. On every page a hungry animal wants a burger, drawn on its card from the bottom up. A paper strip carries things past above the burger; a tap lets go of the one that hangs nearest.
    /// It must be the one that is wanted next, and it must land on the others: the burger sways, more so the taller and the more crooked it is. Three plates: a wrong thing, a miss or a lost patience breaks one.
    /// </summary>
    public sealed partial class BurgerStack : Game
    {
        enum Food { Patty, Cheese, Salad, Tomato, Onion, Egg, Pickle, Bun } enum Phase { Rise, Play, Eat, Turn }
        sealed class Hook { public float x, kick; public Food what; public bool empty; } struct Layer { public Food what; public float off, squash; } struct Loose { public Food what; public Vector2 p, v; public float rot, spin; }
        const int PAGES = 8; const float S = 3.35f, ROOM = 1.15f, FINE = .24f, FALL = 42, STEP = 1 / 240f, SIT = -.35f, TRAVEL = .95f;
        static readonly int[] COUNT = { 2, 3, 4, 4, 5, 6, 6, 7 }; static readonly float[] TALLNESS = { .52f, .22f, .36f, .40f, .30f, .40f, .34f, 1.0f };
        static float Pace(int q) => Mathf.Lerp(2.25f, 5.1f, q / 7f); static float Patience(int q, int n) => 5 + n * Mathf.Lerp(4.2f, 2.3f, q / 7f);
        readonly List<Hook> hooks = new(); readonly List<Layer> stack = new(); readonly List<Loose> loose = new(); readonly List<Food> order = new();
        Phase phase; float phaseT, sway, time, timeAll, acc, lone, fallY, fallV, fallX, wait; bool falling, over, all, grumbled; Food fall; int page, level, dir, plates, streak, best, fine, served, drops; string how = "";
        public static float from;
        public override string Hand => "tap"; protected override bool DragMode => false; protected override float OverDelay => 1.9f;
        float Extra => (10 * Hud.H / 412 - 14.7f) / 2; float Table => -4.7f - Extra * .28f; float Rail => 3.9f + Extra * .35f; Food Wanted => order[Mathf.Min(stack.Count, order.Count - 1)];

        protected override void Begin()
        {
            page = level = preview ? 3 : Mathf.Clamp((int)from - 1, 0, PAGES - 1); plates = 3; streak = best = fine = served = drops = 0; over = all = false; how = ""; acc = lone = sway = fallX = fallY = fallV = 0; fall = Food.Patty; tapped = false; loose.Clear(); LookBegin(); Open(); if (preview) phaseT = .3f;
        }
        void Open()
        {
            phase = Phase.Rise; phaseT = 0; stack.Clear(); hooks.Clear(); order.Clear(); falling = false; dir = page % 2 == 0 ? 1 : -1; int n = COUNT[page], kinds = Mathf.Min(7, 2 + page); Food last = Food.Bun; for (int i = 0; i < n; i++) { Food f; int guard = 0; do f = i == 0 && page < 5 ? Food.Patty : (Food)rng.I(kinds); while (f == last && guard++ < 9); order.Add(f); last = f; } order.Add(Food.Bun);
            timeAll = time = Patience(page, order.Count); wait = 0; float x = -dir * 4.4f; for (int i = 0; i < 3; i++) { Hang(x); x -= dir * S; } NewPage();
        }
        /// <summary>What comes next on the strip: every second or third thing is one that will be wanted when it is there.</summary>
        void Hang(float x)
        {
            int soon = stack.Count + (falling ? 1 : 0), ahead = 0; foreach (var h in hooks) if (!h.empty && soon + ahead < order.Count && h.what == order[soon + ahead] && h.x * dir < SIT * dir + .6f) ahead++; Food next = order[Mathf.Min(order.Count - 1, soon + ahead)]; Food w; wait++; if (wait >= 2 || rng.F() < .5f) { w = next; wait = 0; } else { int kinds = Mathf.Min(7, 2 + page); int guard = 0; do w = (Food)rng.I(kinds); while (w == next && guard++ < 6); if (w == next) w = next == Food.Bun ? Food.Patty : Food.Bun; } hooks.Add(new Hook { x = x, what = w });
        }

        // ------------------------------------------------------------------ the burger
        float Lean { get { float a = 0, x = 0; foreach (var l in stack) { x += l.off; a += x; } return stack.Count == 0 ? 0 : a / stack.Count; } }
        /// <summary>Never so wide that the top moves further than TRAVEL while a layer falls: what hangs right over the burger when it is let go always lands on it.</summary>
        float Swing { get { float fallT = Mathf.Sqrt(2 * Mathf.Max(.5f, Rail - 1.25f - Y(stack.Count)) / FALL), most = TRAVEL / (2 * Mathf.Sin(Mathf.Min(1.5f, (1.9f + .10f * page) * fallT / 2))); return Mathf.Min(most, (.035f + .017f * page) * stack.Count + .38f * Mathf.Abs(Lean)) * Mathf.Sin(sway); } }
        /// <summary>Where layer i is now; i = Count: where the next one ought to land.</summary>
        float X(int i) { float x = SIT; for (int k = 0; k < i && k < stack.Count; k++) x += stack[k].off; return x + Swing * Mathf.Pow(Mathf.Min(1, i / Mathf.Max(3f, stack.Count)), 1.4f); }
        float Y(int i) { float y = Table + .95f; for (int k = 0; k < i && k < stack.Count; k++) y += TALLNESS[(int)stack[k].what]; return y; }
        bool tapped;
        protected override void Step(float dt)
        {
            tapped = false; if (!Bot) foreach (var e in touches) if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) tapped = true; Lively(dt); if (over) { lone += dt; if (preview && lone > 2.6f) Restart(true); if (dt > 0) Scraps(dt); return; } if (dt <= 0) return; if (tapped && phase == Phase.Play && !falling) LetGo();
            acc = Mathf.Min(acc + dt, .1f); while (acc >= STEP) { acc -= STEP; Small(); if (over) return; } Scraps(dt);
        }
        void Scraps(float dt) { for (int i = loose.Count - 1; i >= 0; i--) { var l = loose[i]; l.v.y -= 30 * dt; l.p += l.v * dt; l.rot += l.spin * dt; loose[i] = l; if (l.p.y < -13) loose.RemoveAt(i); } }
        void Small()
        {
            const float h = STEP; phaseT += h; sway += h * (1.9f + .10f * page);
            if (phase == Phase.Rise) { if (phaseT > .75f) { phase = Phase.Play; phaseT = 0; } } else if (phase == Phase.Eat) { if (phaseT > 1.75f) { page++; level = page; if (page >= PAGES) { all = true; AddScore(plates * 250); End("THE END"); return; } phase = Phase.Turn; phaseT = 0; TurnPage(); } return; } else if (phase == Phase.Turn) { if (phaseT > .42f) Open(); return; }
            float pace = Pace(page); foreach (var k in hooks) k.x += dir * pace * h; if (hooks.Count > 0 && hooks[0].x * dir > 7.2f) hooks.RemoveAt(0); if (hooks.Count == 0 || hooks[^1].x * dir > -7.2f + S) Hang((hooks.Count == 0 ? -7.2f * dir : hooks[^1].x) - dir * S);
            if (phase != Phase.Play) return; if (Bot && !falling && BotNow()) LetGo();
            time -= h; if (time < 0 && !falling) { Lose("NO PATIENCE"); if (over) return; }
            if (falling) { fallV += FALL * h; fallY -= fallV * h; float to = Y(stack.Count); if (fallY <= to) Land(to); }
        }
        Hook Near() { Hook n = null; float d = S * .5f, at = X(stack.Count); foreach (var k in hooks) if (!k.empty && Mathf.Abs(k.x - at) < d) { d = Mathf.Abs(k.x - at); n = k; } return n; }
        void LetGo() { var k = Near(); if (k == null) return; k.empty = true; k.kick = 1; falling = true; fall = k.what; fallX = k.x; fallY = Rail - 1.25f; fallV = 0; drops++; Dropped(); }
        void Land(float y)
        {
            falling = false; float off = fallX - X(stack.Count); if (fall != Wanted) { Off(off, y); Lose("NOT THAT!"); return; } if (Mathf.Abs(off) > ROOM) { Off(off, y); Lose("TOO FAR!"); return; }
            bool good = Mathf.Abs(off) < FINE; float rel = off; if (good) { rel = 0; fine++; streak++; best = Mathf.Max(best, streak); for (int i = 0; i < stack.Count; i++) { var l = stack[i]; l.off *= .7f; stack[i] = l; } } else streak = 0; stack.Add(new Layer { what = fall, off = rel, squash = 1 }); int pay = good ? 25 + 5 * Mathf.Min(streak - 1, 9) : Mathf.Abs(off) < .7f ? 15 : 10; AddScore(pay); Landed(good, pay);
            if (stack.Count == order.Count) { served++; int tip = 40 + 20 * order.Count + Mathf.RoundToInt(60 * Mathf.Clamp01(time / timeAll)); AddScore(tip); phase = Phase.Eat; phaseT = 0; if (served % 3 == 0) plates = Mathf.Min(3, plates + 1); Served(tip); }
        }
        void Off(float off, float y) { loose.Add(new Loose { what = fall, p = new Vector2(fallX, y), v = new Vector2(Mathf.Sign(off + .001f) * 5, 9), spin = -Mathf.Sign(off + .001f) * 260 }); }
        /// <summary>One mistake, one plate: patience that ran out while the wrong thing fell is not charged as well.</summary>
        /// <summary>One mistake costs one plate: whatever it was, enough patience is left for the wanted layer to come round and land.</summary>
        void Lose(string why) { plates--; streak = 0; time = Mathf.Max(time, Mathf.Max(timeAll * .32f, 6.5f)); Broke(why); if (plates <= 0) End(why); }
        void End(string why) { how = why; over = true; lone = 0; Lost(); EndRun(); }

        // ------------------------------------------------------------------ the demo, and what a simulated player goes by
        /// <summary>Where the strip's thing nearest the burger will land, seen from where the burger will be then.</summary>
        float Miss(Hook k, float late) { float s = sway, h = Rail - 1.25f - Y(stack.Count), t = Mathf.Sqrt(2 * h / FALL); sway += (t + late) * (1.9f + .10f * page); float x = X(stack.Count); sway = s; return (k.x + dir * Pace(page) * late - x) * dir; }
        bool BotNow() { foreach (var k in hooks) if (!k.empty && k.what == Wanted) { float m = Miss(k, 0); if (m > -.03f && m < .4f) return true; } return false; }
    }
}
