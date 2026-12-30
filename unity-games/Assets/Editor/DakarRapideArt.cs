using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    public static class DakarRapideArt
    {
        public static IEnumerable<Model> Models() { yield return new Model("dot").Add(S.Ball(Vector3.zero, .5f, "#ffffff"), .16f, 0); }
        public static Pen Letters() => new() { weight = .17f, thin = .9f, wide = 1.0f, gap = .20f, slant = .06f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c)
        {
            sky.SetColor("_Top", Gfx.Hex("#3f8fd0")); sky.SetColor("_Mid", Gfx.Hex("#ffd9a0")); sky.SetColor("_Low", Gfx.Hex("#ffb56b")); sky.SetFloat("_Clouds", .5f); sky.SetFloat("_SunDisc", .8f); sky.SetFloat("_Stars", 0);
            b.threshold.Override(1.1f); b.intensity.Override(.4f); v.intensity.Override(.16f); c.saturation.Override(8); c.contrast.Override(6);
        }
    }
}
