using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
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
            foreach (var kv in a) if (kv.Key.StartsWith("set.")) g.GetType().GetField(kv.Key.Substring(4), System.Reflection.BindingFlags.Static | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.NonPublic).SetValue(null, float.Parse(kv.Value)); // set.YAW=50 tries a number
            Bridge.songFile = G("song", "0") switch { "1" => 2, "wait" => 1, _ => 0 }; // song=1: with the recorded song; song=wait: it is on its way
            if (G("sound", "0") == "1") Record();
            if (a.ContainsKey("check")) { Checks.Go(a["check"], log); Quit(); return; }
            if (a.ContainsKey("fresh")) { gameObject.AddComponent<Fresh>().Go(int.Parse(a["fresh"]), rt, tex, log, Quit); enabled = false; return; }
            if (a.ContainsKey("twice")) { gameObject.AddComponent<Twice>().Go(a, log); Quit(); return; }
            if (a.ContainsKey("words")) { gameObject.AddComponent<Words>().Go(a, log); Quit(); return; }
            if (a.ContainsKey("sim")) { gameObject.AddComponent<Runs>().Go(a, log); Quit(); return; }
            Bridge.onOver = s => { overs++; log($"  over: score {s} after {g.T:0.0} s"); }; sw = new System.Diagnostics.Stopwatch();
        }
        /// <summary>hands=off leaves the run alone; tap=0.3 taps in that rhythm, tap=stuck only while Chop Hop's knife is stuck: pictures of how a careless run looks.</summary>
        float tapAt = .8f;
        void Tap(string beat)
        {
            Game.autoplay = false; float t = (float)frame / fps; if (t < tapAt) return; var any = System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Public | System.Reflection.BindingFlags.Instance;
            if (beat == "stuck") { var k = g.GetType().GetField("k", any).GetValue(g); if (!(bool)k.GetType().GetField("stuck").GetValue(k)) return; tapAt = t + .5f; } else tapAt = t + float.Parse(beat);
            Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Down, x = 200, y = 300 }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Up, x = 200, y = 300 });
        }

        // The take's sounds on the frames' own clock: sound.json says what the page would have been told and when, s<id>.f32 are the
        // game's samples. tools/mix.ts makes the WAV. The frame counter is one ahead in LateUpdate, so in Update it is the picture's number.
        StringBuilder heard; int sounds;
        void Record()
        {
            heard = new StringBuilder(); Snd.recorded = true;
            Bridge.onLoad = (id, d, rate) => { var b = new byte[d.Length * 4]; Buffer.BlockCopy(d, 0, b, 0, b.Length); File.WriteAllBytes($"{dir}/s{id}.f32", b); };
            Bridge.onSound = (kind, id, v, p, x) => heard.Append(sounds++ == 0 ? "\n" : ",\n").Append($"{{\"t\":{(double)Mathf.Max(0, frame) / fps:0.####},\"kind\":\"{kind}\",\"id\":{id},\"vol\":{v:0.#####},\"pitch\":{p:0.#####},\"{(kind == "fade" ? "secs" : "pan")}\":{x:0.#####}").Append('}');
            Bridge.onSong = (id, wait, v, p, x) => heard.Append(sounds++ == 0 ? "\n" : ",\n").Append($"{{\"t\":{(double)Mathf.Max(0, frame) / fps + wait:0.####},\"kind\":\"play\",\"song\":1,\"id\":{id},\"vol\":{v:0.#####},\"pitch\":{p:0.#####},\"pan\":{x:0.#####}").Append('}');
            Bridge.onTrack = (wait, from, v) => heard.Append(sounds++ == 0 ? "\n" : ",\n").Append($"{{\"t\":{(double)Mathf.Max(0, frame) / fps + wait:0.####},\"kind\":\"{(v > 0 ? "track" : "cut")}\",\"id\":-1,\"vol\":{v:0.#####},\"pitch\":1,\"from\":{from:0.#####}").Append('}');
            Bridge.onSongs = (kind, i, wait, x, v) => { if (kind != "want") heard.Append(sounds++ == 0 ? "\n" : ",\n").Append($"{{\"t\":{(double)Mathf.Max(0, frame) / fps + wait:0.####},\"kind\":\"{kind}\",\"id\":{i},\"vol\":{v:0.#####},\"pitch\":1,\"{(kind == "add" ? "from" : "secs")}\":{x:0.#####}").Append('}'); };
            g.SoundsNow();
        }
        void Recorded() { if (heard == null) return; File.WriteAllText($"{dir}/sound.json", $"{{\"game\":\"{G("game", "")}\",\"fps\":{fps},\"frames\":{saved},\"rate\":{Synth.RATE},\"events\":[{heard}]}}\n"); log($"  {sounds} sounds"); }
        int errors; void Trap(string s, string st, LogType t) { if ((t == LogType.Exception || t == LogType.Error) && ++errors > 3) Quit(); }
        void Quit() { Game.clumsy = 0; Application.logMessageReceived -= Trap; Bridge.onOver = null; Bridge.onLoad = null; Bridge.onSound = null; Bridge.onSong = null; Bridge.onTrack = null; Bridge.onSongs = null; Bridge.songState = null; Bridge.songFile = 0; Snd.recorded = false; if (g && g.cam) g.cam.targetTexture = null; UnityEditor.EditorApplication.isPlaying = false; enabled = false; }
        void LateUpdate()
        {
            frame++; if (frame < 0) return; if (frame == 0) { if (G("hands", "") == "off") Game.autoplay = false; Game.clumsy = float.Parse(G("clumsy", "0")); if (a.TryGetValue("hand", out var h0) && g.Plays(h0, int.Parse(G("run", "0")), -1)) Game.autoplay = false; g.Restart(!play); return; }
            if (a.TryGetValue("hand", out var h1)) g.Plays(h1, int.Parse(G("run", "0")), g.T); // hand=novice: the game's own simulated player with real touches (best with fps=60)
            if (a.TryGetValue("tap", out var beat)) Tap(beat);
            if (a.TryGetValue("pause", out var pz) && frame == Mathf.RoundToInt(float.Parse(pz) * fps)) { Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Pause }); Bridge.queue.Enqueue(new Bridge.Event { type = Bridge.Ev.Resume }); }
            int f = frame - 1; bool want = all ? f >= warm * fps : at.Contains(f);
            if (want)
            {
                g.cam.Render(); RenderTexture.active = rt; tex.ReadPixels(new Rect(0, 0, w * ss, h * ss), 0, 0); tex.Apply(); RenderTexture.active = null; File.WriteAllBytes($"{dir}/f{saved++:00000}.png", tex.EncodeToPNG());
            }
            if (f >= secs * fps || (overs > 0 && stopAtOver)) { log($"SHOT {G("game", "")} score {g.Score}, t {g.T:0.0}, overs {overs}, {saved} frames"); Recorded(); Quit(); }
        }
    }
}
