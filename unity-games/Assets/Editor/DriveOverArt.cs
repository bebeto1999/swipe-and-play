using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>A wind-up car with a pudding, wooden contraptions and the toys of a child's room. Everything looks along +Z; the top of the track is y = 0.</summary>
    public static class DriveOverArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        const string INK = "#3a2a4a", CREAM = "#fff6e4", RED = "#ff4d5e", BLUE = "#4f7fe8", GOLD = "#ffd23c", WOOD = "#f0c080", DARK = "#c08850", STEEL = "#8a90b8", GREEN = "#5fc87a", PINK = "#ff9ec4";
        public static IEnumerable<Model> Models()
        {
            yield return new Model("car").Add(P(S.Box(V(0, .52f, 0), V(.46f, .20f, .84f), .15f, BLUE, .85f).SU(S.Box(V(0, .78f, -.08f), V(.38f, .16f, .46f), .12f, BLUE, .85f), .06f)), .036f)
                .Add(P(S.Box(V(0, .78f, -.08f), V(.392f, .085f, .30f), .03f, "#bfeaff", .95f).U(S.Box(V(0, .78f, -.08f), V(.27f, .085f, .472f), .03f, "#bfeaff", .95f)).U(S.Box(V(0, .40f, .84f), V(.42f, .07f, .07f), .06f, CREAM, .8f)).U(S.Box(V(0, .40f, -.84f), V(.42f, .07f, .07f), .06f, CREAM, .8f)).U(S.Ball(V(.27f, .58f, .82f), .10f, "#fff2a8", .9f, .8f).MirX()).U(S.Cyl(V(0, .96f, -.08f), .42f, .46f, .035f, .03f, CREAM, .9f))), .028f);
            yield return new Model("wheel").Add(P(S.Cyl(Vector3.zero, .29f, .29f, .11f, .07f, INK, .3f).U(S.Cyl(Vector3.zero, .15f, .15f, .135f, .04f, GOLD, .8f)).Turn(0, 0, 90)), .030f);
            yield return new Model("key").Add(P(S.Cap(V(0, 0, .1f), V(0, 0, -.22f), .055f, .055f, GOLD, .9f).U(S.Torus(Vector3.zero, .15f, .055f, GOLD, .9f).Turn(90, 0, 0).Move(V(.19f, 0, -.30f)).MirX())), .024f);
            yield return new Model("pudding").Add(P(S.Cyl(V(0, .30f, 0), .42f, .29f, .27f, .09f, "#ffd566", .9f).SU(S.Cyl(V(0, .57f, 0), .30f, .28f, .05f, .05f, "#a8501e", .95f), .03f).U(S.Ell(V(.20f, .47f, .18f), V(.07f, .16f, .07f), "#a8501e", .95f)).U(S.Ell(V(-.26f, .45f, .06f), V(.07f, .14f, .07f), "#a8501e", .95f)).U(S.Ell(V(.02f, .48f, -.27f), V(.08f, .13f, .06f), "#a8501e", .95f)).U(S.Ell(V(0, .68f, 0), V(.16f, .10f, .16f), CREAM, .5f)).U(S.Ball(V(0, .80f, 0), .10f, RED, .95f))), .028f);
            // contraptions
            Field Groove(Field f, float len) => f.Paint((p, h) => { if (p.y > -.06f && Mathf.Abs(Mathf.Abs(p.x) - .5f) < .13f) h.c = X("#b47a48"); return h; });
            yield return new Model("plank").Add(P(Groove(S.Box(V(0, -.14f, 1.09f), V(1.12f, .14f, 1.08f), .04f, "#ff9f6a", .4f), 2)), .07f).Add(P(S.Cap(V(-1.22f, -.14f, 0), V(1.22f, -.14f, 0), .15f, .15f, STEEL, .7f)), .04f);
            yield return new Model("disc").Add(P(Groove(S.Cyl(V(0, -.16f, 0), 2.66f, 2.66f, .16f, .05f, PINK, .4f), 5).Paint((p, h) => { if (p.y > -.05f && Mathf.Abs(p.x) > 1.15f) h.c = X(new Vector2(Mathf.Abs(p.x) - 1.85f, p.z).magnitude < .42f ? CREAM : "#ff7aa8"); return h; }).U(S.Cyl(V(0, -.9f, 0), .7f, .5f, .7f, .08f, DARK, .3f))), .10f);
            yield return new Model("glove").Add(P(S.Ell(V(0, 0, .15f), V(.62f, .60f, .66f), RED, .85f).SU(S.Ell(V(.02f, .30f, -.05f), V(.50f, .36f, .46f), RED, .85f), .12f).SU(S.Cap(V(.52f, .10f, -.20f), V(.55f, .18f, .26f), .20f, .17f, RED, .85f), .05f).U(S.Cyl(Vector3.zero, .42f, .46f, .17f, .07f, CREAM, .6f).Turn(90, 0, 0).Move(V(0, 0, -.58f)))), .048f);
            Field coil = p => { float a = Mathf.Atan2(p.y, p.x), r = new Vector2(p.x, p.y).magnitude, z = Mathf.Repeat(p.z * 8 - a / 6.2832f, 1) - .5f; float d = Mathf.Max(new Vector2(r - .23f, z / 8 * 1.0f).magnitude - .035f, Mathf.Max(-p.z, p.z - 1)); return new Hit { d = d * .7f, c = X(STEEL), k = 1, g = .8f }; }; yield return new Model("spring").Add(coil, .03f);
            yield return new Model("box").Add(P(S.Box(V(0, -.35f, -.35f), V(.95f, 1.35f, .75f), .12f, GOLD, .5f).U(S.Cyl(Vector3.zero, .50f, .50f, .06f, .03f, INK, .3f).Turn(90, 0, 0).Move(V(0, .75f, .40f))).Paint((p, h) => { if (h.c == X(GOLD) && Mathf.Repeat(p.y * .9f + p.x * .9f, 1) < .4f && p.z > .3f) h.c = X("#ff9f3a"); return h; })), .09f);
            yield return new Model("stamp").Add(P(S.Cyl(V(0, .32f, 0), 1.16f, 1.16f, .32f, .08f, "#9a6ae0", .6f).U(S.Cyl(V(0, .06f, 0), 1.06f, 1.06f, .07f, .03f, INK, .3f)).U(S.Cyl(V(0, 1.3f, 0), .24f, .24f, .8f, .06f, WOOD, .4f)).U(S.Torus(V(0, .64f, 0), .95f, .07f, CREAM, .6f))), .075f);
            yield return new Model("gantry").Add(P(S.Box(V(1.62f, 1.05f, 0), V(.17f, 2.75f, .22f), .06f, GREEN, .5f).MirX().U(S.Box(V(0, 3.8f, 0), V(1.8f, .20f, .26f), .08f, GREEN, .5f)).U(S.Cyl(V(0, 3.8f, 0), .42f, .42f, .26f, .06f, CREAM, .5f))), .085f);
            yield return new Model("ball").Add(P(S.Ball(Vector3.zero, .95f, "#ffffff", .8f).Paint((p, h) => { float a = Mathf.Repeat(Mathf.Atan2(p.y, p.x) / 6.2832f * 6, 6); int i = (int)a; h.c = Mathf.Abs(p.z) > .80f ? X(CREAM) : i % 3 == 0 ? X(RED) : i % 3 == 1 ? X(CREAM) : X(BLUE); return h; })), .055f);
            yield return new Model("chute").Add(P(S.Box(V(0, -.95f, -.1f), V(.95f, .78f, .85f), .08f, WOOD, .3f).U(S.Box(V(.88f, -.05f, -.1f), V(.09f, .26f, .85f), .05f, GREEN, .5f).MirX())), .09f);
            yield return new Model("tile").Add(P(Groove(S.Box(V(0, -.15f, 0), V(1.1f, .15f, .485f), .05f, "#ff8a7a", .5f), 1)), .06f);
            yield return new Model("leg").Add(P(S.Cyl(V(0, -.65f, 0), .55f, .42f, .66f, .08f, DARK, .3f)), .06f);
            yield return new Model("arch").Add(P(S.Box(V(1.5f, .7f, 0), V(.16f, 2.4f, .16f), .06f, RED, .6f).MirX().U(S.Ball(V(1.5f, 3.25f, 0), .27f, GOLD, .9f).MirX())), .065f).Add(P(S.Box(V(0, 2.65f, 0), V(1.45f, .42f, .07f), .03f, CREAM, .4f).Paint((p, h) => { int a = Mathf.FloorToInt(p.x / .29f) + Mathf.FloorToInt((p.y - 2.23f) / .28f); if ((a & 1) == 0) h.c = X(INK); return h; })), .045f);
            yield return new Model("bulb").Add(S.Ball(Vector3.zero, .30f, "#ffffff", .7f, .35f), .04f);
            yield return new Model("post").Add(P(S.Cyl(V(0, -.12f, 0), .20f, .15f, .26f, .05f, INK, .4f)), .04f);
            // the room
            yield return new Model("block").Add(P(S.Box(V(0, .85f, 0), V(.85f, .85f, .85f), .16f, CREAM, .4f).Paint((p, h) => { var a = V(Mathf.Abs(p.x), Mathf.Abs(p.y - .85f), Mathf.Abs(p.z)); bool x = a.x >= a.y && a.x >= a.z, y = !x && a.y >= a.z; float u = x ? a.z : a.x, w = y ? a.z : a.y; if (Mathf.Max(u, w) < .56f) h.c = x ? X(RED) : y ? X(GOLD) : X(BLUE); if (new Vector2(u, w).magnitude < .28f) h.c = X(CREAM); return h; })), .075f);
            yield return new Model("books").Add(P(S.Box(V(0, .24f, 0), V(1.35f, .22f, 1.0f), .06f, "#9a6ae0", .4f).U(S.Box(V(.05f, .70f, .05f), V(1.15f, .20f, .9f), .06f, "#ff9f3a", .4f).Turn(0, 14, 0)).U(S.Box(V(-.05f, 1.10f, 0), V(1.0f, .17f, .75f), .06f, GREEN, .4f).Turn(0, -20, 0))), .085f);
            yield return new Model("crayon").Add(P(S.Cap(V(0, .34f, -1.3f), V(0, .34f, 1.0f), .34f, .34f, PINK, .4f).U(S.Cone(Vector3.zero, .30f, .6f, .06f, "#ff5f9a", .4f).Turn(90, 0, 0).Move(V(0, .34f, 1.3f))).U(S.Cap(V(.95f, .30f, -1.0f), V(1.15f, .30f, 1.0f), .30f, .30f, "#5fc8f0", .4f)).Paint((p, h) => { if (Mathf.Abs(Mathf.Abs(p.z) - .7f) < .07f) h.c = X(INK); return h; })), .075f);
            yield return new Model("bear").Add(P(S.Ell(V(0, .95f, 0), V(.85f, .95f, .75f), "#c8895a", .1f).SU(S.Ball(V(0, 2.25f, .1f), .72f, "#c8895a", .1f), .1f).SU(S.Ball(V(.52f, 2.82f, .05f), .27f, "#c8895a", .1f).MirX(), .06f).SU(S.Cap(V(.70f, 1.35f, .1f), V(1.12f, .75f, .45f), .27f, .25f, "#c8895a", .1f).MirX(), .08f).SU(S.Cap(V(.45f, .35f, .35f), V(.75f, .33f, 1.15f), .33f, .33f, "#c8895a", .1f).MirX(), .08f).U(S.Ell(V(0, 1.0f, .30f), V(.55f, .62f, .50f), "#f0c89a", .1f)).U(S.Ell(V(0, 2.08f, .68f), V(.32f, .25f, .25f), "#f0c89a", .1f)).U(S.Ell(V(0, 2.2f, .91f), V(.11f, .08f, .07f), INK, .9f)).U(S.Ball(V(.27f, 2.42f, .70f), .085f, INK, .95f).MirX())), .075f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { GridironArt.Look(sky, b, v, c); sky.SetColor("_Top", X("#8fd4cc")); sky.SetColor("_Mid", X("#a8e0d8")); sky.SetColor("_Low", X("#c8ece4")); sky.SetFloat("_Stars", 0); }
    }
}
