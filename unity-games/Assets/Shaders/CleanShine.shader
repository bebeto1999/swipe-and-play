// A product photo on seamless yellow. Without a word: the thing itself, part by part, with its dirt or its polish (_Fx: dirt 0 to 3 or -1 for a tool, coat 0 dirt 1 dull 2 shines, flash, how gold). GROUND: paper, floor, light tubes, shadow. FLAT, by _Fx.z: 1 a tool's tile, 2 the bucket, 3 a drop, 4 a bubble, 5 a crumb, 6 a gleam, 7 the spray, 8 a dirt swatch, 9 a small round shadow.
Shader "Sap/CleanShine"
{
    Properties { _ZW ("z write", Float) = 0 _ZT ("z test", Float) = 8 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _CsView, _CsThing; /* view: height, seconds, floor line, brightness; thing: middle x, y, half width of the shadow, how much of it */
    TEXTURE2D(_CsMask); SAMPLER(sampler_CsMask); TEXTURE2D(_CsNoise); SAMPLER(sampler_CsNoise);
    #define SRGB(r, g, b) Lin(half3(r, g, b) / 255)
    #define CUT(d) saturate(.5 - (d) / w)
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float Seg(float2 p, float2 a, float2 b) { float2 v = b - a, u = p - a; return length(u - v * saturate(dot(u, v) / max(dot(v, v), .0001))); }
    float4 Grain(float2 p) { return SAMPLE_TEXTURE2D(_CsNoise, sampler_CsNoise, p); }
    /* what a shining surface sees: two light tubes above, white cloth, the yellow paper, the darker floor */
    float3 Studio(float3 r) { float3 c = lerp(SRGB(214, 140, 20), SRGB(255, 212, 96), smoothstep(-.5, .1, r.y)); c = lerp(c, SRGB(255, 246, 220), smoothstep(.15, .8, r.y)); float a = r.y - .12 * r.x; float t = smoothstep(.030, .012, abs(a - .46)) + smoothstep(.026, .010, abs(a - .66)) * .85; return c * .8 + 3.2 * t * smoothstep(.97, .80, abs(r.x)); }
    /* how thick the dirt lies at a place of the thing, with its own lumps */
    float Thick(float2 p, float4 n) { float m = SAMPLE_TEXTURE2D(_CsMask, sampler_CsMask, float2(p.x / 6 + .5, .5 - p.y / 4)).r; return smoothstep(.40, .62, m + (n.r - .5) * .55 * saturate(m * 6)) * (.75 + .5 * n.r); }
    /* colour, roughness and height of the four kinds: mud, grease, algae, rust */
    /* rust eats round dark holes, so that it is known without its colour too */
    float Pit(float4 b) { float e = .30 + .62 * b.a; return smoothstep(e, e + .10, b.g); }
    float High(float2 p, float k, float4 a, float4 b) { if (k > 2.5) return a.a * .7 + b.b * .5 - 1.1 * Pit(b); return k < .5 ? a.r * .9 + smoothstep(0, .16, b.g) * .5 : k < 1.5 ? a.r * 1.1 + a.a * .5 : a.r * .5 + b.b * .9; }
    float3 Dirt(float k, float4 a, float4 b) { if (k < .5) return lerp(SRGB(54, 33, 17), SRGB(116, 78, 44), a.r) * lerp(.45, 1, smoothstep(.02, .14, b.g)); if (k < 1.5) return lerp(SRGB(92, 52, 10), SRGB(158, 98, 22), a.a); if (k < 2.5) return lerp(SRGB(28, 66, 22), SRGB(96, 152, 52), b.b * .7 + a.r * .3); { float e = .30 + .62 * b.a; float3 c = lerp(SRGB(128, 44, 14), SRGB(212, 98, 38), saturate(b.b * .9 + a.a * .7 - .35)); c = lerp(c, SRGB(246, 172, 104), .75 * smoothstep(e - .16, e - .02, b.g)); return lerp(c, SRGB(34, 12, 8), Pit(b)); } }
    /* What is painted on the things, seen from in front, with sharp edges at any size: windows and lamps, bands and dots, cakes, stripes. c the colour, keep: not the finish's own colour, g gloss, seam a groove. */
    float Quad4(float2 p, float2 a, float2 b, float2 c, float2 d, float r) { float2 e; float m = -99; e = normalize(b - a); m = max(m, dot(p - a, float2(-e.y, e.x))); e = normalize(c - b); m = max(m, dot(p - b, float2(-e.y, e.x))); e = normalize(d - c); m = max(m, dot(p - c, float2(-e.y, e.x))); e = normalize(a - d); m = max(m, dot(p - d, float2(-e.y, e.x))); return m - r; }
    void Decal(float thing, float2 p, float z, float w, inout float3 c, inout float keep, inout float g, inout float seam)
    {
        #define PUT(d, col, gl) { float k_ = CUT(d); c = lerp(c, col, k_); g = lerp(g, gl, k_); }
        #define SEAM(d) seam = max(seam, saturate(1 - abs(d) / max(.022, w)))
        if (z > .05) return;
        if (thing < .5)
        {
            if (keep > .5) { float2 h = float2(p.x < 0 ? p.x + 1.66 : p.x - 1.70, p.y + 1.02); float r = length(h); if (r > .67 || z > -.6) return; PUT(max(r - .50, .42 - r), SRGB(246, 242, 230), .7); PUT(r - .385, SRGB(150, 160, 164), 1); PUT(r - .355, SRGB(224, 232, 234), 1); float an = atan2(h.y, h.x) * 6 / 6.2832; PUT(length(float2((frac(an) - .5) * 1.0472 * .255, r - .255)) - .05, SRGB(48, 56, 60), .6); PUT(r - .13, SRGB(196, 206, 210), 1); return; }
            if (p.y > .30) { float a = Quad4(p, float2(-1.66, .44), float2(-1.42, 1.20), float2(-.84, 1.22), float2(-.84, .44), .03), b = Quad4(p, float2(-.60, .44), float2(-.60, 1.22), float2(-.13, 1.22), float2(.38, .44), .03); float d = min(a, b); PUT(d - .055, SRGB(28, 34, 38), .5); float3 gl = lerp(SRGB(70, 128, 140), SRGB(24, 66, 80), smoothstep(1.2, .4, p.y)); gl = lerp(gl, SRGB(168, 214, 220), .55 * CUT(abs(frac((p.x - p.y * .45) * .72 + .1) - .5) / .72 - .10)); PUT(d, gl, 1); }
            else { SEAM(Box(p - float2(-.12, -.26), float2(.84, .54), .16)); SEAM(p.y + .34); float l = length((p - float2(2.52, -.08)) * float2(1, 1.05)); PUT(l - .21, SRGB(206, 216, 218), 1); PUT(l - .155, SRGB(255, 244, 206), 1); PUT(Box(p - float2(-2.62, -.06), float2(.13, .19), .05), SRGB(120, 20, 22), 1); PUT(Box(p - float2(-2.62, -.01), float2(.10, .09), .04), SRGB(240, 96, 40), 1); }
        }
        else if (thing < 1.5)
        {
            if (p.y < -1.52) PUT(p.y + 1.55, SRGB(246, 241, 226), .95) else if (p.x > -1.5 && p.x < 1.2 && p.y < 1.05 && p.y > -1.2) { float3 m = SRGB(246, 241, 226); float a = atan2(p.x + .2, -z) * 1.5, u = a / .36, q = abs(u - floor(u + .5)) * .36; PUT(abs(abs(p.y) - .32) - .035, m, .95); PUT(length(float2(q, p.y)) - .115, m, .95); PUT(max(abs(.18 - q) - .02, abs(p.y) - .12), m, .95); PUT(length(float2(.18 - q, p.y - .15)) - .05, m, .95); PUT(length(float2(.18 - q, p.y + .15)) - .05, m, .95); SEAM(p.y - 1.03); }
        }
        else if (thing < 2.5)
        {
            if (keep < .5) return; float2 q = p - float2(p.x < 0 ? -1.02 : 1.02, p.y > .38 ? 1.20 : -.44); float3 cream = SRGB(255, 246, 234), red = SRGB(212, 33, 59); c = lerp(SRGB(120, 184, 198), SRGB(206, 238, 243), saturate(q.y + .5)); PUT(q.y + .36, SRGB(150, 92, 48), 1); PUT(q.y + .42, SRGB(186, 124, 70), 1); PUT(length((q - float2(0, -.42)) * float2(.35, 1.6)) - .16, SRGB(250, 250, 246), 1);
            if (p.y > .38 && p.x < 0) { PUT(Box(q - float2(0, -.20), float2(.50, .19), .18), SRGB(128, 64, 22), 1); PUT(Box(q - float2(0, -.18), float2(.47, .16), .15), SRGB(222, 146, 62), 1); float2 r = q - float2(0, -.17); r.x -= .24 * clamp(floor(r.x / .24 + .5), -1, 1); PUT(Seg(r, float2(-.05, -.09), float2(.05, .08)) - .032, SRGB(253, 228, 178), 1); }
            else if (p.y > .38) { PUT(Quad4(q, float2(-.17, -.38), float2(-.26, -.10), float2(.26, -.10), float2(.17, -.38), .02), SRGB(194, 58, 78), 1); PUT(max(abs(frac(q.x * 11) - .5) / 11 - .014, Quad4(q, float2(-.17, -.38), float2(-.26, -.10), float2(.26, -.10), float2(.17, -.38), .02)), SRGB(150, 36, 56), 1); PUT(min(length(q - float2(-.15, -.04)), length(q - float2(.15, -.04))) - .145, cream, 1); PUT(length(q - float2(0, .10)) - .165, cream, 1); PUT(abs(length(q - float2(0, .20)) - .19) - .008, max(SRGB(232, 214, 196), CUT(q.y - .06) * cream), 1); PUT(length(q - float2(0, .29)) - .07, red, 1); }
            else if (p.x < 0) { PUT(Box(q - float2(0, -.28), float2(.42, .13), .04), cream, 1); PUT(Box(q - float2(0, -.28), float2(.42, .035), .01), red, 1); PUT(Box(q - float2(0, -.06), float2(.29, .11), .04), cream, 1); PUT(Box(q - float2(0, -.06), float2(.29, .03), .01), red, 1); PUT(Box(q - float2(0, .14), float2(.028, .10), .01), SRGB(44, 111, 176), 1); PUT(length((q - float2(0, .30)) * float2(1.5, 1)) - .065, SRGB(255, 190, 50), 1); }
            else { float r = length(q - float2(0, -.10)); PUT(abs(r - .185) - .125, SRGB(160, 86, 30), 1); float an = atan2(q.y + .10, q.x); PUT(abs(r - .185) - .095 - .012 * sin(an * 7), SRGB(240, 120, 160), 1); float s = an * 11 / 6.2832; float2 u = float2((frac(s) - .5) * 6.2832 / 11 * .185, r - .185 - .035 * sin(floor(s) * 2.4)); PUT(length(u * float2(1, 1.8)) - .024, cream, 1); }
        }
        else
        {
            float3 m = SRGB(246, 243, 234); if (p.y < -.62) { if (keep > .5) { PUT(abs(p.y + .90) - .045, SRGB(214, 64, 52), .8); PUT(p.y + 1.10, SRGB(138, 90, 52), .3); } return; } if (keep > .5) return;
            if (p.y > 1.02 && p.x > -1.40) { PUT(Quad4(p, float2(-1.16, 1.28), float2(-1.14, 1.52), float2(-.94, 1.55), float2(-.84, 1.30), .02), m, .6); return; }
            float2 q = p; float stay = Quad4(q, float2(-1.02, .52), float2(-1.02, 1.4), float2(.64, .52), float2(.40, -.12), .05); PUT(stay, SRGB(24, 42, 56), .8); SEAM(stay - .07);
            float toe = length(p - float2(2.55, -.86)) - 1.02; PUT(max(toe, 1.2 - p.x), m, .9); SEAM(toe + .10 + step(p.x, 1.2) * 9); float heel = Quad4(p, float2(-3, -.7), float2(-3, .46), float2(-2.02, .30), float2(-1.80, -.7), .03); PUT(heel, SRGB(24, 42, 56), .8); SEAM(heel - .09); PUT(max(abs(p.y - .82) - .05, p.x + 1.9), m, .8);
            /* a flash of lightning */ float s = min(Quad4(q, float2(-1.50, -.14), float2(-.62, .30), float2(-.70, .02), float2(-.98, -.12), .01), Quad4(q, float2(-1.06, -.10), float2(-.78, .10), float2(.16, -.02), float2(-.86, -.44), .01)); PUT(s, m, .9);
        }
    }
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Off Blend SrcAlpha OneMinusSrcAlpha ZWrite [_ZW] ZTest [_ZT]
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options forcemaxcount:125 nolightprobe nolightmap
            #pragma multi_compile_local_fragment _ GROUND FLAT
            struct V { float4 cs : SV_POSITION; float2 px : TEXCOORD0; float2 q : TEXCOORD1; float4 c : COLOR; float4 f : TEXCOORD2; float3 ws : TEXCOORD3; float3 n : TEXCOORD4; half4 col : TEXCOORD5; float4 mat : TEXCOORD6; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.c = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.ws = ws; o.px = float2(ws.x / .02 + 206, _CsView.x * .5 - ws.y / .02); o.q = i.pos.xy; o.n = NormalWS(i.n); o.col = i.col; o.mat = float4(i.mat.xyz, i.pos.z); o.cs = TransformWorldToHClip(ws); return o; }
        #if defined(GROUND)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4, fl = _CsView.z; float3 c = lerp(SRGB(255, 208, 78), SRGB(255, 199, 54), smoothstep(60, fl, p.y)); float d = p.y - fl; float3 floor_ = lerp(SRGB(238, 172, 34), SRGB(247, 187, 44), smoothstep(10, 330, d)); c = lerp(c, floor_, smoothstep(-26, 22, d)); c *= 1 + .05 * exp(-dot((p - float2(206, 250)) * float2(.6, 1), (p - float2(206, 250)) * float2(.6, 1)) / 26000);
                /* light on the wet floor, the thing's shadow */
                { float2 q = (p - float2(206, fl + 46)) / float2(170, 13); c += SRGB(255, 226, 140) * .22 * exp(-dot(q, q)); q = (p - float2(206, fl + 74)) / float2(130, 8); c += SRGB(255, 226, 140) * .14 * exp(-dot(q, q)); }
                { float2 q = (p - float2(_CsThing.x, fl)) / float2(_CsThing.z, 13); float s = exp(-pow(abs(dot(q, q)), 1.3)); c = lerp(c, SRGB(122, 70, 4), .62 * s * _CsThing.w); q = (p - float2(_CsThing.x, fl + 10)) / float2(_CsThing.z * 1.1, 34); c = lerp(c, SRGB(170, 104, 8), .36 * exp(-dot(q, q)) * _CsThing.w); }
                return half4(Safe(c), 1);
            }
        #elif defined(FLAT)
            half4 frag(V i) : SV_Target
            {
                float k = i.f.z; float2 q = i.q * i.f.xy; q.y = -q.y; float2 sz = i.f.xy * .5; float w = fwidth(i.px.x) + 1e-4; float3 T = Lin(i.c.rgb); float al = i.c.a, a = i.f.w;
                if (k < 1.5) { float2 h = sz - 9; float d = Box(q, h, 17), s = Box(q - float2(0, 5), h - 1, 17); float3 c = lerp(SRGB(255, 255, 255), SRGB(236, 232, 220), smoothstep(-h.y, h.y, q.y)); c = lerp(c, SRGB(18, 52, 59), CUT(abs(d + 2.2) - 2.2) * a); float e = CUT(d), sh = .34 * smoothstep(8, -4, s); return half4(lerp(SRGB(120, 72, 4), c, e), max(e, sh * (1 - e)) * al); }
                if (k < 2.5) { /* the bucket; a: how full */
                    float2 h = sz - 6; float y = (q.y - 12) / (h.y - 12), hw = h.x * lerp(.98, .74, y * .5 + .5); float d = max(abs(q.x) - hw, abs(q.y - 12) - h.y + 12) * .97; float hd = abs(length((q - float2(0, -h.y + 25)) / float2(h.x * .90, 22)) - 1) * 22 - 1.7; hd = max(hd, q.y + h.y - 26); float3 c = SRGB(255, 255, 255); float in_ = d + 3.2, top = lerp(h.y - 3, -h.y + 32, a); float wave = top + 1.6 * sin(q.x * .16 + _CsView.y * 3) ;
                    float3 wa = lerp(SRGB(94, 196, 232), SRGB(28, 122, 190), smoothstep(-h.y, h.y, q.y)); c = lerp(SRGB(238, 244, 244), wa, CUT(wave - q.y)); float fo = 99; for (int j = -4; j <= 4; j++) { float2 o = q - float2(j * 8.2, wave - 1 - 2.6 * Hash21(float2(j, 3))); fo = min(fo, length(o) - 5.2 - 1.8 * Hash21(float2(j, 1))); } fo = lerp(99, fo, step(.02, a)); c = lerp(c, SRGB(255, 255, 255) * (.93 + .07 * saturate(-fo * .3)), CUT(fo)); c = lerp(c, SRGB(18, 52, 59), CUT(abs(q.y - lerp(h.y - 3, -h.y + 32, .5)) - 1) * step(hw - 15, q.x)); c *= 1 - .10 * smoothstep(.3, 1, q.x / hw);
                    c = lerp(c, SRGB(18, 52, 59), CUT(-in_)); c = lerp(c, SRGB(18, 52, 59), CUT(abs(q.y + h.y - 26) - 2.4)); float e = max(CUT(d), CUT(hd)); if (CUT(d) < .5) c = SRGB(18, 52, 59); return half4(c, e * al); }
                if (k < 3.5) { float2 u = q / sz; float d = (length(u * float2(1, .8) + float2(0, .1)) - .62) * sz.x; float3 c = lerp(T, SRGB(255, 255, 255), smoothstep(.2, -.5, u.x + u.y) * .8); return half4(c, CUT(d) * al); }
                if (k < 4.5) { float r = length(q) - sz.x + 1.5; float3 c = SRGB(255, 255, 255); float e = CUT(r), rim = smoothstep(-sz.x * .55, 0, r); float gl = CUT(length(q + sz * .3) - sz.x * .16); return half4(c, e * al * saturate(.35 + .55 * rim + gl)); }
                if (k < 5.5) { float an = atan2(q.y, q.x); float r = length(q) - sz.x * (.72 + .16 * sin(an * 3 + a) + .1 * sin(an * 5 + a * 3)); return half4(T * (1 + .35 * saturate(-(q.x + q.y) / sz.x)), CUT(r) * al); }
                if (k < 6.5) { float2 u = abs(q) / sz; float d = pow(u.x, .5) + pow(u.y, .5) - 1; float g = exp(-dot(u, u) * 7) * .5; return half4(T, saturate(smoothstep(.06, -.10, d) + g) * al); }
                if (k < 7.5) { /* the spray: a fan of water that hits the thing */ float r = length(q) / sz.x; float an = atan2(q.y, q.x); float n = Grain(float2(an * .32, r * .35 - _CsView.y * 1.7)).a; float s = smoothstep(1, .25, r) * smoothstep(.36, .62, n + .35 * (1 - r)); return half4(SRGB(240, 251, 255), s * .85 * al); }
                if (k < 8.5) { float d = length(q) - sz.x + 1.5; float2 g = q * .022; float fine = a > 2.5 ? .72 : 2.1; float4 n = Grain(g), b = Grain(g * fine + .3); float e = CUT(d); float3 c; if (a > 3.5) { c = lerp(SRGB(70, 170, 200), SRGB(190, 236, 246), smoothstep(-sz.y, sz.y, -q.y)); float2 u = abs(q) / sz.x; c = lerp(c, 1.2, smoothstep(.1, -.05, pow(u.x, .5) + pow(u.y, .5) - .82)); } else { c = Dirt(a, n, b) * 1.25; float hx = High(g, a, Grain(g + float2(.012, .012)), Grain((g + float2(.012, .012)) * fine + .3)) - High(g, a, n, b); c *= 1 - clamp(hx * 1.6, -.6, .6); if (a > .5 && a < 1.5) c += .9 * smoothstep(.10, .22, -hx); } c = lerp(c, SRGB(18, 52, 59), CUT(-d - 2)); return half4(c, e * al); }
                { float2 u = q / sz; return half4(SRGB(120, 72, 4), .5 * exp(-dot(u, u) * 4) * al); }
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float3 n = normalize(i.n), v = normalize(_WorldSpaceCameraPos - i.ws); if (dot(n, v) < 0) n = normalize(n - 1.02 * dot(n, v) * v); float thing = floor((max(i.f.x, 0) + .5) / 10), kind = i.f.x - thing * 10, coat = i.f.y, keep = i.mat.z, sheen = i.mat.x, seam = 0; float3 base = Lin(i.col.rgb) * lerp(Lin(i.c.rgb), 1, keep); if (kind > -.5) { float w = fwidth(i.q.x) + fwidth(i.q.y) + 1e-4; Decal(thing, i.q, i.mat.w, w, base, keep, sheen, seam); } float gold = step(.99, i.f.w), glow = (i.f.w - gold) / .9; /* 1 for gold and, below it, how much the part glows */ base = lerp(base, SRGB(196, 210, 222), gold); float ao = i.col.a * (1 - .55 * seam), gloss = max(sheen, gold); float3 l = normalize(float3(-.35, .85, -.62));
                float2 p = i.q; float shine = coat > 1.5 ? 1 : 0, th = 0, film = 0; float4 a = 0, b = 0; if (kind > -.5 && coat < 1.5) { a = Grain(p * .20); b = Grain(p * .47 + .3); float m = SAMPLE_TEXTURE2D(_CsMask, sampler_CsMask, float2(p.x / 6 + .5, .5 - p.y / 4)).r; if (coat < .5) { th = Thick(p, a); film = saturate(m * 1.6); } else { film = saturate(m); shine = smoothstep(.75, .10, m + (a.a - .5) * .5 * saturate(m * 5)); } }
                if (kind < -.5) shine = .35;
                /* clean but dull, and polished */
                float dif = saturate(dot(n, l) * .5 + .5); dif *= dif; float3 rn = kind > -.5 ? normalize(n + float3(i.q.x * .05, i.q.y * .20 + .10, 0)) : n; float3 r = reflect(-v, rn); float fr = pow(1 - saturate(dot(n, v)), 4); float3 dull = lerp(base, dot(base, .33).xxx + .03, .16) * (.30 + .85 * dif) * ao + .035 * ao; float3 env = Studio(r); float3 pol = base * (.24 + .85 * dif) * ao * lerp(1, .25, gold) + env * lerp((.05 + .75 * fr) * gloss, 1, 0) * lerp(.6, 1, ao); { float h = r.y - .12 * r.x; float3 m = lerp(SRGB(66, 82, 100), SRGB(150, 168, 186), smoothstep(-.7, -.02, h)); m = lerp(m, SRGB(226, 236, 244), smoothstep(-.02, .10, h)); m = lerp(m, SRGB(120, 142, 166), smoothstep(.16, .9, h)); m += 2.2 * smoothstep(.030, .012, abs(h - .46)) + 1.8 * smoothstep(.026, .010, abs(h - .66)); pol = lerp(pol, m * lerp(.55, 1, ao) + env * .10, gold); } float dark = saturate(1 - dot(base, .6)); pol += env * .05 * gloss * dark;
                if (coat > .5 && coat < 1.5) dull = lerp(dull, SRGB(206, 196, 180) * (.30 + .60 * dif) * ao, .34 * film); /* a dusty veil, seen on black tyres too */ float3 c = lerp(dull, pol, shine);
                if (coat < .5 && kind > -.5)
                {
                    const float e = .02; float h0 = th * (.5 + High(p, kind, a, b)); float2 px = p + float2(e, 0), py = p + float2(0, e); float4 ax = Grain(px * .20), ay = Grain(py * .20); float hx = Thick(px, ax) * (.5 + High(px, kind, ax, Grain(px * .47 + .3))) - h0, hy = Thick(py, ay) * (.5 + High(py, kind, ay, Grain(py * .47 + .3))) - h0; float3 dn = normalize(n + clamp(float3(-hx, -hy, 0) * 3.2, -1.2, 1.2)); float dd = saturate(dot(dn, l) * .5 + .5); dd *= dd; float3 dc = Dirt(kind, a, b) * (.28 + 1.15 * dd) * lerp(.55, 1, ao); float3 rr = reflect(-v, dn);
                    if (kind > .5 && kind < 1.5) dc += Studio(rr) * .20 + .25 * fr; if (kind > 1.5 && kind < 2.5) dc += SRGB(150, 200, 90) * .35 * pow(1 - saturate(dot(dn, v)), 2); c = lerp(c, lerp(c, Dirt(kind, a, b), .55), film * .55); c *= 1 - .35 * saturate(film * 2) * (1 - saturate(th * 3)); c = lerp(c, dc, saturate(th * 3.2));
                }
                if (kind > -.5 && coat < 1.5) c = lerp(c, SRGB(255, 255, 255), .55 * glow * saturate(film * 2)); /* the rest glows when the hand points at it */
                c += i.f.z * SRGB(255, 255, 255) * (.35 + .8 * fr); return half4(Safe(c * _CsView.w), i.c.a);
            }
        #endif
            ENDHLSL
        }
    }
}
