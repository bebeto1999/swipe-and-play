// A white window with drinks in it. GROUND: sky, curtain, a glass shelf across the window, the sill. Without a word, by _Fx.z: 0 a jar with its drinks (packed in _Tint), 1 a lid, 3 a soft patch, 4 a running drink, 5 a key, 6 a dot or a line of light, 7 a drop.
Shader "Sap/PourSort"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _PsView, _PsSky; float _PsJar; /* view: height, seconds, the two feet; sky: colour, sun */
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    #define SRGB(r, g, b) Lin(half3(r, g, b) / 255)
    #define CUT(d) saturate(.5 - (d) / w)
    float3 Drink(float k) { return k < .5 ? SRGB(229, 52, 74) : k < 1.5 ? SRGB(255, 138, 31) : k < 2.5 ? SRGB(255, 217, 46) : k < 3.5 ? SRGB(47, 181, 107) : k < 4.5 ? SRGB(59, 79, 196) : k < 5.5 ? SRGB(167, 123, 224) : k < 6.5 ? SRGB(255, 158, 187) : SRGB(74, 27, 59); }
    /* what floats in a drink, about ten high: x its edge, y the lines in it */
    float2 Thing(float k, float2 p)
    {
        float l = length(p), a = atan2(p.y, p.x);
        if (k < .5) { float2 q = p + float2(0, 1); float body = length(float2(q.x * (1 + .055 * max(0, 3 - q.y)), q.y * .92)) - 8.4; float2 s = q; s.y += 1; float2 g = abs(frac(s / 5.4 + float2(.5 * (frac(floor(s.y / 5.4) * .5) > .25 ? 1 : 0), 0)) - .5) * 5.4; float leaf = max(abs(p.y - 8.2) - 1.9, abs(p.x) - 6.4 + 1.6 * abs(p.y - 8.2)); return float2(min(body, leaf), max(length(g) - .9, body + 2)); }
        if (k < 1.5) { float c = l - 9.6, s = abs(frac(a / 1.0472) - .5) * 1.0472 * l; return float2(c, max(min(abs(l - 7.7) - .55, (.5236 * l - s) - .6), c + .5)); }
        if (k < 2.5) { p.y += 4.6; l = length(p); a = atan2(p.y, p.x); float c = max(l - 11, -p.y), s = abs(frac(a / .7854) - .5) * .7854 * l; return float2(c, max(min(abs(l - 8.9) - .6, (.3927 * l - s) - .6), c + .6)); }
        if (k < 3.5) { float2 q = float2(p.x * .77 + p.y * .64, -p.x * .64 + p.y * .77); float c = length(float2(q.x, abs(q.y) + 7.2)) - 12.6; float v = min(abs(q.y) - .55, abs(abs(q.y) - (frac(q.x / 4.6) - .2) * 4.2) - .45); return float2(c, max(v, c + 1.4)); }
        if (k < 4.5) { float c = min(min(length(p - float2(-4.7, -3.4)), length(p - float2(4.9, -3.1))), length(p - float2(.2, 4.6))) - 4.8; float v = min(min(length(p - float2(-4.7, -3.0)), length(p - float2(4.9, -2.7))), length(p - float2(.2, 5.0))) - 1.5; return float2(c, v); }
        if (k < 5.5) { float c = l - (6.4 + 3.6 * cos(4 * a)); return float2(c * .7, l - 2.3); }
        if (k < 6.5) { float2 q = float2(abs(p.x), p.y + 1.5); float c = q.x + q.y > 8 ? length(q - float2(4.1, 4.6)) - 5.6 : max((q.x - q.y) * .7071 - 7.3 + .7 * q.y * 0, q.x * .74 - (q.y + 8.2) * .67); c = max(c, -(q.y + 8.6)); return float2(c, max(abs(p.x + 2.2 - p.y * .18) - .55, max(c + 2.4, -p.y - 4))); }
        { float c = l - (6.3 + 3.9 * cos(5 * (a - 1.5708))); return float2(c * .66, l - 2.0); }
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
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.c = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _PsView.x * .5 - ws.y / .02); o.q = i.pos.xy * o.f.xy; o.cs = TransformWorldToHClip(ws); return o; }
        #if defined(GROUND)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4, t = _PsView.y, sill = _PsView.w - 26, shelf = _PsView.z; float3 S = Lin(_PsSky.rgb), W = SRGB(250, 248, 243);
                float u = saturate(p.y / sill); float3 c = lerp(S * S * .92 + S * .04, lerp(S, 1, .60), smoothstep(0, .9, u));
                /* soft clouds far away, and a hedge out of focus */
                float cl = Noise3(float3(p.x * .010 + t * .012, p.y * .022, 1)) * .65 + Noise3(float3(p.x * .023 + t * .02, p.y * .05, 4)) * .35; c = lerp(c, 1, .55 * smoothstep(.50, .78, cl) * (1 - u * .6)); float hg = sill - 74 - 30 * Noise3(float3(p.x * .016, 2, 7)) - 12 * Noise3(float3(p.x * .05, 5, 3)); c = lerp(c, lerp(S, SRGB(176, 205, 178), .62), .60 * smoothstep(-14, 16, p.y - hg));
                { float2 s = p - float2(330, 40); float g = exp(-dot(s, s) / 26000); c += float3(1, .93, .78) * g * (.10 + 1.0 * _PsSky.w); }
                /* the window's wood: a post in the middle, the frame outside */
                float post = abs(p.x - 202) - 7, bar = abs(p.y - (shelf - _PsJar - 44)) - 1000; float wood = post; float3 wd = W * (.80 + .20 * smoothstep(-7, 3, p.x - 202)) * (1 - .10 * CUT(abs(post + 1) - 1)); c *= 1 - .10 * exp(-max(post, 0) / 5) * step(p.x, 202); c = lerp(c, wd, CUT(wood) * step(p.y, sill)); 
                /* the curtain at both sides, slow */
                { float sd = p.x < 206 ? 1 : -1, ed = min(p.x, 412 - p.x), sw = 5 * sin(t * .5 + p.y * .006 + sd), wide = 30 + 34 * smoothstep(sill * .9, -60, p.y), e = ed + sw - wide; float fp = (ed + sw) / wide; float fo = sin(fp * 17 + p.y * .003) * .6 + sin(fp * 31 + 2) * .4; float al = CUT(e) * step(p.y, sill + 34); float3 cu = lerp(S * .80, 1, .62 + .38 * fo) * (1 - .10 * smoothstep(-5, 0, e)); c = lerp(c, cu, al * .86); }
                /* the shelf of glass: its top seen a little from above, its green edge */
                { float d = p.y - shelf; float top = smoothstep(-15, -13, d) * step(d, 5); c = lerp(c, lerp(S, 1, .8) * .97, top * .55); float ed = CUT(abs(d - 8.5) - 3.5); c = lerp(c, SRGB(126, 178, 176) * (1 + .25 * sin(p.x * .05)), ed * .85); c = lerp(c, 1, .8 * CUT(abs(d - 5) - .7)); c *= 1 - .10 * smoothstep(26, 12, d) * step(12, d); float br = max(abs(abs(p.x - 202) - 186) - 5, abs(d - 18) - 11); c = lerp(c, SRGB(160, 176, 184), CUT(br)); }
                /* the sill */
                if (p.y > sill - 1) { float d = p.y - sill; float3 s = W * (.955 + .035 * Noise3(float3(p.x * .03, p.y * .4, 2))); s *= 1 - .10 * exp(-d / 5); float fr = d - 74; s = lerp(s, W * .86, smoothstep(-1, 1, fr)); s = lerp(s, 1, .7 * CUT(abs(fr + 1) - 1.2)); s *= 1 - .12 * smoothstep(0, 220, fr); s += float3(1, .9, .7) * .10 * _PsSky.w * step(d, 74); c = lerp(c, s, saturate((d + .5) / w)); }
                return half4(Safe(c), 1);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float2 q = i.q; float w = fwidth(q.x) + fwidth(q.y) + 1e-4, k = i.f.z; w *= .72;
                if (k < .5)
                {
                    float2 h = (i.f.xy - 24) * .5; float lean = i.c.z, a = i.c.w; float2 up = float2(sin(lean), cos(lean)); float un = (_PsJar - 26) * .25, foot = -h.y + 8;
                    float d = Box(q - float2(0, 6), h - float2(0, -6), 13); d = max(d, q.y - h.y); /* the walls go on to the rim */ float in_ = d + 4.5; float3 G = SRGB(62, 113, 134);
                    float y = q.y - foot + q.x * up.x / max(up.y, .12), lev = y / un, n = floor(lev); float al = 0; float3 c = 1;
                    /* empty glass is nearly nothing */
                    { float edge = smoothstep(-13, -3, d); c = lerp(SRGB(235, 246, 250), G, .30 * edge); al = CUT(d) * (.20 + .26 * edge); }
                    if (in_ < .8 && lev < i.c.y && i.c.y > .02)
                    {
                        n = clamp(n, 0, 3); float pk = floor(i.c.x / (n < .5 ? 1.0 : n < 1.5 ? 9.0 : n < 2.5 ? 81.0 : 729.0) + .001); float id = pk - 9 * floor(pk / 9 + .001) - 1; float3 D = Drink(id); float f = lev - n; bool same = false; if (n < 2.5) { float pu = floor(i.c.x / (n < .5 ? 9.0 : n < 1.5 ? 81.0 : 729.0) + .001); same = abs(pu - 9 * floor(pu / 9 + .001) - 1 - id) < .5; }
                        float x = q.x / (h.x - 4); float gz = Noise3(float3(q.x * .05, q.y * .03 - _PsView.y * .10, id * 3)); float3 L = D * (.74 + .50 * (1 - x * x)) * (.90 + .22 * gz) + (D * .6 + .05) * .22 * pow(saturate(1 - abs(x + .28) * 1.6), 2); L = lerp(L, D * D * .55, smoothstep(-5, -.5, in_) * .75); /* darker along the glass */
                        float surf = (i.c.y - lev) * un * up.y; float sl = min(3, 1.5 + 1.5); L = lerp(L, D * .42, CUT(surf - sl)); L = lerp(L, lerp(D, 1, .55), CUT(abs(surf - sl - 1.6) - 1)); if (!same && n < 2.5 && lev + 1 < i.c.y + .999) L = lerp(L, D * .55, CUT((1 - f) * un * up.y - 1.3) * .8);
                        /* the fruit, only in a whole layer */
                        float whole = smoothstep(n + .72, n + .95, i.c.y); if (whole > 0) { float2 m = float2(0, foot + (n + .5) * un) + float2(3.2 * sin(_PsView.y * .8 + n * 2.1 + id), 1.2 * sin(_PsView.y * 1.3 + n * 1.7 + id * 2)); float sc = min(1.12, un / 34); float2 z = (q - m) / sc; float tw = .22 * sin(_PsView.y * .6 + n * 1.3 + id); z = float2(z.x * cos(tw) - z.y * sin(tw), z.x * sin(tw) + z.y * cos(tw)); if (max(abs(z.x), abs(z.y)) < 15) { float2 g = Thing(id, z) * sc; float3 pale = lerp(D, 1, .74), dark = D * .30 + .004; L = lerp(L, dark, CUT(g.x - 1.5) * whole); L = lerp(L, pale, CUT(g.x) * whole); L = lerp(L, dark, CUT(g.y) * CUT(g.x) * whole * .9); } }
                        float li = CUT(in_); c = lerp(c, L, li); al = max(al, li * .97);
                    }
                    /* light on the glass, its line, its rim and its thick foot */
                    { float st = Box(q - float2(-h.x + 11, 4), float2(2.2, h.y - 24), 2); float g = CUT(st) * .55 + .25 * CUT(Box(q - float2(h.x - 9, -8), float2(1.1, h.y - 34), 1)); c = lerp(c, 1, g); al = max(al, g * CUT(d)); }
                    { float ln = CUT(abs(d + 1.1) - 1.1) * step(q.y, h.y - 3); c = lerp(c, G, ln * .92); al = max(al, ln * .92); float ft = CUT(max(d + 1, q.y - foot + 1)); c = lerp(c, lerp(G, 1, .55), ft * .55); al = max(al, ft * .55); float rm = Box(q - float2(0, h.y - 3), float2(h.x + 2.5, 3.6), 3.4); float ro = CUT(rm); c = lerp(c, lerp(G, 1, .30 + .55 * CUT(rm + 1.8)), ro); al = max(al, ro * .95); }
                    if (i.f.w > .01) { float gl = smoothstep(11, 0, abs(d + 0) ) * step(0, d); float3 sel = SRGB(255, 190, 40); float o = CUT(abs(d - 2) - 1.6) * i.f.w; c = lerp(lerp(c, sel, saturate(gl * .8 * (1 - al))), sel, o); al = max(al, max(o, gl * .5 * i.f.w)); }
                    return half4(Safe(c), al * a);
                }
                float3 T = Lin(i.c.rgb); float A_ = i.c.a;
                if (k < 1.5) { float2 h = float2((i.f.x - 30) * .5 + 3, 6.5); float d = Box(q, h, 6), knob = Box(q - float2(0, 9.5), float2(9, 4.5), 4); float u = min(d, knob); float3 c = 1 * (.97 - .20 * smoothstep(2, -7, q.y)); c = lerp(c, SRGB(150, 170, 184), CUT(-(u + 1.2)) * .85); float wire = CUT(abs(abs(q.x) - h.x + 1) - 1.1) * step(q.y, 0) * step(-16, q.y); c = lerp(c, SRGB(120, 138, 150), wire); return half4(Safe(c), max(CUT(u), wire) * A_); }
                if (k < 3.5) { float2 e = q / (i.f.xy * .5); float s = saturate(1 - dot(e, e)); return half4(T, A_ * s * s * (3 - 2 * s) * 1.3 > 1 ? 1 : A_ * s * s * (3 - 2 * s) * 1.3); }
                if (k < 4.5) { float wob = .7 * sin(q.y * .21 + _PsView.y * 26); float d = Box(q - float2(wob, 0), float2(3.4, i.f.y * .5), 3); float3 c = lerp(T, 1, .35 * CUT(abs(q.x - wob + 1) - .8)); return half4(Safe(c), CUT(d)); }
                if (k < 5.5)
                {
                    float on = step(9.5, i.f.w), ic = i.f.w - 10 * on; float2 h = (i.f.xy - 24) * .5; float d = Box(q, h, 20), sh = Box(q + float2(0, 4), h, 21); float3 c = T * (1 - .06 * smoothstep(0, -h.y, q.y)); float3 ink = lerp(SRGB(150, 172, 184), SRGB(36, 64, 90), on); c = lerp(c, lerp(ink, T, .35), CUT(-(d + 1.6)));
                    float g = 1e3; if (ic < .5) { float2 z = q; float arc = z.x > 5 ? abs(length(z - float2(5, 0)) - 8) : max(abs(abs(z.y) - 8), z.y > 0 ? -11 - z.x : -8 - z.x); arc -= 2.8; float2 y = z - float2(-20, 8); g = min(arc, max(abs(y.y) * .77 - y.x * .64, y.x - 10.5)); }
                    else { float2 z = q + float2(20, 0); float j = Box(z, float2(9.5, 15), 5); g = max(j, -(j + 2.6)); g = min(g, Box(z - float2(0, 15), float2(12, 2.4), 2)); float2 e = abs(q - float2(6, 0)); g = min(g, min(max(e.x - 7, e.y - 2), max(e.x - 2, e.y - 7))); }
                    c = lerp(c, ink, CUT(g)); float al = CUT(d), s = (1 - smoothstep(-6, 9, sh)) * .22 * on; float o = al + s * (1 - al); return half4(Safe(lerp(SRGB(40, 70, 90), c, al / max(o, .001))), o * A_);
                }
                if (k < 6.5) { if (i.f.w > .5) { float r = length(q), d = r - i.f.x * .5 + 1; return half4(T, CUT(d) * A_); } float y = abs(q.y), g = exp(-y * y / 9) , co = CUT(y - 1.4); return half4(Safe(lerp(T, 1, co * .8)), saturate(max(co, g * .8)) * A_); }
                { float s = i.f.y / 44; float2 z = q / s; float d = z.y > 1 ? max(abs(z.x) * .86 + z.y * .51 - 9.6, -20) : length(z - float2(0, -3.4)) - 10.2; d = z.y > -3.4 + 5.2 ? abs(z.x) * .86 + (z.y + 3.4) * .51 - 10.2 : length(z + float2(0, 3.4)) - 10.2; d *= s; float o = i.f.w > .5 ? 3.0 : 1.8; float3 c = lerp(T, 1, .75 * CUT(length(z - float2(-3.6, -2.4)) * s - 2.3 * s)); c = lerp(c, SRGB(20, 62, 104), CUT(-(d + .3))); return half4(Safe(c), CUT(d - o) * A_); }
            }
        #endif
            ENDHLSL
        }
    }
}
