// A Greek vase, painted. GROUND: clay below the front line, black glaze above it, the key pattern on the line, the friezes round the picture, and the cracks. FIG: one fighter, drawn from strokes: legs, coat, helmet, shield with as many dots as his rank. Without a word: discs, rings, coins, strokes, the horn.
Shader "Sap/ArmyMerge"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _AmNow, _AmView, _AmHit; /* now: seconds, the front line (points from above), cracks 0 to 1, how far the key pattern has run; view: height, top frieze, bottom frieze; hit: where it cracks */
    static const float3 CLAY = float3(.66, .205, .050), GLAZE = float3(.0105, .0075, .0075), SLIP = float3(.86, .74, .55);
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
            #pragma multi_compile_local_fragment _ GROUND FIG
            struct V { float4 cs : SV_POSITION; float2 px : TEXCOORD0; float2 p : TEXCOORD1; half4 c : COLOR; float4 f : TEXCOORD2; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _AmView.x * .5 - ws.y / .02); o.p = i.pos.xy * 2; o.cs = TransformWorldToHClip(ws); o.c = half4(Lin(t.rgb), t.a); return o; }
            /* the vase is round: light from the left, dark at the edges */
            float Round(float x) { float a = (x / 412 - .40) * 2.5; return .55 + .47 * cos(a); }
            float Gloss(float2 p) { float a = (p.x - 70) / 17; return exp(-a * a) * .55 * (.55 + .45 * Noise3(float3(p.x * .05, p.y * .012, 2))); }
        #if defined(GROUND)
            float Key(float2 u) { u.x = u.x - 24 * floor(u.x / 24); float2 c = floor(u / 4); if (c.y < 0 || c.y > 4) return 0; if (c.y < .5 || c.x < .5) return 1; if (c.y > 3.5 && c.x < 4.5) return 1; if (abs(c.x - 4) < .5 && c.y > 1.5) return 1; return abs(c.y - 2) < .5 && c.x > 1.5 && c.x < 4.5 ? 1 : 0; }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.y) + 1e-4; float d = p.y - _AmNow.y; float n = Noise3(float3(p * .035, 1)), f = Noise3(float3(p * .55, 4)); float ca = saturate(.5 + d / w);
                float3 clay = CLAY * (.86 + .22 * n + .10 * f) * (1 - .10 * smoothstep(.62, .75, Noise3(float3(p.x * .02, p.y * .22, 9)))); float3 glaze = GLAZE * (1 + .5 * n);
                float b = abs(d); float key = b < 13 ? Key(float2(p.x + _AmNow.w, 10 - d)) : 0; float3 c = lerp(glaze, clay, ca); float band = saturate(.5 - (b - 17) / w); c = lerp(c, glaze, band); c = lerp(c, clay, band * max(key * step(b, 10.01), saturate(.5 - (abs(b - 14) - 1) / w)));
                /* friezes: tongues above, rays below; between frieze and rim it is all glaze */
                float t = p.y - _AmView.y; if (t < 20) { c = glaze; float x = p.x - 14 * floor(p.x / 14) - 7; float to = length(float2(x, max(0, t - 8))) - 4.6; float in_ = t > 0 ? saturate(.5 - to / w) : 0; c = lerp(c, fmod(floor(p.x / 14), 2) < .5 ? clay : float3(.32, .028, .020), in_); c = lerp(c, clay, saturate(.5 - (abs(t - 18) - 1) / w) + saturate(.5 - (abs(t + 2) - 1) / w)); }
                float r = _AmView.z - p.y; if (r < 26) { float x = abs(p.x - 20.6 * floor(p.x / 20.6) - 10.3); float ray = saturate(.5 - (x - r * .40) / (w * 1.2)); c = lerp(clay, glaze, 1 - ray * step(0, r)); c = lerp(c, clay, saturate(.5 - (abs(r - 25) - 1) / w)); if (r < 0) c = glaze; c = lerp(c, clay, saturate(.5 - (abs(r + 4) - 1) / w)); }
                float dark = 1 - saturate((c.r - .05) * 4); c *= Round(p.x); c += Gloss(p) * lerp(float3(.050, .030, .020), float3(.085, .095, .12), dark);
                if (_AmNow.z > 0) { float2 q = p + 9 * (float2(Noise3(float3(p * .05, 3)), Noise3(float3(p * .05, 8))) - .5); float2 o = q - _AmHit.xy; float R = length(o), a = atan2(o.y, o.x) / 6.2831853 * 11; float2 g = floor(q / 62); float e = min(abs(frac(a + .35 * sin(R * .025)) - .5) * R * .55, min(abs(R - 95 - 14 * sin(a * 2)), abs(R - 230 - 26 * sin(a * 3.1)))); float on = step(R, _AmNow.z * 700); c *= 1 - on * .92 * saturate(1.6 - e / 1.1); c += on * float3(.20, .09, .04) * saturate(1 - abs(e - 2.4)) * .8; c *= 1 - on * .16 * Hash21(float2(floor(a + .35 * sin(R * .025) + .5), step(95, R) + step(230, R))); }
                return half4(Safe(c), 1);
            }
        #elif defined(FIG)
            float Seg(float2 p, float2 a, float2 b, float ra, float rb) { float2 d = b - a; float h = saturate(dot(p - a, d) / max(1e-5, dot(d, d))); return length(p - a - d * h) - lerp(ra, rb, h); }
            /* one painted part: filled, with the fine line scratched just inside its edge */
            void Part(inout float4 c, inout float all, float d, float3 ink, float3 cut, float w) { float a = saturate(.5 - d / w); c.rgb = lerp(c.rgb, ink, a); c.rgb = lerp(c.rgb, cut, a * saturate(.5 - (abs(d + .030) - .012) / w)); c.a = max(c.a, a); all = min(all, d); }
            half4 frag(V i) : SV_Target
            {
                float2 q = i.p * 1.25; float w = fwidth(i.p.y) * 1.25 + 1e-4; float foe = step(3.5, i.f.x), kind = i.f.x - 4 * foe, tier = floor(i.f.w + .01), flash = (i.f.w - tier) * 1.05, act = i.f.z, ph = i.f.y; float go = step(0, ph), s = sin(ph) * go; float3 ink = foe > .5 ? CLAY * 1.12 : GLAZE, cut = foe > .5 ? GLAZE : CLAY * 1.25, acc = i.c.rgb; float big = kind > 1.5 ? 1.5 : 1;
                float4 c = float4(cut, 0); float all = 9; float thr = sin(saturate(act) * 3.14159); thr *= abs(kind - 1) < .5 ? .15 : 1; float2 up = float2(thr * .12, abs(cos(ph)) * go * .05); float2 hip = float2(thr * .05, -.24) + up * .5;
                /* legs: two strokes and a foot each, bent at the knee */
                float t2 = -.36 - s * .62 - thr * .25, t1 = .34 + s * .62 + thr * .22; float2 k2 = hip + .36 * float2(sin(t2), -cos(t2)); float b2 = t2 - .30 - .5 * saturate(-s) * go; float2 f2 = k2 + .38 * float2(sin(b2), -cos(b2)); float2 k1 = hip + .36 * float2(sin(t1), -cos(t1)); float b1 = t1 - .38 - .5 * saturate(s) * go; float2 f1 = k1 + .38 * float2(sin(b1), -cos(b1));
                float d2 = min(min(Seg(q, hip, k2, .13 * big, .085 * big), Seg(q, k2, f2, .085 * big, .05 * big)), Seg(q, f2, f2 + float2(.13, -.01), .045 * big, .03)); float d1 = min(min(Seg(q, hip, k1, .13 * big, .085 * big), Seg(q, k1, f1, .085 * big, .05 * big)), Seg(q, f1, f1 + float2(.13, -.01), .045 * big, .03)); Part(c, all, d2, ink, cut, w);
                float2 o = q - up; if (kind < .5) Part(c, all, min(Seg(o, float2(-.72 + thr * .42, .60), float2(.86 + thr * .42, .44), .020, .020), Seg(o, float2(.86 + thr * .42, .44), float2(1.06 + thr * .10, .42 + .02 * (1 - thr)), .055, .004)), ink, ink, w);
                Part(c, all, d1, ink, cut, w); float coat = max(abs(o.x - .0) - (.17 + .10 * saturate(.05 - o.y)) * big, max(o.y - .02, -.36 - o.y)) - .02; Part(c, all, min(coat, Seg(o, float2(0, -.08), float2(.03, .34), .17 * big, .19 * big)), ink, cut, w); c.rgb = lerp(c.rgb, acc, saturate(.5 - (abs(o.y + .27) - .035) / w) * saturate(.5 - (coat + .03) / w));
                if (kind < .5)
                {
                    /* the crest is a brush of horsehair, longer for a higher rank */
                    float2 h = o - float2(.06, .62); float R = length(h - float2(-.02, .02)); float an = atan2(h.y, h.x); float lo = 2.3 + .10 * tier; float cr = max(abs(R - .275) - .060, max(-an + .55, an - lo)); if (an < -1.57) cr = max(abs(R - .275) - .060, an + 6.2831853 - lo); Part(c, all, cr, acc, ink, w); c.rgb = lerp(c.rgb, ink, saturate(.5 - (cr + .02) / w) * step(.55, frac(an * 4.2))); Part(c, all, Seg(o, float2(.03, .48), float2(.06, .62), .10, .10), ink, cut, w); Part(c, all, min(length(h) - .185, Seg(h, float2(.13, .02), float2(.155, -.17), .055, .03)), ink, cut, w); c.rgb = lerp(c.rgb, cut, saturate(.5 - (length((h - float2(.085, .0)) * float2(1, 1.7)) - .040) / w));
                    Part(c, all, Seg(o, float2(-.02, .36), float2(-.12 + thr * .42, .53), .07, .05), ink, cut, w);
                }
                else if (kind < 1.5)
                {
                    float pull = act > 0 ? (act < .25 ? 0 : (act - .25) * .7) : .52; Part(c, all, Seg(o, float2(-.24, .36), float2(-.40, .02), .085, .06), acc, ink, w); Part(c, all, Seg(o, float2(.03, .48), float2(.06, .62), .09, .09), ink, cut, w); float2 h = o - float2(.07, .62); Part(c, all, min(length(h) - .155, min(Seg(h, float2(-.02, .08), float2(-.20, .33), .13, .02), Seg(h, float2(-.06, .0), float2(-.17, -.18), .07, .02))), ink, cut, w); c.rgb = lerp(c.rgb, acc, saturate(.5 - (abs(dot(h, float2(.35, .94)) - .075) - .030) / w) * saturate(.5 - (length(h) - .16) / w)); c.rgb = lerp(c.rgb, cut, saturate(.5 - (length((h - float2(.075, -.01)) * float2(1, 1.7)) - .035) / w));
                    float2 g = o - float2(.30, .34), bw = g + float2(.10, 0); float bo = max(abs(length(bw) - .44) - .032, .10 - bw.x); float2 nock = float2(.46 - .52 * pull - .42, 0); float st = min(Seg(g, float2(.0, .42), nock, .010, .010), Seg(g, float2(.0, -.42), nock, .010, .010)); Part(c, all, min(st, act > 0 && act < .25 ? 9 : Seg(g, nock, nock + float2(.62, 0), .014, .014)), ink, ink, w); Part(c, all, bo, ink, cut, w); Part(c, all, Seg(o, float2(.05, .33), float2(.60, .34), .065, .045), ink, cut, w); Part(c, all, Seg(o, float2(-.02, .36), float2(.30, .36) + nock, .07, .05), ink, cut, w);
                }
                else
                {
                    /* the bull of the maze, with a club */
                    float2 h = o - float2(.12, .56); float sw = act <= 0 ? 1.15 : act < .45 ? 1.15 + act * 1.8 : lerp(-.4, 1.15, (act - .45) / .55); float2 hand = float2(.46, .16), dir = float2(cos(sw), sin(sw)); Part(c, all, Seg(o, hand - dir * .12, hand + dir * .72, .045, .13), acc, ink, w); Part(c, all, min(Seg(h, float2(-.10, .20), float2(-.32, .32), .075, .055), Seg(h, float2(-.32, .32), float2(-.22, .54), .055, .005)), acc, ink, w); Part(c, all, min(Seg(h, float2(-.02, .04), float2(.34, -.10), .23, .12), Seg(h, float2(-.12, .06), float2(-.38, .10), .075, .02)), ink, cut, w); Part(c, all, min(Seg(h, float2(.08, .20), float2(.30, .32), .075, .055), Seg(h, float2(.30, .32), float2(.26, .54), .055, .005)), acc, ink, w); c.rgb = lerp(c.rgb, acc, saturate(.5 - (length(h - float2(.10, .06)) - .042) / w)); c.rgb = lerp(c.rgb, cut, saturate(.5 - (length(h - float2(.41, -.09)) - .022) / w)); Part(c, all, Seg(o, float2(.02, .30), hand, .12, .08), ink, cut, w);
                }
                if (kind < 1.5)
                {
                    float2 e = kind < .5 ? o - float2(.13, .10) : o - float2(.03, -.02); float R0 = kind < .5 ? .36 : .215, r = length(e); Part(c, all, r - R0, ink, ink, w); c.rgb = lerp(c.rgb, acc, saturate(.5 - (r - R0 * .84) / w)); float n = max(1, tier), k = floor(atan2(e.y, e.x) / 6.2831853 * n + .5) / n * 6.2831853; float ring = n < 1.5 ? 0 : R0 * .50; float dots = length(e - ring * float2(cos(k), sin(k))) - R0 * (n < 1.5 ? .26 : n < 6.5 ? .17 : .135); c.rgb = lerp(c.rgb, GLAZE, saturate(.5 - dots / w));
                }
                float halo = saturate(.5 - (all - .055) / w); c.rgb = lerp(cut, lerp(c.rgb, SLIP * 1.1, saturate(flash) * .72), c.a); c.a = halo; c.rgb *= Round(i.px.x) * 1.04; c.a *= i.c.a > .99 ? 1 : saturate((i.c.a * 1.15 - Noise3(float3(q * 5, 2))) * 12); return half4(Safe(c.rgb), c.a);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float2 p = i.p; float r = length(p), k = i.f.z, w = fwidth(r) + 1e-4; if (k < .5) return half4(i.c.rgb, i.c.a * saturate(.5 - (r - .96) / w)); if (k < 1.5) return half4(i.c.rgb, i.c.a * saturate(.5 - (abs(r - .88) - i.f.x) / w));
                if (k < 2.5) { float a = saturate(.5 - (r - .95) / w); float3 c = i.c.rgb * (.80 + .35 * saturate(dot(p, float2(-.6, .7)))); c = lerp(c, i.c.rgb * .35, saturate(.5 - (abs(r - .74) - .045) / w)); float an = atan2(p.x, p.y); c = lerp(c, i.c.rgb * .35, saturate(.5 - (r - .34 - .16 * cos(an * 5)) / w)); c = lerp(float3(.03, .012, .008), c, saturate(.5 - (r - .86) / w)); return half4(c, a * i.c.a); }
                if (k < 3.5) { /* how much of the clock is left */ float an = atan2(p.x, p.y) / 6.2831853; an = an < 0 ? an + 1 : an; return half4(i.c.rgb, i.c.a * saturate(.5 - (abs(r - .90) - .075) / w) * step(an, i.f.x)); }
                if (k < 4.5) { /* the horn: a ram's, blown from the left */ float a0 = 0; float2 q = p - float2(.05, .42); float R = length(q), an = atan2(q.y, q.x); float u = saturate((an + 3.1) / 3.0); float d = an < .05 ? abs(R - .62) - lerp(.05, .24, u) : 9; d = min(d, length(q - float2(-.63, .02)) - .085); float s = d; float wq = fwidth(p.x) + 1e-4; float a = saturate(.5 - s / wq); float3 c = i.c.rgb; c = lerp(c, GLAZE, saturate(.5 - (abs(frac(u * 6) - .5) - .06) / .04) * step(.1, u) * .8); return half4(c, a * i.c.a); }
                if (k < 5.5) { float d = max(abs(p.y) - .10 * saturate(1.2 - abs(p.x)), abs(p.x) - .98); float d2 = max(abs(p.y) - .55 * saturate(.98 - p.x), .62 - p.x); return half4(i.c.rgb, i.c.a * saturate(.5 - min(d, d2) / (fwidth(p.y) + 1e-4))); }
                if (k > 6.5) { float2 e = abs(p), we = fwidth(p) + 1e-4; float2 m = saturate(.5 + (1 - e) / we), n = saturate(.5 + (1 - 2.5 * we - e) / we); float in_ = n.x * n.y; return half4(lerp(SLIP, i.c.rgb, in_), i.c.a * m.x * m.y); }
                /* a hit: strokes of the brush all round */ float an2 = atan2(p.y, p.x) / 6.2831853 * 9; float ra = i.f.x; float d3 = max(abs(frac(an2) - .5) - .5 + .28 * saturate(1 - abs(r - ra) / .30), abs(r - ra) - .28); return half4(i.c.rgb, i.c.a * saturate(.5 - (abs(frac(an2) - .5) * r * .7 - .055 * saturate(1 - abs(r - ra) / .28)) / w) * step(abs(r - ra), .28));
            }
        #endif
            ENDHLSL
        }
    }
}
