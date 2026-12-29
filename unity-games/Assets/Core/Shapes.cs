using System.Collections.Generic;
using UnityEngine;

namespace Sap
{
    public static class Shapes
    {
        /// <summary>A round grid of points, all triangles about the same size.</summary>
        public static void Ico(int level, out Vector3[] v, out int[] t)
        {
            float g = (1 + Mathf.Sqrt(5)) / 2; var p = new List<Vector3> { new(-1, g, 0), new(1, g, 0), new(-1, -g, 0), new(1, -g, 0), new(0, -1, g), new(0, 1, g), new(0, -1, -g), new(0, 1, -g), new(g, 0, -1), new(g, 0, 1), new(-g, 0, -1), new(-g, 0, 1) }; for (int i = 0; i < 12; i++) p[i] = p[i].normalized;
            var f = new List<int> { 0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1 };
            for (int l = 0; l < level; l++)
            {
                var mid = new Dictionary<long, int>(); int M(int a, int b) { long k = a < b ? ((long)a << 32) | (uint)b : ((long)b << 32) | (uint)a; if (mid.TryGetValue(k, out int i)) return i; p.Add(((p[a] + p[b]) / 2).normalized); return mid[k] = p.Count - 1; }
                var n = new List<int>(f.Count * 4); for (int i = 0; i < f.Count; i += 3) { int a = f[i], b = f[i + 1], c = f[i + 2], x = M(a, b), y = M(b, c), z = M(c, a); n.AddRange(new[] { a, x, z, b, y, x, c, z, y, x, y, z }); } f = n;
            }
            v = p.ToArray(); t = f.ToArray();
        }
        /// <summary>Unity's own cube, 1 wide, and its rod, 1 wide and 2 high, without the collider that CreatePrimitive wants and a web build has not got.</summary>
        public static Mesh Cube()
        {
            var v = new Vector3[24]; var n = new Vector3[24]; var uv = new Vector2[24]; var t = new int[36]; Vector3[] f = { Vector3.up, Vector3.down, Vector3.left, Vector3.right, Vector3.forward, Vector3.back };
            for (int i = 0; i < 6; i++) { var a = i < 2 ? Vector3.right : Vector3.up; var b = Vector3.Cross(f[i], a); for (int k = 0; k < 4; k++) { float x = k is 1 or 2 ? .5f : -.5f, y = k >= 2 ? .5f : -.5f; v[i * 4 + k] = f[i] * .5f + a * x + b * y; n[i * 4 + k] = f[i]; uv[i * 4 + k] = new Vector2(x + .5f, y + .5f); } int o = i * 4, q = i * 6; t[q] = o; t[q + 1] = o + 1; t[q + 2] = o + 2; t[q + 3] = o; t[q + 4] = o + 2; t[q + 5] = o + 3; }
            var m = new Mesh { name = "cube", vertices = v, normals = n, uv = uv, triangles = t }; m.RecalculateBounds(); return m;
        }
        /// <summary>Unity's own ball, 1 wide, with its normals.</summary>
        public static Mesh Ball(int w = 24, int h = 16) { var m = Sphere(w, h); var n = m.vertices; var v = new Vector3[n.Length]; for (int i = 0; i < v.Length; i++) v[i] = n[i] * .5f; m.vertices = v; m.normals = n; m.uv = new Vector2[v.Length]; m.name = "ball"; return m; }
        public static Mesh Rod(int sides = 20)
        {
            var v = new System.Collections.Generic.List<Vector3>(); var n = new System.Collections.Generic.List<Vector3>(); var uv = new System.Collections.Generic.List<Vector2>(); var t = new System.Collections.Generic.List<int>();
            for (int i = 0; i <= sides; i++) { float a = i * Mathf.PI * 2 / sides; var d = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a)); for (int k = 0; k < 2; k++) { v.Add(d * .5f + Vector3.up * (k * 2 - 1)); n.Add(d); uv.Add(new Vector2(i / (float)sides, k)); } if (i == 0) continue; int o = i * 2; t.AddRange(new[] { o - 2, o - 1, o + 1, o - 2, o + 1, o }); }
            for (int k = 0; k < 2; k++) { int c = v.Count; float y = k * 2 - 1; v.Add(Vector3.up * y); n.Add(Vector3.up * y); uv.Add(Vector2.one * .5f); for (int i = 0; i <= sides; i++) { float a = i * Mathf.PI * 2 / sides; v.Add(new Vector3(Mathf.Cos(a) * .5f, y, Mathf.Sin(a) * .5f)); n.Add(Vector3.up * y); uv.Add(Vector2.one * .5f); if (i > 0) t.AddRange(k == 1 ? new[] { c, c + i + 1, c + i } : new[] { c, c + i, c + i + 1 }); } }
            var m = new Mesh { name = "rod" }; m.SetVertices(v); m.SetNormals(n); m.SetUVs(0, uv); m.SetTriangles(t, 0); m.RecalculateBounds(); return m;
        }
        public static Mesh Sphere(int w, int h)
        {
            var v = new List<Vector3>(); var t = new List<int>(); for (int y = 0; y <= h; y++) for (int x = 0; x <= w; x++) { float a = x * Mathf.PI * 2 / w, b = y * Mathf.PI / h; v.Add(new Vector3(Mathf.Cos(a) * Mathf.Sin(b), Mathf.Cos(b), Mathf.Sin(a) * Mathf.Sin(b))); }
            for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { int o = y * (w + 1) + x; t.AddRange(new[] { o, o + 1, o + w + 1, o + 1, o + w + 2, o + w + 1 }); } var m = new Mesh { name = "sphere" }; m.SetVertices(v); m.SetTriangles(t, 0); m.bounds = new Bounds(Vector3.zero, Vector3.one * 9999); return m;
        }
    }
}
