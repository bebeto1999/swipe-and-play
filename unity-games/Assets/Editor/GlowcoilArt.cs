using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    public static class GlowcoilArt
    {
        public static IEnumerable<Model> Models()
        {
            // The serpent looks along +Z, up is +Y. Radius of the neck is about 1.
            var skull = S.Ell(new Vector3(0, .12f, .25f), new Vector3(1.08f, .86f, 1.32f), "#2ee6c8", .75f, .10f)
                .SU(S.Ell(new Vector3(0, -.1f, 1.2f), new Vector3(.78f, .5f, .66f), "#7dffd9", .8f, .16f), .45f)
                .SU(S.Ball(new Vector3(.62f, .62f, .62f), .44f, "#2ee6c8", .75f, .1f).MirX(), .22f)
                .SU(S.Ell(new Vector3(0, -.38f, .5f), new Vector3(.8f, .42f, 1.3f), "#e9fff0", .6f, .2f), .2f, .5f)
                .Cut(S.Cap(new Vector3(-.5f, -.18f, 1.72f), new Vector3(.5f, -.18f, 1.72f), .035f, .035f, "#0b4a55", .2f), .05f);
            var fin = S.Cap(new Vector3(.55f, .8f, -.1f), new Vector3(1.0f, 1.5f, -.95f), .2f, .05f, "#ff7ad9", .7f, .9f).SU(S.Cap(new Vector3(.8f, .45f, -.3f), new Vector3(1.5f, .75f, -1.05f), .16f, .04f, "#ff9ee6", .7f, .9f), .12f).MirX();
            var spots = S.Ball(new Vector3(0, .97f, .15f), .13f, "#fff3a8", .6f, 2.2f).U(S.Ball(new Vector3(0, .84f, -.35f), .1f, "#fff3a8", .6f, 2.2f)).U(S.Ball(new Vector3(0, .93f, .6f), .09f, "#fff3a8", .6f, 2.2f));
            var cheeks = S.Ell(new Vector3(.86f, .08f, 1.02f), new Vector3(.17f, .12f, .17f), "#ff7ad9", .4f, .9f).MirX();
            yield return new Model("head").Add(skull, .11f).Add(fin, .075f).Add(spots, .06f).Add(cheeks, .07f);
            yield return new Model("eye").Add(S.Ball(Vector3.zero, .4f, "#fffdf5", .95f, .3f).Paint((p, h) => { float r = new Vector2(p.x, p.y).magnitude; if (p.z > 0 && r < .27f) { h.c = Gfx.Hex("#0d1436"); h.e = 0; } if (p.z > 0 && new Vector2(p.x + .1f, p.y - .13f).magnitude < .09f) { h.c = Color.white; h.e = 2; } return h; }), .045f);

            yield return new Model("lumen").Add(S.Ell(Vector3.zero, new Vector3(.2f, .22f, .2f), "#ffcf3a", .8f, 1.0f).SU(S.Cone(new Vector3(0, .14f, 0), .1f, .24f, .03f, "#ffab1f", .8f, .9f), .08f), .05f)
                .Add(S.Ell(new Vector3(.24f, .14f, -.02f), new Vector3(.2f, .05f, .12f), "#c8fff0", .9f, .5f).Turn(0, 0, 24).MirX(), .045f);

            var urchin = S.Ball(Vector3.zero, .62f, "#2a1446", .85f, 0);
            for (int i = 0; i < 16; i++) { float y = 1 - (i + .5f) / 16 * 1.75f, r = Mathf.Sqrt(Mathf.Max(0, 1 - y * y)), a = i * 2.39996f; var d = new Vector3(Mathf.Cos(a) * r, y, Mathf.Sin(a) * r); if (d.z > .72f && Mathf.Abs(d.y) < .5f) continue; urchin = urchin.SU(S.Cap(d * .5f, d * 1.12f, .17f, .03f, "#ff3d81", .8f, .85f), .1f, 1.4f); }
            yield return new Model("gloom").Add(urchin, .085f);
            yield return new Model("gloomeye").Add(S.Ell(new Vector3(.22f, .1f, .52f), new Vector3(.17f, .2f, .12f), "#fff4d0", .9f, 1.7f).Paint((p, h) => { if (new Vector2(p.x - .19f, p.y - .07f).magnitude < .08f) { h.c = Gfx.Hex("#1a0720"); h.e = 0; } return h; }).Cut(S.Box(new Vector3(.2f, .36f, .5f), new Vector3(.4f, .13f, .4f), .02f, "#2a1446").Turn(0, 0, -16)).MirX(), .04f);

            var stalk = S.Ell(Vector3.zero, new Vector3(.42f, .36f, 1.0f), "#3a0f3f", .85f).SU(S.Cone(new Vector3(0, 0, 0), .3f, .9f, .03f, "#ff7a3d", .8f, 1f).Turn(90, 0, 0).Move(new Vector3(0, 0, .7f)), .2f).SU(S.Cap(new Vector3(.3f, .1f, -.3f), new Vector3(1.05f, .42f, -1.05f), .16f, .03f, "#ff7a3d", .8f, .9f).MirX(), .14f);
            yield return new Model("dart").Add(stalk, .085f).Add(S.Ell(new Vector3(.27f, .22f, .4f), new Vector3(.11f, .13f, .15f), "#fff4d0", .9f, 2f).MirX(), .045f);

            // Plants stand on Y; they glow a little by themselves.
            var cap = S.Ell(new Vector3(0, .62f, 0), new Vector3(.52f, .36f, .52f), "#ff6fb5", .6f, .35f).Cut(S.Ball(new Vector3(0, .26f, 0), .42f, "#ffd3ec", .3f, .9f), .06f);
            cap = cap.Paint((p, h) => { if (p.y > .56f) for (int i = 0; i < 9; i++) { float a = i * 2.4f, r = i == 0 ? 0 : .22f + .05f * i * .8f; if (new Vector2(p.x - Mathf.Cos(a) * r, p.z - Mathf.Sin(a) * r).magnitude < .1f - .004f * i) { h.c = Gfx.Hex("#fff3d6"); h.e = .8f; } } h.c = Color.Lerp(Gfx.Hex("#c13b9a"), h.c, Mathf.Clamp01((p.y - .5f) * 4 + .3f)); return h; });
            yield return new Model("shroom").Add(S.Cap(Vector3.zero, new Vector3(0, .6f, 0), .15f, .1f, "#ffe9d6", .4f, .3f), .07f).Add(cap, .05f);
            Field petals = S.Ell(new Vector3(.27f, 0, 0), new Vector3(.25f, .075f, .15f), "#8f7bff", .55f, .55f).Turn(0, 0, 24).Around(6);
            yield return new Model("flower").Add(S.Cap(Vector3.zero, new Vector3(.04f, .62f, 0), .045f, .035f, "#2fbf83", .3f, .1f), .05f).Add(petals.SU(S.Ball(Vector3.zero, .13f, "#ffe27a", .5f, 1.5f), .03f, .4f).Move(new Vector3(.04f, .66f, 0)), .045f);
            Field blade = S.Cap(new Vector3(0, 0, 0), new Vector3(.34f, .62f, 0), .075f, .012f, "#25c98f", .5f, .25f).SU(S.Cap(new Vector3(.34f, .62f, 0), new Vector3(.62f, .7f, 0), .02f, .055f, "#a7ffd0", .6f, 1.1f), .06f);
            yield return new Model("fern").Add(blade.Around(5), .055f);
            Field shard(Vector3 at, float h, float r, string c) => S.Cyl(new Vector3(0, h / 2, 0), r, r * .5f, h / 2, .02f, c, .95f, .7f).Move(at);
            yield return new Model("crystal").Add(shard(Vector3.zero, .95f, .17f, "#58e6ff").Turn(6, 0, -8).U(shard(new Vector3(.18f, 0, .06f), .6f, .12f, "#8df3ff").Turn(0, 0, -28)).U(shard(new Vector3(-.16f, 0, -.04f), .52f, .12f, "#3bbcff").Turn(-8, 0, 26)), .06f);
            yield return new Model("sprout").Add(S.Ell(new Vector3(.1f, .12f, 0), new Vector3(.13f, .05f, .08f), "#2f5f7a", .3f).Turn(0, 0, 30).MirX().U(S.Cap(Vector3.zero, new Vector3(0, .1f, 0), .03f, .03f, "#2f5f7a", .3f)), .045f);
            yield return new Model("rock").Add(S.Ell(Vector3.zero, new Vector3(.6f, .42f, .5f), "#343a72", .35f).SU(S.Ell(new Vector3(.4f, -.05f, .2f), new Vector3(.36f, .3f, .34f), "#414a8c", .35f), .1f), .1f);
            yield return new Model("moon").Add(S.Ball(Vector3.zero, 1, "#ffd9b0", .2f, .35f).Tint((p, c) => S.Mix(c, "#c98fa8", Mathf.Clamp01((S.N(p * 2.2f) - .45f) * 5))), .1f, 0).Add(S.Torus(Vector3.zero, 1.75f, .09f, "#ffb3d6", .3f, .6f).Turn(18, 0, 14), .07f, 0);
        }

        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            sky.SetColor("_Top", Gfx.Hex("#0a0a2e")); sky.SetColor("_Mid", Gfx.Hex("#3b1d78")); sky.SetColor("_Low", Gfx.Hex("#0d3a5c")); sky.SetFloat("_Stars", 1.4f); sky.SetFloat("_Bend", .1f);
            b.threshold.Override(.95f); b.intensity.Override(.95f); b.scatter.Override(.68f); v.intensity.Override(.26f); c.saturation.Override(8); c.contrast.Override(6);
        }
    }
}
