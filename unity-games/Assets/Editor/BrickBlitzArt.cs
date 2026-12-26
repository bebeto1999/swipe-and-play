using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Glass in a dark gallery; the game cuts its panes itself. Slim letters with thick and thin strokes, as on the card beside a picture.</summary>
    public static class BrickBlitzArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .135f, thin = .32f, nib = 0, wide = .84f, gap = .20f, serif = .10f };
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(.85f); b.threshold.Override(.80f); b.scatter.Override(.62f); v.intensity.Override(.34f); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, Color.black); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
