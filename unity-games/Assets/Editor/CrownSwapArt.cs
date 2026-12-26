using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Royal sweets: six jellies cut like jewels, a sugar crown, whipped cream, a cake, and the pudding king. The camera looks along +z.</summary>
    public static class CrownSwapArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Hit K(Hit h, string c, float g = .4f, float e = 0) { h.c = X(c); h.k = 1; h.g = g; h.e = e; return h; }
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        static float Circle(Vector2 p, float x, float y, float r) => new Vector2(p.x - x, p.y - y).magnitude - r;

        // the six outlines: heart, star, ring biscuit, four leaves, tall diamond, drop
        static float Heart(Vector2 p) { p = new Vector2(Mathf.Abs(p.x), p.y + .36f) / .74f; float d = p.x + p.y > 1 ? (p - new Vector2(.25f, .75f)).magnitude - Mathf.Sqrt(2) / 4 : Mathf.Sqrt(Mathf.Min((p - new Vector2(0, 1)).sqrMagnitude, (p - Vector2.one * .5f * Mathf.Max(p.x + p.y, 0)).sqrMagnitude)) * Mathf.Sign(p.x - p.y); return d * .74f - .02f; }
        static float Star(Vector2 p) { float s = Mathf.PI * 2 / 5, a = Mathf.Atan2(p.x, p.y); a = Mathf.Abs(Mathf.Repeat(a + s / 2, s) - s / 2); var u = p.magnitude * new Vector2(Mathf.Cos(a), Mathf.Sin(a)); return Vector2.Dot(u - new Vector2(.40f, 0), new Vector2(.64f, .768f)) * .95f - .045f; }
        static float Round(Vector2 p) => p.magnitude - .40f;
        static float Leaves(Vector2 p) { p = new Vector2(Mathf.Abs(p.x), Mathf.Abs(p.y)); float a = Circle(p, .19f, .19f, .215f), b = p.magnitude - .22f; return Mathf.Min(a, b); }
        static float Diamond(Vector2 p) { p = new Vector2(Mathf.Abs(p.x), Mathf.Abs(p.y)); return Vector2.Dot(p - new Vector2(0, .43f), new Vector2(.80f, .60f)) - .02f; }
        static float Drop(Vector2 p) { p = new Vector2(Mathf.Abs(p.x), p.y + .10f); float b = .30f; return p.y > .12f ? Mathf.Max(Vector2.Dot(p - new Vector2(0, .57f), new Vector2(.87f, .49f)), p.magnitude - .62f) : p.magnitude - b; }
        static readonly Func<Vector2, float>[] F = { Heart, Star, Round, Leaves, Diamond, Drop };
        static readonly string[] DARK = { "#d8123c", "#f59a00", "#1267e0", "#12a040", "#8426d8", "#f25a10" }, LITE = { "#ff5a74", "#ffd43a", "#4fb2ff", "#5ce070", "#c06cff", "#ff9a4a" };

        static Field Sweet(int k, int stripe)
        {
            var f = F[k]; Field a = S.Extrude(p => f(p), .17f, .13f, DARK[k], .85f), b = S.Extrude(p => f(p) + .105f, .235f, .07f, LITE[k], .95f); var both = a.SU(b, .025f);
            if (k == 2) both = both.Cut(S.Extrude(p => p.magnitude - .10f, .5f, .02f, "#0f56c4", .8f), .05f).Paint((p, h) => { float r = new Vector2(p.x, p.y).magnitude; int i = Mathf.FloorToInt(Mathf.Repeat(Mathf.Atan2(p.y, p.x) * 1.4324f, 9)); return stripe == 0 && r > .20f && r < .27f && Mathf.Repeat(Mathf.Atan2(p.y, p.x) * 1.4324f, 1) < .42f && p.z < 0 ? K(h, i % 2 == 0 ? "#ffffff" : "#ffe27a", .5f) : h; });
            return P(both.Paint((p, h) => { h.c = Color.Lerp(h.c, h.c * .78f, Mathf.Clamp01(-p.y * 1.6f)); if (stripe == 0) return h; float u = (stripe == 1 ? p.y : p.x); return Mathf.Repeat(u * 5.2f + .25f, 1) < .5f ? K(h, "#fffaf0", .7f, .15f) : h; }));
        }

        public static IEnumerable<Model> Models()
        {
            for (int k = 0; k < 6; k++) for (int s = 0; s < 3; s++) yield return new Model("sweet" + k + (s == 0 ? "" : s == 1 ? "row" : "col")).Add(Sweet(k, s), .044f);
            // a bomb wears a wreath of sugar pearls, a flyer has two wings of rice paper
            Field wreath = p => { float a = Mathf.Atan2(p.y, p.x), s = Mathf.PI * 2 / 14; int i = Mathf.RoundToInt(a / s); var o = new Vector3(Mathf.Cos(i * s), Mathf.Sin(i * s), 0) * .44f; float d = Mathf.Min((p - o).magnitude - .072f, Mathf.Sqrt(Mathf.Pow(Mathf.Sqrt(p.x * p.x + p.y * p.y) - .44f, 2) + p.z * p.z) - .035f); return new Hit { d = d, c = X(i % 2 == 0 ? "#ffd348" : "#fff6de"), g = .9f, k = 1, e = .1f }; }; yield return new Model("wreath").Add(wreath, .036f);
            yield return new Model("wing").Add(P(S.Ell(V(.22f, .12f, 0), V(.24f, .15f, .035f), "#ffffff", .8f, .25f).SU(S.Ell(V(.17f, -.05f, 0), V(.16f, .10f, .03f), "#dff2ff", .8f, .25f), .03f)), .034f);
            Field band = p => { float r = Mathf.Sqrt(p.x * p.x + p.z * p.z), a = Mathf.Atan2(p.x, -p.z), s = Mathf.PI * 2 / 6, t = Mathf.Repeat(a + s / 2, s) - s / 2; float top = .30f - Mathf.Abs(t) * .62f, R = .33f + (p.y + .2f) * .16f; float d = Mathf.Max(Mathf.Abs(r - R) - .045f, Mathf.Max(p.y - top, -.30f - p.y)); return new Hit { d = d * .7f - .02f, c = X(p.y < -.14f ? "#ffb72a" : "#ffd348"), g = .95f, k = 1, e = .06f }; };
            Field balls = p => { float s = Mathf.PI * 2 / 6, a = Mathf.Round(Mathf.Atan2(p.x, -p.z) / s) * s; var o = V(Mathf.Sin(a) * .41f, .34f, -Mathf.Cos(a) * .41f); var h = new Hit { d = (p - o).magnitude - .075f, c = X("#ff3f66"), g = .95f, k = 1 }; var j = V(Mathf.Sin(a) * .36f, -.13f, -Mathf.Cos(a) * .36f); float e = (p - j).magnitude - .062f; if (e < h.d) { h.d = e; h.c = X(Mathf.RoundToInt(a / s) % 2 == 0 ? "#4fd0ff" : "#7cf08a"); } return h; };
            yield return new Model("crown").Add(P(band.U(S.Ell(V(0, -.02f, 0), V(.31f, .24f, .31f), "#e02a52", .5f))), .04f).Add(balls, .034f);
            Field cream = p => { float y = p.y + .40f, R = .42f * Mathf.Pow(Mathf.Clamp01(1 - y / .84f), .62f); float a = Mathf.Atan2(p.z, p.x) + y * 5; float r = Mathf.Sqrt(p.x * p.x + p.z * p.z); return new Hit { d = Mathf.Max((r - R - .035f * Mathf.Cos(a * 6)) * .6f, -y), c = Color.Lerp(X("#ffd9e2"), X("#fffdf6"), .5f + .5f * Mathf.Cos(a * 6)), g = .45f, k = 1 }; }; yield return new Model("cream").Add(cream, .046f);
            Field cake = S.Cyl(V(0, -.21f, 0), .25f, .33f, .18f, .03f, "#ffffff", .3f).Paint((p, h) => K(h, Mathf.Cos(Mathf.Atan2(p.z, p.x) * 16) > 0 ? "#ff6f9a" : "#ffe9f0", .4f)).SU(S.Torus(V(0, .02f, 0), .22f, .14f, "#fff6e4", .5f), .02f).SU(S.Torus(V(0, .15f, 0), .12f, .11f, "#fffaf0", .5f), .02f).U(S.Ball(V(0, .31f, 0), .105f, "#e81c3c", .95f)).U(S.Cap(V(0, .40f, 0), V(.07f, .48f, 0), .015f, .012f, "#4f9a3a")); yield return new Model("cake").Add(P(cake), .042f);

            // the king is a caramel pudding with a cream moustache; he sits on a plate
            Field body = S.Cyl(V(0, .55f, 0), .82f, .58f, .55f, .20f, "#ffd98a", .8f).Paint((p, h) => { float drip = .90f + .10f * Mathf.Sin(Mathf.Atan2(p.x, -p.z) * 7) + .05f * Mathf.Sin(Mathf.Atan2(p.x, -p.z) * 12 + 1); return p.y > drip ? K(h, "#a8480e", .95f) : h; });
            Field face = S.Ball(V(.20f, .70f, -.60f), .105f, "#2a1420", .95f).MirX().U(S.Ball(V(.225f, .735f, -.69f), .034f, "#ffffff", .5f, .4f)).U(S.Ball(V(-.175f, .735f, -.69f), .034f, "#ffffff", .5f, .4f)).U(S.Ell(V(.42f, .52f, -.58f), V(.09f, .06f, .05f), "#ff8a8a", .3f).MirX()).U(S.Cap(V(.03f, .53f, -.72f), V(.24f, .50f, -.68f), .062f, .05f, "#fffaf0", .4f).SU(S.Cap(V(.24f, .50f, -.68f), V(.36f, .60f, -.60f), .05f, .02f, "#fffaf0", .4f), .02f).MirX()).U(S.Ell(V(0, .41f, -.70f), V(.07f, .045f, .04f), "#b8324a", .5f));
            yield return new Model("king").Add(P(body), .07f).Add(P(face), .034f); yield return new Model("plate").Add(P(S.Cyl(V(0, -.03f, 0), .80f, 1.12f, .06f, .04f, "#ffffff", .9f).Paint((p, h) => new Vector2(p.x, p.z).magnitude > 1.02f ? K(h, "#ffcf4a", .95f) : h)), .07f);
            Field back = S.Extrude(q => Mathf.Min(Heart((q - new Vector2(0, 1.30f)) / 2.6f) * 2.6f, Mathf.Max(Mathf.Abs(q.x) - .82f, Mathf.Abs(q.y - .5f) - .7f)) + .0f, .14f, .10f, "#ffd348", .9f).SU(S.Extrude(q => Mathf.Min(Heart((q - new Vector2(0, 1.30f)) / 2.6f) * 2.6f, Mathf.Max(Mathf.Abs(q.x) - .82f, Mathf.Abs(q.y - .5f) - .7f)) + .20f, .22f, .10f, "#d81f4e", .4f), .02f); yield return new Model("throne").Add(P(back), .09f);
            Field cane = S.Cap(V(0, -4, 0), V(0, 4, 0), .26f, .26f, "#ffffff", .85f).Paint((p, h) => Mathf.Repeat(Mathf.Atan2(p.z, p.x) / 6.2832f + p.y * .55f, 1) < .5f ? K(h, "#f0305a", .85f) : K(h, "#fff8f0", .85f)); yield return new Model("cane").Add(cane, .10f);
            Field mac = S.Cyl(V(0, .13f, 0), .40f, .34f, .10f, .09f, "#ffffff", .45f).U(S.Cyl(V(0, -.13f, 0), .34f, .40f, .10f, .09f, "#ffffff", .45f)).U(P(S.Cyl(Vector3.zero, .36f, .36f, .06f, .04f, "#fff3de", .3f))); yield return new Model("macaron").Add(mac, .06f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, X("#5a1838")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); sky.SetFloat("_Bend", 0);
            b.threshold.Override(1.1f); b.intensity.Override(.55f); v.intensity.Override(.22f); c.saturation.Override(8); c.contrast.Override(6);
        }
    }
}
