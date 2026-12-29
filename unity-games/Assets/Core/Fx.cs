using UnityEngine;
using UnityEngine.Rendering;

namespace Sap
{
    /// <summary>Particles in one mesh. Kinds are drawn by the shader: 0 soft glow, 1 disc, 2 ring, 3 spark, 4 drop, 5 petal, 6 confetti, 7 puff.</summary>
    public static class Fx
    {
        public struct P
        {
            public Vector3 pos, vel; public float grav, drag, life, max, s0, s1, rot, spin, stretch, floor; public Color col; public int kind; public float add; public bool bounce;
        }
        const int CAP = 1400;
        static readonly P[] ps = new P[CAP]; static int n;
        static Mesh mesh; static Vector3[] v; static Color[] c; static Vector4[] uv; static int[] tri;
        static int q;
        public static void Clear() => n = 0;

        public static void Add(P p) { if (n == CAP) { ps[(int)(Random.value * CAP) % CAP] = p; return; } p.max = p.life; ps[n++] = p; }

        public static void Burst(Vector3 at, int count, Color col, float speed, float size, float life, int kind = 3, float grav = 0, float add = 1, Vector3 dir = default, float spread = 1, float drag = 2)
        {
            for (int i = 0; i < count; i++)
            {
                var d = (Random.onUnitSphere * spread + dir).normalized * (speed * Random.Range(0.35f, 1f));
                Add(new P { pos = at, vel = d, grav = grav, drag = drag, life = life * Random.Range(0.6f, 1.1f), s0 = size * Random.Range(0.6f, 1.2f), s1 = 0, rot = Random.value * 6.28f, spin = Random.Range(-6f, 6f), col = col, kind = kind, add = add, floor = -9999 });
            }
        }
        public static void Glow(Vector3 at, Color col, float size, float life, float grow = 1.6f) => Add(new P { pos = at, life = life, s0 = size, s1 = size * grow, col = col, kind = 0, add = 1, floor = -9999 });
        public static void Ring(Vector3 at, Color col, float from, float to, float life) => Add(new P { pos = at, life = life, s0 = from, s1 = to, col = col, kind = 2, add = 1, floor = -9999 });

        public static void Step(float dt)
        {
            for (int i = 0; i < n; i++)
            {
                ref var p = ref ps[i];
                p.life -= dt;
                if (p.life <= 0) { ps[i--] = ps[--n]; continue; }
                p.vel.y -= p.grav * dt; p.vel *= Mathf.Exp(-p.drag * dt); p.pos += p.vel * dt; p.rot += p.spin * dt;
                if (p.pos.y < p.floor) { p.pos.y = p.floor; p.vel.y *= -0.35f; p.vel.x *= .6f; p.vel.z *= .6f; p.spin *= .5f; }
            }
        }

        // One-frame quads (halos, markers) share the mesh with the particles.
        public static void Quad(Vector3 at, float size, Color col, int kind = 0, float add = 1, float rot = 0) => Put(at, Gfx.cam.transform.right, Gfx.cam.transform.up, size, size, rot, col, kind, add);
        /// <summary>A quad lying flat with the given normal (rings and blobs on the ground).</summary>
        public static void Flat(Vector3 at, Vector3 normal, float size, Color col, int kind = 0, float add = 1, float rot = 0)
        {
            var r = Vector3.Cross(normal, Mathf.Abs(normal.y) < .9f ? Vector3.up : Vector3.right).normalized; Put(at, r, Vector3.Cross(r, normal), size, size, rot, col, kind, add);
        }
        /// <summary>A quad from a to b: streaks and beams.</summary>
        public static void Line(Vector3 a, Vector3 b, float w, Color col, int kind = 0, float add = 1)
        {
            var d = b - a; float l = d.magnitude; if (l < 1e-4f) return; d /= l;
            var side = Vector3.Cross(d, Gfx.cam.transform.position - a).normalized; Put((a + b) / 2, side, d, w, l * .5f + w * .5f, 0, col, kind, add);
        }

