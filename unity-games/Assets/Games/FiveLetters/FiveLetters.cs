using System.Collections.Generic; using UnityEngine;

namespace Sap
{
    /// <summary>A hidden word of five letters on the big board of a railway station, and then a second one. The rules are in FiveRules, what it looks and sounds like in FiveLetters.Look.</summary>
    public sealed partial class FiveLetters : Game
    {
        FiveRules R; int level; static bool typedOnce, entered, backed; /* what this player has done since the page was opened */ System.Random dice; float think, full; string botWord; int script; bool refused; /* what each finger typed last: where, when, which place of the word (a swipe that begins on a key takes its letter back) */ readonly Vector2[] from = new Vector2[2], to = new Vector2[2]; readonly bool[] first = new bool[2]; readonly float[] when = new float[2]; readonly int[] place = new int[2]; static readonly string[] SHOW = { "ocean", "candy", "dance" };
        public override string Hand => "tap"; protected override bool WaitsBack => false; protected override float OverDelay => .5f;
        protected override void Begin()
        {
            int seed = seedOverride != 0 ? seedOverride : preview ? 3 : 1 + rng.I(1 << 30); if (seedOverride != 0) FiveRules.seen.Clear(); R = preview ? new FiveRules(3, "ocean", "dance") : new FiveRules((uint)seed); dice = new System.Random(seed); think = preview ? .4f : .8f; botWord = null; script = 0; full = 0; refused = false; LookBegin();
            if (preview) { foreach (var w in new[] { "crane", "bacon" }) { foreach (char c in w) R.Type(c); R.Enter(); view.Add(new Row { g = R.last, t = 9, landed = 5 }); for (int i = 0; i < 5; i++) known[w[i] - 'a'] = Mathf.Max(known[w[i] - 'a'], R.last.mark[i]); } R.said.Clear(); seen = R.score; shown = seen; }
        }
        /// <summary>0 to 25 a letter, 26 enter, 27 back.</summary>
        void Key(int k)
        {
            if (k < 0) return; push[k] = 1; if (Blocked || R.over) return; full = 0;
            if (k < 26) { if (R.Type((char)('a' + k))) { if (!Bot) typedOnce = true; refused = false; Snd.Play((int)Sfx.Key, .45f, .94f + .03f * R.typed.Length); } }
            else if (k == 27) { if (R.Back()) { if (!Bot) backed = true; refused = false; Snd.Play((int)Sfx.Back, .4f); } }
            else { string w = R.typed; if (R.Enter() && !Bot) entered = true; }
            Heard();
        }
        void Finger(int f, Bridge.Ev e, Vector2 p)
        {
            if (e == Bridge.Ev.Down) { int n = R.typed.Length, k = Under(p); bool had = Blocked; first[f] = !typedOnce; Key(k); place[f] = !had && k is >= 0 and < 26 && R.typed.Length > n ? R.typed.Length : 0; from[f] = to[f] = p; when[f] = sceneT; return; } if (e == Bridge.Ev.Move) to[f] = p;
            float held = sceneT - when[f], way = (to[f] - from[f]).magnitude; /* the browser takes a touch away after some 15 px: a quick swipe gives its letter back, a tap that slides on its key keeps it */ bool swept = e == Bridge.Ev.Cancel && held < .25f && (way > 300 * Mathf.Max(held, .016f) || Under(to[f]) != Under(from[f]));
            if (place[f] > 0 && (swept || e == Bridge.Ev.Move && (p - from[f]).magnitude > 44 && held < .32f)) { if (!Blocked && R.typed.Length == place[f] && R.Back()) { refused = false; if (first[f]) typedOnce = false; /* the hand shows it again */ } place[f] = 0; } if (e is Bridge.Ev.Up or Bridge.Ev.Cancel) place[f] = 0;
        }
        void Demo(float dt)
        {
            if (Blocked || R.over) { think = preview ? .5f : .9f; botWord = null; return; } if ((think -= dt) > 0) return;
            if (botWord == null) { if (preview && script < SHOW.Length) botWord = SHOW[script++]; else { var fit = new List<string>(); foreach (var l in new[] { FiveRules.First, FiveRules.Second }) foreach (var w in l) if (R.Fits(w) || dice.NextDouble() < clumsy * .01) fit.Add(w); botWord = fit[dice.Next(fit.Count)]; } }
            if (R.typed.Length < 5) { Key(botWord[R.typed.Length] - 'a'); think = R.typed.Length < 5 ? .19f : .35f; return; } Key(26); botWord = null; think = preview ? 1.7f : 2 + 3 * (float)dice.NextDouble();
        }
        protected override void Step(float dt)
        {
            if (Over) { Lively(dt); return; } if (Bot) { if (dt > 0) Demo(dt); } else foreach (var e in touches) { bool two = e.type >= Bridge.Ev.Down2; Finger(two ? 1 : 0, two ? e.type - 10 : e.type, new Vector2(e.x, Hud.H - e.y)); }
            full = R.typed.Length == 5 && !Blocked ? full + dt : 0; Lively(dt); SetScore(seen); level = R.word; if (!R.over || !Done) return; if (preview) Restart(true); else EndRun();
        }
    }
}
