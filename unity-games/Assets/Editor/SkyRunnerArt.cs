using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Stage, film and runner come from the shader. Letters of a title card: round, fat and thin, drawn by a sign painter, a little swing in the S and the R.</summary>
    public static class SkyRunnerArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .20f, thin = .30f, nib = 18, wide = 1.02f, gap = .17f, shaky = .006f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.30f); b.threshold.Override(.95f); b.scatter.Override(.65f); v.intensity.Override(.10f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.12f, .11f, .10f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
