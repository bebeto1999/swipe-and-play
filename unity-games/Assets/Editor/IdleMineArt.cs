using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>An old hand-coloured map: everything is ink from the shader. Letters as on such a map: roman capitals from a broad pen, with feet, leaning a little.</summary>
    public static class IdleMineArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .185f, thin = .38f, nib = 28, wide = .98f, gap = .17f, serif = .15f, slant = .13f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(0); v.intensity.Override(.26f); v.color.Override(new Color(.25f, .13f, .05f)); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.86f, .75f, .54f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
