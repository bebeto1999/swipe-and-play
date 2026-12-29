using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Everything comes from the shader's heat. Letters as in the finder of a measuring camera: square, one thickness, wide apart.</summary>
    public static class SnowOutpostArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .135f, thin = 1, nib = 0, wide = .94f, gap = .25f, square = true };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.50f); b.threshold.Override(.80f); b.scatter.Override(.62f); v.intensity.Override(.16f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.03f, .02f, .10f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
