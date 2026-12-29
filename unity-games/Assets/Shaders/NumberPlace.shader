// A newspaper on a mint green metal table. GROUND: table, page with its torn edge, cup. Without a word, by _Fx.z: 1 the lines of the grid, 2 a plain patch, 3 the marker (how far it has come; 2: a whole cell), 4 a frame of ink, 5 an eraser, 7 a slip of paper, 8 a tick, 9 a small stroke, 10 a cross.
Shader "Sap/NumberPlace"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _NpView, _NpGrid; /* view: height, seconds, the torn edge, wide or not; grid: left, top, size */
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float Seg(float2 p, float2 a, float2 b) { float2 v = b - a, u = p - a; return length(u - v * saturate(dot(u, v) / dot(v, v))); }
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
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.c = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _NpView.x * .5 - ws.y / .02); o.q = i.pos.xy * o.f.xy; o.q.y = -o.q.y; o.cs = TransformWorldToHClip(ws); return o; }
        #if defined(GROUND)
            float Torn(float2 p) { return p.y - _NpView.z - 5 * (Noise3(float3(p.x * .045, 1, 1)) - .5) - 5 * (Noise3(float3(p.x * .21, 4, 1)) - .5) - 2 * (Noise3(float3(p.x * .8, 7, 1)) - .5); }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4;
                /* the table: painted metal with punched holes */
                float n = Noise3(float3(p * .012, 1)); float3 c = SRGB(124, 201, 176) * (.95 + .10 * n) * (.99 + .02 * Hash21(floor(p * 1.5))); { float2 g = p / 34; g.x += .5 * fmod(floor(g.y) + 64, 2); float2 f = (frac(g) - .5) * 34; float d = length(f) - 5.2; c = lerp(c, SRGB(58, 118, 102), CUT(d)); c = lerp(c, SRGB(190, 236, 220), CUT(abs(d - 1) - .8) * step(0, f.y + f.x * .4) * .8); c = lerp(c, SRGB(40, 92, 78), smoothstep(0, -5, d) * step(f.y, 0) * .5); }
                { float r0 = min(47, (_NpGrid.w - _NpView.z) * .5 - 5); if (r0 > 24) { float2 m = p - float2(max(r0 * .72, 30), (_NpGrid.w + _NpView.z) * .5 + 2); float r = length(m), an = atan2(m.y, m.x); c *= 1 - .36 * smoothstep(r0 + 9, r0 - 8, length(m - float2(5, 8))); float3 por = SRGB(250, 246, 238); float lt = dot(m / max(r, .1), float2(-.55, -.83)); c = lerp(c, por * (.93 + .07 * lt * smoothstep(r0 - 7, r0, r)), CUT(r - r0)); c = lerp(c, por * (.80 - .10 * lt), CUT(abs(r - r0 * .74) - 1)); float2 hd = float2(m.x * .8 + m.y * .6, -m.x * .6 + m.y * .8); float ha = Box(hd - float2(r0 * .70, 0), float2(r0 * .22, r0 * .09), r0 * .08); c = lerp(c, por * .84, CUT(ha - 2) * .6); c = lerp(c, por, CUT(ha)); c = lerp(c, por * (.97 + .05 * lt), CUT(r - r0 * .62)); float cr = r - r0 * .53; float3 cof = lerp(SRGB(92, 52, 26), SRGB(214, 164, 108), smoothstep(-r0 * .2, 0, cr) * .55); float sw = sin(an * 2 + r * .22 + _NpView.y * .12); cof = lerp(cof, SRGB(238, 212, 172), smoothstep(.35, .75, sw) * smoothstep(r0 * .44, r0 * .1, r) * .8); c = lerp(c, cof * (1 - .3 * smoothstep(-3, 0, cr)), CUT(cr)); } }
                /* the page */
                float e = Torn(p), sh = Torn(p - float2(3, 7)); c *= 1 - .38 * smoothstep(9, -5, sh); float3 pa = SRGB(255, 252, 243) * (.985 + .015 * Noise3(float3(p * .9, 2))) * (1 - .025 * smoothstep(.45, .8, Noise3(float3(p * .02, 6))));
                { float2 m = p - float2(_NpGrid.x + _NpGrid.z, _NpGrid.y); float ln = p.y / 7.2, id = floor(ln), y = abs(frac(ln) - .5) * 7.2; float ink = 0; if (_NpView.w < .5) { float x0 = m.x - 12, wd = 30 + 60; ink = step(0, x0) * step(20, m.y) * CUT(y - 1.1) * step(Hash21(float2(floor(p.x / 3.1), id)), .82) * step(_NpView.z * 0, 1); } ink = max(ink, step(p.y, 50) * CUT(y - 1.1) * step(Hash21(float2(floor(p.x / 3.1), id)), .82) * step(.04, abs(frac(p.x / 103) - .02))); pa = lerp(pa, SRGB(34, 36, 42), ink * .20); float ru = abs(p.y - 55.5) - .8; pa = lerp(pa, SRGB(34, 36, 42), CUT(ru) * .75); }
                c = lerp(c, SRGB(226, 218, 200), CUT(e - 1.6)); c = lerp(c, pa, CUT(e));
                return half4(Safe(c), 1);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float2 q = i.q; float w = fwidth(i.px.x) + 1e-4, k = i.f.z, a = i.f.w; float3 T = Lin(i.c.rgb); float al = i.c.a; float2 sz = i.f.xy * .5;
                if (k < 1.5) { float g = _NpGrid.z; float2 u = q + g * .5; float2 t = u / (g / 9), n = round(t), d = abs(t - n) * g / 9; float inn = max(max(-u.x, u.x - g), max(-u.y, u.y - g)); bool2 b3 = abs(frac(n / 3 + .1) - .1) < .05; float thin = min(b3.x ? 99 : d.x, b3.y ? 99 : d.y) - .55, thick = min(b3.x ? d.x : 99, b3.y ? d.y : 99) - 1.45; float x = CUT(thin) * .9 * step(inn, 0), y = CUT(max(thick, inn - 1.45)); return half4(Safe(lerp(SRGB(154, 160, 168), T, y)), max(x, y)); }
                if (k < 2.5) return half4(T, al);
                if (k < 3.5) { if (a > 1.5) { float d = Box(q, sz - 1.5, 5) + 1.2 * (Noise3(float3(i.px * .3, 3)) - .5); return half4(T * (.96 + .05 * Noise3(float3(i.px * float2(.05, .6), 1))), CUT(d) * al * .92); } float x = q.x + sz.x, end = a * (2 * sz.x + 6) + 3 * (Noise3(float3(q.y * .3, 2, 2)) - .5); float d = max(x - end, abs(q.y) - sz.y + 1.5 + 2 * Noise3(float3(q.x * .06, sign(q.y), 5))); return half4(T * (.95 + .07 * Noise3(float3(q.x * .02, q.y * .7, 1))), CUT(d) * al * .92 * step(.001, a)); }
                if (k < 4.5) { float d = abs(Box(q, sz - 2.2, 3)) - 1.6; return half4(T, CUT(d) * al); }
                if (k < 5.5) { float2 h = sz - 4; bool up = a > .5; float2 z = up ? float2(q.y, q.x) : q; h = up ? h.yx : h; float d = Box(z, h, 4), s = Box(q - float2(2, 4), sz - 4, 5); float3 c = T * (1.05 - .18 * smoothstep(-h.y, h.y, z.y)); c = lerp(c, SRGB(74, 118, 190) * (1.05 - .2 * smoothstep(-h.y, h.y, z.y)), CUT(-(z.x - h.x * .05)) ); c = lerp(c, 1, CUT(abs(z.x - h.x * .05) - .9) * .8); float e = CUT(d), sh = .35 * smoothstep(4, -3, s); return half4(Safe(lerp(SRGB(18, 60, 50), c, e)), max(e, sh * (1 - e)) * al); }
                if (k < 7.5) { float2 h = sz - 8; float d = Box(q, h, 2.5) + .8 * (Noise3(float3(q * .16, 5)) - .5), s = Box(q - float2(3, 5 + 5 * a), h, 6); float3 c = T * (1 - .05 * smoothstep(-h.y, h.y, q.y)) * (.985 + .02 * Noise3(float3(q * .8, 2))); float e = CUT(d), sh = (.36 - .08 * a) * smoothstep(6 + 5 * a, -4, s); return half4(Safe(lerp(SRGB(18, 60, 50), c, e)), max(e, sh * (1 - e)) * al); }
                if (k < 8.5) { float d = min(Seg(q, float2(-11, 1), float2(-3, 9)), Seg(q, float2(-3, 9), float2(12, -9))) - 2.4; return half4(T, CUT(d) * al); }
                if (k < 9.5) { float d = Seg(q, float2(.8, -sz.y + 1.5), float2(-.8, sz.y - 1.5)) - 1.1; return half4(T, CUT(d) * al); }
                { float d = min(Seg(q, float2(-7, -7), float2(7, 7)), Seg(q, float2(7, -7), float2(-7, 7))) - 1.8; return half4(T, CUT(d) * al); }
            }
        #endif
            ENDHLSL
        }
    }
}
