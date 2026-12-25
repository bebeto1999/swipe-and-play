using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>A wooden toy train, six round animals that sit on each other, and a birthday table. Animals look along +Z; the game turns them round.</summary>
    public static class ToppleTrainArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Hit K(Hit h, string c, float g = .4f, float e = 0) { h.c = X(c); h.k = 1; h.g = g; h.e = e; return h; }
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        const string INK = "#33202c";
        public static readonly string[] coat = { "#ff9fb6", "#ffd84f", "#7fd06a", "#9a9be0", "#ff9040", "#fff6ea" };

        /// <summary>A dumpling with a flat top, so that the next one can sit on it.</summary>
        static Field Dumpling(int k, float w, float h, string c, string belly)
        {
            Field f = S.Ell(V(0, h * .47f, 0), V(w, h * .56f, w * .86f), c, .4f).Cut(S.Box(V(0, h + .5f, 0), V(2, .5f, 2), .01f, c, .4f), .10f).Cut(S.Box(V(0, -.5f, 0), V(2, .5f, 2), .01f, c, .4f), .08f); f = f.SU(S.Ell(V(w * .52f, .05f, w * .55f), V(.12f, .075f, .17f) * (w / .45f), c, .4f).MirX(), .04f);
            return f.Paint((p, q) => p.z > .06f && new Vector2(p.x / (w * .62f), (p.y - h * .30f) / (h * .28f)).magnitude < 1 ? K(q, belly, .3f) : q);
        }
        static Field Extra(int k)
        {
            Field cheeks(float w, float h) => S.Ell(V(w * .60f, h * .50f, w * .64f), V(.06f, .04f, .045f) * (w / .45f), "#ff7f98", .2f).MirX();
            switch (k)
            {
                case 0: return cheeks(.45f, .62f).U(S.Ell(V(0, .35f, .41f), V(.12f, .085f, .07f), "#ff7f9c", .6f).Cut(S.Cap(V(.045f, .35f, .4f), V(.045f, .35f, .6f), .02f, .02f, "#a83a5c").MirX())).U(S.Ell(V(.27f, .60f, .04f), V(.12f, .15f, .06f), "#ff86a4", .4f).Turn(24, 0, -26).MirX()).U(S.Torus(V(0, .32f, -.41f), .06f, .026f, "#ff86a4").Turn(0, 0, 0));
                case 1: return cheeks(.42f, .60f).U(S.Ell(V(0, .37f, .42f), V(.115f, .05f, .13f), "#ff8a2a", .7f)).U(S.Ell(V(.43f, .28f, -.02f), V(.07f, .15f, .19f), "#ffc52e", .4f).Turn(0, 0, 16).MirX()).U(S.Cap(V(0, .28f, -.34f), V(0, .42f, -.50f), .10f, .03f, "#ffc52e", .4f));
                case 2: return cheeks(.46f, .62f).U(S.Cap(V(-.15f, .36f, .385f), V(0, .325f, .41f), .015f, .015f, "#2e6b34").U(S.Cap(V(.15f, .36f, .385f), V(0, .325f, .41f), .015f, .015f, "#2e6b34")));
                case 3: return S.Ell(V(0, .44f, .56f), V(.36f, .24f, .22f), "#b4b4ee", .4f).U(S.Ball(V(.13f, .52f, .74f), .045f, "#54509a", .3f).MirX()).U(S.Box(V(.11f, .22f, .64f), V(.05f, .06f, .035f), .02f, "#ffffff", .7f).MirX()).U(S.Ball(V(.42f, .88f, .06f), .11f, "#9a9be0", .4f).MirX()).U(S.Ell(V(.45f, .56f, .42f), V(.08f, .055f, .05f), "#ff7f98", .2f).MirX());
                case 4: return S.Ell(V(0, .33f, .40f), V(.17f, .115f, .11f), "#fff3e2", .4f).U(S.Ell(V(0, .385f, .50f), V(.05f, .036f, .035f), INK, .9f)).U(S.Cone(V(.26f, .56f, .02f), .13f, .25f, .03f, "#ff9040", .35f).Turn(0, 0, -6).Paint((p, h) => p.y > .72f ? K(h, INK) : p.z > .05f ? K(h, "#ffd9b0") : h).MirX()).U(S.Cap(V(0, .14f, -.38f), V(.22f, .34f, -.66f), .13f, .15f, "#ff9040", .3f).SU(S.Ball(V(.29f, .42f, -.74f), .11f, "#fff3e2", .3f), .05f));
                default: { Field w = S.Ball(V(0, .52f, .12f), .17f, "#fff6ea", .15f); for (int i = 0; i < 12; i++) { float a = i * Mathf.PI / 6; w = w.SU(S.Ball(V(Mathf.Cos(a) * .37f, .28f + .15f * (i % 2), Mathf.Sin(a) * .33f - .04f), .145f, "#fff6ea", .15f), .03f); } return w.U(S.Ell(V(0, .32f, .36f), V(.22f, .21f, .12f), "#4a3a48", .4f)).U(S.Ell(V(.33f, .42f, .26f), V(.14f, .06f, .05f), "#4a3a48", .4f).Turn(0, 0, -18).MirX()).U(S.Ell(V(.17f, .25f, .43f), V(.045f, .03f, .03f), "#ff7f98", .2f).MirX()); }
            }
        }

        public static IEnumerable<Model> Models()
        {
            float[] w = { .45f, .42f, .46f, .66f, .45f, .40f }, h = { .62f, .60f, .62f, .95f, .66f, .56f }; string[] belly = { "#ffd0da", "#fff3bf", "#e4f7bd", "#cfd0f6", "#ffe7c9", "#fff6ea" };
            for (int i = 0; i < 6; i++) yield return new Model("pal" + i).Add(P(Dumpling(i, w[i], h[i], coat[i], belly[i])), i == 3 ? .088f : .066f).Add(P(Extra(i)), i == 3 ? .06f : i == 5 ? .055f : .042f);
            // eyes: calm, frightened, and happily shut
            yield return new Model("eyes").Add(P(S.Ell(V(.15f, 0, 0), V(.062f, .080f, .04f), INK, .98f).MirX()), .022f).Add(P(S.Ball(V(.168f, .034f, .032f), .022f, "#ffffff", 1, 1.2f).MirX()), .014f);
            yield return new Model("eyesO").Add(P(S.Ell(V(.16f, .02f, 0), V(.115f, .125f, .045f), "#ffffff", .95f, .12f).MirX()), .034f).Add(P(S.Ball(V(.16f, .02f, .035f), .040f, INK, .98f).MirX()), .018f);
            Field arc = p => { var q = new Vector2(Mathf.Abs(p.x) - .15f, p.y + .02f); float d = Mathf.Abs(q.magnitude - .062f), r = Mathf.Max(d, -q.y); return new Hit { d = Mathf.Sqrt(r * r + p.z * p.z) - .019f, c = X(INK), g = .5f, k = 1 }; }; yield return new Model("happy").Add(arc, .017f);
            yield return new Model("mitt").Add(S.Cap(Vector3.zero, V(0, .22f, 0), .075f, .088f, "#ffffff", .4f), .042f);

            // the train
            Field wheel(float x, float z, float r, string c) => S.Cyl(Vector3.zero, r, r, .07f, .03f, c, .6f).Turn(0, 0, 90).Move(V(x, r - .06f, z)).U(S.Cyl(Vector3.zero, r * .4f, r * .4f, .10f, .03f, "#ffd23a", .7f).Turn(0, 0, 90).Move(V(x, r - .06f, z))).MirX();
            Field loco = S.Box(V(0, .36f, 0), V(.50f, .12f, .92f), .06f, "#8a2a3c", .5f).U(S.Cyl(Vector3.zero, .36f, .36f, .58f, .06f, "#ef4a45", .65f).Turn(90, 0, 0).Move(V(0, .78f, .28f)).Tint((p, c) => Mathf.Abs(p.z - .10f) < .05f || Mathf.Abs(p.z - .56f) < .05f ? X("#ffd23a") : c)).U(S.Box(V(0, .92f, -.56f), V(.47f, .52f, .32f), .06f, "#ef4a45", .6f)).U(S.Box(V(0, 1.48f, -.56f), V(.58f, .075f, .44f), .07f, "#ffd23a", .6f)).U(S.Cyl(V(0, 1.30f, .56f), .11f, .19f, .24f, .03f, "#8a2a3c", .6f)).U(S.Ball(V(0, 1.18f, .10f), .14f, "#ffd23a", .8f)).U(S.Cone(V(0, .10f, .98f), .40f, .34f, .04f, "#ffd23a", .6f)).U(S.Box(V(0, 1.06f, -.88f), V(.24f, .19f, .02f), .02f, "#5a2036", .5f)); yield return new Model("loco").Add(P(loco), .092f).Add(P(wheel(.50f, .45f, .25f, "#3a2f4a").U(wheel(.50f, -.10f, .25f, "#3a2f4a")).U(wheel(.50f, -.62f, .30f, "#3a2f4a"))), .075f);
            Field wag = S.Box(V(0, .44f, 0), V(.62f, .15f, .74f), .07f, "#3d8bff", .55f).U(S.Box(V(0, .58f, 0), V(.68f, .055f, .80f), .05f, "#ffd23a", .5f)).U(S.Box(V(0, .36f, -.90f), V(.07f, .05f, .20f), .03f, "#3a2f4a")).U(S.Box(V(0, .36f, .90f), V(.07f, .05f, .20f), .03f, "#3a2f4a")); wag = wag.Paint((p, q) => Mathf.Abs(p.y - .44f) < .06f && Mathf.Abs(p.x) > .55f && Mathf.Abs(Mathf.Repeat(p.z * 2.4f + .5f, 1) - .5f) < .2f ? K(q, "#ffffff") : q); yield return new Model("wagon").Add(P(wag), .072f).Add(P(wheel(.56f, .42f, .24f, "#3a2f4a").U(wheel(.56f, -.42f, .24f, "#3a2f4a"))), .072f);
            Field cab = S.Box(V(0, .62f, .02f), V(.50f, .30f, .60f), .09f, "#24b39b", .5f).U(S.Cyl(Vector3.zero, .56f, .56f, .72f, .05f, "#fff0dc", .4f).Turn(90, 0, 0).Move(V(0, .60f, 0)).Tint((p, c) => Mathf.Abs(Mathf.Repeat(p.z * 2.2f, 1) - .5f) < .25f ? X("#ff5f6e") : c).Cut(S.Box(V(0, .30f, 0), V(2, .55f, 2), .01f, "#fff0dc"))).U(S.Box(V(0, .34f, 0), V(.54f, .09f, .78f), .04f, "#8a2a3c", .4f)).U(S.Box(V(0, .66f, -.60f), V(.16f, .20f, .03f), .03f, "#ffc76a", .5f, 1.6f)).U(S.Ball(V(.36f, .46f, -.80f), .075f, "#ff3d4e", .8f, 2.4f).MirX()).U(S.Cap(V(-.50f, .60f, -.76f), V(.50f, .60f, -.76f), .032f, .032f, "#ffd23a", .7f)).U(S.Cap(V(.50f, .36f, -.76f), V(.50f, .62f, -.76f), .032f, .032f, "#ffd23a", .7f).MirX()); yield return new Model("caboose").Add(P(cab), .066f).Add(P(wheel(.50f, .36f, .22f, "#3a2f4a").U(wheel(.50f, -.36f, .22f, "#3a2f4a"))), .070f);
            yield return new Model("tie").Add(S.Box(V(0, .09f, 0), V(.86f, .085f, .20f), .05f, "#c98a52", .3f).Tint((p, c) => c * (.88f + .24f * Mathf.PerlinNoise(p.x * 2 + 9, p.z * 14 + 5))), .085f);
            yield return new Model("block").Add(S.Box(V(0, .5f, 0), V(.62f, .5f, .48f), .07f, "#ffffff", .4f), .12f);

            // the station: a gingerbread house with a stripy awning
            Field house = S.Box(V(0, .85f, 0), V(1.0f, .72f, .55f), .06f, "#c9803f", .25f).U(S.Box(V(0, .08f, .35f), V(1.35f, .10f, 1.0f), .05f, "#fff0dc", .4f)).U(S.Box(V(0, 0, 0), V(.78f, .08f, .74f), .06f, "#fff0dc", .35f).Turn(0, 0, -38).Move(V(.53f, 1.82f, 0)).MirX()).U(S.Box(V(0, .62f, .56f), V(.22f, .46f, .04f), .03f, "#8a3a2a", .4f)).U(S.Box(V(.62f, .90f, .56f), V(.19f, .19f, .04f), .03f, "#ffc76a", .5f, 2.2f).MirX()).U(S.Ball(V(0, 1.72f, .55f), .13f, "#ff4f5e", .8f)); Field icing = S.Ball(V(.98f, 1.35f, .66f), .085f, "#ffffff", .5f); for (int i = 1; i < 6; i++) icing = icing.U(S.Ball(V(.98f - i * .17f, 1.35f + i * .135f, .74f), .085f, i % 2 == 0 ? "#ffffff" : "#ff7fa8", .5f)); yield return new Model("station").Add(P(house), .095f).Add(P(icing.MirX()), .062f);
            Field dome = S.Ball(V(0, .28f, 0), .66f, "#ffffff", .4f).Cut(S.Ball(V(0, .18f, 0), .64f, "#ffffff", .3f)).Cut(S.Box(V(0, -.42f, 0), V(1, .72f, 1), .01f, "#ffffff")); dome = dome.Paint((p, q) => Mathf.Repeat(Mathf.Atan2(p.z, p.x) / 6.2832f * 4, 1) < .5f ? K(q, "#fffaf0") : q); yield return new Model("brolly").Add(dome, .062f).Add(P(S.Cap(V(0, .05f, 0), V(0, 1.0f, 0), .025f, .025f, "#8a5236", .4f)), .034f);

            yield return new Model("balloon").Add(S.Ell(V(0, 0, 0), V(.80f, .98f, .80f), "#ffffff", .9f, .10f).SU(S.Cone(V(0, -1.10f, 0), .16f, .2f, .03f, "#ffffff", .8f), .08f), .14f).Add(P(S.Cap(V(0, -1.05f, 0), V(.12f, -3.0f, 0), .025f, .02f, "#fff0dc")), .06f);
            // the table: everything is one unit in radius
            Field drip(float y, float r, float t) => p => { float a = Mathf.Atan2(p.z, p.x), rr = Mathf.Sqrt(p.x * p.x + p.z * p.z), low = y - .16f - .10f * Mathf.Sin(a * 9) - .05f * Mathf.Sin(a * 17 + 1); float d = Mathf.Max(rr - r, Mathf.Max(p.y - y - t, low - p.y)); return new Hit { d = d * .8f - .02f, c = X("#fff6ee"), g = .6f, k = 1 }; };
            Field cake = S.Cyl(V(0, .42f, 0), .92f, .92f, .40f, .08f, "#ffffff", .3f).U(drip(.80f, .95f, .05f)).U(S.Cyl(V(0, 1.10f, 0), .60f, .60f, .32f, .07f, "#ffffff", .3f)).U(drip(1.40f, .63f, .04f)).U(P(S.Cyl(V(0, .04f, 0), 1.12f, 1.12f, .04f, .03f, "#fff0dc", .7f))); yield return new Model("cake").Add(cake, .10f).Add(P(S.Ball(V(.78f, .93f, 0), .095f, "#ff3d5e", .85f).Around(8).U(S.Cyl(V(0, 1.55f, 0), .05f, .05f, .16f, .02f, "#5fc8e8", .4f))), .06f);
            Field cup = S.Cyl(V(0, .56f, 0), .50f, .78f, .46f, .08f, "#ffffff", .8f).Cut(S.Cyl(V(0, .80f, 0), .44f, .70f, .42f, .08f, "#fff6ee", .7f)).U(P(S.Cyl(V(0, .78f, 0), .68f, .69f, .03f, .02f, "#b8643a", .95f))).U(S.Torus(Vector3.zero, .24f, .065f, "#ffffff", .8f).Turn(90, 0, 0).Move(V(.86f, .62f, 0))).U(P(S.Cyl(V(0, .06f, 0), .90f, 1.05f, .05f, .04f, "#fff6ee", .8f))); cup = cup.Paint((p, q) => q.k < .5f && Mathf.Abs(p.y - .62f) < .13f && Mathf.Repeat(Mathf.Atan2(p.z, p.x) * 1.909f, 1) < .42f ? K(q, "#fff6ee", .8f) : q); yield return new Model("cup").Add(cup, .085f);
            Field jel = p => { float a = Mathf.Atan2(p.z, p.x), rr = Mathf.Sqrt(p.x * p.x + p.z * p.z), t = Mathf.Clamp01(p.y / 1.15f), R = Mathf.Lerp(.90f, .52f, t * t) * (1 + .06f * Mathf.Cos(a * 10)); float x = rr - R + .14f, y = Mathf.Abs(p.y - .60f) - .55f + .14f; return new Hit { d = (Mathf.Min(Mathf.Max(x, y), 0) + new Vector2(Mathf.Max(x, 0), Mathf.Max(y, 0)).magnitude - .14f) * .8f, c = Color.Lerp(X("#c8c8c8"), Color.white, t), g = .97f, e = .10f }; }; yield return new Model("jelly").Add(jel, .085f).Add(P(S.Cyl(V(0, .04f, 0), 1.0f, 1.05f, .04f, .03f, "#fff6ee", .8f).U(S.Ball(V(0, 1.22f, 0), .15f, "#ff3d5e", .85f))), .085f);
            Field gift = S.Box(V(0, .55f, 0), V(.72f, .55f, .72f), .06f, "#ffffff", .45f).Paint((p, q) => Mathf.Abs(p.x) < .13f || Mathf.Abs(p.z) < .13f ? K(q, "#fff3d6", .7f) : q).U(S.Box(V(0, 1.02f, 0), V(.77f, .11f, .77f), .05f, "#ffffff", .45f).Paint((p, q) => Mathf.Abs(p.x) < .13f || Mathf.Abs(p.z) < .13f ? K(q, "#fff3d6", .7f) : q)); yield return new Model("gift").Add(gift, .10f).Add(P(S.Torus(Vector3.zero, .20f, .075f, "#fff3d6", .7f).Turn(68, 0, 0).Turn(0, 0, 30).Move(V(.24f, 1.30f, 0)).MirX().U(S.Ball(V(0, 1.20f, 0), .11f, "#ffe1a0", .7f))), .062f);
            yield return new Model("candle").Add(S.Cyl(V(0, 2.2f, 0), .46f, .42f, 2.15f, .10f, "#ffffff", .4f).Paint((p, q) => Mathf.Repeat(Mathf.Atan2(p.z, p.x) / 6.2832f + p.y * .75f, 1) < .42f ? K(q, "#fff6ee", .4f) : q), .15f).Add(P(S.Cyl(V(0, .08f, 0), .85f, .95f, .08f, .05f, "#ffd23a", .8f).U(S.Cap(V(0, 4.3f, 0), V(.03f, 4.65f, 0), .05f, .04f, INK))), .10f);
            Field top = S.Ball(V(0, .85f, 0), .70f, "#ffffff", .3f).SU(S.Ball(V(0, 1.22f, 0), .46f, "#ffffff", .3f), .10f).SU(S.Ball(V(0, 1.52f, 0), .24f, "#ffffff", .3f), .08f); Field paper = p => { var q = S.Cyl(V(0, .42f, 0), .55f, .80f, .42f, .04f, "#fff0dc", .3f)(p); float s = Mathf.Sin(Mathf.Atan2(p.z, p.x) * 18); q.d -= .025f * s; q.c *= .9f + .1f * s; q.k = 1; return q; }; yield return new Model("muffin").Add(top, .095f).Add(paper, .085f).Add(P(S.Ball(V(0, 1.80f, 0), .14f, "#ff3d5e", .85f)), .06f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            sky.SetColor("_Top", X("#1a0f34")); sky.SetColor("_Mid", X("#4a2350")); sky.SetColor("_Low", X("#2a2348")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); sky.SetFloat("_Bend", 0);
            b.threshold.Override(1.0f); b.intensity.Override(.7f); v.intensity.Override(.28f); c.saturation.Override(10); c.contrast.Override(8);
        }
    }
}
