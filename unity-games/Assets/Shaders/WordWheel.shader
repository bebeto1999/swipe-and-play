// A garden of raked sand. GROUND: the sand, its lines, moss, the furrow of the thumb. Without a word, by _Fx.z: 1 a round stone (from 10 on: chosen), 2 a laid stone (from 10 on: pale), 3 an empty bed, 5 the shuffle stone, 6 a ring of dust, 7 the shadow of a leaf, 8 the rake.
Shader "Sap/WordWheel"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _WwView, _WwBox, _WwRip, _WwWay[8]; /* view: height, seconds, the wheel's middle and radius; box: the crossword; rip: age and strength of the ripple, time of day, depth of the furrow */
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    #define SRGB(r, g, b) Lin(half3(r, g, b) / 255)
    #define CUT(d) saturate(.5 - (d) / w)
    float Seg(float2 p, float2 a, float2 b) { float2 v = b - a, u = p - a; return length(u - v * saturate(dot(u, v) / max(dot(v, v), .01))); }
    float Field(float2 p) { float a = length(p - float2(206, _WwView.z)) - _WwView.w, b = Box(p - _WwBox.xy, _WwBox.zw, 20); return min(a, b); }
    float High(float2 p)
    {
        float d = Field(p), r = length(p - float2(206, _WwView.z)), f = r - _WwRip.x * 520; float push = _WwRip.y * exp(-f * f / 5200) * saturate(1.5 - _WwRip.x); float e = d + 9 * push * sin(f * .06);
        float h = e < 40 ? cos(e * .74) : cos((p.y + 4 * sin(p.x * .011 + 1) + 9 * push * sin(f * .06)) * .74); h *= smoothstep(-1, 5, d) * (1 - .8 * exp(-(e - 40) * (e - 40) / 6)); h += push * 1.6 * cos(f * .05) * step(d, 0);
        if (_WwRip.w > .01 && r < _WwView.w + 14) { float g = 99; for (int i = 0; i < 7; i++) g = min(g, Seg(p, _WwWay[i].xy, _WwWay[i + 1].xy)); h += _WwRip.w * (-3.4 * exp(-g * g / 70) + 1.5 * exp(-(g - 14) * (g - 14) / 14)); }
        return h;
    }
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
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.c = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _WwView.x * .5 - ws.y / .02); o.q = i.pos.xy * o.f.xy; o.q.y = -o.q.y; o.cs = TransformWorldToHClip(ws); return o; }
        #if defined(GROUND)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4, day = _WwRip.z; float h = High(p), hx = High(p + float2(.8, 0)) - h, hy = High(p + float2(0, .8)) - h; float s = -(hx * .55 + hy * .83) / .8; /* the sun stands up on the left */
                float3 sand = day < 1 ? lerp(SRGB(239, 228, 203), SRGB(243, 233, 210), day) : lerp(SRGB(243, 233, 210), SRGB(242, 219, 188), day - 1); float gr = Hash21(floor(p * 1.7)), no = Noise3(float3(p * .016, 3)); float3 c = sand * (.95 + .07 * gr) * (.96 + .07 * no); float3 dark = lerp(SRGB(150, 122, 84), SRGB(148, 92, 70), saturate(day - 1)); c = lerp(c, dark, saturate(-s * .52)); c = lerp(c, 1, saturate(s * .42));
                if (_WwRip.w > .01 && length(p - float2(206, _WwView.z)) < _WwView.w + 14) { float g = 99; for (int q = 0; q < 7; q++) g = min(g, Seg(p, _WwWay[q].xy, _WwWay[q + 1].xy)); c = lerp(c, SRGB(176, 140, 92), _WwRip.w * .72 * smoothstep(12, 4, g)); c = lerp(c, 1, _WwRip.w * .45 * exp(-(g - 14.5) * (g - 14.5) / 7)); }
                /* moss in the corners, never near the stones or the points */
                float d = Field(p); { float2 a = p - float2(-6, 210), b = p - float2(420, _WwView.x * .5), e = p - float2(-10, _WwView.x * .60), g = p - float2(424, _WwView.x + 6); float m = min(min(length(a * float2(1, .42)) - 30, length(b * float2(1, .5)) - 34), min(length(e * float2(1, .6)) - 42, length(g * float2(.7, 1)) - 26)); m += 15 * (Noise3(float3(p * .055, 1)) - .5) + 6 * (Noise3(float3(p * .19, 5)) - .5); m = max(m, 10 - d);
                  float sh = smoothstep(9, 0, m) * step(0, m); c *= 1 - .22 * sh; float tuft = Noise3(float3(p * .42, 9)), tu = Noise3(float3((p + 1.4) * .42, 9)); float3 mo = SRGB(79, 107, 58) * (.62 + .75 * tuft) * (1 + 1.1 * (tu - tuft)) * (1 + .25 * smoothstep(-2, -14, m)); c = lerp(c, mo, CUT(m));
                  float2 ce = floor(p / 13), fl = (frac(p / 13) - .5) * 13 - (float2(Hash21(ce), Hash21(ce + 7)) - .5) * 6; float on = step(.70, Hash21(ce + 3)) * step(m, -4); float an = atan2(fl.y, fl.x); float pe = length(fl) - (2.5 + .9 * cos(an * 5)); float wh = saturate(1 - abs(day - 1) * 1.4), re = saturate(day - 1); c = lerp(c, 1, CUT(pe) * on * wh); c = lerp(c, SRGB(236, 178, 46), CUT(length(fl) - 1) * on * wh); c = lerp(c, SRGB(186, 52, 30), CUT(pe - .8) * on * re); }
                return half4(Safe(c), 1);
            }
        #else
            float Shade(float2 q, float R, out float3 n) { float2 u = q / R; float l2 = dot(u, u); n = normalize(float3(u * .9, sqrt(saturate(1 - l2 * .8)) + .25)); return dot(n, normalize(float3(-.5, -.75, .85))); }
            half4 frag(V i) : SV_Target
            {
                float2 q = i.q; float w = fwidth(i.px.x) + 1e-4, k = i.f.z; float3 T = Lin(i.c.rgb); float al = i.c.a; float2 sz = i.f.xy * .5;
                if (k < 1.5 || (k > 4.5 && k < 5.5))
                {
                    bool key = k > 4.5; float on = step(9.5, i.f.w) * (key ? 0 : 1), sd = i.f.w - 10 * on; float pad = sz.x > 24 ? 13 : 6, R = sz.x - pad, a = atan2(q.y, q.x); float rr = R * (1 + .022 * sin(3 * a + sd * 1.7) + .014 * sin(5 * a + sd * 2.9)); float d = length(q * float2(1, 1.03)) - rr; float ds = length((q - float2(3, 5) * R / 34) * float2(1, 1.03)) - rr; float sh = .42 * smoothstep(7, -5, ds);
                    float3 n; float l = Shade(q, R, n); float sp = Noise3(float3(q * .30 + sd * 9, sd)); float3 c = T * (.60 + .52 * l) * (.93 + .14 * sp) + .05 * pow(saturate(l), 14); c = lerp(c, c * 1.35 + .012, step(.80, Noise3(float3(q * .85 + sd * 5, 2))) * .5);
                    if (on > .5) c = lerp(c, SRGB(255, 248, 231), CUT(abs(d + 2) - 1.7));
                    if (key) { float r = length(q), an = atan2(q.y, q.x); float m = frac((an / 6.28318) * 2 + .5) - .5; float arc = max(abs(r - 13) - 2, (abs(m) - .33) * 26); float2 z = q; if (q.x < 0) z = -q; float an2 = 6.28318 * .33 * .5; float2 hd = float2(cos(an2), sin(an2)) * 13, tg = float2(-sin(an2), cos(an2)); float2 v = z - hd; float al2 = dot(v, tg), ac = dot(v, hd / 13); float tri = max(abs(ac) + al2 * .75 - 6, -al2 - 1); c = lerp(c, SRGB(44, 53, 50), CUT(min(arc, tri))); }
                    float e = CUT(d); return half4(Safe(lerp(SRGB(70, 52, 28), c, e)), max(e, sh * (1 - e)) * al);
                }
                if (k < 2.5) { float pale = step(9.5, i.f.w), sd = i.f.w - 10 * pale, R = sz.x - 7 - 1.6; float d = Box(q, float2(R, R), 9), ds = Box(q - float2(2, 3), float2(R, R), 9); float sh = .40 * smoothstep(4, -3, ds); float bev = smoothstep(-6, 0, d); float2 dir = q / max(length(q), .01); float l = dot(dir, float2(-.55, -.83)) * bev; float sp = Noise3(float3(q * .32 + sd * 7, sd)); float3 c = T * (.94 + .14 * sp) * (1 + .38 * l) + .03 * bev * saturate(l); if (pale > .5) c = lerp(c, SRGB(79, 107, 58), CUT(abs(d + 1) - 1)); float e = CUT(d); return half4(Safe(lerp(SRGB(70, 52, 28), c, e)), max(e, sh * (1 - e)) * al); }
                if (k < 3.5) { float R = sz.x - 6 - 2; float d = Box(q, float2(R, R), 8), in_ = Box(q - float2(1.5, 2.5), float2(R, R), 8); float3 c = lerp(SRGB(226, 210, 176), SRGB(196, 174, 134), smoothstep(-7, 1, in_)); c *= .97 + .06 * Hash21(floor(i.px * 1.7)); c = lerp(c, T, CUT(abs(d + .9) - .9)); return half4(Safe(c), CUT(d) * al); }
                if (k < 6.5) { float d = abs(length(q) - sz.x + 3) - 1.6; return half4(T, CUT(d) * al); }
                if (k < 7.5) { float a = atan2(q.x, -q.y), r = length(q) / sz.x; float t = abs(a), lobe = .34 + .56 * pow(abs(cos(a * 2.6)), 3.2) * lerp(1, .55, smoothstep(.6, 2.6, t)); lobe *= step(t, 2.75); float d = r - lobe; float st = max(abs(q.x) / sz.x - .025, max(-q.y / sz.y, q.y / sz.y - .75)); d = min(d, st); return half4(T, al * smoothstep(.07, -.07, d)); }
                { float y = q.y, b = Box(q - float2(6, 0), float2(5, sz.y - 6), 4), tooth = max(abs(frac(y / 12) - .5) * 12 - 2.6, max(-q.x - 14, q.x - 4)); tooth = max(tooth, abs(y) - sz.y + 12); float st = max(abs(y) - 5, max(4 - q.x, q.x - 32)); float d = min(min(b, tooth), st); float d2 = min(Box(q - float2(10, 6), float2(5, sz.y - 6), 4), 99); float3 c = T * (.8 + .4 * Noise3(float3(q.x * .5, q.y * .05, 1))) * (1 + .25 * step(q.x, 4)); float e = CUT(d), sh = .3 * smoothstep(5, -3, d2); return half4(Safe(lerp(SRGB(70, 52, 28), c, e)), max(e, sh * (1 - e)) * al); }
            }
        #endif
            ENDHLSL
        }
    }
}
