using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>The keeper, the beach stadium and the shellfish who came to watch. Everything looks along +Z.</summary>
    public static class OctogoalArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Hit K(Hit h, string c, float g = .4f, float e = 0) { h.c = X(c); h.k = 1; h.g = g; h.e = e; return h; }
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });

        public static IEnumerable<Model> Models()
        {
            // The keeper's head sits on the round skirt its arms grow from.
            var head = S.Ell(new Vector3(0, .92f, -.02f), new Vector3(.72f, .72f, .66f), "#ff6f73", .6f).SU(S.Ell(new Vector3(0, -.08f, 0), new Vector3(.66f, .56f, .60f), "#ff6f73", .6f), .32f).Paint((p, h) =>
            {
                h.k = 1; float spots = 9; foreach (var q in new[] { new Vector4(.42f, 1.36f, .1f, .11f), new Vector4(.2f, 1.55f, .05f, .07f), new Vector4(-.46f, 1.3f, .0f, .09f), new Vector4(-.3f, 1.52f, -.2f, .12f), new Vector4(.58f, 1.05f, -.2f, .1f) }) spots = Mathf.Min(spots, (p - (Vector3)q).magnitude - q.w - .06f);
                h.c = Color.Lerp(X("#ff9d8c"), X("#ff5f70"), Mathf.Clamp01(p.y * .7f + .2f)); if (spots < 0) h.c = X("#ff9f94"); return h;
            });
            var band = S.Ell(new Vector3(0, .92f, -.02f), new Vector3(.755f, .755f, .695f), "#ffffff", .3f).Paint((p, h) => { float y = p.y - 1.17f - p.z * .12f; h.d = Mathf.Max(h.d, Mathf.Abs(y) - .085f); h.c = Mathf.Abs(y) < .03f ? X("#16b3b0") : X("#fffaf0"); return h; });
            yield return new Model("head").Add(head, .072f).Add(P(band), .05f);
            var white = S.Ell(new Vector3(.27f, .90f, .52f), new Vector3(.215f, .245f, .15f), "#ffffff", .95f, .14f).MirX(); yield return new Model("whites").Add(P(white), .05f); yield return new Model("pupil").Add(P(S.Ell(Vector3.zero, new Vector3(.095f, .125f, .06f), "#241434", .98f)), .034f).Add(P(S.Ball(new Vector3(.03f, .05f, .045f), .032f, "#ffffff", 1, 1.4f)), .02f);
            yield return new Model("lid").Add(P(S.Ell(new Vector3(.27f, .905f, .52f), new Vector3(.232f, .262f, .165f), "#ff7f80", .6f).MirX().Paint((p, h) => { h.d = Mathf.Max(h.d, .90f - p.y + .02f); return h; })), .045f);
            Field arc(float up, float w) => p => { var q = new Vector2(p.x, p.y - .50f); float d = Mathf.Abs(new Vector2(q.x, q.y - up * .1f).magnitude - w), cut = up * q.y; float r = Mathf.Max(d, cut); return new Hit { d = Mathf.Sqrt(r * r + (p.z - .60f) * (p.z - .60f)) - .034f, c = X("#7a1f45"), g = .5f, k = 1 }; };
            yield return new Model("grin").Add(arc(1, .16f), .028f); yield return new Model("sad").Add(arc(-1, .14f), .028f); yield return new Model("oh").Add(P(S.Ell(new Vector3(0, .46f, .59f), new Vector3(.10f, .12f, .06f), "#7a1f45", .5f)), .032f);
            // One glove for every arm: the thumb on +X.
            Field glove = S.Ell(new Vector3(0, .10f, 0), new Vector3(.20f, .20f, .13f), "#ffffff", .5f); for (int i = 0; i < 3; i++) glove = glove.SU(S.Cap(new Vector3((i - 1) * .10f, .18f, 0), new Vector3((i - 1) * .125f, .34f - Mathf.Abs(i - 1) * .03f, .01f), .066f, .06f, "#ffffff", .5f), .025f); glove = glove.SU(S.Cap(new Vector3(.12f, .08f, .02f), new Vector3(.25f, .17f, .04f), .062f, .055f, "#ffffff", .5f), .03f);
            glove = glove.Paint((p, h) => p.z > .085f && new Vector2(p.x, p.y - .1f).magnitude < .1f ? K(h, "#fffaf0") : h); var cuff = P(S.Torus(new Vector3(0, -.06f, 0), .135f, .05f, "#fffaf0", .4f)); yield return new Model("gloveR").Add(glove, .042f).Add(cuff, .038f); yield return new Model("gloveL").Add(p => glove(new Vector3(-p.x, p.y, p.z)), .042f).Add(cuff, .038f);
            // It keeps goal out of a bucket of sea water.
            yield return new Model("bucket").Add(P(S.Cyl(new Vector3(0, .36f, 0), .44f, .58f, .36f, .05f, "#16b3b0", .8f).U(S.Torus(new Vector3(0, .70f, 0), .58f, .055f, "#fffaf0", .7f)).Tint((p, c) => Mathf.Abs(p.y - .34f) < .06f ? X("#ffc72e") : c)), .066f);
            string[] gore = { "#ff7a2e", "#fffaf0", "#ff7a2e", "#fffaf0", "#ffb52e", "#fffaf0" }; yield return new Model("ball").Add(P(S.Ball(Vector3.zero, 1, "#ffffff", .85f).Tint((p, c) => Mathf.Abs(p.y) > .93f ? X("#16b3b0") : X(gore[(int)Mathf.Repeat(Mathf.Atan2(p.z, p.x) / 6.2832f * 6, 6)]))), .115f);
            yield return new Model("hoop").Add(S.Torus(Vector3.zero, .80f, .075f, "#ffffff", .95f, .5f).Turn(90, 0, 0), .058f);
            yield return new Model("post").Add(S.Cyl(Vector3.zero, .12f, .12f, .5f, .02f, "#ffffff", .7f), .06f);

            // The crowd.
            var crab = S.Ell(new Vector3(0, .24f, 0), new Vector3(.34f, .21f, .24f), "#ffffff", .5f).U(S.Cap(new Vector3(.13f, .36f, .06f), new Vector3(.15f, .54f, .09f), .035f, .035f, "#ffffff", .5f).MirX()).SU(S.Ball(new Vector3(.46f, .40f, .06f), .12f, "#ffffff", .5f).Cut(S.Box(new Vector3(.46f, .52f, .06f), new Vector3(.035f, .1f, .2f), .01f, "#ffffff")).MirX(), .03f).SU(S.Cap(new Vector3(.28f, .24f, .04f), new Vector3(.44f, .32f, .06f), .05f, .05f, "#ffffff", .5f).MirX(), .04f);
            yield return new Model("crab").Add(crab, .062f).Add(P(S.Ball(new Vector3(.15f, .58f, .1f), .085f, "#ffffff", .9f, .1f).MirX().Paint((p, h) => { if (new Vector2(Mathf.Abs(p.x) - .145f, p.y - .58f).magnitude < .045f && p.z > .1f) h.c = X("#241434"); return h; })), .034f);
            Field star = p => { float a = Mathf.Atan2(p.x, p.y - .38f), r = new Vector2(p.x, p.y - .38f).magnitude, s = 6.2832f / 5; a -= s * Mathf.Round(a / s); var q = new Vector2(Mathf.Cos(a), Mathf.Abs(Mathf.Sin(a))) * r; float t = Mathf.Clamp01(q.x / .38f), w = Mathf.Lerp(.17f, .055f, t); float d = new Vector3(q.x - Mathf.Clamp(q.x, 0, .36f), q.y, p.z * 1.5f).magnitude - w; return new Hit { d = d * .8f, c = Color.white, g = .3f }; };
            yield return new Model("star").Add(star, .058f).Add(P(S.Ell(new Vector3(.065f, .43f, .10f), new Vector3(.045f, .06f, .04f), "#241434", .9f).MirX()), .024f);
            yield return new Model("snail").Add(S.Ell(new Vector3(0, .34f, -.03f), new Vector3(.30f, .32f, .2f), "#ffffff", .7f).Tint((p, c) => { var q = new Vector2(p.x, p.y - .34f); return Mathf.Repeat(q.magnitude * 6 - Mathf.Atan2(q.y, q.x) / 6.2832f, 1) < .3f ? c * .72f : c; }), .062f).Add(P(S.Ell(new Vector3(0, .08f, .1f), new Vector3(.30f, .10f, .16f), "#ffe9c9", .4f).U(S.Cap(new Vector3(.1f, .1f, .2f), new Vector3(.13f, .28f, .25f), .03f, .03f, "#ffe9c9").MirX()).U(S.Ball(new Vector3(.135f, .31f, .26f), .055f, "#241434", .9f).MirX())), .042f);
            yield return new Model("flag").Add(S.Extrude(q => Mathf.Max(q.y, (Mathf.Abs(q.x) - .34f * (1 + q.y / .72f)) * .88f), .035f, .02f, "#ffffff", .3f), .045f);

            // The stadium and the bay.
            yield return new Model("step").Add(S.Box(Vector3.zero, new Vector3(1, .5f, .5f), .08f, "#ffffff", .3f), .12f);
            yield return new Model("board").Add(P(S.Box(Vector3.zero, new Vector3(2.55f, 1.15f, .18f), .3f, "#0f6f86", .5f).Cut(S.Box(new Vector3(0, 0, .2f), new Vector3(2.3f, .9f, .1f), .22f, "#0b4f68", .5f)).U(S.Cap(new Vector3(1.7f, -1, -.1f), new Vector3(1.7f, -4.6f, -.1f), .13f, .13f, "#fffaf0", .5f).MirX())), .12f).Add(P(S.Ell(new Vector3(0, 1.18f, 0), new Vector3(.62f, .5f, .2f), "#ffb8a8", .5f).Tint((p, c) => Mathf.Repeat(Mathf.Atan2(p.x, p.y - .7f) * 5, 1) < .25f ? c * .8f : c)), .07f);
            yield return new Model("palm").Add(P(S.Cap(new Vector3(0, 0, 0), new Vector3(.35f, 1.9f, 0), .16f, .12f, "#c98a54", .2f).SU(S.Cap(new Vector3(.35f, 1.9f, 0), new Vector3(1.0f, 3.6f, 0), .12f, .09f, "#c98a54", .2f), .1f).Tint((p, c) => Mathf.Repeat(p.y * 3.2f, 1) < .16f ? c * .75f : c)), .085f).Add(P(S.Ell(new Vector3(.72f, -.10f, 0), new Vector3(.80f, .09f, .22f), "#34b56a", .35f).Turn(0, 0, -20).Around(7).Move(new Vector3(1.0f, 3.72f, 0)).Tint((p, c) => Color.Lerp(c, X("#8fdc62"), Mathf.Clamp01((p.y - 3.4f) * 2))).U(S.Ball(new Vector3(1.16f, 3.5f, .12f), .15f, "#8a5a3a", .4f)).U(S.Ball(new Vector3(.9f, 3.48f, .14f), .14f, "#8a5a3a", .4f))), .10f);
            yield return new Model("parasol").Add(P(S.Cap(Vector3.zero, new Vector3(0, 1.9f, 0), .05f, .05f, "#fffaf0", .5f)), .05f).Add(S.Ell(new Vector3(0, 1.55f, 0), new Vector3(1.05f, .62f, 1.05f), "#ffffff", .4f).Cut(S.Ell(new Vector3(0, 1.42f, 0), new Vector3(1.1f, .62f, 1.1f), "#ffffff", .3f)).Paint((p, h) => Mathf.Repeat(Mathf.Atan2(p.z, p.x) / 6.2832f * 4, 1) < .5f ? K(h, "#fffaf0") : h), .10f);
            var hill = S.Ell(Vector3.zero, new Vector3(2.4f, 1.3f, 1.2f), "#4fc08a", .1f).SU(S.Ell(new Vector3(1.7f, -.1f, .2f), new Vector3(1.5f, .8f, .9f), "#4fc08a", .1f), .3f).Tint((p, c) => Color.Lerp(X("#ffe6b0"), Color.Lerp(X("#3fae86"), X("#86dc8a"), Mathf.Clamp01(p.y * .8f + S.N(p * 2) - .3f)), Mathf.Clamp01((p.y - .1f) * 7))); yield return new Model("hill").Add(P(hill), .16f);
            Field cloud = S.Ell(Vector3.zero, new Vector3(1.5f, .36f, .5f), "#ffffff", .1f); var r = new Rng(12); for (int i = 0; i < 9; i++) { float u = i / 8f * 2 - 1; cloud = cloud.SU(S.Ball(new Vector3(u * 1.15f, .12f + (1 - u * u) * r.R(.15f, .55f), r.R(-.2f, .2f)), r.R(.28f, .46f), "#ffffff", .1f), .10f); } yield return new Model("cloud").Add(cloud.Tint((p, c) => Color.Lerp(X("#d9ecff"), Color.white, Mathf.Clamp01(p.y + .5f))), .10f, .5f);
        }

        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            sky.SetColor("_Top", X("#1f8fe8")); sky.SetColor("_Mid", X("#bdf0ff")); sky.SetColor("_Low", X("#7fe6dc")); sky.SetFloat("_Clouds", 0); sky.SetFloat("_Stars", 0); sky.SetFloat("_SunDisc", 0); sky.SetFloat("_Bend", 0);
            b.threshold.Override(1.08f); b.intensity.Override(.45f); v.intensity.Override(.15f); c.saturation.Override(12); c.contrast.Override(6);
        }
    }
}
