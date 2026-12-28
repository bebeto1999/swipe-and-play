using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Paint tins that look about, a bucket, a drop. What has no colour of its own here takes the painter's. Letters like a stencil roller lays them: very heavy, round, close together.</summary>
    public static class PaintGrabArt
    {
        static Field Of(this Field f, string c) => f.Keep(_ => true, c);
        public static IEnumerable<Model> Models()
        {
            var steel = S.Cyl(new Vector3(0, .45f, 0), .55f, .55f, .42f, .03f, "#ffffff", .9f).Of("#cfd5dc"); var label = S.Cyl(new Vector3(0, .47f, 0), .575f, .575f, .30f, .02f, "#ffffff", .75f); var rim = S.Torus(new Vector3(0, .97f, 0), .535f, .05f, "#ffffff", .95f).Of("#dfe4ea"); var paint = S.Cyl(new Vector3(0, .91f, 0), .50f, .50f, .035f, .02f, "#ffffff", 1); Field drip = S.Cap(new Vector3(.40f, .98f, -.40f), new Vector3(.42f, .52f, -.43f), .085f, .10f, "#ffffff", 1).U(S.Cap(new Vector3(-.10f, .98f, -.55f), new Vector3(-.10f, .68f, -.585f), .07f, .085f, "#ffffff", 1)).U(S.Cap(new Vector3(-.52f, .98f, -.16f), new Vector3(-.56f, .60f, -.17f), .07f, .09f, "#ffffff", 1));
            var stick = S.Cap(new Vector3(.02f, 1.12f, -.22f), new Vector3(.12f, 1.95f, -.62f), .065f, .10f, "#ffffff", .5f).Of("#c47a34").U(S.Cap(new Vector3(0, .93f, -.13f), new Vector3(.02f, 1.14f, -.23f), .13f, .10f, "#ffffff", .95f).Of("#e9c46a")); Field eyes = null, pupils = null; foreach (int s in new[] { -1, 1 }) { var e = S.Ball(new Vector3(.215f * s, 1.06f, .34f), .19f, "#ffffff", .9f).Of("#ffffff"); var q = S.Ball(new Vector3(.215f * s, 1.145f, .425f), .105f, "#ffffff", .9f).Of("#1b1424"); eyes = eyes == null ? e : eyes.U(e); pupils = pupils == null ? q : pupils.U(q); }
            yield return new Model("tin").Add(steel.U(label).U(rim).U(paint).U(drip), .045f).Add(stick, .045f).Add(eyes.U(pupils), .035f);
            yield return new Model("pot").Add(S.Cyl(new Vector3(0, .62f, 0), .62f, .80f, .60f, .04f, "#ffffff", .8f).U(S.Torus(new Vector3(0, 1.22f, 0), .79f, .06f, "#ffffff", .95f).Of("#ffd35a")).U(S.Cyl(new Vector3(0, .62f, 0), .735f, .735f, .10f, .02f, "#ffffff", .9f).Of("#fff6e0")).U(S.Ell(new Vector3(0, 1.18f, 0), new Vector3(.72f, .16f, .72f), "#ffffff", 1)), .06f);
            yield return new Model("drop").Add(S.Ball(Vector3.zero, .5f, "#ffffff", 1), .16f, 0);
        }
        public static Pen Letters() => new() { weight = .285f, thin = 1, nib = 0, wide = .94f, gap = .10f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.30f); b.threshold.Override(1.25f); b.scatter.Override(.5f); v.intensity.Override(.16f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.6f, .57f, .5f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
