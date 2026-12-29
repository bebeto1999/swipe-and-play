using System;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace Sap
{
    /// <summary>The web player, as small as Unity makes it. shell/pack.mjs turns the result into a Swipe And Play build.</summary>
    public static class Builder
    {
        public static void Build(string game, string target, string opt)
        {
            // Unity calls a method named Start, Update and so on by itself. With parameters of our own it breaks the finished game (Pour Sort's first build never started), so refuse it here.
            foreach (var asm in System.AppDomain.CurrentDomain.GetAssemblies()) if (asm.GetName().Name == "Sap." + game || asm.GetName().Name == "Sap.Core")
                foreach (var ty in asm.GetTypes()) if (typeof(UnityEngine.MonoBehaviour).IsAssignableFrom(ty))
                    foreach (var me in ty.GetMethods(System.Reflection.BindingFlags.Instance | System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.DeclaredOnly))
                        if (me.GetParameters().Length > 0 && System.Array.IndexOf(new[] { "Awake", "Start", "Update", "LateUpdate", "FixedUpdate", "OnEnable", "OnDisable", "OnDestroy", "OnGUI", "Reset", "OnValidate" }, me.Name) >= 0) { Daemon.Log($"BUILD {game} refused: {ty.Name}.{me.Name} has parameters, Unity would call it by itself; give it another name"); return; }
            bool web = target == "web"; var bt = web ? BuildTarget.WebGL : BuildTarget.StandaloneWindows64; var nt = web ? NamedBuildTarget.WebGL : NamedBuildTarget.Standalone;
            PlayerSettings.productName = game; PlayerSettings.SetManagedStrippingLevel(nt, ManagedStrippingLevel.High); PlayerSettings.stripEngineCode = true; PlayerSettings.SplashScreen.show = false; PlayerSettings.SplashScreen.showUnityLogo = false; PlayerSettings.stripUnusedMeshComponents = false; PlayerSettings.gcIncremental = false;
            // Drops what no game's volume profile uses: 2.5 MB of film grain pictures, and the shader variants of the other effects.
            if (UnityEngine.Rendering.GraphicsSettings.TryGetRenderPipelineSettings<UnityEngine.Rendering.Universal.URPShaderStrippingSetting>(out var strip)) strip.stripUnusedPostProcessingVariants = true;
            if (web)
            {
                PlayerSettings.SetScriptingBackend(nt, ScriptingImplementation.IL2CPP); PlayerSettings.SetIl2CppCodeGeneration(nt, Il2CppCodeGeneration.OptimizeSize); PlayerSettings.SetIl2CppCompilerConfiguration(nt, Il2CppCompilerConfiguration.Master);
                PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Disabled; PlayerSettings.WebGL.decompressionFallback = false; PlayerSettings.WebGL.exceptionSupport = opt == "debug" ? WebGLExceptionSupport.FullWithStacktrace : WebGLExceptionSupport.None; PlayerSettings.WebGL.debugSymbolMode = opt == "debug" ? WebGLDebugSymbolMode.Embedded : WebGLDebugSymbolMode.Off;
                PlayerSettings.WebGL.dataCaching = false; PlayerSettings.WebGL.nameFilesAsHashes = false; PlayerSettings.WebGL.threadsSupport = false; PlayerSettings.WebGL.wasm2023 = true; PlayerSettings.WebGL.showDiagnostics = false; PlayerSettings.WebGL.template = "APPLICATION:Minimal"; PlayerSettings.WebGL.initialMemorySize = 64; PlayerSettings.WebGL.powerPreference = WebGLPowerPreference.HighPerformance;
                PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.WebGL, false); PlayerSettings.SetGraphicsAPIs(BuildTarget.WebGL, new[] { UnityEngine.Rendering.GraphicsDeviceType.OpenGLES3 });
                Optimise(opt == "lto" ? "DiskSizeLTO" : "DiskSize");
            }
            var path = web ? $"Builds/{game}" : $"Builds/win/{game}/{game}.exe"; Directory.CreateDirectory(Path.GetDirectoryName(path));
            var r = BuildPipeline.BuildPlayer(new BuildPlayerOptions { scenes = new[] { $"Assets/Games/{game}/{game}.unity" }, locationPathName = path, target = bt, targetGroup = web ? BuildTargetGroup.WebGL : BuildTargetGroup.Standalone, options = BuildOptions.None });
            Daemon.Log($"BUILD {game} {target} {opt}: {r.summary.result}, {r.summary.totalSize / 1048576f:0.0} MB, {r.summary.totalTime.TotalSeconds:0} s, {r.summary.totalErrors} errors");
            var sb = new StringBuilder(); foreach (var a in r.packedAssets.SelectMany(p => p.contents).GroupBy(c => c.sourceAssetPath).Select(g => (g.Key, g.Sum(c => (long)c.packedSize))).OrderByDescending(x => x.Item2).Take(40)) sb.AppendLine($"{a.Item2 / 1024,8} KB  {a.Key}");
            File.WriteAllText($"Builds/{game}-report.txt", sb.ToString());
        }
        /// <summary>The setting lives in the web module's own assembly, so it is reached by name: the project also opens without that module.</summary>
        static void Optimise(string how)
        {
            var t = AppDomain.CurrentDomain.GetAssemblies().Select(a => a.GetType("UnityEditor.WebGL.UserBuildSettings")).FirstOrDefault(x => x != null); var p = t?.GetProperty("codeOptimization");
            if (p == null) { Daemon.Log("no codeOptimization setting"); return; }
            var names = Enum.GetNames(p.PropertyType); if (!names.Contains(how)) { Daemon.Log("code optimisations: " + string.Join(", ", names)); how = names.First(n => n.StartsWith("DiskSize")); }
            p.SetValue(null, Enum.Parse(p.PropertyType, how));
        }
    }
}
