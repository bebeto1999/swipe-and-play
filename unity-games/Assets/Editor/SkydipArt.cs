using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>A penguin made of two eggs, its swimming rings, and a morning sky full of clouds and fish.</summary>
    public static class SkydipArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Hit K(Hit h, string c, float g = .4f, float e = 0) { h.c = X(c); h.k = 1; h.g = g; h.e = e; return h; }
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        const string NAVY = "#31448c", CREAM = "#fff4de", ORANGE = "#ff9a2e";

        public static IEnumerable<Model> Models()
        {
            // The penguin stands on Y and looks along +Z.
            var body = S.Ell(new Vector3(0, -.10f, 0), new Vector3(.56f, .74f, .52f), NAVY, .55f).SU(S.Ell(new Vector3(0, .46f, .02f), new Vector3(.44f, .42f, .42f), NAVY, .55f), .30f).Paint((p, h) =>
            {
                float belly = new Vector3(p.x / .43f, (p.y + .18f) / .62f, (p.z - .42f) / .46f).magnitude, face = Mathf.Min(new Vector2((Mathf.Abs(p.x) - .155f) / .19f, (p.y - .50f) / .23f).magnitude, new Vector2(p.x / .24f, (p.y - .32f) / .16f).magnitude);
                if (p.z > .02f && (belly < 1 || face < 1)) return K(h, CREAM, .4f); return K(h, NAVY, .6f);
            });
            var cheek = S.Ell(new Vector3(.285f, .375f, .30f), new Vector3(.085f, .055f, .06f), "#ffa3a3", .3f).MirX(); var tuft = S.Cap(new Vector3(0, .82f, 0), new Vector3(0, 1.04f, -.12f), .06f, .025f, "#ffd23a", .5f, .05f).U(S.Cap(new Vector3(.02f, .82f, .02f), new Vector3(.12f, 1.0f, -.02f), .05f, .02f, "#ffd23a", .5f, .05f).MirX()); var tail = S.Ell(new Vector3(0, -.62f, -.42f), new Vector3(.13f, .07f, .2f), NAVY, .5f).Turn(0, 0, 0);
            yield return new Model("body").Add(body, .047f).Add(P(tuft), .036f).Add(P(cheek), .03f).Add(P(tail), .045f);
            var white = S.Ell(new Vector3(.155f, .53f, .375f), new Vector3(.12f, .145f, .075f), "#ffffff", .95f, .16f).MirX(); var pupil = S.Ell(new Vector3(.142f, .535f, .432f), new Vector3(.07f, .092f, .04f), "#1c1c38", .98f).MirX(); var glint = S.Ball(new Vector3(.165f, .585f, .462f), .026f, "#ffffff", 1, 1.4f).MirX();
            yield return new Model("eyes").Add(P(white), .034f).Add(P(pupil), .028f).Add(P(glint), .02f);
            Field arc(float s) => p => { var q = new Vector2(Mathf.Abs(p.x) - .155f, p.y - .50f); float d = Mathf.Abs(new Vector2(q.x, q.y * s).magnitude - .095f), cut = -q.y * s; float r = Mathf.Max(d, cut); return new Hit { d = Mathf.Sqrt(r * r + (p.z - .43f) * (p.z - .43f)) - .026f, c = X("#1c1c38"), g = .5f, k = 1 }; };
            yield return new Model("happy").Add(arc(1), .022f);
            yield return new Model("dizzy").Add(P(S.Cap(new Vector3(-.075f, -.075f, 0), new Vector3(.075f, .075f, 0), .026f, .026f, "#1c1c38", .5f).U(S.Cap(new Vector3(-.075f, .075f, 0), new Vector3(.075f, -.075f, 0), .026f, .026f, "#1c1c38", .5f)).Move(new Vector3(.155f, .52f, .44f)).MirX()), .022f);
            yield return new Model("beak").Add(S.Ell(new Vector3(0, .375f, .48f), new Vector3(.115f, .055f, .17f), "#ffffff", .75f).SU(S.Ell(new Vector3(0, .32f, .44f), new Vector3(.085f, .04f, .12f), "#ffffff", .75f), .015f), .032f);
            yield return new Model("wing").Add(P(S.Ell(new Vector3(.05f, -.27f, 0), new Vector3(.065f, .33f, .16f), NAVY, .55f).SU(S.Ball(Vector3.zero, .1f, NAVY, .55f), .08f)), .042f);
            var toe = S.Cap(new Vector3(0, 0, 0), new Vector3(0, 0, .2f), .075f, .06f, ORANGE, .6f); yield return new Model("foot").Add(P(toe.SU(toe.Turn(0, 32, 0), .05f).SU(toe.Turn(0, -32, 0), .05f).Paint((p, h) => { h.c = X(ORANGE); return h; })), .036f);
            yield return new Model("ring").Add(S.Torus(Vector3.zero, .5f, .125f, "#ffffff", .85f).Paint((p, h) => { float a = Mathf.Repeat(Mathf.Atan2(p.z, p.x) / 6.2832f * 6, 1); return a < .42f ? K(h, "#fffaf0", .85f) : h; }), .055f);

            // The water's own things.
            yield return new Model("fish").Add(S.Ell(Vector3.zero, new Vector3(.34f, .22f, .13f), "#ffffff", .7f).SU(S.Ell(new Vector3(-.40f, 0, 0), new Vector3(.10f, .20f, .04f), "#ffffff", .6f), .10f).Tint((p, c) => Mathf.Repeat(p.x * 4.5f + .1f, 1) < .3f && p.x < .12f ? c * .72f : c), .045f).Add(P(S.Ball(new Vector3(.18f, .06f, .09f), .065f, "#ffffff", .9f, .2f).MirZ()), .028f).Add(P(S.Ball(new Vector3(.205f, .065f, .135f), .036f, "#1c1c38", .9f).MirZ()), .02f);
            var drip = S.Cap(new Vector3(.86f, 0, 0), new Vector3(1.10f, .62f, 0), .12f, .045f, "#ffffff", .95f, .10f).SU(S.Ball(new Vector3(1.13f, .70f, 0), .085f, "#ffffff", .95f, .12f), .06f).Around(11); yield return new Model("crown").Add(S.Torus(Vector3.zero, .86f, .11f, "#ffffff", .95f, .10f).SU(drip, .10f), .066f);
            yield return new Model("hoop").Add(S.Torus(Vector3.zero, 1, .035f, "#ffffff", .8f, .9f), .058f);

            // The morning.
            Field cloud(int seed, float w)
            {
                var r = new Rng(seed); Field f = S.Ell(new Vector3(0, 0, 0), new Vector3(1.1f * w, .55f, .6f), "#ffffff", .1f); for (int i = 0; i < 8; i++) f = f.SU(S.Ball(new Vector3(r.R(-1, 1) * w, r.R(.05f, .62f) * (i % 3 == 0 ? 1.5f : 1), r.R(-.3f, .3f)), r.R(.34f, .60f), "#ffffff", .1f), .16f);
                return f.Paint((p, h) => { float n = S.N(p * 1.7f); h.d -= (n - .5f) * .14f; h.c = Color.Lerp(X("#ffdccb"), Color.white, Mathf.Clamp01(p.y * .8f + .55f)); return h; });
            }
            yield return new Model("cloudA").Add(cloud(3, 1), .13f, .6f); yield return new Model("cloudB").Add(cloud(8, 1.5f), .15f, .6f);
            Field tower = cloud(5, 1.1f).Scale(1.3f); for (int i = 1; i < 4; i++) tower = tower.SU(cloud(10 + i, 1.1f - i * .2f).Scale(1.25f - i * .14f).Move(new Vector3(i % 2 == 0 ? .25f : -.2f, i * 1.05f, 0)), .25f); yield return new Model("tower").Add(tower.Move(new Vector3(0, -1.6f, 0)), .22f, .6f);
            yield return new Model("bed").Add(cloud(21, 1.7f).Turn(0, 0, 0).SU(S.Ell(new Vector3(0, .32f, -.1f), new Vector3(1.8f, .36f, .75f), "#ffffff", .1f), .2f).Cut(S.Ell(new Vector3(0, 1.05f, -.2f), new Vector3(1.1f, .55f, 1.2f), "#fff6ee", .1f), .25f), .13f, .7f);
            string[] gore = { "#ff6f61", "#fff2dc", "#ffc04a", "#fff2dc" }; yield return new Model("balloon").Add(P(S.Ell(new Vector3(0, .5f, 0), new Vector3(.8f, .92f, .8f), "#ffffff", .4f).SU(S.Cyl(new Vector3(0, -.5f, 0), .2f, .32f, .14f, .03f, "#ffffff", .4f), .3f).Tint((p, c) => X(gore[(int)Mathf.Repeat(Mathf.Atan2(p.z, p.x) / 6.2832f * 12, 4)]))), .10f).Add(P(S.Box(new Vector3(0, -1.12f, 0), new Vector3(.17f, .13f, .17f), .04f, "#b5703a", .2f).U(S.Cap(new Vector3(.14f, -1, .14f), new Vector3(.2f, -.6f, .2f), .015f, .015f, "#8a5a3a").MirX().MirZ())), .045f);
            yield return new Model("isle").Add(P(S.Ell(new Vector3(0, -.05f, 0), new Vector3(1.2f, .3f, .8f), "#ffe2a8", .2f).SU(S.Ell(new Vector3(-.2f, .1f, .1f), new Vector3(.6f, .3f, .5f), "#7fd07a", .2f), .1f).U(S.Cap(new Vector3(.3f, .1f, 0), new Vector3(.5f, 1.3f, 0), .08f, .055f, "#b5764a", .2f)).U(S.Ell(new Vector3(.32f, -.06f, 0), new Vector3(.36f, .05f, .12f), "#4fbf6a", .3f).Turn(0, 0, -18).Around(6).Move(new Vector3(.5f, 1.36f, 0)))), .068f);
        }

        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            sky.SetColor("_Top", X("#4f9ff0")); sky.SetColor("_Mid", X("#ffe0c4")); sky.SetColor("_Low", X("#ff9f94")); sky.SetFloat("_Clouds", 0); sky.SetFloat("_Stars", 0); sky.SetFloat("_SunDisc", 0); sky.SetFloat("_Bend", 0);
            b.threshold.Override(1.05f); b.intensity.Override(.55f); v.intensity.Override(.15f); c.saturation.Override(12); c.contrast.Override(6);
        }
    }
}
