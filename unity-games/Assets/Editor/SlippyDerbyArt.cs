using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    public static class SlippyDerbyArt
    {
        static Model Beast(string name, Field body, Field face, float cell = .085f) => new Model(name).Add(body, cell).Add(face, .042f);
        static Field Eyes(float x, float y, float z, float r, string iris = "#1b1430") => S.Ball(new Vector3(x, y, z), r, iris, .98f).Paint((p, h) => { if ((new Vector3(Mathf.Abs(p.x) - x + r * .3f, p.y - y - r * .42f, p.z - z - r * .8f)).magnitude < r * .42f) { h.c = Color.white; h.e = .8f; } return h; }).MirX();

        // Everyone sits in a swim ring, looks along +Z, bottom at 0.
        public static IEnumerable<Model> Models()
        {
            Field sit(string skin, string belly) => S.Ell(new Vector3(0, .62f, 0), new Vector3(.46f, .55f, .42f), skin, .35f).SU(S.Ell(new Vector3(0, .62f, .2f), new Vector3(.32f, .42f, .27f), belly, .3f), .07f, .4f).SU(S.Cap(new Vector3(.24f, .38f, .3f), new Vector3(.34f, .5f, .92f), .15f, .13f, skin, .35f).MirX(), .1f).SU(S.Ell(new Vector3(.35f, .58f, .98f), new Vector3(.13f, .17f, .09f), belly, .35f).MirX(), .05f, .5f);
            Field head(string skin, float w = .5f, float h = .44f) => S.Ell(new Vector3(0, 1.38f, .06f), new Vector3(w, h, .45f), skin, .4f);

            var otter = sit("#a8683a", "#ffe3bd").SU(head("#a8683a"), .12f).SU(S.Ell(new Vector3(0, 1.26f, .4f), new Vector3(.27f, .19f, .17f), "#ffe9cc", .4f), .06f, .4f).SU(S.Ball(new Vector3(.4f, 1.72f, 0), .13f, "#8b5230", .4f).MirX(), .06f);
            yield return Beast("otter", otter, Eyes(.2f, 1.45f, .44f, .085f).U(S.Ell(new Vector3(0, 1.34f, .57f), new Vector3(.085f, .06f, .05f), "#3a1d18", .9f)).U(S.Ell(new Vector3(.33f, 1.3f, .38f), new Vector3(.09f, .06f, .05f), "#ff9d8a", .3f, .1f).MirX()));
            var frog = sit("#4fc24a", "#e6ffb0").SU(head("#4fc24a", .56f, .38f), .12f).SU(S.Ball(new Vector3(.29f, 1.72f, .12f), .2f, "#4fc24a", .5f).MirX(), .07f).Cut(S.Cap(new Vector3(-.3f, 1.29f, .5f), new Vector3(.3f, 1.29f, .5f), .022f, .022f, "#1f6a34", .2f), .03f);
            yield return Beast("frog", frog, S.Ball(new Vector3(.3f, 1.76f, .2f), .155f, "#fffdf0", .95f, .15f).Paint((p, h) => { if (p.z > .28f && new Vector2(Mathf.Abs(p.x) - .3f, p.y - 1.77f).magnitude < .08f) { h.c = Gfx.Hex("#15131f"); h.e = 0; } return h; }).MirX());
            var pig = sit("#ff9fb6", "#ffd0da").SU(head("#ff9fb6", .5f, .45f), .12f).SU(S.Cap(new Vector3(0, 1.32f, .4f), new Vector3(0, 1.32f, .56f), .18f, .165f, "#ff7f9f", .5f), .04f, .5f).SU(S.Cone(new Vector3(.32f, 1.68f, .08f), .15f, .27f, .03f, "#ff86a4", .4f).MirX(), .05f);
            yield return Beast("pig", pig, Eyes(.24f, 1.5f, .43f, .075f).U(S.Ell(new Vector3(.065f, 1.33f, .72f), new Vector3(.032f, .055f, .03f), "#b8375d", .3f).MirX()));
            var duck = sit("#ffd23a", "#fff2a6").SU(head("#ffd23a", .47f, .45f), .12f).SU(S.Cap(new Vector3(0, 1.78f, 0), new Vector3(0, 2.0f, -.12f), .075f, .03f, "#ffbf1f", .4f), .06f);
            yield return Beast("duck", duck, Eyes(.21f, 1.48f, .42f, .08f).U(S.Ell(new Vector3(0, 1.32f, .56f), new Vector3(.2f, .07f, .2f), "#ff8a1f", .6f).SU(S.Ell(new Vector3(0, 1.37f, .53f), new Vector3(.14f, .07f, .15f), "#ff9c33", .6f), .03f)));
            var hippo = sit("#8f86d8", "#d8d0ff").SU(head("#8f86d8", .5f, .42f), .12f).SU(S.Ell(new Vector3(0, 1.24f, .38f), new Vector3(.42f, .27f, .3f), "#a79ff0", .5f), .08f).SU(S.Ball(new Vector3(.36f, 1.74f, -.02f), .1f, "#7a70c8", .4f).MirX(), .05f);
            yield return Beast("hippo", hippo, Eyes(.24f, 1.58f, .4f, .075f).U(S.Ell(new Vector3(.17f, 1.36f, .64f), new Vector3(.05f, .035f, .03f), "#5a4fae", .3f).MirX()));
            yield return new Model("arm").Add(S.Cap(Vector3.zero, new Vector3(0, .52f, 0), .115f, .135f, "#ffffff", .35f).SU(S.Ball(new Vector3(0, .58f, 0), .15f, "#ffffff", .35f), .04f), .06f);
            yield return new Model("ring").Add(S.Torus(new Vector3(0, .3f, .1f), .68f, .3f, "#ffffff", .8f).Keep(p => Mathf.Repeat(Mathf.Atan2(p.z - .1f, p.x) / Mathf.PI * 4, 2) < .8f, "#fffaf0"), .085f);
            yield return new Model("crown").Add(S.Torus(Vector3.zero, .2f, .05f, "#ffc21f", .95f, .25f).SU(S.Cone(new Vector3(.2f, 0, 0), .075f, .26f, .025f, "#ffd84a", .95f, .25f).Around(5), .04f), .032f);

            // The park.
            yield return new Model("pillar").Add(S.Cyl(new Vector3(0, .5f, 0), .5f, .5f, .5f, .02f, "#ffffff", .5f), .16f);
            yield return new Model("ball").Add(S.Ball(Vector3.zero, .8f, "#ffffff", .9f).Tint((p, c) => { float a = Mathf.Repeat(Mathf.Atan2(p.z, p.x) / Mathf.PI * 3, 3); return Mathf.Abs(p.y) > .7f ? c : a < 1 ? Gfx.Hex("#ff4d6d") : a < 2 ? c : Gfx.Hex("#ffd23a"); }), .1f);
            yield return new Model("pad").Add(S.Extrude(q => { q.x = Mathf.Abs(q.x); float d = Mathf.Abs(q.y + q.x * .8f) * .78f - .2f; return Mathf.Max(d, q.x - .95f); }, .07f, .05f, "#ffffff", .6f, 1.5f).Turn(90, 0, 0), .07f);
            var trunk = S.Cap(Vector3.zero, new Vector3(.35f, 1.6f, 0), .2f, .15f, "#c98d55", .2f).SU(S.Cap(new Vector3(.35f, 1.6f, 0), new Vector3(1.0f, 3.0f, 0), .15f, .11f, "#d9a066", .2f), .1f).Paint((p, h) => { h.d += .018f * Mathf.Sin(p.y * 16); return h; });
            Field leaf = S.Cap(new Vector3(0, 0, 0), new Vector3(.75f, .22f, 0), .1f, .17f, "#2fae5a", .45f).SU(S.Cap(new Vector3(.75f, .22f, 0), new Vector3(1.45f, -.35f, 0), .17f, .03f, "#57d06a", .45f), .1f);
            yield return new Model("palm").Add(trunk, .1f).Add(leaf.Around(7).Move(new Vector3(1.0f, 3.0f, 0)), .1f).Add(S.Ball(new Vector3(1.15f, 2.86f, .16f), .15f, "#8a5a32", .4f).U(S.Ball(new Vector3(.9f, 2.84f, -.14f), .14f, "#8a5a32", .4f)), .08f);
            yield return new Model("isle").Add(S.Ell(new Vector3(0, -.35f, 0), new Vector3(3.6f, .95f, 3.0f), "#ffe2a3", .15f).SU(S.Ell(new Vector3(-.4f, .3f, .2f), new Vector3(1.9f, .75f, 1.6f), "#62cf62", .2f), .25f, .3f).SU(S.Ell(new Vector3(1.6f, .05f, -.9f), new Vector3(.7f, .55f, .6f), "#9a8fb0", .2f), .12f, .4f), .26f);
            Field flower = S.Ell(new Vector3(0, .5f, 0), new Vector3(1.35f, .42f, 1.35f), "#ff6f91", .7f).Tint((p, c) => Mathf.Repeat(Mathf.Atan2(p.z, p.x) / Mathf.PI * 4, 2) < 1 ? c : Gfx.Hex("#fff5ea")).Cut(S.Box(new Vector3(0, -.2f, 0), new Vector3(3, .62f, 3), 0, "#ffd0b0"), .04f);
            yield return new Model("parasol").Add(flower.Move(new Vector3(0, 1.4f, 0)), .11f).Add(S.Cap(Vector3.zero, new Vector3(0, 2.3f, 0), .06f, .06f, "#fff5ea", .4f), .07f);
            yield return new Model("arch").Add(S.Torus(Vector3.zero, 1, .13f, "#ffffff", .85f).Turn(90, 0, 0).Keep(p => Mathf.Repeat(Mathf.Atan2(p.y, p.x) / Mathf.PI * 8, 2) < 1, "#fffaf0"), .06f);
            yield return new Model("buoy").Add(S.Ell(Vector3.zero, new Vector3(.5f, .42f, .5f), "#ffffff", .8f), .12f);
            yield return new Model("cloud").Add(S.Ball(Vector3.zero, 1, "#ffffff", .05f).SU(S.Ball(new Vector3(1.15f, -.2f, .1f), .75f, "#ffffff", .05f), .3f).SU(S.Ball(new Vector3(-1.2f, -.15f, 0), .8f, "#ffffff", .05f), .3f).SU(S.Ball(new Vector3(.3f, .35f, -.4f), .7f, "#ffffff", .05f), .3f).SU(S.Ball(new Vector3(2f, -.4f, 0), .45f, "#ffffff", .05f), .25f), .22f, .5f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            sky.SetColor("_Top", Gfx.Hex("#1f8fe8")); sky.SetColor("_Mid", Gfx.Hex("#aeeaff")); sky.SetColor("_Low", Gfx.Hex("#7fe3ee")); sky.SetFloat("_Clouds", .85f); sky.SetFloat("_SunDisc", .8f); sky.SetFloat("_Stars", 0);
            b.threshold.Override(1.05f); b.intensity.Override(.45f); v.intensity.Override(.12f); c.saturation.Override(10); c.contrast.Override(6);
        }
    }
}
