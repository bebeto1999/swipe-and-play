// Spices on a slate in low sunlight, close enough to see every wrinkle. All drawn from distances and small heights: no models, no pictures.
// _Fx.z: 1 table, slate, troughs and rails; 2 a grain (x kind, y its own number, w how high it still is); 3 a grain's long shadow (x length); 4 the brush (x, y its lean); 5 the plate with the pattern; 6 a soft round shadow; 7 the mortar; 8 the plate under the picture of a side (x kind, y how much it shines, w its length to its width); 9 the shape of a grain in one colour.
Shader "Sap/SpiceSpill"
{
    Properties { [HideInInspector] _Src("Src", Float) = 1 [HideInInspector] _Dst("Dst", Float) = 0 [HideInInspector] _Zw("Zw", Float) = 1 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _SpSide; /* kind of the trough left, right, top, bottom; -1 a rail */ float4 _SpAt; /* half the slate, seconds, 0 */ float4 _SpGlow; /* how much each side shines */ float4 _SpRing[7]; /* two kinds, how much of it lies there, 1 if it was clean */
    static const float3 L = normalize(float3(-.70, .55, .42)); static const float3 SUN = float3(5.2, 3.35, 1.75), AIR = float3(.30, .38, .54); static const float DEEP = .95;
    /// The sun through a window with bars, and a branch that moves before it.
    float Sunlight(float2 p)
    {
        float t = _SpAt.z; float2 q = float2(dot(p, float2(.74, .67)), dot(p, float2(-.67, .74))); float bar = abs(frac(q.x / 3.4 + .22) - .5) * 3.4; float cross_ = abs(frac(q.y / 6.2 + .40) - .5) * 6.2;
        float s = smoothstep(.02, .36, bar) * smoothstep(.02, .36, cross_); float leaf = Noise3(float3(q * .85 + float2(t * .10, sin(t * .5) * .16), 3)); s *= lerp(.60, 1, smoothstep(.34, .58, leaf)); return lerp(.26, 1, s);
    }
    float3 Lit(float3 al, float3 n, float s, float gloss, float hard) { float d = saturate(dot(n, L)); float3 h = normalize(L + float3(0, 0, 1)); return al * (AIR * (.55 + .45 * n.z) + SUN * d * s + float3(.20, .13, .08) * saturate(-dot(n.xy, L.xy)) * s) + SUN * gloss * pow(saturate(dot(n, h)), hard) * s; }
    float3 Powder(int k) { return k == 0 ? float3(.150, .098, .070) : k == 1 ? float3(.80, .74, .60) : k == 2 ? float3(.40, .135, .045) : float3(.86, .20, .018); }
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Off Blend [_Src] [_Dst] ZWrite [_Zw]
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling forcemaxcount:125 nolightprobe nolightmap
            struct V { float4 cs : SV_POSITION; float2 ws : TEXCOORD0; float2 os : TEXCOORD1; half4 t : COLOR; float4 f : TEXCOORD2; float2 ax : TEXCOORD3; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 w = TransformObjectToWorld(i.pos); o.ws = w.xy; o.os = i.pos.xy * 2; o.cs = TransformWorldToHClip(w); o.t = half4(Lin(t.rgb), t.a); float2 a = TransformObjectToWorldDir(float3(1, 0, 0)).xy; o.ax = a / max(length(a), 1e-5); return o; }
            float2 World(float2 n, float2 ax) { return float2(n.x * ax.x - n.y * ax.y, n.x * ax.y + n.y * ax.x); }

            // ---- what lies still
            float Cleft(float2 p) { float h = Noise3(float3(p * float2(.42, .60), 1)) + .42 * Noise3(float3(p * 1.5, 7)); float s = h * 2.3 + .10 * Noise3(float3(p * 5.5, 3)), f = frac(s); return (floor(s) + smoothstep(.0, .10, f)) * .050 + .050 * h + .026 * Noise3(float3(p * float2(3.1, 8), 4)) + .020 * Noise3(float3(p * float2(15, 27), 9)); }
            float3 Slate(float2 p, float s) { const float e = .05; float a = Cleft(p), b = Cleft(p + float2(e, 0)), c = Cleft(p + float2(0, e)); float3 n = normalize(float3((a - b) / e * .62, (a - c) / e * .62, 1)); float v = Noise3(float3(p * .9, 12)); return Lit(lerp(float3(.052, .078, .112), float3(.088, .108, .132), v), n, s, .035, 14); }
            float3 Wood(float2 q, float3 n, float s, float3 a, float3 b) { float r = Noise3(float3(q.x * .55, q.y * 9, 2)) * .6 + Noise3(float3(q.x * 1.9, q.y * 34, 6)) * .4; return Lit(lerp(a, b, smoothstep(.25, .75, r)), n, s, .06, 22); }
            float3 Ground(float2 p)
            {
                float2 h = _SpAt.xy; float s = Sunlight(p); float2 outer = h; float4 k = _SpSide; float2 q = abs(p);
                // where the board ends on each side
                float right = p.x > 0 ? k.y : k.x, up = p.y > 0 ? k.z : k.w; float2 rim = float2(right > -.5 ? DEEP : .22, up > -.5 ? DEEP : .22); float2 over = q - h; float2 sg = float2(p.x > 0 ? 1 : -1, p.y > 0 ? 1 : -1);
                if (over.x > rim.x || over.y > rim.y)
                {   // the table, and the shadow the board throws on it
                    float2 b = h + rim + .02; float3 c = Wood(p.yx * float2(.5, .22) + 3, float3(0, 0, 1), s, float3(.030, .014, .008), float3(.075, .036, .018)); float2 m = p + L.xy * .55; float2 d2 = abs(m) - b; float d = length(max(d2, 0)); return c * lerp(.22, 1, smoothstep(.0, .75, d));
                }
                bool side = over.x > 0 && (over.y <= 0 || over.x / rim.x > over.y / rim.y), end = !side && over.y > 0; if (!side && !end)
                {
                    float3 c = Slate(p, s); float2 toSun = float2(-1, 1); float shade = min(p.x + h.x, h.y - p.y); shade = smoothstep(.02, .42, shade); // the rims towards the sun throw a shadow
                    return c * lerp(.42, 1, shade);
                }
                float v = side ? over.x : over.y, w = side ? rim.x : rim.y, u = side ? p.y : p.x; float2 o = side ? float2(sg.x, 0) : float2(0, sg.y); bool trough = (side ? right : up) > -.5;
                if (!trough) { float t = v / w * 2 - 1; float3 n = float3(o * t, sqrt(saturate(1 - t * t))); float3 c = Wood(float2(u, v), n, s, float3(.20, .088, .030), float3(.36, .18, .070)); return c; }
                // a carved trough: a lip, a round hollow, a lip
                float lip = .085, x = v < lip ? 0 : v > w - lip ? 1 : (v - lip) / (w - 2 * lip); float t = x * 2 - 1; bool hollow = v > lip && v < w - lip; float3 n = hollow ? normalize(float3(-o * t * 1.15, 1)) : normalize(float3(o * ((v < lip ? v : v - (w - lip)) / lip * 2 - 1) * .9, 1));
                float3 c = Wood(float2(u, v), n, s, float3(.27, .125, .042), float3(.50, .27, .105)); if (hollow) { float in_ = dot(o, L.xy) > 0 ? w - lip - v : v - lip; c *= lerp(.34, 1, smoothstep(.0, .34, in_)) * .80; } float gl = side ? (sg.x > 0 ? _SpGlow.y : _SpGlow.x) : (sg.y > 0 ? _SpGlow.z : _SpGlow.w); return c * (1 + .3 * gl) + float3(.42, .21, .055) * gl * (hollow ? 1 - .5 * t * t : .9);
            }

            // ---- the four spices; p in the grain's own turned square, z the height of its surface
            float Ridge(float3 q) { return abs(Noise3(q * 1.9) - .5) * 1.25 + abs(Noise3(q * 3.7 + 5) - .5) * .55; }
            float4 Grain(int k, float2 p, float id, float2 ax, float2 ws, float lift)
            {
                float s = lerp(Sunlight(ws), 1, saturate(lift)); float aa; float3 n, al; float a, gl = .1, hd = 20, dark = 1;
                if (k == 0)
                {   // a peppercorn: a wrinkled ball
                    float2 q = p / .86; float r = length(q); aa = fwidth(r); a = saturate((1 - r) / aa); float z = sqrt(saturate(1 - r * r)); float3 b = float3(q, z), o = b + id * 13.7; float e = .09, h = Ridge(o), hx = Ridge(o + float3(e, 0, 0)), hy = Ridge(o + float3(0, e, 0)); n = normalize(float3(q, z + .05) - float3(h - hx, h - hy, 0) / e * -.30 * z);
                    al = lerp(float3(.022, .015, .012), float3(.105, .064, .043), smoothstep(.04, .55, h)); gl = .075; hd = 12;
                }
                else if (k == 1)
                {   // a grain of rice: smooth, a little of the light goes through it
                    float2 q = float2(p.x / .94, p.y / (.40 + .03 * sin(id * 40))); q.y += .10 * (q.x * q.x - .4) * sin(id * 9); float r = length(q); aa = fwidth(r); a = saturate((1 - r) / aa); float z = sqrt(saturate(1 - r * r)); n = normalize(float3(q.x * .42, q.y, z + .08)); al = lerp(float3(.80, .70, .52), float3(.93, .90, .82), smoothstep(.75, .15, abs(q.x + .1))); al *= 1 - .10 * smoothstep(.05, .0, abs(q.y - .25)); gl = .42; hd = 38;
                }
                else if (k == 2)
                {   // star anise: eight boats round a middle, each split and with a shining seed
                    float an = atan2(p.y, p.x) / 6.28318 * 8 + id * 8; float c = floor(an + .5), rnd = frac(sin(c * 12.9 + floor(id * 97)) * 43.7); c = fmod(c + 64, 8); float t = (an - floor(an + .5)) / 8 * 6.28318; float r = length(p); float2 q = r * float2(cos(t), sin(t)); float len = .80 + .17 * rnd; float m = (q.x - .10) / len; float wide = .175 * sqrt(saturate(4 * m * (1 - m))) * lerp(1.15, .62, m) + .012; float d = max(abs(q.y) - wide, r - .10 - len);
                    float core = r - .16; d = min(d, core); aa = fwidth(d); a = saturate(.5 - d / max(aa, 1e-5)); float y = clamp(q.y / max(wide, .01), -1, 1); float open = smoothstep(.40, .05, abs(y)) * smoothstep(.14, .30, m) * smoothstep(1, .84, m); float2 l = float2(.15, y * (open > .4 ? -.8 : 1)); float2 ra = p / max(r, 1e-4), ta = float2(-ra.y, ra.x); n = normalize(float3((ra * l.x + ta * l.y) * .95, .62));
                    al = lerp(float3(.33, .115, .036), float3(.50, .21, .075), Noise3(float3(p * 9, id * 9))); al *= lerp(1, .22, open); float2 sd = float2((m - .52) / .20, q.y / .062); float seed = length(sd); float is = saturate((1 - seed) * 4); if (is > 0) { al = lerp(al, float3(.30, .105, .022), is); n = normalize(lerp(n, float3((ra * sd.x * .5 + ta * sd.y) * .8, .6), is)); gl = lerp(.06, .95, is); hd = lerp(14, 46, is); } else gl = .07;
                }
                else
                {   // a thread of saffron: thin, bent, wide and frayed at one end
                    float bend = .26 * sin(p.x * 2.3 + id * 20) + .10 * sin(p.x * 5.5 + id * 50), sl = .60 * cos(p.x * 2.3 + id * 20) + .55 * cos(p.x * 5.5 + id * 50); float tip = smoothstep(.30, .95, p.x); float wide = lerp(.055, .155, tip) * smoothstep(-1.0, -.88, p.x) * smoothstep(1, .89 - .09 * sin(p.y * 40), p.x) /* never two equal edges: that made stray specks */; float d = abs(p.y - bend) / sqrt(1 + sl * sl) - wide; aa = min(fwidth(d), 1.5 * length(fwidth(p))); /* at the frayed end the edge changes from pixel to pixel: no softer than a pixel and a half, or specks stand beside it */ d = max(d, abs(p.x) - .965); /* and nothing goes on past the end of the thread */ a = saturate(.5 - d / max(aa, 1e-5)); float y = clamp((p.y - bend) / max(wide, .01), -1, 1); n = normalize(float3(-sl * y * .5, y, .75)); al = lerp(float3(.62, .022, .008), float3(1.0, .30, .02), smoothstep(-.9, .7, p.x)); al *= .82 + .18 * sin(y * 7); gl = .30; hd = 26;
                }
                n.xy = World(n.xy, ax); float3 c = Lit(al, n, s, gl, hd); if (k == 1) c += float3(.30, .20, .10) * s * saturate(.5 - dot(n, L)); return float4(c, a);
            }

            // ---- brush, plate, mortar
            float4 Brush(float2 p, float2 lean, float2 ws)
            {
                // soft hair in a ring, seen from above; it lags behind the hand; in its middle the wooden handle
                float2 q = p + lean * saturate(1 - dot(p, p)) * 0; float r = length(q), an = atan2(q.y, q.x); float hair = Noise3(float3(an * 15, r * 1.6, 2)) * .6 + Noise3(float3(an * 46, r * 2.2, 8)) * .4; float edge = .92 + .10 * (hair - .5); float s = Sunlight(ws);
                float a = smoothstep(edge, edge - .30, r) * lerp(.50, .92, smoothstep(.86, .30, r)) * (.72 + .5 * hair); float3 n = normalize(float3(q * .95 + (hair - .5) * .5, .60)); float3 c = Lit(lerp(float3(.50, .34, .19), float3(.94, .84, .66), hair), n, s, .10, 12); c *= lerp(.55, 1, smoothstep(.24, .52, r));
                return float4(c, saturate(a));
            }
            float4 Handle(float2 p, float2 ws) { float2 q = p; float w = .52 + .24 * sin(q.x * 2.6 + .7) * smoothstep(-1, .2, q.x); float d = max(abs(q.y) - w, abs(q.x) - .96); float a = saturate(.5 - d / fwidth(p.y)); float t = q.y / w; float3 n = float3(0, t, sqrt(saturate(1 - t * t))); float band = step(q.x, -.70); float s = Sunlight(ws); float3 c = band > 0 ? Lit(float3(.55, .30, .12), n, s, .9, 30) : Wood(float2(p.x * 2, p.y * .3), n, s, float3(.10, .022, .012), float3(.22, .055, .022)); return float4(c, a); }
            float4 Plate(float2 p, float2 ws)
            {
                float r = length(p), aa = fwidth(r), a = saturate((1 - r) / aa), s = lerp(Sunlight(ws * .6), 1, .55); float2 d = p / max(r, 1e-4); float tilt = r > .955 ? (r - .955) / .045 * 1.3 : r > .80 ? -.30 : r > .735 ? -.95 * sin((r - .735) / .065 * 3.14159) : 0; float3 n = normalize(float3(d * tilt, 1)); float2 cell = floor(p * 21), in2 = frac(p * 21) - .5; float2 rnd = float2(Hash21(cell + 3.7), Hash21(cell + 91.3)); float sp = rnd.x > .62 ? saturate((.05 + .13 * rnd.y - length(in2 - (rnd.yx - .5) * .6)) / max(aa * 21, .02)) : 0; float3 al = lerp(float3(.010, .060, .092), float3(.022, .120, .150), Noise3(float3(p * 3, 2)) * .7 + .3 * Noise3(float3(p * 11, 6))); al = lerp(al, float3(.30, .42, .42), sp * .7); al = lerp(al, float3(.34, .19, .09), smoothstep(.965, .985, r)); float3 c = Lit(al, n, s, .30, 60);
                float an = atan2(p.y, p.x), turn = frac(an / 6.28318 + .75);
                for (int i = 0; i < 7; i++)
                {
                    float4 g = _SpRing[i]; if (g.z <= 0) continue; float num = i < 2 ? 24 : i < 4 ? 16 : i < 6 ? 8 : 6, numIn = i < 1 ? 24 : i < 3 ? 16 : 8; float w = .101, r0 = (6 - i) * w, wave = cos(an * num); float inn = i == 6 ? -1 : r0 + .012 + .018 * cos(an * numIn), out_ = r0 + w - .004 + .018 * wave; if (r < inn - .02 || r > out_ + .02 || turn > g.z) continue;
                    float x = saturate((r - max(inn, 0)) / (out_ - max(inn, 0))); float gr = Noise3(float3(p * 62, i)), gr2 = Noise3(float3(p * 130, i + 9)); float e0 = min(r - inn, out_ - r) + (gr - .5) * .016; float m = saturate(e0 / aa); if (m <= 0) continue;
                    float pet = abs(frac(an * num / 6.28318 + (i % 2) * .5) - .5) * 2; bool second = i % 2 == 0 ? pet > .30 + .55 * x : pet + .35 * sin(x * 3.14) > .74; int k = (int)((second ? g.y : g.x) + .5); float bank = (x * 2 - 1); float3 pn = normalize(float3(d * bank * .85 + float2(gr - .5, gr2 - .5) * 1.7, .9)); float3 pc = Lit(Powder(k) * (.70 + .7 * gr2), pn, s, k == 3 ? .05 : .02, 12); c = lerp(c, pc, m);
                    if (g.w > .5) { float dot_ = length(float2(frac(an * num / 6.28318) - .5, 0) * r * 6.28318 / num + float2(0, r - out_ + .006)); c = lerp(c, Lit(float3(.95, .60, .16), normalize(float3(d * .3, 1)), 1, .8, 30), saturate((.0125 - dot_) / aa)); }
                }
                return float4(c, a);
            }
            float4 Mortar(float2 p, float2 ws)
            {
                float r = length(p), aa = fwidth(r), a = saturate((.98 - r) / aa); float2 d = p / max(r, 1e-4); float s = Sunlight(ws); float sp = Noise3(float3(p * 17, 1)), sp2 = Noise3(float3(p * 41, 4)); float3 al = lerp(float3(.20, .19, .18), float3(.40, .385, .36), sp) * (sp2 > .68 ? .45 : 1); bool in_ = r < .70; float3 n = normalize(in_ ? float3(-d * smoothstep(.10, .70, r) * 1.5, .8) : float3(d * ((r - .70) / .28 * 2 - 1) * .95, .75)); float3 c = Lit(al, n, s, .05, 12); if (in_) c *= lerp(.22, 1, smoothstep(.05, .75, length(p - L.xy * .85 * .7))); // the lip towards the sun shades the bowl
                // the pestle leans in it
                float2 e = float2(.80, .60), q = float2(dot(p, e), dot(p, float2(-e.y, e.x))); float w = lerp(.20, .115, saturate((q.x + .35) / 1.1)); float pd = length(float2(max(abs(q.x - .22) - .50, 0), q.y)) - w; float pa = saturate(.5 - pd / aa); if (pa > 0) { float t = clamp(q.y / w, -1, 1); float3 pn = float3(float2(-e.y, e.x) * t, sqrt(saturate(1 - t * t)) + .1); c = lerp(c, Lit(al * 1.25, normalize(pn), s, .10, 18), pa); a = max(a, pa); } return float4(c, a);
            }
            /// A long rounded piece let into the wood, in the colour of its kind, with a light line round it.
            float4 Sign(float2 p, float4 f, float2 ws)
            {
                int k = (int)(f.x + .5); float2 q = float2(p.x * f.w, p.y); float r = .55; float2 b = abs(q) - float2(f.w, 1) + r; float d = length(max(b, 0)) + min(max(b.x, b.y), 0) - r, aa = fwidth(q.y); float3 al = k == 0 ? float3(.040, .044, .054) : k == 1 ? float3(.20, .125, .058) : k == 2 ? float3(.012, .115, .100) : float3(.25, .010, .012);
                al *= .85 + .3 * Noise3(float3(ws * float2(9, 9), 5)); float s = lerp(Sunlight(ws), 1, .5); float3 n = normalize(float3(0, 0, 1)); float3 c = Lit(al, n, s, .02, 12); c *= lerp(.55, 1, smoothstep(0, .35, -d)); c = lerp(c, Lit(float3(.80, .62, .36), n, s, .05, 12), saturate(.5 + (d + .10) / aa)); return float4(c * (1 + .30 * f.y), saturate(.5 - d / aa));
            }
            half4 frag(V i) : SV_Target
            {
                float k = i.f.z; float2 p = i.os; float4 c;
                if (k < 1.5) return half4(Safe(Ground(i.ws)), 1);
                if (k < 2.5) c = Grain((int)(i.f.x + .5), p, i.f.y, i.ax, i.ws, i.f.w);
                else if (k < 3.5) { float len = i.f.x; float2 q = float2((p.x * .5 + .5) * (len + 2) - 1, p.y * 1.0); float t = saturate(q.x / max(len, .01)); q.x -= clamp(q.x, 0, len); float soft = lerp(.30, .85, t); return half4(.004, .006, .014, smoothstep(1, 1 - soft, length(q)) * lerp(.86, .34, t) * i.t.a); }
                else if (k < 4.5) c = i.f.w > .5 ? Handle(p, i.ws) : Brush(p, i.f.xy, i.ws);
                else if (k < 5.5) c = Plate(p, i.ws);
                else if (k < 6.5) return half4(.004, .006, .014, smoothstep(1, i.f.x, length(p)) * i.t.a);
                else if (k < 7.5) c = Mortar(p, i.ws);
                else if (k < 8.5) c = Sign(p, i.f, i.ws);
                else return half4(i.t.rgb, Grain((int)(i.f.x + .5), p, i.f.y, i.ax, i.ws, 1).a * i.t.a);
                return half4(Safe(c.rgb * i.t.rgb), c.a * i.t.a);
            }
            ENDHLSL
        }
    }
}
