using UnityEngine;

namespace Sap
{
    /// <summary>
    /// How the car rapide drives, in one place. It looks one way (h) and moves another (a): the moving follows the looking, quickly on good grip and slowly in a drift. A full slide of the thumb held for a moment
    /// breaks the tail loose; bringing the thumb back lets it bite again, and the longer the drift was the harder it pushes. On a straight it finds the line of the street by itself.
    /// </summary>
    public sealed class DakarCar
    {
        public const float TOP = 16.2f, PULL = 15, BRAKE = 21, SLIDEBRAKE = 15, TURN = 1.95f, NARROW = 5.2f, GRIP = 9.5f, LOOSE = 3.1f, EDGE = .95f, CATCH = .30f; public static readonly float[] LEVEL = { .42f, 1.05f, 1.9f };
        public Vector2 p, v; public float h, w, a, sp, steer, slip; /** <summary>With the thumb off: so many metres on is a stop, brake for it, softly or hard. 0: just brake.</summary> */ public float goal; /** <summary>The way that the arrows on the road show here (9: none): the turning waits there longest.</summary> */ public float wish = 9; /** <summary>How much of the full speed it does already: the first half minute is slower.</summary> */ public float ease = 1; public int drift; public float full, charge, push, kerb, settle; /** <summary>How far it has turned since the thumb went to this side.</summary> */ float turned; public bool gas; public int level;
        /// <summary>What happened in this step: how hard it hit, and which push it got (1 to 3).</summary>
        public float hit; public Vector2 hitAt, hitN; public int pushed; public bool began;
        // how the body moves on its springs: only looks
        public Spring roll, pitch, lift; float wasSp;
        public Vector2 F => new(Mathf.Sin(h), Mathf.Cos(h)); public Vector2 R => new(Mathf.Cos(h), -Mathf.Sin(h));
        static float Turnto(float from, float to) => Mathf.Repeat(to - from + Mathf.PI, 2 * Mathf.PI) - Mathf.PI;
        public void Set(Vector2 at, float head) { p = at; v = Vector2.zero; h = a = head; w = sp = steer = slip = full = charge = push = kerb = settle = hit = wasSp = turned = 0; drift = level = pushed = 0; gas = began = false; roll = pitch = lift = default; }
        public void Hop(float k) => lift.v += k;

