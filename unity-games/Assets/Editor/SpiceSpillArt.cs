using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Slate, spices, wood and plate come from the shader. Letters as a cook writes them with chalk: round ends, a hand that is not quite steady.</summary>
    public static class SpiceSpillArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .165f, thin = .86f, nib = 30, wide = 1.04f, gap = .20f, slant = .07f, shaky = .016f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.35f); b.threshold.Override(1.1f); b.scatter.Override(.6f); v.intensity.Override(.26f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.1f, .07f, .05f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