        static void Ensure()
        {
            if (mesh) return;
            const int Q = CAP + 700; v = new Vector3[Q * 4]; c = new Color[Q * 4]; uv = new Vector4[Q * 4]; tri = new int[Q * 6];
            for (int i = 0; i < Q; i++) { int o = i * 4, k = i * 6; tri[k] = o; tri[k + 1] = o + 1; tri[k + 2] = o + 2; tri[k + 3] = o; tri[k + 4] = o + 2; tri[k + 5] = o + 3; }
            mesh = new Mesh { indexFormat = IndexFormat.UInt32 }; mesh.MarkDynamic();
        }
        static void Put(Vector3 at, Vector3 r, Vector3 u, float w, float h, float rot, Color col, int kind, float add)
        {
            Ensure(); if (q * 4 >= v.Length) return;
            if (rot != 0) { float cs = Mathf.Cos(rot), sn = Mathf.Sin(rot); var r2 = r * cs + u * sn; u = u * cs - r * sn; r = r2; }
            r *= w; u *= h; int o = q * 4; q++;
            v[o] = at - r - u; v[o + 1] = at - r + u; v[o + 2] = at + r + u; v[o + 3] = at + r - u;
            uv[o] = new Vector4(-1, -1, kind, add); uv[o + 1] = new Vector4(-1, 1, kind, add); uv[o + 2] = new Vector4(1, 1, kind, add); uv[o + 3] = new Vector4(1, -1, kind, add);
            c[o] = c[o + 1] = c[o + 2] = c[o + 3] = col;
        }
        /// <summary>1 at the start: the very first frame draws one empty quad, so that the shader is ready before anything sparks.</summary>
        static int used = 1;
        public static void Draw(Camera cam)
        {
            Ensure(); Vector3 R = cam.transform.right, U = cam.transform.up;
            for (int i = 0; i < n; i++)
            {
                ref var p = ref ps[i]; float t = 1 - p.life / p.max; float s = Mathf.Lerp(p.s0, p.s1, p.kind == 2 ? Ease.Out(t) : p.s1 < p.s0 ? t * t : t);
                var col = p.col; col.a *= p.kind == 0 || p.kind == 2 || p.kind == 7 ? (1 - t) * (1 - t) : Mathf.Clamp01((1 - t) * 4);
                if (p.stretch > 0 && p.vel.sqrMagnitude > .01f)
                {
                    var d = p.vel; float l = d.magnitude; d /= l; var side = Vector3.Cross(d, cam.transform.position - p.pos).normalized;
                    Put(p.pos, side, d, s, s + l * p.stretch, 0, col, p.kind, p.add);
                }
                else if (p.kind == 6 || p.kind == 5)
                {
                    float f = Mathf.Cos(p.rot * 1.7f + i); Put(p.pos, R, U, s * (0.25f + 0.75f * Mathf.Abs(f)), s, p.rot, col.Mul(0.75f + .35f * f), p.kind, p.add);
                }
                else Put(p.pos, R, U, s, s, p.rot, col, p.kind, p.add);
            }
            if (q == 0 && used == 0) return;
            for (int i = q * 4; i < used * 4; i++) v[i] = Vector3.zero;
            int count = Mathf.Max(q, 1);
            mesh.Clear(true); mesh.SetVertices(v, 0, count * 4); mesh.SetColors(c, 0, count * 4); mesh.SetUVs(0, uv, 0, count * 4);
            mesh.SetIndices(tri, 0, count * 6, MeshTopology.Triangles, 0, false); mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 9999);
            used = q; q = 0;
            Gfx.One(mesh, Matrix4x4.identity, Gfx.art.glow, false, false);
        }
    }

    /// <summary>
    /// Letters, from one small distance-field sheet. The HUD is laid out in reference pixels: 412 wide, y down from the top;
    /// world text stands in the scene and faces the camera. Numbers can pop.
    /// </summary>
    public static class Hud
    {
        static Mesh mesh; static readonly System.Collections.Generic.List<Vector3> v = new(); static readonly System.Collections.Generic.List<Color> c = new();
        static readonly System.Collections.Generic.List<Color> edge = new(); static readonly System.Collections.Generic.List<Vector4> uv = new(); static readonly System.Collections.Generic.List<int> tri = new(), low = new(); static bool lies; static Mesh lying; static Material lyingMat;
        static readonly System.Collections.Generic.Dictionary<int, Art.Glyph> gl = new();
        static Camera cam; public static float Top = 64;
        public static float H => overrideAspect > 0 ? 412f / overrideAspect : 412f * Screen.height / Mathf.Max(1, Screen.width);
        public static float overrideAspect;
        struct Pop { public string s; public Vector3 pos; public Vector2 hud; public bool world; public float t, life, size, rise; public Color col, edge; }
        static readonly System.Collections.Generic.List<Pop> pops = new();

        public static void Init(Camera k)
        {
            cam = k; gl.Clear(); foreach (var g in Gfx.art.glyphs) gl[g.c] = g; mesh = new Mesh { indexFormat = IndexFormat.UInt32 }; mesh.MarkDynamic(); Top = Mathf.Max(64, Bridge.SafeTop());
        }
        /// <summary>While the run waits after a pause its messages are not shown: the words in the middle must be readable. They come back with the run.</summary>
        public static bool quiet;
        public static void Clear() => pops.Clear();
        /// <summary>Takes a word back before its time, as when the next one says more.</summary>
        public static void Unsay(string s) => pops.RemoveAll(p => p.s == s);
        public static void PopWorld(string s, Vector3 at, float size, Color col, Color edge, float life = 0.9f, float rise = 1.2f) => pops.Add(new Pop { s = s, pos = at, world = true, size = size, col = col, edge = edge, life = life, rise = rise });
        public static void PopHud(string s, float x, float y, float size, Color col, Color edge, float life = 1.1f, float rise = 26) => pops.Add(new Pop { s = s, hud = new Vector2(x, y), size = size, col = col, edge = edge, life = life, rise = rise });
        public static void Step(float dt)
        {
            for (int i = pops.Count - 1; i >= 0; i--) { var p = pops[i]; p.t += dt; if (p.t > p.life) pops.RemoveAt(i); else pops[i] = p; }
        }
        public static float Width(string s, float size) { float w = 0; foreach (var ch in s) if (gl.TryGetValue(ch, out var g)) w += g.adv * size; return w; }

        /// <summary>align 0 left, .5 centre, 1 right; y is the middle of the letters.</summary>
        public static void Text(string s, float x, float y, float size, Color col, Color edgeCol, float align = .5f, float tilt = 0, float wave = 0)
        {
            size = Mathf.Min(size, 372 / Mathf.Max(.1f, Width(s, 1)));
#if UNITY_EDITOR
            if (drawn != null) { float wide = Width(s, size); drawn.Add((s, new Rect(x - wide * align, y - size * .36f, wide, size * .72f), col.a)); return; }
#endif
            Basis(out var o, out var r, out var d); Put(s, o + r * x + d * y, r, -d, size, col, edgeCol, align, tilt, wave);
        }
        /// <summary>One sign of the sheet with its own zero point at x, y: the teaching hand's finger tip.</summary>
        public static void Sign(int sign, float x, float y, float size, Color col, Color edgeCol, float tilt)
        {
            if (!gl.TryGetValue(sign, out var g)) return;
#if UNITY_EDITOR
            if (drawn != null) { drawn.Add(("(hand)", new Rect(x + g.box.x * size, y, g.box.z * size, -g.box.y * size), col.a)); return; }
#endif
            Basis(out var o, out var r, out var d); Put(((char)sign).ToString(), o + r * x + d * y, r, -d, size, col, edgeCol, 0, tilt, 0);
        }
        static void Basis(out Vector3 o, out Vector3 r, out Vector3 d)
        {
            float z = cam.nearClipPlane * 1.5f + 0.05f, h = 2 * z * Mathf.Tan(cam.fieldOfView * .5f * Mathf.Deg2Rad), w = h * cam.aspect; var t = cam.transform;
            r = t.right * (w / 412f); d = -t.up * (w / 412f); o = t.position + t.forward * z - t.right * (w / 2) + t.up * (h / 2);
        }
        /// <summary>A rounded bar or pill in HUD pixels, drawn by the same shader (uv.z = 1: a box).</summary>
        public static void Box(float x, float y, float w, float h, float radius, Color col, Color edgeCol)
        {
            Basis(out var o, out var r, out var d); var m = o + r * x + d * y; int b = v.Count; float hw = w / 2 + 2, hh = h / 2 + 2;
            v.Add(m - r * hw - d * hh); v.Add(m + r * hw - d * hh); v.Add(m + r * hw + d * hh); v.Add(m - r * hw + d * hh);
            // The box's half size and radius travel in the edge colour's place: uv = local px, z = 1 + radius, w = packed half size.
            float pack = Mathf.Floor(w / 2 * 4) + Mathf.Min(0.999f, h / 2 / 512f);
            uv.Add(new Vector4(-hw, -hh, 1 + radius, pack)); uv.Add(new Vector4(hw, -hh, 1 + radius, pack)); uv.Add(new Vector4(hw, hh, 1 + radius, pack)); uv.Add(new Vector4(-hw, hh, 1 + radius, pack));
            for (int i = 0; i < 4; i++) { c.Add(col); edge.Add(edgeCol); }
            Tri(b);
        }
        static void Tri(int b) { var tri = lies ? low : Hud.tri; tri.Add(b); tri.Add(b + 1); tri.Add(b + 2); tri.Add(b); tri.Add(b + 2); tri.Add(b + 3); }
#if UNITY_EDITOR
        /// <summary>For the harness (Words.cs): not null, and every text on the glass only notes its box, in hud pixels, instead of being drawn.</summary>
        public static System.Collections.Generic.List<(string s, Rect r, float a)> drawn;
#endif
        public static void World(string s, Vector3 at, float size, Color col, Color edgeCol, float tilt = 0)
        {
#if UNITY_EDITOR
            if (drawn != null) { var m = cam.WorldToViewportPoint(at); float px = (cam.WorldToViewportPoint(at + cam.transform.up).y - m.y) * H * size, wide = Width(s, px); if (m.z > 0) drawn.Add((s, new Rect(m.x * 412 - wide / 2, (1 - m.y) * H - px * .36f, wide, px * .72f), col.a)); return; }
#endif
            Put(s, at, cam.transform.right, cam.transform.up, size, col, edgeCol, .5f, tilt, 0);
        }
        public static void On(string s, Vector3 at, Vector3 right, Vector3 up, float size, Color col, Color edgeCol) => Put(s, at, right, up, size, col, edgeCol, .5f, 0, 0);
        /// <summary>As On, but written on the thing itself: whoever stands before it or on it hides the letters.</summary>
        public static void Under(string s, Vector3 at, Vector3 right, Vector3 up, float size, Color col, Color edgeCol) { lies = true; Put(s, at, right, up, size, col, edgeCol, .5f, 0, 0); lies = false; }
        static void Put(string s, Vector3 at, Vector3 r, Vector3 u, float size, Color col, Color e, float align, float tilt, float wave)
        {
            if (tilt != 0) { float cs = Mathf.Cos(tilt), sn = Mathf.Sin(tilt); var r2 = r * cs + u * sn; u = u * cs - r * sn; r = r2; }
            float x = -Width(s, 1) * align; int k = 0;
            foreach (var ch in s)
            {
                if (!gl.TryGetValue(ch, out var g)) continue;
                float dy = wave != 0 ? Mathf.Sin(Time.time * 6 + k * .6f) * wave : 0; k++;
                if (g.box.z > 0)
                {
                    int b = v.Count; float x0 = (x + g.box.x) * size, x1 = x0 + g.box.z * size, y0 = (g.box.y + dy) * size, y1 = y0 + g.box.w * size;
                    v.Add(at + r * x0 + u * y1); v.Add(at + r * x1 + u * y1); v.Add(at + r * x1 + u * y0); v.Add(at + r * x0 + u * y0);
                    uv.Add(new Vector4(g.uv.x, g.uv.w, 0, 0)); uv.Add(new Vector4(g.uv.z, g.uv.w, 0, 0)); uv.Add(new Vector4(g.uv.z, g.uv.y, 0, 0)); uv.Add(new Vector4(g.uv.x, g.uv.y, 0, 0));
                    for (int i = 0; i < 4; i++) { c.Add(i < 2 ? col : new Color(col.r * .86f, col.g * .86f, col.b * .92f, col.a)); edge.Add(e); }
                    Tri(b);
                }
                x += g.adv;
            }
        }
        static readonly System.Collections.Generic.List<Vector4> e4 = new();
        public static void Draw(Camera k)
        {
            if (!quiet) foreach (var p in pops)
            {
                float t = p.t / p.life, s = Ease.Elastic(Mathf.Min(1, p.t * 2.6f)) * p.size, a = Mathf.Clamp01((1 - t) * 3.5f), up = Ease.Out(t) * p.rise;
                if (p.world)
                {
                    // Kept whole on the screen, whatever happens at its edge.
                    var at = p.pos + cam.transform.up * up; float z = Vector3.Dot(at - cam.transform.position, cam.transform.forward), full = 2 * Mathf.Max(.1f, z) * Mathf.Tan(cam.fieldOfView * .5f * Mathf.Deg2Rad) * cam.aspect, x = Vector3.Dot(at - cam.transform.position, cam.transform.right), room = Mathf.Max(0, full * .47f - Width(p.s, 1) * s * .5f);
                    World(p.s, at + cam.transform.right * (Mathf.Clamp(x, -room, room) - x), s, p.col.A(a), p.edge.A(a));
                }
                else Text(p.s, p.hud.x, p.hud.y - up, s, p.col.A(a), p.edge.A(a));
            }
            if (v.Count == 0) return;
            mesh.Clear(true); mesh.SetVertices(v); mesh.SetColors(c); mesh.SetUVs(0, uv);
            e4.Clear(); foreach (var e in edge) e4.Add(e);
            mesh.SetUVs(1, e4); mesh.SetTriangles(tri, 0, false); mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 9999);
            if (low.Count > 0)
            {
                if (!lying) { lying = new Mesh { indexFormat = IndexFormat.UInt32 }; lying.MarkDynamic(); lyingMat = new Material(Gfx.art.text); lyingMat.SetFloat("_ZTest", 4); lyingMat.renderQueue = Gfx.art.text.renderQueue - 1; /* all other words lie on top of these */ }
                lying.Clear(true); lying.SetVertices(v); lying.SetColors(c); lying.SetUVs(0, uv); lying.SetUVs(1, e4); lying.SetTriangles(low, 0, false); lying.bounds = mesh.bounds; low.Clear(); Gfx.One(lying, Matrix4x4.identity, lyingMat, false, false);
            }
            v.Clear(); c.Clear(); uv.Clear(); edge.Clear(); tri.Clear();
            Gfx.One(mesh, Matrix4x4.identity, Gfx.art.text, false, false);
        }
    }
}
