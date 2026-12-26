using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>A potter's workshop at sunset and six sleepy animals. An animal's zero is the rim of its pot: the head above, a bean of a body below. They look along +Z.</summary>
    public static class SnugPotArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Hit K(Hit h, string c, float g = .35f) { h.c = X(c); h.g = g; return h; }
        const string INK = "#33191c";

        static Field Body(float w, float deep, string c) => S.Ell(V(0, -deep * .45f, 0), V(w, deep * .62f, w * .86f), c, .3f);
        static Field Ear(Vector3 at, float r, string c, string inside) => S.Ell(at, V(r, r, r * .55f), c, .3f).Paint((p, h) => p.z > at.z + r * .25f && new Vector2(p.x - at.x, p.y - at.y).magnitude < r * .62f ? K(h, inside) : h);

        static Field Pal(int k)
        {
            switch (k)
            {
                case 0: // a ginger cat
                {
                    Field f = S.Ell(V(0, .46f, .02f), V(.70f, .54f, .56f), "#f08a34", .3f).SU(Body(.58f, .85f, "#f08a34"), .16f).SU(S.Cone(V(.40f, .80f, 0), .24f, .36f, .05f, "#f08a34", .3f).Turn(0, 0, -10).MirX(), .06f);
                    f = f.Paint((p, h) => p.y > .78f && p.z > .07f && Mathf.Abs(Mathf.Abs(p.x) - .47f) < .13f - (p.y - .8f) * .3f ? K(h, "#ffb9a0") : p.y > .55f && p.z > 0 && Mathf.Abs(p.x) < .24f && Mathf.Repeat(p.x * 6.2f + .5f, 1) < .42f ? K(h, "#c95a1c") : Mathf.Abs(p.x) > .5f && p.y < .62f && Mathf.Repeat(p.y * 5.5f, 1) < .4f ? K(h, "#c95a1c") : h);
                    return f.U(S.Ell(V(.15f, .30f, .50f), V(.20f, .15f, .13f), "#fff2df", .25f).MirX()).U(S.Ell(V(0, .40f, .60f), V(.065f, .045f, .045f), "#ff7a8c", .7f)).U(S.Cap(V(.40f, .30f, .48f), V(.80f, .36f, .40f), .014f, .010f, "#fff2df").MirX()).U(S.Cap(V(.40f, .24f, .48f), V(.78f, .18f, .40f), .014f, .010f, "#fff2df").MirX());
                }
                case 1: // a small giraffe
                {
                    Field f = S.Cap(V(0, -2.1f, 0), V(0, .55f, 0), .34f, .25f, "#ffc95a", .3f).SU(S.Ell(V(0, .78f, .06f), V(.36f, .33f, .40f), "#ffc95a", .3f), .10f).Paint((p, h) => S.N(p * 3.6f) is > .545f && p.y < .95f ? K(h, "#b8622a") : h);
                    return f.SU(S.Ell(V(0, .66f, .42f), V(.25f, .20f, .24f), "#ffe6b8", .3f), .06f).U(S.Ball(V(.09f, .70f, .635f), .032f, INK).MirX()).U(S.Cap(V(.15f, 1.02f, 0), V(.19f, 1.30f, -.02f), .05f, .05f, "#ffc95a").U(S.Ball(V(.19f, 1.34f, -.02f), .09f, "#8a4420", .4f)).MirX()).U(S.Ell(V(.46f, .92f, -.04f), V(.20f, .10f, .07f), "#ffc95a").Turn(0, 0, 4).MirX());
                }
                case 2: // an octopus
                {
                    Field f = S.Ell(V(0, .58f, 0), V(.76f, .70f, .70f), "#e8628e", .55f).SU(S.Cyl(V(0, -.05f, 0), .55f, .62f, .30f, .12f, "#e8628e", .5f), .14f).Paint((p, h) => p.y > .75f && S.N(p * 3.1f + Vector3.one * 7) > .57f ? K(h, "#ffa3bd", .55f) : h);
                    Field arm = S.Cap(V(.60f, .10f, 0), V(.92f, .06f, 0), .15f, .12f, "#e8628e", .5f).SU(S.Cap(V(.92f, .06f, 0), V(1.02f, -.26f, 0), .12f, .09f, "#e8628e", .5f), .05f).SU(S.Cap(V(1.02f, -.26f, 0), V(1.20f, -.30f, 0), .09f, .06f, "#ffa3bd", .5f), .04f); return f.SU(arm.Around(7).Turn(0, 13, 0), .05f).U(S.Ell(V(.40f, .36f, .58f), V(.10f, .06f, .05f), "#ff9fae").MirX()).U(S.Torus(Vector3.zero, .055f, .024f, "#8c2450", .6f).Turn(90, 0, 0).Move(V(0, .34f, .69f)));
                }
                case 3: // a rabbit with one ear down
                {
                    Field ear(float x, float turn, float len) => S.Ell(V(0, len * .5f, 0), V(.15f, len * .56f, .09f), "#e9e2ee", .3f).Paint((p, h) => p.z > .025f && Mathf.Abs(p.x) < .085f ? K(h, "#ffb0b8") : h).Turn(0, 0, turn).Move(V(x, .82f, -.02f));
                    Field f = S.Ell(V(0, .44f, .02f), V(.60f, .52f, .54f), "#e9e2ee", .3f).SU(Body(.52f, .85f, "#e9e2ee"), .14f).U(ear(.24f, -10, .95f)); f = f.U(ear(-.26f, 38, .55f)).U(S.Ell(V(0, -.27f, 0), V(.14f, .32f, .09f), "#ffb0b8", .3f).Turn(0, 0, -16).Move(V(-.66f, 1.10f, .06f)));
                    return f.U(S.Ell(V(.12f, .29f, .49f), V(.16f, .12f, .11f), "#ffffff").MirX()).U(S.Ell(V(0, .38f, .58f), V(.055f, .04f, .04f), "#ff7a8c", .7f)).U(S.Box(V(.042f, .17f, .56f), V(.038f, .06f, .025f), .015f, "#ffffff", .7f).MirX()).U(S.Ell(V(.42f, .30f, .40f), V(.11f, .07f, .05f), "#ffb4bd").MirX());
                }
                case 4: // a drake
                {
                    Field f = S.Ell(V(0, .52f, 0), V(.50f, .46f, .47f), "#1f9d74", .75f).SU(S.Cyl(V(0, -.02f, 0), .40f, .34f, .30f, .12f, "#1f9d74", .7f), .10f).Paint((p, h) => p.y < .10f && p.y > -.04f ? K(h, "#fff8ea", .3f) : p.y <= -.04f ? K(h, "#9a5a36", .3f) : h).U(Body(.50f, .80f, "#9a5a36").Cut(S.Box(V(0, .46f, 0), V(1, .5f, 1), .01f, "#9a5a36")));
                    return f.U(S.Ell(V(0, .42f, .56f), V(.24f, .075f, .26f), "#ffb52e", .6f)).U(S.Ell(V(0, .34f, .52f), V(.19f, .05f, .20f), "#e88a1a", .5f)).U(S.Cap(V(0, .94f, -.10f), V(.03f, 1.14f, -.24f), .06f, .025f, "#1f9d74", .7f)).U(S.Cap(V(0, .92f, -.16f), V(-.06f, 1.06f, -.34f), .05f, .025f, "#1f9d74", .7f)).U(S.Ell(V(.34f, .42f, .33f), V(.09f, .055f, .05f), "#ffa08a").MirX());
                }
                default: // a brown bear
                {
                    Field f = S.Ell(V(0, .50f, 0), V(.72f, .60f, .60f), "#a4683c", .25f).SU(Body(.62f, .85f, "#a4683c"), .16f).SU(Ear(V(.50f, .96f, -.02f), .21f, "#a4683c", "#f0b98c").MirX(), .04f);
                    return f.U(S.Ell(V(0, .34f, .50f), V(.30f, .22f, .20f), "#f4d0a4", .25f)).U(S.Ell(V(0, .44f, .68f), V(.10f, .07f, .055f), INK, .9f)).U(S.Cap(V(0, .38f, .70f), V(0, .28f, .70f), .016f, .016f, INK)).U(S.Ell(V(.48f, .36f, .42f), V(.11f, .07f, .05f), "#ef8f74").MirX());
                }
            }
        }

        public static IEnumerable<Model> Models()
        {
            float[] cell = { .068f, .066f, .070f, .062f, .058f, .068f }; for (int i = 0; i < 6; i++) yield return new Model("pal" + i).Add(Pal(i), cell[i]);
            yield return new Model("paw").Add(S.Ell(V(0, .02f, .02f), V(.15f, .12f, .19f), "#ffffff", .3f), .045f);
            // eyes, 1 unit apart in pairs: open, asleep, glad, surprised
            yield return new Model("eyes").Add(S.Ell(V(.20f, 0, 0), V(.075f, .098f, .045f), INK, .98f).MirX(), .026f).Add(S.Ball(V(.222f, .042f, .036f), .027f, "#ffffff", 1, 1.0f).MirX(), .016f);
            Field arc(int up) => p => { var q = new Vector2(Mathf.Abs(p.x) - .20f, up * (p.y + up * .02f)); float d = Mathf.Abs(q.magnitude - .082f), r = Mathf.Max(d, -q.y); return new Hit { d = Mathf.Sqrt(r * r + p.z * p.z) - .021f, c = X(INK), g = .5f }; };
            yield return new Model("glad").Add(arc(1), .019f); yield return new Model("sleep").Add(arc(-1), .019f);
            yield return new Model("wow").Add(S.Ell(V(.20f, .01f, 0), V(.13f, .145f, .05f), "#ffffff", .95f, .12f).MirX(), .038f).Add(S.Ball(V(.20f, .01f, .036f), .045f, INK, .98f).MirX(), .02f);

            // the wheel: a cast head on a wooden tub with a pan that catches the mud
            Field head = S.Cyl(V(0, -.07f, 0), 1.62f, 1.66f, .07f, .04f, "#c9b49a", .75f).Tint((p, c) => c * (.86f + .14f * Mathf.Sin(new Vector2(p.x, p.z).magnitude * 9))); yield return new Model("wheel").Add(head, .115f).Add(S.Ball(V(1.30f, .004f, 0), .055f, "#7a4a30", .4f).U(S.Ball(V(-.9f, .004f, .95f), .04f, "#7a4a30", .4f)), .04f);
            yield return new Model("pan").Add(S.Cyl(V(0, -.24f, 0), 1.92f, 2.08f, .20f, .07f, "#5f7f78", .7f).Cut(S.Cyl(V(0, -.02f, 0), 1.80f, 1.94f, .20f, .06f, "#7a3a24", .75f)), .125f);
            // the candle: the flame is drawn by the game, the stick is as tall as the time that is left
            yield return new Model("stick").Add(S.Cyl(V(0, .5f, 0), .27f, .26f, .5f, .07f, "#fff0cf", .5f, .10f), .085f);
            yield return new Model("holder").Add(S.Cyl(V(0, .05f, 0), .62f, .74f, .05f, .04f, "#d99a34", .85f).Cut(S.Cyl(V(0, .11f, 0), .56f, .66f, .05f, .03f, "#c4862a", .8f)).U(S.Cyl(V(0, .11f, 0), .33f, .36f, .10f, .03f, "#d99a34", .85f)).U(S.Torus(Vector3.zero, .18f, .05f, "#d99a34", .85f).Turn(90, 0, 0).Move(V(.88f, .16f, 0))), .062f);
            // the shelf, and things on the table and the wall
            yield return new Model("board").Add(S.Box(V(0, -.09f, 0), V(3.55f, .09f, .62f), .05f, "#8a4a26", .4f).Tint((p, c) => c * (.80f + .40f * Mathf.PerlinNoise(p.x * 1.1f + 9, p.z * 9 + p.y * 9 + 5))), .16f).Add(S.Cap(V(2.7f, -.2f, .35f), V(2.7f, -.75f, .55f), .07f, .07f, "#5a2c1a", .4f).U(S.Cap(V(2.7f, -.2f, -.3f), V(2.7f, -.72f, .5f), .055f, .055f, "#5a2c1a", .4f)).MirX(), .08f);
            yield return new Model("sponge").Add(S.Box(V(0, .17f, 0), V(.40f, .17f, .27f), .09f, "#ffd06a", .1f).Tint((p, c) => c * (S.N(p * 9) > .60f ? .62f : 1)), .055f);
            yield return new Model("water").Add(S.Cyl(V(0, .24f, 0), .42f, .58f, .24f, .05f, "#f2e6d0", .7f).Cut(S.Cyl(V(0, .34f, 0), .38f, .50f, .24f, .05f, "#f2e6d0", .7f)).U(S.Cyl(V(0, .32f, 0), .47f, .47f, .03f, .02f, "#a35e42", .98f)).Tint((p, c) => p.y > .16f && p.y < .24f ? X("#3f7fb0") : c), .062f);
            yield return new Model("tool").Add(S.Cap(V(-.55f, .06f, 0), V(.35f, .06f, 0), .055f, .045f, "#d99a5c", .4f).U(S.Ell(V(.52f, .06f, 0), V(.24f, .035f, .12f), "#e8b878", .4f)).U(S.Cap(V(-.55f, .06f, 0), V(-.75f, .06f, 0), .035f, .02f, "#c9c4bc", .8f)), .042f);
            yield return new Model("jar").Add(S.Cyl(V(0, .45f, 0), .34f, .40f, .45f, .10f, "#ffffff", .8f).Cut(S.Cyl(V(0, .62f, 0), .28f, .33f, .45f, .08f, "#5a2c1a", .4f)), .075f).Add(S.Cap(V(-.1f, .4f, 0), V(-.28f, 1.35f, .02f), .035f, .035f, "#d99a5c").U(S.Ell(V(-.31f, 1.48f, .02f), V(.07f, .16f, .07f), INK)).U(S.Cap(V(.08f, .4f, .05f), V(.20f, 1.25f, .05f), .035f, .035f, "#b8763c").U(S.Ell(V(.22f, 1.38f, .05f), V(.06f, .15f, .06f), "#f6e6c8"))), .05f);
            Field leaf = S.Ell(V(.34f, 0, 0), V(.34f, .035f, .13f), "#5f9a4a", .4f).Turn(0, 0, 28); yield return new Model("plant").Add(S.Cyl(V(0, .30f, 0), .30f, .42f, .30f, .06f, "#d8693c", .3f), .075f).Add(leaf.Around(7).Move(V(0, .62f, 0)).U(leaf.Turn(0, 0, 26).Around(5).Turn(0, 30, 0).Move(V(0, .70f, 0))).U(leaf.Turn(0, 0, -46).Scale(1.25f).Around(6).Turn(0, 14, 0).Move(V(0, .58f, 0))), .06f);
            yield return new Model("bunting").Add(S.Extrude(q => { float a = Mathf.Abs(q.x) * .86f - (q.y + .62f) * .42f; return Mathf.Max(a, q.y); }, .02f, .015f, "#ffffff", .2f), .05f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            sky.SetColor("_Top", X("#5a2230")); sky.SetColor("_Mid", X("#a8502c")); sky.SetColor("_Low", X("#3a1616")); b.threshold.Override(1.0f); b.intensity.Override(.75f); v.intensity.Override(.26f); c.saturation.Override(8); c.contrast.Override(8);
        }
    }
}
