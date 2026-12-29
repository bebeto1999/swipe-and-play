// A table by the window. GROUND: lilac linen, the light of the window, the plum tray with its sixteen hollows. Without a word, by _Fx.z: 0 a glazed tile, 1 a stud, 2 a soft shadow, 3 the undo key, 4 an aim that is not reached, 5 a bar.
Shader "Sap/DoubleUp"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _DuView, _DuTray; /* view: height, seconds; tray: left, top, side, tile */
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float2 Out(float2 p, float2 h, float r) { float2 q = abs(p) - h + r, s = float2(p.x < 0 ? -1 : 1, p.y < 0 ? -1 : 1); if (q.x > 0 && q.y > 0) return s * q / max(length(q), 1e-3); return q.x > q.y ? float2(s.x, 0) : float2(0, s.y); }
    #define SRGB(r, g, b) Lin(half3(r, g, b) / 255)
    /* light falls through a window of six panes: 1 in the light, 0 in the shade */
    float Window(float2 p) { p -= float2(150, _DuView.x * .34); float2 q = float2(p.x + p.y * .34, p.y - p.x * .10) / float2(300, 460); float2 f = abs(frac(q * float2(2, 3) + float2(0, .5)) - .5); float w = smoothstep(.02, .07, min((.5 - f.x) * .9, (.5 - f.y))); return w * smoothstep(.52, .46, abs(q.x)) * smoothstep(.86, .80, abs(q.y)); }
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Off Blend SrcAlpha OneMinusSrcAlpha ZWrite Off ZTest Always
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling forcemaxcount:125 nolightprobe nolightmap
            #pragma multi_compile_local_fragment _ GROUND
            struct V { float4 cs : SV_POSITION; float2 px : TEXCOORD0; float2 q : TEXCOORD1; half4 c : COLOR; float4 f : TEXCOORD2; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _DuView.x * .5 - ws.y / .02); o.q = i.pos.xy * o.f.xy; o.cs = TransformWorldToHClip(ws); o.c = half4(Lin(t.rgb), t.a); return o; }
        #if defined(GROUND)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4;
                /* linen: threads up and down, some thicker than others */
                float2 th = p / 2.6; float2 id = floor(th), fr = abs(frac(th) - .5); float over = frac((id.x + id.y) * .5) < .25 ? 1 : 0; float tone = lerp(Hash21(float2(id.x, 3)), Hash21(float2(id.y, 9)), over); float weave = (tone - .5) * .075 + (over - .5) * .018 - .035 * smoothstep(.25, .5, over > .5 ? fr.y : fr.x) + (Noise3(float3(p * .02, 2)) - .5) * .03; weave *= saturate(1.6 - w * .9);
                float3 c = SRGB(214, 203, 230) * (1 + weave * 2); float light = Window(p); c *= lerp(float3(.86, .85, .92), float3(1.09, 1.06, 1.0), light);
                float2 h = _DuTray.zz * .5, t = p - _DuTray.xy - h; float d = Box(t, h, 24), sh = Box(t - float2(7, 12), h - 2, 26); c *= 1 - .50 * (1 - smoothstep(-6, 20, sh)); 
                if (d < 2)
                {
                    float2 n = Out(t, h, 24); float lit = dot(n, normalize(float2(-.5, -.85))); float3 g = SRGB(96, 68, 104); float3 r = g * (1 + .16 * light) * (1 + .5 * lit * smoothstep(-8, -1, d)); r += max(lit, 0) * .10 * exp(-pow((d + 3) / 1.6, 2)); r *= .94 + .12 * Noise3(float3(p * .06, 5));
                    float inn = d + 8; float3 fl = SRGB(82, 57, 90) * (.92 + .14 * light); r = lerp(r, fl * (1 - .35 * exp(-max(0, -inn - 0) / 5) * saturate(.5 - lit)), saturate(.5 - inn / w));
                    /* the hollows */
                    float tl = _DuTray.w, st = tl + 6; float2 q = p - _DuTray.xy - 14; float2 cell = floor(q / st); if (inn < 0 && cell.x > -.5 && cell.y > -.5 && cell.x < 3.5 && cell.y < 3.5) { float2 e = q - (cell + .5) * st + 3; float hd = Box(e, tl.xx * .5, 12); float2 hn = Out(e, tl.xx * .5, 12); float hl = dot(hn, normalize(float2(-.5, -.85))); float3 ho = SRGB(60, 40, 66) * (1 - .42 * saturate(hl + .15) * smoothstep(-9, 0, hd) + .30 * saturate(-hl) * smoothstep(-4, 0, hd)) * (.94 + .12 * light); r = lerp(r, ho, saturate(.5 - hd / w)); }
                    c = lerp(c, r, saturate(.5 - d / w));
                }
                return half4(Safe(c), 1);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float2 q = i.q; float w = fwidth(q.x) + 1e-4, k = i.f.z, light = Window(i.px); float3 T = i.c.rgb; const float2 L = normalize(float2(-.5, .85));
                if (k < .5)
                {
                    float2 h = (i.f.xy - 32) * .5; float small = step(999.5, i.f.w), code = i.f.w - 1000 * small, rim = floor(code / 100 + .001), th = code - rim * 100, u = min(1, h.y * 2 / 70), r = min(15 * max(u, .55), h.y * .5); 
                    float2 f = q - float2(0, th * .62); float d = Box(f, h - .5, r), hs = th * 1.0; float sd = Box(q - float2(0, th * .62 - hs * .5), h - .5 + float2(0, hs * .5), r); float2 n = Out(f, h, r); float lit = dot(n, L);
                    float3 sc = T * (.50 + .10 * lit) * (1 - .30 * smoothstep(0, -hs, q.y + h.y - th * .62)); /* the side, seen from a little below */
                    float in_ = -d; float3 c = T * lerp(.80, 1, smoothstep(0, 10 * u, in_)); c *= 1 + (Noise3(float3(i.f.xy * 3 + q * .05, 3)) - .5) * .10 + (Noise3(float3(q * .9 + i.f.w * 7, 1)) > .82 ? -.05 : 0);
                    { float lp = exp(-pow((in_ - 3.2 * u) / (2.0 * u), 2)); c += (T * .6 + .4) * max(lit, 0) * .30 * lp; c *= 1 - .22 * max(-lit, 0) * lp; } /* the raised lip */
                    /* two panes of the window in the glaze */
                    float2 g = f + float2(h.x * .42 + f.y * .22, -h.y * .56); float pn = max(abs(g.x) - h.x * .34, abs(g.y) - h.y * .26); pn = max(pn, 1.6 - abs(g.x)); c = lerp(c, 1.0, .17 * smoothstep(1.5, -2.5, pn)); c *= .93 + .10 * light;
                    if (rim > .5) { float3 e = rim > 1.5 ? float3(1.0, .60, .08) * (.9 + .5 * lit) : SRGB(255, 244, 220); c = lerp(c, e, saturate(.5 - (abs(in_ - 1.6) - (rim > 1.5 ? 2.0 : 1.1)) / w)); if (rim > 1.5 && rim < 2.5) { c = lerp(c, SRGB(70, 40, 12), saturate(.5 - (abs(in_ - 6.5 * u) - 1.4 * u) / w)); if (small < .5) { float2 z = (f - float2(0, h.y * .63)) / u; float cr = max(abs(z.x) - 8, abs(z.y + 1.0) - 4.4); float tooth = 3.4 - 4.2 * abs(frac(z.x / 5.34 + .5) * 2 - 1); cr = max(cr, z.y - tooth - 1.6); c = lerp(c, SRGB(70, 40, 12), saturate(.5 - cr * u / w)); } } }
                    float a = saturate(.5 - sd / w); c = lerp(sc, c, saturate(.5 - d / w)); return half4(Safe(c), a * i.c.a);
                }
                if (k < 1.5) { float r = length(q); float hole = saturate(.5 - (r - 7) / w); float3 c = SRGB(168, 152, 190) * (1 - .5 * saturate(dot(q, L) / 7)); float a = hole; float s = i.f.w * 8; if (s > .1) { float z = r / s; float3 g = float3(1.0, .56, .06) * (.55 + .75 * saturate(dot(q / s, L) * .6 + .5)) + pow(saturate(1 - length(q / s - L * .42) * 1.9), 2) * .9; float ga = saturate(.5 - (r - s) / w); g = lerp(g, SRGB(110, 62, 10), saturate(.5 - (abs(r - s + .6) - .8) / w)); c = lerp(c, g, ga); a = max(a, ga); } return half4(Safe(c), a); }
                if (k < 2.5) { float2 h = i.f.xy * .5 - 13; float d = Box(q, h, 16); float s = 1 - smoothstep(-9, 12, d); return half4(T, i.c.a * s * s); }
                if (k < 3.5)
                {
                    float2 h = (i.f.xy - 32) * .5; float on = i.f.w; float2 f = q - float2(0, 4 * on); float d = Box(f, h, 22), sd = Box(q - float2(0, 0), h + float2(0, 4 * on), 22), sh = Box(q + float2(-4, 7), h, 24); float lit = dot(Out(f, h, 22), L); float3 c = T * (1 + .25 * lit * exp(-pow((d + 3) / 2, 2)));
                    /* the way back: an arc and its head */
                    float2 z = f - float2(0, -2); float arc = z.x > 6 ? abs(length(z - float2(6, 0)) - 8) : max(abs(abs(z.y) - 8), z.y > 0 ? -12 - z.x : -8 - z.x); arc -= 3; float2 y = z - float2(-21, 8); float hd = max(abs(y.y) * .77 - y.x * .64, y.x - 11); arc = min(arc, hd);
                    float3 ink = on > .5 ? SRGB(42, 27, 20) : SRGB(120, 104, 145); c = lerp(c, ink, saturate(.5 - arc / w)); c = lerp(T * .55, c, saturate(.5 - d / w)); float a = saturate(.5 - sd / w); float s = (1 - smoothstep(-8, 10, sh)) * .34 * on; float al = a + s * (1 - a); return half4(Safe(lerp(float3(.03, .01, .05), c, a / max(al, .001))), al);
                }
                if (k < 4.5) { float2 h = (i.f.xy - 32) * .5; float d = Box(q, h, 10), lit = dot(Out(q, h, 10), L); float3 c = T * (1 - .30 * lit * smoothstep(-5, 0, d)); return half4(Safe(c), saturate(.5 - d / w)); }
                { float d = Box(q, i.f.xy * .5, i.f.y * .5); return half4(T, i.c.a * saturate(.5 - d / w)); }
            }
        #endif
            ENDHLSL
        }
    }
}
