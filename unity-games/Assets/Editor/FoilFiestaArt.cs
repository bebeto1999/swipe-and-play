using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Balloons, street and strips come from the shader. Letters fat and round, as if they were blown up too.</summary>
    public static class FoilFiestaArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .225f, thin = 1, nib = 0, wide = 1.10f, gap = .17f, slant = 0, shaky = 0 };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.55f); b.threshold.Override(1.25f); b.scatter.Override(.58f); v.intensity.Override(.12f); c.saturation.Override(8); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.2f, .5f, .9f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
