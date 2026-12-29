using System.Collections.Generic; using UnityEngine; using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Cloth, biscuits and pictures come from the shader. Thick round digits, as iced by hand.</summary>
    public static class TileTrioArt
    {
        public static IEnumerable<Model> Models() { yield break; }
        public static Pen Letters() => new() { weight = .225f, wide = 1.0f, gap = .10f, only = "0123456789+×" };
        /// <summary>The twelve pictures as one sheet: drawn on the fly they made the shader so long that a phone needed seconds to read it.</summary>
        public static void Extra(Material m)
        {
            const int W = 768, H = 576; var rt = new RenderTexture(W, H, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB); var draw = new Material(Shader.Find("Sap/TrioPictures")); Graphics.Blit(Texture2D.whiteTexture, rt, draw); var was = RenderTexture.active; RenderTexture.active = rt; var t = new Texture2D(W, H, TextureFormat.RGBA32, true, false) { name = "pictures", filterMode = FilterMode.Trilinear, wrapMode = TextureWrapMode.Clamp }; t.ReadPixels(new Rect(0, 0, W, H), 0, 0); RenderTexture.active = was; t.Apply(true, false); rt.Release();
            const string path = "Assets/Art/TileTrio/pictures.asset"; var old = UnityEditor.AssetDatabase.LoadAssetAtPath<Texture2D>(path); if (old) { UnityEditor.EditorUtility.CopySerialized(t, old); UnityEditor.EditorUtility.SetDirty(old); t = old; } else UnityEditor.AssetDatabase.CreateAsset(t, path); m.SetTexture("_Pics", t); UnityEditor.EditorUtility.SetDirty(m);
        }
        public static void Look(Material sky, Bloom b, Vignette v, ColorAdjustments c) { b.intensity.Override(0); v.intensity.Override(0); foreach (var n in new[] { "_Top", "_Mid", "_Low" }) sky.SetColor(n, Gfx.Hex("#FFF8EA")); sky.SetFloat("_Stars", 0); sky.SetFloat("_Clouds", 0); sky.SetFloat("_SunDisc", 0); }
    }
}
