using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Leaves, petals and the stem are grown by the game itself, water and light by its shader; one small solid stands in because every game carries a list of meshes. Letters like those on a plant's label: a broad pen, leaning.</summary>
    public static class HelixFallArt
    {
        public static IEnumerable<Model> Models() { yield return new Model("dot").Add(S.Ball(Vector3.zero, .5f, "#ffffff"), .2f, 0); }
        public static Pen Letters() => new() { weight = .165f, thin = .50f, nib = 40, wide = .98f, gap = .19f, slant = .14f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.5f); b.threshold.Override(1.0f); v.intensity.Override(.22f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.35f, .5f, .22f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
