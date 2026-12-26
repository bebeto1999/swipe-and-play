using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    /// <summary>A drawing in the making: lines, and paper faces that hide what is behind them. The numbers of the colours are the shader's.</summary>
    public sealed class Draft
    {
        public const int WHITE = 0, YELLOW = 1, TINT = 2, LIGHT = 3, INK = 4, RED = 5, WAY = 6, FAINT = 7;
        public const int TOP = 0, SIDE = 1, PAPER = 2, GOLD = 3, SOLID = 4, HATCH = 5, SHADE = 6, DARK = 7, SHEET = 8, PAPERSIDE = 9;
        readonly List<Vector3> v = new(), n = new(); readonly List<Color> c = new(); readonly List<Vector4> uv = new(); readonly List<int> tri = new(); public float place = -9999; public Matrix4x4 at = Matrix4x4.identity; public float thick = 1;
        public Draft Line(Vector3 a, Vector3 b, int col = WHITE, float w = 2, bool dash = false)
        {
            a = at.MultiplyPoint3x4(a); b = at.MultiplyPoint3x4(b); var d = b - a; float l = dash ? d.magnitude : 0; int o = v.Count; for (int e = 0; e < 2; e++) for (int s = 0; s < 2; s++) { v.Add(e == 0 ? a : b); n.Add(e == 0 ? d : -d); c.Add(new Color(0, s, e, 0)); uv.Add(new Vector4(col, w * thick, place, l)); }
            tri.Add(o); tri.Add(o + 1); tri.Add(o + 2); tri.Add(o + 1); tri.Add(o + 3); tri.Add(o + 2); return this;
        }
        public Draft Face(int col, params Vector3[] p) { int o = v.Count; foreach (var q in p) { v.Add(at.MultiplyPoint3x4(q)); n.Add(Vector3.up); c.Add(new Color(1, 0, 0, 0)); uv.Add(new Vector4(col, 0, place, 0)); } for (int i = 2; i < p.Length; i++) { tri.Add(o); tri.Add(o + i - 1); tri.Add(o + i); } return this; }
        public Draft Box(Vector3 m, Vector3 h, int top = TOP, int side = SIDE, int col = WHITE, float w = 2)
        {
            Vector3 P(int i) => m + new Vector3((i & 1) == 0 ? -h.x : h.x, (i & 2) == 0 ? -h.y : h.y, (i & 4) == 0 ? -h.z : h.z); Face(top, P(2), P(3), P(7), P(6)); Face(side, P(0), P(1), P(3), P(2)); Face(side, P(4), P(5), P(7), P(6)); Face(side, P(0), P(4), P(6), P(2)); Face(side, P(1), P(5), P(7), P(3));
            foreach (var (a, b) in new[] { (0, 1), (2, 3), (4, 5), (6, 7), (0, 2), (1, 3), (4, 6), (5, 7), (0, 4), (1, 5), (2, 6), (3, 7) }) Line(P(a), P(b), col, w); return this;
        }
        public Draft Arc(Vector3 m, Vector3 x, Vector3 y, float r, float a0 = 0, float a1 = 360, int col = WHITE, float w = 2, bool dash = false)
        {
            int many = Mathf.Max(3, Mathf.CeilToInt(Mathf.Abs(a1 - a0) / (dash ? Mathf.Min(18, 14 / r) : r < .5f ? 24 : 15))); Vector3 P(int i) { float a = Mathf.Lerp(a0, a1, i / (float)many) * Mathf.Deg2Rad; return m + (x * Mathf.Cos(a) + y * Mathf.Sin(a)) * r; } for (int i = 0; i < many; i++) if (!dash || i % 2 == 0) Line(P(i), P(i + 1), col, w); return this;
        }
        public Draft Disc(Vector3 m, Vector3 x, Vector3 y, float r, int fill) { const int N = 22; var p = new Vector3[N]; for (int i = 0; i < N; i++) { float a = i * Mathf.PI * 2 / N; p[i] = m + (x * Mathf.Cos(a) + y * Mathf.Sin(a)) * r; } return Face(fill, p); }
        /// <summary>A drum around `up`, from m, h high.</summary>
        public Draft Drum(Vector3 m, Vector3 up, Vector3 x, float r0, float r1, float h, int top = TOP, int side = SIDE, int col = WHITE, float w = 2, int posts = 0)
        {
            var y = Vector3.Cross(up, x); const int N = 20; Vector3 P(int i, float r, float k) { float a = i * Mathf.PI * 2 / N; return m + up * k + (x * Mathf.Cos(a) + y * Mathf.Sin(a)) * r; } for (int i = 0; i < N; i++) Face(side, P(i, r0, 0), P(i + 1, r0, 0), P(i + 1, r1, h), P(i, r1, h));
            Disc(m + up * h, x, y, r1, top); Disc(m, x, y, r0, top); Arc(m, x, y, r0, 0, 360, col, w); Arc(m + up * h, x, y, r1, 0, 360, col, w); for (int i = 0; i < posts; i++) { int k = i * N / posts; Line(P(k, r0, 0), P(k, r1, h), col, w * .7f); } return this;
        }
        public Mesh Done(Mesh m = null) { m ??= new Mesh(); m.Clear(); m.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32; m.SetVertices(v); m.SetNormals(n); m.SetColors(c); m.SetUVs(0, uv); m.SetTriangles(tri, 0); m.bounds = new Bounds(Vector3.zero, Vector3.one * 99999); return m; }
    }
}
