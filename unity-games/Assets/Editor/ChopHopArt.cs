using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Food that is already cut: every piece is baked as two halves along the blade's plane, with its inside painted on the cut.</summary>
    public static class ChopHopArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Hit I(string c, float g = .55f, float e = .05f) => new Hit { c = X(c), g = g, e = e };
        static IEnumerable<Model> Food(string n, Field f, Func<Vector3, Hit, Hit> inside, float cell = .06f)
        {
            yield return new Model(n + "_a").Add(f.Half(1, inside), cell); yield return new Model(n + "_b").Add(f.Half(-1, inside), cell);
        }
        // Pieces stand on y = 0, about one unit wide; the blade falls in the XY plane.
        public static IEnumerable<Model> Models()
        {
            var all = new List<Model>(); void F(string n, Field f, Func<Vector3, Hit, Hit> i, float c = .06f) => all.AddRange(Food(n, f, i, c));
            F("melon", S.Ell(new Vector3(0, .62f, 0), new Vector3(.8f, .62f, .62f), "#2f9e44", .7f).Tint((p, c) => Mathf.Sin(Mathf.Atan2(p.z, p.y - .62f) * 9 + Mathf.Sin(p.x * 9) * .5f) > .25f ? X("#8fdc5a") : c), (p, h) => { float k = -h.d; if (k < .05f) return I("#4fb84a"); if (k < .11f) return I("#e9ffc9"); var q = new Vector2(p.x, p.y - .62f); float a = Mathf.Atan2(q.y, q.x) * 11 / 6.283f; float r = new Vector2(q.x * .78f, q.y).magnitude; if (Mathf.Abs(r - .3f) < .035f && Mathf.Abs(a - Mathf.Round(a)) < .16f) return I("#2a1420", .8f, 0); return I("#ff4a5e", .75f, .12f); }, .05f);
            F("orange", S.Ball(new Vector3(0, .46f, 0), .46f, "#ff8d1a", .5f).SU(S.Ell(new Vector3(0, .93f, 0), new Vector3(.07f, .05f, .07f), "#3f9a3a", .3f), .03f), (p, h) => { float k = -h.d; if (k < .035f) return I("#ff9a24"); if (k < .07f) return I("#fff1cf"); var q = new Vector2(p.x, p.y - .46f); float a = Mathf.Atan2(q.y, q.x) * 9 / 6.283f; return Mathf.Abs(a - Mathf.Round(a)) * q.magnitude < .035f || q.magnitude < .05f ? I("#fff0c0") : I("#ffb02e", .8f, .15f); }, .05f);
            F("kiwi", S.Ell(new Vector3(0, .38f, 0), new Vector3(.46f, .38f, .4f), "#8a6238", .12f), (p, h) => { if (-h.d < .03f) return I("#8a6238"); var q = new Vector2(p.x * .83f, p.y - .38f); float r = q.magnitude, a = Mathf.Atan2(q.y, q.x) * 14 / 6.283f; if (r < .1f) return I("#f6ffd8"); if (Mathf.Abs(r - .16f) < .025f && Mathf.Abs(a - Mathf.Round(a)) < .24f) return I("#1c1a1f", .8f, 0); return I("#8ed13c", .75f, .14f); }, .045f);
            F("egg", S.Ell(new Vector3(0, .42f, 0), new Vector3(.34f, .43f, .34f), "#fff3e2", .6f).SU(S.Ell(new Vector3(0, .3f, 0), new Vector3(.36f, .3f, .36f), "#fff3e2", .6f), .15f), (p, h) => new Vector2(p.x, p.y - .36f).magnitude < .2f ? I("#ffb31a", .8f, .3f) : I("#fffdf6", .7f, .1f), .05f);
            Field bun = S.Ell(new Vector3(0, .62f, 0), new Vector3(.62f, .42f, .62f), "#e09a45", .55f).Cut(S.Box(new Vector3(0, .2f, 0), new Vector3(2, .4f, 2), 0, "#ffe2ae"), .05f).Paint((p, h) => { if (p.y > .72f) { var q = new Vector2(p.x, p.z) * 5.2f; var c = new Vector2(Mathf.Round(q.x), Mathf.Round(q.y)); if (((q - c) * new Vector2(1, 1.9f)).magnitude < .3f) { h.c = X("#fff4cf"); } } return h; });
            var burger = S.Cyl(new Vector3(0, .13f, 0), .58f, .62f, .13f, .1f, "#e09a45", .5f).U(S.Cyl(new Vector3(0, .32f, 0), .64f, .64f, .085f, .07f, "#7a3d22", .4f)).U(S.Box(new Vector3(0, .42f, 0), new Vector3(.6f, .025f, .6f), .02f, "#ffc21f", .7f, .15f).Turn(0, 45, 0)).U(S.Cyl(new Vector3(0, .5f, 0), .66f, .66f, .045f, .04f, "#6fd13c", .6f, .1f).Paint((p, h) => { h.d += .04f * Mathf.Sin(Mathf.Atan2(p.z, p.x) * 11); return h; })).U(S.Cyl(new Vector3(0, .57f, 0), .56f, .56f, .04f, .03f, "#ff4d3d", .7f, .1f)).U(bun);
            F("burger", burger, (p, h) => { h.e = .08f; if (p.y > .62f && h.d < -.05f) h.c = X("#ffe8bd"); if (p.y < .24f && h.d < -.04f) h.c = X("#ffe8bd"); return h; }, .05f);
            F("cheese", S.Extrude(q => { q.y -= .3f; return Mathf.Max(Mathf.Abs(q.y) - .3f, Mathf.Max(-q.x - .55f, q.x - .6f)); }, .42f, .05f, "#ffc72e", .55f, .06f).Cut(S.Ball(new Vector3(-.2f, .62f, .2f), .13f, "#ffae12", .5f)).Cut(S.Ball(new Vector3(.3f, .4f, -.44f), .14f, "#ffae12", .5f)).Cut(S.Ball(new Vector3(.25f, .1f, 0), .12f, "#ffae12", .5f)).Cut(S.Ball(new Vector3(-.3f, .3f, 0), .15f, "#ffae12", .5f)), (p, h) => I("#ffd95e", .5f, .1f), .05f);
            Field ringY(string c, float y, float r, float t) => S.Torus(new Vector3(0, y, 0), r, t, c, .85f, .08f);
            F("donut", S.Torus(new Vector3(0, .26f, 0), .36f, .22f, "#e8a657", .4f).Paint((p, h) => { float w = .3f + .035f * Mathf.Sin(Mathf.Atan2(p.z, p.x) * 7); if (p.y > w) { h.d -= .02f; h.c = X("#ff6fb0"); h.g = .9f; var q = p * 9; var i = new Vector3(Mathf.Round(q.x), Mathf.Round(q.y), Mathf.Round(q.z)); if ((q - i).magnitude < .3f && Mathf.Repeat(i.x * 3 + i.z * 7, 3) < 2) h.c = X(Mathf.Repeat(i.x + i.z, 2) < 1 ? "#fff3a8" : "#7fe8ff"); } return h; }), (p, h) => I("#ffe3a8", .3f, .1f), .045f);
            Field jelly = S.Cyl(new Vector3(0, .36f, 0), .56f, .4f, .36f, .14f, "#35d0c0", .97f, .35f).Paint((p, h) => { h.d += .03f * Mathf.Cos(Mathf.Atan2(p.z, p.x) * 8) * Mathf.Clamp01(1.2f - p.y); return h; });
            F("jelly", jelly.SU(S.Ball(new Vector3(0, .78f, 0), .12f, "#ff4d6d", .95f, .2f), .02f), (p, h) => { var q = new Vector2(p.x - .12f, p.y - .3f); return q.magnitude < .13f ? I("#ff4d6d", .9f, .4f) : new Vector2(p.x + .2f, p.y - .4f).magnitude < .1f ? I("#ffe14a", .9f, .4f) : I("#6ff0e0", .95f, .45f); }, .05f);
            F("carrot", S.Cap(new Vector3(-.6f, .2f, 0), new Vector3(.62f, .1f, 0), .2f, .05f, "#ff7a1f", .5f).Paint((p, h) => { h.d += .012f * Mathf.Sin(p.x * 34); return h; }).SU(S.Cap(new Vector3(-.75f, .22f, 0), new Vector3(-1.05f, .42f, .08f), .06f, .04f, "#3fae45", .4f).U(S.Cap(new Vector3(-.75f, .22f, 0), new Vector3(-1.12f, .22f, -.08f), .06f, .04f, "#57c74f", .4f)), .04f), (p, h) => Mathf.Abs(p.y - .16f) < .05f && p.x > -.7f ? I("#ffc27a") : p.x < -.76f ? h : I("#ff9a45", .6f, .1f), .045f);
            F("baguette", S.Cap(new Vector3(-.75f, .24f, 0), new Vector3(.75f, .24f, 0), .24f, .24f, "#d98f3d", .35f).Paint((p, h) => { float s = Mathf.Repeat((p.x + p.z * .8f) * 2.6f, 1); if (p.y > .3f && s < .3f) { h.d += .035f * Mathf.Sin(s / .3f * 3.14f); h.c = X("#ffe3ad"); } return h; }), (p, h) => -h.d < .04f ? I("#d98f3d") : I(S.N(p * 9) > .56f ? "#f3cf94" : "#fff0cc", .2f, .08f), .05f);
            F("cake", S.Cyl(new Vector3(0, .36f, 0), .52f, .52f, .36f, .07f, "#fff1e4", .55f).Paint((p, h) => { float a = Mathf.Atan2(p.z, p.x); if (p.y > .56f + .07f * Mathf.Sin(a * 6)) { h.c = X("#ff7fa8"); h.d -= .02f; h.g = .85f; } return h; }).U(S.Ell(new Vector3(0, .82f, 0), new Vector3(.13f, .15f, .13f), "#ff2f4d", .9f, .1f)).U(S.Ball(new Vector3(.36f, .74f, 0), .085f, "#fffdf6", .5f).Around(8)), (p, h) => p.y > .72f ? (p.y > .8f ? I("#ff5d6f") : I("#fffdf6")) : Mathf.Repeat(p.y, .24f) < .06f ? I("#ff8fb4", .6f, .1f) : I("#ffd98f", .3f, .08f), .05f);
            F("avocado", S.Ell(new Vector3(0, .4f, 0), new Vector3(.42f, .4f, .4f), "#3d6b2a", .45f).SU(S.Ell(new Vector3(0, .78f, 0), new Vector3(.23f, .3f, .22f), "#3d6b2a", .45f), .2f), (p, h) => new Vector2(p.x, p.y - .38f).magnitude < .18f ? I("#8a5528", .85f, .05f) : -h.d < .05f ? I("#6fa83a") : -h.d < .13f ? I("#c5e26a", .6f, .1f) : I("#f3f3a0", .6f, .1f), .05f);
            F("log", S.Cap(new Vector3(-.7f, .28f, 0), new Vector3(.7f, .28f, 0), .28f, .28f, "#b98cff", .6f).Tint((p, c) => Mathf.Repeat(p.x * 2.2f + Mathf.Atan2(p.z, p.y - .28f) * .32f, 1) < .5f ? c : X("#fff1ff")), (p, h) => { float r = -h.d; return Mathf.Repeat(r * 11, 1) < .5f ? I("#ffd9f6", .6f, .12f) : I("#c79bff", .6f, .12f); }, .055f);
            foreach (var m in all) yield return m;

            // The knife: tip at +X, spine up; it turns around the origin. Edge down.
            Func<Vector2, float> blade = q => { float top = q.y - (.21f - Mathf.Max(0, q.x - .75f) * .42f), bot = -(q.y + .25f - Mathf.Pow(Mathf.Clamp01((q.x - .1f) / 1.25f), 2.6f) * .30f); return Mathf.Max(Mathf.Max(top, bot), Mathf.Max(-q.x - .02f, q.x - 1.34f)) * .85f; };
            var bl = S.Extrude(blade, .042f, .012f, "#eef4ff", .97f, .05f).Paint((p, h) => { if (p.y < -.10f + Mathf.Pow(Mathf.Clamp01((p.x - .1f) / 1.25f), 2.6f) * .27f) { h.c = X("#ffffff"); h.e = .4f; } else h.c = Color.Lerp(X("#b9c7e8"), X("#e7eefc"), Mathf.Clamp01(p.y * 3 + .5f)); return h; });
            var han = S.Cap(new Vector3(-.1f, .02f, 0), new Vector3(-.82f, -.01f, 0), .125f, .15f, "#ff4d5e", .75f).Paint((p, h) => { h.d += .02f * Mathf.Cos(p.x * 21) * Mathf.Clamp01(-p.y * 8); return h; }).U(S.Ball(new Vector3(-.26f, .03f, .11f), .045f, "#ffe9a8", .95f, .1f).MirZ()).U(S.Ball(new Vector3(-.52f, .02f, .125f), .045f, "#ffe9a8", .95f, .1f).MirZ()).U(S.Cap(new Vector3(-.03f, .17f, 0), new Vector3(-.03f, -.18f, 0), .1f, .1f, "#ffc93a", .95f, .1f));
            yield return new Model("knife").Add(bl, .02f).Add(han, .028f);

            // Kitchen things.
            yield return new Model("board").Add(S.Box(new Vector3(0, -.5f, 0), new Vector3(.5f, .5f, .5f), .06f, "#ffffff", .45f), .125f);
            yield return new Model("top").Add(S.Box(new Vector3(0, -.07f, 0), new Vector3(.5f, .07f, .5f), .05f, "#ffffff", .5f), .06f);
            yield return new Model("door").Add(S.Box(Vector3.zero, new Vector3(.5f, .5f, .07f), .05f, "#ffffff", .5f).Paint((p, h) => { float e = Mathf.Max(Mathf.Abs(p.x), Mathf.Abs(p.y)); if (p.z < 0) h.d += .045f * Mathf.SmoothStep(0, 1, (.40f - e) / .05f); return h; }), .05f);
            yield return new Model("knob").Add(S.Ball(new Vector3(0, 0, -.06f), .12f, "#ffd46a", .95f, .1f).SU(S.Cap(Vector3.zero, new Vector3(0, 0, .08f), .06f, .08f, "#ffd46a", .9f), .04f), .06f);
            Field spike = S.Cone(Vector3.zero, .2f, .62f, .02f, "#ff2f8a", .85f, .35f); yield return new Model("spike").Add(spike.Move(new Vector3(-.26f, 0, .22f)).U(spike.Scale(1.15f).Move(new Vector3(.05f, 0, -.16f))).U(spike.Scale(.9f).Move(new Vector3(.3f, 0, .2f))).SU(S.Box(Vector3.zero, new Vector3(.5f, .06f, .5f), .05f, "#c4186a", .5f, .1f), .05f), .055f);
            yield return new Model("pan").Add(S.Cyl(new Vector3(0, .1f, 0), .5f, .62f, .1f, .04f, "#3a3f5c", .85f).Cut(S.Cyl(new Vector3(0, .16f, 0), .45f, .56f, .1f, .03f, "#565d82", .6f), .02f).U(S.Cap(new Vector3(.62f, .16f, 0), new Vector3(1.35f, .24f, 0), .06f, .08f, "#ff8d3d", .6f)), .06f);
            yield return new Model("pot").Add(S.Cyl(new Vector3(0, .3f, 0), .42f, .52f, .3f, .06f, "#ff9a5a", .4f).Cut(S.Cyl(new Vector3(0, .5f, 0), .4f, .42f, .16f, .03f, "#6b3d2a", .2f), .02f).U(S.Ell(new Vector3(.12f, .85f, 0), new Vector3(.11f, .42f, .2f), "#3fbf6a", .5f).Turn(0, 0, -16).Around(6)).U(S.Ell(new Vector3(0, .95f, 0), new Vector3(.16f, .5f, .16f), "#62d67f", .5f)), .06f);
            yield return new Model("jar").Add(S.Cyl(new Vector3(0, .42f, 0), .34f, .34f, .42f, .1f, "#ffffff", .95f, .1f), .07f).Add(S.Cyl(new Vector3(0, .9f, 0), .37f, .37f, .09f, .04f, "#fff4de", .6f).Keep(p => true, "#fff4de"), .06f);
            yield return new Model("lamp").Add(S.Cyl(new Vector3(0, 0, 0), .7f, .16f, .34f, .07f, "#ff6b57", .7f, .1f), .05f).Add(S.Ball(new Vector3(0, -.34f, 0), .26f, "#fff2c2", .5f, 3f), .08f).Add(S.Cap(new Vector3(0, .3f, 0), new Vector3(0, 4.1f, 0), .03f, .03f, "#8a5a6b", .3f), .07f);
            yield return new Model("coin").Add(S.Cyl(Vector3.zero, .26f, .26f, .055f, .04f, "#ffc21f", .95f, .3f).Turn(90, 0, 0).Paint((p, h) => { if (new Vector2(p.x, p.y).magnitude < .15f) h.c = X("#ffe77a"); return h; }), .045f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            sky.SetColor("_Top", X("#ff9d6b")); sky.SetColor("_Mid", X("#ffd9a0")); sky.SetColor("_Low", X("#ff8f7a")); sky.SetFloat("_Clouds", 0); sky.SetFloat("_Stars", 0); sky.SetFloat("_SunDisc", .25f);
            b.threshold.Override(1.05f); b.intensity.Override(.5f); v.intensity.Override(.16f); c.saturation.Override(8); c.contrast.Override(4);
        }
    }
}
