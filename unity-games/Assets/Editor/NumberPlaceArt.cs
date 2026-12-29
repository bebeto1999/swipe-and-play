using System.Collections.Generic; using UnityEngine; using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Paper and table come from the shader. Printed digits, and a to i: the same digits as a hand writes them.</summary>
    public static class NumberPlaceArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .15f, wide = 1, gap = .10f, only = "0123456789+", more = new() { ['a'] = ".14|.14,1 .02,0", ['b'] = ".58|@.30,.73,.25,.26,165,-35 .02,.03 .32,.06 .58,0", ['c'] = ".52|@.26,.76,.22,.23,150,-80 @.23,.26,.28,.27,75,-150", ['d'] = ".60|.28,1 .02,.34 .60,.39;.47,.68 .35,-.06", ['e'] = ".58|.58,1 .17,.96 .08,.55 @.27,.30,.27,.30,115,-150", ['f'] = ".54|.50,1 @.28,.28,.26,.28,150,-205", ['g'] = ".56|.04,.95 .56,1 .20,0;.12,.47 .50,.53", ['h'] = ".52|@.30,.77,.20,.22,-70,290;@.25,.26,.24,.27,70,430", ['i'] = ".54|@.27,.71,.22,.27,10,370 .44,.52 .33,-.02" } };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(0); v.intensity.Override(0); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, Gfx.Hex("#7CC9B0")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
