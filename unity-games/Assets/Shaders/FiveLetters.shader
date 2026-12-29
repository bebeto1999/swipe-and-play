// The board of a station hall. GROUND: glazed tiles, a patch of daylight, the frame of the board, the counter. Without a word, by _Fx.z: 1 a flap (sign 1 a double arrow, 2 a dot), 2 a key (the same signs, 3 crossed out), 4 the back key, 5 the gap in the flaps (1: a mark for the next letter), 6 a steel plate, 7 a bracket, 8 a shade.
Shader "Sap/FiveLetters"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _FlView, _FlBoard; /* view: height, seconds, top of the counter; board: middle and half size */
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    #define SRGB(r, g, b) Lin(half3(r, g, b) / 255)
    #define CUT(d) saturate(.5 - (d) / w)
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
            struct V { float4 cs : SV_POSITION; float2 px : TEXCOORD0; float2 q : TEXCOORD1; float4 c : COLOR; float4 f : TEXCOORD2; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.c = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _FlView.x * .5 - ws.y / .02); o.q = i.pos.xy * o.f.xy; o.q.y = -o.q.y; o.cs = TransformWorldToHClip(ws); return o; }
        #if defined(GROUND)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4, top = _FlView.z - 9; float3 c;
                /* daylight through a high window, falling across the hall */
                float2 l = p - float2(150, 60); float sl = l.x + l.y * .62, day = smoothstep(-150, -138, sl) * smoothstep(130, 118, sl); float bar = smoothstep(4, 7, abs(sl + 10)) * smoothstep(4, 7, abs(frac((p.y - p.x * .1) / 150) - .5) * 150 - 0); day *= lerp(1, bar, .8);
                { float2 t = p / float2(58, 29); t.x += .5 * fmod(floor(t.y) + 64, 2); float2 id = floor(t), f = (frac(t) - .5) * float2(58, 29); float d = Box(f, float2(28, 13.5), 2.5), h = Hash21(id); float3 gl = SRGB(207, 224, 218) * (.93 + .10 * h); float edge = smoothstep(-5, 0, d); gl *= 1 + .10 * edge * (f.y < 0 ? 1 : -1); gl += .05 * smoothstep(3, 0, abs(f.y + 7 + h * 2)) * step(abs(f.x), 20); c = lerp(SRGB(168, 188, 180), gl, CUT(d)); c *= 1 - .10 * smoothstep(60, 500, p.y); c = lerp(c, c * float3(1.13, 1.10, 1.0) + .012, day); }
                /* the board */
                { float2 q = p - _FlBoard.xy; float d = Box(q, _FlBoard.zw, 9), s = Box(q - float2(5, 9), _FlBoard.zw + 3, 12); c *= 1 - .34 * smoothstep(14, -6, s); float3 fr = SRGB(92, 98, 107) * (1 + .22 * smoothstep(-3, 1, d) * (q.y < 0 ? 1 : -1)) * (.96 + .08 * Hash21(float2(floor(p.y * 2), 1))); c = lerp(c, fr, CUT(d - 4)); c = lerp(c, SRGB(26, 28, 32), CUT(d + 3)); }
                /* the counter */
                if (p.y > top - 1) { float d = p.y - top; float n = Noise3(float3(p * .05, 1)), n2 = Noise3(float3(p * float2(.35, .5), 3)); float3 s = SRGB(186, 188, 184) * (.90 + .14 * n + .08 * n2); s = lerp(s, SRGB(120, 122, 122), .5 * smoothstep(.74, .80, n2)); s *= 1 - .25 * smoothstep(6, 0, abs(d - 4)); s = lerp(s, 1, .6 * CUT(abs(d - 1.2) - 1.2)); c = lerp(c, s, saturate((d + .5) / w)); }
                return half4(Safe(c), 1);
            }
        #else
            float Sign(float2 q, float2 h, float s, float z) { if (s < .75) return 99; if (s > 1.75 && s < 2.5) return length(q - float2(h.x - 7 * z, -h.y + 7 * z)) - 4.0 * z; if (s > 2.5) return 99; float2 a = q - float2(h.x - 11 * z, h.y - 6.5 * z); a.x = abs(a.x); return min(max(abs(a.y) - .9 * z, a.x - 5 * z), max(abs(a.y) + a.x - 8 * z, 4 * z - a.x)); }
            half4 frag(V i) : SV_Target
            {
                float2 q = i.q; float w = fwidth(i.px.x) + 1e-4, k = i.f.z; float3 T = Lin(i.c.rgb); float al = i.c.a; float2 sz = i.f.xy * .5;
                if (k < 1.5)
                {
                    float2 h = sz - 4; float d = Box(q, h, 5); float s = floor(i.f.w + .001), run = i.f.w - s; float up = step(q.y, 0); float3 c = T * lerp(.90 - .18 * smoothstep(0, h.y, q.y), 1.12 + .10 * smoothstep(0, -h.y, q.y), up); c += .018 * up; c *= .97 + .05 * Hash21(floor(i.px * 1.3)); if (run > .02) { float f = (run - .1) * 2, y = lerp(-h.y, h.y, f); c *= 1 - .45 * smoothstep(9, 0, abs(q.y - y)); }
                    c = lerp(c, c * 1.6 + .03, CUT(abs(d + 1) - .7) * up * .7); float g = Sign(q, h, s, 1); c = lerp(c, s > 1.5 ? 1 : SRGB(42, 44, 49), CUT(g)); float no = max(abs(q.y) - 5, h.x - 2.5 - abs(q.x)); c = lerp(c, SRGB(14, 15, 18), CUT(no)); return half4(Safe(c), CUT(d) * al);
                }
                if (k < 4.5)
                {
                    float2 h = sz - 5; float s = i.f.w; float d = Box(q, h, 7), low = Box(q - float2(0, 3.5), h, 8); float3 c = T * (1.02 - .07 * smoothstep(-h.y, h.y, q.y)); c = lerp(c, 1, .5 * CUT(abs(d + 1.6) - .8) * step(q.y, -h.y * .3)); c = lerp(c, c * .72, smoothstep(-4, 0, d) * step(0, q.y) * .6);
                    if (k < 3.5) { c = lerp(c, s > 1.5 && s < 2.5 ? 1 : SRGB(42, 44, 49), CUT(Sign(q, h, s, .72))); if (s > 2.5) c = lerp(c, SRGB(110, 106, 94), CUT(max(abs(q.y - q.x * .0) - .9, abs(q.x) - h.x + 5))); }
                    else { float2 a = q; float b = max(abs(a.y) - 9, max(a.x - 15, -(a.x + 7) + abs(a.y) - 9 + 0)); b = max(max(abs(a.y) - 9, a.x - 14), (abs(a.y) - a.x) * .7071 - 12.2); float x = min(abs(a.x - 4 + a.y), abs(a.x - 4 - a.y)) * .7071 - 1.3; x = max(x, max(abs(a.x - 4), abs(a.y)) - 4.5); float3 ink = SRGB(42, 44, 49); c = lerp(c, ink, CUT(b)); c = lerp(c, T, CUT(x)); }
                    float e = CUT(d), sh = .55 * smoothstep(3.5, -2, low) * (s > 2.5 && k < 3.5 ? .35 : 1); return half4(Safe(lerp(SRGB(60, 60, 58), c, e)), max(e, sh * (1 - e)) * al);
                }
                if (k < 5.5) { float d = i.f.w > .5 ? Box(q, sz, 2) : abs(q.y) - .9; return half4(T, CUT(d) * al * (i.f.w > .5 ? 1 : .62)); }
                if (k < 6.5) { float d = Box(q, sz, 5); float3 c = T * (1.05 - .25 * smoothstep(-sz.y, sz.y, q.y)) * (.95 + .08 * Hash21(float2(floor(i.px.y * 2), 3))); c = lerp(c, c * 1.5, CUT(abs(d + 1.5) - .8) * step(q.y, 0)); float2 b = abs(q) - sz + 9; c = lerp(c, SRGB(30, 32, 36), CUT(length(b) - 2.2)); return half4(Safe(c), CUT(d) * al); }
                if (k < 7.5) { float d = max(Box(q, sz, 3), -Box(q - float2(8, 0), float2(sz.x - 1, sz.y - 6), 2)); float ar = max(abs(q.y) * .9 + q.x - 3, -q.x - 6); ar = max(abs(q.y) + q.x * .8 - 5, -q.x - 5); d = min(d, ar); float3 c = T * (1.1 - .3 * smoothstep(-sz.y, sz.y, q.y)); return half4(Safe(c), CUT(d) * al); }
                return half4(T, al * smoothstep(-sz.y, -sz.y + 40, q.y));
            }
        #endif
            ENDHLSL
        }
    }
}
