using System.Collections;
using UnityEngine;

namespace Sap
{
    /// <summary>What every game shares: the run's clock, preview and play, pause, the finger, the camera and the draw loop.</summary>
    public abstract class Game : MonoBehaviour
    {
        public Art art;
        public Camera cam;
        public static Game I;

        /// <summary>Set by the test harness: the game plays itself although it is a real run.</summary>
        public static bool autoplay;
        /// <summary>Set by the test harness: a fixed step in seconds (0: real time).</summary>
        public static float fixedDt;
        public static int seedOverride;
        /// <summary>Set by the test harness: 0 plays as well as the demo can, 1 hesitates and taps by mistake, 2 plays for the first time.</summary>
        public static float clumsy;
        /// <summary>Set by the test harness: how many times a second a held touch is taken away.</summary>
        public static float slips;

        protected bool preview;
        protected bool Bot => preview || autoplay;
        public bool Over { get; private set; }
        public int Score { get; private set; }
        public float T { get; private set; }
        public float Real { get; private set; }
        protected Finger finger;
        protected Finger botFinger;
        protected Rng rng;
        public bool Paused { get; private set; }
        public bool Started { get; private set; }

        /// <summary>1 is normal speed; games lower it for hit stops and slow motion, it eases back.</summary>
        protected float speed = 1f, speedBack = 6f;
        float freeze;
        float overAt; bool overSent;
        /// <summary>After a pause the run stands still until the finger is back, but not for ever: nobody has a thumb on the glass the moment Resume is pressed.</summary>
        float waitBack; const float BACK = 2.5f;
        /// <summary>So many seconds the touch that ends the wait only means "go on" and is no move yet: for games where a tap, a hold or a lift is one. A finger that stays longer counts from then on.</summary>
        protected virtual float OnlyBack => 0;
        /// <summary>False for a game in which nothing moves by itself: it simply goes on.</summary>
        protected virtual bool WaitsBack => true;
        /// <summary>The finger has just ended the wait.</summary>
        protected virtual void TouchedBack() { }
        /// <summary>For games on the audio clock: the run is held, and it goes on (at once, or when the wait is over).</summary>
        protected virtual void Halted() { }
        protected virtual void GoesOn() { }
        /// <summary>Every touch since the last step in its order and with its age, the second finger's too. Empty while the run waits.</summary>
        protected readonly System.Collections.Generic.List<Bridge.Event> touches = new();
        bool back, heldThen;
        bool firstFrame; int idleFrames;

        protected virtual bool DragMode => true;
        /// <summary>For the harness: what the hand does in this game (tap, hold, swipe or drag), so that it can play carelessly.</summary>
        public virtual string Hand => "drag";
        protected virtual float OverDelay => 1.1f;
        protected abstract void Build();
        protected abstract void Begin();
        protected abstract void Step(float dt);
        protected abstract void Draw();
        protected abstract void DefineSounds(Synth s);

        void Awake()
        {
            I = this;
            Application.targetFrameRate = -1;
            Gfx.Init(art, cam);
            Hud.Init(cam);
            rng = new Rng(1);
            Build();
            preview = true;
            Restart(true);
            Started = false;
        }

        IEnumerator Start()
        {
            yield return null;
            Bridge.Ready(DragMode);
            yield return null;
            var synth = new Synth();
            DefineSounds(synth);
            yield return synth.Render();
            Bridge.Idle();
        }

        // ------------------------------------------------------------------ from the world to the glass and back
        /// <summary>Where the camera shows a thing of the world, as a place of the picture: x from the left and y from the TOP, 412 wide, as the Hud draws and Thumb touches.</summary>
        protected Vector2 Seen(Vector3 world) { var v = cam.WorldToViewportPoint(world); return new Vector2(v.x * 412, (1 - v.y) * Hud.H); }
        /// <summary>The place in the world, at the depth z, that is seen there: Seen turned round.</summary>
        protected Vector3 OnPlane(Vector2 seen, float z = 0) { var r = cam.ViewportPointToRay(new Vector3(seen.x / 412, 1 - seen.y / Hud.H, 0)); return r.origin + r.direction * ((z - r.origin.z) / r.direction.z); }
        /// <summary>For a game seen straight from the front that is made 10 units wide: how many pixels of the picture one unit is. 41.2 on a phone; less on a wide screen, where Rig shows more than the 10 units.</summary>
        protected float PerUnit => 41.2f * Mathf.Min(1, .72f * Hud.H / 412);

