using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Toy players in parts, a ball, goal posts, light towers and an airship. Everything looks towards +z; what is white takes the team's colour.</summary>
    public static class GridironArt
    {
        static Color X(string h) => Gfx.Hex(h); static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        public static IEnumerable<Model> Models()
        {
            // a player, 2.1 high: a big helmet, wide pads, short legs
            yield return new Model("helmet").Add(S.Ell(V(0, .34f, -.02f), V(.40f, .38f, .43f), "#ffffff", .85f).Cut(S.Ell(V(0, .24f, .36f), V(.27f, .20f, .26f), "#3a2436", .3f), .03f).U(P(S.Ell(V(0, .24f, .14f), V(.27f, .22f, .22f), "#c98a5e", .4f))).Keep(p => Mathf.Abs(p.x) < .06f && p.y > .42f, "#fff6e0"), .038f).Add(P(S.Cap(V(-.27f, .16f, .30f), V(.27f, .16f, .30f), .030f, .030f, "#e8ecf4", .9f).U(S.Cap(V(-.24f, .05f, .30f), V(.24f, .05f, .30f), .030f, .030f, "#e8ecf4", .9f)).U(S.Cap(V(0, .18f, .40f), V(0, .03f, .37f), .026f, .026f, "#e8ecf4", .9f)).U(S.Ball(V(.10f, .30f, .325f), .042f, "#1c1030", .9f).MirX())), .024f);
            yield return new Model("torso").Add(S.Cyl(V(0, .30f, 0), .27f, .33f, .26f, .12f, "#ffffff", .35f).SU(S.Ell(V(.27f, .50f, 0), V(.25f, .18f, .24f), "#ffffff", .35f).MirX(), .08f).Tint((p, c) => Mathf.Abs(p.y - .22f) < .045f ? new Color(1, 1, 1) * .72f : c).U(P(S.Cyl(V(0, .04f, 0), .27f, .25f, .11f, .08f, "#fff6e0", .3f))).U(P(S.Torus(V(0, .10f, 0), .25f, .035f, "#3a2436", .4f))), .042f);
            yield return new Model("leg").Add(P(S.Cap(V(0, 0, 0), V(0, -.24f, .02f), .125f, .105f, "#fff6e0", .3f).U(S.Cap(V(0, -.26f, .02f), V(0, -.44f, 0), .095f, .085f, "#c98a5e", .4f)).U(S.Ell(V(0, -.52f, .07f), V(.11f, .09f, .19f), "#3a2436", .5f))), .034f); yield return new Model("arm").Add(S.Cap(V(0, 0, 0), V(0, -.16f, 0), .11f, .10f, "#ffffff", .35f).U(P(S.Cap(V(0, -.18f, 0), V(0, -.38f, .02f), .08f, .07f, "#c98a5e", .4f).U(S.Ball(V(0, -.44f, .02f), .095f, "#fff6e0", .3f)))), .032f);
            yield return new Model("ball").Add(P(S.Ell(Vector3.zero, V(.20f, .20f, .34f), "#a8532a", .6f)).Tint((p, c) => Mathf.Abs(Mathf.Abs(p.z) - .20f) < .025f ? X("#fff6e0") : p.y > .12f && Mathf.Abs(p.x) < .03f && Mathf.Abs(p.z) < .13f || p.y > .14f && Mathf.Abs(p.x) < .06f && Mathf.Repeat(p.z * 16, 1) < .35f && Mathf.Abs(p.z) < .12f ? X("#fff6e0") : c), .028f);
            yield return new Model("goal").Add(P(S.Cap(V(0, 0, 0), V(0, 2.6f, 0), .16f, .14f, "#ffd23c", .8f).U(S.Cap(V(-2.6f, 2.7f, 0), V(2.6f, 2.7f, 0), .13f, .13f, "#ffd23c", .8f)).U(S.Cap(V(2.6f, 2.7f, 0), V(2.6f, 7f, 0), .12f, .10f, "#ffd23c", .8f).MirX()).U(S.Cyl(V(0, .5f, 0), .34f, .34f, .55f, .12f, "#ff7a2e", .3f))), .11f);
            Field lamps = null; for (int i = 0; i < 6; i++) { var b = S.Ball(V((i % 3 - 1) * .85f, 9.6f + i / 3 * .85f, .25f), .32f, "#fff8d8", .5f, 1f); lamps = lamps == null ? b : lamps.U(b); } yield return new Model("tower").Add(P(S.Cap(V(0, 0, 0), V(0, 9.4f, 0), .22f, .16f, "#5a6a9a", .5f).U(S.Box(V(0, 10.0f, 0), V(1.45f, .95f, .16f), .12f, "#44507e", .5f))), .14f); yield return new Model("lamps").Add(P(lamps), .10f);
            yield return new Model("airship").Add(P(S.Ell(Vector3.zero, V(1.5f, 1.4f, 3.4f), "#ffffff", .6f)).Tint((p, c) => Mathf.Repeat(Mathf.Atan2(p.y, p.x) / 6.2832f * 8, 1) < .5f ? X("#ff7a2e") : X("#fff6e0")).U(P(S.Box(V(0, -1.5f, .2f), V(.45f, .28f, .9f), .2f, "#3f62e8", .5f))).U(P(S.Box(V(0, 0, -3.1f), V(1.5f, .08f, .5f), .06f, "#3f62e8", .5f).U(S.Box(V(0, 0, -3.1f), V(.08f, 1.5f, .5f), .06f, "#3f62e8", .5f)))), .13f);
            yield return new Model("pylon").Add(P(S.Cone(V(0, 0, 0), .24f, .75f, .06f, "#ff7a2e", .5f)).Tint((p, c) => Mathf.Abs(p.y - .4f) < .08f ? X("#fff6e0") : c), .04f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { sky.SetColor("_Top", X("#3f7fe0")); sky.SetColor("_Mid", X("#ffd9a8")); sky.SetColor("_Low", X("#ffb48a")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", .5f); sky.SetFloat("_SunDisc", 0); sky.SetFloat("_Bend", 0); b.threshold.Override(1.1f); b.intensity.Override(.45f); v.intensity.Override(.16f); c.saturation.Override(12); c.contrast.Override(8); }
    }
}
