using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>The stones are plain blocks whose veins, polish and rounded edges the shader works out; one small solid stands in because every game carries a list of meshes. Letters as if cut into stone: thick and thin, with feet.</summary>
    public static class StackTowerArt
    {
        public static IEnumerable<Model> Models() { yield return new Model("dot").Add(S.Ball(Vector3.zero, .5f, "#ffffff"), .2f, 0); }
        public static Pen Letters() => new() { weight = .15f, thin = .42f, nib = 0, wide = 1.08f, gap = .22f, serif = .10f, square = true };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.45f); b.threshold.Override(1.05f); v.intensity.Override(.16f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.6f, .7f, .85f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
