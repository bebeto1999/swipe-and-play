using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Everything comes from the shader. Fat round letters, as cut out of foam.</summary>
    public static class BrainBitsArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .235f, wide = .94f, gap = .115f, only = "ABCDEFGHIKLMNOPQRSTUVWY0123456789+-?×", more = new() { ['÷'] = ".46|0,.5 .46,.5;.23,.82 .23,.81;.23,.19 .23,.18" } };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(0); v.intensity.Override(0); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, Gfx.Hex("#FF7A85")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
