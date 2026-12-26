using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>The parts of a patchwork monster: eyes, lids, four pairs of ears, feet, a smile; a small whole one for the family below, and drops of paint. White parts take the colour of the jelly.</summary>
    public static class ColourMatchArt
    {
        static Color X(string h) => Gfx.Hex(h); static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        public static IEnumerable<Model> Models()
        {
            const string W = "#ffffff"; yield return new Model("eye").Add(P(S.Ball(Vector3.zero, .43f, W, .9f)).U(P(S.Ell(V(0, -.06f, .05f), V(.47f, .43f, .40f), "#2b1748", .4f))), .05f);
            yield return new Model("pupil").Add(P(S.Ell(Vector3.zero, V(.20f, .22f, .13f), "#1c0f33", .95f).U(S.Ball(V(-.07f, .09f, -.10f), .062f, W, .5f, .6f)).U(S.Ball(V(.07f, -.08f, -.10f), .03f, W, .5f, .4f))), .03f);
            yield return new Model("lid").Add(S.Ball(Vector3.zero, .46f, W, .8f).Cut(S.Box(V(0, 0, -1.02f), V(1, 1, 1), .01f, W), .03f), .05f);
            yield return new Model("ear0").Add(S.Extrude(p => { float t = Mathf.Clamp01(p.y / .95f); return Mathf.Max(Mathf.Abs(p.x) - .34f * (1 - t), Mathf.Max(-p.y - .1f, p.y - .85f)) * .85f - .06f; }, .20f, .10f, W, .7f).SU(P(S.Extrude(p => { float t = Mathf.Clamp01((p.y - .1f) / .6f); return Mathf.Max(Mathf.Abs(p.x) - .17f * (1 - t), Mathf.Max(.1f - p.y, p.y - .62f)) * .85f - .02f; }, .23f, .04f, "#ffd6e4", .4f)), .02f), .05f);
            yield return new Model("ear1").Add(S.Ell(V(0, .32f, 0), V(.36f, .38f, .22f), W, .7f).SU(P(S.Ell(V(0, .33f, 0), V(.21f, .22f, .26f), "#ffd6e4", .4f)), .02f), .05f);
            yield return new Model("ear2").Add(S.Cap(V(0, -.1f, 0), V(.08f, .55f, 0), .09f, .06f, W, .6f).SU(S.Ball(V(.10f, .72f, 0), .20f, W, .95f), .06f), .045f);
            yield return new Model("ear3").Add(P(S.Cap(V(0, -.1f, 0), V(.05f, .35f, 0), .20f, .14f, "#fff4dc", .6f).SU(S.Cap(V(.05f, .35f, 0), V(-.08f, .72f, 0), .14f, .04f, "#ffe3a8", .6f), .05f)).SU(S.Torus(V(0, .02f, 0), .17f, .09f, W, .7f), .03f), .045f);
            yield return new Model("foot").Add(S.Ell(V(.10f, 0, -.10f), V(.44f, .22f, .36f), W, .8f).SU(S.Ball(V(-.02f, .16f, 0), .22f, W, .8f), .10f), .06f);
            yield return new Model("smile").Add(P(S.Extrude(p => Mathf.Max(new Vector2(p.x, p.y - .12f).magnitude - .52f, p.y - .10f) - .03f, .10f, .06f, "#5a1236", .6f).SU(S.Extrude(p => Mathf.Max(new Vector2(p.x, (p.y + .36f) * 1.5f).magnitude - .26f, -9), .12f, .05f, "#ff6f8d", .7f), .01f).SU(S.Box(V(0, .05f, -.05f), V(.34f, .06f, .07f), .04f, W, .8f), .01f)), .035f);
            Field eyes = P(S.Ball(V(.32f, .42f, -.62f), .26f, W, .9f).MirX().U(S.Ball(V(.30f, .42f, -.80f), .13f, "#1c0f33", .95f).MirX()).U(S.Cap(V(0, -.02f, -.86f), V(.17f, .05f, -.83f), .045f, .04f, "#3a1030", .5f).MirX()));
            yield return new Model("mini").Add(S.Ell(V(0, .10f, 0), V(.86f, .82f, .72f), W, .85f).SU(S.Ell(V(.42f, -.66f, -.1f), V(.30f, .18f, .28f), W, .8f).MirX(), .10f).SU(S.Cap(V(.45f, .70f, 0), V(.62f, 1.02f, 0), .14f, .10f, W, .8f).MirX(), .08f), .09f).Add(eyes, .05f);
            Field band = p => { float r = Mathf.Sqrt(p.x * p.x + p.z * p.z), a = Mathf.Atan2(p.x, -p.z), s = Mathf.PI * 2 / 5, t = Mathf.Repeat(a + s / 2, s) - s / 2; float d = Mathf.Max(Mathf.Abs(r - .34f) - .05f, Mathf.Max(p.y - (.34f - Mathf.Abs(t) * .4f), -.10f - p.y)); return new Hit { d = d * .7f - .02f, c = X("#ffd348"), g = .95f, k = 1, e = .15f }; }; yield return new Model("crown").Add(band, .05f);
            Field drop = p => { float y = Mathf.Clamp(p.y, -.3f, 1); float r = y < 0 ? .62f : .62f * Mathf.Pow(Mathf.Clamp01(1 - y / 1.02f), .8f); float d = y <= 0 ? new Vector3(p.x, p.y + .12f, p.z).magnitude - .64f : (Mathf.Sqrt(p.x * p.x + p.z * p.z) - r) * .75f; return new Hit { d = d, c = Color.white, g = .95f }; };
            yield return new Model("drop").Add(drop, .08f); yield return new Model("spent").Add(P(S.Ell(V(0, -.12f, 0), V(.42f, .42f, .20f), "#8d7bb0", .3f)), .08f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, X("#cfe6ff")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); sky.SetFloat("_Bend", 0); b.threshold.Override(1.15f); b.intensity.Override(.45f); v.intensity.Override(.10f); c.saturation.Override(10); c.contrast.Override(6); }
    }
}
