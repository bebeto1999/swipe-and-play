// Only for the editor: draws the twelve pictures of Tile Trio onto one sheet (4 by 3), which the game then shows. See TileTrioArt.Extra.
Shader "Sap/TrioPictures"
{
    HLSLINCLUDE
    #include "../Shaders/Sap.hlsl"
    #define SRGB(r, g, b) Lin(half3(r, g, b) / 255)
    #define CUT(d) saturate(.5 - (d) / w)
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float Seg(float2 p, float2 a, float2 b) { float2 v = b - a, u = p - a; return length(u - v * saturate(dot(u, v) / max(dot(v, v), .0001))); }
    float El(float2 p, float2 c, float2 r) { float2 q = (p - c) / r; return (length(q) - 1) * min(r.x, r.y); }
    float2 Rot(float2 p, float a) { float s = sin(a), c = cos(a); return float2(c * p.x - s * p.y, s * p.x + c * p.y); }
    float Tri(float2 p, float2 a, float2 b, float2 c) { float2 e0 = b - a, e1 = c - b, e2 = a - c, v0 = p - a, v1 = p - b, v2 = p - c, q0 = v0 - e0 * saturate(dot(v0, e0) / dot(e0, e0)), q1 = v1 - e1 * saturate(dot(v1, e1) / dot(e1, e1)), q2 = v2 - e2 * saturate(dot(v2, e2) / dot(e2, e2)); float s = sign(e0.x * e2.y - e0.y * e2.x); float2 d = min(min(float2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)), float2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))), float2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x))); return -sqrt(d.x) * sign(d.y); }
    float Smin(float a, float b, float k) { float h = saturate(.5 + .5 * (b - a) / k); return lerp(b, a, h) - k * h * (1 - h); }
    /* One of the twelve pictures, p from -1 to 1 with y up; w one pixel, o the outline's width. */
    void Picture(float k, float2 p, float w, float o, inout float3 c)
    {
        const float3 ink = SRGB(28, 46, 74), white = SRGB(255, 253, 246), leaf = SRGB(63, 163, 77), red = SRGB(229, 48, 74), gold = SRGB(255, 203, 46), orange = SRGB(240, 122, 30);
        #define FILL(d, col) { float d_ = d; c = lerp(c, ink, CUT(d_ - o)); c = lerp(c, col, CUT(d_)); }
        #define DAB(d, col) c = lerp(c, col, CUT(d));
        if (k < .5) { FILL(abs(length(p - float2(-1.06, .55)) - .98) - .015 + 9 * step(p.y, -.12) + 9 * step(p.x, -.4), ink); FILL(Seg(p, float2(.10, .82), float2(.42, -.05)) - .02, ink); FILL(El(Rot(p - float2(.50, .72), -.35), 0, float2(.40, .19)), leaf); FILL(length(p - float2(-.40, -.36)) - .42, red); FILL(length(p - float2(.44, -.44)) - .40, red); DAB(El(Rot(p - float2(-.55, -.20), .7), 0, float2(.13, .07)), white); DAB(El(Rot(p - float2(.30, -.28), .7), 0, float2(.12, .07)), white); return; }
        if (k < 1.5) { float2 q = Rot(p, .45); float d = Smin(El(q, 0, float2(.74, .56)), El(q, float2(.78, 0), float2(.16, .13)), .16); d = Smin(d, El(q, float2(-.80, 0), float2(.13, .10)), .14); FILL(El(Rot(p - float2(.28, .74), .3), 0, float2(.36, .16)), leaf); FILL(d, gold); DAB(max(d + .05, -(El(q, float2(.10, .12), float2(.80, .60)))), SRGB(242, 170, 24)); DAB(El(q, float2(-.26, .28), float2(.22, .08)), white); return; }
        if (k < 2.5) { const float3 v = SRGB(126, 63, 192); FILL(Seg(p, float2(0, .5), float2(.06, .92)) - .05, SRGB(138, 82, 32)); FILL(El(Rot(p - float2(.40, .70), -.25), 0, float2(.36, .20)), leaf); float2 g[6] = { float2(-.52, .30), float2(.52, .30), float2(0, .36), float2(-.27, -.16), float2(.27, -.16), float2(0, -.60) }; for (int i = 0; i < 6; i++) { FILL(length(p - g[i]) - .30, v); DAB(length(p - g[i] - float2(-.10, .10)) - .07, SRGB(214, 180, 246)); } return; }
        if (k < 3.5) { float d = Smin(length(p - float2(0, -.34)) - .56, length(p - float2(.02, .30)) - .31, .30); FILL(Seg(p, float2(.02, .5), float2(.10, .92)) - .05, SRGB(138, 82, 32)); FILL(El(Rot(p - float2(.38, .76), .3), 0, float2(.28, .13)), leaf); FILL(d, SRGB(176, 208, 60)); DAB(max(d + .05, -(length(p - float2(-.16, -.20)) - .62)), SRGB(120, 168, 40)); DAB(El(Rot(p - float2(-.24, -.18), -.3), 0, float2(.10, .22)), white); return; }
        if (k < 4.5) { float2 q = Rot(p - float2(0, .30), .16); float r = length(q), cut = q.y - .16; FILL(max(r - 1.02, cut), leaf); DAB(max(r - .86, cut + .02), white); DAB(max(r - .76, cut + .03), red); [unroll] for (int i = 0; i < 5; i++) { float a = -2.62 + i * .54; float2 s = float2(cos(a), sin(a)) * (i % 2 == 0 ? .54 : .32) + float2(0, i == 2 ? -.02 : 0); DAB(El(Rot(q - s, -a - 1.57), 0, float2(.055, .10)), ink); } return; }
        if (k < 5.5) { const float3 b = SRGB(47, 127, 214); FILL(length(p - float2(.46, .34)) - .40, SRGB(36, 98, 176)); FILL(El(Rot(p - float2(-.52, .66), .7), 0, float2(.32, .16)), leaf); FILL(length(p - float2(-.14, -.20)) - .60, b); float2 q = p - float2(-.10, -.10); float a = atan2(q.y, q.x), r = length(q); DAB(r - .20 - .09 * cos(a * 5), ink); DAB(length(q) - .10, SRGB(120, 180, 240)); DAB(El(Rot(p - float2(-.46, .06), .8), 0, float2(.14, .06)), white); return; }
        if (k < 6.5) { float t = Tri(p, float2(-.42, -.06), float2(.42, -.06), float2(0, -.98)) - .03; FILL(t, SRGB(226, 160, 84)); float2 g = Rot(p, .785); DAB(max(t + .03, min(abs(frac(g.x * 3.2) - .5), abs(frac(g.y * 3.2) - .5)) / 3.2 - .022), SRGB(168, 102, 44)); FILL(length(p - float2(0, .52)) - .36, SRGB(255, 240, 206)); FILL(min(length(p - float2(0, .12)) - .44, Box(p - float2(0, -.06), float2(.52, .10), .10)), SRGB(240, 96, 158)); DAB(El(Rot(p - float2(-.20, .28), .6), 0, float2(.12, .06)), white); FILL(length(p - float2(.08, .88)) - .10, red); return; }
        if (k < 7.5) { float2 q = Rot(p, -.62); FILL(min(min(El(q, float2(-.24, .74), float2(.12, .30)), El(q, float2(.24, .74), float2(.12, .30))), El(q, float2(0, .80), float2(.13, .34))), leaf); float d = max(abs(q.x) - .36 * saturate((q.y + .98) / 1.0) - .05, max(q.y - .46, -q.y - .98)) - .05; d = Smin(d, El(q, float2(0, .34), float2(.38, .22)), .06); FILL(d, orange); DAB(Seg(q, float2(-.36, .20), float2(-.06, .20)) - .028, SRGB(172, 78, 12)); DAB(Seg(q, float2(.34, -.04), float2(.06, -.04)) - .028, SRGB(172, 78, 12)); DAB(Seg(q, float2(-.22, -.32), float2(0, -.32)) - .028, SRGB(172, 78, 12)); return; }
        if (k < 8.5) { FILL(Box(p - float2(0, -.50), float2(.26, .42), .16), SRGB(255, 236, 206)); float r = length((p - float2(0, -.10)) * float2(.92, 1)); float d = max(r - .84, -.10 - p.y) - .02; FILL(d, red); DAB(max(d + .03, length(p - float2(-.40, .22)) - .15), white); DAB(max(d + .03, length(p - float2(.10, .46)) - .17), white); DAB(max(d + .03, length(p - float2(.52, .14)) - .13), white); return; }
        if (k < 9.5) { float t = Tri(p, float2(-.92, -.02), float2(.86, .52), float2(.86, -.02)) - .02, f = Box(p - float2(-.03, -.34), float2(.89, .32), .03); FILL(min(t, f), gold); DAB(t, SRGB(255, 232, 140)); DAB(abs(p.y + .02) - .022 + 9 * step(.86, abs(p.x)), ink); float3 h = SRGB(222, 146, 20); DAB(length(p - float2(-.46, -.34)) - .15, h); DAB(length(p - float2(.10, -.46)) - .11, h); DAB(length(p - float2(.50, -.26)) - .17, h); DAB(max(f + .02, length(p - float2(-.05, -.12)) - .09), h); return; }
        if (k < 10.5) { float a = atan2(p.y, p.x); float d = length(p) - .78 - .09 * sin(a * 3 + .6) - .05 * sin(a * 5 + 2); FILL(d, SRGB(226, 236, 242)); DAB(d + .13, white); FILL(length(p - float2(-.04, .02)) - .36, gold); DAB(El(Rot(p - float2(-.16, .16), .7), 0, float2(.13, .06)), white); return; }
        { const float3 b = SRGB(47, 127, 214); FILL(Tri(p, float2(.42, 0), float2(.94, .44), float2(.94, -.44)) - .03, orange); FILL(Tri(p, float2(-.25, .30), float2(.28, .30), float2(.16, .72)) - .03, orange); float d = El(p, float2(-.14, 0), float2(.76, .46)); FILL(d, b); DAB(max(d + .02, abs(p.x - .06 + p.y * p.y * .5) - .07), white); DAB(max(d + .02, abs(p.x - .36 + p.y * p.y * .5) - .06), white); FILL(length(p - float2(-.52, .10)) - .11, white); DAB(length(p - float2(-.54, .10)) - .06, ink); }
    }
    ENDHLSL
    SubShader
    {
        Pass
        {
            Cull Off ZWrite Off ZTest Always Blend Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            struct V { float4 cs : SV_POSITION; float2 uv : TEXCOORD0; };
            V vert(float4 p : POSITION, float2 uv : TEXCOORD0) { V o; o.cs = TransformObjectToHClip(p.xyz); o.uv = uv; return o; }
            half4 frag(V i) : SV_Target { float2 g = i.uv * float2(4, 3), f = floor(g), p = (g - f - .5) * 2.3; float k = f.x + f.y * 4; float w = 2.3 / 192; float3 b = 0, l = 1; Picture(k, p, w, .08, b); Picture(k, p, w, .08, l); return max(abs(p.x), abs(p.y)) > 1.08 ? 0 : half4(b, 1 - dot(l - b, 1) / 3); }
            ENDHLSL
        }
    }
}
