using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>A blueprint. The game draws every line itself, so there are no baked models: only its hand lettering and the light on the paper.</summary>
    public static class DriveOverArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        /// <summary>A draughtsman's capitals: round pen, a hand that shakes a little, leaning forward. & is an ink bottle, # the point of a pencil.</summary>
        public static Pen Letters() => new() { weight = .15f, slant = .10f, shaky = .016f, gap = .15f, wide = 1.04f, more = new() { ['&'] = ".6|.1,.1 .1,.55 .5,.55 .5,.1 .1,.1;.1,.22 .5,.22;.1,.34 .5,.34;.1,.46 .5,.46;.3,.6 .3,.85;.2,.9 .4,.9", ['#'] = ".7|0,.12 .7,.5 0,.88 0,.12;0,.24 .5,.5 0,.76;0,.36 .3,.5 0,.62;0,.5 .4,.5" } };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.12f); b.threshold.Override(1.2f); v.intensity.Override(.30f); v.smoothness.Override(.7f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, Gfx.Hex("#123f8f")); sky.SetFloat("_Stars", 0); }
    }
}
