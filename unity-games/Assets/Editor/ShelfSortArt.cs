using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Window, wood and glass come from the shader. Letters as on the label of an old scent bottle: tall, a thin pen with thick downstrokes and small feet.</summary>
    public static class ShelfSortArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .175f, thin = .34f, nib = 8, wide = .86f, gap = .19f, serif = .11f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.42f); b.threshold.Override(1.05f); b.scatter.Override(.6f); v.intensity.Override(.12f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.35f, .14f, .10f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
