using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>A hen, her motorbike, and what she jumps over. The bike looks along +X; its wheels stand on y = 0.</summary>
    public static class StuntBikeArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        const string INK = "#33243a", ORANGE = "#ff7a2e", CREAM = "#fff3dc", STEEL = "#6d7196", GOLD = "#ffd23c", RED = "#ff4d5e";
        public static IEnumerable<Model> Models()
        {
            // wheels at -.82 and .82, .44 high
            yield return new Model("bike").Add(P(S.Ell(V(.22f, 1.02f, 0), V(.42f, .22f, .20f), ORANGE, .8f).SU(S.Cap(V(-.15f, .96f, 0), V(-.72f, 1.12f, 0), .13f, .09f, ORANGE, .8f), .08f).U(S.Cap(V(-.1f, 1.10f, 0), V(-.62f, 1.20f, 0), .10f, .09f, INK, .3f)).U(S.Box(V(.02f, .62f, 0), V(.26f, .20f, .17f), .08f, STEEL, .7f)).U(S.Ell(V(.84f, .93f, 0), V(.30f, .07f, .13f), ORANGE, .8f).Turn(0, 0, -6))), .042f)
                .Add(P(S.Cap(V(.82f, .44f, .15f), V(.52f, 1.32f, .13f), .05f, .05f, CREAM, .8f).MirZ().U(S.Cap(V(-.82f, .44f, .14f), V(-.08f, .55f, .12f), .055f, .06f, STEEL, .7f).MirZ()).U(S.Cap(V(.50f, 1.36f, -.34f), V(.50f, 1.36f, .34f), .045f, .045f, INK, .4f)).U(S.Cap(V(.1f, .44f, -.22f), V(-.95f, .66f, -.24f), .06f, .09f, GOLD, .9f)).U(S.Ball(V(.70f, 1.16f, 0), .12f, "#fff2a8", .9f, .9f))), .032f);
            yield return new Model("wheel").Add(P(S.Torus(Vector3.zero, .335f, .105f, INK, .25f).Turn(90, 0, 0)), .034f).Add(P(S.Torus(Vector3.zero, .235f, .032f, GOLD, .8f).Turn(90, 0, 0).U(S.Cyl(Vector3.zero, .07f, .07f, .12f, .03f, CREAM, .7f).Turn(90, 0, 0)).U(S.Cap(V(-.22f, 0, 0), V(.22f, 0, 0), .022f, .022f, CREAM, .7f)).U(S.Cap(V(0, -.22f, 0), V(0, .22f, 0), .022f, .022f, CREAM, .7f))), .024f);
            // the hen sits at the origin, wings to the handlebar
            Field hen = S.Ell(V(-.02f, .26f, 0), V(.34f, .30f, .28f), "#fffaf0", .25f).SU(S.Cap(V(-.28f, .34f, 0), V(-.52f, .62f, 0), .15f, .07f, "#fffaf0", .25f), .08f).SU(S.Cap(V(.14f, .42f, 0), V(.20f, .80f, 0), .17f, .19f, "#fffaf0", .25f), .08f).SU(S.Cap(V(.10f, .36f, .24f), V(.60f, .28f, .26f), .09f, .06f, "#ffeeda", .25f).MirZ(), .04f);
            yield return new Model("hen").Add(P(hen), .042f).Add(P(S.Ell(V(.17f, .92f, 0), V(.235f, .17f, .225f), "#3f62e8", .9f).Cut(S.Box(V(.17f, .68f, 0), V(.5f, .15f, .5f), .01f, "#3f62e8"), .02f).U(S.Box(V(.17f, 1.02f, 0), V(.20f, .09f, .045f), .03f, CREAM, .8f)).U(S.Cone(Vector3.zero, .075f, .22f, .02f, "#ffa62e", .5f).Turn(0, 0, -90).Move(V(.36f, .78f, 0))).U(S.Ell(V(.36f, .64f, 0), V(.045f, .09f, .04f), RED, .4f)).U(S.Ell(V(.315f, .84f, .115f), V(.05f, .065f, .055f), INK, .95f).MirZ()).U(S.Cap(V(-.02f, .04f, .20f), V(.10f, -.42f, .20f), .045f, .04f, "#ffa62e", .4f).MirZ())), .028f);
            Field cape = p => { float z = p.z, u = -p.x; var q = V(Mathf.Abs(u - .42f) - .42f, Mathf.Abs(p.y - .07f * Mathf.Sin(u * 7)) - .018f, Mathf.Abs(z) - (.13f + .20f * u)); float d = Mathf.Max(q.x, Mathf.Max(q.y, q.z)) * .8f - .02f; bool star = new Vector2(u - .5f, z).magnitude < .13f; return new Hit { d = d, c = star ? X(GOLD) : X(RED), k = 1, g = .3f }; }; yield return new Model("cape").Add(cape, .036f);
            // what lies in the hole
            yield return new Model("bus").Add(P(S.Box(V(0, 1.15f, 0), V(1.05f, .82f, 1.9f), .22f, GOLD, .7f).U(S.Box(V(0, 1.45f, 0), V(1.075f, .27f, 1.55f), .06f, "#5fc8f0", .95f)).U(S.Box(V(0, .72f, 0), V(1.08f, .06f, 1.92f), .03f, INK, .4f)).U(S.Box(V(0, 1.45f, 0), V(.80f, .28f, 1.92f), .06f, "#5fc8f0", .95f)).U(S.Cyl(Vector3.zero, .36f, .36f, .14f, .08f, INK, .3f).Turn(0, 0, 90).Move(V(1.0f, .36f, 1.1f)).MirX().MirZ()).U(S.Ball(V(.66f, .72f, 1.9f), .12f, "#fff2a8", .9f, .8f).MirX().MirZ())), .075f);
            yield return new Model("fin").Add(P(S.Ell(V(0, .15f, 0), V(1.0f, .34f, .38f), "#6f86c4", .7f).SU(S.Cone(V(-.1f, .3f, 0), .42f, 1.0f, .04f, "#6f86c4", .7f).Paint((p, h) => { h.d = Mathf.Max(h.d, Mathf.Abs(p.z) - .11f); return h; }), .10f).U(S.Ball(V(.72f, .30f, .24f), .07f, INK, .9f).MirZ())), .055f);
            yield return new Model("cake").Add(P(S.Cyl(V(0, .5f, 0), 1.25f, 1.2f, .5f, .14f, "#ff9ec4", .4f).U(S.Cyl(V(0, 1.4f, 0), .85f, .8f, .42f, .12f, CREAM, .4f)).U(S.Torus(V(0, .98f, 0), 1.12f, .13f, CREAM, .4f)).U(S.Torus(V(0, 1.80f, 0), .72f, .11f, "#ff9ec4", .4f)).U(S.Ball(V(0, 1.98f, 0), .24f, RED, .9f))), .075f);
            yield return new Model("barrel").Add(P(S.Cyl(V(0, .6f, 0), .42f, .42f, .6f, .10f, "#4a90e8", .6f).SU(S.Ell(V(0, .6f, 0), V(.50f, .5f, .50f), "#4a90e8", .6f), .08f).U(S.Torus(V(0, .28f, 0), .45f, .05f, CREAM, .7f)).U(S.Torus(V(0, .92f, 0), .45f, .05f, CREAM, .7f))), .055f);
            yield return new Model("duck").Add(P(S.Ell(V(-.05f, .62f, 0), V(1.0f, .62f, .78f), GOLD, .7f).SU(S.Cap(V(-.75f, .8f, 0), V(-1.12f, 1.2f, 0), .24f, .08f, GOLD, .7f), .12f).SU(S.Ball(V(.52f, 1.52f, 0), .52f, GOLD, .7f), .12f).U(S.Ell(V(1.05f, 1.42f, 0), V(.28f, .11f, .24f), "#ff8a2a", .7f)).U(S.Ball(V(.86f, 1.70f, .28f), .10f, INK, .95f).MirZ())), .07f);
            yield return new Model("post").Add(P(S.Cap(Vector3.zero, V(0, 11.4f, 0), .22f, .16f, STEEL, .4f).U(S.Box(V(0, 11.8f, -.1f), V(1.3f, .75f, .16f), .10f, INK, .4f))), .10f).Add(P(S.Ball(V(.45f, 11.45f, -.32f), .28f, "#fff6d0", .5f, 1).MirX().U(S.Ball(V(.45f, 12.15f, -.32f), .28f, "#fff6d0", .5f, 1).MirX())), .08f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { GridironArt.Look(sky, b, v, c); sky.SetColor("_Top", X("#2b1f66")); sky.SetColor("_Mid", X("#8a4fa8")); sky.SetColor("_Low", X("#ff9a7a")); sky.SetFloat("_Stars", .8f); }
    }
}
