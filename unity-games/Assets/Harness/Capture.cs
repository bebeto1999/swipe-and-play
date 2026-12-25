using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEngine;

namespace Sap
{
    /// <summary>Editor only: starts the game, steps it and saves the frames asked for.</summary>
    [DefaultExecutionOrder(1000)]
    public sealed class Capture : MonoBehaviour
    {
        public Dictionary<string, string> a; int frame = -2, fps, w, h, ss; float secs; bool all, play, stopAtOver; HashSet<int> at; string dir; RenderTexture rt; Texture2D tex; Game g; int overs, saved; System.Diagnostics.Stopwatch sw; double worst, total; int counted; float warm;
        string G(string k, string d) => a.TryGetValue(k, out var v) ? v : d;
        public static Action<string> log = s => File.AppendAllText("daemon/out.txt", s + "\n");
        void Start()
        {
            System.Threading.Thread.CurrentThread.CurrentCulture = System.Globalization.CultureInfo.InvariantCulture;
            Application.logMessageReceived += Trap;
            fps = int.Parse(G("fps", "25")); w = int.Parse(G("w", "480")); h = int.Parse(G("h", "854")); ss = int.Parse(G("ss", "1")); secs = float.Parse(G("secs", "10")); all = G("all", "0") == "1"; play = G("mode", "play") == "play"; warm = float.Parse(G("from", "0")); stopAtOver = G("over", "0") == "1";
            at = new HashSet<int>(G("at", "").Split(',').Where(x => x != "").Select(x => Mathf.RoundToInt(float.Parse(x) * fps))); dir = Path.GetFullPath("Shots/" + G("out", "test")); if (Directory.Exists(dir)) Directory.Delete(dir, true); Directory.CreateDirectory(dir);
            rt = new RenderTexture(w * ss, h * ss, 24, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB) { antiAliasing = 1 }; tex = new Texture2D(w * ss, h * ss, TextureFormat.RGB24, false); g = Game.I; g.cam.targetTexture = rt; g.cam.aspect = (float)w / h; UnityEngine.Random.InitState(5);
            Bridge.onOver = s => { overs++; log($"  over: score {s} after {g.T:0.0} s"); }; sw = new System.Diagnostics.Stopwatch();
        }
        int errors; void Trap(string s, string st, LogType t) { if ((t == LogType.Exception || t == LogType.Error) && ++errors > 3) Quit(); }
        void Quit() { Application.logMessageReceived -= Trap; Bridge.onOver = null; if (g && g.cam) g.cam.targetTexture = null; UnityEditor.EditorApplication.isPlaying = false; enabled = false; }
        void LateUpdate()
        {
            frame++; if (frame < 0) return; if (frame == 0) { g.Restart(!play); return; }
            int f = frame - 1; bool want = all ? f >= warm * fps : at.Contains(f);
            if (want)
            {
                g.cam.Render(); RenderTexture.active = rt; tex.ReadPixels(new Rect(0, 0, w * ss, h * ss), 0, 0); tex.Apply(); RenderTexture.active = null; File.WriteAllBytes($"{dir}/f{saved++:00000}.png", tex.EncodeToPNG());
            }
            if (f >= secs * fps || (overs > 0 && stopAtOver)) { log($"SHOT {G("game", "")} score {g.Score}, t {g.T:0.0}, overs {overs}, {saved} frames"); Quit(); }
        }
    }
}