        // ------------------------------------------------------------------ one thumb out of two
        /// <summary>
        /// True for a slide game that wants one thumb, whichever it is: a second finger that lands while the first is down changes nothing, its slides count as the first one's,
        /// and it steers on when the first is lifted. Then the game sees Down, Move and Up only, never Down2 and its like. Without this a change of thumbs without a gap leaves the control dead.
        /// </summary>
        protected virtual bool AnyThumb => false;
        /// <summary>The player has touched the glass in this run, be it only to go on after a pause.</summary>
        protected bool TouchedYet { get; private set; }
        bool th1, th2; Vector2 pt1, pt2, ptAs;
        /// <summary>Lets go of every finger, as when a menu opens over the game: one that still lies on the glass is nothing any more, and the next that lands counts.</summary>
        protected void LetGo() { th1 = th2 = false; finger.held = false; }
        /// <summary>Turns an event of either finger into one of a single thumb. False: it is nothing to the game.</summary>
        bool OneThumb(ref Bridge.Event e)
        {
            var p = new Vector2(e.x, e.y); bool second = e.type >= Bridge.Ev.Down2; switch (second ? e.type - 10 : e.type)
            {
                case Bridge.Ev.Down: { bool held = th1 || th2; if (second) { th2 = true; pt2 = p; } else { th1 = true; pt1 = p; } if (held) return false; ptAs = p; e.type = Bridge.Ev.Down; return true; }
                case Bridge.Ev.Move: { if (!(second ? th2 : th1)) return false; ptAs += p - (second ? pt2 : pt1); if (second) pt2 = p; else pt1 = p; e.type = Bridge.Ev.Move; e.x = ptAs.x; e.y = ptAs.y; return true; }
                default: { if (!(second ? th2 : th1)) return false; if (second) th2 = false; else th1 = false; if (th1 || th2) return false; if (second) e.type -= 10; e.x = ptAs.x; e.y = ptAs.y; return true; }
            }
        }

        /// <summary>For the harness: what a simulated player tries in this run, or how the run ended, so that the results can be told apart.</summary>
        [System.NonSerialized] public string trying;
#if UNITY_EDITOR
        /// <summary>Editor only: makes every sound at once, before a recorded take begins.</summary>
        public void SoundsNow() { StopAllCoroutines(); var s = new Synth(); DefineSounds(s); var r = s.Render(); while (r.MoveNext()) { } }
        /// <summary>Editor only: one step of the run without a picture, so that hundreds of runs can be played in a minute.</summary>
        public void Sim(float dt) { Pump(); Real += dt; if (Hud.drawn != null) Teach.Step(dt); Advance(dt); }
        /// <summary>Editor only: a player of the game's own, for the harness: it plays run number run by putting finger events in the queue. False: this game has no such player.</summary>
        public virtual bool Plays(string who, int run, float t) => false;
        /// <summary>
        /// The one way for a simulated thumb to touch: at a place of the PICTURE, x from the left and y from the TOP, 412 wide, as the Hud draws.
        /// It is turned here into what the page sends for a real thumb there (y up from the bottom, shell.js). Never hand the rules' own numbers to
        /// Send: a rule that is upside down then looks right in every simulated run (Gridiron Drive and Haunted Keep, 2026-12-26).
        /// </summary>
        protected static void Thumb(Bridge.Ev e, float x, float y) => Send(e, x, Hud.H - y);
        protected static void Thumb(Bridge.Ev e, Vector2 seen) => Thumb(e, seen.x, seen.y);
        protected static void Tap(Vector2 seen) { Thumb(Bridge.Ev.Down, seen); Thumb(Bridge.Ev.Up, seen); }
        protected static void Send(Bridge.Ev e, float x, float y) => Bridge.queue.Enqueue(new Bridge.Event { type = e, x = x, y = y });
#endif

