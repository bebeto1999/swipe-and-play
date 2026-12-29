using System.Collections.Generic; using UnityEngine; using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Sand and stones come from the shader. Round, heavy capitals.</summary>
    public static class WordWheelArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .205f, wide = 1.03f, gap = .11f, only = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+" };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(0); v.intensity.Override(0); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, Gfx.Hex("#EFE4CB")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
