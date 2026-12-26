using System;
using System.Collections.Generic;
using System.Globalization;
using System.Threading.Tasks;
using UnityEngine;

namespace Sap
{
    /// <summary>
    /// Letters drawn by our own hand: every letter is a path, and a game's pen (weight, thin strokes, width, slant, serifs, shaky hand) makes its own lettering of it. No font file, no licence.
    /// A game asks for it with `public static Pen Letters() => new Pen { ... }` in its art class.
    /// </summary>
    public sealed class Pen
    {
        public float weight = .14f, thin = 1, nib = 0, wide = 1, slant = 0, gap = .2f, shaky = 0, serif = 0; public bool square; public string only; public Dictionary<char, string> more = new();
        /// <summary>"width|path;path": points are x,y with the capitals 1 high; @x,y,rx,ry,from,to is an arc in degrees.</summary>
        static readonly Dictionary<char, string> All = new()
        {
            ['A'] = ".66|0,0 .33,1 .66,0;.115,.34 .545,.34", ['B'] = ".56|.28,.52 0,.52 0,1 .28,1 @.28,.76,.24,.24,90,-90 @.28,.26,.28,.26,90,-90 0,0 0,.52", ['C'] = ".6|@.36,.5,.36,.5,48,312", ['D'] = ".62|0,0 0,1 .24,1 @.24,.5,.38,.5,90,-90 0,0", ['E'] = ".5|.5,1 0,1 0,0 .5,0;0,.52 .42,.52",
            ['F'] = ".48|.48,1 0,1 0,0;0,.52 .4,.52", ['G'] = ".66|@.36,.5,.36,.5,48,345 .69,.48 .42,.48", ['H'] = ".6|0,0 0,1;.6,0 .6,1;0,.52 .6,.52", ['I'] = "0|0,0 0,1", ['J'] = ".42|.42,1 .42,.24 @.21,.24,.21,.24,0,-170", ['K'] = ".56|0,0 0,1;.54,1 0,.42;.17,.58 .56,0", ['L'] = ".46|0,1 0,0 .46,0",
            ['M'] = ".76|0,0 0,1 .38,.28 .76,1 .76,0", ['N'] = ".62|0,0 0,1 .62,0 .62,1", ['O'] = ".72|@.36,.5,.36,.5,90,450", ['P'] = ".55|0,0 0,1 .28,1 @.28,.74,.27,.26,90,-90 0,.48", ['Q'] = ".72|@.36,.5,.36,.5,90,450;.44,.26 .72,-.05", ['R'] = ".57|0,0 0,1 .28,1 @.28,.74,.27,.26,90,-90 0,.48;.27,.48 .57,0",
            ['S'] = ".55|@.28,.75,.25,.25,35,270 @.27,.25,.28,.25,90,-145", ['T'] = ".6|0,1 .6,1;.3,1 .3,0", ['U'] = ".6|0,1 0,.3 @.3,.3,.3,.3,180,360 .6,1", ['V'] = ".64|0,1 .32,0 .64,1", ['W'] = ".92|0,1 .23,0 .46,.78 .69,0 .92,1", ['X'] = ".58|0,0 .58,1;0,1 .58,0", ['Y'] = ".6|0,1 .3,.48 .6,1;.3,.48 .3,0", ['Z'] = ".56|0,1 .56,1 0,0 .56,0",
            ['0'] = ".58|@.29,.5,.29,.5,90,450", ['1'] = ".24|0,.76 .24,1 .24,0", ['2'] = ".54|@.27,.73,.26,.27,165,-32 0,0 .54,0", ['3'] = ".54|@.26,.75,.24,.25,150,-90 @.26,.25,.28,.25,90,-150", ['4'] = ".58|.42,0 .42,1 0,.3 .58,.3", ['5'] = ".53|.48,1 .07,1 .03,.55 @.25,.31,.28,.31,125,-150", ['6'] = ".54|.43,1 @.27,.3,.27,.3,150,-210", ['7'] = ".52|0,1 .52,1 .16,0",
            ['8'] = ".54|@.27,.75,.23,.25,-90,270;@.27,.26,.27,.26,90,450", ['9'] = ".54|.11,0 @.27,.7,.27,.3,-30,330", ['+'] = ".44|.22,.27 .22,.73;0,.5 .44,.5", ['-'] = ".34|0,.5 .34,.5", ['!'] = "0|0,1 0,.32;0,.02 0,0", ['?'] = ".46|@.23,.77,.23,.23,170,-60 .23,.42 .23,.32;.23,.02 .23,0", ['.'] = "0|0,.02 0,0", [','] = ".05|.05,.04 0,-.16", [':'] = "0|0,.18 0,.16;0,.68 0,.66",
            ['\''] = "0|0,1 0,.8", ['/'] = ".4|0,-.05 .4,1.05", ['%'] = ".64|.06,0 .58,1;@.12,.82,.12,.15,0,360;@.52,.18,.12,.15,0,360", ['×'] = ".42|0,.27 .42,.69;0,.69 .42,.27", ['→'] = ".72|0,.5 .72,.5;.46,.76 .72,.5 .46,.24", ['°'] = ".24|@.12,.86,.12,.13,0,360", ['='] = ".42|0,.36 .42,.36;0,.64 .42,.64"
        };
        struct Seg { public Vector2 a, b; public float r; }
        List<Seg> Path(string s, out float w)
        {
            var bar = s.Split('|'); float N(string t) => float.Parse(t, CultureInfo.InvariantCulture); w = N(bar[0]) * wide; var o = new List<Seg>(); Vector2 Put(float x, float y) => new(x * wide + y * slant + shaky * Mathf.Sin(x * 17 + y * 9), y + shaky * Mathf.Sin(x * 11 + y * 23 + 2));
            foreach (var part in bar[1].Split(';'))
            {
                var p = new List<Vector2>(); bool sharpA = true, sharpB = true; var words = part.Split(' '); for (int k = 0; k < words.Length; k++) { var word = words[k]; if (word[0] != '@') { var q = word.Split(','); p.Add(Put(N(q[0]), N(q[1]))); continue; } if (k == 0) sharpA = false; if (k == words.Length - 1) sharpB = false; var c = word[1..].Split(','); float a0 = N(c[4]), a1 = N(c[5]); int n = Mathf.Max(3, Mathf.CeilToInt(Mathf.Abs(a1 - a0) / 15)); for (int i = 0; i <= n; i++) { float a = Mathf.Lerp(a0, a1, i / (float)n) * Mathf.Deg2Rad; p.Add(Put(N(c[0]) + N(c[2]) * Mathf.Cos(a), N(c[1]) + N(c[3]) * Mathf.Sin(a))); } }
                for (int i = 0; i + 1 < p.Count; i++) { var d = p[i + 1] - p[i]; float turn = Mathf.Abs(Mathf.Sin(Mathf.Atan2(d.y, d.x) - nib * Mathf.Deg2Rad)); o.Add(new Seg { a = p[i], b = p[i + 1], r = weight / 2 * Mathf.Lerp(thin, 1, turn) }); }
                if (serif > 0 && p.Count > 1) { void Foot(Vector2 at, Vector2 from) { var d = at - from; if (Mathf.Abs(d.y) < Mathf.Abs(d.x) * .8f || at.y > .02f && at.y < .98f) return; o.Add(new Seg { a = at - Vector2.right * serif, b = at + Vector2.right * serif, r = weight / 2 * Mathf.Min(thin, .5f) }); } if (sharpA) Foot(p[0], p[1]); if (sharpB) Foot(p[^1], p[^2]); }
            }
            return o;
        }
        public Texture2D Sheet(out Art.Glyph[] glyphs)
        {
            const int PER = 32, SP = 6, W = 512, H = 512; var list = new List<Art.Glyph>(); var raw = new byte[W * H]; int cx = 1, cy = 1, row = 0; var all = new Dictionary<char, string>(All); foreach (var m in more) all[m.Key] = m.Value;
            foreach (var kv in all)
            {
                if (only != null && only.IndexOf(kv.Key) < 0 && !more.ContainsKey(kv.Key)) continue; var segs = Path(kv.Value, out float w); float x0 = 9, x1 = -9, y0 = 9, y1 = -9; foreach (var s in segs) { x0 = Mathf.Min(x0, Mathf.Min(s.a.x, s.b.x) - s.r); x1 = Mathf.Max(x1, Mathf.Max(s.a.x, s.b.x) + s.r); y0 = Mathf.Min(y0, Mathf.Min(s.a.y, s.b.y) - s.r); y1 = Mathf.Max(y1, Mathf.Max(s.a.y, s.b.y) + s.r); }
                int ow = Mathf.CeilToInt((x1 - x0) * PER) + 2 * SP, oh = Mathf.CeilToInt((y1 - y0) * PER) + 2 * SP; if (cx + ow + 1 > W) { cx = 1; cy += row + 1; row = 0; } if (cy + oh + 1 > H) throw new Exception("letter sheet is full"); row = Mathf.Max(row, oh); int ox = cx, oy = cy; float bx = x0 - SP / (float)PER, by = y0 - SP / (float)PER;
                Parallel.For(0, oh, y => { for (int x = 0; x < ow; x++) { var p = new Vector2(bx + (x + .5f) / PER, by + (y + .5f) / PER); float d = 9; foreach (var s in segs) d = Mathf.Min(d, Far(p, s)); raw[(oy + y) * W + ox + x] = (byte)Mathf.Clamp(Mathf.RoundToInt((.5f - d * 2.96f) * 255), 0, 255); } });
                list.Add(new Art.Glyph { c = kv.Key, uv = new Vector4(ox / (float)W, oy / (float)H, (ox + ow) / (float)W, (oy + oh) / (float)H), box = new Vector4(bx + gap / 2 + weight / 2, by - .5f, ow / (float)PER, oh / (float)PER), adv = w + gap + weight }); cx += ow + 1;
            }
            list.Add(new Art.Glyph { c = ' ', adv = .42f * wide }); glyphs = list.ToArray(); var t = new Texture2D(W, H, TextureFormat.R8, false, true) { name = "letters", filterMode = FilterMode.Bilinear, wrapMode = TextureWrapMode.Clamp }; t.LoadRawTextureData(raw); t.Apply(false, false); return t;
        }
        float Far(Vector2 p, in Seg s)
        {
            var d = s.b - s.a; float l = d.magnitude; if (l < 1e-5f) return (p - s.a).magnitude - s.r; d /= l; var q = p - s.a; if (!square) return (q - d * Mathf.Clamp(Vector2.Dot(q, d), 0, l)).magnitude - s.r;
            float x = Mathf.Abs(Vector2.Dot(q, d) - l / 2) - l / 2 - s.r * .98f, y = Mathf.Abs(d.x * q.y - d.y * q.x) - s.r; return Mathf.Min(Mathf.Max(x, y), 0) + new Vector2(Mathf.Max(x, 0), Mathf.Max(y, 0)).magnitude;
        }
    }
}
