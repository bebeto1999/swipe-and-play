using System.Collections.Generic; using UnityEngine; using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Wall, board and cubes come from the shader. Plain even digits, as cut from a stencil.</summary>
    public static class BlockDropArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .175f, wide = .96f, gap = .13f, only = "0123456789+×" };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(0); v.intensity.Override(0); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, Gfx.Hex("#EDB49C")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
