using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Editor only: does anything of the last run or of the preview live on in the next one? `shot game=X fresh=11`: a run with seed 11 straight
    /// after loading is the measure; then the preview (seed 7), whole runs and runs broken off half-way with other seeds come before the same run,
    /// and the state of the game and the picture must be the same as after loading.
    /// </summary>
    [DefaultExecutionOrder(1001)]
    public sealed class Fresh : MonoBehaviour
    {
        static readonly int[] LOOK = { 0, 1, 2, 12, 45, 100 };
        struct Before { public string name; public bool preview; public int seed; public float secs, clumsy; }
        static readonly Before[] BEFORE = { new() { name = "nothing" }, new() { name = "3 frames of preview", preview = true, seed = 7, secs = .1f }, new() { name = "preview 14 s", preview = true, seed = 7, secs = 14 }, new() { name = "a good run to its end", seed = 41, secs = 400 }, new() { name = "a careless run to its end", seed = 43, secs = 400, clumsy = 1 }, new() { name = "a run left at 5 s", seed = 47, secs = 5 }, new() { name = "a run left at 19 s", seed = 53, secs = 19 }, new() { name = "a run left at 33 s", seed = 59, secs = 33 }, new() { name = "a run left at 47 s", seed = 61, secs = 47, clumsy = 1 } };
        Action<string> log; Action done; Game g; RenderTexture rt; Texture2D tex; int seed, b, f = -1; bool warming; float over, gone; readonly Dictionary<int, Dictionary<string, string>> state = new(); readonly Dictionary<int, Color32[]> pics = new(); readonly HashSet<string> told = new(); readonly List<string> fields = new(), shots = new(); int bad;
        public void Go(int s, RenderTexture target, Texture2D t, Action<string> l, Action d) { seed = s; rt = target; tex = t; log = l; done = d; g = Game.I; g.StopAllCoroutines(); b = 0; Time.timeScale = 0; Warm(); }
        void Warm()
        {
            var w = BEFORE[b]; if (w.name == "nothing") { Measure(); return; } warming = true; over = gone = 0; /* a preview may begin anew before its time is up */ Game.seedOverride = w.seed; Game.clumsy = w.clumsy; UnityEngine.Random.InitState(9 + b); g.Restart(w.preview);
        }
        void Measure() { warming = false; f = -1; Game.seedOverride = seed; Game.clumsy = 0; UnityEngine.Random.InitState(5); typeof(Game).GetProperty("Real").SetValue(g, 0f); g.Restart(false); if (b > 0) Compare("begin", state[-1], Dump()); else state[-1] = Dump(); }
        void LateUpdate()
        {
            if (done == null) return; if (warming)
            {
                var w = BEFORE[b]; if (w.secs > 1) for (int i = 0; i < 7 && gone < w.secs && over < 3; i++) { g.Sim(Game.fixedDt); gone += Game.fixedDt; if (g.Over) over += Game.fixedDt; } if (w.secs > 1 ? gone >= w.secs || over >= 3 : g.T >= w.secs) Measure(); return;
            }
            f++; if (LOOK.Contains(f))
            {
                g.cam.Render(); RenderTexture.active = rt; tex.ReadPixels(new Rect(0, 0, tex.width, tex.height), 0, 0); RenderTexture.active = null; var px = tex.GetPixels32(); var d = Dump();
                if (b == 0) { pics[f] = px; state[f] = d; if (f == 0) System.IO.File.WriteAllBytes($"Shots/fresh-{g.GetType().Name}-{seed}-0-0.png", tex.EncodeToPNG()); }
                else
                {
                    Compare("frame " + f, state[f], d); int n = 0; var o = pics[f]; for (int i = 0; i < px.Length; i++) if (Mathf.Abs(px[i].r - o[i].r) + Mathf.Abs(px[i].g - o[i].g) + Mathf.Abs(px[i].b - o[i].b) > 30) n++; float part = 100f * n / px.Length;
                    if (part > .15f) { bad++; shots.Add($"{f}: {part:0.0} %"); System.IO.File.WriteAllBytes($"Shots/fresh-{g.GetType().Name}-{seed}-{b}-{f}.png", tex.EncodeToPNG()); }
                }
            }
            if (f < LOOK[LOOK.Length - 1]) return; if (shots.Count > 0) { log($"FRESH {g.GetType().Name} seed {seed}, after {b} {BEFORE[b].name}: pictures differ, {string.Join(", ", shots)}"); shots.Clear(); } if (++b < BEFORE.Length) { Warm(); return; } if (fields.Count > 0) log($"FRESH {g.GetType().Name} seed {seed} left over (now/fresh, after try): {string.Join("; ", fields)}"); log($"FRESH {g.GetType().Name} seed {seed}: {bad} differences in {BEFORE.Length - 1} tries"); Game.clumsy = 0; Time.timeScale = 1; var q = done; done = null; q();
        }
        /// <summary>Not part of a run: the wall clock, sound loops that are started once, meshes and the work space of the drawing.</summary>
        static readonly HashSet<string> SKIP = new() { "Real", "art", "cam", "I", "trying", "firstFrame", "idleFrames", "botFinger" };
        /// <summary>The same for one game only: v is a list of corners in one game and the speed in another.</summary>
        static readonly Dictionary<string, HashSet<string>> SKIPIN = new()
        {
            ["Skydip"] = new() { "windOn" }, ["Octogoal"] = new() { "crowdOn", "tubes" }, ["RopeTroop"] = new() { "rope" }, ["Whooshfish"] = new() { "loop", "tubes" },
            ["Snowplop"] = new() { "windOn", "drawnHill", "hillNo", "lamp", "px8", "tp", "tw", "at", "v", "nn", "uv", "tri" }, ["ToppleTrain"] = new() { "runOn", "v3", "nn", "cc", "tri" },
            ["SnugPot"] = new() { "loops", "spare", "v3", "nn", "uv", "tri" }, ["ZestyLoop"] = new() { "loop", "bodies", "v3", "nn", "cc", "uv", "tri" },
            // the song's start on the sound clock, and what every picture works out anew
            ["BeatCube"] = new() { "origin", "seen", "reg", "inkA", "inkB", "paper", "dark" }, ["NeonWave"] = new() { "vv", "cc", "uu", "tri", "line", "fade" }, ["PinPull"] = new() { "wv", "bv", "next", "d_", "px", "wpx", "dens", "heat" }
        };
        void Compare(string when, Dictionary<string, string> a, Dictionary<string, string> c)
        {
            foreach (var k in a.Keys.Union(c.Keys)) { a.TryGetValue(k, out var x); c.TryGetValue(k, out var y); if (x == y) continue; string top = k.Split('.', '[')[0]; if (!told.Add(top)) continue; bad++; fields.Add($"{k} {y ?? "-"}/{x ?? "-"} ({b}{(when == "begin" ? "" : " " + when)})"); }
        }
        Dictionary<string, string> Dump() => State(g);
        public static Dictionary<string, string> State(Game g)
        {
            var o = new Dictionary<string, string>(); for (var t = g.GetType(); t != null && t != typeof(MonoBehaviour); t = t.BaseType) foreach (var q in t.GetFields(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly)) { string n = q.Name.StartsWith("<") ? q.Name.Substring(1, q.Name.IndexOf('>') - 1) : q.Name; if (!SKIP.Contains(n) && !(SKIPIN.TryGetValue(g.GetType().Name, out var also) && also.Contains(n))) Put(o, n, q.GetValue(g), 0); } return o;
        }
        static void Put(Dictionary<string, string> o, string k, object v, int deep)
        {
            if (v == null) { o[k] = "null"; return; } var t = v.GetType(); if (v is UnityEngine.Object || v is Delegate) return; if (t.IsPrimitive || t.IsEnum || v is string) { o[k] = v is float z ? z.ToString("R") : v.ToString(); return; }
            if (deep > 4) return; if (v is IEnumerable e) { int i = 0; foreach (var x in e) { if (i < 400) Put(o, $"{k}[{i}]", x, deep + 1); i++; } o[k + ".n"] = i.ToString(); return; }
            foreach (var q in t.GetFields(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic)) Put(o, k + "." + q.Name, q.GetValue(v), deep + 1);
        }
    }
}
