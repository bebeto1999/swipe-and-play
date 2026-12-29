using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Rendering;

namespace Sap
{
    public struct Hit { public float d; public Color c; public float g, e, k; }
    public delegate Hit Field(Vector3 p);

    /// <summary>Shapes as distance fields: soft unions make the clay look, the mesher below bakes them with colour and shade.</summary>
    public static class S
    {
        static Color C(string h) => Gfx.Hex(h);
        static Hit H(float d, Color c, float g, float e) => new Hit { d = d, c = c, g = g, e = e };
        public static Field Ball(Vector3 o, float r, string c, float g = .35f, float e = 0) { var k = C(c); return p => H((p - o).magnitude - r, k, g, e); }
        public static Field Ell(Vector3 o, Vector3 r, string c, float g = .35f, float e = 0)
        {
            var k = C(c); return p => { p -= o; var a = new Vector3(p.x / r.x, p.y / r.y, p.z / r.z); var b = new Vector3(a.x / r.x, a.y / r.y, a.z / r.z); float k0 = a.magnitude, k1 = b.magnitude; return H(k1 < 1e-6f ? -Mathf.Min(r.x, Mathf.Min(r.y, r.z)) : k0 * (k0 - 1) / k1, k, g, e); };
        }
        public static Field Box(Vector3 o, Vector3 h, float r, string c, float g = .35f, float e = 0)
        {
            var k = C(c); return p => { p -= o; var q = new Vector3(Mathf.Abs(p.x) - h.x + r, Mathf.Abs(p.y) - h.y + r, Mathf.Abs(p.z) - h.z + r); return H(Vector3.Max(q, Vector3.zero).magnitude + Mathf.Min(Mathf.Max(q.x, Mathf.Max(q.y, q.z)), 0) - r, k, g, e); };
        }
        public static Field Cap(Vector3 a, Vector3 b, float ra, float rb, string c, float g = .35f, float e = 0)
        {
            var k = C(c); var ba = b - a; float l = ba.sqrMagnitude; return p => { float t = l < 1e-8f ? 0 : Mathf.Clamp01(Vector3.Dot(p - a, ba) / l); return H((p - a - ba * t).magnitude - Mathf.Lerp(ra, rb, t), k, g, e); };
        }
        /// <summary>A round slab standing on Y with rounded edges; r1 is the top radius.</summary>
        public static Field Cyl(Vector3 o, float r0, float r1, float hh, float round, string c, float g = .35f, float e = 0)
        {
            var k = C(c); return p => { p -= o; float t = Mathf.Clamp01(p.y / (2 * hh) + .5f), r = Mathf.Lerp(r0, r1, t); float x = Mathf.Sqrt(p.x * p.x + p.z * p.z) - r + round, y = Mathf.Abs(p.y) - hh + round; return H((Mathf.Min(Mathf.Max(x, y), 0) + new Vector2(Mathf.Max(x, 0), Mathf.Max(y, 0)).magnitude - round) * .92f, k, g, e); };
        }
        public static Field Torus(Vector3 o, float R, float r, string c, float g = .35f, float e = 0) { var k = C(c); return p => { p -= o; float x = Mathf.Sqrt(p.x * p.x + p.z * p.z) - R; return H(Mathf.Sqrt(x * x + p.y * p.y) - r, k, g, e); }; }
        public static Field Cone(Vector3 o, float r, float h, float round, string c, float g = .35f, float e = 0) => Cyl(o + Vector3.up * h / 2, r, round * 1.02f, h / 2, round, c, g, e);
        /// <summary>Any 2D outline in XY pulled along Z with a round edge.</summary>
        public static Field Extrude(Func<Vector2, float> f, float hz, float round, string c, float g = .35f, float e = 0) { var k = C(c); return p => { float x = f(p) + round, z = Mathf.Abs(p.z) - hz + round; return H(Mathf.Min(Mathf.Max(x, z), 0) + new Vector2(Mathf.Max(x, 0), Mathf.Max(z, 0)).magnitude - round, k, g, e); }; }

