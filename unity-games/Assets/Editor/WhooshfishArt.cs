using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>A lemon ball of a fish and a reef that glows. The fish looks along +Z and is one unit in radius.</summary>
    public static class WhooshfishArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Vector3 V(float x, float y, float z) => new(x, y, z);
        static Hit K(Hit h, string c, float g = .5f, float e = 0) { h.c = X(c); h.g = g; h.e = e; h.k = 1; return h; }
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        const string INK = "#1a1330";

        public static IEnumerable<Model> Models()
        {
            // the fish: belly, spots, cheeks; fins, tail, eyes and mouth are put on by the game because each one moves
            Field fish = S.Ball(Vector3.zero, 1, "#ffd91f", .8f).Paint((p, h) => { if (p.y < -.30f + .10f * Mathf.Sin(p.x * 7)) return K(h, "#fff4c4", .8f); foreach (var s in new[] { V(.35f, .86f, -.25f), V(-.28f, .80f, .30f), V(-.55f, .72f, -.35f), V(.62f, .62f, .15f), V(.05f, .88f, -.62f) }) if ((p - s).magnitude < .17f) return K(h, "#ff9a2e", .8f); return h; });
            yield return new Model("fish").Add(fish.U(P(S.Ell(V(.70f, -.12f, .70f), V(.17f, .12f, .10f), "#ff8a70", .5f).MirX())), .125f);
            yield return new Model("fin").Add(S.Ell(V(.30f, 0, 0), V(.36f, .26f, .07f), "#ff9a2e", .7f).Tint((p, c) => c * (.82f + .22f * Mathf.Sin(p.y * 34))), .055f);
            yield return new Model("tail").Add(S.Ell(V(.20f, .24f, -.32f), V(.15f, .34f, .30f), "#ff9a2e", .7f).Turn(0, 0, -12).SU(S.Ell(V(.20f, -.20f, -.28f), V(.14f, .28f, .26f), "#ff9a2e", .7f), .08f).MirX().SU(S.Ball(Vector3.zero, .20f, "#ffd91f", .7f), .12f), .062f);
            yield return new Model("crest").Add(S.Ell(V(0, .12f, -.05f), V(.07f, .26f, .34f), "#ff9a2e", .7f).Tint((p, c) => c * (.82f + .22f * Mathf.Sin(p.z * 30))), .05f);
            yield return new Model("eye").Add(P(S.Ball(Vector3.zero, .30f, "#ffffff", .95f, .15f).Paint((p, h) => { float d = new Vector2(p.x, p.y).magnitude; return p.z > .1f && d < .175f ? K(h, INK, .98f) : h; })), .040f).Add(P(S.Ball(V(.065f, .085f, .262f), .052f, "#ffffff", 1, 1.4f)), .026f);
            yield return new Model("dizzy").Add(P(S.Ball(Vector3.zero, .30f, "#ffffff", .95f, .15f)), .045f).Add(P(S.Cap(V(-.12f, -.12f, .27f), V(.12f, .12f, .27f), .038f, .038f, INK).U(S.Cap(V(.12f, -.12f, .27f), V(-.12f, .12f, .27f), .038f, .038f, INK))), .026f);
            yield return new Model("mouth").Add(P(S.Torus(Vector3.zero, .13f, .062f, "#ff8a5c", .7f).Turn(90, 0, 0).U(S.Ell(V(0, 0, -.02f), V(.12f, .12f, .03f), "#7a1c3a", .4f))), .030f);
            yield return new Model("smile").Add(p => { var q = new Vector2(p.x, -p.y - .02f); float d = Mathf.Abs(q.magnitude - .15f), r = Mathf.Max(d, -q.y); return new Hit { d = Mathf.Sqrt(r * r + p.z * p.z) - .030f, c = X("#8a2a40"), g = .5f, k = 1 }; }, .026f);

            // things to meet
            Field urchin = S.Ball(Vector3.zero, .66f, "#ffffff", .6f); Field spikes = null; for (int i = 0; i < 34; i++) { float y = 1 - (i + .5f) / 17f, r = Mathf.Sqrt(1 - y * y), a = i * 2.39996f; var d = V(Mathf.Cos(a) * r, y, Mathf.Sin(a) * r); if (d.z > .80f) continue; var c = S.Cap(d * .55f, d * 1.22f, .105f, .022f, "#ffffff", .6f).Tint((p, k) => Color.Lerp(k * .8f, X("#ffd0f0"), Mathf.InverseLerp(.75f, 1.2f, p.magnitude))); spikes = spikes == null ? c : spikes.U(c); }
            yield return new Model("urchin").Add(urchin.SU(spikes, .07f).Paint((p, h) => { h.e = 1.1f * Mathf.InverseLerp(.85f, 1.2f, p.magnitude); return h; }), .075f).Add(P(S.Ell(V(.21f, .10f, .62f), V(.155f, .165f, .08f), "#ffffff", .9f, .2f).MirX()), .045f).Add(P(S.Ball(V(.185f, .09f, .695f), .062f, INK, .9f).MirX().U(S.Cap(V(.07f, .24f, .70f), V(.36f, .36f, .60f), .035f, .035f, INK).MirX())), .032f);
            yield return new Model("pearl").Add(S.Ball(Vector3.zero, 1, "#ffffff", .98f, .35f), .22f);
            Field bell = S.Ell(V(0, .1f, 0), V(1, .82f, 1), "#ffffff", .9f, .35f).Cut(S.Ell(V(0, -.35f, 0), V(.86f, .62f, .86f), "#ffffff", .5f, .7f)).Paint((p, h) => { float a = Mathf.Atan2(p.z, p.x); if (p.y > -.1f && Mathf.Repeat(a * 1.2732f, 1) < .18f) h.c = Color.Lerp(h.c, Color.white, .5f); if (p.y < .02f + .06f * Mathf.Sin(a * 10)) { h.c = Color.white; h.e = .7f; } return h; });
            yield return new Model("jelly").Add(bell, .105f).Add(P(S.Ell(V(.26f, .18f, .93f), V(.085f, .11f, .05f), INK, .98f).MirX().U(S.Ell(V(.46f, .04f, .86f), V(.09f, .05f, .05f), "#ff7fae", .5f).MirX())), .038f);
            yield return new Model("tentacle").Add(S.Cap(V(0, 0, 0), V(0, -1, 0), .085f, .03f, "#ffffff", .7f, .5f), .045f);
            yield return new Model("biscuit").Add(S.Cyl(Vector3.zero, .98f, .98f, .38f, .22f, "#f0b060", .3f).Turn(90, 0, 0).Paint((p, h) => { var q = new Vector2(p.x, p.y); foreach (var o in new[] { V(.4f, .35f, 0), V(-.45f, .28f, 0), V(.05f, -.42f, 0), V(.52f, -.35f, 0), V(-.5f, -.45f, 0), V(-.05f, .1f, 0) }) if ((q - (Vector2)o).magnitude < .13f) return K(h, "#8a4a26", .3f); return Mathf.Abs(q.magnitude - .82f) < .035f ? K(h, "#c47f3a", .3f) : h; }), .085f);

            // the reef: ledges of living rock, tubes, fans, buds and grass; tint gives the zone's colour
            Field rock = S.Ell(Vector3.zero, V(1, .92f, 1), "#ffffff", .25f); rock = rock.SU(S.Ball(V(.55f, .35f, .35f), .48f, "#ffffff", .25f), .2f).SU(S.Ball(V(-.5f, -.3f, .45f), .5f, "#ffffff", .25f), .2f).SU(S.Ball(V(-.45f, .42f, .1f), .46f, "#ffffff", .25f), .2f).Tint((p, c) => c * (.72f + .5f * S.N(p * 2.6f)) * (.80f + .25f * p.y));
            yield return new Model("rock").Add(rock, .14f);
            Field cap = S.Ell(V(0, .05f, 0), V(1, .34f, 1), "#ffffff", .4f, .25f); for (int i = 0; i < 9; i++) { float a = i * .7f; cap = cap.SU(S.Ball(V(Mathf.Cos(a) * .72f, .12f + .05f * (i % 3), Mathf.Sin(a) * .72f), .26f, "#ffffff", .4f, .25f), .10f); } yield return new Model("moss").Add(cap, .11f);
            Field tube(Vector3 a, Vector3 b, float r) => S.Cap(a, b, r * .8f, r, "#ffffff", .5f).Cut(S.Ball(b + (b - a).normalized * r * .9f, r * .78f, "#fff0b0", .4f, 1.2f), .03f).Paint((p, h) => h);
            yield return new Model("tubes").Add(tube(V(0, 0, 0), V(.05f, 1.25f, .05f), .21f).SU(tube(V(.1f, 0, 0), V(.52f, .82f, .12f), .17f), .05f).SU(tube(V(-.1f, 0, 0), V(-.46f, .95f, .1f), .18f), .05f).SU(tube(V(0, 0, .1f), V(-.12f, .52f, .42f), .15f), .05f), .062f);
            Field fan = S.Extrude(q => { float r = new Vector2(q.x, q.y - .05f).magnitude, a = Mathf.Atan2(q.x, q.y); float body = Mathf.Max(r - 1.15f - .06f * Mathf.Sin(a * 11), Mathf.Abs(a) - .95f + .03f * Mathf.Sin(r * 9)); float hole = .055f - Mathf.Abs(Mathf.Repeat(a * 3.4f + .12f * Mathf.Floor(r * 5), 1) - .5f) * .30f * r; float rings = .045f - Mathf.Abs(Mathf.Repeat(r * 5, 1) - .5f) * .2f; return Mathf.Max(body, -Mathf.Max(hole, rings)); }, .05f, .02f, "#ffffff", .4f, .35f); yield return new Model("fan").Add(fan, .048f);
            Field bud = S.Ball(V(0, .30f, 0), .34f, "#ffffff", .4f, .3f); bud = bud.Paint((p, h) => { float a = Mathf.Atan2(p.z, p.x), w = Mathf.Sin(a * 6 + 7 * p.y); h.c *= w > 0 ? 1 : .62f; return h; }); yield return new Model("bud").Add(bud, .065f);
            Field blade(float x, float t, float l) => S.Ell(V(0, l * .5f, 0), V(.085f, l * .55f, .03f), "#ffffff", .4f, .2f).Turn(0, 0, t).Move(V(x, 0, x * .4f)); yield return new Model("grass").Add(blade(0, 3, 1.5f).U(blade(.14f, -11, 1.1f)).U(blade(-.14f, 13, 1.2f)).U(blade(.05f, -22, .8f)).U(blade(-.06f, 24, .75f)), .05f);
            yield return new Model("star").Add(S.Extrude(q => { float a = Mathf.Atan2(q.x, q.y), r = q.magnitude; a = Mathf.Abs(Mathf.Repeat(a / 1.2566f + .5f, 1) - .5f) * 1.2566f; return r * Mathf.Cos(a - .55f) - .19f - .10f * (1 - a * 1.5f); }, .10f, .07f, "#ffffff", .4f), .055f);
            yield return new Model("minnow").Add(S.Ell(Vector3.zero, V(.5f, .28f, .16f), "#ffffff", .7f, .15f).U(S.Ell(V(-.55f, .10f, 0), V(.20f, .16f, .05f), "#ffffff", .6f).Turn(0, 0, -30)).U(S.Ell(V(-.55f, -.10f, 0), V(.20f, .16f, .05f), "#ffffff", .6f).Turn(0, 0, 30)).Paint((p, h) => Mathf.Abs(p.x - .05f) < .07f ? K(h, "#ffffff") : (p - V(.30f, .07f, p.z)).magnitude < .06f ? K(h, INK) : h), .055f);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.threshold.Override(.95f); b.intensity.Override(1.0f); b.scatter.Override(.66f); v.intensity.Override(.30f); c.saturation.Override(12); c.contrast.Override(8); }
    }
}
