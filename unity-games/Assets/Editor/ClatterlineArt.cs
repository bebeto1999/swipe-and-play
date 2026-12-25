using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Paper and clay toys on a velvet table, and the dominoes. White parts take the colour the game gives them.</summary>
    public static class ClatterlineArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Hit K(Hit h, string c, float g = .4f, float e = 0) { h.c = X(c); h.k = 1; h.g = g; h.e = e; return h; }
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        const string INK = "#33203c", BRASS = "#e8a83a", CREAM = "#fff3de";

        public static IEnumerable<Model> Models()
        {
            // both faces have the line across the middle and round pips, cream on the domino's colour
            Vector2[] pip = { new(-.13f, .72f), new(.13f, .72f), new(0, .72f - .0f), new(-.13f, .30f), new(.13f, .16f), new(0, .23f) };
            Field dom = S.Box(V(0, .475f, 0), V(.27f, .475f, .085f), .055f, "#ffffff", .75f).Paint((p, h) => { if (Mathf.Abs(p.z) < .06f) return h; if (Mathf.Abs(p.y - .475f) < .020f && Mathf.Abs(p.x) < .19f) return K(h, CREAM, .6f); for (int i = 0; i < 6; i++) if (i != 2 && new Vector2(p.x - pip[i].x, p.y - pip[i].y).magnitude < .058f) return K(h, CREAM, .6f); return h; }); yield return new Model("domino").Add(dom, .042f);
            Field book = S.Box(V(0, .23f, 0), V(1.0f, .23f, .50f), .05f, "#ffffff", .35f).Paint((p, h) => p.y > .075f && p.y < .385f && (p.z < -.30f || Mathf.Abs(p.x) > .93f) && p.z < .44f ? K(h, Mathf.Repeat(p.y * 26, 1) < .3f ? "#e6d3ae" : "#fff3de", .1f) : p.y > .44f && Mathf.Max(Mathf.Abs(p.x) / .72f, Mathf.Abs(p.z) / .27f) < 1 && Mathf.Max(Mathf.Abs(p.x) / .66f, Mathf.Abs(p.z) / .21f) > 1 ? K(h, "#ffd98a", .7f) : h); yield return new Model("book").Add(book, .062f);
            Field mug = S.Cyl(V(0, .80f, 0), .92f, 1.0f, .80f, .12f, "#ffffff", .8f).Cut(S.Cyl(V(0, 1.05f, 0), .78f, .86f, .72f, .08f, "#fff3de", .6f)).U(P(S.Cyl(V(0, 1.18f, 0), .84f, .84f, .03f, .02f, "#7a4028", .9f))).U(S.Torus(Vector3.zero, .36f, .11f, "#ffffff", .8f).Turn(90, 0, 0).Move(V(1.10f, .80f, 0))); mug = mug.Paint((p, h) => h.k < .5f && Mathf.Abs(p.y - .78f) < .15f && new Vector2(p.x, p.z).magnitude < 1.06f && new Vector2(p.x, p.z).magnitude > .88f ? K(h, CREAM, .7f) : h); yield return new Model("mug").Add(mug, .115f).Add(P(S.Ell(V(-.25f, 1.24f, .2f), V(.22f, .11f, .20f), "#ffffff", .3f).U(S.Ell(V(.28f, 1.24f, -.15f), V(.19f, .10f, .17f), "#ffe0e8", .3f))), .08f);

            yield return new Model("bellpost").Add(S.Cap(V(.56f, 0, 0), V(.50f, 1.40f, 0), .065f, .055f, "#ffffff", .4f).U(S.Cap(V(.50f, 1.40f, 0), V(0, 1.68f, 0), .055f, .055f, "#ffffff", .4f)).U(S.Cyl(V(.56f, .04f, 0), .16f, .14f, .05f, .03f, "#ffffff", .4f)).MirX().Tint((p, c) => c * X("#d99a5c")).U(S.Ball(V(0, 1.74f, 0), .09f, "#ffffff", .6f)), .058f);
            Field bell = p => { float t = Mathf.Clamp01(-p.y / .62f), R = Mathf.Lerp(.16f, .30f, Ease.S(t * 1.5f)) + .14f * Mathf.Pow(t, 5), rr = Mathf.Sqrt(p.x * p.x + p.z * p.z); float x = rr - R + .04f, y = Mathf.Abs(p.y + .34f) - .30f + .04f; return new Hit { d = (Mathf.Min(Mathf.Max(x, y), 0) + new Vector2(Mathf.Max(x, 0), Mathf.Max(y, 0)).magnitude - .04f) * .8f, c = X("#ffcf4a"), g = .92f, k = 1 }; }; yield return new Model("bell").Add(P(bell), .05f).Add(P(S.Ball(V(0, -.68f, 0), .09f, "#a86a2a", .7f)), .04f);
            Field cup = S.Cyl(V(0, .21f, 0), .215f, .155f, .21f, .035f, "#ffffff", .4f); yield return new Model("cup").Add(cup.Paint((p, h) => p.y > .12f && p.y < .17f || p.y < .045f ? K(h, CREAM, .4f) : h), .046f);

            Field box = S.Box(V(0, .42f, 0), V(.46f, .42f, .46f), .06f, "#ffffff", .45f).Cut(S.Box(V(0, .60f, 0), V(.38f, .40f, .38f), .03f, "#3a2050")); yield return new Model("box").Add(box.Tint((p, c) => c * X("#4fb0ee")).Paint((p, h) => { float a = Mathf.Max(Mathf.Abs(p.x), Mathf.Abs(p.z)) > .44f ? 1 : 0; var q = Mathf.Abs(p.x) > Mathf.Abs(p.z) ? new Vector2(p.z, p.y - .42f) : new Vector2(p.x, p.y - .42f); float r = q.magnitude, an = Mathf.Atan2(q.y, q.x); return a > 0 && r < .20f + .07f * Mathf.Cos(an * 5) ? K(h, "#ffe14a", .4f) : a > 0 && (p.y > .77f || p.y < .07f) ? K(h, "#ff6f8a", .4f) : h; }), .056f);
            yield return new Model("lid").Add(S.Box(V(0, .02f, -.46f), V(.50f, .055f, .50f), .04f, "#ff6f8a", .45f).U(P(S.Ball(V(0, .08f, -.90f), .07f, "#ffe14a", .7f))), .06f);
            // the jack is a frog in a ruff on a spring
            Field spring = p => { float a = Mathf.Atan2(p.z, p.x), best = 9; for (int i = -1; i < 5; i++) { float y = (a / 6.2832f + i) * .13f + .02f; if (y < -.02f || y > .50f) continue; float rr = Mathf.Sqrt(p.x * p.x + p.z * p.z) - .17f; best = Mathf.Min(best, Mathf.Sqrt(rr * rr + (p.y - y) * (p.y - y)) - .035f); } return new Hit { d = best * .9f, c = X("#c9d2e8"), g = .8f, k = 1 }; };
            Field ruff = p => { float a = Mathf.Atan2(p.z, p.x), rr = Mathf.Sqrt(p.x * p.x + p.z * p.z), y = p.y - .56f - .045f * Mathf.Sin(a * 9) * Mathf.Clamp01(rr * 3); return new Hit { d = Mathf.Max(rr - .40f, Mathf.Abs(y) - .035f) * .8f - .015f, c = X(Mathf.Repeat(a * 1.4324f, 1) < .5f ? "#ff6f8a" : "#fff3de"), g = .3f, k = 1 }; };
            Field frog = S.Ell(V(0, .84f, 0), V(.33f, .27f, .29f), "#6fd06a", .45f).SU(S.Ball(V(.17f, 1.06f, .10f), .125f, "#6fd06a", .45f).MirX(), .05f).U(S.Ell(V(.23f, .80f, .22f), V(.06f, .04f, .04f), "#ff8fa0", .2f).MirX()).U(S.Cap(V(-.16f, .80f, .245f), V(0, .765f, .285f), .017f, .017f, INK).U(S.Cap(V(.16f, .80f, .245f), V(0, .765f, .285f), .017f, .017f, INK))).U(S.Cone(V(0, 1.06f, -.05f), .16f, .40f, .03f, "#ffd23a", .4f)).U(S.Ball(V(0, 1.48f, -.05f), .075f, "#ff6f8a", .3f)); yield return new Model("clown").Add(P(frog), .058f).Add(spring, .042f).Add(ruff, .048f).Add(P(S.Ball(V(.18f, 1.085f, .175f), .072f, "#ffffff", .95f, .1f).MirX().U(S.Ball(V(.18f, 1.085f, .232f), .038f, INK, .95f).MirX())), .028f);
            Field yarn = S.Ball(Vector3.zero, .47f, "#ffffff", .15f); yield return new Model("yarn").Add(p => { var h = yarn(p); var q = Quaternion.Euler(35, 20, 60) * p; var w = Quaternion.Euler(-50, 80, 10) * p; bool side = S.N(p * 1.4f) > .5f; float t = Mathf.Sin((side ? q.y : w.y) * 46); h.d -= .018f * t; h.c *= .86f + .14f * t; return h; }, .058f);
            Field paw = S.Cap(V(0, .30f, .06f), V(0, .34f, -2.2f), .30f, .34f, "#ff9d52", .3f).Tint((p, c) => p.z < -.3f && Mathf.Abs(Mathf.Repeat(p.z * 1.7f, 1) - .5f) < .16f && p.y > .25f ? X("#e06a24") : c).U(S.Ell(V(0, .24f, .24f), V(.36f, .22f, .26f), CREAM, .3f).SU(S.Ball(V(-.20f, .20f, .43f), .13f, CREAM, .3f), .04f).SU(S.Ball(V(0, .20f, .48f), .13f, CREAM, .3f), .04f).SU(S.Ball(V(.20f, .20f, .43f), .13f, CREAM, .3f), .04f)); yield return new Model("paw").Add(P(paw), .085f);
            // things that lie at the table's edge
            yield return new Model("pencil").Add(P(S.Cap(V(-1.1f, .10f, 0), V(.95f, .10f, 0), .10f, .10f, "#ffc52e", .5f).U(S.Cap(V(1.0f, .10f, 0), V(1.32f, .10f, 0), .095f, .02f, "#ffe3bd", .3f).Paint((p, h) => p.x > 1.22f ? K(h, INK) : h)).U(S.Cap(V(-1.25f, .10f, 0), V(-1.12f, .10f, 0), .105f, .105f, "#ff7f98", .3f))), .055f);
            Field button = S.Cyl(V(0, .07f, 0), .42f, .42f, .07f, .05f, "#ffffff", .7f).Cut(S.Cyl(V(0, .16f, 0), .30f, .32f, .06f, .03f, "#ffffff", .7f)); yield return new Model("button").Add(button.Paint((p, h) => new Vector2(Mathf.Abs(p.x) - .09f, Mathf.Abs(p.z) - .09f).magnitude < .05f ? K(h, INK) : h), .05f);
            Field star = S.Extrude(q => { float a = Mathf.Atan2(q.x, q.y), s = Mathf.PI * 2 / 5; a = Mathf.Abs(Mathf.Repeat(a + s / 2, s) - s / 2); var u = q.magnitude * new Vector2(Mathf.Cos(a), Mathf.Sin(a)); return Vector2.Dot(u - new Vector2(.42f, 0), new Vector2(.62f, .785f)) * .95f; }, .06f, .04f, "#ffffff", .5f).Turn(90, 0, 0).Move(V(0, .07f, 0)); yield return new Model("star").Add(star, .05f);
            yield return new Model("spool").Add(S.Cyl(V(0, .45f, 0), .30f, .30f, .34f, .03f, "#ffffff", .2f).Paint((p, h) => { h.d -= .014f * Mathf.Sin(p.y * 80); h.c *= .88f + .12f * Mathf.Sin(p.y * 80); return h; }).U(P(S.Cyl(V(0, .08f, 0), .42f, .42f, .07f, .04f, "#e0b07a", .4f).U(S.Cyl(V(0, .84f, 0), .42f, .42f, .07f, .04f, "#e0b07a", .4f)))), .055f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, X("#1a0a26")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); sky.SetFloat("_Bend", 0);
            b.threshold.Override(1.0f); b.intensity.Override(.7f); v.intensity.Override(.3f); c.saturation.Override(10); c.contrast.Override(8);
        }
    }
}
