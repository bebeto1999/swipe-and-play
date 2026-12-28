using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;

namespace Sap
{
    /// <summary>The page's side of the platform: modes, pause, sound and the finger come in as events, score and game over go out.</summary>
    public static class Bridge
    {
        public enum Ev { ModePreview = 1, ModePlay = 2, Pause = 3, Resume = 4, SoundOn = 5, SoundOff = 6, Calm = 7, Down = 10, Move = 11, Up = 12, Cancel = 13, Down2 = 20, Move2 = 21, Up2 = 22, Cancel2 = 23 }
        public struct Event { public Ev type; public float x, y; /** <summary>How many seconds ago it happened.</summary> */ public float age; }
        public static readonly Queue<Event> queue = new Queue<Event>();
        /// <summary>The phone asks for less motion (told with every start).</summary>
        public static bool calm;

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern int SapPoll(float[] buf, int max);
        [DllImport("__Internal")] static extern void SapReady(int drag);
        [DllImport("__Internal")] static extern void SapIdle();
        [DllImport("__Internal")] static extern void SapScore(int score);
        [DllImport("__Internal")] static extern void SapOver(int score);
        [DllImport("__Internal")] static extern void SapFirstFrame();
        [DllImport("__Internal")] static extern float SapSafeTop();
        [DllImport("__Internal")] static extern int SapMouse();
        [DllImport("__Internal")] static extern void SapSndLoad(int id, float[] data, int len, int rate, int loop);
        [DllImport("__Internal")] static extern void SapSndPlay(int id, float vol, float pitch, float pan);
        [DllImport("__Internal")] static extern void SapSndLoop(int id, float vol, float pitch);
        [DllImport("__Internal")] static extern void SapSndFade(int id, float vol, float pitch, float secs);
        [DllImport("__Internal")] static extern void SapAges(float[] buf, int max);
        [DllImport("__Internal")] static extern double SapSongNow();
        [DllImport("__Internal")] static extern void SapSongAt(int id, double when, float vol, float pitch, int bus, float pan);
        [DllImport("__Internal")] static extern void SapSongBus(int bus, float vol, float secs);
        [DllImport("__Internal")] static extern void SapSongCut();
        [DllImport("__Internal")] static extern float SapSongLag();
        [DllImport("__Internal")] static extern int SapSongFile();
        [DllImport("__Internal")] static extern void SapSongTrack(double at, float from, float vol, int bus);
        [DllImport("__Internal")] static extern int SapSongState(int i);
        [DllImport("__Internal")] static extern void SapSongWant(int i);
        [DllImport("__Internal")] static extern void SapSongAdd(int i, double at, float from, float vol);
        [DllImport("__Internal")] static extern void SapSongEnd(double at, float fade);
        static readonly float[] buf = new float[3 * 64], old = new float[64];
        public static void Poll()
        {
            int n = SapPoll(buf, 64); if (n > 0) SapAges(old, 64);
            for (int i = 0; i < n; i++) queue.Enqueue(new Event { type = (Ev)(int)buf[i * 3], x = buf[i * 3 + 1], y = buf[i * 3 + 2], age = old[i] });
        }
        public static void Ready(bool drag) => SapReady(drag ? 1 : 0);
        public static void Idle() => SapIdle();
        public static void Score(int s) => SapScore(s);
        public static void Over(int s) => SapOver(s);
        public static void FirstFrame() => SapFirstFrame();
        public static float SafeTop() => SapSafeTop();
        /// <summary>The last touch came from a mouse, which hides nothing of the picture.</summary>
        public static bool Mouse() => SapMouse() == 1;
        public static void SndLoad(int id, float[] d, int rate, bool loop) => SapSndLoad(id, d, d.Length, rate, loop ? 1 : 0);
        public static void SndPlay(int id, float v, float p, float pan) => SapSndPlay(id, v, p, pan);
        public static void SndLoop(int id, float v, float p) => SapSndLoop(id, v, p);
        public static void SndFade(int id, float v, float p, float s) => SapSndFade(id, v, p, s);
        public static double SongNow() => SapSongNow();
        public static void SongAt(int id, double when, float v, float p, int bus, float pan) => SapSongAt(id, when, v, p, bus, pan);
        public static void SongBus(int bus, float v, float s) => SapSongBus(bus, v, s);
        public static void SongCut() => SapSongCut();
        public static float SongLag() => SapSongLag();
        public static int SongFile() => SapSongFile();
        public static void SongTrack(double at, float from, float vol, int bus) => SapSongTrack(at, from, vol, bus);
        public static int SongState(int i) => SapSongState(i);
        public static void SongWant(int i) => SapSongWant(i);
        public static void SongAdd(int i, double at, float from, float vol) => SapSongAdd(i, at, from, vol);
        public static void SongEnd(double at, float fade) => SapSongEnd(at, fade);
#else
        public static Action<int> onOver;
        public static Action<int, float[], int> onLoad;
        /// <summary>Set by the harness when a take is recorded with sound: what shell.js would be told (kind, id, volume, pitch, pan or seconds).</summary>
        public static Action<string, int, float, float, float> onSound;
        public static void Poll() { }
        public static void Ready(bool drag) { }
        public static void Idle() { }
        public static void Score(int s) { }
        public static void Over(int s) => onOver?.Invoke(s);
        public static void FirstFrame() { }
        public static float SafeTop() => 64f;
        public static bool Mouse() => false;
        public static void SndLoad(int id, float[] d, int rate, bool loop) => onLoad?.Invoke(id, d, rate);
        public static void SndPlay(int id, float v, float p, float pan) => onSound?.Invoke("play", id, v, p, pan);
        public static void SndLoop(int id, float v, float p) => onSound?.Invoke("loop", id, v, p, 0);
        public static void SndFade(int id, float v, float p, float s) => onSound?.Invoke("fade", id, v, p, s);
        /// <summary>In the editor the song's time is the steps' own; a note goes to the recording with the seconds until it sounds.</summary>
        public static Action<int, float, float, float, float> onSong;
        public static double SongNow() => Snd.Time;
        public static void SongAt(int id, double when, float v, float p, int bus, float pan) => onSong?.Invoke(id, (float)(when - Snd.Time), v, p, pan);
        public static void SongBus(int bus, float v, float s) { }
        /// <summary>Set by the harness: is the recorded song there (see Snd.Track), and who is told when it starts (seconds until then, second of the file, volume) or is cut (a volume of 0).</summary>
        public static int songFile; public static Action<float, float, float> onTrack;
        public static int SongFile() => songFile;
        public static void SongTrack(double at, float from, float vol, int bus) => onTrack?.Invoke((float)(at - Snd.Time), from, vol);
        public static void SongCut() => onTrack?.Invoke(0, 0, 0);
        public static float SongLag() => 0;
        /// <summary>A list of songs: how each stands (all as songFile says when nobody tells), and who hears of it: "want", "add" (seconds until then, second of the file, volume) and "end" (seconds until then, fade).</summary>
        public static Func<int, int> songState; public static Action<string, int, float, float, float> onSongs;
        public static int SongState(int i) => songState?.Invoke(i) ?? songFile;
        public static void SongWant(int i) => onSongs?.Invoke("want", i, 0, 0, 0);
        public static void SongAdd(int i, double at, float from, float vol) => onSongs?.Invoke("add", i, (float)(at - Snd.Time), from, vol);
        public static void SongEnd(double at, float fade) => onSongs?.Invoke("end", -1, (float)(at - Snd.Time), fade, 0);
#endif
    }

    /// <summary>One finger. Positions are in reference pixels: the screen is always 412 wide, y runs up from the bottom.</summary>
    public struct Finger
    {
        public bool held, down, up;
        public Vector2 pos, start, delta;
        public float heldTime;
    }
}
