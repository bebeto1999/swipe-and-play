using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Cars of no make, all looking along +Z with their wheels on 0: lacquer takes the tint, glass, rubber and lamps keep their own colour. And what stands beside a main road.</summary>
    public static class TrafficRushArt
    {
        static Vector3 V(float x, float y, float z) => new(x, y, z); static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; }); const string GLASS = "#10171d", RUB = "#15161a", RED = "#ff2a18", LAMP = "#fff0c8", GREY = "#8b9098";
        /// <summary>The part with the windows: narrower and shorter towards the roof; glass all round between the pillars.</summary>
        static Field Cabin(float w0, float w1, float y0, float y1, float zf0, float zf1, float zb0, float zb1, float r, float pillar, bool pane = true)
        {
            var gl = Gfx.Hex(GLASS); return p => { float t = Mathf.Clamp01((p.y - y0) / (y1 - y0)), hx = Mathf.Lerp(w0, w1, t), zf = Mathf.Lerp(zf0, zf1, t), zb = Mathf.Lerp(zb0, zb1, t), cz = (zf + zb) / 2, hz = (zf - zb) / 2, ax = Mathf.Abs(p.x), qz = Mathf.Abs(p.z - cz); var q = V(ax - hx + r, Mathf.Abs(p.y - (y0 + y1) / 2) - (y1 - y0) / 2 + r, qz - hz + r); float d = Vector3.Max(q, Vector3.zero).magnitude + Mathf.Min(Mathf.Max(q.x, Mathf.Max(q.y, q.z)), 0) - r; var h = new Hit { d = d * .82f, c = Color.white, g = .85f }; bool side = ax - hx > qz - hz; bool glass = pane && t > .10f && t < .86f && (side ? qz < hz - .13f && Mathf.Abs(p.z - pillar) > .055f : ax < hx - .11f); if (glass) { h.c = gl; h.g = 1; h.k = 1; } return h; };
        }
        static Field Wheels(float x, float zf, float zb, float r) => P(S.Cyl(Vector3.zero, r, r, .115f, .05f, RUB, .2f).Turn(0, 0, 90).Move(V(x, r, zf)).U(S.Cyl(Vector3.zero, r, r, .115f, .05f, RUB, .2f).Turn(0, 0, 90).Move(V(x, r, zb))).U(S.Cyl(Vector3.zero, r * .60f, r * .56f, .125f, .03f, "#b9bec6", .8f).Turn(0, 0, 90).Move(V(x, r, zf))).U(S.Cyl(Vector3.zero, r * .60f, r * .56f, .125f, .03f, "#b9bec6", .8f).Turn(0, 0, 90).Move(V(x, r, zb))).MirX());
        static Field Arches(Field f, float x, float zf, float zb, float r) => f.Cut(P(S.Cyl(Vector3.zero, r + .05f, r + .05f, .30f, .02f, "#0c0d10", .1f).Turn(0, 0, 90)).Move(V(x, r, zf)).MirX(), 0).Cut(P(S.Cyl(Vector3.zero, r + .05f, r + .05f, .30f, .02f, "#0c0d10", .1f).Turn(0, 0, 90)).Move(V(x, r, zb)).MirX(), 0);
        static Field Skirt(Field f, float y) { var d = Gfx.Hex("#1c1e23"); return f.Paint((p, h) => { if (p.y < y) { h.c = d; h.k = 1; h.g = .3f; } return h; }); }
        static Field Lamps(float hw, float l, float y, float wide, float tall) => P(S.Box(V(hw - wide - .05f, y, -l / 2 + .02f), V(wide, tall, .045f), .025f, RED, .8f, .42f).MirX().U(S.Box(V(hw - .28f, y - .04f, l / 2 - .06f), V(.19f, .065f, .05f), .03f, LAMP, .9f, .5f).MirX()).U(S.Box(V(0, y - .20f, -l / 2 + .01f), V(.25f, .06f, .03f), .015f, "#f2ecd2", .3f)));
        static Model Auto(string name, float w, float l, float y1, float h, float zf0, float zf1, float zb0, float zb1, float pillar, Field more = null)
        {
            float hw = w / 2, zf = l * .31f, zb = -l * .30f; Field body = S.Box(V(0, .28f + (y1 - .28f) / 2, 0), V(hw, (y1 - .24f) / 2, l / 2), .15f, "#ffffff", .9f).SU(S.Box(V(0, y1 - .06f, (zf0 + l / 2) / 2 - .05f), V(hw - .13f, .07f, (l / 2 - zf0) / 2), .06f, "#ffffff", .9f), .07f); body = Arches(Skirt(body, .33f), hw, zf, zb, .32f).SU(Cabin(hw - .10f, hw - .27f, y1 - .06f, h, zf0, zf1, zb0, zb1, .11f, pillar), .035f, .3f); if (more != null) body = body.U(more); body = body.U(P(S.Box(V(hw + .04f, y1 + .06f, zf0 - .32f), V(.085f, .055f, .05f), .03f, RUB, .5f)).MirX());
            return new Model(name).Add(body, .088f).Add(Wheels(hw - .10f, zf, zb, .32f).U(Lamps(hw, l, y1 - .16f, .20f, .055f)), .058f);
        }
        public static IEnumerable<Model> Models()
        {
            // mine: low, wide, two cream stripes over it; the wing comes off
            { float w = 1.68f, l = 3.8f; var cream = Gfx.Hex("#fff1d6"); Field body = S.Box(V(0, .47f, 0), V(w / 2, .23f, l / 2), .16f, "#ffffff", 1).SU(S.Box(V(w / 2 - .20f, .58f, -.98f), V(.22f, .17f, .55f), .13f, "#ffffff", 1).MirX(), .10f).SU(S.Box(V(0, .62f, 1.0f), V(.56f, .07f, .62f), .06f, "#ffffff", 1), .09f); body = Arches(Skirt(body, .30f), w / 2, 1.16f, -1.14f, .33f).SU(Cabin(.66f, .48f, .62f, 1.13f, .62f, .02f, -1.36f, -.72f, .11f, -.42f), .035f, .3f).Paint((p, h) => { float a = Mathf.Abs(p.x); if (h.k < .5f && a > .10f && a < .30f && p.y > .40f) { h.c = cream; h.k = 1; } return h; });
              yield return new Model("mine").Add(body, .075f).Add(Wheels(w / 2 - .09f, 1.16f, -1.14f, .33f).U(P(S.Box(V(.50f, .60f, -l / 2 + .02f), V(.26f, .05f, .045f), .025f, RED, .8f, .55f).MirX().U(S.Box(V(.54f, .52f, l / 2 - .07f), V(.20f, .055f, .05f), .03f, LAMP, .9f, .6f).MirX()).U(S.Cyl(Vector3.zero, .07f, .07f, .06f, .02f, GREY, .9f).Turn(90, 0, 0).Move(V(.22f, .34f, -l / 2 - .01f)).MirX()).U(S.Box(V(0, .42f, -l / 2 + .01f), V(.22f, .055f, .03f), .015f, "#f2ecd2", .3f)))), .055f); }
            yield return new Model("wing").Add(S.Box(V(0, .26f, 0), V(.80f, .035f, .17f), .03f, "#ffffff", 1).Turn(-7, 0, 0).U(P(S.Box(V(.56f, .12f, .02f), V(.035f, .15f, .09f), .025f, RUB, .5f).MirX())), .05f);
            yield return Auto("small", 1.72f, 3.9f, .84f, 1.40f, .72f, .16f, -1.62f, -1.30f, -.32f);
            yield return Auto("hatch", 1.66f, 3.6f, .86f, 1.46f, .82f, .30f, -1.66f, -1.42f, -.30f);
            yield return Auto("saloon", 1.72f, 3.95f, .82f, 1.38f, .62f, .10f, -1.28f, -.78f, -.32f);
            yield return Auto("estate", 1.76f, 4.3f, .86f, 1.48f, .92f, .40f, -1.98f, -1.74f, -.22f, P(S.Box(V(.52f, 1.53f, -.72f), V(.025f, .025f, .80f), .02f, GREY, .8f).MirX()));
            yield return new Model("sign").Add(P(S.Box(V(0, .09f, 0), V(.30f, .09f, .11f), .04f, "#fff3b0", .5f, .3f)), .05f);
            { var line = Gfx.Hex("#c9ced6"); Field box = S.Box(V(0, 2.02f, -.72f), V(1.09f, 1.18f, 2.95f), .06f, "#ffffff", .5f).Paint((p, h) => { if (p.z < -3.6f && (Mathf.Abs(p.x) < .025f || Mathf.Abs(Mathf.Abs(p.x) - .55f) < .02f)) { h.c = Gfx.Hex("#50555e"); h.k = 1; } else if (Mathf.Repeat(p.z, .62f) < .07f || p.y > 3.0f && p.y < 3.06f) h.c = line; return h; }); Field cab = S.Box(V(0, 1.42f, 3.02f), V(1.02f, .98f, .74f), .16f, "#e8edf5", .8f).Paint((p, h) => { if (p.y > 1.45f && p.y < 2.1f) { h.c = Gfx.Hex(GLASS); h.g = 1; } h.k = 1; return h; });
              yield return new Model("lorry").Add(box.U(cab).U(P(S.Box(V(0, .62f, -.2f), V(.86f, .13f, 3.55f), .05f, "#24262c", .3f))), .125f).Add(P(Wheels(.92f, 2.7f, -2.5f, .46f).U(Wheels(.92f, -1.42f, -2.5f, .46f)).U(S.Box(V(.80f, .72f, -3.74f), V(.18f, .07f, .05f), .03f, RED, .8f, .45f).MirX()).U(S.Box(V(0, .52f, -3.70f), V(1.02f, .06f, .05f), .03f, "#d9dde2", .4f)).U(S.Box(V(.74f, .78f, 3.76f), V(.17f, .09f, .05f), .03f, LAMP, .9f, .5f).MirX())), .10f); }
            { Field bus = S.Box(V(0, 1.68f, 0), V(1.12f, 1.36f, 4.08f), .18f, "#ffffff", .75f).Paint((p, h) => { bool side = Mathf.Abs(p.x) > 1.02f; if (side ? p.y > 1.62f && p.y < 2.52f && Mathf.Repeat(p.z + .1f, 1.36f) > .10f && Mathf.Abs(p.z) < 3.9f : Mathf.Abs(p.z) > 3.9f && p.y > (p.z > 0 ? 1.35f : 1.75f) && p.y < 2.55f && Mathf.Abs(p.x) < .92f) { h.c = Gfx.Hex(GLASS); h.g = 1; h.k = 1; } else if (p.y > 1.06f && p.y < 1.20f) { h.c = Gfx.Hex("#fff6dc"); h.k = 1; } else if (p.y < .52f || p.z < -3.9f && Mathf.Abs(p.x) < .70f && p.y < 1.02f && Mathf.Repeat(p.y, .10f) < .05f) { h.c = Gfx.Hex("#22252b"); h.k = 1; } return h; });
              yield return new Model("bus").Add(bus.U(P(S.Box(V(0, 3.06f, -1.8f), V(.72f, .10f, 1.0f), .07f, "#dfe3e8", .4f))), .13f).Add(P(Wheels(.98f, 2.6f, -2.5f, .46f).U(S.Box(V(.92f, 1.16f, -4.09f), V(.11f, .20f, .04f), .03f, RED, .8f, .45f).MirX()).U(S.Box(V(.84f, .80f, 4.08f), V(.17f, .09f, .05f), .03f, LAMP, .9f, .5f).MirX())), .10f); }
            Field oak = S.Ball(V(0, 3.5f, 0), 1.55f, "#ffffff", .1f).SU(S.Ball(V(1.15f, 2.8f, .3f), 1.05f, "#f1f1f1", .1f), .25f).SU(S.Ball(V(-1.1f, 2.95f, -.2f), 1.15f, "#f7f7f7", .1f), .25f).SU(S.Ball(V(.2f, 2.7f, -.9f), 1.1f, "#eeeeee", .1f), .25f).Paint((p, h) => { h.d += .11f * Mathf.Sin(p.x * 4.1f) * Mathf.Sin(p.y * 4.7f + 1) * Mathf.Sin(p.z * 4.3f); return h; }); yield return new Model("oak").Add(oak.U(P(S.Cap(V(0, 0, 0), V(0, 2.6f, 0), .24f, .16f, "#6b4a33", .1f))), .21f);
            Field pop = S.Ell(V(0, 3.9f, 0), V(.95f, 3.2f, .95f), "#ffffff", .1f).Paint((p, h) => { h.d += .10f * Mathf.Sin(p.x * 5 + p.y * 2.1f) * Mathf.Sin(p.z * 5 - p.y * 1.7f); return h; }); yield return new Model("poplar").Add(pop.U(P(S.Cap(V(0, 0, 0), V(0, 1.2f, 0), .17f, .15f, "#6b4a33", .1f))), .21f);
            yield return new Model("bush").Add(S.Ball(V(0, .45f, 0), .75f, "#ffffff", .1f).SU(S.Ball(V(.7f, .32f, .1f), .52f, "#eeeeee", .1f), .15f).SU(S.Ball(V(-.66f, .34f, -.1f), .56f, "#f4f4f4", .1f), .15f), .16f);
            yield return new Model("lamp").Add(P(S.Cap(V(0, 0, 0), V(0, 7.0f, 0), .10f, .065f, "#9aa1aa", .6f).U(S.Cap(V(0, 7.0f, 0), V(-1.7f, 7.35f, 0), .06f, .05f, "#9aa1aa", .6f))), .10f).Add(P(S.Box(V(-1.95f, 7.30f, 0), V(.38f, .06f, .14f), .05f, "#ffe9b8", .5f, .8f)), .07f);
            yield return new Model("post").Add(P(S.Box(V(0, .42f, 0), V(.05f, .42f, .07f), .03f, "#a4aab2", .5f)), .06f);
            yield return new Model("gantry").Add(P(S.Box(V(8.5f, 3.4f, 0), V(.16f, 3.4f, .16f), .05f, "#9aa1aa", .5f).MirX().U(S.Box(V(0, 6.7f, 0), V(8.6f, .14f, .14f), .05f, "#9aa1aa", .5f)).U(S.Box(V(0, 5.65f, 0), V(8.6f, .10f, .10f), .04f, "#9aa1aa", .5f))), .16f).Add(P(S.Box(V(0, 6.15f, -.24f), V(3.0f, 1.02f, .06f), .05f, "#1660c4", .45f, .10f).U(S.Box(V(0, 6.15f, -.21f), V(3.08f, 1.10f, .05f), .05f, "#f3f6fa", .4f))), .14f);
        }
        /// <summary>Letters as on a road sign: even, upright, a square nib.</summary>
        public static Pen Letters() => new() { weight = .20f, wide = 1.02f, gap = .15f, slant = .10f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.55f); b.threshold.Override(1.05f); b.scatter.Override(.62f); v.intensity.Override(.16f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.5f, .7f, .9f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
