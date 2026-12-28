using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Floor, snakes and glass come from the shader. Letters as a mason cuts them: capitals of an even stroke, wide and spaced.</summary>
    public static class SnakeArenaArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .135f, thin = .55f, nib = 20, wide = 1.12f, gap = .26f, slant = 0, shaky = 0, serif = .085f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.35f); b.threshold.Override(1.15f); b.scatter.Override(.5f); v.intensity.Override(.20f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.1f, .07f, .05f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
