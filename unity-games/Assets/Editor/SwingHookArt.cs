using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Everything in this game is printed by its shader; one small solid stands in because every game carries a list of meshes. Letters like a broad brush: thick down, thin across, a lean to the right.</summary>
    public static class SwingHookArt
    {
        public static IEnumerable<Model> Models() { yield return new Model("dot").Add(S.Ball(Vector3.zero, .5f, "#ffffff"), .2f, 0); }
        public static Pen Letters() => new() { weight = .225f, thin = .42f, nib = 38, wide = .96f, gap = .17f, slant = .05f, shaky = .022f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.0f); b.threshold.Override(2); v.intensity.Override(.10f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.9f, .8f, .6f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
