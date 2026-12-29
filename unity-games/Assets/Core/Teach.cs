using UnityEngine;

namespace Sap
{
    /// <summary>
    /// The hand that shows how a game is played (owner, 2026-12-29: a hand that shows the gesture is more useful than text). A game asks for it in its Draw, frame by frame, for as long as the player has not made the move once:
    /// Tap, Hold or Drag, on the real thing, where a thumb goes and as fast as a thumb goes. The finger's tip is at the place that is given; places are those of the picture, 412 wide, y from the top.
    /// The hand itself is a sign in the game's letter sheet (Strokes.cs), so it has a colour and an outline as the words have. At most a word or two may stand beside it.
    /// </summary>
    public static class Teach
    {
        public const char SIGN = '\u261d';
        /// <summary>The hand's colour, its outline, and the colour of the ring and the trail.</summary>
        public static Color skin = Color.white, edge = Gfx.Hex("#22143a"), ring = Color.white;
        /// <summary>How big: the hand is about two and a quarter times as high.</summary>
        public static float size = 44, tilt = .30f;
        /// <summary>Where the finger's tip is now, whether it touches the glass, how far the move has come (0 to 1), and how clearly the hand is seen, so that the game's real thing can move along with it.</summary>
        public static Vector2 At { get; private set; } public static bool Down { get; private set; } public static float Gone { get; private set; } public static float Seen { get; private set; }
        static float t; static int kind; static bool asked;
        public static void Clear() { t = 0; kind = 0; asked = false; Down = false; Seen = Gone = 0; }
        /// <summary>Real seconds, so that slow motion does not slow the hand down. It begins anew whenever it was away.</summary>
        public static void Step(float dt) { if (!asked) { t = 0; Down = false; Seen = Gone = 0; } else t += dt; asked = false; }

        const float COME = .34f, PRESS = .10f, LIFT = .16f, GO = .22f, REST = .30f;
        /// <summary>One round: it comes, presses, does something for `work` seconds, lifts and goes. Returns how far the work has come.</summary>
        static float Round(int k, float work, out float press, out float seen)
        {
            if (k != kind) { kind = k; t = 0; } asked = true; float all = COME + PRESS + work + LIFT + GO + REST, u = t % all;
            seen = Mathf.Clamp01(u / (COME * .7f)); press = Mathf.Clamp01((u - COME) / PRESS); float w = Mathf.Clamp01((u - COME - PRESS) / Mathf.Max(.01f, work)); u -= COME + PRESS + work; if (u > 0) { press = 1 - Mathf.Clamp01(u / LIFT); seen = 1 - Mathf.Clamp01((u - LIFT) / GO); } Down = press > .5f; Gone = w; Seen = seen; return w;
        }
        static void Put(Vector2 at, float press, float seen, float alpha)
        {
            At = at; if (Hud.quiet) return; float a = seen * alpha; if (press > .02f) { float r = 17 + 7 * press; Hud.Box(at.x, at.y, r * 2, r * 2, r, ring.A(.30f * a * press), ring.A(.85f * a * press)); }
            float away = 1 - press, s = size * (1 + .10f * away); Hud.Sign(SIGN, at.x + 5 * away, at.y + 12 * away + 16 * (1 - seen), s, skin.A(a), edge.A(a), tilt);
        }
        /// <summary>Taps again and again, `work` seconds on the glass each time.</summary>
        public static void Tap(Vector2 at, float alpha = 1) { float w = Round(1, .10f, out float p, out float s); Echo(at, alpha * s); Put(at, p, s, alpha); }
        /// <summary>Taps one place after another, `each` seconds apart. Returns how many have been pressed in this round.</summary>
        public static int Taps(float each, float alpha, params Vector2[] at) { float w = Round(200 + at.Length, each * at.Length, out _, out float s) * at.Length; int i = Mathf.Min(at.Length - 1, (int)w); float u = w >= at.Length ? 1 : w - i, p = Mathf.Clamp01((u - .55f) / .15f) * Mathf.Clamp01((1 - u) / .12f); Down = p > .5f; Put(Vector2.Lerp(i > 0 ? at[i - 1] : at[0], at[i], Ease.S(u / .55f)), p, s, alpha); return u > .62f ? i + 1 : i; }
        /// <summary>Presses and stays for so many seconds.</summary>
        public static void Hold(Vector2 at, float seconds, float alpha = 1) { Round(2, seconds, out float p, out float s); Put(at, p, s, alpha); }
        /// <summary>Presses, moves along the points in so many seconds, and lifts.</summary>
        public static void Drag(float seconds, float alpha, params Vector2[] way)
        {
            float w = Round(3 + way.Length, seconds, out float p, out float s); w = Ease.S(w); if (!Hud.quiet) for (int i = 0; i <= 12; i++) { float q = i / 12f; if (q >= w) break; var d = Along(way, q); float r = Mathf.Lerp(3.5f, 8, q / Mathf.Max(.01f, w)); Hud.Box(d.x, d.y, r * 2, r * 2, r, ring.A(.75f * alpha * s * Mathf.Clamp01(p + .3f)), edge.A(0)); } Put(Along(way, w), p, s, alpha);
        }
        static void Echo(Vector2 at, float a) { if (Hud.quiet) return; float u = t % (COME + PRESS + .10f + LIFT + GO + REST) - COME - PRESS; if (u < 0 || u > .42f) return; float k = u / .42f, r = 20 + 34 * Ease.Out(k); Hud.Box(at.x, at.y, r * 2, r * 2, r, ring.A(.28f * a * (1 - k)), ring.A(.8f * a * (1 - k))); }
        public static Vector2 Along(Vector2[] way, float q)
        {
            float all = 0; for (int i = 1; i < way.Length; i++) all += (way[i] - way[i - 1]).magnitude; float at = q * all; for (int i = 1; i < way.Length; i++) { float l = (way[i] - way[i - 1]).magnitude; if (at <= l || i == way.Length - 1) return Vector2.Lerp(way[i - 1], way[i], l < .01f ? 1 : at / l); at -= l; } return way[^1];
        }
    }
}