        public static Field U(this Field a, Field b) => p => { var x = a(p); var y = b(p); return x.d < y.d ? x : y; };
        public static Field SU(this Field a, Field b, float k, float colour = 1) => p =>
        {
            var x = a(p); var y = b(p); float h = Mathf.Clamp01(.5f + .5f * (y.d - x.d) / k), hc = Mathf.Clamp01(.5f + .5f * (y.d - x.d) / (k * Mathf.Max(.05f, colour)));
            return new Hit { d = Mathf.Lerp(y.d, x.d, h) - k * h * (1 - h), c = Color.Lerp(y.c, x.c, hc), g = Mathf.Lerp(y.g, x.g, hc), e = Mathf.Lerp(y.e, x.e, hc) };
        };
        /// <summary>Cuts b out of a; the cut shows b's colour.</summary>
        public static Field Cut(this Field a, Field b, float k = 0) => p =>
        {
            var x = a(p); var y = b(p); float nd = -y.d; if (k <= 0) { if (nd > x.d) { y.d = nd; return y; } return x; }
            float h = Mathf.Clamp01(.5f - .5f * (nd - x.d) / k); h = 1 - h; float d = Mathf.Lerp(x.d, nd, h) + k * h * (1 - h); var r = nd > x.d ? y : x; r.d = d; return r;
        };
        /// <summary>Keeps the half with z above (side 1) or below (side -1) zero, the cut face coloured by inside.</summary>
        public static Field Half(this Field a, int side, Func<Vector3, Hit, Hit> inside) => p => { var x = a(p); float z = -side * p.z; if (z > x.d) { var i = inside(p, x); i.d = z; return i; } return x; };
        public static Field Move(this Field a, Vector3 o) => p => a(p - o);
        public static Field Turn(this Field a, float x, float y, float z) { var q = Quaternion.Inverse(Quaternion.Euler(x, y, z)); return p => a(q * p); }
        public static Field Scale(this Field a, float s) => p => { var h = a(p / s); h.d *= s; return h; };
        public static Field MirX(this Field a) => p => a(new Vector3(Mathf.Abs(p.x), p.y, p.z));
        public static Field MirZ(this Field a) => p => a(new Vector3(p.x, p.y, Mathf.Abs(p.z)));
        public static Field Fat(this Field a, float r) => p => { var h = a(p); h.d -= r; return h; };
        public static Field Paint(this Field a, Func<Vector3, Hit, Hit> f) => p => f(p, a(p));
        /// <summary>Where the test says so the colour is kept as painted, whatever tint the game gives.</summary>
        public static Field Keep(this Field a, Func<Vector3, bool> f, string c) { var k = C(c); return p => { var h = a(p); if (f(p)) { h.c = k; h.k = 1; } return h; }; }
        public static Field Tint(this Field a, Func<Vector3, Color, Color> f) => p => { var h = a(p); h.c = f(p, h.c); return h; };
        /// <summary>Repeats around Y.</summary>
        public static Field Around(this Field a, int n) => p => { float s = Mathf.PI * 2 / n, t = Mathf.Atan2(p.z, p.x); t -= s * Mathf.Round(t / s); float r = Mathf.Sqrt(p.x * p.x + p.z * p.z); return a(new Vector3(Mathf.Cos(t) * r, p.y, Mathf.Sin(t) * r)); };
        public static Color Mix(Color a, string b, float t) => Color.Lerp(a, C(b), Mathf.Clamp01(t));
        public static float N(Vector3 p) => (Mathf.PerlinNoise(p.x + 31.7f, p.y + 11.3f) + Mathf.PerlinNoise(p.y + 57.1f, p.z + 3.9f) + Mathf.PerlinNoise(p.z + 91.7f, p.x + 71.3f)) / 3;
    }

    /// <summary>Bakes fields into small meshes (surface nets), with the normal, the colour and the shade of the field itself.</summary>
    public sealed class Model
    {
        public readonly string name; readonly List<(Field f, float cell, float shade)> parts = new(); readonly List<Field> extra = new(); float ao = 1, thin;
        /// <summary>Takes away the points nobody sees (flat panels need few): err = how far the surface may move.</summary>
        public Model Thin(float err) { thin = err; return this; }
        /// <summary>Leaves out what looks away from the eye (+Z), for things that never turn round.</summary>
        public Model Front() { front = true; return this; } bool front;
        public Model(string name) { this.name = name; }
        public Model Add(Field f, float cell, float shade = 1) { parts.Add((f, cell, shade)); return this; }
        public Model Shade(float k) { ao = k; return this; }

