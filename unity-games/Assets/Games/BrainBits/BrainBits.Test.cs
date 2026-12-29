#if UNITY_EDITOR
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: thumbs that answer with real touch events; and `check=Touches`: does every touch do what it should?</summary>
    public sealed partial class BrainBits
    {
        System.Random hand; float hAt; int hTest, hSide; bool hOpen; double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414; float Wait(float m) => m * Mathf.Max(.4f, 1 + .35f * (float)G());
        static readonly float[][] OK = { new[] { .98f, .98f, .97f, .97f, .985f }, new[] { .93f, .94f, .92f, .93f, .96f }, new[] { .82f, .87f, .82f, .86f, .9f } }, THINK = { new[] { .85f, .6f, 1.5f, .38f, .42f }, new[] { 1.25f, .85f, 2.4f, .5f, .55f }, new[] { 1.9f, 1.3f, 3.8f, .75f, .8f } };
        int Keys => R.test < 2 ? 2 : R.test == 3 ? R.size * R.size : 4;
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "blind" or "glass" or "two" or "rest" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); hAt = 0; hTest = -1; hSide = 0; hOpen = false; return true; } if (who == "idle" || R.over || R.test > 4) return true;
            if (who == "rest" && t < .02f) Thumb(Bridge.Ev.Down, Key(0)); if (R.test != hTest) { hTest = R.test; hAt = t + (float)BrainRules.OPEN + Wait(who == "novice" ? 1.5f : .6f); } if (R.test >= 3 && R.open && !hOpen && who is not ("blind" or "glass" or "two")) hAt = t + Wait(.35f); hOpen = R.open; if (t < hAt) return true; void At(Vector2 p) { p += new Vector2((float)G(), (float)G()) * 9; if (who == "rest" || who == "two" && hSide % 2 == 1) { Thumb(Bridge.Ev.Down2, p); Thumb(Bridge.Ev.Up2, p); } else Tap(p); }
            if (who is "blind" or "two") { hAt = t + .2f; hSide++; At(Place(R.test, R.test < 2 ? hSide % 2 : hand.Next(Keys))); return true; } if (who == "glass") { hAt = t + .2f; Tap(new Vector2(412 * (float)hand.NextDouble(), Hud.Top + (Hud.H - Hud.Top) * (float)hand.NextDouble())); return true; }
            int me = who == "learned" ? 0 : who == "novice" ? 2 : 1, k = Right; if (k < 0) { hAt = t + .1f; return true; } int was = R.wrong[R.test]; hAt = t + Wait(THINK[me][R.test]); bool good = hand.NextDouble() < OK[me][R.test]; if (!good) { k = R.test < 2 ? 1 - k : R.test == 2 ? (k + 1 + hand.Next(3)) % 4 : hand.Next(Keys); if (R.test < 3) hAt += (float)BrainRules.SHUT; } At(Place(R.test, k)); return true;
        }
        public void Touches(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } for (int i = 0; i < 7; i++) taught[i] = false;
            for (int t = 0; t < 5; t++)
            {
                from = t; Restart(false); Go(100); int lost = 0, n = 0; bool inside = true; for (int k = 0; k < Keys; k++) { var p = Place(t, k); float w = t < 3 ? 182 : t == 3 ? GT : PT, h = t < 2 ? KeyH : t == 2 ? AnsH : t == 3 ? GT : PT; inside &= p.x - w / 2 > 3 && p.x + w / 2 < 409 && p.y + h / 2 + 10 < Hud.H && Under(p) == k && !(p.x + w / 2 > 357 && p.y - h / 2 < TabY + 30 && p.y + h / 2 > TabY - 30); for (int q = 0; q < 4; q++) inside &= Under(p + new Vector2((q % 2 - .5f) * (w - 4), (q / 2 - .5f) * (h - 4))) == k; } Ok(NAME[t] + ": every key on the glass, none under the tab", inside);
                for (int i = 0; i < 900 && n < 24 && R.test == t; i++) { int k = Right; if (k < 0 || R.age < BrainRules.BLIND) { Go(1); continue; } int r = R.right[t]; Tap(Place(t, k) + new Vector2(n % 5 - 2, n % 3 - 1) * (t == 3 ? 8 : 18)); Go(1); n++; if (R.right[t] != r + 1) lost++; } Ok($"{n} right touches, {lost} lost", n >= 12 && lost == 0);
                if (t < 3) { while (R.test == t && (Right < 0 || R.age < BrainRules.BLIND)) Go(1); int k = Right, w = R.wrong[t], sc = R.score, r = R.right[t]; if (R.test == t) { Tap(Place(t, t < 2 ? 1 - k : (k + 1) % 4)); Go(1); Tap(Place(t, k)); Go(20); Tap(Place(t, k)); Go(1); Ok("a mistake closes the card", R.wrong[t] == w + 1 && R.score == sc && R.right[t] == r); } }
            }
            from = 3; int slow = 0; for (int q = 0; q < 3; q++) { Restart(false); for (int i = 0; i < 600 && !(R.test == 3 && R.open); i++) Go(1); Go(30); int one = R.lit[0], n = 0; Tap(Place(3, one)); for (; n < 60 * 60 && R.test == 3; n++) { if (n % 30 == 0) Tap(Place(3, one)); Go(1); } if (n > 60 * 29) slow++; } Ok($"a tile already found does not hold the test open ({slow} of 3 too long)", slow == 0);
            from = 4; Restart(false); for (int i = 0, w = 0; i < 60 * 60 && R.test == 4; i++) { int k = Right; if (k >= 0 && R.age > .3 && w++ % 150 == 0) Tap(Place(4, k)); Go(1); if (R.left <= 0 && R.test == 4) slow++; } Ok($"the last tune ends at most ten seconds late ({slow / 60f:0.0} s)", slow <= 60 * 14); from = 0; Restart(false); Go(130); { int k = Right; Thumb(Bridge.Ev.Down, Place(0, k)); Thumb(Bridge.Ev.Down2, Place(0, 1 - k)); Go(1); Ok("both keys at once: only the first counts", R.right[0] == 1 && R.wrong[0] == 0); Go(30); Thumb(Bridge.Ev.Up2, Place(0, 1 - k)); k = Right; Thumb(Bridge.Ev.Down2, Place(0, k)); Go(1); Ok("a resting thumb blocks nothing", R.right[0] == 2); Thumb(Bridge.Ev.Up, Place(0, 0)); Thumb(Bridge.Ev.Up2, Place(0, 0)); }
            Go(30); { int item = R.item; double l = R.left; Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); Go(60); bool still = l - R.left < .05; int r = R.right[0] + R.wrong[0]; Tap(Key(0)); Go(2); Ok("a pause stands still, the touch that goes on answers nothing, the card is a new one", still && R.item == item + 1 && R.right[0] + R.wrong[0] == r); }
            Restart(false); Go(130); Ok("the hand does not come back", taught[0]); Restart(false); Go(60 * 140); Ok("a run nobody touches ends with 0", R.over && Score == 0); log($"TOUCHES {Hud.H:0} high:{s}");
        }
    }
}
#endif
