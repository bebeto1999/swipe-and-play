using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Steel, brass and liquid metal come from the shader. Letters as an engraver cuts them: wide capitals of even weight with small feet.</summary>
    public static class PinPullArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .165f, thin = .80f, nib = 0, wide = 1.12f, gap = .24f, serif = .07f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.55f); b.threshold.Override(1.0f); b.scatter.Override(.6f); v.intensity.Override(.22f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.2f, .22f, .25f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
