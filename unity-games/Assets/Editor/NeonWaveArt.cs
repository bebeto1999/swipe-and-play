using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Nothing solid, so no models: only light. Thin, very wide letters.</summary>
    public static class NeonWaveArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .085f, wide = 1.5f, gap = .30f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(1.05f); b.threshold.Override(.75f); b.scatter.Override(.68f); v.intensity.Override(.25f); sky.SetColor("_Top", Color.black); sky.SetColor("_Mid", Color.black); sky.SetColor("_Low", Color.black); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
