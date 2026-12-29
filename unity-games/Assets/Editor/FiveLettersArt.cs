using System.Collections.Generic; using UnityEngine; using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Hall, board and keys come from the shader. Slightly narrow capitals, as on a board of departures.</summary>
    public static class FiveLettersArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .175f, wide = .92f, gap = .10f, only = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+" };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(0); v.intensity.Override(0); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, Gfx.Hex("#CFE0DA")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
