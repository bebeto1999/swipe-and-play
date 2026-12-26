using System.Collections.Generic;
using System.Globalization;
using UnityEngine;

namespace Sap
{
    /// <summary>Cuts shapes out of card: flat outlines given some thickness, one glued on top of the other. Front towards -z.</summary>
    public sealed class Paper
    {
        public const float DOTS = .2f, SPOTS = .4f, STRIPES = .6f, EDGE = .8f, PLAIN = 1; const float THICK = .07f; static readonly Color CUT = new(.99f, .96f, .89f, EDGE);
        readonly List<Vector3> v = new(), n = new(); readonly List<Color> c = new(); readonly List<int> t = new(); public float z;
        /// <summary>One sheet: its outline as "x,y x,y …", its colour, how it is printed. Each sheet lies `lift` in front of the one before it.</summary>
        public Paper Cut(string colour, string pts, float print = PLAIN, float lift = .13f, bool mirror = false) { var l = new List<Vector2>(); foreach (var s in pts.Split(' ', System.StringSplitOptions.RemoveEmptyEntries)) { int k = s.IndexOf(','); float x = float.Parse(s[..k], CultureInfo.InvariantCulture); l.Add(new Vector2(mirror ? -x : x, float.Parse(s[(k + 1)..], CultureInfo.InvariantCulture))); } return Cut(Gfx.Hex(colour), l, print, lift); }
        public Paper Oval(string colour, float x, float y, float rx, float ry, float print = PLAIN, float lift = .13f, int sides = 18, float rot = 0) { var l = new List<Vector2>(); float cs = Mathf.Cos(rot * Mathf.Deg2Rad), sn = Mathf.Sin(rot * Mathf.Deg2Rad); for (int i = 0; i < sides; i++) { float a = i * 6.2831853f / sides, u = Mathf.Cos(a) * rx, w = Mathf.Sin(a) * ry; l.Add(new Vector2(x + u * cs - w * sn, y + u * sn + w * cs)); } return Cut(Gfx.Hex(colour), l, print, lift); }
        public Paper Cut(Color col, List<Vector2> p, float print = PLAIN, float lift = .13f)
        {
            z -= lift; float area = 0; for (int i = 0; i < p.Count; i++) { var a = p[i]; var b = p[(i + 1) % p.Count]; area += a.x * b.y - b.x * a.y; } if (area < 0) p.Reverse(); col.a = print; int o = v.Count; foreach (var q in p) { v.Add(new Vector3(q.x, q.y, z - THICK)); n.Add(Vector3.back); c.Add(col); }
            // cutting off ears
            var left = new List<int>(); for (int i = 0; i < p.Count; i++) left.Add(i); int guard = 0; while (left.Count > 2 && guard++ < 5000) { bool cut = false; for (int i = 0; i < left.Count; i++) { int ia = left[(i + left.Count - 1) % left.Count], ib = left[i], ic = left[(i + 1) % left.Count]; Vector2 a = p[ia], b = p[ib], d = p[ic]; if (Cross(b - a, d - b) <= 1e-7f) continue; bool clear = true; foreach (int k in left) { if (k == ia || k == ib || k == ic) continue; var q = p[k]; if (Cross(b - a, q - a) >= 0 && Cross(d - b, q - b) >= 0 && Cross(a - d, q - d) >= 0) { clear = false; break; } } if (!clear) continue; t.Add(o + ia); t.Add(o + ic); t.Add(o + ib); left.RemoveAt(i); cut = true; break; } if (!cut) left.RemoveAt(0); }
            for (int i = 0; i < p.Count; i++) { Vector2 a = p[i], b = p[(i + 1) % p.Count], d = (b - a).normalized; var m = new Vector3(d.y, -d.x, 0); int s = v.Count; v.Add(new Vector3(a.x, a.y, z - THICK)); v.Add(new Vector3(b.x, b.y, z - THICK)); v.Add(new Vector3(b.x, b.y, z)); v.Add(new Vector3(a.x, a.y, z)); for (int k = 0; k < 4; k++) { n.Add(m); c.Add(CUT); } t.Add(s); t.Add(s + 1); t.Add(s + 2); t.Add(s); t.Add(s + 2); t.Add(s + 3); }
            return this;
        }
        static float Cross(Vector2 a, Vector2 b) => a.x * b.y - a.y * b.x;
        public Mesh Glue(string name) { var m = new Mesh { name = name, indexFormat = UnityEngine.Rendering.IndexFormat.UInt32 }; m.SetVertices(v); m.SetNormals(n); m.SetColors(c); m.SetTriangles(t, 0); m.RecalculateBounds(); m.UploadMeshData(true); return m; }
    }
}
