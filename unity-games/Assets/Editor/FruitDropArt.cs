using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Orchard, jar and fruit come from the shader. Letters as on a jam label written with a brush: round, a little fat and thin, leaning forward.</summary>
    public static class FruitDropArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .19f, thin = .62f, nib = 24, slant = .09f, wide = 1.0f, gap = .15f, shaky = .008f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.35f); b.threshold.Override(1.15f); b.scatter.Override(.6f); v.intensity.Override(.14f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.25f, .42f, .16f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
