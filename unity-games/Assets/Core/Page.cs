using UnityEngine;

namespace Sap
{
    /// <summary>For games that are a flat picture: quads in the Hud's own measure (412 wide, y down from the top), drawn by the game's shader. Fx carries the size in pixels (x, y), what it is (z) and one number (w).</summary>
    public static class Page
    {
        public const float PX = .02f; static Mesh quad;
        public static Mesh Quad { get { if (quad) return quad; var w = Color.white; quad = new Mesh { name = "quad", vertices = new Vector3[] { new(-.5f, -.5f), new(.5f, -.5f), new(.5f, .5f), new(-.5f, .5f) }, normals = new[] { Vector3.back, Vector3.back, Vector3.back, Vector3.back }, colors = new[] { w, w, w, w }, triangles = new[] { 0, 2, 1, 0, 3, 2 } }; quad.SetUVs(0, new Vector4[4]); quad.RecalculateBounds(); return quad; } }
        /// <summary>The camera so far away that one unit of the Hud is PX of the world at depth 0, on wide screens too.</summary>
        public static void Eye() { float unit = 2 * Mathf.Tan(15 * Mathf.Deg2Rad) / 412 / Mathf.Min(1, .72f * Hud.H / 412); Rig.hfov = 30; Rig.pos = new Vector3(0, 0, -PX / unit); Rig.rot = Quaternion.identity; }
        public static Material Mat(int queue, string word = null) { var m = new Material(Gfx.art.extra) { renderQueue = queue }; if (word != null) m.EnableKeyword(word); return m; }
        public static Vector3 W(float x, float y) => new((x - 206) * PX, (Hud.H / 2 - y) * PX, 0); public static Vector3 W(Vector2 p) => W(p.x, p.y);
        /// <summary>sx and sy squeeze the thing without changing what it draws: a flip, a pop.</summary>
        public static void Put(Material m, float x, float y, float w, float h, Color c, float kind = 0, float a = 0, float turn = 0, float sx = 1, float sy = 1) => Gfx.Mesh(Quad, Matrix4x4.TRS(W(x, y), Quaternion.Euler(0, 0, turn), new Vector3(w * PX * sx, h * PX * sy, 1)), c, new Vector4(w, h, kind, a), m, false);
        /// <summary>The whole glass and what is beside it.</summary>
        public static void Ground(Material m, Color c, float a = 0) => Put(m, 206, Hud.H / 2, 1400, Mathf.Max(1400, Hud.H + 200), c, 0, a);
        /// <summary>Letters squeezed to a width: k is how wide they are for their height.</summary>
        public static void Word(string s, float x, float y, float size, Color c, Color edge, float k = 1, float sx = 1, float sy = 1, float turn = 0)
        {
#if UNITY_EDITOR
            if (Hud.drawn != null) { float w = Hud.Width(s, size) * k * sx; Hud.drawn.Add((s, new Rect(x - w / 2, y - size * .36f * sy, w, size * .72f * sy), c.a)); return; }
#endif
            var q = Quaternion.Euler(0, 0, turn); Hud.On(s, W(x, y), q * new Vector3(k * sx, 0, 0), q * new Vector3(0, sy, 0), size * PX, c, edge);
        }
    }
}
