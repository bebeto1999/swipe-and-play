using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Nine animals out of one bean, two flamingos with sweatbands, and the yard they play in. Everything looks along +Z.</summary>
    public static class RopeTroopArt
    {
        static Color X(string h) => Gfx.Hex(h);
        static Hit K(Hit h, string c, float g = .4f, float e = 0) { h.c = X(c); h.k = 1; h.g = g; h.e = e; return h; }
        static Field P(Field f) => f.Paint((p, h) => { h.k = 1; return h; });
        public static readonly string[] coat = { "#d99a62", "#fbeef4", "#7fd06a", "#ff9fb6", "#8fb4f2", "#ffd84f", "#ff9d52", "#b9a2ee", "#e8edf4" }, belly = { "#ffe3bd", "#ffc9dc", "#e4f7bd", "#ffd0da", "#d5e4ff", "#fff3bf", "#ffe7c9", "#ecdfff", "#ffffff" };
        const string INK = "#2b1d38";

        static Field Body(int k)
        {
            string c = coat[k], b = belly[k]; Field f = S.Ell(new Vector3(0, .36f, 0), new Vector3(.36f, .35f, .32f), c, .35f).SU(S.Ell(new Vector3(0, .74f, .01f), new Vector3(.355f, .31f, .32f), c, .35f), .14f);
            f = f.Paint((p, h) => { if (p.z > .05f && new Vector3(p.x / .25f, (p.y - .34f) / .25f, (p.z - .26f) / .3f).magnitude < 1) return K(h, b, .3f); if (k == 8 && p.z > 0 && new Vector2((Mathf.Abs(p.x) - .15f) * 1.05f, (p.y - .78f) + (Mathf.Abs(p.x) - .15f) * .5f).magnitude < .115f) return K(h, "#3a3550"); if (k == 8 && p.y < .60f && p.y > .47f) return K(h, "#3a3550"); if (k == 6 && p.y > .86f && Mathf.Abs(Mathf.Repeat(p.x * 7 + .5f, 1) - .5f) < .17f) return K(h, "#e06a24"); return h; });
            return f;
        }
        static Field Extra(int k)
        {
            Field snout(float y, float rx, float ry, string c, string n) => S.Ell(new Vector3(0, y, .30f), new Vector3(rx, ry, .11f), c, .4f).U(S.Ell(new Vector3(0, y + ry * .55f, .395f), new Vector3(.05f, .036f, .036f), n, .9f)); var cheek = S.Ell(new Vector3(.225f, .655f, .245f), new Vector3(.052f, .036f, .04f), "#ff8fa0", .2f).MirX();
            switch (k)
            {
                case 0: return cheek.U(snout(.66f, .115f, .085f, "#ffe3bd", INK));
                case 1: return cheek.U(S.Ell(new Vector3(0, .69f, .335f), new Vector3(.042f, .032f, .03f), "#ff6f93", .8f)).U(S.Box(new Vector3(0, .63f, .325f), new Vector3(.03f, .03f, .014f), .01f, "#ffffff", .6f));
                case 2: return cheek.U(S.Cap(new Vector3(-.13f, .665f, .305f), new Vector3(0, .635f, .335f), .013f, .013f, "#2e6b34").U(S.Cap(new Vector3(.13f, .665f, .305f), new Vector3(0, .635f, .335f), .013f, .013f, "#2e6b34")));
                case 3: return cheek.U(S.Ell(new Vector3(0, .685f, .335f), new Vector3(.095f, .07f, .06f), "#ff7f9c", .6f).Cut(S.Cap(new Vector3(.034f, .685f, .3f), new Vector3(.034f, .685f, .5f), .018f, .018f, "#a83a5c").MirX()));
                case 4: return cheek.U(S.Cap(new Vector3(0, .70f, .29f), new Vector3(0, .53f, .44f), .072f, .058f, coat[4], .4f).SU(S.Cap(new Vector3(0, .53f, .44f), new Vector3(0, .56f, .56f), .058f, .05f, coat[4], .4f), .04f));
                case 5: return cheek.U(S.Ell(new Vector3(0, .685f, .36f), new Vector3(.08f, .042f, .095f), "#ff8a2a", .7f));
                case 6: return cheek.U(snout(.655f, .085f, .055f, "#fff3e2", "#ff6f7d"));
                case 7: return cheek.U(S.Cap(new Vector3(0, .68f, .28f), new Vector3(0, .665f, .41f), .075f, .03f, coat[7], .4f).U(S.Ball(new Vector3(0, .67f, .445f), .036f, "#ff6f93", .8f)));
                default: return cheek.U(snout(.655f, .085f, .06f, "#ffffff", INK));
            }
        }
        /// <summary>Ears hang on their own hinge (the origin is the top of the head), so they come after the head.</summary>
        static Field Ears(int k)
        {
            string c = coat[k]; Field round(float r, float x, string inn) => S.Ball(new Vector3(x, .02f, 0), r, c, .35f).Cut(S.Ball(new Vector3(x, .025f, r * .95f), r * .62f, inn, .3f), .02f).MirX();
            switch (k)
            {
                case 0: return round(.115f, .235f, "#ffe3bd");
                case 1: return S.Ell(new Vector3(.12f, .25f, 0), new Vector3(.078f, .28f, .05f), c, .35f).Paint((p, h) => p.z > .01f && new Vector2((Mathf.Abs(p.x) - .12f) / .045f, (p.y - .26f) / .2f).magnitude < 1 ? K(h, "#ff9fc0") : h).Turn(0, 0, -8).MirX();
                case 2: return S.Ball(new Vector3(.17f, .03f, .12f), .12f, c, .5f).MirX();
                case 3: return S.Ell(new Vector3(.20f, .05f, .03f), new Vector3(.10f, .13f, .05f), "#ff86a4", .4f).Turn(20, 0, -22).MirX();
                case 4: return S.Ell(new Vector3(.40f, -.16f, -.02f), new Vector3(.21f, .24f, .05f), c, .35f).Paint((p, h) => p.z > 0 && new Vector2((Mathf.Abs(p.x) - .41f) / .14f, (p.y + .16f) / .165f).magnitude < 1 ? K(h, "#ffb8cc") : h).MirX();
                case 5: return S.Cap(new Vector3(0, -.02f, 0), new Vector3(0, .16f, -.03f), .045f, .03f, "#ff8a2a", .5f).U(S.Cap(new Vector3(0, -.02f, 0), new Vector3(.08f, .12f, -.03f), .04f, .026f, "#ff8a2a", .5f).MirX());
                case 6: return S.Cone(new Vector3(.20f, -.05f, 0), .125f, .24f, .03f, c, .35f).Turn(0, 0, -8).Paint((p, h) => p.z > .03f && p.y < .12f ? K(h, "#ffd0c0") : h).MirX();
                case 7: return round(.175f, .27f, "#ffb8d0");
                default: return S.Ball(new Vector3(.24f, .01f, 0), .115f, "#3a3550", .35f).MirX();
            }
        }

        public static IEnumerable<Model> Models()
        {
            for (int k = 0; k < 9; k++) { int q = k; yield return new Model("pal" + q).Add(P(Body(q)), .052f).Add(P(Extra(q)), .027f); yield return new Model("ears" + q).Add(P(Ears(q)), q == 5 ? .03f : .036f); }
            var white = S.Ell(new Vector3(.145f, .80f, .275f), new Vector3(.082f, .096f, .05f), "#ffffff", .95f, .14f).MirX(); yield return new Model("eyes").Add(P(white), .028f).Add(P(S.Ell(new Vector3(.138f, .803f, .312f), new Vector3(.050f, .066f, .028f), INK, .98f).MirX()), .02f).Add(P(S.Ball(new Vector3(.155f, .835f, .335f), .018f, "#ffffff", 1, 1.4f).MirX()), .014f);
            Field arc = p => { var q = new Vector2(Mathf.Abs(p.x) - .145f, p.y - .785f); float d = Mathf.Abs(q.magnitude - .062f), r = Mathf.Max(d, -q.y); return new Hit { d = Mathf.Sqrt(r * r + (p.z - .315f) * (p.z - .315f)) - .019f, c = X(INK), g = .5f, k = 1 }; }; yield return new Model("happy").Add(arc, .016f);
            yield return new Model("cross").Add(P(S.Cap(new Vector3(-.05f, -.05f, 0), new Vector3(.05f, .05f, 0), .019f, .019f, INK).U(S.Cap(new Vector3(-.05f, .05f, 0), new Vector3(.05f, -.05f, 0), .019f, .019f, INK)).Move(new Vector3(.145f, .79f, .318f)).MirX()), .016f);
            yield return new Model("hand").Add(S.Cap(Vector3.zero, new Vector3(0, -.17f, .02f), .062f, .07f, "#ffffff", .35f), .034f); yield return new Model("foot").Add(S.Ell(new Vector3(0, .05f, .06f), new Vector3(.105f, .06f, .15f), "#ffffff", .4f), .034f);

            // A flamingo on one leg: it holds the rope's end out in front of it, so its wing is drawn apart.
            const string PINK = "#ff7fa8"; Field neck = S.Cap(new Vector3(0, 1.62f, .30f), new Vector3(0, 1.95f, .46f), .10f, .085f, PINK, .4f).SU(S.Cap(new Vector3(0, 1.95f, .46f), new Vector3(0, 2.28f, .30f), .085f, .085f, PINK, .4f), .07f).SU(S.Cap(new Vector3(0, 2.28f, .30f), new Vector3(0, 2.50f, .40f), .085f, .10f, PINK, .4f), .06f);
            Field bird = S.Ell(new Vector3(0, 1.45f, 0), new Vector3(.34f, .33f, .46f), PINK, .4f).SU(S.Ell(new Vector3(0, 1.56f, -.42f), new Vector3(.17f, .14f, .24f), "#ff5f92", .4f).Turn(0, 0, 0), .10f).SU(neck, .10f).SU(S.Ball(new Vector3(0, 2.56f, .42f), .19f, PINK, .4f), .06f); bird = bird.Tint((p, c) => p.y < 1.4f ? Color.Lerp(c, X("#ffc2d6"), Mathf.Clamp01((1.4f - p.y) * 3)) : c);
            var beak = S.Cap(new Vector3(0, 2.54f, .56f), new Vector3(0, 2.48f, .74f), .085f, .06f, "#fff0dc", .6f).SU(S.Cap(new Vector3(0, 2.48f, .74f), new Vector3(0, 2.36f, .80f), .06f, .03f, INK, .7f), .03f); var bandF = S.Torus(Vector3.zero, .175f, .05f, "#ffffff", .3f).Turn(12, 0, 0).Move(new Vector3(0, 2.65f, .42f)).Tint((p, c) => Mathf.Repeat(Mathf.Atan2(p.x, p.z - .42f) * 1.6f, 1) < .5f ? X("#18b7a6") : c);
            var legs = S.Cap(new Vector3(.09f, 1.2f, 0), new Vector3(.07f, .06f, .02f), .042f, .036f, "#ff9d52", .4f).U(S.Ell(new Vector3(.07f, .04f, .10f), new Vector3(.10f, .035f, .16f), "#ff9d52", .4f)).U(S.Cap(new Vector3(-.09f, 1.2f, 0), new Vector3(-.10f, .78f, .24f), .042f, .036f, "#ff9d52", .4f)).U(S.Cap(new Vector3(-.10f, .78f, .24f), new Vector3(-.02f, .66f, -.10f), .036f, .034f, "#ff9d52", .4f));
            yield return new Model("bird").Add(P(bird), .075f).Add(P(beak), .042f).Add(P(bandF), .042f).Add(P(legs), .045f).Add(P(S.Ball(new Vector3(.155f, 2.61f, .50f), .055f, "#ffffff", .9f, .1f).MirX().U(S.Ball(new Vector3(.185f, 2.61f, .525f), .036f, INK, .9f).MirX())), .024f);
            yield return new Model("wing").Add(P(S.Cap(Vector3.zero, new Vector3(0, 0, 1), .11f, .075f, "#ff5f92", .4f)), .058f); yield return new Model("grip").Add(P(S.Cap(new Vector3(0, 0, -.16f), new Vector3(0, 0, .14f), .065f, .055f, "#ffd23a", .7f).U(S.Ball(new Vector3(0, 0, -.18f), .085f, "#ff4f5e", .7f))), .036f);
            yield return new Model("coil").Add(P(S.Torus(Vector3.zero, .39f, .062f, "#ffffff", .6f).Tint((p, c) => Mathf.Repeat(Mathf.Atan2(p.z, p.x) / 6.2832f * 9, 1) < .5f ? X("#ff4f5e") : X("#fffaf0"))), .046f);

            // The yard.
            var shut = S.Box(new Vector3(.62f, .8f, .05f), new Vector3(.24f, .72f, .05f), .03f, "#ffffff", .4f).Tint((p, c) => Mathf.Repeat(p.y * 7, 1) < .22f ? c * .8f : c).MirX(); Field arch = S.Box(new Vector3(0, .62f, 0), new Vector3(.42f, .62f, .10f), .04f, "#fff6e6", .3f).U(S.Cyl(Vector3.zero, .42f, .42f, .10f, .03f, "#fff6e6", .3f).Turn(90, 0, 0).Move(new Vector3(0, 1.24f, 0)));
            yield return new Model("window").Add(P(arch.Cut(S.Box(new Vector3(0, .66f, .12f), new Vector3(.32f, .52f, .10f), .02f, "#5fa8c8", .9f).U(S.Cyl(Vector3.zero, .32f, .32f, .10f, .02f, "#5fa8c8", .9f).Turn(90, 0, 0).Move(new Vector3(0, 1.22f, .12f)))).U(S.Box(new Vector3(0, .8f, .06f), new Vector3(.028f, .72f, .03f), .01f, "#fff6e6")).U(S.Box(new Vector3(0, .85f, .06f), new Vector3(.36f, .028f, .03f), .01f, "#fff6e6"))), .075f).Add(shut, .075f).Add(P(S.Box(new Vector3(0, -.08f, .16f), new Vector3(.52f, .11f, .15f), .04f, "#b5603a", .3f)), .07f).Add(P(S.Ball(new Vector3(-.36f, .10f, .18f), .13f, "#4fb765").U(S.Ball(new Vector3(-.10f, .12f, .20f), .14f, "#5fc873")).U(S.Ball(new Vector3(.17f, .10f, .18f), .13f, "#4fb765")).U(S.Ball(new Vector3(.38f, .11f, .19f), .12f, "#5fc873")).U(S.Ball(new Vector3(-.28f, .2f, .28f), .055f, "#ff5f7d")).U(S.Ball(new Vector3(-.02f, .23f, .29f), .055f, "#ffd23a")).U(S.Ball(new Vector3(.27f, .2f, .28f), .055f, "#ff5f7d"))), .055f);
            yield return new Model("pot").Add(P(S.Cyl(new Vector3(0, .22f, 0), .19f, .27f, .22f, .03f, "#e0764a", .3f).U(S.Torus(new Vector3(0, .42f, 0), .26f, .05f, "#f08a5c", .3f))), .055f).Add(S.Ball(new Vector3(0, .68f, 0), .30f, "#ffffff", .25f).SU(S.Ball(new Vector3(.18f, .86f, .06f), .22f, "#ffffff", .25f), .06f).SU(S.Ball(new Vector3(-.17f, .9f, -.04f), .23f, "#ffffff", .25f), .06f).SU(S.Ball(new Vector3(0, 1.08f, 0), .2f, "#ffffff", .25f), .06f).Tint((p, c) => c * Mathf.Lerp(.72f, 1.05f, Mathf.Clamp01(p.y - .3f))), .07f);
            yield return new Model("flag").Add(S.Extrude(q => Mathf.Max(q.y, (Mathf.Abs(q.x) - .34f * (1 + q.y / .72f)) * .88f), .035f, .02f, "#ffffff", .3f), .05f);
            yield return new Model("roof").Add(P(S.Box(Vector3.zero, new Vector3(1, .16f, .42f), .05f, "#e8694a", .3f).SU(S.Cap(new Vector3(.25f, .1f, -.42f), new Vector3(.25f, .02f, .5f), .15f, .16f, "#f07c58", .3f).MirX(), .03f).U(S.Cap(new Vector3(.75f, .1f, -.42f), new Vector3(.75f, .02f, .5f), .15f, .16f, "#f07c58", .3f).MirX())), .085f);
            var r = new Rng(9); Field tree = S.Ball(new Vector3(0, 0, 0), 1.0f, "#ffffff", .2f); for (int i = 0; i < 9; i++) { var d = r.Dir(); tree = tree.SU(S.Ball(new Vector3(d.x * 1.05f, d.y * .6f, d.z * .9f), r.R(.42f, .66f), "#ffffff", .2f), .10f); } yield return new Model("leaves").Add(tree.Tint((p, c) => c * Mathf.Lerp(.68f, 1.08f, Mathf.Clamp01(p.y * .5f + .5f))), .15f); yield return new Model("trunk").Add(P(S.Cap(Vector3.zero, new Vector3(.12f, 2.6f, 0), .26f, .18f, "#a86a48", .2f)), .10f);
            Field cloud = S.Ell(Vector3.zero, new Vector3(1.5f, .36f, .5f), "#ffffff", .1f); for (int i = 0; i < 9; i++) { float u = i / 8f * 2 - 1; cloud = cloud.SU(S.Ball(new Vector3(u * 1.15f, .12f + (1 - u * u) * r.R(.15f, .55f), r.R(-.2f, .2f)), r.R(.28f, .46f), "#ffffff", .1f), .10f); } yield return new Model("cloud").Add(cloud.Tint((p, c) => Color.Lerp(X("#ffe2d4"), Color.white, Mathf.Clamp01(p.y + .5f))), .11f, .5f);
        }

        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            sky.SetColor("_Top", X("#54b4ee")); sky.SetColor("_Mid", X("#d9f4f6")); sky.SetColor("_Low", X("#ffe9cc")); sky.SetFloat("_Clouds", 0); sky.SetFloat("_Stars", 0); sky.SetFloat("_SunDisc", 0); sky.SetFloat("_Bend", 0);
            b.threshold.Override(1.08f); b.intensity.Override(.4f); v.intensity.Override(.16f); c.saturation.Override(10); c.contrast.Override(6);
        }
    }
}
