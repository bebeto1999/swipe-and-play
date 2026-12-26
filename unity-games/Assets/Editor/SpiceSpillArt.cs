using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Plain shapes for the trial of Spice Spill.</summary>
    public static class SpiceSpillArt
    {
        public static IEnumerable<Model> Models()
        {
            yield return new Model("cube").Add(S.Box(Vector3.zero, new Vector3(.5f, .5f, .5f), .02f, "#ffffff", .2f), .12f, 0); yield return new Model("rod").Add(S.Cyl(Vector3.zero, .5f, .5f, .5f, .02f, "#ffffff", .2f), .06f, 0); yield return new Model("ball").Add(S.Ball(Vector3.zero, .5f, "#ffffff", .4f), .14f, 0);
            Field f = null; for (int i = 0; i < 8; i++) { var l = S.Ell(new Vector3(0, 0, .28f), new Vector3(.09f, .08f, .23f), "#ffffff", .3f).Turn(0, i * 45, 0); f = f == null ? l : f.U(l); } yield return new Model("star").Add(f, .05f, 0);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(0); v.intensity.Override(0); }
    }
}
