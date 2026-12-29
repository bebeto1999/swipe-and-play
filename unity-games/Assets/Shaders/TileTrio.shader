// A picnic at noon, straight from above. GROUND: gingham with a folded napkin and a glass of lemonade. Else by _Fx.z: 1 a biscuit (_Tint: r its picture / 16, g how much it is covered, b how far it has cracked, a alpha), 2 the tray (a: dips), 3 a helper's plate (a: which, .5 more: cannot help now), 4 a lamp (a: lit), 5 the chain's sign, 6 a crumb, 7 a soft shadow, 8 a pile's sign (a: 0 to come, 1 now, 2 eaten), 9 a ring that spreads.
Shader "Sap/TileTrio"
{
    Properties { _Pics ("the pictures", 2D) = "black" {} }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _TtView, _TtWave; /* height, seconds; wave: x, y, how far it ran, how strong */
    #define SRGB(r, g, b) Lin(half3(r, g, b) / 255)
    #define CUT(d) saturate(.5 - (d) / w)
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float Seg(float2 p, float2 a, float2 b) { float2 v = b - a, u = p - a; return length(u - v * saturate(dot(u, v) / max(dot(v, v), .0001))); }
    float El(float2 p, float2 c, float2 r) { float2 q = (p - c) / r; return (length(q) - 1) * min(r.x, r.y); }
    float2 Rot(float2 p, float a) { float s = sin(a), c = cos(a); return float2(c * p.x - s * p.y, s * p.x + c * p.y); }
    float Tri(float2 p, float2 a, float2 b, float2 c) { float2 e0 = b - a, e1 = c - b, e2 = a - c, v0 = p - a, v1 = p - b, v2 = p - c, q0 = v0 - e0 * saturate(dot(v0, e0) / dot(e0, e0)), q1 = v1 - e1 * saturate(dot(v1, e1) / dot(e1, e1)), q2 = v2 - e2 * saturate(dot(v2, e2) / dot(e2, e2)); float s = sign(e0.x * e2.y - e0.y * e2.x); float2 d = min(min(float2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)), float2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))), float2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x))); return -sqrt(d.x) * sign(d.y); }
    float Smin(float a, float b, float k) { float h = saturate(.5 + .5 * (b - a) / k); return lerp(b, a, h) - k * h * (1 - h); }
    TEXTURE2D(_Pics); SAMPLER(sampler_Pics); /* the twelve pictures, 4 by 3, each from -1.15 to 1.15; the colour is already times the cover */
    void Picture(float k, float2 p, inout float3 c) { float2 g = float2(fmod(k, 4), floor(k / 4)); float2 u = (g + saturate(p / 2.3 + .5)) / float2(4, 3); half4 t = SAMPLE_TEXTURE2D_GRAD(_Pics, sampler_Pics, u, ddx(p) / float2(9.2, 6.9), ddy(p) / float2(9.2, 6.9)); t *= step(max(abs(p.x), abs(p.y)), 1.09); c = c * (1 - t.a) + t.rgb; }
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
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.c = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _TtView.x * .5 - ws.y / .02); o.q = float2(i.pos.x, -i.pos.y) * o.f.xy; o.cs = TransformWorldToHClip(ws); return o; }
        #if defined(GROUND)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4, H = _TtView.x; float sh = 0; { float2 d = p - _TtWave.xy; float r = length(d), z = (r - _TtWave.z) / 34; float b = exp(-z * z) * _TtWave.w; p += d / max(r, 1) * b * 7; sh = b * (z > 0 ? -.10 : .10); }
                float2 g = abs(frac((p - 206) / 52) - .5) * 52; float a = CUT(g.x - 13), b = CUT(g.y - 13); float3 white = SRGB(255, 248, 234), blue = SRGB(169, 200, 232); float3 c = lerp(white, blue, (a + b) * .5 * .92); float weave = Hash21(floor(p * 1.1)); c *= .985 + .03 * weave; c *= 1 + .03 * sin(p.x * .021 + p.y * .013) + .02 * sin(p.y * .031 - p.x * .009) + sh;
                { /* a folded napkin, lower left */ float2 q = Rot(p - float2(-14, H - 14), -.32); float d = Box(q, float2(92, 58), 5), s = Box(q - float2(-3, 7), float2(92, 58), 9); c *= 1 - .20 * smoothstep(9, -7, s); float3 n = SRGB(246, 110, 92); n = lerp(n, white, CUT(abs(d + 9) - 1.6)); n *= 1 - .10 * smoothstep(1.5, 0, abs(q.y - q.x * .55 - 4)) - .06 * step(q.y, q.x * .55 + 4); c = lerp(c, n, CUT(d)); }
                { /* a glass of lemonade, upper right */ float2 q = p - float2(404, 104); float r = length(q); c *= 1 - .20 * smoothstep(50, 30, length(q - float2(-4, 8))); float3 l = SRGB(255, 226, 110); l = lerp(l, SRGB(250, 200, 60), smoothstep(10, 34, r)); float2 e = q - float2(-10, 5); float re = length(e), an = atan2(e.y, e.x); float3 z = lerp(SRGB(255, 244, 170), SRGB(255, 214, 60), step(12, re)); z = lerp(z, white, saturate(1.2 - abs(frac(an * 8 / 6.2832) - .5) * re * 1.6) * step(re, 13) * .8); l = lerp(l, z, CUT(re - 16)); { float2 k = Rot(q - float2(14, -12), .5); l = lerp(l, SRGB(255, 252, 232), .7 * CUT(Box(k, 9, 3))); } l = lerp(l, SRGB(255, 255, 255), CUT(abs(r - 33.5) - 2.2) * .92); c = lerp(c, l, CUT(r - 36)); c = lerp(c, SRGB(229, 48, 74), CUT(Seg(q, float2(4, 2), float2(-26, -42)) - 3.4)); c = lerp(c, white, CUT(Seg(q, float2(4, 2), float2(-26, -42)) - 3.4) * step(.5, frac((q.x + q.y) * .06))); }
                return half4(Safe(c), 1);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float k = i.f.z, a = i.f.w, al = i.c.a; float2 q = i.q, sz = i.f.xy * .5; float w = fwidth(i.px.x) + 1e-4; const float3 ink = SRGB(28, 46, 74), white = SRGB(255, 253, 246);
                if (k < 1.5)
                {
                    float2 h = sz - 6; float hx = h.y, crack = i.c.b, cov = i.c.g; /* the quad is 6 px larger all round */ if (crack > 0) { /* it breaks along a jagged line */ float z = 3 * sin(q.x * .35) + 2 * sin(q.x * .9 + 1), side = q.y + z + q.x * .25 > 0 ? 1 : -1; q -= float2(side * 5, side * 9) * crack; if ((q.y + z + q.x * .25) * side < 0) discard; }
                    float sc = 1.1 * cos(q.x * 6.2832 / (h.x * 2 / 7)) * step(abs(q.x), h.x) + 1.1 * cos(q.y * 6.2832 / (h.y * 2 / 7)) * step(abs(q.y), h.y); float d = Box(q, h - 1, 7) - sc * saturate(1 - abs(Box(q, h - 1, 7)) / 3), lo = Box(q - float2(0, 4), h - 1, 7), s = Box(q - float2(1, 6), h - 2, 8);
                    float3 c = SRGB(226, 180, 108); c = lerp(c, SRGB(204, 146, 74), smoothstep(-5, -1, d)); c = lerp(c, SRGB(138, 82, 32), CUT(-d - 1.7)); float ic = Box(q, h - float2(5.6, 5.6), 6) - .5 * sin(q.x * .4) - .5 * sin(q.y * .33 + 1); c = lerp(c, SRGB(170, 112, 52), smoothstep(2.4, 0, ic - 1) * .5); float3 f = lerp(white, SRGB(240, 232, 216), smoothstep(-3.2, 0, ic)); f = lerp(f, 1, smoothstep(-2.4, -1.2, ic) * smoothstep(-.2, -1.2, ic) * step(q.x + q.y, 0)); float u = min(h.x, h.y) - 8.6; Picture(floor(i.c.r * 16 + .5), float2(q.x, -q.y) / u, f); c = lerp(c, f, CUT(ic));
                    float body = CUT(d), side_ = CUT(lo); c = lerp(SRGB(122, 70, 26), c, body); c = lerp(c, c * SRGB(214, 212, 216) * .80, cov); c += max(0, -crack) ; float e = max(body, side_), shade = .30 * smoothstep(5, -5, s) * (1 - saturate(crack * 2)); return half4(lerp(SRGB(70, 60, 80), Safe(c), e), max(e, shade * (1 - e)) * al * (1 - smoothstep(.55, 1, crack)));
                }
                if (k < 2.5) { float2 h = sz - 8; float d = Box(q, h, 15), s = Box(q - float2(1, 7), h - 2, 17); float3 c = lerp(SRGB(255, 255, 255), SRGB(232, 236, 240), smoothstep(-h.y, h.y, q.y)); c = lerp(c, ink, CUT(-d - 3.2)); c = lerp(c, SRGB(74, 104, 150), CUT(abs(d + 2) - .5) * step(q.y, 0)); float pitch = (2 * h.x - 12) / 7; float2 g = q; float n = clamp(floor(g.x / pitch + .5), -3, 3); g.x -= n * pitch; float z = Box(g, float2(pitch * .5 - 2.2, h.y - 7), 9); c = lerp(c, lerp(SRGB(206, 214, 224), SRGB(238, 242, 246), smoothstep(-h.y + 6, h.y - 8, q.y)), CUT(z)); if (a > 0) c = lerp(c, SRGB(229, 48, 74), CUT(-d - 3.2) * a); float e = CUT(d); return half4(lerp(SRGB(70, 60, 80), c, e), max(e, .30 * smoothstep(7, -6, s) * (1 - e)) * al); }
                if (k < 3.5)
                { /* a small enamel plate with a sign */
                    float r = sz.x - 6, d = length(q) - r, s = length(q - float2(1, 5)) - r + 1, which = floor(a + .1), off = step(.4, frac(a + .1)); float3 c = lerp(SRGB(255, 255, 255), SRGB(226, 232, 238), smoothstep(-r, r, q.y)); c = lerp(c, ink, CUT(-d - 3)); c = lerp(c, SRGB(214, 222, 230), CUT(abs(length(q) - r * .80) - .8)); float2 p = q / r; float o = w / r; float3 blue = SRGB(47, 127, 214); float m = 9;
                    if (which < .5) { float2 g = p - float2(.02, .08); float l = length(g), an = atan2(g.y, g.x); m = abs(l - .36) - .085; m = max(m, -max(-g.x - .02, g.y + .02) * 1); m = max(m, (g.x < 0 && g.y < 0) ? .1 : -1); m = min(m, Tri(p, float2(-.02, -.62), float2(-.02, .06), float2(-.46, -.28))); }
                    else if (which < 1.5) { [unroll] for (int j = -1; j < 2; j += 2) { float y = p.x < -.2 ? .26 : p.x > .2 ? -.26 : -p.x * 1.3; m = min(m, max(abs(p.y * j - y) - (abs(p.x) < .2 ? .125 : .078), max(-p.x - .56, p.x - .36))); m = min(m, Tri(float2(p.x, p.y * j), float2(.32, -.48), float2(.32, -.04), float2(.64, -.26))); } }
                    else { [unroll] for (int j = -1; j < 2; j++) m = min(m, Box(p - float2(j * .37, .34), .155, .05)); m = min(m, Box(p - float2(0, -.14), float2(.085, .20), .02)); m = min(m, Tri(p, float2(-.28, -.24), float2(.28, -.24), float2(0, -.60))); }
                    c = lerp(c, lerp(ink, SRGB(176, 186, 198), off), saturate(.5 - m / o)); float e = CUT(d); if (off > .5) c = lerp(c, SRGB(236, 238, 240), .35); return half4(lerp(SRGB(70, 60, 80), c, e), max(e, .30 * smoothstep(6, -6, s) * (1 - e)) * al);
                }
                if (k < 4.5) { float r = length(q); float3 c = lerp(SRGB(120, 132, 150), SRGB(255, 210, 94), a); c = lerp(c, SRGB(255, 252, 226), smoothstep(6, 0, length(q - float2(-1.6, -2))) * lerp(.5, 1, a)); c = lerp(c, ink, CUT(-(r - 8.5) - 2)); float e = CUT(r - 8.5); return half4(lerp(SRGB(255, 206, 80), c, e), max(e, a * .65 * smoothstep(sz.x, 7, r)) * al); }
                if (k < 5.5) { float2 h = sz - 5; float d = Box(q, h, h.y), s = Box(q - float2(1, 4), h, h.y); float e = CUT(d); return half4(lerp(SRGB(70, 60, 80), lerp(ink, SRGB(255, 210, 94), CUT(abs(d + 3.2) - .8)), e), max(e, .28 * smoothstep(4, -4, s) * (1 - e)) * al); }
                if (k < 6.5) { float an = atan2(q.y, q.x); float d = length(q) - sz.x * (.68 + .16 * sin(an * 3 + a) + .12 * sin(an * 4 + a * 2)); float3 c = Lin(i.c.rgb); return half4(lerp(c, c * .6, smoothstep(-1.6, 0, d)), CUT(d) * al); }
                if (k < 7.5) { float2 u = q / sz; return half4(SRGB(70, 60, 80), .34 * exp(-dot(u, u) * 3) * al); }
                if (k < 8.5) { float2 h = sz - 2; float d = Box(q, h, 4); if (a > 1.5) d = max(d, 6.6 - length(q - float2(h.x, -h.y * .5))); float3 c = SRGB(226, 180, 108); c = lerp(c, white, CUT(Box(q, h - 4, 3)) * step(.5, a)); c = lerp(c, SRGB(138, 82, 32), CUT(-d - 1.8)); if (a < .5) return half4(SRGB(120, 140, 170), CUT(abs(d + 1) - 1) * .8 * al); return half4(c, CUT(d) * al); }
                { float r = length(q) / sz.x; return half4(Lin(i.c.rgb), smoothstep(.10, 0, abs(r - .88)) * al); }
            }
        #endif
            ENDHLSL
        }
    }
}
