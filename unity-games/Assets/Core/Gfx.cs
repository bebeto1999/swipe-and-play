using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Sap
{
    /// <summary>Immediate drawing: a game says each frame what it wants to see, equal meshes go out together as instances.</summary>
    public static class Gfx
    {
        sealed class Batch
        {
            public Mesh mesh; public Material mat; public bool cast; public int n;
            public Matrix4x4[] m = new Matrix4x4[16]; public Vector4[] tint = new Vector4[16], fx = new Vector4[16];
        }
        const int MAX = 250;
        static readonly Dictionary<(Mesh, Material, bool), Batch> map = new Dictionary<(Mesh, Material, bool), Batch>();
        static readonly List<Batch> list = new List<Batch>();
        static MaterialPropertyBlock mpb, onePb;
        static readonly Vector4[] tintBuf = new Vector4[MAX], fxBuf = new Vector4[MAX];
        static readonly Matrix4x4[] mBuf = new Matrix4x4[MAX];
        static readonly int Tint = Shader.PropertyToID("_Tint"), FxId = Shader.PropertyToID("_Fx");
        public static Art art; public static Camera cam;
        static readonly Bounds huge = new Bounds(Vector3.zero, Vector3.one * 4000);
        public static Light sun;

        public static void Init(Art a, Camera c)
        {
            art = a; cam = c; map.Clear(); list.Clear(); mpb = new MaterialPropertyBlock();
        }

        public static void Begin() { foreach (var b in list) b.n = 0; }

        public static void Mesh(Mesh mesh, in Matrix4x4 m, Color tint, Vector4 fx = default, Material mat = null, bool cast = true)
        {
            mat = mat ? mat : art.clay;
            if (!map.TryGetValue((mesh, mat, cast), out var b)) { b = new Batch { mesh = mesh, mat = mat, cast = cast }; map[(mesh, mat, cast)] = b; list.Add(b); }
            if (b.n == b.m.Length) { System.Array.Resize(ref b.m, b.n * 2); System.Array.Resize(ref b.tint, b.n * 2); System.Array.Resize(ref b.fx, b.n * 2); }
            b.m[b.n] = m; b.tint[b.n] = tint; b.fx[b.n++] = fx;
        }
        public static void Mesh(string name, Vector3 p, Quaternion r, Vector3 s, Color tint, Vector4 fx = default, bool cast = true) => Mesh(art[name], Matrix4x4.TRS(p, r, s), tint, fx, null, cast);
        public static void Mesh(string name, Vector3 p, Quaternion r, float s) => Mesh(art[name], Matrix4x4.TRS(p, r, new Vector3(s, s, s)), Color.white);

        /// <summary>A mesh made at run time (a snake's body, a slide), drawn once with its own material.</summary>
        public static void One(Mesh mesh, in Matrix4x4 m, Material mat, bool cast = true, bool receive = true, Color? tint = null, Vector4 fx = default)
        {
#if UNITY_EDITOR
            if (Hud.drawn != null) return;
#endif

            onePb ??= new MaterialPropertyBlock(); onePb.SetVector(Tint, tint ?? Color.white); onePb.SetVector(FxId, fx);
            var rp = new RenderParams(mat) { matProps = onePb, worldBounds = huge, shadowCastingMode = cast ? ShadowCastingMode.On : ShadowCastingMode.Off, receiveShadows = receive };
            Graphics.RenderMesh(rp, mesh, 0, m);
        }

        public static void Flush()
        {
            foreach (var b in list)
            {
                for (int at = 0; at < b.n; at += MAX)
                {
                    int n = Mathf.Min(MAX, b.n - at);
                    System.Array.Copy(b.m, at, mBuf, 0, n); System.Array.Copy(b.tint, at, tintBuf, 0, n); System.Array.Copy(b.fx, at, fxBuf, 0, n);
                    mpb.SetVectorArray(Tint, tintBuf); mpb.SetVectorArray(FxId, fxBuf);
                    var rp = new RenderParams(b.mat) { matProps = mpb, worldBounds = huge, shadowCastingMode = b.cast ? ShadowCastingMode.On : ShadowCastingMode.Off, receiveShadows = true };
                    Graphics.RenderMeshInstanced(rp, b.mesh, 0, mBuf, n);
                }
            }
        }

        /// <summary>The light of a world: sky, ground and rim colours, fog, and where the sun stands.</summary>
        public static void World(Color sky, Color ground, Color rim, Color shadow, Color fogNear, Color fogFar, float fogStart, float fogEnd)
        {
            Shader.SetGlobalColor("_SkyCol", sky.linear); Shader.SetGlobalColor("_GroundCol", ground.linear);
            Shader.SetGlobalColor("_RimCol", rim.linear); Shader.SetGlobalColor("_ShadowCol", shadow.linear);
            Shader.SetGlobalColor("_FogA", fogNear.linear); Shader.SetGlobalColor("_FogB", fogFar.linear);
            Shader.SetGlobalVector("_FogP", new Vector4(fogStart, 1f / Mathf.Max(0.01f, fogEnd - fogStart), 0, 0));
        }
        public static void Lamp(Vector3 at, float radius, Color c, float power) { Shader.SetGlobalVector("_Lamp", new Vector4(at.x, at.y, at.z, 1 / radius)); Shader.SetGlobalColor("_LampCol", c.linear * power); }
        public static void Sun(Vector3 dir, Color c, float power, float shadowStrength = 1)
        {
            if (!sun) sun = Object.FindAnyObjectByType<Light>();
            sun.transform.rotation = Quaternion.LookRotation(dir); sun.color = c; sun.intensity = power; sun.shadowStrength = shadowStrength;
        }
        public static Color Hex(string h) { ColorUtility.TryParseHtmlString(h[0] == '#' ? h : "#" + h, out var c); return c; }
        public static Color A(this Color c, float a) => new Color(c.r, c.g, c.b, a);
        public static Color Mul(this Color c, float k) => new Color(c.r * k, c.g * k, c.b * k, c.a);
    }

    /// <summary>A tube that follows a path, rebuilt every frame: the snake, the pup's body.</summary>
    public sealed class Tube
    {
        public readonly Mesh mesh = new Mesh();
        readonly int sides; Vector3[] v, n; Color[] c; Vector2[] uv; int[] tri; int cap;
        public Tube(int sides, int maxRings) { this.sides = sides; mesh.MarkDynamic(); Grow(maxRings); }
        void Grow(int rings)
        {
            cap = rings; int s1 = sides + 1;
            v = new Vector3[rings * s1]; n = new Vector3[rings * s1]; c = new Color[rings * s1]; uv = new Vector2[rings * s1]; tri = new int[(rings - 1) * sides * 6];
            int k = 0;
            for (int r = 0; r < rings - 1; r++) for (int i = 0; i < sides; i++)
            {
                int a = r * s1 + i, b = a + s1;
                tri[k++] = a; tri[k++] = a + 1; tri[k++] = b; tri[k++] = a + 1; tri[k++] = b + 1; tri[k++] = b;
            }
            mesh.Clear(); mesh.indexFormat = IndexFormat.UInt32;
            mesh.vertices = v; mesh.normals = n; mesh.colors = c; mesh.uv = uv; mesh.triangles = tri; mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 4000);
        }
        int rings;
        public void Begin(int need) { if (need > cap) Grow(need * 3 / 2); rings = 0; }
        public delegate Color Paint(float u);
        /// <summary>One ring; slope is how the radius changes along the path (for the normals).</summary>
        public void Ring(Vector3 p, Vector3 fwd, Vector3 up, float rx, float ry, float slope, Color col, float gloss = .5f, float glow = 0, Paint paint = null)
        {
            var right = Vector3.Cross(up, fwd).normalized; int o = rings++ * (sides + 1);
            for (int i = 0; i <= sides; i++)
            {
                float a = i * Mathf.PI * 2 / sides, ca = Mathf.Cos(a), sa = Mathf.Sin(a);
                v[o + i] = p + right * (ca * rx) + up * (sa * ry);
                n[o + i] = (right * (ca * ry) + up * (sa * rx) - fwd * (slope * rx)).normalized;
                c[o + i] = paint != null ? paint((float)i / sides) : col; uv[o + i] = new Vector2(gloss, glow / 4);
            }
        }
        public void End()
        {
            if (rings > 0) for (int i = rings * (sides + 1); i < v.Length; i++) { v[i] = v[rings * (sides + 1) - 1]; }
            mesh.SetVertices(v); mesh.SetNormals(n); mesh.SetColors(c); mesh.SetUVs(0, uv);
        }
    }

    /// <summary>
    /// Watches the frame rate and gives up the costly things step by step on a slow phone. A step that does not make the frames
    /// clearly faster is taken back and nothing more is given up: then the picture is not what holds the phone back. A steady 30
    /// frames a second is a phone saving its battery, not a slow one.
    /// </summary>
    public static class Quality
    {
        public static int level; static float wait = 2, sum, before; static int count, steady; static bool trying, settled; static float scale = -1, far; static int msaa;
        public static void Reset() { level = 0; wait = 2; sum = before = 0; count = steady = 0; trying = settled = false; }
        public static System.Action<int> onDrop;
        public static void Watch(float dt)
        {
            if (dt > 0.2f) return;
            if (wait > 0) { wait -= dt; return; }
            sum += dt; count++; if (Mathf.Abs(dt - 1 / 30f) < .004f) steady++;
            if (sum < 2) return;
            float mean = sum / count; bool held = steady > count * .8f; sum = 0; count = steady = 0;
            if (trying)
            {
                trying = false; if (mean > before * .93f) { level--; settled = true; Apply(); return; }
            }
            if (settled || held || level >= 3 || mean < 1 / 42f) return;
            before = mean; trying = true; wait = .5f; level++; Apply();
        }
        public static void Apply()
        {
            var a = GraphicsSettings.currentRenderPipeline as UnityEngine.Rendering.Universal.UniversalRenderPipelineAsset;
            if (!a) return;
            if (scale < 0) { scale = a.renderScale; far = a.shadowDistance; msaa = a.msaaSampleCount; }
            a.renderScale = level <= 0 ? scale : level == 1 ? 0.8f : level == 2 ? 0.66f : 0.55f; a.msaaSampleCount = level >= 2 ? 1 : msaa; a.shadowDistance = level >= 3 ? 0 : far;
            onDrop?.Invoke(level);
        }
    }
}