        public void Restart(bool asPreview)
        {
            preview = asPreview;
            Started = true; Paused = false; Over = false; overSent = false;
            Score = 0; T = 0; speed = 1; speedBack = 6; freeze = 0; overAt = waitBack = 0; back = heldThen = false; Hud.quiet = false; firstFrame = false;
            finger = default; botFinger = default; th1 = th2 = TouchedYet = false;
            int seed = seedOverride != 0 ? seedOverride : asPreview ? 7 : (int)(System.DateTime.Now.Ticks & 0x7fffffff);
            rng = new Rng(seed);
            Fx.Clear(); Hud.Clear(); Teach.Clear(); Rig.Reset(cam);
            Snd.muted = asPreview && !Snd.recorded;
            Begin();
            Rig.Step(cam, 0); // the camera stands right before the first step asks what is where on the glass
            if (!Snd.muted) Snd.StartMusic(); else Snd.StopMusic();
        }

        void Pump()
        {
            Bridge.Poll();
            finger.down = finger.up = false; finger.delta = Vector2.zero; touches.Clear();
            while (Bridge.queue.Count > 0)
            {
                var e = Bridge.queue.Dequeue(); if (e.type is Bridge.Ev.Down or Bridge.Ev.Down2) TouchedYet = true; if (e.type >= Bridge.Ev.Down) { if (AnyThumb && !OneThumb(ref e)) continue; touches.Add(e); }
                switch (e.type)
                {
                    case Bridge.Ev.Calm: Bridge.calm = e.x > .5f; break;
                    case Bridge.Ev.ModePreview: Restart(true); break;
                    case Bridge.Ev.ModePlay: Restart(false); break;
                    case Bridge.Ev.Pause: if (!Paused && waitBack <= 0) heldThen = finger.held; if (!Paused) Halted(); Paused = true; finger.held = th1 = th2 = false; touches.Clear(); break;
                    case Bridge.Ev.Resume: if (Paused && WaitsBack && !preview && !Over && T > .2f) { waitBack = BACK; back = false; Hud.quiet = true; Snd.Hush(); } else if (Paused) GoesOn(); Paused = false; break;
                    case Bridge.Ev.Down:
                        finger.held = finger.down = true; finger.heldTime = 0; finger.pos = finger.start = new Vector2(e.x, e.y); break;
                    case Bridge.Ev.Move:
                        if (finger.held) { var p = new Vector2(e.x, e.y); finger.delta += p - finger.pos; finger.pos = p; } break;
                    case Bridge.Ev.Up:
                    case Bridge.Ev.Cancel:
                        if (finger.held) { finger.held = false; finger.up = e.type == Bridge.Ev.Up; } break;
                }
            }
        }

        void Update()
        {
            Pump();
#if UNITY_EDITOR || UNITY_STANDALONE
            if (fixedDt <= 0) DesktopFinger();
#endif
            // Held (loaded, waiting for its turn) or paused: no frames at all, the card before it keeps the phone's power.
            bool still = Paused || (!Started && ++idleFrames > 3);
            if (cam.enabled == still) cam.enabled = !still;
            if (still) return;

            float dt = fixedDt > 0 ? fixedDt : Mathf.Min(Time.unscaledDeltaTime, 0.05f);
            Real += dt; Teach.Step(dt);
            if (fixedDt <= 0) Quality.Watch(Time.unscaledDeltaTime);
            if (Started) Advance(dt);
            Gfx.Begin();
            Draw();
            if (waitBack > 0) { Color ink = Gfx.Hex("#22143a"); Hud.Box(206, Hud.H / 2, 440, Hud.H + 40, 1, ink.A(.34f), Color.clear); Hud.Text("TOUCH TO GO ON", 206, Hud.H * .5f, 32, Color.white, ink); Hud.Box(206, Hud.H * .5f + 36, 150 * waitBack / BACK + 8, 8, 4, Color.white, ink); }
            Fx.Draw(cam);
            Hud.Draw(cam);
            Gfx.Flush();
            if (Started && !firstFrame) { firstFrame = true; Bridge.FirstFrame(); }
        }

