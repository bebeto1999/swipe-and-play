using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Compilation;
using UnityEditor.SceneManagement;
using UnityEngine;
using Debug = UnityEngine.Debug;

namespace Sap
{
    /// <summary>Keeps one editor open in batch mode and takes orders from a file, so a change is seen in seconds. Lines go to daemon/out.txt.</summary>
    [InitializeOnLoad]
    public static class Daemon
    {
        static readonly string Dir = Path.GetFullPath("daemon"); static string Cmd => Path.Combine(Dir, "cmd.txt"); static string Out => Path.Combine(Dir, "out.txt");
        static Daemon()
        {
            if (!SessionState.GetBool("sap.daemon", false)) return;
            EditorApplication.update += Tick; Application.logMessageReceived += OnLog;
            CompilationPipeline.assemblyCompilationFinished += (a, ms) => { foreach (var m in ms) if (m.type == CompilerMessageType.Error) Log("CS " + m.message); };
            EditorApplication.playModeStateChanged += st => { if (st == PlayModeStateChange.EnteredEditMode && SessionState.GetString("sap.queue", "") != "") { } };
        }
        public static void Start() { Directory.CreateDirectory(Dir); SessionState.SetBool("sap.daemon", true); EditorApplication.update += Tick; Application.logMessageReceived += OnLog; CompilationPipeline.assemblyCompilationFinished += (a, ms) => { foreach (var m in ms) if (m.type == CompilerMessageType.Error) Log("CS " + m.message); }; Log("READY"); }
        static void OnLog(string s, string st, LogType t) { if (t == LogType.Error || t == LogType.Exception || t == LogType.Assert) Log("ERR " + s + "\n" + string.Join("\n", st.Split('\n').Take(6))); }
        public static void Log(string s) { try { Directory.CreateDirectory(Dir); File.AppendAllText(Out, s + "\n"); } catch { } }

        static bool afterRefresh;
        static void Tick()
        {
            System.Threading.Thread.CurrentThread.CurrentCulture = System.Globalization.CultureInfo.InvariantCulture;
            if (EditorApplication.isCompiling || EditorApplication.isUpdating || Shots.busy) return;
            if (SessionState.GetBool("sap.wait", false) && !EditorApplication.isPlayingOrWillChangePlaymode) { SessionState.SetBool("sap.wait", false); if (EditorUtility.scriptCompilationFailed) { Log("DONE failed: does not compile"); SessionState.SetString("sap.rest", ""); return; } }
            if (EditorApplication.isPlayingOrWillChangePlaymode) return;
            var rest = SessionState.GetString("sap.rest", "");
            if (rest == "") { if (!File.Exists(Cmd)) return; try { rest = File.ReadAllText(Cmd).Trim(); File.Delete(Cmd); } catch { return; } if (rest == "") return; }
            int nl = rest.IndexOf('\n'); var line = (nl < 0 ? rest : rest.Substring(0, nl)).Trim(); SessionState.SetString("sap.rest", nl < 0 ? "" : rest.Substring(nl + 1)); 
            try { Run(line); } catch (Exception e) { Log("ERR " + e); SessionState.SetString("sap.rest", ""); Log("DONE failed"); }
        }

        static void Run(string line)
        {
            var w = line.Split(' '); var a = w.Skip(1).Where(x => x.Contains('=')).ToDictionary(x => x.Split('=')[0], x => x.Substring(x.IndexOf('=') + 1)); string G(string k, string d) => a.TryGetValue(k, out var v) ? v : d;
            switch (w[0])
            {
                case "refresh": SessionState.SetBool("sap.wait", true); AssetDatabase.Refresh(ImportAssetOptions.ForceUpdate); break;
                case "project": Setup.Project(); break;
                case "art": Setup.MakeArt(G("game", ""), a.TryGetValue("only", out var o) ? o : null); break;
                case "shot": Shots.Begin(a); break;
                case "build": Builder.Build(G("game", ""), G("target", "web"), G("opt", "size")); break;
                case "call": var p = G("m", "").Split(':'); Type.GetType(p[0]).GetMethod(p[1]).Invoke(null, null); break;
                case "say": Log(line.Substring(4)); break;
                case "done": Log("DONE"); break;
                case "quit": Log("BYE"); EditorApplication.Exit(0); break;
                default: Log("unknown " + line); break;
            }
        }
    }

    /// <summary>Plays a game on a fixed clock and writes its frames: test pictures and the preview clip's takes.</summary>
    public static class Shots
    {
        public static bool busy; static Dictionary<string, string> a;
        public static void Begin(Dictionary<string, string> args)
        {
            a = args; string G(string k, string d) => a.TryGetValue(k, out var v) ? v : d;
            EditorSceneManager.OpenScene($"Assets/Games/{G("game", "")}/{G("game", "")}.unity"); busy = true; Game.autoplay = true; Game.fixedDt = 1f / int.Parse(G("fps", "25")); Game.seedOverride = int.Parse(G("seed", "0")); Quality.level = 0;
            float w = int.Parse(G("w", "480")), h = int.Parse(G("h", "854")); Hud.overrideAspect = w / h;
            EditorUtility.audioMasterMute = true; // no test may be heard (the owner, 2026-12-29); takes write their sound to files
            EditorApplication.playModeStateChanged += OnState; EditorApplication.isPlaying = true;
        }
        static void OnState(PlayModeStateChange s)
        {
            if (s == PlayModeStateChange.EnteredPlayMode) { EditorUtility.audioMasterMute = true; var c = new GameObject("Capture").AddComponent<Capture>(); c.a = a; }
            if (s == PlayModeStateChange.EnteredEditMode) { EditorApplication.playModeStateChanged -= OnState; busy = false; Game.fixedDt = 0; Hud.overrideAspect = 0; }
        }
    }
}