        public void Step(float dt, bool gas, float s, DakarMap map, float weight = 0)
        {
            hit = 0; pushed = 0; began = false; int n = Mathf.Max(1, Mathf.CeilToInt(dt / .0085f)); for (int i = 0; i < n; i++) One(dt / n, gas, s, map, weight);
            float acc = dt > 0 ? (sp - wasSp) / dt : 0; wasSp = sp; float side = Mathf.Sin(slip) * sp * (drift != 0 ? .018f : .030f) + w * sp * .0042f; roll.Step(Mathf.Clamp(side, -.17f, .17f), 1.9f, .30f, dt); pitch.Step(Mathf.Clamp(-acc * .0058f, -.085f, .13f), 1.8f, .32f, dt); lift.Step(0, 2.7f, .24f, dt);
        }
        void One(float dt, bool gas, float s, DakarMap map, float weight)
        {
            this.gas = gas; steer = Mathf.MoveTowards(steer, gas || drift != 0 ? s : s * .6f, 9 * dt); s = steer; push = Mathf.Max(0, push - dt); float top = TOP * ease * (1 - .05f * weight) + (push > 0 ? 6 : 0);
            // speed
            if (gas) sp = sp < top ? sp + PULL * (1 - .82f * sp / top) * dt * (push > 0 ? 1.8f : 1) : Mathf.Max(top, sp - 9 * dt); else { float b = drift != 0 ? SLIDEBRAKE : BRAKE; if (goal > 0) { b = Mathf.Clamp(sp * sp / (2 * Mathf.Max(goal, .2f)), 7, 46); goal -= sp * dt; } sp = Mathf.Max(0, sp - b * dt); }
            sp -= sp * .34f * Mathf.Abs(Mathf.Sin(slip)) * dt;
            // the tail breaks loose
            float dir = Mathf.Sign(s); if (drift == 0) { full = gas && Mathf.Abs(s) > .80f && sp > 9 ? full + dt : 0; if (full > .17f) { drift = (int)dir; charge = 0; level = 0; began = true; lift.v += 1.1f; } }
            else
            {
                float hold = s * drift; charge += dt * Mathf.Clamp01(Mathf.Abs(slip) * 2.6f); level = charge > LEVEL[2] ? 3 : charge > LEVEL[1] ? 2 : charge > LEVEL[0] ? 1 : 0;
                if (hold < .22f || sp < 5) { if (level > 0 && gas && sp >= 5) { pushed = level; push = .45f + .32f * level; sp = Mathf.Max(sp, Mathf.Min(sp + 3 + 1.4f * level, TOP + 5)); } drift = 0; full = 0; level = 0; settle = .55f; }
            }
            // turning
            float most = Mathf.Min(sp / NARROW, TURN), to = drift != 0 ? drift * Mathf.Lerp(.75f, 2.35f, Mathf.InverseLerp(.2f, 1, s * drift)) * Mathf.Clamp01(sp / 8) : s * most;
            settle = Mathf.Max(0, settle - dt); if ((p - DakarMap.N[DakarMap.ROUND]).magnitude > 23)
            {
                float off = map.Line(p + F * 4, h, 9), far = settle > 0 ? .95f : .62f; if (drift == 0 && Mathf.Abs(s) < .30f && Mathf.Abs(off) < far) to += Mathf.Clamp(off * (settle > 0 ? 7 : 4.2f), -2.6f, 2.6f) * (1 - Mathf.Abs(s) / .30f) * Mathf.Clamp01(sp / 6);
                else if (Mathf.Abs(turned) > .75f && off < 8) { float q = off * Mathf.Sign(turned); float k = 1; if (q > -.14f && q < .44f) k = Mathf.Lerp(CATCH, 1, Mathf.InverseLerp(.06f, .44f, q)); if (wish < 9) { q = Turnto(h, wish) * Mathf.Sign(turned); if (q > -.20f && q < .55f) k = Mathf.Min(k, Mathf.Lerp(.10f, 1, Mathf.InverseLerp(.16f, .55f, q))); } to *= k; } /* near the line of a street the turning waits a moment: time to bring the thumb back */
            }
            w += (to - w) * (1 - Mathf.Exp(-(drift != 0 ? 9 : 13) * dt)); h = Turnto(0, h + w * dt); turned = Mathf.Abs(s) < .3f || turned * s < 0 ? 0 : turned + w * dt;
            // the moving follows the looking
            float grip = drift != 0 ? LOOSE : push > 0 ? 13 : GRIP; if (sp < 1) a = h; else a += Turnto(a, h) * (1 - Mathf.Exp(-grip * dt)); a = Turnto(0, a); slip = Turnto(a, h); v = new Vector2(Mathf.Sin(a), Mathf.Cos(a)) * sp; p += v * dt;
            // kerbs and walls
            float onKerb = map.D(p) > -1.2f ? 1 : 0; if (onKerb != kerb) { kerb = onKerb; if (sp > 3) lift.v += .9f; }
            Wall(map, 1.5f, dt); Wall(map, -1.5f, dt);
        }
        void Wall(DakarMap map, float along, float dt)
        {
            var q = p + F * along; float d = map.D(q) - EDGE; if (d <= 0) return; var n = map.Grad(q); p -= n * d; float vn = Vector2.Dot(v, n); var t = new Vector2(n.y, -n.x); if (Vector2.Dot(t, F) < 0 || Mathf.Abs(Vector2.Dot(t, F)) < .12f && Vector2.Dot(t, R) * steer < 0) t = -t;
            if (vn > 0)
            {
                bool hard = vn > 8; if (vn > hit) { hit = vn; hitAt = q + n; hitN = n; } v -= n * vn * (hard ? 1.35f : 1); if (hard) { v *= .62f; drift = 0; full = 0; push = 0; lift.v += 1.6f; roll.v += Vector2.Dot(n, R) * 1.6f; } sp = v.magnitude; if (sp > .5f) a = Mathf.Atan2(v.x, v.y);
                if (sp > .5f && Vector2.Dot(v, F) < 0) { a = h; sp *= .3f; }
            }
            // the nose finds its way along the wall, so that nobody is ever stuck
            float off = Turnto(h, Mathf.Atan2(t.x, t.y)); if (along > 0) h = Turnto(0, h + Mathf.Clamp(off, -1, 1) * Mathf.Min(1, 7 * dt));
        }
    }
}
