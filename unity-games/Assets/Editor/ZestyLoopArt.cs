using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>A sunny balcony: a wooden fork, a peeler, a bowl, a hedgehog, herbs in pots and roofs far away.</summary>
    public static class ZestyLoopArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Hit K(Hit h, string c, float g = .35f) { h.c = X(c); h.g = g; h.k = 1; return h; }
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        const string INK = "#2a1c1c", WOOD = "#c98848";

        public static IEnumerable<Model> Models()
        {
            // the hedgehog sits, looks along +Z, and is about one unit tall; its arms are apart
            Field body = S.Ell(V(0, .44f, .04f), V(.42f, .44f, .38f), "#f3cfa0", .25f).SU(S.Ell(V(0, .66f, .20f), V(.33f, .29f, .30f), "#f3cfa0", .25f), .08f).SU(S.Cone(Vector3.zero, .13f, .24f, .05f, "#f3cfa0", .25f).Turn(96, 0, 0).Move(V(0, .62f, .42f)), .08f);
            body = body.U(S.Ball(V(0, .635f, .68f), .062f, INK, .95f)).U(S.Ell(V(.17f, .04f, .22f), V(.12f, .07f, .17f), "#d99a68", .3f).MirX()).U(S.Ell(V(.21f, .56f, .42f), V(.075f, .05f, .045f), "#ff8f80", .2f).MirX()).U(S.Ell(V(.27f, .90f, .06f), V(.10f, .10f, .05f), "#d99a68", .3f).MirX());
            Field spikes = null; for (int i = 0; i < 64; i++) { float y = 1 - (i + .5f) / 32f, r = Mathf.Sqrt(1 - y * y), a = i * 2.39996f; var d = V(Mathf.Cos(a) * r, y, Mathf.Sin(a) * r); if (d.z > .12f + .25f * Mathf.Max(0, d.y) || d.y < -.72f) continue; var o = V(0, .50f, -.06f); var c = S.Cap(o + Vector3.Scale(d, V(.36f, .42f, .34f)), o + Vector3.Scale(d, V(.58f, .64f, .60f)) + Vector3.down * .03f, .10f, .016f, "#6a4028", .35f).Tint((p, k) => Color.Lerp(k, X("#d8a878"), Mathf.InverseLerp(.42f, .62f, (p - o).magnitude))); spikes = spikes == null ? c : spikes.U(c); }
            yield return new Model("hog").Add(P(body), .046f).Add(P(S.Ell(V(0, .50f, -.08f), V(.43f, .47f, .38f), "#6a4028", .3f).U(spikes)), .052f);
            yield return new Model("arm").Add(P(S.Cap(Vector3.zero, V(0, .23f, .02f), .062f, .075f, "#e8b888", .3f)), .034f);
            yield return new Model("eyes").Add(P(S.Ell(V(.125f, 0, 0), V(.050f, .064f, .035f), INK, .98f).MirX()), .018f).Add(P(S.Ball(V(.140f, .026f, .028f), .018f, "#ffffff", 1, 1.2f).MirX()), .011f);
            Field arc = p => { var q = new Vector2(Mathf.Abs(p.x) - .125f, p.y + .015f); float d = Mathf.Abs(q.magnitude - .055f), r = Mathf.Max(d, -q.y); return new Hit { d = Mathf.Sqrt(r * r + p.z * p.z) - .017f, c = X(INK), g = .5f, k = 1 }; }; yield return new Model("glad").Add(arc, .014f);

            // the peeler: its edge is at zero, the handle goes to the right
            yield return new Model("peeler").Add(P(S.Cap(V(.72f, -.02f, -.10f), V(1.75f, -.22f, -.42f), .13f, .165f, "#2fae7a", .75f).U(S.Cap(V(.70f, -.015f, -.10f), V(.80f, -.035f, -.13f), .15f, .15f, "#fff6e0", .6f)).U(S.Ball(V(1.80f, -.23f, -.435f), .10f, "#fff6e0", .6f))), .060f).Add(P(S.Cap(V(.70f, .10f, -.09f), V(.10f, .24f, .0f), .045f, .04f, "#dfe8ee", .98f).U(S.Cap(V(.70f, -.12f, -.09f), V(.10f, -.24f, .0f), .045f, .04f, "#dfe8ee", .98f)).U(S.Box(V(.045f, 0, .0f), V(.055f, .25f, .022f), .015f, "#f6fbff", 1, .12f))), .034f);
            // the stand: a turned foot, a long pole, and a crown of prongs that goes into the fruit
            yield return new Model("pole").Add(P(S.Cyl(V(0, -.5f, 0), .085f, .085f, .5f, .02f, WOOD, .4f)), .055f);
            yield return new Model("crown").Add(P(S.Cyl(V(0, -.14f, 0), .15f, .26f, .10f, .05f, WOOD, .45f).U(S.Cap(V(.20f, -.08f, 0), V(.20f, .22f, 0), .04f, .025f, "#e8edf0", .95f).Around(4)).U(S.Torus(V(0, -.25f, 0), .11f, .05f, "#2fae7a", .6f))), .038f);
            yield return new Model("foot").Add(P(S.Cyl(V(0, .10f, 0), .62f, .48f, .10f, .07f, WOOD, .4f).SU(S.Cyl(V(0, .28f, 0), .22f, .12f, .14f, .05f, WOOD, .4f), .10f).Tint((p, c) => c * (.85f + .3f * Mathf.PerlinNoise(p.x * 2 + 5, p.z * 12 + 5)))), .062f);
            yield return new Model("bowl").Add(P(S.Cyl(V(0, .36f, 0), .52f, 1.02f, .34f, .09f, "#fffaf0", .85f).Cut(S.Cyl(V(0, .54f, 0), .46f, .96f, .40f, .08f, "#eef6e6", .8f)).U(S.Cyl(V(0, .04f, 0), .50f, .56f, .05f, .03f, "#fffaf0", .8f)).Paint((p, h) => { float r = new Vector2(p.x, p.z).magnitude; return p.y > .40f && p.y < .52f && r > .74f ? K(h, "#2fae7a", .85f) : p.y > .30f && p.y < .345f && r > .6f ? K(h, "#ffb52e", .85f) : h; })), .075f);
            yield return new Model("table").Add(P(S.Box(V(0, -.14f, 0), V(5.2f, .14f, 1.7f), .06f, "#f0dcb8", .5f).Paint((p, h) => { if (p.y < -.05f) return K(h, "#c89a68"); bool a = Mathf.Repeat(p.x * .9f, 1) < .5f, b = Mathf.Repeat(p.z * .9f + .1f, 1) < .5f; return a && b ? K(h, "#4fc08c", .4f) : a || b ? K(h, "#8fcaa8", .4f) : h; })), .13f);
            // a layer of the pile: a band of peel lying in a wavy ring
            Field coil = p => { float a = Mathf.Atan2(p.z, p.x), R = .56f + .035f * Mathf.Sin(a * 5), y = p.y - .035f * Mathf.Sin(a * 3 + 1); float r = Mathf.Sqrt(p.x * p.x + p.z * p.z) - R; var q = new Vector2(Mathf.Abs(r * .92f + y * .4f) - .15f, Mathf.Abs(y * .92f - r * .4f) - .028f); return new Hit { d = (new Vector2(Mathf.Max(q.x, 0), Mathf.Max(q.y, 0)).magnitude + Mathf.Min(Mathf.Max(q.x, q.y), 0) - .022f) * .85f, c = r < -.05f ? X("#fff0c8") : Color.white, g = .55f, k = r < -.05f ? 1 : 0 }; }; yield return new Model("coil").Add(coil, .042f);

            // on the skin: +Z stands off the fruit, X is the way it travels; one unit long
            yield return new Model("leaf").Add(P(S.Ell(V(0, 0, .05f), V(.50f, .24f, .05f), "#2f9a3a", .5f).Paint((p, h) => Mathf.Abs(p.y) < .022f || Mathf.Abs(Mathf.Repeat(p.x * 5 + Mathf.Abs(p.y) * 3, 1) - .5f) < .07f ? K(h, "#a8e05a") : h).U(S.Cap(V(-.46f, 0, .05f), V(-.62f, .06f, .12f), .035f, .03f, "#7a5230"))).Turn(0, 0, 0), .040f);
            yield return new Model("knot").Add(P(S.Ell(V(0, 0, .03f), V(.44f, .27f, .17f), "#6a4326", .25f).Paint((p, h) => { float r = new Vector2(p.x * .62f, p.y).magnitude; return Mathf.Repeat(r * 13, 1) < .4f ? K(h, "#3e2414", .25f) : h; })), .042f);
            Field worm = null; for (int i = 0; i < 4; i++) { var b = S.Ball(V(-.36f + i * .235f, .035f * (i % 2 * 2 - 1), .12f), i == 3 ? .185f : .155f, i % 2 == 0 ? "#ffd23a" : "#ff8a3a", .5f); worm = worm == null ? b : worm.SU(b, .03f); }
            yield return new Model("worm").Add(P(worm.U(S.Cap(V(.38f, .14f, .20f), V(.44f, .27f, .26f), .018f, .018f, INK).U(S.Ball(V(.44f, .28f, .26f), .036f, "#ff5a6a"))).U(S.Cap(V(.28f, .16f, .20f), V(.27f, .29f, .24f), .018f, .018f, INK).U(S.Ball(V(.27f, .30f, .24f), .036f, "#ff5a6a")))), .036f).Add(P(S.Cap(V(.27f, .035f, .285f), V(.33f, .02f, .30f), .014f, .014f, INK).U(S.Cap(V(.39f, .02f, .295f), V(.45f, .035f, .27f), .014f, .014f, INK))), .013f);
            yield return new Model("stem").Add(P(S.Cap(V(0, -.05f, 0), V(.05f, .24f, 0), .055f, .045f, "#6a4a26", .3f)), .034f); yield return new Model("sprig").Add(P(S.Ell(V(.26f, .15f, 0), V(.27f, .035f, .13f), "#3fae3a", .5f).Turn(0, 0, 18)), .034f);
            yield return new Model("cap").Add(P(S.Cap(V(0, .02f, 0), V(.06f, .34f, 0), .14f, .10f, "#5f8a3a", .3f).SU(S.Ell(V(.22f, .0f, 0), V(.22f, .06f, .10f), "#5f8a3a", .3f).Around(6), .06f)), .045f);
            yield return new Model("slice").Add(P(S.Cyl(Vector3.zero, .5f, .5f, .07f, .035f, "#ffd21f", .6f).Turn(90, 0, 0).Paint((p, h) => { var q = new Vector2(p.x, p.y); float r = q.magnitude, a = Mathf.Repeat(Mathf.Atan2(q.y, q.x) / 6.28318f * 8, 1); return Mathf.Abs(p.z) > .055f && r < .44f ? r < .39f && r > .05f && a > .09f && a < .91f ? K(h, "#fff07a", .9f) : K(h, "#fffbe6", .5f) : h; })), .030f);

            // the balcony
            Field pot(string c) => S.Cyl(V(0, .30f, 0), .30f, .42f, .30f, .06f, c, .35f).U(S.Cyl(V(0, .56f, 0), .46f, .47f, .07f, .04f, c, .35f)); Field blob(float r, int n, string c, float spread, float y) { Field f = null; for (int i = 0; i < n; i++) { float a = i * 2.4f, q = Mathf.Sqrt((i + .5f) / n) * spread; var b = S.Ell(V(Mathf.Cos(a) * q, y + .22f * (1 - q / spread) + .10f * (i % 3), Mathf.Sin(a) * q), V(r, r * .62f, r), c, .35f).Tint((p, k) => k * (.75f + .5f * (p.y - y + .1f))); f = f == null ? b : f.SU(b, .02f); } return f; }
            yield return new Model("basil").Add(P(pot("#e07a4a")), .075f).Add(P(blob(.19f, 18, "#4fb83a", .50f, .82f)), .062f);
            Field ros = null; for (int i = 0; i < 9; i++) { float a = i * 2.4f, q = .07f * i % .3f; var c = S.Cap(V(Mathf.Cos(a) * q, .6f, Mathf.Sin(a) * q), V(Mathf.Cos(a) * (q + .28f), 1.35f + .16f * (i % 3), Mathf.Sin(a) * (q + .28f)), .085f, .05f, "#5a9a6a", .3f).Tint((p, k) => k * (.8f + .35f * Mathf.Sin(p.y * 40))); ros = ros == null ? c : ros.U(c); } yield return new Model("rosemary").Add(P(pot("#fff6e6")), .075f).Add(P(ros), .055f);
            Field tom = blob(.17f, 13, "#3f9a3a", .42f, .95f); for (int i = 0; i < 7; i++) { float a = i * .9f; tom = tom.U(S.Ball(V(Mathf.Cos(a) * .48f, .85f + .13f * (i % 3), Mathf.Sin(a) * .48f), .115f, "#ff3a2e", .9f)); } yield return new Model("tomato").Add(P(pot("#5aa8d8")), .075f).Add(P(tom.U(S.Cap(V(0, .5f, 0), V(0, 1.7f, 0), .035f, .035f, WOOD))), .055f);
            Field flo = blob(.15f, 9, "#4fa84a", .38f, .75f); for (int i = 0; i < 6; i++) { float a = i * 1.05f; var c = V(Mathf.Cos(a) * .36f, 1.12f + .16f * (i % 2), Mathf.Sin(a) * .36f); flo = flo.U(S.Ball(c, .17f, i % 2 == 0 ? "#ff6fae" : "#ffd84a", .4f)).U(S.Ball(c + V(0, .06f, -.13f), .07f, "#fffbe6", .4f)); } yield return new Model("flower").Add(P(pot("#ffcf4a")), .075f).Add(P(flo), .055f);
            yield return new Model("house").Add(S.Box(V(0, 1.2f, 0), V(1, 1.2f, .8f), .04f, "#ffffff", .1f).Paint((p, h) => p.z < -.7f && Mathf.Abs(Mathf.Repeat(p.x * 1.4f + .5f, 1) - .5f) < .2f && Mathf.Abs(Mathf.Repeat(p.y * 1.1f, 1) - .5f) < .26f ? K(h, "#5a7a9a") : h).U(P(S.Extrude(q => Mathf.Max(Mathf.Abs(q.x) * .55f + (q.y - 3.05f) * .83f, 2.36f - q.y), .95f, .05f, "#e8694a", .1f))).U(P(S.Box(V(.5f, 2.9f, .1f), V(.13f, .4f, .13f), .02f, "#d8a080"))), .15f);
            yield return new Model("hill").Add(S.Ell(Vector3.zero, V(3, 1.2f, 1), "#ffffff", .05f), .32f); yield return new Model("bird").Add(P(S.Ell(V(.32f, .06f, 0), V(.34f, .045f, .10f), "#ffffff", .2f).Turn(0, 0, 16).MirX().SU(S.Ell(Vector3.zero, V(.10f, .09f, .2f), "#ffffff", .2f), .05f)), .045f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            sky.SetColor("_Top", X("#1f7fd8")); sky.SetColor("_Mid", X("#7fcdee")); sky.SetColor("_Low", X("#e8f8e0")); sky.SetFloat("_Clouds", .9f); sky.SetColor("_CloudCol", X("#ffffff")); sky.SetFloat("_SunDisc", 0);
            b.threshold.Override(1.05f); b.intensity.Override(.5f); v.intensity.Override(.14f); c.saturation.Override(12); c.contrast.Override(8);
        }
    }
}
