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
        public static Mesh Sphere(int w, int h)
        {
            var v = new List<Vector3>(); var t = new List<int>(); for (int y = 0; y <= h; y++) for (int x = 0; x <= w; x++) { float a = x * Mathf.PI * 2 / w, b = y * Mathf.PI / h; v.Add(new Vector3(Mathf.Cos(a) * Mathf.Sin(b), Mathf.Cos(b), Mathf.Sin(a) * Mathf.Sin(b))); }
            for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { int o = y * (w + 1) + x; t.AddRange(new[] { o, o + 1, o + w + 1, o + 1, o + w + 2, o + w + 1 }); } var m = new Mesh { name = "sphere" }; m.SetVertices(v); m.SetTriangles(t, 0); m.bounds = new Bounds(Vector3.zero, Vector3.one * 9999); return m;
        }
    }
}
