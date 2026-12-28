using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>A tapestry: everything is thread from the shader. Letters as sewn with a flat needle: angular and even.</summary>
    public static class ArrowHeroArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .165f, thin = .72f, nib = 90, wide = .92f, gap = .17f, square = true, serif = .07f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.25f); b.threshold.Override(1.1f); v.intensity.Override(.24f); v.color.Override(new Color(.10f, .03f, .05f)); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.08f, .04f, .05f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
