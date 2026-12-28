using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>The court comes from the shader; here the few solid things: a ball, a ring, a bar and a block. Letters like cut from card for a poster: heavy, square, close.</summary>
    public static class HoopFlickArt
    {
        public static IEnumerable<Model> Models()
        {
            yield return new Model("ball").Add(S.Ball(Vector3.zero, .5f, "#ffffff"), .055f, 0); yield return new Model("rim").Add(S.Torus(Vector3.zero, .25f, .017f, "#ffffff"), .011f, 0);
            yield return new Model("rod").Add(S.Cyl(Vector3.zero, .5f, .5f, .5f, .02f, "#ffffff"), .1f, 0); yield return new Model("cube").Add(S.Box(Vector3.zero, new Vector3(.5f, .5f, .5f), .012f, "#ffffff"), .12f, 0);
        }
        public static Pen Letters() => new() { weight = .215f, thin = 1, nib = 0, wide = .92f, gap = .15f, slant = 0, shaky = 0, square = true };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.35f); b.threshold.Override(1.2f); b.scatter.Override(.55f); v.intensity.Override(.14f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.4f, .6f, .85f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