        public Mesh Bake()
        {
            var V = new List<Vector3>(); var N = new List<Vector3>(); var K = new List<Hit>(); var O = new List<float>(); var T = new List<int>();
            foreach (var part in parts) Net(part.f, part.cell, part.shade, V, N, K, O, T); if (front) { var keep = new List<int>(); for (int i = 0; i < T.Count; i += 3) if (N[T[i]].z < .62f || N[T[i + 1]].z < .62f || N[T[i + 2]].z < .62f) { keep.Add(T[i]); keep.Add(T[i + 1]); keep.Add(T[i + 2]); } T.Clear(); T.AddRange(keep); }
            if (front || thin > 0) Reduce(thin, V, N, K, O, T);
            if (front) for (int i = 0; i < V.Count; i++) { /* rounder numbers pack better: a quarter of a pixel, one degree */ V[i] = new Vector3(Mathf.Round(V[i].x * 256) / 256, Mathf.Round(V[i].y * 256) / 256, Mathf.Round(V[i].z * 128) / 128); N[i] = new Vector3(Mathf.Round(N[i].x * 48) / 48, Mathf.Round(N[i].y * 48) / 48, Mathf.Round(N[i].z * 48) / 48); O[i] = Mathf.Round(O[i] * 48) / 48; }
            var m = new Mesh { name = name }; int n = V.Count;
            m.SetVertexBufferParams(n, new VertexAttributeDescriptor(VertexAttribute.Position, VertexAttributeFormat.Float16, 4), new VertexAttributeDescriptor(VertexAttribute.Normal, VertexAttributeFormat.SNorm8, 4),
                new VertexAttributeDescriptor(VertexAttribute.Color, VertexAttributeFormat.UNorm8, 4), new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.UNorm8, 4));
            var b = new byte[n * 20];
            for (int i = 0; i < n; i++)
            {
                int o = i * 20; void Hf(int at, float f) { ushort h = Mathf.FloatToHalf(f); b[at] = (byte)h; b[at + 1] = (byte)(h >> 8); } byte Sn(float f) => (byte)(sbyte)Mathf.RoundToInt(Mathf.Clamp(f, -1, 1) * 127); byte Un(float f) => (byte)Mathf.RoundToInt(Mathf.Clamp01(f) * 255);
                Hf(o, V[i].x); Hf(o + 2, V[i].y); Hf(o + 4, V[i].z); Hf(o + 6, 1); b[o + 8] = Sn(N[i].x); b[o + 9] = Sn(N[i].y); b[o + 10] = Sn(N[i].z);
                b[o + 12] = Un(K[i].c.r); b[o + 13] = Un(K[i].c.g); b[o + 14] = Un(K[i].c.b); b[o + 15] = Un(O[i]); b[o + 16] = Un(K[i].g); b[o + 17] = Un(K[i].e / 4); b[o + 18] = Un(K[i].k);
            }
            m.SetVertexBufferData(b, 0, 0, b.Length); m.indexFormat = n > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16; m.SetTriangles(T, 0); var bb = new Bounds(V[0], Vector3.zero); foreach (var q in V) bb.Encapsulate(q); m.bounds = bb;
            return m;
        }
        /// <summary>Joins a point with its neighbour where the shape, the colour, the shade and the light stay the same; the cheapest first.</summary>
        static void Reduce(float err, List<Vector3> V, List<Vector3> N, List<Hit> K, List<float> O, List<int> T)
        {
            int n = V.Count, m = T.Count / 3; var tri = T.ToArray(); var dead = new bool[m]; var gone = new bool[n]; var of = new List<int>[n]; var q = new double[n][]; var drift = new float[n]; var stamp = new int[n]; for (int i = 0; i < n; i++) { of[i] = new List<int>(); q[i] = new double[10]; }
            Vector3 Face(int a, int b, int c) => Vector3.Cross(V[b] - V[a], V[c] - V[a]);
            for (int t = 0; t < m; t++)
            {
                var f = Face(tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]); float l = f.magnitude; if (l > 1e-12f) f /= l; else f = Vector3.zero; double x = f.x, y = f.y, z = f.z, d = -Vector3.Dot(f, V[tri[t * 3]]);
                for (int j = 0; j < 3; j++) { int v = tri[t * 3 + j]; of[v].Add(t); var o = q[v]; o[0] += x * x; o[1] += x * y; o[2] += x * z; o[3] += x * d; o[4] += y * y; o[5] += y * z; o[6] += y * d; o[7] += z * z; o[8] += z * d; o[9] += d * d; }
            }
            bool Same(Hit a, Hit b) => Mathf.Abs(a.c.r - b.c.r) + Mathf.Abs(a.c.g - b.c.g) + Mathf.Abs(a.c.b - b.c.b) < .04f && Mathf.Abs(a.g - b.g) < .04f && Mathf.Abs(a.e - b.e) < .04f && Mathf.Abs(a.k - b.k) < .04f;
            var edge = new bool[n]; for (int t = 0; t < m; t++) for (int j = 0; j < 3; j++) { int a = tri[t * 3 + j], b = tri[t * 3 + (j + 1) % 3]; if (!Same(K[a], K[b])) edge[a] = edge[b] = true; } /* a colour ends here: the point stays on that line */
            var rim = new bool[n]; { var seen = new Dictionary<(int, int), int>(); for (int t = 0; t < m; t++) for (int j = 0; j < 3; j++) { int a = tri[t * 3 + j], b = tri[t * 3 + (j + 1) % 3]; var key = a < b ? (a, b) : (b, a); seen.TryGetValue(key, out int c); seen[key] = c + 1; } foreach (var e in seen) if (e.Value == 1) rim[e.Key.Item1] = rim[e.Key.Item2] = true; } /* where the back was cut off: only along the cut */
            float Other(int u, int v) => Mathf.Abs(O[u] - O[v]) + .5f * (N[u] - N[v]).magnitude;
            double Cost(int u, int v)
            {
                if (edge[u] && !edge[v] || !Same(K[u], K[v])) return -1; float w = Other(u, v); if (drift[u] + w > .30f) return -1;
                double[] p = q[u], r = q[v]; double x = V[v].x, y = V[v].y, z = V[v].z; double S(int i) => p[i] + r[i]; double e = S(0) * x * x + 2 * S(1) * x * y + 2 * S(2) * x * z + 2 * S(3) * x + S(4) * y * y + 2 * S(5) * y * z + 2 * S(6) * y + S(7) * z * z + 2 * S(8) * z + S(9); e = Math.Max(0, e); return e > err * err ? -1 : e + 1e-7 * w + 1e-9 * (V[u] - V[v]).sqrMagnitude;
            }
            var heap = new SortedSet<(double c, int u, int v, int su, int sv)>(); void Offer(int u, int v) { double c = Cost(u, v); if (c >= 0) heap.Add((c, u, v, stamp[u], stamp[v])); }
            var near = new HashSet<int>(); void Near(int u) { near.Clear(); foreach (int t in of[u]) for (int j = 0; j < 3; j++) if (tri[t * 3 + j] != u) near.Add(tri[t * 3 + j]); } for (int u = 0; u < n; u++) { Near(u); foreach (int v in near) Offer(u, v); }
            while (heap.Count > 0)
            {
                var top = heap.Min; heap.Remove(top); int u = top.u, v = top.v; if (gone[u] || gone[v] || stamp[u] != top.su || stamp[v] != top.sv) continue;
                Near(u); var a = new HashSet<int>(near); Near(v); a.IntersectWith(near); int both = 0; foreach (int t in of[u]) if (tri[t * 3] == v || tri[t * 3 + 1] == v || tri[t * 3 + 2] == v) both++; if (a.Count != both || both < 1 || both == 2 && rim[u]) continue;
                bool ok = true; foreach (int t in of[u]) { int x = tri[t * 3], y = tri[t * 3 + 1], z = tri[t * 3 + 2]; if (x == v || y == v || z == v) continue; var was = Face(x, y, z); var now = Face(x == u ? v : x, y == u ? v : y, z == u ? v : z); float l0 = was.magnitude, l1 = now.magnitude; if (l1 < 1e-9f || l0 > 1e-12f && Vector3.Dot(was, now) < .8f * l0 * l1) { ok = false; break; } } if (!ok) continue;
                foreach (int t in of[u]) { if (dead[t]) continue; bool has = false; for (int j = 0; j < 3; j++) has |= tri[t * 3 + j] == v; if (has) { dead[t] = true; for (int j = 0; j < 3; j++) { int w = tri[t * 3 + j]; if (w != u) of[w].Remove(t); } } else { for (int j = 0; j < 3; j++) if (tri[t * 3 + j] == u) tri[t * 3 + j] = v; of[v].Add(t); } }
                gone[u] = true; of[u].Clear(); for (int i = 0; i < 10; i++) q[v][i] += q[u][i]; drift[v] = Mathf.Max(drift[v], drift[u] + Other(u, v)); stamp[v]++; Near(v); foreach (int w in new List<int>(near)) { Offer(v, w); Offer(w, v); }
            }
            var to = new int[n]; for (int i = 0; i < n; i++) to[i] = -1; var V2 = new List<Vector3>(); var N2 = new List<Vector3>(); var K2 = new List<Hit>(); var O2 = new List<float>(); T.Clear();
            for (int t = 0; t < m; t++) if (!dead[t]) for (int j = 0; j < 3; j++) { int v = tri[t * 3 + j]; if (to[v] < 0) { to[v] = V2.Count; V2.Add(V[v]); N2.Add(N[v]); K2.Add(K[v]); O2.Add(O[v]); } T.Add(to[v]); }
            V.Clear(); V.AddRange(V2); N.Clear(); N.AddRange(N2); K.Clear(); K.AddRange(K2); O.Clear(); O.AddRange(O2);
        }
        float Occ(Vector3 p) { float d = 99; foreach (var q in parts) d = Mathf.Min(d, q.f(p).d); return d; }

        void Net(Field f, float cell, float shade, List<Vector3> V, List<Vector3> N, List<Hit> K, List<float> O, List<int> T)
        {
            // Where is it? A coarse look over a big cube.
            const int R = 56; float ext = 4.2f; Vector3 lo = Vector3.one * 99, hi = -lo; float cs = 2 * ext / R; var gate = new object();
            for (int tries = 0; tries < 3; tries++)
            {
                lo = Vector3.one * 99; hi = -lo;
                Parallel.For(0, R + 1, z => { for (int y = 0; y <= R; y++) for (int x = 0; x <= R; x++) { var p = new Vector3(x, y, z) * cs - Vector3.one * ext; if (f(p).d < cs) lock (gate) { lo = Vector3.Min(lo, p); hi = Vector3.Max(hi, p); } } });
                if (hi.x - lo.x < ext * .5f && tries < 2) { ext = Mathf.Max(Mathf.Max(Mathf.Abs(lo.x), hi.x), Mathf.Max(Mathf.Max(Mathf.Abs(lo.y), hi.y), Mathf.Max(Mathf.Abs(lo.z), hi.z))) + cs; cs = 2 * ext / R; } else break;
            }
            lo -= Vector3.one * (cs + cell * 1.5f); hi += Vector3.one * (cs + cell * 1.5f);
            int nx = Mathf.CeilToInt((hi.x - lo.x) / cell) + 1, ny = Mathf.CeilToInt((hi.y - lo.y) / cell) + 1, nz = Mathf.CeilToInt((hi.z - lo.z) / cell) + 1;
            var g = new float[nx * ny * nz]; Parallel.For(0, nz, z => { for (int y = 0; y < ny; y++) for (int x = 0; x < nx; x++) g[x + nx * (y + ny * z)] = f(lo + new Vector3(x, y, z) * cell).d; });
            var id = new int[g.Length]; int first = V.Count; var pts = new List<Vector3>();
            for (int z = 0; z < nz - 1; z++) for (int y = 0; y < ny - 1; y++) for (int x = 0; x < nx - 1; x++)
            {
                int o = x + nx * (y + ny * z), mask = 0; var sum = Vector3.zero; int cnt = 0;
                float D(int i) => g[o + (i & 1) + nx * (((i >> 1) & 1) + ny * (i >> 2))];
                for (int i = 0; i < 8; i++) if (D(i) < 0) mask |= 1 << i;
                if (mask == 0 || mask == 255) { id[o] = -1; continue; }
                for (int i = 0; i < 8; i++) for (int ax = 1; ax < 8; ax <<= 1) { if ((i & ax) != 0) continue; int j = i | ax; float a = D(i), b = D(j); if (a < 0 == b < 0) continue; float t = a / (a - b); var p0 = new Vector3(i & 1, (i >> 1) & 1, i >> 2); var p1 = new Vector3(j & 1, (j >> 1) & 1, j >> 2); sum += Vector3.Lerp(p0, p1, t); cnt++; }
                id[o] = first + pts.Count; pts.Add(lo + (new Vector3(x, y, z) + sum / cnt) * cell);
            }
            void Quad(int a, int b, int c, int d, bool flip)
            {
                if (a < 0 || b < 0 || c < 0 || d < 0) return;
                bool alt = (pts[a - first] - pts[c - first]).sqrMagnitude > (pts[b - first] - pts[d - first]).sqrMagnitude;
                int[] q = alt ? new[] { b, c, d, b, d, a } : new[] { a, b, c, a, c, d }; for (int i = 0; i < 6; i += 3) { T.Add(q[i]); T.Add(q[flip ? i + 2 : i + 1]); T.Add(q[flip ? i + 1 : i + 2]); }
            }
            for (int z = 1; z < nz - 1; z++) for (int y = 1; y < ny - 1; y++) for (int x = 1; x < nx - 1; x++)
            {
                int o = x + nx * (y + ny * z), X = 1, Y = nx, Z = nx * ny; bool s = g[o] < 0;
                if (s != g[o + X] < 0) Quad(id[o], id[o - Y], id[o - Y - Z], id[o - Z], !s);
                if (s != g[o + Y] < 0) Quad(id[o], id[o - Z], id[o - Z - X], id[o - X], !s);
                if (s != g[o + Z] < 0) Quad(id[o], id[o - X], id[o - X - Y], id[o - Y], !s);
            }
            int m = pts.Count; var pn = new Vector3[m]; var pk = new Hit[m]; var po = new float[m]; float e = cell * .18f;
            Parallel.For(0, m, i =>
            {
                var p = pts[i]; Vector3 G(Vector3 q, float h) => new Vector3(f(q + Vector3.right * h).d - f(q - Vector3.right * h).d, f(q + Vector3.up * h).d - f(q - Vector3.up * h).d, f(q + Vector3.forward * h).d - f(q - Vector3.forward * h).d) / (2 * h);
                var start = p; for (int k = 0; k < 4; k++) { var gr = G(p, e); float gm = gr.magnitude; if (gm < .1f) break; p -= gr / gm * Mathf.Clamp(f(p).d / Mathf.Max(gm, .5f), -cell * .5f, cell * .5f); }
                if ((p - start).magnitude > cell) p = start;
                pts[i] = p; var n = G(p, cell * .35f).normalized; pn[i] = n; pk[i] = f(p - n * cell * .06f);
                float oc = 0, w = 1; for (int k = 1; k <= 5; k++) { float h = .035f * k * k * ao; oc += w * Mathf.Max(0, h - Occ(p + n * h)) / h; w *= .72f; }
                po[i] = Mathf.Clamp01(1 - oc * .34f * shade);
            });
            V.AddRange(pts); N.AddRange(pn); K.AddRange(pk); O.AddRange(po);
        }
    }

    /// <summary>The letters: one SDF sheet from the font (Bowlby One SC, SIL Open Font License 1.1).</summary>
    public static class FontSheet
    {
        public const string Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-x!?.,:'%/#&×→";
        public static Texture2D Make(Font font, out Art.Glyph[] glyphs)
        {
            const int EM = 176, SP = 22, K = 4, W = 512, H = 512; var list = new List<Art.Glyph>(); var sheet = new Color32[W * H]; int cx = 1, cy = 1, row = 0;
            foreach (var ch in Chars)
            {
                font.RequestCharactersInTexture(ch.ToString(), EM); if (!font.GetCharacterInfo(ch, out var ci, EM)) continue; if (ci.glyphWidth == 0) continue;
                var src = font.material.mainTexture;
                int gw = ci.glyphWidth, gh = ci.glyphHeight; var ink = Raster(src, ci, gw, gh);
                int ow = (gw + 2 * SP) / K, oh = (gh + 2 * SP) / K; if (cx + ow + 1 > W) { cx = 1; cy += row + 1; row = 0; } if (cy + oh + 1 > H) throw new Exception("font sheet is full"); row = Mathf.Max(row, oh); int ox = cx, oy = cy;
                bool In(int x, int y) => x >= 0 && y >= 0 && x < gw && y < gh && ink[y * gw + x] > .5f;
                Parallel.For(0, oh, y => { for (int x = 0; x < ow; x++) { int px = x * K + K / 2 - SP, py = y * K + K / 2 - SP; bool s = In(px, py); float best = SP * SP; for (int dy = -SP; dy <= SP; dy++) for (int dx = -SP; dx <= SP; dx++) { int q = dx * dx + dy * dy; if (q < best && In(px + dx, py + dy) != s) best = q; } float d = Mathf.Sqrt(best) * (s ? 1 : -1); byte v = (byte)Mathf.Clamp(Mathf.RoundToInt((.5f + d / (2 * SP)) * 255), 0, 255); sheet[(oy + y) * W + ox + x] = new Color32(v, v, v, v); } });
                float cap = EM * .74f; // sizes are cap heights, the middle of the capitals is y = 0
                list.Add(new Art.Glyph { c = ch, uv = new Vector4(ox / (float)W, oy / (float)H, (ox + ow) / (float)W, (oy + oh) / (float)H), box = new Vector4((ci.minX - SP) / cap, (ci.minY - SP) / cap - .5f, ow * K / cap, oh * K / cap), adv = ci.advance / cap }); cx += ow + 1;
            }
            list.Add(new Art.Glyph { c = ' ', adv = .38f }); glyphs = list.ToArray();
            var t = new Texture2D(W, H, TextureFormat.R8, false, true) { name = "letters", filterMode = FilterMode.Bilinear, wrapMode = TextureWrapMode.Clamp }; var raw = new byte[W * H]; for (int i = 0; i < raw.Length; i++) raw[i] = sheet[i].r; t.LoadRawTextureData(raw); t.Apply(false, false); return t;
        }
        static float[] Raster(Texture src, CharacterInfo ci, int w, int h)
        {
            var mat = new Material(Shader.Find("Hidden/SapGlyph")); var rt = RenderTexture.GetTemporary(w, h, 0, RenderTextureFormat.ARGB32, RenderTextureReadWrite.Linear); var old = RenderTexture.active; RenderTexture.active = rt; GL.Clear(true, true, Color.black); mat.mainTexture = src; mat.SetPass(0); GL.PushMatrix(); GL.LoadOrtho(); GL.Begin(GL.QUADS);
            GL.TexCoord(ci.uvBottomLeft); GL.Vertex3(0, 0, 0); GL.TexCoord(ci.uvTopLeft); GL.Vertex3(0, 1, 0); GL.TexCoord(ci.uvTopRight); GL.Vertex3(1, 1, 0); GL.TexCoord(ci.uvBottomRight); GL.Vertex3(1, 0, 0); GL.End(); GL.PopMatrix();
            var t = new Texture2D(w, h, TextureFormat.RGBA32, false, true); t.ReadPixels(new Rect(0, 0, w, h), 0, 0); t.Apply(); RenderTexture.active = old; RenderTexture.ReleaseTemporary(rt); var px = t.GetPixels32(); var o = new float[w * h]; for (int i = 0; i < o.Length; i++) o[i] = px[i].r / 255f; UnityEngine.Object.DestroyImmediate(t); return o;
        }
    }
}
