// A terrace seen from above. GROUND: pink plaster wall, the pale board with its 64 hatches, a blue shutter, the light of the day. Else by _Fx.z: 0 a plaster cube, 1 an open shaft (a: how far), 2 a pale place for the piece, 3 a tray's pad, 4 a notch of the day, 5 the streak's sign, 6 a crumb, 7 a soft shadow, 8 a dent of the sign, 9 a line that will be full, 10 a ring.
Shader "Sap/BlockDrop"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _BdView, _BdBoard; /* height, seconds, the day from 0 to 1, golden; board: left, top, cell */
    #define SRGB(r, g, b) Lin(half3(r, g, b) / 255)
    #define CUT(d) saturate(.5 - (d) / w)
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float2 Out(float2 p, float2 h, float r) { float2 q = abs(p) - h + r, s = float2(p.x < 0 ? -1 : 1, p.y < 0 ? -1 : 1); if (q.x > 0 && q.y > 0) return s * q / max(length(q), 1e-3); return q.x > q.y ? float2(s.x, 0) : float2(0, s.y); }
    float3 Sun() { float d = _BdView.z; return lerp(lerp(float3(.95, .97, 1.03), float3(1.02, 1.01, .99), saturate(d * 2.4)), float3(1.04, .97, .84), max(saturate(d * 1.6 - .75) * .45, _BdView.w)); }
    /* the sun goes round: from the left in the morning to the right in the evening; always from above on the glass */
    float2 Lit() { float a = lerp(-.9, .9, _BdView.z); return float2(sin(a), -cos(a)); }
    float Plaster(float2 p) { return (Noise3(float3(p * .035, 1)) - .5) * .05 + (Noise3(float3(p * float2(.21, .29), 4)) - .5) * .045 + (Noise3(float3(p * .9, 7)) - .5) * .03; }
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
            #pragma instancing_options forcemaxcount:125 nolightprobe nolightmap
            #pragma multi_compile_local_fragment _ GROUND
            struct V { float4 cs : SV_POSITION; float2 px : TEXCOORD0; float2 q : TEXCOORD1; float4 c : COLOR; float4 f : TEXCOORD2; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.c = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _BdView.x * .5 - ws.y / .02); o.q = float2(i.pos.x, -i.pos.y) * o.f.xy; o.cs = TransformWorldToHClip(ws); return o; }
        #if defined(GROUND)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px, L = Lit(); float w = fwidth(p.x) + 1e-4, cell = _BdBoard.z, side = cell * 8, gold = _BdView.w; float3 sun = Sun();
                float3 wall = SRGB(237, 180, 156) * (1 + Plaster(p) * 1.5); wall = lerp(wall, wall * float3(1.04, .92, .84), gold);
                /* a straight shadow of the roof's edge moves over the wall as the day goes */
                { float z = dot(p - float2(206, _BdView.x * .5), normalize(float2(1, .42))) - lerp(-250, 205, _BdView.z); wall *= 1 - .10 * smoothstep(-2.5, 2.5, z) * step(_BdView.z, .999); }
                float3 c = wall;
                { /* a blue shutter reaches in at the left below the board */ float2 q = p - float2(6, _BdBoard.y + side + 50); float2 h = float2(33, 26); float s = Box(q + L * 6, h, 3), d = Box(q, h, 3); c *= 1 - .24 * smoothstep(4, -4, s); float3 b = SRGB(58, 110, 176); float sl = frac(q.y / 8.6); b *= .80 + .34 * sl; b = lerp(b, SRGB(44, 88, 148), step(abs(d + 2.2), 2.2)); c = lerp(c, b, CUT(d) * step(0, _BdBoard.w)); }
                float2 t = p - _BdBoard.xy - side * .5; float d = Box(t, side * .5 + 9, 9), sh = Box(t + L * 9, side * .5 + 8, 10); c *= 1 - .30 * smoothstep(7, -7, sh);
                if (d < 2)
                {
                    float3 b = lerp(SRGB(245, 232, 213), SRGB(248, 221, 174), gold) * (1 + Plaster(p + 90) * .8); float2 n = Out(t, side * .5 + 9, 9); b *= 1 + .16 * dot(n, L) * smoothstep(-5, -1, d);
                    float inn = Box(t, side * .5 + 1, 3); if (inn < 0) { float2 q = p - _BdBoard.xy, id = floor(q / cell), e = q - (id + .5) * cell; float hd = Box(e, cell * .5 - 1.6, 3); float2 hn = Out(e, cell * .5 - 1.6, 3); b *= 1 - .20 * smoothstep(1.4, -.2, abs(hd)); b *= 1 - .07 * smoothstep(1.1, 0, abs(e.x)) * step(hd, -1); /* two doors */ b *= 1 - .05 * step(hd, 0) - .07 * max(dot(hn, L), 0) * smoothstep(-5, 0, hd); b *= 1 + .02 * (Hash21(id) - .5); }
                    c = lerp(c, b, CUT(d));
                }
                return half4(Safe(c * sun), 1);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float k = i.f.z, a = i.f.w, al = i.c.a; float2 q = i.q, sz = i.f.xy * .5, L = Lit(); float w = fwidth(i.px.x) + 1e-4; float3 T = Lin(i.c.rgb), sun = Sun(); const float3 dark = SRGB(58, 42, 36);
                if (k < .5)
                { /* a cube: its top a little lifted, one side to be seen below; a: 0 bright, 1 in the shade */
                    float2 h = sz - 4; float up = h.y * .16, r = max(2, h.y * .17); float2 g = q + float2(0, up * .5); float d = Box(g, h - .4 - float2(0, up * .5), r), lo = Box(q, h - .4, r), s = Box(q + L * h.y * .20, h - .5, r + 1);
                    float2 n = Out(g, h - float2(0, up * .5), r); float ch = h.y * .20, li = dot(n, L); float3 c = T * (1 + Plaster(i.px * 1.7 + T.rg * 300) * 2.2); c *= 1.0 + (li * .34 + (li < 0 ? 0 : .06)) * smoothstep(-ch - .8, -ch + .8, d); c += .05 * smoothstep(1.2, 0, abs(d + ch)) * saturate(-li + .4) ; c = lerp(T * .56, c, CUT(d)); c = lerp(c, lerp(c, SRGB(150, 128, 122), .35) * .62, a); float e = CUT(lo), sw = .30 * smoothstep(3, -3, s) * (1 - e); return half4(lerp(SRGB(80, 46, 40), Safe(c * sun), e), max(e, sw) * al);
                }
                if (k < 1.5) { /* two doors slide apart over a dark shaft; evening light shines up from it */ float2 h = sz - 1.6; float d = Box(q, h, 3), o = a * h.x; float open = step(abs(q.x), o); float3 b = lerp(SRGB(245, 232, 213), SRGB(248, 221, 174), _BdView.w) * .95 * (1 - .25 * smoothstep(3, 0, abs(q.x) - o)); float rim = smoothstep(-8, 0, d); float3 s = lerp(SRGB(96, 62, 50), SRGB(255, 196, 92) * 1.5, _BdView.w * .8) * (1 - .45 * saturate(dot(Out(q, h, 3), L)) * rim); s *= 1 - .3 * smoothstep(5, 0, o - abs(q.x)); return half4(Safe(lerp(b, s, open) * sun), CUT(d) * al); }
                if (k < 2.5) { float2 h = sz - 1; float d = Box(q, h, 5); return half4(lerp(T, 1, .10), max(CUT(abs(d + 1.6) - 1.3) * .95, CUT(d) * .42) * al); }
                if (k < 3.5) { float2 h = sz - 5; float d = Box(q, h, 11), in_ = Box(q, h - 6, 7); float2 n = Out(q, h, 11), m = Out(q, h - 6, 7); float3 b = lerp(SRGB(245, 232, 213), SRGB(248, 221, 174), _BdView.w) * (1 + Plaster(i.px + 40) * .8); b *= 1 + .14 * dot(n, L) * smoothstep(-4, -1, d); float3 f = b * .93 * (1 - .16 * max(dot(m, L), 0) * smoothstep(-12, 0, in_)); b = lerp(b, f, CUT(in_)); b *= 1 - .12 * a; float e = CUT(d), s = Box(q + L * 5, h, 12); return half4(lerp(SRGB(80, 46, 40), Safe(b * sun), e), max(e, .24 * smoothstep(4, -4, s) * (1 - e)) * al); }
                if (k < 4.5) { /* a: 0 to come, 1 done, 2 now; colour is the light of that hour */ float2 h = sz - 2; float d = Box(q, h, 3); float3 c = a > .5 ? T : lerp(T, SRGB(200, 140, 118), .62); c = lerp(c, dark, CUT(abs(d + .8) - (a > 1.5 ? 1.5 : .5)) * (a > 1.5 ? 1 : .45)); return half4(c, CUT(d) * al); }
                if (k < 5.5) { float2 h = sz - 4; float d = Box(q, h, 7), s = Box(q - float2(0, 3), h, 8); float e = CUT(d); return half4(lerp(SRGB(80, 46, 40), dark, e), max(e, .25 * smoothstep(3, -3, s) * (1 - e)) * al); }
                if (k < 6.5) { float an = atan2(q.y, q.x); float d = length(q) - sz.x * (.70 + .14 * sin(an * 3 + a) + .10 * sin(an * 5 + a * 2)); return half4(lerp(T, T * .7, step(0, q.y)) * sun, CUT(d) * al); }
                if (k < 7.5) { float2 u = q / sz; return half4(SRGB(80, 46, 40), .30 * exp(-dot(u, u) * 3) * al); }
                if (k < 8.5) { float d = length(q) - sz.x + 1; return half4(lerp(SRGB(122, 98, 88), SRGB(255, 208, 120), a), CUT(d) * al); }
                if (k < 9.5) { float d = Box(q, sz - 1, 6); return half4(SRGB(255, 252, 236), (CUT(d) * .20 + CUT(abs(d + 2) - 1.8) * .95) * al); }
                { float r = length(q) / sz.x; return half4(T, smoothstep(.10, 0, abs(r - .88)) * al); }
            }
        #endif
            ENDHLSL
        }
    }
}
