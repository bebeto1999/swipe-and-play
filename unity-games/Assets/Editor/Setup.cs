using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Sap
{
    /// <summary>Makes everything the project needs from code: pipeline, materials, letters, meshes, one scene per game.</summary>
    public static class Setup
    {
        public static readonly string[] Games = { "Glowcoil", "SlippyDerby", "ChopHop", "NoodlePup", "Skydip", "Octogoal", "RopeTroop", "Snowplop", "ToppleTrain", "Clatterline", "SnugPot", "Whooshfish", "ZestyLoop", "TickTrot", "CrownSwap", "Quartetto", "Bopalong", "ColourMatch", "NightSwarm", "TankBrawl", "SneakyLevel", "Gridiron", "HauntedKeep", "HillClimber", "StuntBike", "DriveOver", "NeonWave", "BeatCube", "BurgerStack", "BrickBlitz", "PinPull", "IdleMine", "ArrowHero", "PizzaRush", "SpiceSpill", "FoilFiesta", "SnakeArena", "HoopFlick", "SwingHook", "PaintGrab", "ArmyMerge", "HopRoad", "StackTower", "HelixFall", "ShelfSort", "SkyRunner", "SnowOutpost", "FruitDrop", "TrafficRush", "SunnyFarm", "DoubleUp", "BrainBits", "QuizDuel", "PourSort", "MahjongMatch", "Patience", "WordWheel", "FiveLetters", "NumberPlace", "TileTrio", "CleanShine", "BlockDrop", "DakarRapide" };
        const string RP = "Assets/Art/Pipeline.asset", RD = "Assets/Art/Renderer.asset";

        static void Set(UnityEngine.Object o, params (string, object)[] kv)
        {
            var so = new SerializedObject(o);
            foreach (var (k, v) in kv)
            {
                var p = so.FindProperty(k); if (p == null) { Daemon.Log("no property " + k + " on " + o.name); continue; }
                switch (v) { case bool b: p.boolValue = b; break; case int i: p.intValue = i; break; case float f: p.floatValue = f; break; case UnityEngine.Object u: p.objectReferenceValue = u; break; }
            }
            so.ApplyModifiedPropertiesWithoutUndo(); EditorUtility.SetDirty(o);
        }

        public static void Project()
        {
            PlayerSettings.colorSpace = ColorSpace.Linear; PlayerSettings.companyName = "Shola Games"; PlayerSettings.productName = "Swipe And Play"; PlayerSettings.runInBackground = true;
            EditorSettings.enterPlayModeOptionsEnabled = true; EditorSettings.enterPlayModeOptions = EnterPlayModeOptions.DisableDomainReload;
            var rd = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(RD);
            if (!rd)
            {
                rd = ScriptableObject.CreateInstance<UniversalRendererData>(); AssetDatabase.CreateAsset(rd, RD); ResourceReloader.ReloadAllNullIn(rd, UniversalRenderPipelineAsset.packagePath);
                var pp = AssetDatabase.LoadAssetAtPath<PostProcessData>("Packages/com.unity.render-pipelines.universal/Runtime/Data/PostProcessData.asset"); rd.postProcessData = pp; EditorUtility.SetDirty(rd);
            }
            Light(rd);
            var rp = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(RP);
            if (!rp) { rp = UniversalRenderPipelineAsset.Create(rd); AssetDatabase.CreateAsset(rp, RP); }
            rp.msaaSampleCount = 4; rp.supportsHDR = true; rp.shadowDistance = 40; rp.shadowCascadeCount = 1; rp.supportsCameraDepthTexture = false; rp.supportsCameraOpaqueTexture = false; rp.useSRPBatcher = false; rp.renderScale = 1; rp.maxAdditionalLightsCount = 0;
            Set(rp, ("m_MainLightShadowsSupported", true), ("m_AdditionalLightsRenderingMode", 0), ("m_AdditionalLightShadowsSupported", false), ("m_SoftShadowsSupported", true), ("m_MainLightShadowmapResolution", 2048), ("m_SupportsLightCookies", false), ("m_SupportsLightLayers", false), ("m_ReflectionProbeBlending", false), ("m_ReflectionProbeBoxProjection", false), ("m_MixedLightingSupported", false), ("m_ShadowDepthBias", 0.6f), ("m_ShadowNormalBias", 0.6f), ("m_SoftShadowQuality", 2), ("m_UseAdaptivePerformance", false));
            GraphicsSettings.defaultRenderPipeline = rp; QualitySettings.renderPipeline = rp; QualitySettings.vSyncCount = 0;
            AssetDatabase.SaveAssets(); Daemon.Log("project ready, " + rp.name);
        }

        /// <summary>The pipeline's own post-process sheet brings 3 MB of film grain and SMAA pictures nothing here uses: a copy with one tiny stand-in for them.</summary>
        static void Light(UniversalRendererData rd)
        {
            const string PP = "Assets/Art/Post.asset", TINY = "Assets/Art/Tiny.asset"; if (AssetDatabase.LoadAssetAtPath<PostProcessData>(PP)) return;
            var tiny = new Texture2D(4, 4, TextureFormat.RGBA32, false) { name = "Tiny" }; tiny.Apply(false, true); AssetDatabase.CreateAsset(tiny, TINY);
            var pp = UnityEngine.Object.Instantiate(AssetDatabase.LoadAssetAtPath<PostProcessData>("Packages/com.unity.render-pipelines.universal/Runtime/Data/PostProcessData.asset")); pp.name = "Post";
            for (int i = 0; i < pp.textures.filmGrainTex.Length; i++) pp.textures.filmGrainTex[i] = tiny; for (int i = 0; i < pp.textures.blueNoise16LTex.Length; i++) pp.textures.blueNoise16LTex[i] = tiny; pp.textures.smaaAreaTex = tiny; pp.textures.smaaSearchTex = tiny;
            AssetDatabase.CreateAsset(pp, PP); rd.postProcessData = pp; EditorUtility.SetDirty(rd); AssetDatabase.SaveAssets(); Daemon.Log("light post data");
        }

        static Material Mat(string game, string n, string shader)
        {
            var path = $"Assets/Art/{game}/{n}.mat"; var sh = Shader.Find(shader); if (!sh) throw new Exception("no shader " + shader); var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (!m) { m = new Material(sh); AssetDatabase.CreateAsset(m, path); } m.shader = sh; m.enableInstancing = n == "clay" || n == "extra"; EditorUtility.SetDirty(m); return m;
        }

        public static void MakeArt(string game, string only = null)
        {
            var t0 = DateTime.Now; Directory.CreateDirectory("Assets/Art/" + game); AssetDatabase.Refresh();
            var fontPath = "Assets/Art/Letters.asset"; var glyphPath = "Assets/Art/Letters.json"; Art.Glyph[] glyphs;
            if (!File.Exists(fontPath) || !File.Exists(glyphPath)) { var f = AssetDatabase.LoadAssetAtPath<Font>("Assets/Fonts/BowlbyOneSC.ttf"); var tex = FontSheet.Make(f, out glyphs); AssetDatabase.CreateAsset(tex, fontPath); File.WriteAllText(glyphPath, JsonUtility.ToJson(new Box { g = glyphs })); }
            glyphs = JsonUtility.FromJson<Box>(File.ReadAllText(glyphPath)).g;
            var artPath = $"Assets/Art/{game}/art.asset"; var art = AssetDatabase.LoadAssetAtPath<Art>(artPath); if (!art) { art = ScriptableObject.CreateInstance<Art>(); AssetDatabase.CreateAsset(art, artPath); }
            var type = Type.GetType("Sap." + game + "Art"); if (type.GetMethod("Letters") is { } own) { fontPath = $"Assets/Art/{game}/letters.asset"; var sheet = ((Pen)own.Invoke(null, null)).Sheet(out glyphs); var was = AssetDatabase.LoadAssetAtPath<Texture2D>(fontPath); if (was) { EditorUtility.CopySerialized(sheet, was); EditorUtility.SetDirty(was); } else AssetDatabase.CreateAsset(sheet, fontPath); } var models = (IEnumerable<Model>)type.GetMethod("Models").Invoke(null, null); var items = new List<Art.Named>(); int verts = 0;
            foreach (var m in models)
            {
                var path = $"Assets/Art/{game}/{m.name}.mesh"; var old = AssetDatabase.LoadAssetAtPath<Mesh>(path); Mesh mesh = old;
                if (!old || only == null || only.Split(',').Any(o => m.name.StartsWith(o))) { mesh = m.Bake(); if (old) { EditorUtility.CopySerialized(mesh, old); mesh = old; mesh.name = m.name; } else AssetDatabase.CreateAsset(mesh, path); }
                verts += mesh.vertexCount; items.Add(new Art.Named { name = m.name, mesh = mesh }); if (mesh.vertexCount > 4500) Daemon.Log($"  heavy {m.name}: {mesh.vertexCount} vertices");
            }
            art.items = items.ToArray(); art.clay = Mat(game, "clay", "Sap/Clay"); art.glow = Mat(game, "glow", "Sap/Glow"); art.text = Mat(game, "text", "Sap/Text"); art.sky = Mat(game, "sky", "Sap/Sky");
            var ex = "Sap/" + game; art.extra = Shader.Find(ex) ? Mat(game, "extra", ex) : null; type.GetMethod("Extra")?.Invoke(null, new object[] { art.extra }); art.font = AssetDatabase.LoadAssetAtPath<Texture2D>(fontPath); art.text.mainTexture = art.font; art.glyphs = glyphs;
            var volPath = $"Assets/Art/{game}/volume.asset"; var vp = AssetDatabase.LoadAssetAtPath<VolumeProfile>(volPath);
            if (vp) AssetDatabase.DeleteAsset(volPath);
            vp = ScriptableObject.CreateInstance<VolumeProfile>(); AssetDatabase.CreateAsset(vp, volPath);
            var bloom = vp.Add<Bloom>(true); var vig = vp.Add<Vignette>(true); var ca = vp.Add<ColorAdjustments>(true); var look = type.GetMethod("Look");
            bloom.threshold.Override(1f); bloom.intensity.Override(.7f); bloom.scatter.Override(.62f); bloom.highQualityFiltering.Override(false); bloom.maxIterations.Override(4); bloom.downscale.Override(BloomDownscaleMode.Quarter); vig.intensity.Override(.18f); vig.smoothness.Override(.6f);
            look?.Invoke(null, new object[] { art.sky, bloom, vig, ca });
            foreach (var c in vp.components) { c.name = c.GetType().Name; AssetDatabase.AddObjectToAsset(c, vp); } EditorUtility.SetDirty(vp); EditorUtility.SetDirty(art.sky);
            art.volume = vp; EditorUtility.SetDirty(art); AssetDatabase.SaveAssets(); Scene(game, art);
            Daemon.Log($"art {game}: {items.Count} meshes, {verts} vertices, {(DateTime.Now - t0).TotalSeconds:0.0} s");
        }
        [Serializable] class Box { public Art.Glyph[] g; }

        static void Scene(string game, Art art)
        {
            var s = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single); RenderSettings.skybox = null; RenderSettings.ambientMode = AmbientMode.Flat; RenderSettings.ambientLight = Color.black; RenderSettings.defaultReflectionMode = DefaultReflectionMode.Custom;
            var c = new GameObject("Camera").AddComponent<Camera>(); c.clearFlags = CameraClearFlags.SolidColor; c.backgroundColor = Color.black; c.nearClipPlane = .1f; c.farClipPlane = 400; c.allowHDR = true; var cd = c.gameObject.AddComponent<UniversalAdditionalCameraData>(); cd.renderPostProcessing = true; cd.antialiasing = AntialiasingMode.None;
            var l = new GameObject("Sun").AddComponent<Light>(); l.type = LightType.Directional; l.shadows = LightShadows.Soft; l.gameObject.AddComponent<UniversalAdditionalLightData>();
            var v = new GameObject("Look").AddComponent<Volume>(); v.isGlobal = true; v.sharedProfile = art.volume;
            var g = (Game)new GameObject("Game").AddComponent(Type.GetType($"Sap.{game}, Sap.{game}")); g.art = art; g.cam = c;
            EditorSceneManager.SaveScene(s, $"Assets/Games/{game}/{game}.unity");
        }
    }
}