        void Advance(float dt)
        {
            if (Bot) finger = default;
            if (waitBack > 0) { waitBack -= dt; if (!finger.down && waitBack > 0) { Snd.Step(dt); return; } waitBack = 0; Hud.quiet = false; Slow(.3f, 1.4f); if (finger.down) { back = OnlyBack > 0 && !(heldThen && Hand == "hold"); TouchedBack(); } touches.Clear(); GoesOn(); }
            if (finger.held) finger.heldTime += dt;
            float sdt = dt;
            if (freeze > 0) { freeze -= dt; sdt = 0; }
            sdt *= speed;
            speed = Mathf.MoveTowards(speed, 1f, speedBack * dt);
            T += sdt;
            var real = finger; bool hidden = back; if (back) hidden = StillBack(); Step(sdt); if (hidden) finger = real;
            Rig.Step(cam, dt);
            Fx.Step(sdt);
            Hud.Step(dt);
            Snd.Step(dt);
            if (Over && !overSent && !preview && (overAt -= dt) <= 0) { overSent = true; Bridge.Over(Score); }
        }

        /// <summary>Hides from the game what this touch must not do yet. A drag game may steer with it from the start: only its lift does not count.</summary>
        bool StillBack()
        {
            if (finger.held && finger.heldTime > OnlyBack) { back = false; finger.down = Hand == "hold"; return false; } if (!finger.held) back = false;
            finger.down = finger.up = false; if (Hand != "drag") { finger.held = false; finger.delta = Vector2.zero; } return true;
        }

        void DesktopFinger()
        {
#if ENABLE_LEGACY_INPUT_MANAGER && UNITY_STANDALONE
            float k = 412f / Screen.width;
            var p = (Vector2)Input.mousePosition * k;
            if (Input.GetMouseButtonDown(0))
            {
                if (preview || (Over && overSent)) { Restart(false); return; }
                finger.held = finger.down = true; finger.pos = finger.start = p; finger.heldTime = 0;
            }
            else if (Input.GetMouseButtonUp(0) && finger.held) { finger.held = false; finger.up = true; }
            else if (finger.held) { finger.delta = p - finger.pos; finger.pos = p; }
#endif
        }

        protected void AddScore(int n) { if (Over) return; Score += n; if (!preview) Bridge.Score(Score); }
        protected void SetScore(int n) { if (Over || n == Score) return; Score = n; if (!preview) Bridge.Score(Score); }

        /// <summary>The run ends. In preview the demo starts again instead: it never ends.</summary>
        protected void EndRun()
        {
            if (Over) return;
            Over = true; overAt = OverDelay; overSent = false;
        }
        protected bool OverShown => Over && overAt < 0;

        protected void Freeze(float seconds) => freeze = Mathf.Max(freeze, seconds);
        protected void Slow(float to, float back = 2f) { speed = to; speedBack = back; }
    }

    /// <summary>Small seeded random numbers, the same on every machine.</summary>
    public sealed class Rng
    {
        uint s;
        public Rng(int seed) { s = (uint)seed * 2654435769u + 0x9E3779B9u; if (s == 0) s = 1; Next(); Next(); }
        public uint Next() { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return s; }
        public float F() => (Next() >> 8) / 16777216f;
        public float R(float a, float b) => a + (b - a) * F();
        public int I(int n) => (int)(F() * n);
        /// <summary>Around 0, most of it within 1 to either side: how people miss.</summary>
        public float G() => (F() + F() + F() + F() + F() + F() - 3) * 1.414f;
        public bool Chance(float p) => F() < p;
        public T Pick<T>(T[] a) => a[I(a.Length)];
        public Vector3 Dir() { float z = R(-1, 1), a = R(0, Mathf.PI * 2), r = Mathf.Sqrt(1 - z * z); return new Vector3(r * Mathf.Cos(a), z, r * Mathf.Sin(a)); }
        public Vector2 Disc() { float a = R(0, Mathf.PI * 2), r = Mathf.Sqrt(F()); return new Vector2(Mathf.Cos(a) * r, Mathf.Sin(a) * r); }
    }

