using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Everything in this game is drawn by its shader with chalk on the street; one small solid stands in because every game carries a list of meshes. Letters like a hand with a stump of chalk: round, even, not quite straight.</summary>
    public static class HopRoadArt
    {
        public static IEnumerable<Model> Models() { yield return new Model("dot").Add(S.Ball(Vector3.zero, .5f, "#ffffff"), .2f, 0); }
        public static Pen Letters() => new() { weight = .155f, thin = 1, wide = 1.02f, gap = .21f, slant = -.02f, shaky = .045f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.0f); b.threshold.Override(2); v.intensity.Override(.20f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.2f, .21f, .24f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
