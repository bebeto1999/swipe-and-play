// The earth cut open, as an old hand-coloured engraving: lines of ink whose weight makes the shade, thin washes of colour, and strong colour only for what is found.
// _Fx.z: 1 the earth, 2 nugget, 3 gem, 4 oil can, 5 rock, 6 the machine, 7 a miner, 8 treasure (x which), 9 worm, 10 a card, 11 head frame, 12 compass, 13 magnet, 14 house, 15 rays. _Fx.x, _Fx.y: movement and seed; w: flash.
Shader "Sap/IdleMine"
{
    Properties { [HideInInspector] _Src("Src", Float) = 1 [HideInInspector] _Dst("Dst", Float) = 0 [HideInInspector] _Zw("Zw", Float) = 1 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
    TEXTURE2D(_ImDug); SAMPLER(sampler_ImDug); float4 _ImAt; /* depth at the middle of the picture, seconds, lamp's reach, 0 */ float4 _ImMe; /* the machine: x, y on the picture, hurt, lamp 0..1 */
    static const float3 INK = float3(.030, .017, .010), PAPER = float3(.86, .75, .54); static const float2 SUN = float2(-.6, .8);
    float Ln(float u, float aa, float w) { float l = abs(frac(u) - .5) * 2; return 1 - smoothstep(w - aa, w + aa, l); }
    float Hatch(float2 p, float a, float f, float w, float px, float n) { float s, c; sincos(a, s, c); return Ln((p.y * c - p.x * s) * f + n, px * f * 2.1, w) * saturate(w * 14); }
    float Dug(float2 q) { return SAMPLE_TEXTURE2D_LOD(_ImDug, sampler_ImDug, float2((q.x + 5.25) / 10.5, q.y / 24), 0).r; }
    float Bx(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float Sg(float2 p, float2 a, float2 b, float r) { float2 e = b - a, q = p - a; return length(q - e * saturate(dot(q, e) / dot(e, e))) - r; }
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Off Blend [_Src] [_Dst] ZWrite [_Zw]
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap
            struct V { float4 cs : SV_POSITION; float2 ws : TEXCOORD0; float2 os : TEXCOORD1; half4 t : COLOR; float4 f : TEXCOORD2; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 w = TransformObjectToWorld(i.pos); o.ws = w.xy; o.os = i.pos.xy * 2; o.cs = TransformWorldToHClip(w); o.t = half4(Lin(t.rgb), t.a); return o; }
            float3 Earth(float2 ws)
            {
                float px = fwidth(ws.x), time = _ImAt.y; float2 q = float2(ws.x, _ImAt.x - ws.y); float n1 = Noise3(float3(q * .42, 1)), n2 = Noise3(float3(q * 1.7, 5)), n3 = Noise3(float3(q * 7, 9)); float3 c; float ink = 0;
                float ground = q.y + (Noise3(float3(q.x * .8, 3, 3)) - .5) * .5;
                if (ground < 0)
                {
                    // the sky in level lines, closer near the ground, and hills
                    c = PAPER * (.94 + .08 * n1); float sun = length(ws - float2(-2.7, _ImAt.x + 5.2)); ink = Hatch(q, .02, 3.2, .05 + .14 * saturate(1 + q.y / 9) * smoothstep(.35, .65, n1), px, n1 * .8) * smoothstep(1.3, 2.4, sun); float hill = 1.7 + 1.1 * sin(q.x * .55 + 1) + .3 * sin(q.x * 1.7); float dh = -q.y - hill; if (dh < 0) { c = lerp(PAPER, float3(.42, .47, .26), .5); ink = max(Hatch(q, .5 + .3 * sin(q.x * .55 + 1), 4.5, .10 + .25 * saturate(q.x * .1 + .5), px, n2 * .5), 1 - smoothstep(.03, .03 + px, abs(dh))); }
                    float2 a = ws - float2(-2.7, _ImAt.x + 5.2); float an = atan2(a.y, a.x); if (dh >= 0) { if (sun < .75) { c = lerp(c, float3(.85, .42, .06), .75); } ink = max(ink, max(1 - smoothstep(.025, .025 + px, abs(sun - .75)), Ln(an * 24 / 6.2832, .12, .16) * step(.9, sun) * step(sun, 1.25 + .3 * step(.5, frac(an * 12 / 6.2832))))); }
                }
                else
                {
                    float yb = q.y + (n1 - .5) * 1.7; int z = clamp((int)floor(yb / 80), 0, 5); float zb = abs(yb - round(yb / 80) * 80); if (yb < 40) zb = 9; float w = .10 + .17 * n1; 
                    if (z == 0) { c = float3(.70, .50, .25); ink = Hatch(q, .06, 4.6, w, px, n1 * 2.2 + n3 * .12); float2 g = q / 1.25, id = floor(g); float r = Hash21(id); float2 o = frac(g) - .5 - (float2(r, frac(r * 7.3)) - .5) * .5; float d = length(o * float2(1, 1.35)) - .07 - .12 * frac(r * 13); if (r > .45) { if (d < 0) { ink = .25 * step(0, dot(o, float2(1, 1))); } ink = max(ink, 1 - smoothstep(.022, .022 + px, abs(d) * 1.25)); } }
                    else if (z == 1) { c = float3(.79, .62, .33); float2 g = q * 4.2; g.x += .5 * fmod(floor(g.y), 2); float2 id = floor(g); float r = Hash21(id); float2 o = frac(g) - .5 - (float2(r, frac(r * 9.7)) - .5) * .55; ink = 1 - smoothstep(0, px * 5, length(o) - (.07 + .16 * smoothstep(.3, .75, n1))); ink = max(ink, Hatch(q, .16 * sin(q.x * .35), .75, .035, px, n1 * 1.8)); }
                    else if (z == 2) { c = float3(.60, .60, .40); float row = floor(q.y / .85); float2 b = float2(frac(q.x / 2.1 + row * .5 + .2 * Hash21(float2(row, 3))), frac(q.y / .85)); float e = min(min(b.x, 1 - b.x) * 2.1, min(b.y, 1 - b.y) * .85) + (n3 - .5) * .05; ink = 1 - smoothstep(.02, .02 + px, e); float r = Hash21(float2(floor(q.x / 2.1 + row * .5 + .2 * Hash21(float2(row, 3))), row)); ink = max(ink, Hatch(q, .75, 5, r > .55 ? .24 : .07 * step(.25, r), px, n3 * .15) * step(.07, e)); }
                    else if (z == 3) { c = float3(.40, .37, .33); ink = max(Hatch(q, -.55, 5.2, .24 + .26 * n1, px, n2 * .5), Hatch(q, .08, .9, .10, px, n1 * 2)); }
                    else if (z == 4) { c = float3(.50, .37, .39); float col = q.x / .95 + .12 * sin(q.y * .5); float cf = frac(col), r = Hash21(float2(floor(col), 7)); float br = frac(q.y / 2.7 + r); ink = max(1 - smoothstep(.02, .02 + px, min(cf, 1 - cf) * .95), 1 - smoothstep(.02, .02 + px, abs(br - .5 - (cf - .5) * (cf - .5) * .35) * 2.7)); ink = max(ink, Ln(q.x * 7.5, px * 16, .46 * smoothstep(.45, 1, cf))); }
                    else { c = float3(.64, .31, .20); ink = max(Hatch(q, .7, 4.6, .16 + .2 * n1, px, n2 * .4), Hatch(q, -.7, 4.6, .10 + .22 * n1, px, n2 * .4)); float cr = abs(Noise3(float3(q * .8, 21)) - .5); float hot = 1 - smoothstep(.012, .03, cr); c = lerp(c, float3(1.1, .28, .03) * (.8 + .3 * sin(time * 3 + q.y)), hot); ink *= 1 - hot; }
                    c *= .93 + .16 * n2; ink = max(ink, 1 - smoothstep(.07, .07 + px, zb)); ink = max(ink, 1 - smoothstep(.022, .022 + px, abs(zb - .2))); ink = max(ink, 1 - smoothstep(.05, .05 + px, ground)); ink *= .82;
                }
                // the shaft and the galleries: bare paper, a firm edge, short strokes round it, shade on the side away from the light
                float f = Dug(q); float af = px * 1.9; if (ground > 0) ink = max(ink, Hatch(q, .95, 6.5, .62 * smoothstep(.02, .5, f), px, 0) * .9); float in_ = smoothstep(.5 - af, .5 + af, f); if (ground > -.2) { float lit = smoothstep(4.5, .5, length(ws - _ImMe.xy)) * _ImMe.w; float3 pc = lerp(PAPER * 1.05, float3(1.0, .80, .36), .75 * lit); float sh = Dug(q + float2(-.20, -.16)); float pi_ = Hatch(q, .95, 7.5, .55 * smoothstep(.62, .25, sh), px, 0) * .8; c = lerp(c, pc, in_); ink = lerp(ink, pi_, in_); ink = max(ink, 1 - smoothstep(.075, .075 + af, abs(f - .5))); }
                // beyond the lamp's reach the strokes close up
                float far = smoothstep(_ImAt.z, _ImAt.z + 4.5, length((ws - _ImMe.xy) * float2(1, .85))) * step(0, ground); ink = max(ink, max(Hatch(q, .8, 5.4, far * .75, px, 0), Hatch(q, -.8, 5.4, saturate(far * 1.6 - .6) * .7, px, 0)) * .95); c *= 1 - .40 * far;
                // the scale along the edge
                float ex = ws.x + 5.0; if (ex < .24 && q.y > 0) { float s = step(.5, frac(q.y / 10)); c = lerp(PAPER, INK, s); ink = 1 - smoothstep(.025, .025 + px, abs(ex - .22)); }
                c = lerp(c, INK, saturate(ink)); return lerp(c, float3(.8, .08, .03), .22 * _ImMe.z);
            }
            half4 Out(float3 c, float d, float px, float a) { return half4(Safe(c), saturate(.5 - d / px) * a); }
            half4 frag(V i) : SV_Target
            {
                float k = i.f.z; if (k < 1.5) return half4(Safe(Earth(i.ws)), 1);
                float2 p = i.os; float px = fwidth(p.x) * 1.1, time = _ImAt.y, r = length(p), an = atan2(p.y, p.x); float3 c = i.t.rgb; float d, ink = 0, lw = px * 1.5 + .035; float hs = Hatch(p, .8, 5, .55, px, 0);
                if (k < 2.5) { float s = i.f.x; d = r - (.74 + .09 * cos(3 * an + s) + .06 * cos(5 * an + s * 2.3)); float side = dot(p, SUN); ink = hs * step(side, -.12) * .8; c = lerp(c, 1, .65 * smoothstep(.16, .12, length(p - float2(-.24, .28)))); ink = max(ink, (1 - smoothstep(.02, .02 + px, abs(p.x * .5 + p.y + .1 * sin(s)))) * .5); }
                else if (k < 3.5) { d = max(dot(abs(p), float2(.76, .65)) - .60, p.y - .50); float t = p.y - .18; ink = 1 - smoothstep(.02, .02 + px, abs(t)); if (t < 0) ink = max(ink, 1 - smoothstep(.02, .02 + px, abs(abs(p.x) - .36 * (p.y + .92) / 1.1))); c *= t > 0 ? 1.45 : abs(p.x) < .36 * (p.y + .92) / 1.1 ? 1.15 : .62; float sp = frac(time * .6 + i.f.x) * 3 - 1.5; c = lerp(c, 1.2, .8 * smoothstep(.14, .05, abs(p.x + p.y * .5 - sp))); }
                else if (k < 4.5) { d = min(min(max(abs(p.x + .08) - .52 + .10 * p.y, abs(p.y + .22) - .50), Sg(p, float2(.36, -.02), float2(.84, .56), .09)), min(Bx(p - float2(-.08, .42), float2(.18, .16), .05), abs(length(p - float2(-.52, .12)) - .24) - .06)); ink = hs * step(.16, p.x) * step(p.y, .26) * .7; ink = max(ink, 1 - smoothstep(.02, .02 + px, abs(p.y - .24) + step(.42, abs(p.x + .08)))); float dr = max(length(p - float2(-.08, -.30)) - .20, 0); float tip = Sg(p, float2(-.08, -.28), float2(-.08, .06), .02 + .16 * saturate(.35 - p.y * .8)); if (tip < 0) { c = float3(.03, .02, .012); ink = 0; } }
                else if (k < 5.5) { float s = i.f.x; d = r - (.82 + .09 * cos(3 * an + s) + .05 * cos(7 * an + s * 3) + .03 * cos(11 * an)); c = float3(.17, .135, .105); float lit = dot(p, SUN) + .3 * Noise3(float3(p * 3, s)); c = lerp(c, float3(.55, .47, .36), smoothstep(.20, .45, lit)); ink = Hatch(p, .8, 4.5, .75 - .7 * smoothstep(-.3, .5, lit), px, 0); float cr = abs(p.x * .7 + p.y * .4 + .22 * sin(p.y * 5 + s)); ink = max(ink, 1 - smoothstep(.02, .02 + px, cr)); lw *= 1.5; }
                else if (k < 6.5)
                {
                    // boiler on top, screw below, a miner at the window
                    float2 q = p; float cone = max(abs(q.x) - .60 * saturate((q.y + 1.0) / .85), max(-q.y - 1.0, q.y + .15)); float body = Bx(q - float2(0, .24), float2(.56, .40), .16), chim = Bx(q - float2(.30, .80), float2(.11, .20), .02), cap = Bx(q - float2(.30, .97), float2(.17, .04), .02), lamp = length(q - float2(-.36, .76)) - .15, wh = min(length(q - float2(-.62, .02)), length(q - float2(.62, .02))) - .16; d = min(min(min(cone, body), min(chim, cap)), min(lamp, wh)); float e = 0;
                    if (body < 0) { c = i.t.rgb; ink = hs * step(.30, q.x) * .7; float win = length(q - float2(-.06, .28)) - .27; if (win < 0) { c = float3(1, .80, .36); float face = length(q - float2(-.06, .20)) - .16, hat = max(length(q - float2(-.06, .28)) - .19, .28 - q.y); ink = 0; if (face < 0) { c = float3(.80, .47, .28); ink = max(1 - smoothstep(.03, .03 + px, length(float2(abs(q.x + .06) - .06, q.y - .22))), 1 - smoothstep(.035, .035 + px, length((q - float2(-.06, .125)) * float2(.35, 1)))); } if (hat < 0) { c = float3(.05, .10, .20); } e = 1 - smoothstep(.02, .02 + px, abs(face)); } ink = max(max(ink, e), 1 - smoothstep(.035, .035 + px, abs(win))); float2 rv = float2(abs(q.x) - .46, abs(q.y - .24) - .30); ink = max(ink, 1 - smoothstep(.03, .03 + px, length(rv))); }
                    else if (cone < 0) { c = float3(.66, .64, .58); float u = q.y * 3.4 + q.x * 1.5 + i.f.x; ink = Ln(u, px * 9, .26); ink = max(ink, hs * step(.16, q.x / max(.05, q.y + 1.0)) * .6); }
                    else if (lamp < 0) { c = float3(1.1, .82, .25); } else if (wh < 0) { c = float3(.10, .07, .05); } else c = float3(.13, .10, .08); float o = min(min(abs(body), abs(cone)), min(min(abs(chim), abs(cap)), min(abs(lamp), abs(wh)))); ink = max(ink, step(o, .5) * (1 - smoothstep(.028, .028 + px, o)));
                }
                else if (k < 7.5)
                {
                    float2 q = float2(p.x * i.f.y, p.y); float st = sin(i.f.x) * .16; float hat = max(length(q - float2(0, .42)) - .36, .44 - q.y), rim = Bx(q - float2(.06, .43), float2(.44, .05), .04), head = length(q - float2(0, .28)) - .27, body = Bx(q - float2(0, -.22), float2(.27, .34), .12), l1 = Sg(q, float2(-.12, -.5), float2(-.16 - st, -.88), .10), l2 = Sg(q, float2(.12, -.5), float2(.16 + st, -.88), .10); float pa = .5 + .7 * sin(i.f.x * 1.3); float2 h0 = float2(.18, -.10), h1 = h0 + float2(cos(pa), sin(pa)) * .66; float arm = Sg(q, h0, h1, .055); float2 dir = float2(-sin(pa), cos(pa)); float pick = Sg(q, h1 - dir * .30, h1 + dir * .30, .06); d = min(min(min(hat, rim), min(head, body)), min(min(l1, l2), min(arm, pick)));
                    c = float3(.13, .10, .08); if (pick < 0) c = float3(.20, .19, .18); else if (arm < 0) c = float3(.36, .20, .08); else if (hat < 0 || rim < 0) c = float3(.90, .55, .05); else if (head < 0) { c = float3(.80, .47, .28); ink = max(1 - smoothstep(.04, .04 + px, length(q - float2(.12, .30))), 1 - smoothstep(0, px, length((q - float2(.12, .12)) * float2(.6, 1)) - .10)); } else if (body < 0) c = i.t.rgb; float o = min(min(abs(hat), abs(head)), min(abs(body), abs(rim))); ink = max(ink, 1 - smoothstep(.03, .03 + px, o));
                }
                else if (k < 8.5)
                {
                    int id = (int)(i.f.x + .5); if (id == 0) { float wd = .16 + .40 * smoothstep(-.9, -.1, p.y) * smoothstep(.62, .2, p.y); d = min(min(max(abs(p.x) - wd, abs(p.y + .05) - .75), Bx(p - float2(0, .74), float2(.27, .06), .03)), abs(length(float2(abs(p.x) - .30, p.y - .42)) - .20) - .05); ink = max(Ln(p.y * 2.6, px * 5, .16) * step(abs(p.y), .45), hs * step(.2, p.x) * .7); float zg = abs(frac(p.x * 3) - .5) * .3; ink = max(ink, step(abs(p.y - .02 - zg), .035)); }
                    else if (id == 1) { d = r - .84; float sp = an / 6.2832 + log(max(r, .06)) * 1.35; ink = Ln(sp, .05, .10); ink = max(ink, Ln(an * 28 / 6.2832 + r * 2, .10, .28) * step(.2, r) * .8); c *= .8 + .5 * frac(sp + .5); }
                    else if (id == 2) { d = length(p * float2(1.35, 1)) - .88; float ax = abs(p.x); ink = max(1 - smoothstep(.02, .02 + px, abs(ax - .20)), Ln(p.y * 4.5 + ax * 1.2, px * 9, .20) * step(p.y, .36)); ink = max(ink, 1 - smoothstep(.02, .02 + px, abs(p.y - .36 + ax * .3))); ink = max(ink, 1 - smoothstep(.07, .07 + px, length(float2(ax - .34, p.y - .56)))); }
                    else if (id == 3) { float2 q = p; float hd = length((q - float2(-.56, 0)) * float2(.9, 1.15)) - .30; float sp = Sg(q, float2(-.4, 0), float2(.66, 0), .045); float rib = max(abs(q.y) - .42 * smoothstep(.75, -.2, q.x), max(-.24 - q.x, q.x - .52)); float ribs = max(rib, (abs(frac(q.x * 5.5 + abs(q.y) * 1.3) - .5) - .19) * .18); float tail = max(abs(q.y) - (q.x - .56) * 1.3, max(.56 - q.x, q.x - .90)); d = min(min(hd, sp), min(ribs, tail)); ink = 1 - smoothstep(.07, .07 + px, length(q - float2(-.62, .06))); lw *= .8; }
                    else if (id == 4) { float2 q = p; float sk = length((q - float2(-.22, .22)) * float2(1, 1.1)) - .52, sn = Bx(q - float2(.38, .06), float2(.46, .24), .14), jaw = Bx(q - float2(.24, -.46), float2(.56, .13), .08); d = min(min(sk, sn), jaw); float te = max(abs(q.y + .26) - .10, max(-.02 - q.x, q.x - .78)); float t2 = max(te, abs(frac(q.x * 5) - .5) * .4 - .15 + (q.y + .26) * .4); d = min(d, t2); ink = max(1 - smoothstep(.16, .16 + px, length(q - float2(-.18, .30))), 1 - smoothstep(.06, .06 + px, length((q - float2(.66, .18)) * float2(.7, 1)))); ink = max(ink, hs * step(q.y + q.x * .3, -.1) * .5); }
                    else { float2 q = float2(abs(p.x), p.y + .80) / 1.5; if (q.x + q.y > 1) d = (length(q - float2(.25, .75)) - .35355) * 1.5; else { float2 a = q - float2(0, 1), b = q - .5 * max(q.x + q.y, 0); d = sqrt(min(dot(a, a), dot(b, b))) * sign(q.x - q.y) * 1.5; } ink = max(1 - smoothstep(.02, .02 + px, abs(p.x - p.y * .3)), 1 - smoothstep(.02, .02 + px, abs(p.x * .5 + p.y - .1))); c *= (p.x - p.y * .3 > 0 ? .7 : 1.2) * (p.x * .5 + p.y > .1 ? 1.25 : .9); }
                }
                else if (k < 9.5) { d = r - .82; c = float3(.075, .055, .05); float ring = Ln(p.x * i.f.y * 1.5 + .25, px * 3, .22); c = lerp(c, float3(.62, .52, .38), ring * .8); if (i.f.x > .5) { float2 q = float2(p.x * i.f.y, p.y); float m = max(length(q - float2(.34, 0)) - .42, -(abs(q.y) * 1.2 - .05 - .0)); m = length(q - float2(.40, -.06)) - .34; c = float3(.075, .055, .05); if (m < 0) { c = float3(.62, .05, .03); float t = abs(frac(atan2(q.y + .06, q.x - .40) * 1.6) - .5) * .32; if (length(q - float2(.40, -.06)) > .20 + t) c = float3(.85, .78, .62); } float ey = length(q - float2(-.08, .42)) - .15; if (ey < 0) c = ey < -.07 ? float3(.02, .01, .01) : float3(1, .82, .3); } }
                else if (k < 10.5) { float2 s = i.f.xy, q = p * s; float dq = Bx(q, s, .16); px = fwidth(q.x) * 1.1; c = PAPER * 1.08 * (.95 + .1 * Noise3(float3(q * 3, 2))); ink = max(1 - smoothstep(.035, .035 + px, abs(dq + .05)), 1 - smoothstep(.015, .015 + px, abs(dq + .15))); c = lerp(c, float3(1, .72, .22), i.f.w); return Out(lerp(c, INK, ink), dq, px, i.t.a); }
                else if (k < 11.5) { float2 q = p; float ax = abs(q.x); d = min(min(Sg(q, float2(-.62, -1), float2(-.10, .62), .05), Sg(q, float2(.62, -1), float2(.10, .62), .05)), min(Bx(q - float2(0, .62), float2(.34, .05), .01), min(Bx(q - float2(0, -.05), float2(.30, .04), .01), Bx(q - float2(0, -.52), float2(.46, .04), .01)))); d = min(d, min(Sg(q, float2(-.44, -.50), float2(.30, -.05), .03), Sg(q, float2(.44, -.50), float2(-.30, -.05), .03))); float w = length(q - float2(0, .74)); d = min(d, min(abs(w - .21) - .035, max(w - .21, abs(sin(atan2(q.y - .74, q.x) * 2 + i.f.x)) * w - .03))); c = float3(.30, .16, .07); lw *= .7; }
                else if (k < 12.5) { float a4 = abs(frac(an / 1.5708 + .5) - .5) * 1.5708, a8 = abs(frac(an / 1.5708) - .5) * 1.5708; float s4 = r * sin(a4 + .22) - .19 * (1 - r / .95) - r * .22, st4 = r * (abs(tan(a4)) * .9 + .22) - .21, st8 = r * (abs(tan(a8)) * .9 + .30) - .19; d = min(st4, st8); d = min(d, abs(r - .62) - .012); c = st4 < 0 ? (sin(an * 4) > 0 ? INK : float3(.72, .10, .05)) : PAPER; lw *= .6; }
                else if (k < 13.5) { float ar = abs(length(p - float2(0, .10)) - .52) - .19; d = min(max(ar, -p.y + .10), max(Bx(float2(abs(p.x) - .52, p.y + .28), float2(.19, .40), .02), -1)); c = p.y < -.42 ? PAPER : float3(.75, .06, .03); }
                else if (k < 14.5) { float2 q = p; float wall = Bx(q - float2(0, -.55), float2(.62, .45), .01), roof = max(abs(q.x) * .75 + q.y - .55, -.12 - q.y), ch = Bx(q - float2(.36, .34), float2(.09, .26), .01); d = min(min(wall, roof), ch); c = roof < 0 ? float3(.55, .14, .07) : PAPER * .95; ink = roof < 0 ? Ln(q.y * 5, px * 11, .20) : hs * step(.2, q.x) * .7; float dr = Bx(q - float2(-.15, -.72), float2(.13, .28), .01), wn = Bx(q - float2(.28, -.48), float2(.11, .13), .01); if (min(dr, wn) < 0) { c = INK; } ink = max(ink, 1 - smoothstep(.02, .02 + px, abs(roof))); }
                else { float ry = Ln(an * 16 / 6.2832 + time * .12, .10, .5); float a = ry * smoothstep(1, .3, r) * smoothstep(.2, .4, r); return half4(Safe(c), a * i.t.a); }
                ink = max(ink, 1 - smoothstep(lw * .5, lw * .5 + px, abs(d + lw * .4))); c = lerp(c, INK, saturate(ink)); c = lerp(c, float3(1, .92, .7), i.f.w); return Out(c, d, px, i.t.a);
            }
            ENDHLSL
        }
    }
}
