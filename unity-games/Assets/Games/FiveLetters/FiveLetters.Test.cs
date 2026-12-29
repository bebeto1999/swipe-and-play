#if UNITY_EDITOR
using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: thumbs that play with real touch events; and `check=Touches`: does every touch do what it should?</summary>
    public sealed partial class FiveLetters
    {
        System.Random hand; float hAt, hPace; string hWord; double G() => (hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() + hand.NextDouble() - 3) * 1.414; static List<string> pool; static List<string> Pool { get { if (pool == null) { var s = new HashSet<string>(FiveRules.First); s.UnionWith(FiveRules.Second); pool = new List<string>(s); } return pool; } }
        public override bool Plays(string who, int run, float t)
        {
            if (who is not ("learned" or "human" or "novice" or "words" or "blind" or "two" or "rest" or "glass" or "idle")) return false; if (t < 0) { hand = new System.Random(run * 31 + 7); hAt = 1.2f; hWord = null; hPace = (who switch { "learned" => 9.5f, "novice" => 21, "words" => 3, _ => 15 }) * (1 + .2f * (float)G()); FiveRules.seen.Clear(); return true; }
            if (who == "idle" || R.over) return true; bool rest = who == "rest"; if (rest && t < .02f) Thumb(Bridge.Ev.Down, new Vector2(206, Hud.H - 3)); void At(Vector2 p) { p += new Vector2((float)G(), (float)G()) * 6; if (rest) { Thumb(Bridge.Ev.Down2, p); Thumb(Bridge.Ev.Up2, p); } else Tap(p); } if (t < hAt) return true;
            if (who is "blind" or "glass" or "two") { hAt = t + .2f; Vector2 Any() => who == "glass" ? new Vector2(412 * (float)hand.NextDouble(), Hud.Top + (Hud.H - Hud.Top) * (float)hand.NextDouble()) : KeyAt(hand.Next(4) == 0 ? 26 + hand.Next(2) : hand.Next(26)); if (who == "two") { var a = Any(); var b = Any(); Thumb(Bridge.Ev.Down, a); Thumb(Bridge.Ev.Down2, b); Thumb(Bridge.Ev.Up, a); Thumb(Bridge.Ev.Up2, b); } else At(Any()); return true; }
            if (Blocked) return true; if (hWord == null)
            {
                double care = who switch { "novice" => .62, "human" or "rest" => .86, "learned" => .97, _ => 0 }, know = who switch { "novice" => .75, "learned" => 1, _ => .9 }; var fit = Pool.FindAll(w => R.Fits(w) && hand.NextDouble() < know); if (care > 0 && hand.NextDouble() < care && fit.Count > 0) hWord = fit[hand.Next(fit.Count)]; else { int skip = R.rows.Count > 0 ? hand.Next(R.rows.Count) : -1; var some = who == "words" ? Pool : Pool.FindAll(w => { for (int i = 0; i < R.rows.Count; i++) if (i != skip) { var m = FiveRules.Mark(R.rows[i].w, w); for (int j = 0; j < 5; j++) if (m[j] != R.rows[i].mark[j]) return false; } return true; }); hWord = some.Count > 0 ? some[hand.Next(some.Count)] : Pool[hand.Next(Pool.Count)]; }
                hAt = t + hPace * (.5f + .8f * (float)hand.NextDouble()); return true;
            }
            int n = 0; while (n < R.typed.Length && n < 5 && R.typed[n] == hWord[n]) n++; hAt = t + (who == "novice" ? .5f : .3f) * (.8f + .4f * (float)hand.NextDouble()); if (n < R.typed.Length) At(KeyAt(27)); else if (n < 5) At(KeyAt(hWord[n] - 'a')); else { At(KeyAt(26)); hWord = null; hAt = t + 1.2f; } return true;
        }
        public void Touches(System.Action<string> log)
        {
            autoplay = false; string s = ""; void Ok(string n, bool b) => s += $" {n} {(b ? "ok" : "WRONG")};"; void Go(int n) { for (int i = 0; i < n; i++) Sim(1 / 60f); } void Say(string w, int gap = 2) { foreach (char c in w) { Tap(KeyAt(c - 'a')); Go(gap); } } typedOnce = entered = backed = false; FiveRules.seen.Clear();
            Restart(false); Go(20); { bool inside = true; int miss = 0; for (int k = 0; k < 28; k++) { var p = KeyAt(k); float w = k >= 26 ? 30 : 18.8f; inside &= p.x - w > 1 && p.x + w < 411 && p.y + KeyH / 2 < Hud.H - 3 && !(p.x + w > 359 && p.y - KeyH / 2 + 2 < Hud.H * .62f + 30); foreach (var d in new[] { Vector2.zero, new(w - 2, 0), new(2 - w, 0), new(0, KeyH / 2 - 4), new(0, 4 - KeyH / 2), new(w - 3, KeyH / 2 - 5) }) if (Under(p + d) != k) miss++; } for (int r = 0; r < 6; r++) for (int i = 0; i < 5; i++) { var p = Flap(r, i); inside &= p.y - PY / 2 > Hud.Top + 44 && p.y + PY / 2 < KeyTop - 12 && p.x + PX / 2 < 359; } Ok($"all on the glass, no key under the tab, {miss} touches miss their key (keys 38 x {KeyH - 5:0}, flaps {PX - 5:0} x {PY - 5:0})", inside && miss == 0 && Under(new Vector2(206, KeyTop - 30)) < 0); }
            Say("sto"); Ok("letters are typed", R.typed == "sto" && typedOnce); Tap(KeyAt(27)); Go(2); Ok("one is taken back", R.typed == "st" && backed); Tap(KeyAt(26)); Go(2); Ok("too short: nothing happens", R.rows.Count == 0 && R.typed == "st" && shakeT > 0); Say("xqz"); Tap(KeyAt(26)); Go(2); Ok("no such word: no guess is used", R.rows.Count == 0 && refused); Say("a"); Ok("a sixth letter is not taken", R.typed == "stxqz"); for (int i = 0; i < 5; i++) { Tap(KeyAt(27)); Go(2); }
            Say("stone"); Tap(KeyAt(26)); Go(2); Ok("a word is taken", R.rows.Count == 1 && view.Count == 1 && entered && view[0].landed == 0); int now = seen; Go(130); Ok("its flaps have stopped, the points agree", view[0].landed == 5 && seen == R.score && Score == R.score);
            Thumb(Bridge.Ev.Down, new Vector2(206, KeyTop + 4)); Go(2); string had = R.typed; Thumb(Bridge.Ev.Down2, KeyAt(2)); Go(2); Thumb(Bridge.Ev.Up2, KeyAt(2)); Ok("a resting thumb blocks nothing", R.typed == had + "c"); Thumb(Bridge.Ev.Up, new Vector2(206, KeyTop + 4)); Go(2); while (R.typed.Length > 0) { Tap(KeyAt(27)); Go(2); }
            { string first = R.Answer; Say(first); Tap(KeyAt(26)); Go(2); Say("abc"); Ok("while the board turns nothing is typed", R.typed == "" && Blocked && R.word == 1); Go(360); Ok("the found word stands on top as the clue", view.Count == 1 && view[0].g.w == first && view[0].g.clue && !Blocked && seen == R.score); Say(R.Answer); Tap(KeyAt(26)); Go(400); Ok($"both found, {Score} points", Over && R.won && Score == R.score); }
            { Restart(false); Go(20); int n = 0; foreach (var w in Pool) { if (w == R.answer[0] || n == 6) continue; Say(w, 1); Tap(KeyAt(26)); Go(6); n++; } Ok("six wrong words, typed fast: over", R.over && view.Count == 6 && !Over); Go(60 * 7); Ok("the word was shown, then the end", Over && answerShown == R.answer[0] && Score == R.score); }
            { int bad = 0, most = 0; for (int run = 0; run < 60; run++) { seedOverride = 500 + run; FiveRules.seen.Clear(); Restart(false); Go(10); var r = new System.Random(run); for (int i = 0; i < 90 && !R.over; i++) { if (Blocked) { Go(20); continue; } var fit = Pool.FindAll(w => R.Fits(w)); if (fit.Count == 0) { bad++; break; } Say(fit[r.Next(fit.Count)], 1); Tap(KeyAt(26)); Go(4); } Go(60 * 8); for (int k = 0; k < 26; k++) if (known[k] != R.key[k]) { bad++; break; } if (!Over || Score != R.score || seen != R.score || Mathf.RoundToInt(shown) != Score) bad++; most = Mathf.Max(most, Score); } seedOverride = 0; Ok($"60 whole runs, the picture agrees with the rules (best {most}, {bad} strange)", bad == 0); }
            Restart(false); Go(60 * 30); Ok("a run nobody touches waits", !R.over && Score == 0); log($"TOUCHES {Hud.H:0} high:{s}");
        }
    }
}
#endif
