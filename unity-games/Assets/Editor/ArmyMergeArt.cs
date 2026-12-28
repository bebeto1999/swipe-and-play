using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>The vase and everybody on it come from the shader. Letters as a vase painter signs: a flat brush, angular, the A with its broken bar, the S a zigzag.</summary>
    public static class ArmyMergeArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .185f, thin = .52f, nib = 60, wide = .98f, gap = .18f, square = true, more = new() { ['A'] = ".68|0,0 .34,1 .68,0;.12,.36 .34,.16 .56,.36", ['S'] = ".52|.50,.98 .04,.76 .48,.44 .02,.02" } };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.15f); b.threshold.Override(1.3f); b.scatter.Override(.5f); v.intensity.Override(.10f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, new Color(.08f, .05f, .05f)); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
