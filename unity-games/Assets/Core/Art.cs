using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Sap
{
    /// <summary>What a game's build carries: its baked meshes by name, the shared materials and the letters.</summary>
    public sealed class Art : ScriptableObject
    {
        [Serializable] public struct Named { public string name; public Mesh mesh; }
        public Named[] items;
        public Material clay, glow, text, sky, extra;
        public Texture2D font;
        public Glyph[] glyphs;
        public VolumeProfile volume;
        [Serializable] public struct Glyph { public int c; public Vector4 uv; public Vector4 box; public float adv; }

        Dictionary<string, Mesh> map;
        public Mesh this[string n]
        {
            get
            {
                if (map == null) { map = new Dictionary<string, Mesh>(); foreach (var i in items) map[i.name] = i.mesh; }
                if (!map.TryGetValue(n, out var m)) throw new Exception("no mesh " + n);
                return m;
            }
        }
    }
}
