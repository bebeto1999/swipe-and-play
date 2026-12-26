using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>A striped ball, small rope-tied drums, a springy one, xylophone bars, gates, stars, and what floats in the sky.</summary>
    public static class BopalongArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Hit K(Hit h, string c, float g = .4f, float e = 0) { h.c = X(c); h.k = 1; h.g = g; h.e = e; return h; }
        static Hit T(Hit h, float g = .5f, float e = 0) { h.c = Color.white; h.k = 0; h.g = g; h.e = e; return h; }
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        static Field Soft(Field f) => f.Paint((p, h) => { h.k = 0; return h; });
        static float Star(Vector2 p, float size) { float s = Mathf.PI * 2 / 5, a = Mathf.Atan2(p.x, p.y); a = Mathf.Abs(Mathf.Repeat(a + s / 2, s) - s / 2); var u = p.magnitude * new Vector2(Mathf.Cos(a), Mathf.Sin(a)); return Vector2.Dot(u - new Vector2(size, 0), new Vector2(.64f, .768f)); }

        static Field Drum() => Soft(S.Cyl(V(0, -.27f, 0), .47f, .57f, .26f, .05f, "#ffffff", .6f)).Paint((p, h) =>
            {
                float r = new Vector2(p.x, p.z).magnitude; if (p.y > -.05f && r < .53f) return K(h, "#f6e6c8", .35f);
                float a = Mathf.Repeat(Mathf.Atan2(p.z, p.x) / (Mathf.PI * 2) * 9, 1), zig = Mathf.Abs(Mathf.Abs(a - .5f) * 2 - Mathf.InverseLerp(-.50f, -.06f, p.y)); return zig < .11f ? K(h, "#fff8e8", .4f) : T(h, .6f);
            }).U(P(S.Torus(V(0, -.03f, 0), .555f, .05f, "#f0a51e", .9f))).U(P(S.Torus(V(0, -.50f, 0), .475f, .045f, "#f0a51e", .9f)));
        static Field Spring()
        {
            Field f = Soft(S.Cyl(V(0, -.05f, 0), .55f, .57f, .045f, .03f, "#ffffff", .6f)).Paint((p, h) => p.y > -.03f ? (Star(new Vector2(p.x, p.z), .20f) < 0 ? K(h, "#ffffff", .5f, .35f) : new Vector2(p.x, p.z).magnitude < .46f ? T(h, .6f, .2f) : K(h, "#2a2266", .5f)) : h).U(P(S.Torus(V(0, -.04f, 0), .565f, .065f, "#ffffff", .9f, .1f)));
            Field coil = p => { float r = new Vector2(p.x, p.z).magnitude, a = Mathf.Atan2(p.z, p.x) / (Mathf.PI * 2), y = p.y + .10f, turn = .155f, d = Mathf.Repeat(y - a * turn + turn / 2, turn) - turn / 2; var h = new Hit { d = Mathf.Max(new Vector2(r - .34f, d).magnitude - .04f, Mathf.Max(p.y + .08f, -.56f - p.y)), c = X("#c9d4f4"), g = .95f, k = 1 }; return h; };
            return f.U(coil).U(P(S.Cyl(V(0, -.58f, 0), .44f, .40f, .05f, .03f, "#2a2266", .6f)));
        }
        static Field Ball() => P(S.Ball(Vector3.zero, .26f, "#ffffff", .95f)).Paint((p, h) => { if (Mathf.Abs(p.x) > .215f) return K(h, "#ffd022", .95f, .05f); int k = Mathf.FloorToInt((Mathf.Atan2(p.y, p.z) / (Mathf.PI * 2) + 1) * 6) % 6; return K(h, k % 2 == 0 ? "#fff8ec" : k == 1 ? "#ff3f5c" : k == 3 ? "#2a7bff" : "#ff8a1c", .95f, .06f); });
        static Field Wing() => P(S.Ell(V(.24f, .05f, 0), V(.27f, .07f, .12f), "#ffffff", .3f, .1f).SU(S.Ell(V(.20f, -.05f, .06f), V(.20f, .055f, .10f), "#dfe8ff", .3f), .03f).SU(S.Ell(V(.13f, -.12f, .10f), V(.13f, .05f, .08f), "#c4d4ff", .3f), .03f));
        static Field Cloud() => S.Ell(V(0, 0, 0), V(.62f, .30f, .34f), "#ffffff", .1f).SU(S.Ball(V(-.24f, .20f, 0), .30f, "#ffffff", .1f), .08f).SU(S.Ball(V(.20f, .26f, -.03f), .36f, "#ffffff", .1f), .08f).SU(S.Ball(V(.58f, .02f, .02f), .23f, "#ffffff", .1f), .08f).SU(S.Ball(V(-.58f, .02f, 0), .22f, "#ffffff", .1f), .08f);
        static Field Balloon() => Soft(S.Ell(V(0, .55f, 0), V(.50f, .56f, .50f), "#ffffff", .5f).SU(S.Cone(V(0, .24f, 0), .30f, -.32f, .05f, "#ffffff", .5f), .02f)).Paint((p, h) => Mathf.Repeat(Mathf.Atan2(p.z, p.x) / (Mathf.PI * 2) * 6, 1) < .5f ? K(h, "#fff6e4", .5f, .05f) : T(h, .5f, .05f)).U(P(S.Box(V(0, -.36f, 0), V(.12f, .10f, .12f), .03f, "#a8642c", .3f))).U(P(S.Cap(V(.10f, -.26f, .10f), V(.20f, .10f, .20f), .012f, .012f, "#5a3a20").MirX().MirZ()));
        static Field Isle() => P(p => { float r = new Vector2(p.x, p.z).magnitude, a = Mathf.Atan2(p.z, p.x), e = .62f + .06f * Mathf.Sin(a * 3 + 1) + .04f * Mathf.Sin(a * 7); float y = -p.y, cone = r - e * Mathf.Sqrt(Mathf.Clamp01(1 - y / .95f)) - .03f * Mathf.Sin(a * 5 + p.y * 9); var h = new Hit { d = Mathf.Max(cone * .7f, Mathf.Max(p.y, y - .95f)), c = X("#9a6a4c"), g = .2f }; if (p.y > -.13f - .05f * Mathf.Sin(a * 9)) h.c = X("#5ed061"); return h; })
            .U(P(S.Cap(V(.18f, 0, .05f), V(.18f, .34f, .05f), .05f, .04f, "#7a4a2a"))).U(P(S.Ball(V(.18f, .50f, .05f), .24f, "#2fae58", .2f).SU(S.Ball(V(.04f, .42f, 0), .16f, "#38c265", .2f), .05f))).U(P(S.Box(V(-.24f, .13f, -.06f), V(.15f, .14f, .13f), .02f, "#fff2dc", .3f)).U(P(S.Cone(V(-.24f, .26f, -.06f), .25f, .24f, .02f, "#ff5a4a", .4f)))).U(P(S.Ell(V(-.24f, .11f, -.19f), V(.05f, .08f, .02f), "#ffd97a", .3f, .8f)));
        static Field Lantern() => Soft(S.Ell(V(0, 0, 0), V(.42f, .48f, .42f), "#ffffff", .3f, .55f)).Paint((p, h) => { h.e = .55f; if (Mathf.Repeat(p.y * 7, 1) < .12f) return K(h, "#fff4c8", .3f, .7f); return h; }).U(P(S.Cyl(V(0, .47f, 0), .20f, .18f, .05f, .02f, "#ffc23a", .8f))).U(P(S.Cyl(V(0, -.47f, 0), .18f, .20f, .05f, .02f, "#ffc23a", .8f))).U(P(S.Cap(V(0, -.5f, 0), V(0, -.85f, 0), .03f, .06f, "#ff5a4a", .4f)));

        public static IEnumerable<Model> Models()
        {
            yield return new Model("drum").Add(Drum(), .042f).Add(Soft(S.Cyl(V(0, -.005f, 0), .20f, .20f, .012f, .008f, "#ffffff", .6f, .12f)), .03f).Add(P(S.Torus(V(0, -.008f, 0), .275f, .016f, "#ffffff", .5f, .1f)), .03f); yield return new Model("spring").Add(Spring(), .040f); yield return new Model("ball").Add(Ball(), .032f); yield return new Model("wing").Add(Wing(), .045f);
            yield return new Model("key").Add(Soft(S.Box(V(0, -.05f, 0), V(.5f, .06f, .185f), .035f, "#ffffff", .9f, .1f)), .045f).Add(P(S.Ball(V(.40f, .01f, 0), .035f, "#fff3c8", .9f, .3f).MirX()), .03f);
            yield return new Model("gate").Add(Soft(p => { var h = S.Torus(Vector3.zero, .95f, .075f, "#ffffff", .7f, .35f)(V(p.x, p.z, (p.y - .85f) * .95f)); h.d = Mathf.Max(h.d, -.75f - p.y); return h; }), .07f);
            yield return new Model("star").Add(P(S.Extrude(p => Star(p, .125f) - .035f, .07f, .05f, "#ffc81e", .9f, .5f)), .026f);
            yield return new Model("cloud").Add(Soft(Cloud()), .07f); yield return new Model("balloon").Add(Balloon(), .06f); yield return new Model("isle").Add(Isle(), .055f); yield return new Model("lantern").Add(Lantern(), .06f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, X("#9fe0ff")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); sky.SetFloat("_Bend", 0);
            b.threshold.Override(1.1f); b.intensity.Override(.55f); v.intensity.Override(.12f); c.saturation.Override(12); c.contrast.Override(6);
        }
    }
}
