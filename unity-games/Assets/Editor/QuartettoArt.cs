using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Four little singers in evening dress (a walrus, a frog, a cat, a canary), each with a closed and an open mouth, and the tiles. They look along -z.</summary>
    public static class QuartettoArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Hit K(Hit h, string c, float g = .4f, float e = 0) { h.c = X(c); h.k = 1; h.g = g; h.e = e; return h; }
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        static Field Eyes(float x, float y, float z, float r) => S.Ball(V(x, y, z), r, "#1c1026", .95f).MirX().U(S.Ball(V(x + r * .3f, y + r * .4f, z - r * .75f), r * .34f, "#ffffff", .5f, .5f)).U(S.Ball(V(-x + r * .3f, y + r * .4f, z - r * .75f), r * .34f, "#ffffff", .5f, .5f));
        static Field Bow(float y, float z, string c) => S.Ell(V(.11f, y, z), V(.10f, .075f, .05f), c, .7f).MirX().U(S.Ball(V(0, y, z - .02f), .045f, c, .7f));
        static Field Mouth(float y, float z, float w, float h) => S.Ell(V(0, y, z), V(w, h, .10f), "#5a1024", .4f).Paint((p, q) => p.y < y - h * .35f ? K(q, "#ff6a7c", .6f) : q);

        static Field Walrus(bool open)
        {
            Field b = S.Ell(V(0, .42f, 0), V(.46f, .46f, .40f), "#5f7fd0", .35f).SU(S.Ell(V(0, .92f, 0), V(.38f, .34f, .34f), "#6f90e0", .35f), .12f).Paint((p, h) => p.z < -.12f && p.y < .66f && Mathf.Abs(p.x) < .16f + (.66f - p.y) * .1f ? K(h, "#fff8ee", .4f) : h);
            b = b.SU(S.Ell(V(.42f, .46f, -.08f), V(.10f, .25f, .12f), "#4f6cbc", .35f).Turn(0, 0, 8).MirX(), .05f);
            if (open) b = b.U(Mouth(.72f, -.27f, .13f, .11f)); b = b.U(S.Cap(V(.11f, .78f, -.34f), V(.12f, open ? .52f : .56f, -.37f), .045f, .018f, "#fffdf2", .8f).MirX());
            return P(b.SU(S.Ell(V(.11f, .83f, -.31f), V(.15f, .10f, .10f), "#b9cdf6", .4f).MirX(), .02f).U(S.Ell(V(0, .92f, -.36f), V(.07f, .05f, .05f), "#2a1e4a", .9f)).U(Eyes(.16f, 1.03f, -.28f, .055f)).U(Bow(.60f, -.37f, "#e8274a")));
        }
        static Field Frog(bool open)
        {
            Field b = S.Ell(V(0, .36f, 0), V(.36f, .38f, .32f), "#35b04a", .5f).SU(S.Ell(V(0, .82f, 0), V(.44f, .28f, .34f), "#4cd05e", .55f), .10f).SU(S.Ball(V(.22f, 1.07f, -.04f), .14f, "#4cd05e", .55f).MirX(), .04f).Paint((p, h) => p.z < -.08f && p.y < .60f && Mathf.Abs(p.x) < .20f ? K(h, "#fff8ee", .4f) : h);
            b = b.SU(S.Ell(V(.28f, .06f, -.12f), V(.17f, .07f, .20f), "#2f9c42", .4f).MirX(), .04f); b = open ? b.U(Mouth(.76f, -.27f, .23f, .14f)) : b.Paint((p, h) => p.z < 0 && Mathf.Abs(p.y - .76f - p.x * p.x * .7f) < .016f && Mathf.Abs(p.x) < .30f ? K(h, "#14522a", .3f) : h);
            return P(b.U(S.Ball(V(.22f, 1.09f, -.12f), .098f, "#ffffff", .8f).MirX()).U(Eyes(.22f, 1.09f, -.19f, .055f)).U(S.Ell(V(.33f, .80f, -.23f), V(.07f, .045f, .04f), "#ff9a8a", .3f).MirX()).U(Bow(.53f, -.33f, "#8a3ae0")));
        }
        static Field Cat(bool open)
        {
            Field b = S.Ell(V(0, .38f, 0), V(.30f, .40f, .28f), "#ff8a2a", .3f).SU(S.Ell(V(0, .86f, 0), V(.36f, .31f, .31f), "#ff9a3a", .3f), .08f).SU(S.Cone(V(.22f, 1.06f, 0), .13f, .27f, .03f, "#ff8a2a", .3f).MirX(), .03f);
            b = b.Paint((p, h) => p.y > .98f && p.z < -.02f && Mathf.Abs(Mathf.Abs(p.x) - .225f) < .06f - (p.y - 1.06f) * .2f && p.y > 1.10f ? K(h, "#ffb9b0", .3f) : p.z < -.10f && p.y < .60f && Mathf.Abs(p.x) < .15f ? K(h, "#fff8ee", .4f) : p.y > .98f && p.z < .1f && Mathf.Abs(p.x) < .15f && Mathf.Repeat(p.x * 10 + .5f, 1) < .42f ? K(h, "#c8540e", .3f) : h);
            b = b.SU(S.Ell(V(.08f, .77f, -.28f), V(.10f, .075f, .06f), "#fff4e4", .3f).MirX(), .015f); if (open) b = b.U(Mouth(.675f, -.27f, .10f, .10f));
            return P(b.U(S.Ell(V(0, .82f, -.345f), V(.04f, .03f, .03f), "#ff5a78", .8f)).U(Eyes(.16f, .93f, -.26f, .062f)).U(S.Cap(V(.17f, .78f, -.31f), V(.42f, .82f, -.26f), .009f, .007f, "#ffffff", .3f).MirX()).U(S.Cap(V(.17f, .74f, -.31f), V(.41f, .71f, -.26f), .009f, .007f, "#ffffff", .3f).MirX()).U(Bow(.565f, -.29f, "#1fa8c8")));
        }
        static Field Bird(bool open)
        {
            Field b = S.Ell(V(0, .52f, 0), V(.38f, .46f, .34f), "#ff6fb4", .35f).SU(S.Ell(V(0, .90f, 0), V(.29f, .27f, .27f), "#ff86c2", .35f), .10f).SU(S.Cap(V(0, 1.12f, 0), V(.06f, 1.36f, .04f), .05f, .025f, "#e63d8e", .3f), .03f).SU(S.Cap(V(-.03f, 1.12f, 0), V(-.12f, 1.29f, .04f), .045f, .02f, "#e63d8e", .3f), .03f);
            b = b.SU(S.Ell(V(.35f, .52f, .02f), V(.09f, .27f, .18f), "#ea4f9c", .35f).Turn(0, 0, -6).MirX(), .03f).Paint((p, h) => p.z < -.1f && p.y < .66f && new Vector2(p.x / .2f, (p.y - .42f) / .25f).magnitude < 1 ? K(h, "#fff8ee", .4f) : h);
            Field beak = open ? S.Cone(Vector3.zero, .095f, .17f, .02f, "#ff7a1a", .7f).Turn(-70, 0, 0).Move(V(0, .92f, -.22f)).U(S.Cone(Vector3.zero, .08f, .13f, .02f, "#f0600a", .7f).Turn(-122, 0, 0).Move(V(0, .82f, -.22f))).U(Mouth(.865f, -.21f, .075f, .06f)) : S.Cone(Vector3.zero, .095f, .19f, .02f, "#ff7a1a", .7f).Turn(-92, 0, 0).Move(V(0, .87f, -.22f));
            return P(b.U(beak).U(Eyes(.125f, .98f, -.215f, .055f)).U(S.Ell(V(.20f, .87f, -.20f), V(.05f, .035f, .03f), "#ffc0d8", .3f).MirX()).U(S.Cap(V(.09f, .05f, -.03f), V(.10f, .03f, -.16f), .04f, .035f, "#ff7a1a", .4f).MirX()).U(Bow(.70f, -.335f, "#ffd348")));
        }
        static float Sym(Vector2 p) { float head = new Vector2((p.x + .07f) / 1.25f, p.y + .10f).magnitude - .085f, stem = Mathf.Max(Mathf.Abs(p.x - .025f) - .018f, Mathf.Abs(p.y - .05f) - .16f), flag = Mathf.Max(Mathf.Abs(p.y - .17f + p.x * .5f) - .035f, Mathf.Abs(p.x - .08f) - .07f); return Mathf.Min(head, Mathf.Min(stem, flag)); }
        static float Star(Vector2 p) { float s = Mathf.PI * 2 / 5, a = Mathf.Atan2(p.x, p.y); a = Mathf.Abs(Mathf.Repeat(a + s / 2, s) - s / 2); var u = p.magnitude * new Vector2(Mathf.Cos(a), Mathf.Sin(a)); return Vector2.Dot(u - new Vector2(.19f, 0), new Vector2(.64f, .768f)) - .015f; }
        static Field Soft(Field f, float k) => p => { var h = f(p); h.k = k; return h; };
        static Field Top(Func<Vector2, float> f, float y, string c) { var g = S.Extrude(f, .025f, .012f, c, .6f, .35f); return p => { var h = g(new Vector3(p.x, p.z, p.y - y)); h.k = 1; return h; }; }

        public static IEnumerable<Model> Models()
        {
            for (int i = 0; i < 2; i++) { bool o = i == 1; string n = o ? "o" : ""; yield return new Model("s0" + n).Add(Walrus(o), .048f); yield return new Model("s1" + n).Add(Frog(o), .048f); yield return new Model("s2" + n).Add(Cat(o), .044f); yield return new Model("s3" + n).Add(Bird(o), .044f); }
            Field body = Soft(S.Box(V(0, .08f, 0), V(.43f, .09f, .27f), .085f, "#ffffff", .95f), 0).Paint((p, h) => { h.c = Color.white * Mathf.Lerp(.62f, 1.06f, Mathf.Clamp01(p.y * 6 + .1f)); h.e = .10f; return h; });
            yield return new Model("tile").Add(body, .05f).Add(Top(Sym, .175f, "#ffffff"), .024f);
            yield return new Model("gold").Add(P(S.Box(V(0, .08f, 0), V(.40f, .09f, .27f), .085f, "#ffb400", .95f, .15f)), .05f).Add(Top(Star, .175f, "#fffbe0"), .026f);
            yield return new Model("knob").Add(Soft(S.Cyl(V(0, .08f, 0), .30f, .27f, .08f, .07f, "#ffffff", .95f, .1f), 0), .05f).Add(P(S.Torus(V(0, .155f, 0), .17f, .028f, "#ffffff", .6f, .35f)), .036f);
            yield return new Model("note").Add(P(S.Extrude(p => Sym(p), .05f, .03f, "#ffffff", .7f, .6f)), .03f);
            yield return new Model("heart").Add((S.Extrude(q => { var p = new Vector2(Mathf.Abs(q.x), q.y + .36f) / .74f; float d = p.x + p.y > 1 ? (p - new Vector2(.25f, .75f)).magnitude - Mathf.Sqrt(2) / 4 : Mathf.Sqrt(Mathf.Min((p - new Vector2(0, 1)).sqrMagnitude, (p - Vector2.one * .5f * Mathf.Max(p.x + p.y, 0)).sqrMagnitude)) * Mathf.Sign(p.x - p.y); return d * .74f - .02f; }, .13f, .10f, "#ffffff", .12f)), .05f);
            yield return new Model("bar").Add(Soft(p => { var h = S.Box(V(0, .05f, 0), V(.5f, .05f, .7f), .04f, "#ffffff", .9f, .12f)(p); h.d = Mathf.Max(h.d, Mathf.Abs(p.z) - .5f); return h; }, 0), .1f);
            yield return new Model("stage").Add(P(S.Box(V(0, -.5f, 0), V(4.0f, .5f, 1.6f), .06f, "#7a3a1c", .5f).Paint((p, h) => p.z < -1.4f ? K(h, Mathf.Abs(p.y + .10f) < .06f ? "#ffc84a" : Mathf.Repeat(p.x * 2, 1) < .5f ? "#8e1636" : "#a81e44", .6f) : Mathf.Repeat(p.x * 2.5f, 1) < .05f ? K(h, "#4c200e") : h)), .11f).Add(P(p => { float x = Mathf.Repeat(p.x + .25f, .5f) - .25f; return new Hit { d = Mathf.Max((V(x, p.y - .03f, p.z + 1.5f)).magnitude - .075f, Mathf.Abs(p.x) - 3.7f), c = X("#fff2b0"), g = .5f, e = .9f, k = 1 }; }), .06f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, X("#1a0f2e")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); sky.SetFloat("_Bend", 0);
            b.threshold.Override(1.0f); b.intensity.Override(.8f); v.intensity.Override(.24f); c.saturation.Override(10); c.contrast.Override(8);
        }
    }
}
