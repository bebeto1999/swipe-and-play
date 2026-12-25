using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>A sausage of a dog and the gardens it fills. White parts take the coat's colour in the game, kept parts stay as painted.</summary>
    public static class NoodlePupArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Hit K(Hit h, string c, float g = .4f, float e = 0) { h.c = X(c); h.k = 1; h.g = g; h.e = e; return h; }
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });

        public static IEnumerable<Model> Models()
        {
            // The head looks along +Z; it is seen from above, so the eyes sit high and everything that matters is on top.
            var skull = S.Ell(new Vector3(0, .02f, 0), new Vector3(.44f, .40f, .42f), "#ffffff", .45f).SU(S.Ell(new Vector3(0, -.09f, .36f), new Vector3(.25f, .20f, .30f), "#ffffff", .45f), .16f);
            var face = skull.Paint((p, h) =>
            {
                float muzzle = new Vector3(p.x / .25f, (p.y + .11f) / .24f, (p.z - .44f) / .26f).magnitude; if (muzzle < 1.05f) K(h, "#fff0d6"); if (muzzle < 1.05f) return K(h, "#fff0d6", .4f);
                float blaze = Mathf.Abs(p.x) - (.045f + Mathf.Max(0, p.z) * .1f); if (blaze < 0 && p.y > .1f && p.z > -.12f) return K(h, "#fff0d6", .4f); return h;
            });
            var brow = S.Ell(new Vector3(.175f, .395f, .13f), new Vector3(.065f, .03f, .04f), "#ffe2b0", .4f).Turn(0, 0, 0).MirX();
            var white = S.Ell(new Vector3(.17f, .235f, .235f), new Vector3(.125f, .14f, .10f), "#ffffff", .95f, .22f).MirX(); var pupil = S.Ell(new Vector3(.155f, .275f, .295f), new Vector3(.078f, .088f, .065f), "#2a1626", .98f).MirX(); var glint = S.Ball(new Vector3(.185f, .345f, .325f), .028f, "#ffffff", 1, 1.4f).MirX();
            var nose = S.Ell(new Vector3(0, .055f, .625f), new Vector3(.095f, .07f, .07f), "#33202c", .98f); var tongue = S.Ell(new Vector3(0, -.24f, .56f), new Vector3(.09f, .035f, .13f), "#ff6f8d", .8f, .05f).Turn(8, 0, 0);
            var collar = S.Torus(Vector3.zero, .335f, .062f, "#ff4d5e", .7f, .05f).Turn(90, 0, 0).Move(new Vector3(0, -.03f, -.27f)); var tag = S.Cyl(Vector3.zero, .085f, .085f, .025f, .02f, "#ffd23a", .98f, .2f).Move(new Vector3(0, .345f, -.27f));
            yield return new Model("head").Add(face, .052f).Add(P(white.U(brow)), .034f).Add(P(pupil), .032f).Add(P(glint), .022f).Add(P(nose), .038f).Add(P(collar.U(tag)), .042f);
            yield return new Model("tongue").Add(P(tongue), .035f);
            yield return new Model("lids").Add(S.Ell(new Vector3(.17f, .24f, .235f), new Vector3(.137f, .152f, .112f), "#ffffff", .45f).MirX(), .045f);
            // Ears hang from their own hinge at the origin, so they can fly.
            Field ear = S.Ell(new Vector3(.16f, -.09f, -.02f), new Vector3(.115f, .24f, .17f), "#ffffff", .4f).Turn(0, 0, 28).SU(S.Ball(new Vector3(.03f, 0, 0), .10f, "#ffffff", .4f), .08f); ear = ear.Tint((p, c) => c * new Color(.72f, .66f, .66f));
            yield return new Model("earR").Add(ear, .05f); yield return new Model("earL").Add(ear.Flip(), .05f);
            var rump = S.Ell(new Vector3(0, 0, .02f), new Vector3(.40f, .375f, .40f), "#ffffff", .45f).Tint((p, c) => c * Mathf.Lerp(.80f, 1, Mathf.Max(Mathf.InverseLerp(.10f, .24f, Mathf.Abs(p.x)), p.y > 0 ? 0 : 1))); yield return new Model("rump").Add(rump, .06f);
            yield return new Model("tail").Add(S.Cap(new Vector3(0, 0, 0), new Vector3(0, .2f, -.34f), .085f, .045f, "#ffffff", .4f).SU(S.Cap(new Vector3(0, .2f, -.34f), new Vector3(0, .36f, -.42f), .045f, .035f, "#ffffff", .4f), .05f).Paint((p, h) => p.y > .27f ? K(h, "#fff0d6") : h), .04f);
            yield return new Model("paw").Add(S.Ell(new Vector3(0, 0, .06f), new Vector3(.115f, .085f, .16f), "#fff0d6", .4f).Paint((p, h) => { h.k = 1; if (p.z > .14f && Mathf.Abs(Mathf.Abs(p.x) - .038f) < .012f) h.c = X("#d9a878"); return h; }), .038f);
            yield return new Model("biscuit").Add((S.Cap(new Vector3(-.09f, 0, 0), new Vector3(.09f, 0, 0), .042f, .042f, "#ffffff", .5f, .06f).SU(S.Ball(new Vector3(.115f, 0, .042f), .052f, "#ffffff", .5f, .06f).MirZ().MirX(), .03f)), .032f);

            // The garden.
            yield return new Model("block").Add(S.Box(new Vector3(0, .1f, 0), new Vector3(.51f, .36f, .51f), .13f, "#ffffff", .3f).Tint((p, c) => p.y < .3f ? c * Color.Lerp(new Color(.62f, .60f, .70f), new Color(.86f, .84f, .88f), Mathf.Clamp01((p.y + .1f) * 2.5f)) : c), .13f);
            yield return new Model("tile").Add(S.Box(new Vector3(0, -.06f, 0), new Vector3(.475f, .06f, .475f), .05f, "#ffffff", .5f), .095f);
            Field bushF = S.Ball(new Vector3(0, .2f, 0), .30f, "#ffffff", .3f); for (int i = 0; i < 6; i++) { float a = i * 1.047f; bushF = bushF.SU(S.Ball(new Vector3(Mathf.Cos(a) * .2f, .14f + .05f * (i % 2), Mathf.Sin(a) * .2f), .19f, "#ffffff", .3f), .05f); } bushF = bushF.Tint((p, c) => c * Mathf.Lerp(.72f, 1.08f, Mathf.Clamp01(p.y * 2)));
            yield return new Model("bush").Add(bushF, .075f); Field berry = S.Ball(new Vector3(.17f, .39f, .1f), .055f, "#ff4d5e", .9f, .1f).U(S.Ball(new Vector3(-.13f, .42f, -.08f), .055f, "#ff4d5e", .9f, .1f)).U(S.Ball(new Vector3(-.02f, .40f, .22f), .055f, "#ff4d5e", .9f, .1f)); yield return new Model("berry").Add(bushF, .075f).Add(P(berry), .035f);
            Field petal(string c) => S.Ell(new Vector3(.115f, 0, 0), new Vector3(.09f, .035f, .07f), c, .4f, .06f).Around(6).Move(new Vector3(0, .24f, 0)).SU(S.Ell(new Vector3(0, .255f, 0), new Vector3(.065f, .05f, .065f), "#ffd23a", .5f, .1f), .01f).U(S.Cap(Vector3.zero, new Vector3(0, .22f, 0), .02f, .02f, "#4fae5a", .3f));
            yield return new Model("daisy").Add(P(petal("#fffaf0")), .036f); yield return new Model("rose").Add(P(petal("#ff86b4")), .036f);
            yield return new Model("shroom").Add(P(S.Cyl(new Vector3(0, .12f, 0), .085f, .07f, .12f, .04f, "#fff3dc", .3f).U(S.Ell(new Vector3(0, .22f, 0), new Vector3(.22f, .17f, .22f), "#ff5a4f", .7f, .05f).Cut(S.Box(new Vector3(0, .08f, 0), new Vector3(1, .12f, 1), .01f, "#fff0dc", .3f)).Paint((p, h) => { var q = new Vector2(p.x, p.z) * 7.5f; var c = new Vector2(Mathf.Round(q.x), Mathf.Round(q.y)); if (p.y > .23f && (q - c).magnitude < .33f && ((int)(c.x + c.y) & 1) == 0) h.c = X("#fff6e6"); return h; }))), .042f);
            yield return new Model("pebble").Add(S.Ell(new Vector3(0, .05f, 0), new Vector3(.2f, .11f, .15f), "#ffffff", .3f).SU(S.Ell(new Vector3(.17f, .03f, .09f), new Vector3(.1f, .07f, .09f), "#ffffff", .3f), .02f), .055f);
            yield return new Model("ball").Add(P(S.Ball(new Vector3(0, .23f, 0), .23f, "#ff5d73", .85f).Tint((p, c) => { float a = Mathf.Atan2(p.z, p.x) * 6 / 6.283f; return Mathf.Repeat(a, 2) < 1 ? c : X("#fff6e6"); }).Turn(24, 0, 18)), .05f);
            yield return new Model("bowl").Add(P(S.Cyl(new Vector3(0, .11f, 0), .36f, .30f, .11f, .05f, "#3fb6e8", .85f).Cut(S.Cyl(new Vector3(0, .2f, 0), .22f, .25f, .11f, .03f, "#d8f3ff", .7f), .02f).U(S.Ball(new Vector3(.1f, .13f, 0), .055f, "#b5703a", .3f).Around(5)).U(S.Ball(new Vector3(0, .15f, 0), .06f, "#c98246", .3f))), .052f);
            yield return new Model("kennel").Add(P(S.Box(new Vector3(0, .42f, 0), new Vector3(.52f, .42f, .48f), .05f, "#ff8f6b", .4f).Tint((p, c) => Mathf.Repeat(p.y * 6, 1) < .1f ? c * .84f : c).Cut(S.Cap(new Vector3(0, .1f, -.5f), new Vector3(0, .42f, -.5f), .25f, .25f, "#5a2f3a", .2f)).U(S.Extrude(q => { q.y -= .84f; return Mathf.Max(-q.y, (Mathf.Abs(q.x) * .62f + q.y - .46f) * .85f); }, .6f, .04f, "#4bb8d8", .5f)).U(S.Cap(new Vector3(-.1f, 1.0f, -.61f), new Vector3(.1f, 1.0f, -.61f), .05f, .05f, "#fff6e6", .5f).U(S.Ball(new Vector3(.13f, 1.0f, -.61f), .07f, "#fff6e6", .5f).MirX()))), .07f);
            yield return new Model("tree").Add(P(S.Cap(new Vector3(0, 0, 0), new Vector3(0, .5f, 0), .13f, .1f, "#a8643c", .2f)), .07f).Add(S.Ball(new Vector3(0, .95f, 0), .52f, "#ffffff", .25f).SU(S.Ball(new Vector3(.3f, .75f, .1f), .34f, "#ffffff", .25f), .12f).SU(S.Ball(new Vector3(-.28f, .78f, -.12f), .36f, "#ffffff", .25f), .12f).SU(S.Ball(new Vector3(0, 1.3f, 0), .32f, "#ffffff", .25f), .12f).Tint((p, c) => c * Mathf.Lerp(.7f, 1.1f, Mathf.Clamp01(p.y - .3f))), .11f);
            Field heart = S.Extrude(q => { q.x = Mathf.Abs(q.x); q *= 2.2f; q.y += .5f; float d; if (q.y + q.x > 1) d = (q - new Vector2(.25f, .75f)).magnitude - .35355f; else { var a = q - new Vector2(0, 1); float m = .5f * Mathf.Max(q.x + q.y, 0); var b = q - new Vector2(m, m); d = Mathf.Min(a.magnitude, b.magnitude) * Mathf.Sign(q.x - q.y); } return d / 2.2f; }, .12f, .07f, "#ff4d6d", .95f, .3f); yield return new Model("heart").Add(heart, .045f);
        }
        /// <summary>Mirrored left to right, with its triangles the right way round.</summary>
        static Field Flip(this Field f) => p => f(new Vector3(-p.x, p.y, p.z));

        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            sky.SetColor("_Top", X("#8fd6ff")); sky.SetColor("_Mid", X("#d6f2ff")); sky.SetColor("_Low", X("#c8f0c0")); sky.SetFloat("_Clouds", 0); sky.SetFloat("_Stars", 0); sky.SetFloat("_SunDisc", 0);
            b.threshold.Override(1.08f); b.intensity.Override(.45f); v.intensity.Override(.17f); c.saturation.Override(10); c.contrast.Override(5);
        }
    }
}
