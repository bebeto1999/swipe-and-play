using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Compartment, cards and land come from the shader. Sturdy letters with short feet; X is the ten.</summary>
    public static class PatienceArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .21f, thin = .80f, nib = 20, wide = 1.0f, gap = .14f, serif = .06f, only = "0123456789+AJQKX", more = new() { ['X'] = ".80|0,.78 .20,1 .20,0;@.59,.5,.21,.5,90,450" } };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(0); v.intensity.Override(0); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, Gfx.Hex("#35736F")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
