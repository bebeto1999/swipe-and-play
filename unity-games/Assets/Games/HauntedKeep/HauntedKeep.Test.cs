#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: simulated thumbs, and small measurements.</summary>
    public sealed partial class HauntedKeep
    {
        Rng who1; Vector2 thumb; float nextT;
        public override bool Plays(string who, int run, float t)
        {
            if (t < 0) { who1 = new Rng(300 + run); thumb = new Vector2(200, 500); nextT = 0; }
            if (who is "idle" or "circle" or "random" or "bed") { if (t < 0 || who == "idle") return true; if (phase == Phase.Gift) { if (giftT > 1 && t > nextT) { nextT = t + .5f; Thumb(Bridge.Ev.Up, 0, 0); Thumb(Bridge.Ev.Down, CardSeen(run % 2)); on1 = false; } return true; } Vector2 w = who == "bed" ? new Vector2(-Radius - BED - .1f, 0) : who == "circle" ? new Vector2(Mathf.Cos(t * 2.6f), Mathf.Sin(t * 2.6f)) * 2.9f : botGoal; if (who == "random" && t > nextT) { nextT = t + .6f; botGoal = w = new Vector2(who1.R(-W, W), who1.R(-H2, H2)); } Push(w, 26); return true; }
            (float react, float px, float slip, bool care) m = who switch { "good" => (.20f, 15, .15f, true), "human" => (.34f, 10, .35f, true), "novice" => (.50f, 7.5f, .6f, false), "poor" => (.75f, 5.5f, .9f, false), _ => (0, 0, 0, false) }; if (m.px == 0) return false; if (t < 0) return true;
            if (phase == Phase.Gift) { if (giftT > 1.2f && taken < 0) { Thumb(Bridge.Ev.Up, 0, 0); Thumb(Bridge.Ev.Down, CardSeen(m.care ? Better() : run % 2)); Thumb(Bridge.Ev.Up, 0, 0); } return true; }
            float was = botT; var g = Goal(1 / 60f, m.react, m.care); if (botT > was) slipNow = new Vector2(who1.R(-m.slip, m.slip), who1.R(-m.slip, m.slip)); Push(g + slipNow, m.px); return true;
        }
        /// <summary>The middle of a card as it is drawn.</summary>
        Vector2 CardSeen(int i) => Seen(Glass(CardX(i), CardY, 5));
        Vector2 slipNow;
        /// <summary>As a player does it: the thumb goes the way that leads, in the picture, from the light to where it should be.</summary>
        void Push(Vector2 to, float px) { var d = (Seen(At(to)) - Seen(At(aim))).normalized * Mathf.Min(px, (to - aim).magnitude / GAIN); if (d.magnitude < .5f) return; if (!on1) Thumb(Bridge.Ev.Down, thumb.x, thumb.y); thumb += d; Thumb(Bridge.Ev.Move, thumb.x, thumb.y); }
        void Alone(K k, Vector2 at, Vector2 light) { from = 1; seedOverride = 5; Restart(false); while (phase != Phase.Night) Sim(1 / 60f); moved = 99; plan.Clear(); ghosts.Clear(); Come(k); ghosts[0].p = ghosts[0].home = at; plan.Add((999, K.Boo)); lamp = aim = light; }
        /// <summary>`check=Keep`: does the drawn circle tell the truth, can the bed be guarded by a light that stays, and what do touches of every kind do?</summary>
        public void Keep(System.Action<string> log)
        {
            autoplay = false; foreach (float fps in new[] { 30f, 60f, 120f }) { string s = ""; foreach (K k in new[] { K.Boo, K.Bat, K.Suit }) { Alone(k, new Vector2(-3.6f, 0), new Vector2(-2.9f, 0)); float t = 0; while (popped == 0 && hearts == HEARTS && t < 20) { Sim(1 / fps); t += 1 / fps; } s += $" {k} {(popped > 0 ? "melts after" : "gets past at")} {t:0.00} s"; } log($"KEEP at {fps}:{s}"); }
            foreach (float d in new[] { 0f, 1.5f, 2.2f, 2.27f, 2.32f, 2.6f }) { Alone(K.Pump, new Vector2(3.2f, 3.2f), new Vector2(-d, 0)); float t = 0; while (hearts == HEARTS && t < 5) { Sim(1 / 60f); t += 1 / 60f; } log($"KEEP light {d:0.00} from the bed (circles touch at {Radius + BED:0.00}): {(hearts < HEARTS ? $"he wakes after {t:0.00} s" : "he sleeps on")}"); }
            { Alone(K.Pump, new Vector2(3, 2.5f), new Vector2(-3, 0)); float t = 0; while (ghosts.Count > 0 && t < 12) { Sim(1 / 60f); t += 1 / 60f; } log($"KEEP a pumpkin left in the dark goes after {t:0.0} s, hearts {hearts}"); Alone(K.Pump, new Vector2(3, 2.5f), new Vector2(3, 2.5f)); t = 0; while (ghosts.Count > 0 && t < 12) { Sim(1 / 60f); t += 1 / 60f; } log($"KEEP a pumpkin in a light that stays: over after {t:0.0} s, hearts {hearts}, melted {popped}"); }
            string[] name = { "still thumb", "a drag of 60 px", "second thumb 60 px while the first rests", "changing thumbs, 30 px each", "lift and down elsewhere", "cancelled", "60 px towards the top of the glass", "60 px towards the bottom" }; for (int w = 0; w < name.Length; w++) { Alone(K.Boo, new Vector2(3, 3), new Vector2(-2.6f, -2)); var a = aim; Thumb(Bridge.Ev.Down, 200, 500); if (w == 1) for (int i = 1; i <= 6; i++) Thumb(Bridge.Ev.Move, 200 + i * 10, 500); if (w == 2) { Thumb(Bridge.Ev.Down2, 100, 500); Thumb(Bridge.Ev.Move2, 160, 500); } if (w == 3) { Thumb(Bridge.Ev.Move, 230, 500); Thumb(Bridge.Ev.Down2, 100, 500); Thumb(Bridge.Ev.Up, 230, 500); Thumb(Bridge.Ev.Move2, 130, 500); } if (w == 4) { Thumb(Bridge.Ev.Up, 200, 500); Thumb(Bridge.Ev.Down, 60, 200); } if (w == 5) Thumb(Bridge.Ev.Cancel, 200, 500); if (w > 5) Thumb(Bridge.Ev.Move, 200, w == 6 ? 440 : 560); Sim(1 / 60f); log($"KEEP {name[w]}: the light moves {(aim - a).magnitude / GAIN:0} px{(aim.y > a.y + .01f ? " up" : aim.y < a.y - .01f ? " down" : "")}"); }
            foreach (int fingers in new[] { 0, 1, 2 }) { int jump = 0, took = 0, next = 0, held = 0; for (int k = 0; k < 20; k++) { from = 1; seedOverride = 5 + k; Restart(false); while (phase != Phase.Night) Sim(1 / 60f); void Halt() { if (fingers > 0) Thumb(Bridge.Ev.Down, 60, 860); if (fingers > 1) Thumb(Bridge.Ev.Down2, 380, 860); Sim(1 / 60f); Send(Bridge.Ev.Pause, 0, 0); Sim(1 / 60f); Send(Bridge.Ev.Resume, 0, 0); for (int i = 0; i < 10; i++) Sim(1 / 60f); } Halt(); var a = aim; Thumb(Bridge.Ev.Down, 300, 300); Sim(1 / 60f); Sim(1 / 60f); if ((aim - a).magnitude > .01f) jump++; Thumb(Bridge.Ev.Up, 300, 300); plan.Clear(); ghosts.Clear(); Sim(1 / 60f); Thumb(Bridge.Ev.Down, CardSeen(0)); while (phase != Phase.Gift) Sim(1 / 60f); for (int i = 0; i < 40; i++) Sim(1 / 60f); if (taken >= 0) held++; Thumb(Bridge.Ev.Up, 0, 0); Halt(); Thumb(Bridge.Ev.Down, CardSeen(k % 2)); Thumb(Bridge.Ev.Up, CardSeen(k % 2)); for (int i = 0; i < 4; i++) Sim(1 / 60f); if (taken >= 0) took++; Thumb(Bridge.Ev.Down, CardSeen(k % 2)); Sim(1 / 60f); Sim(1 / 60f); if (taken == k % 2) next++; Thumb(Bridge.Ev.Up, 0, 0); } log($"KEEP paused with {fingers} fingers down: the touch that goes on moves the light {jump} times and takes a gift {took} times in 20, the next one takes it {next} times; a thumb still down from the night takes one {held} times"); }
            from = 0; seedOverride = 0;
        }
    }
}
#endif
