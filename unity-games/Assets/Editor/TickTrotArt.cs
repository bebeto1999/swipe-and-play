using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>An attic playroom in the morning: painted tin toys with brass keys, a felt mouse, books, cushions, blocks and crayons.</summary>
    public static class TickTrotArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Hit K(Hit h, string c, float g = .35f) { h.c = X(c); h.g = g; h.k = 1; return h; }
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        const string W = "#ffffff", INK = "#2c1a24", RED = "#e83a2a", CREAM = "#fff0cc", MINT = "#3fc4a0", BRASS = "#f2b434", BLUE = "#5a6cf0";

        /// <summary>A round eye that looks forward and out, like painted tin.</summary>
        static Field Eye(Vector3 at, float r) => P(S.Ball(at, r, "#fffdf4", .9f).U(S.Ball(at + V(.25f, .1f, .55f) * r, r * .66f, INK, .98f)).U(S.Ball(at + V(.45f, .55f, 1.05f) * r, r * .22f, W, 1, 1f)).MirX());
        /// <summary>The seam where two halves of tin meet, with small rivets.</summary>
        static Field Seam(Field f, string c) => f.Paint((p, h) => Mathf.Abs(p.x) < .024f ? K(h, c, .8f) : h);

        public static IEnumerable<Model> Models()
        {
            Field ele = S.Ell(V(0, 1.02f, -.10f), V(.98f, .74f, 1.22f), RED, .88f).SU(S.Ball(V(0, 1.18f, 1.12f), .60f, RED, .88f), .10f).SU(S.Cap(V(0, 1.02f, 1.55f), V(0, .55f, 1.98f), .22f, .17f, RED, .88f), .08f).SU(S.Cap(V(0, .55f, 1.98f), V(0, .50f, 2.22f), .17f, .15f, RED, .88f), .05f);
            ele = ele.Paint((p, h) => { var s = V(p.x * .95f, 0, p.z + .10f); float r = s.magnitude; if (p.y > 1.15f && p.z < .75f) { if (r < .54f) return K(h, MINT, .85f); if (r < .72f) return K(h, CREAM, .85f); } if (p.z > 1.5f && Mathf.Repeat(p.z * 5.5f, 1) < .28f) return K(h, "#b8281c", .8f); return Mathf.Abs(p.x) < .024f && p.z < .8f ? K(h, "#b8281c", .8f) : h; });
            yield return new Model("ele").Add(P(ele), .075f).Add(P(S.Ell(V(.80f, 1.28f, .92f), V(.46f, .52f, .09f), RED, .85f).Paint((p, h) => { var q = new Vector2((p.x - .82f) / .33f, (p.y - 1.26f) / .38f); return q.sqrMagnitude < 1 ? K(h, "#ff9a7a", .7f) : h; }).MirX()), .062f).Add(P(S.Cap(V(.27f, .86f, 1.58f), V(.40f, .74f, 1.92f), .085f, .03f, CREAM, .8f).MirX().U(S.Cap(V(0, 1.0f, -1.28f), V(.08f, .62f, -1.5f), .05f, .035f, RED, .8f)).U(S.Ball(V(.08f, .58f, -1.5f), .085f, CREAM, .4f))), .045f).Add(Eye(V(.30f, 1.34f, 1.60f), .12f), .032f);
            yield return new Model("eleleg").Add(P(S.Cyl(V(0, -.32f, 0), .27f, .24f, .38f, .08f, RED, .88f).Paint((p, h) => p.y < -.56f ? K(h, CREAM, .8f) : h)), .065f);

            Field duck = S.Ell(V(0, .84f, -.08f), V(.68f, .52f, .92f), MINT, .88f).SU(S.Cap(V(0, 1.0f, .55f), V(0, 1.42f, .70f), .28f, .30f, MINT, .88f), .12f).U(S.Ball(V(0, 1.55f, .74f), .40f, MINT, .88f)).SU(S.Cone(V(0, .95f, -.72f), .28f, .62f, .06f, MINT, .85f).Turn(0, 0, 0), .14f).Paint((p, h) => p.y > 1.13f && p.y < 1.23f && p.z > .15f ? K(h, CREAM, .85f) : Mathf.Abs(p.x) < .022f ? K(h, "#249078", .8f) : h);
            yield return new Model("duck").Add(P(duck), .062f).Add(P(S.Ell(V(.64f, .90f, -.14f), V(.14f, .30f, .56f), "#249a80", .85f).Paint((p, h) => Mathf.Repeat(p.z * 4.2f + p.y * 1.5f, 1) < .2f ? K(h, CREAM, .7f) : h).MirX()), .055f).Add(P(S.Ell(V(0, 1.50f, 1.16f), V(.24f, .055f, .27f), "#ff9a1c", .8f).U(S.Ell(V(0, 1.42f, 1.12f), V(.20f, .045f, .21f), "#f07a10", .8f))), .040f).Add(Eye(V(.24f, 1.66f, 1.02f), .10f), .028f);
            yield return new Model("duckleg").Add(P(S.Cap(V(0, .05f, 0), V(0, -.36f, 0), .075f, .07f, "#ff9a1c", .7f).U(S.Ell(V(0, -.41f, .12f), V(.20f, .055f, .26f), "#ff9a1c", .7f))), .042f);

            Field frog = S.Ell(V(0, .62f, -.02f), V(.72f, .47f, .84f), BLUE, .88f).SU(S.Ell(V(0, .74f, .52f), V(.56f, .34f, .42f), BLUE, .88f), .08f).Paint((p, h) => { if (p.y < .50f) return K(h, "#ffe28a", .8f); var q = V(Mathf.Repeat(p.x * 2.1f + .5f, 1) - .5f, 0, Mathf.Repeat(p.z * 2.1f, 1) - .5f); return p.y > .82f && q.magnitude < .23f ? K(h, "#ffcf3a", .85f) : p.z > .72f && Mathf.Abs(p.y - .66f - p.x * p.x * .22f) < .020f ? K(h, INK, .6f) : h; });
            yield return new Model("frog").Add(P(frog), .062f).Add(P(S.Ball(V(.33f, 1.05f, .50f), .20f, BLUE, .88f).MirX()), .05f).Add(P(S.Ball(V(.36f, 1.09f, .63f), .125f, "#fffdf4", .9f).U(S.Ell(V(.37f, 1.09f, .735f), V(.055f, .085f, .04f), INK, .98f)).MirX()), .030f);
            yield return new Model("frogleg").Add(P(S.Ell(V(0, -.05f, 0), V(.17f, .26f, .38f), BLUE, .88f).U(S.Ell(V(.05f, -.27f, .20f), V(.17f, .055f, .30f), "#ffcf3a", .7f))), .050f);

            // the key in the toy's back: a stem and two round ears of brass
            yield return new Model("key").Add(P(S.Cyl(V(0, .26f, 0), .085f, .075f, .30f, .03f, BRASS, .95f).U(S.Cyl(V(0, .03f, 0), .17f, .14f, .05f, .03f, "#c88a1c", .9f)).U(S.Torus(Vector3.zero, .27f, .095f, BRASS, .95f).Turn(90, 0, 0).Move(V(.29f, .86f, 0)).MirX()).U(S.Ball(V(0, .72f, 0), .13f, BRASS, .95f))), .044f);

            // the mouse: grey felt with seams, pink ears, a red scarf; its tail and the scarf's end move
            Field mouse = S.Ell(V(0, .34f, 0), V(.27f, .34f, .25f), "#8d8e9c", .05f).SU(S.Ball(V(0, .80f, .05f), .27f, "#8d8e9c", .05f), .05f).SU(S.Cone(Vector3.zero, .14f, .20f, .05f, "#a4a5b2", .05f).Turn(92, 0, 0).Move(V(0, .75f, .22f)), .06f).Paint((p, h) => { if (Mathf.Abs(p.x) < .014f && p.y > .5f && Mathf.Repeat(p.y * 11 + p.z * 11, 1) < .55f) return K(h, "#5c5d6c", .05f); var q = V(p.x - .11f, p.y - .30f, 0); return p.z < -.1f && Mathf.Abs(q.x) < .10f && Mathf.Abs(q.y) < .10f ? K(h, Mathf.Abs(q.x) > .075f || Mathf.Abs(q.y) > .075f ? "#fff0cc" : "#5aa8d8", .05f) : h; });
            yield return new Model("mouse").Add(P(mouse), .036f).Add(P(S.Ell(V(.25f, 1.06f, .0f), V(.21f, .22f, .055f), "#8d8e9c", .05f).Paint((p, h) => { var q = new Vector2(p.x - .25f, p.y - 1.06f); return q.magnitude < .145f ? K(h, "#ff9db0", .1f) : h; }).MirX()), .030f).Add(P(S.Torus(V(0, .575f, .03f), .20f, .075f, RED, .1f).U(S.Ball(V(0, .57f, -.20f), .085f, RED, .1f))), .030f).Add(P(S.Ball(V(0, .76f, .43f), .045f, "#ff6a8a", .6f).U(S.Ball(V(.12f, .87f, .275f), .042f, INK, .95f).MirX())), .018f).Add(P(S.Cap(V(.12f, .06f, .05f), V(.13f, .02f, .16f), .085f, .075f, "#a4a5b2", .05f).MirX()), .03f);
            yield return new Model("paw").Add(P(S.Cap(Vector3.zero, V(0, .22f, 0), .06f, .065f, "#a4a5b2", .05f)), .028f);
            yield return new Model("scarf").Add(P(S.Box(V(0, 0, -.13f), V(.085f, .025f, .15f), .024f, RED, .1f).Paint((p, h) => Mathf.Repeat(p.z * 6.7f, 1) < .3f ? K(h, CREAM, .1f) : h)), .026f); yield return new Model("tail").Add(P(S.Cap(Vector3.zero, V(0, 0, -.16f), .032f, .028f, "#ff9db0", .2f)), .020f);
            yield return new Model("plane").Add(P(S.Extrude(q => Mathf.Max(Mathf.Abs(q.y - Mathf.Abs(q.x) * .25f) - .022f, Mathf.Abs(q.x) - 1.05f), 1.2f, .01f, "#fffaf0", .2f).Paint((p, h) => { h.d = Mathf.Max(h.d, (Mathf.Abs(p.x) * 1.15f + (p.z - 1.2f) * .5f) * .85f); return Mathf.Repeat(p.z * 5, 1) < .10f ? K(h, "#9ac0e8", .2f) : h; }).U(S.Box(V(0, -.16f, -.2f), V(.02f, .18f, .9f), .01f, "#f0e6d0", .2f))), .058f);

            // things in the room. "book" stands on its tail edge, spine towards -X; they take a tint
            yield return new Model("book").Add(S.Box(V(0, .5f, 0), V(.16f, .5f, .36f), .025f, W, .4f).Cut(S.Box(V(0, .5f, .06f), V(.115f, .60f, .36f), .01f, "#fff4d8", .1f).Paint((p, h) => { h.k = 1; return h; })).U(P(S.Box(V(0, .5f, .02f), V(.112f, .47f, .32f), .01f, "#fff4d8", .05f))).Paint((p, h) => p.z < -.33f && (Mathf.Abs(p.y - .80f) < .03f || Mathf.Abs(p.y - .20f) < .03f) ? K(h, BRASS, .9f) : h), .048f);
            yield return new Model("cushion").Add(((Field)(p => { var q = V(Mathf.Abs(p.x), p.y, Mathf.Abs(p.z)); float pinch = Mathf.Clamp01(Mathf.Max(q.x, q.z)); float th = .34f * (1 - .72f * pinch * pinch * pinch) + .02f; float e = Mathf.Max(Mathf.Max(q.x, q.z) - 1 + .10f * (1 - q.x * q.z), Mathf.Abs(p.y) - th); return new Hit { d = e * .7f, c = Color.white, g = .12f }; })).Paint((p, h) => Mathf.Max(Mathf.Abs(p.x), Mathf.Abs(p.z)) > .86f && Mathf.Abs(p.y) < .06f ? K(h, CREAM, .1f) : new Vector2(p.x, p.z).magnitude < .10f ? K(h, CREAM, .3f) : h), .072f);
            yield return new Model("cube").Add(S.Box(Vector3.zero, V(.5f, .5f, .5f), .06f, "#f0c890", .35f).Paint((p, h) => { var a = V(Mathf.Abs(p.x), Mathf.Abs(p.y), Mathf.Abs(p.z)); float u, v; if (a.x > a.y && a.x > a.z) { u = p.z; v = p.y; } else if (a.y > a.z) { u = p.x; v = p.z; } else { u = p.x; v = p.y; } float m = Mathf.Max(Mathf.Abs(u), Mathf.Abs(v)); if (m > .36f && m < .43f) { h.c = Color.white; return h; } float r = Mathf.Sqrt(u * u + v * v), an = Mathf.Atan2(u, v); if (r < .26f * (.72f + .28f * Mathf.Cos(an * 5))) { h.c = Color.white; return h; } h.k = 1; return h; }), .046f);
            yield return new Model("crayon").Add(S.Cyl(V(0, 0, 0), .15f, .15f, .62f, .02f, W, .4f).U(S.Cyl(V(0, .72f, 0), .12f, .05f, .12f, .02f, W, .3f)).Paint((p, h) => Mathf.Abs(Mathf.Abs(p.y) - .44f) < .03f ? K(h, INK, .3f) : Mathf.Abs(p.y) < .52f ? h : new Hit { d = h.d, c = new Color(.86f, .86f, .86f), g = .3f }), .042f);
            yield return new Model("drum").Add(P(S.Cyl(V(0, .5f, 0), .80f, .80f, .46f, .03f, "#2f6fd8", .6f).U(S.Cyl(V(0, .06f, 0), .88f, .88f, .08f, .04f, BRASS, .9f)).U(S.Cyl(V(0, .94f, 0), .88f, .88f, .08f, .04f, BRASS, .9f)).Paint((p, h) => { if (p.y > .99f) return K(h, CREAM, .4f); float a = Mathf.Repeat(Mathf.Atan2(p.z, p.x) / 6.2832f * 8, 1), z = Mathf.Abs(a - .5f) * 2; return p.y > .15f && p.y < .86f && Mathf.Abs((p.y - .15f) / .71f - z) < .07f ? K(h, CREAM, .5f) : h; })), .070f);
            yield return new Model("ball").Add(P(S.Ball(Vector3.zero, .7f, RED, .7f).Paint((p, h) => { float a = Mathf.Repeat(Mathf.Atan2(p.z, p.x) / 6.2832f * 6, 1); return Mathf.Abs(p.y) > .60f ? K(h, BRASS, .7f) : a < .33f ? K(h, CREAM, .7f) : a < .66f ? K(h, MINT, .7f) : h; })), .075f);
            yield return new Model("beam").Add(P(S.Box(V(0, 0, 0), V(.32f, 5.6f, .30f), .05f, "#b8804a", .2f).Paint((p, h) => { h.c *= .88f + .24f * Mathf.PerlinNoise(p.x * 9 + 3, p.y * .7f + 9); return h; })), .21f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            sky.SetColor("_Top", X("#e8a848")); sky.SetColor("_Mid", X("#ffe2a0")); sky.SetColor("_Low", X("#ffd890")); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0);
            b.threshold.Override(1.0f); b.intensity.Override(.55f); v.intensity.Override(.20f); c.saturation.Override(10); c.contrast.Override(10);
        }
    }
}