    public static class Ease
    {
        public static float S(float t) { t = Mathf.Clamp01(t); return t * t * (3 - 2 * t); }
        public static float Out(float t) { t = 1 - Mathf.Clamp01(t); return 1 - t * t * t; }
        public static float In(float t) { t = Mathf.Clamp01(t); return t * t * t; }
        public static float Back(float t) { t = Mathf.Clamp01(t) - 1; return 1 + t * t * (2.7f * t + 1.7f); }
        public static float Elastic(float t) { t = Mathf.Clamp01(t); return t <= 0 ? 0 : t >= 1 ? 1 : 1 + Mathf.Pow(2, -9 * t) * Mathf.Sin((t * 9 - 0.75f) * 2.0944f); }
        /// <summary>Frame-rate independent smoothing: how much of the way to go in dt.</summary>
        public static float K(float rate, float dt) => 1 - Mathf.Exp(-rate * dt);
    }

    public struct Spring
    {
        public float x, v;
        public void Step(float to, float freq, float damp, float dt)
        {
            int n = Mathf.Max(1, Mathf.CeilToInt(dt / 0.011f)); float h = dt / n, w = freq * 6.2832f;
            for (int i = 0; i < n; i++) { v += (w * w * (to - x) - 2 * damp * w * v) * h; x += v * h; }
        }
    }

    /// <summary>Camera shake and kick on top of the pose a game sets each frame.</summary>
    public static class Rig
    {
        static float trauma, t; static Vector3 kick, kickV;
        public static Vector3 pos; public static Quaternion rot = Quaternion.identity; public static float hfov = 40;
        public static void Reset(Camera c) { trauma = t = 0; /* and every run shakes alike */ kick = kickV = Vector3.zero; }
        public static void Shake(float a) => trauma = Mathf.Min(1, trauma + a);
        public static void Kick(Vector3 v) => kickV += v;
        public static void Step(Camera c, float dt)
        {
            t += dt; trauma = Mathf.Max(0, trauma - dt * 1.6f);
            kickV += (-kick * 220 - kickV * 18) * dt; kick += kickV * dt;
            float a = trauma * trauma;
            var n = new Vector3(Mathf.PerlinNoise(t * 22, 1) - .5f, Mathf.PerlinNoise(t * 22, 5) - .5f, Mathf.PerlinNoise(t * 22, 9) - .5f) * 2;
            c.transform.SetPositionAndRotation(pos + rot * (n * a * 0.5f + kick), rot * Quaternion.Euler(n.y * a * 2.2f, n.x * a * 2.2f, n.z * a * 3f));
            float asp = Mathf.Min(c.aspect, 0.72f);
            c.fieldOfView = 2 * Mathf.Rad2Deg * Mathf.Atan(Mathf.Tan(hfov * 0.5f * Mathf.Deg2Rad) / asp);
        }
        /// <summary>Where the camera must stand, looking along rot, so that all these points fit: shares of the half screen left and right, below and above the middle.</summary>
        public static Vector3 Fit(Vector3[] pts, int n, Quaternion rot, float hfov, float aspect, float side, float below, float above)
        {
            float tw = Mathf.Tan(hfov * .5f * Mathf.Deg2Rad), th = tw / Mathf.Min(aspect, .72f), tx = tw * side, t0 = th * below, t1 = th * above; var inv = Quaternion.Inverse(rot); float a = -1e9f, b = 1e9f, c = -1e9f, e = 1e9f;
            for (int i = 0; i < n; i++) { var p = inv * pts[i]; a = Mathf.Max(a, p.x - tx * p.z); b = Mathf.Min(b, p.x + tx * p.z); c = Mathf.Max(c, p.y - t1 * p.z); e = Mathf.Min(e, p.y + t0 * p.z); }
            // p.x - x <= tx (p.z + d) and so on: the smallest d for which both sides can hold.
            float d = Mathf.Max((a - b) / (2 * tx), (c - e) / (t0 + t1)); float y0 = c - t1 * d, y1 = e + t0 * d; return rot * new Vector3((a + b) / 2, (y0 + y1) / 2, -d);
        }
        public static void Look(Vector3 from, Vector3 to, Vector3 up) { pos = from; rot = Quaternion.LookRotation(to - from, up); }
    }
}
