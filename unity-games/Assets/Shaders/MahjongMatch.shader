// A tray of red lacquer in the evening. GROUND: the tray, the gold picture in it, the lamp's light. Without a word, by _Fx.z: 0 a tile (_Tint: picture, free, chosen, alpha; _Fx.w half its width), 1 a soft shadow, 2 gold dust, 3 the paper lamp, 4 the sign of a shuffle.
Shader "Sap/MahjongMatch"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _MjView, _MjPic, _MjBox; /* view: height, seconds, half a tile; picture: which, light running over it, moving, lamp; box: the mound's middle and half size */
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float Seg(float2 p, float2 a, float2 b) { float2 d = b - a, e = p - a; return length(e - d * saturate(dot(e, d) / dot(d, d))); }
    float Oval(float2 p, float2 r) { float a = length(p / r), b = length(p / (r * r)); return a * (a - 1) / max(b, 1e-3); }
    float2 Rot(float2 p, float a) { float s = sin(a), c = cos(a); return float2(p.x * c + p.y * s, -p.x * s + p.y * c); }
    float Leaf(float2 p, float l, float b) { /* a pointed leaf along y, l half its length, b half its width */ p = abs(p); float R = (l * l + b * b) / (2 * b); return length(p + float2(R - b, 0)) - R; }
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
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.c = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _MjView.x * .5 - ws.y / .02); o.q = i.pos.xy * o.f.xy; o.cs = TransformWorldToHClip(ws); return o; }
        #if defined(GROUND)
            /* the gold pictures, a hundred pixels to one: x their edge, y the lines cut into them */
            float2 Gold(float k, float2 p, float t)
            {
                float d = 9, l = 9;
                if (k < .5) { float fl = 1 - .16 * (.5 + .5 * sin(t * 3.4)); float2 q = float2(abs(p.x) / fl, p.y); float2 u = Rot(q - float2(.86, .72), -.75), v = Rot(q - float2(.66, -.72), .55); float up = Oval(u, float2(.62, 1.02)), lo = Oval(v, float2(.52, .74)), body = Seg(p, float2(0, -.62), float2(0, .62)) - .10; d = min(min(up, lo), body); l = min(abs(up + .13), abs(lo + .11)) - .018; float2 s = q - float2(0, .1); float an = atan2(s.y, s.x); l = min(l, max(abs(frac(an * 3.2) - .5) * length(s) * .31 - .012, max(min(up, lo) + .13, .55 - length(s)))); l = min(l, abs(length(q - float2(1.12, 1.04)) - .17) - .03); l = min(l, abs(length(q - float2(.80, -.86)) - .13) - .03); l = max(l, -(body - .05)); float2 a = q - float2(.02, .60); d = min(d, max(abs(length(a - float2(.52, .1)) - .50) - .025, max(a.x - .42, .02 - a.y))); }
                else if (k < 1.5) { float y = p.y + .75, wd = .40 + .52 * exp(-pow(y + .12, 2) * 1.7) + .22 * smoothstep(.75, 1.2, y); d = max((abs(p.x) - wd) * .8, abs(y + .1) - 1.35); l = min(abs(abs(y + .02) - .62), abs(y - .98)) - .022; float2 q = float2(p.x, y); float2 g = float2(frac(q.x * 2.4 + .5 * step(.5, frac(q.y * 2.2))) - .5, frac(q.y * 4.4)); l = min(l, max(abs(length(g * float2(1, .8)) - .42) * .22 - .012, abs(y + .02) - .55)); float br = min(Seg(p, float2(.05, .5), float2(-.12, 1.2)), min(Seg(p, float2(-.12, 1.2), float2(.42, 1.95)), Seg(p, float2(-.05, 1.0), float2(-.75, 1.62)))) - .035; d = min(d, br); float2 fl[4] = { float2(.42, 1.95), float2(-.72, 1.62), float2(.14, 1.52), float2(-.38, 1.98) }; for (int i = 0; i < 4; i++) { float2 z = Rot(p - fl[i], sin(t * 1.3 + i) * .2 + i); float a = atan2(z.y, z.x), r = length(z); d = min(d, (r - .21 - .055 * cos(5 * a)) * .8); l = min(l, abs(r - .07) - .015); } }
                else if (k < 2.5) { for (int i = 0; i < 4; i++) { float b = -1.75 + .92 * i, s = 1.35 - .24 * i; float2 q = float2(abs(p.x), p.y - b); float bd = max(q.x - s * .56, abs(q.y - .24) - .26), rf = max(q.y - .52 - .30 * saturate(1 - q.x / s) - .18 * q.x * q.x / s, .42 + .17 * q.x * q.x / (s * s) * 1.4 - q.y); rf = max(rf * .8, q.x - s); d = min(d, min(bd, rf)); l = min(l, max(abs(frac(q.x * 3.6) - .5) / 3.6 - .07 * 0 - .02, max(q.x - s * .42, abs(q.y - .2) - .14))); l = min(l, abs(q.y - .40 - .17 * 1.4 * q.x * q.x / (s * s)) - .018 + 9 * step(s, q.x)); } d = min(d, max(abs(p.x) - .035, abs(p.y - 2.05) - .28)); d = min(d, length(p - float2(0, 2.0)) - .09); { float2 q = p; q.x += .06 * sin(t); float c = min(min(length(q - float2(-1.35, .55)) - .24, length(q - float2(-1.08, .62)) - .30), length(q - float2(1.25, 1.18)) - .26); c = min(c, min(length(q - float2(1.5, 1.08)) - .2, Seg(q, float2(-1.6, .4), float2(-.85, .4)) - .1)); d = min(d, c); l = min(l, abs(c + .08) - .014); } }
                else if (k < 3.5) { float bend = .30 * sin(p.y * 1.7 - t * 2.6) * (1.2 - .3 * p.y); float2 q = float2(p.x - bend, p.y - .2); float y = q.y; float wd = .62 * sqrt(saturate(1 - pow((y - .35) / 1.45, 2))) * (.72 + .28 * smoothstep(-1.2, .3, y)); float bd = max((abs(q.x) - wd) * .75, abs(y - .35) - 1.45); float2 z = float2(abs(q.x), y + 1.15); float tail = max(Leaf(Rot(z - float2(.32, -.55), .5), .72, .24), -9); float2 fn = float2(abs(q.x), y); float fins = Leaf(Rot(fn - float2(.78, .55), .95), .48, .19); fins = min(fins, Leaf(Rot(fn - float2(.55, -.35), .8), .3, .11)); d = min(bd, min(tail, fins)); float2 g = float2(q.x * 3.6 + .5 * step(.5, frac(y * 2)), y * 4); g = float2(frac(g.x) - .5, frac(g.y)); l = max(abs(length(g) - .5) * .25 - .012, max(bd + .10, y - .75)); l = min(l, abs(length(float2(q.x, y - .75) * float2(.9, 1.5)) - .62) * .6 - .02 + 9 * step(y, .2)); l = min(l, length(float2(abs(q.x) - .27, y - 1.25)) - .055); l = min(l, max(abs(frac(z.y * 0 + Rot(z - float2(.32, -.55), .5).x * 9) - .5) / 9 - .012, tail + .05)); }
                else if (k < 4.5) { float sw = .07 * sin(t * 1.8); float2 q = Rot(p - float2(0, 2.1), sw) + float2(0, 1.65); float o = Oval(q, float2(1.25, 1.12)); float caps = min(Box(q - float2(0, 1.12), float2(.52, .13), .05), Box(q + float2(0, 1.12), float2(.52, .13), .05)); d = min(o, caps); d = min(d, Seg(q, float2(0, 1.2), float2(0, 1.7)) - .035); float2 z = q + float2(.06 * sin(t * 2.4) * saturate(-q.y - 1.2), 0); d = min(d, max(abs(z.x) - .17 - .05 * (-z.y - 1.5), abs(z.y + 1.78) - .42)); d = min(d, length(z + float2(0, 1.36)) - .13); float e = abs(q.x) / sqrt(max(.02, 1 - pow(q.y / 1.12, 2))); l = min(abs(e - .42), abs(e - .86)) - .02; l = max(l, o + .04); l = min(l, max(abs(frac(z.x * 11) - .5) / 11 - .012, z.y + 1.5)); float2 c = q; l = min(l, abs(length(c) - .30) - .03 + 0); l = min(l, max(min(abs(c.x), abs(c.y)) - .02, length(c) - .28)); }
                else { float m1 = (p.y - 1.55 + 1.15 * abs(p.x + .10) + .10 * sin(p.x * 9)) * .62, m2 = (p.y - .55 + .95 * abs(p.x - 1.0) + .07 * sin(p.x * 11)) * .68, m3 = (p.y - .35 + .9 * abs(p.x + 1.15) + .07 * sin(p.x * 10 + 2)) * .7; float mt = max(max(min(m1, min(m2, m3)), -p.y - .75), abs(p.x) - 1.62); float sun = length(p - float2(1.05, 1.55 + .06 * sin(t))) - .36; d = min(mt, sun); float cap = p.y - .92 - .10 * sin(p.x * 14); l = max(abs(cap) - .022, m1 + .03); l = min(l, max(abs(m2) - .02, m1 + .02)); l = min(l, max(abs(m3) - .02, m1 + .02)); l = max(l, -p.y - .78); float2 q = float2(p.x + .25 * sin(t * .8), p.y + .95); float r = floor(-q.y / .3); q.x += .35 * r; float2 g = float2((frac(q.x / .7) - .5) * .7, frac(q.y / .3) * .3); float sc = length(float2(g.x, g.y * 1.05)) - .34; float sea = max(max(q.y, -q.y - 1.05), abs(p.x) - 1.62); d = min(d, sea); l = min(l, max(min(abs(sc), abs(sc + .12)) - .016, sea)); }
                return float2(d, l);
            }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float t = _MjView.y, w = .012, glow = _MjPic.w; float2 b = p - _MjBox.xy; float3 red = SRGB(142, 29, 26), deep = SRGB(63, 11, 11), G = SRGB(242, 184, 75);
                float3 c = lerp(red, deep, saturate(length((p - float2(170, _MjView.x * .36)) / float2(420, _MjView.x * .72)) * .92)); float px = fwidth(p.x) + 1e-4;
                /* a quiet pattern of waves in the lacquer, and the rim of the tray */
                { float r = floor(p.y / 15); float2 g = float2((frac(p.x / 34 + .5 * frac(r * .5) * 2) - .5) * 34, (1 - frac(p.y / 15)) * 15); float s = length(g); float ln = min(abs(s - 16), min(abs(s - 11), abs(s - 6))) - .5; c *= 1 + .16 * saturate(.5 - ln / (px + .6)) * smoothstep(0, 120, abs(b.x) * 0 + 60); }
                { float d = Box(b, _MjBox.zw + float2(4, 3), 16); float up = smoothstep(-1.5, 1.5, d); c *= lerp(1, .80, up) ; c *= 1 - .35 * exp(-abs(d) / 5) * step(d, 0); float ed = saturate(.5 - (abs(d - 2) - 1.3) / px); c = lerp(c, G * .62, ed * .8); }
                /* the picture */
                float2 q = float2(b.x, -b.y) / (min(_MjBox.z / 1.80, _MjBox.w / 2.45)); w = fwidth(q.x) * 1.3 + 1e-4; float2 g = Gold(_MjPic.x, q, t * _MjPic.z); float in_ = CUT(g.x), cut = CUT(g.y) * in_, run = (p.x + p.y * .35) - lerp(-160, 760, _MjPic.y); float lit = _MjPic.y >= 1 ? 1 : smoothstep(30, -30, run);
                float leaf = .82 + .24 * Noise3(float3(p * .07, 3)) + .12 * Noise3(float3(p * .4, 1)); float3 gold = lerp(G * .50, G * 1.02, lit) * leaf; gold += SRGB(255, 226, 150) * exp(-run * run / 1800) * .8 * step(.001, _MjPic.y) * step(_MjPic.y, .999); c = lerp(c, deep * .7, saturate(.6 - (g.x - .02) / .10) * .5 * (1 - in_)); c = lerp(c, gold, in_); c = lerp(c, deep, cut * .85);
                /* the lamp's light, and its picture in the lacquer */
                { float2 s = p - float2(46, 96); float r = length(s); c += SRGB(255, 176, 84) * (.05 + .30 * glow) * exp(-r / (60 + 110 * glow)); c += red * .5 * glow * exp(-r / 380); }
                return half4(Safe(c), 1);
            }
        #else
            #define INK SRGB(29, 42, 58)
            #define PUT(d, col) { float d_ = d; c = lerp(c, INK, CUT(d_ - .9)); c = lerp(c, col, CUT(d_ + 1.1)); }
            #define LINE(d) c = lerp(c, INK, CUT((d) - 1.0));
            /* what is on a tile, 34 wide and 44 high */
            float3 Pic(float k, float2 p, float3 c, float w)
            {
                float3 blue = SRGB(47, 107, 201), green = SRGB(46, 158, 91), rd = SRGB(214, 48, 48), iv = SRGB(255, 250, 236); float r = length(p), a = atan2(p.y, p.x);
                if (k < .5) { PUT(r - 16, blue) PUT(r - 10.4, iv) PUT(r - 5.4, rd) }
                else if (k < 1.5) { PUT(length(p - float2(0, 10.8)) - 9.2, green) PUT(length(p - float2(0, 10.8)) - 3.2, iv) PUT(length(p + float2(0, 10.8)) - 9.2, rd) PUT(length(p + float2(0, 10.8)) - 3.2, iv) }
                else if (k < 2.5) { float2 q = abs(p) - float2(8.4, 11); PUT(length(q) - 7, blue) PUT(length(q) - 2.2, iv) }
                else if (k < 3.5) { float2 q = float2(abs(p.x) < 5.6 ? p.x : abs(p.x) - 11.2, p.y); float cane = Box(q, float2(3.9, 19), 3); cane += .9 * smoothstep(3, 0, abs(abs(p.y) - 6.5)); PUT(cane, green) LINE(max(abs(abs(p.y) - 6.5) - .2, cane + 1)) }
                else if (k < 4.5) { float d = min(abs(Box(p - float2(0, 3), float2(12.5, 7.5), 1)) - 2.5, Box(p, float2(2.6, 20), 1)); PUT(d, rd) }
                else if (k < 5.5) { PUT(Box(p, float2(14.5, 19.5), 3), blue) PUT(Box(p, float2(10, 15), 2), iv) PUT(abs(Box(p, float2(5.6, 10.6), 1.5)) - .4, blue) }
                else if (k < 6.5) { LINE(min(Seg(p, float2(-3, -7), float2(-4.5, -20)), Seg(p, float2(2, -7), float2(1, -20))) - .4) float2 q = Rot(p - float2(-2, -3), .42); PUT(Leaf(Rot(p - float2(-10, -6), -1.05), 8, 3.6), SRGB(60, 72, 92)) PUT(Oval(q, float2(10.5, 6.8)), iv) float nk = min(Seg(p, float2(6, 0), float2(9, 7)), Seg(p, float2(9, 7), float2(5, 13.5))); PUT(nk - 2.4, iv) PUT(Leaf(Rot(p - float2(13, 15.2), 1.45), 5.5, 1.6), SRGB(240, 170, 60)) PUT(length(p - float2(5.4, 15.5)) - 4.3, iv) c = lerp(c, rd, CUT(max(length(p - float2(5.4, 15.5)) - 3.2, 16.2 - p.y))); LINE(length(p - float2(7, 15)) - .3) }
                else if (k < 7.5) { float bend = 3.6 * sin(p.y * .17); float2 q = float2(p.x - bend, p.y); PUT(Leaf(Rot(float2(abs(q.x), q.y) - float2(4.6, -16), .55), 7, 3), SRGB(255, 176, 92)) PUT(Leaf(Rot(float2(abs(q.x), q.y) - float2(9.6, 3), .9), 6, 2.8), SRGB(255, 176, 92)) PUT(Leaf(q - float2(0, 4), 17, 8.4), SRGB(246, 120, 34)) c = lerp(c, iv, CUT(max(length((q - float2(1, 1)) * float2(1, .8)) - 4.6, 0))); LINE(length(float2(abs(q.x) - 3, q.y - 12)) - .5) }
                else if (k < 8.5) { float2 q = float2(abs(p.x), p.y); float3 vi = SRGB(150, 88, 214); PUT(Oval(Rot(q - float2(7.4, -8.4), .5), float2(5.8, 8.2)), SRGB(196, 150, 240)) PUT(Oval(Rot(q - float2(8.6, 6.8), -.72), float2(7, 11)), vi) c = lerp(c, iv, CUT(length(q - float2(10.6, 9.6)) - 2.6)); PUT(Seg(p, float2(0, -10), float2(0, 9)) - 1.7, INK) LINE(Seg(q, float2(.5, 10), float2(5, 18)) - .2) }
                else if (k < 9.5) { float2 q = float2(abs(p.x), p.y + 6); float3 pk = SRGB(247, 120, 164); PUT(Leaf(Rot(q - float2(9.8, 4), 1.02), 10, 4.2), SRGB(252, 170, 196)) PUT(Leaf(Rot(q - float2(5.8, 8.4), .5), 12, 4.8), pk) PUT(Leaf(q - float2(0, 10.4), 13.5, 5.4), SRGB(252, 170, 196)) PUT(Oval(p + float2(0, 12.5), float2(14.5, 3.8)), green) }
                else if (k < 10.5) { float s = frac((a - 1.5708) / 1.25664 + .5) - .5; float2 q = float2(cos(s * 1.25664), sin(s * 1.25664)) * r; PUT(length(q - float2(9, 0)) - 6.6, SRGB(255, 205, 216)) PUT(r - 4.6, SRGB(255, 196, 52)) LINE(max(abs(q.y) - .1, abs(q.x - 8.2) - 2.4)) }
                else if (k < 11.5) { float s = (frac(a / .5236) - .5) * .5236; float2 q = float2(cos(s), sin(s)) * r; PUT(Leaf(q.yx - float2(0, 9.6), 7.4, 3.0), SRGB(255, 178, 40)) PUT(r - 6, SRGB(226, 108, 28)) }
                else if (k < 12.5) { LINE(Seg(p, float2(0, -4), float2(2, -20)) - .6) float2 q = p + float2(0, 3); a = atan2(q.x, q.y); r = length(q); float lob = abs(frac(a / .98 + .5) - .5) * .98; float len = 18.5 - 3.2 * abs(a); float2 z = float2(sin(lob), cos(lob)) * r; float d = min(Leaf(z - float2(0, len * .5), len * .5, 4.6), r - 5); PUT(d, SRGB(206, 76, 36)) LINE(max(z.x - .05, r - len * .72)) }
                else if (k < 13.5) { PUT(max(length(p - float2(0, 6)) - 12.6, 10.6 - length(p - float2(6.4, 9.8))), SRGB(255, 206, 84)) float cl = min(min(length(p - float2(-7, -10)) - 6, length(p - float2(2, -7.6)) - 7.6), min(length(p - float2(10, -11)) - 5, Box(p - float2(1, -13.6), float2(14.5, 3.6), 3.4))); PUT(cl, SRGB(74, 84, 176)) }
                else if (k < 14.5) { float2 q = p - float2(1, 2); float d = max(length(q) - 15.5, 9.4 - length(q - float2(4.8, -1.2))); d = max(d, q.x * .8 - q.y * .9 - 13); d = min(d, max(Box(p + float2(0, 14), float2(16, 5.6), 2), -99)); PUT(d, blue) float2 g = float2((frac(p.x / 10.6 + .5) - .5) * 10.6, p.y + 18.6); LINE(max(abs(length(g) - 5.4) - .05, abs(p.x) - 14)) PUT(length(p - float2(12.6, 6)) - 2.6, iv) }
                else if (k < 15.5) { float3 br = SRGB(168, 98, 52); PUT(abs(length((p - float2(-11, -2)) * float2(1, .85)) - 5.6) - 1.5, br) PUT(max(Seg(p, float2(8, -6), float2(15, 5)) - 2.8, -99), br) PUT(length(p - float2(0, 11.6)) - 2.8, SRGB(232, 170, 80)) PUT(Oval(p + float2(0, 3.2), float2(12, 11.2)), br) LINE(max(abs(p.y - 3.6 + .03 * p.x * p.x) - .1, abs(p.x) - 9)) }
                else if (k < 16.5) { float2 q = p + float2(0, 13); r = length(q); a = atan2(q.x, q.y); float d = max(r - 27, max((abs(a) - .66) * r, 7 - r)); PUT(d, SRGB(142, 74, 204)) c = lerp(c, SRGB(255, 200, 74), CUT(max(abs(r - 21.5) - 3, d + 2.2))); LINE(max((abs(frac(a / .33 + .5) - .5)) * .33 * r - .05, d + 1)) PUT(length(q - float2(0, 3)) - 3, SRGB(255, 200, 74)) }
                else { PUT(Box(p + float2(0, 13), float2(2.4, 7.5), 1), SRGB(140, 88, 52)) float3 pn = SRGB(24, 106, 72); PUT(Oval(p + float2(0, 7), float2(15.5, 6)), pn) PUT(Oval(p - float2(0, 3.4), float2(11.8, 5.8)), pn) PUT(Oval(p - float2(0, 13), float2(7.8, 5.6)), pn) }
                return c;
            }
            half4 frag(V i) : SV_Target
            {
                float2 q = i.q; float w = (fwidth(q.x) + fwidth(q.y)) * .72 + 1e-4, k = i.f.z;
                if (k < .5)
                {
                    float2 h = (i.f.xy - 20) * .5 - float2(2.2, 2.8); float fr = i.c.g, pick = i.c.b; float2 o = q - float2(-1.8, 2.4); float d = Box(o, h - .3, 6), side = d; for (int n = 1; n < 5; n++) side = min(side, Box(o - float2(1.15, -1.35) * n, h - .3, 6));
                    float3 jade = SRGB(30, 140, 106) * lerp(.62, 1, fr); float3 c = lerp(jade, jade * .55, saturate((-q.y - h.y + 4) / 8)); float ivs = CUT(min(d, Box(o - float2(1.2, -1.4), h - .3, 6))); c = lerp(c, SRGB(222, 204, 168) * lerp(.62, 1, fr), ivs); /* bone over jade */
                    float al = CUT(side - .6); c = lerp(INK * .5, c, CUT(side + .5)); float3 iv = lerp(SRGB(255, 244, 220), SRGB(255, 251, 240), saturate(o.y / h.y * .5 + .5)); float3 face = Pic(floor(i.c.r + .5), o * (17.0 / (h.x - 5.4)), iv, w * (17.0 / (h.x - 5.4)));
                    face *= lerp(SRGB(191, 175, 147) / SRGB(255, 244, 220), 1, fr); face = lerp(face, 1, .8 * CUT(abs(d + 1.4) - .8) * smoothstep(-.2, .5, (o.y / h.y - o.x / h.x) * .5) * fr); float3 gd = SRGB(255, 176, 32); face = lerp(face, gd, CUT(abs(d + 1.6) - 1.9) * pick); c = lerp(c, face, CUT(d)); if (pick > .01) { float gl = exp(-max(side, 0) / 3.2) * .7 * pick; c = lerp(lerp(gd, c, al), c, al); al = max(al, gl); }
                    return half4(Safe(c), al * i.c.a);
                }
                float3 T = Lin(i.c.rgb); float A_ = i.c.a;
                if (k < 1.5) { float d = Box(q, i.f.xy * .5 - 11, 7); return half4(T, A_ * smoothstep(9, -5, d)); }
                if (k < 2.5) { float r = length(q) / (i.f.x * .5); return half4(lerp(T, 1, saturate(1 - r * 3)), A_ * saturate(exp(-r * r * 9) * 1.4 - .02)); }
                if (k < 3.5)
                {
                    float g = i.c.r, t = i.c.g; float d = Oval(q, float2(23, 21)); float e = q.x / (23 * sqrt(max(.03, 1 - pow(q.y / 21, 2)))); float fl = .94 + .06 * sin(t * 7) * sin(t * 3.1); float3 paper = lerp(SRGB(150, 92, 58), SRGB(255, 214, 132), saturate(.25 + g)) * (.72 + .28 * sqrt(saturate(1 - e * e)));
                    float2 z = q + float2(0, 5); float fh = 5 + 8 * saturate(g); float fd = length(z / float2(5.5, z.y > 0 ? fh : 5.5)); paper = lerp(paper, SRGB(255, 250, 220), saturate(1.35 - fd) * (.35 + .65 * saturate(g * 1.4)) * fl); paper += SRGB(255, 170, 70) * .25 * g * exp(-dot(q, q) / 260);
                    float rib = CUT(abs(frac((q.y + 21) / 7) - .5) * 7 - .45); paper = lerp(paper, paper * .62, rib * .7); float3 c = lerp(SRGB(58, 10, 11), paper, CUT(d + 1)); float al = CUT(d); float cap = min(Box(q - float2(0, 20.5), float2(9.5, 3), 1.5), Box(q + float2(0, 20.5), float2(9.5, 3), 1.5)); cap = min(cap, min(Seg(q, float2(0, 22), float2(0, 34)) - .9, Seg(q, float2(0, -23), float2(0, -36)) - 1.9)); c = lerp(c, SRGB(242, 184, 75), CUT(cap)); al = max(al, CUT(cap));
                    float gl = (.10 + .75 * saturate(g)) * fl * exp(-max(d, 0) / (8 + 16 * saturate(g))) * saturate((74 - length(q)) / 26); float o = max(al, gl); c = lerp(SRGB(255, 186, 96), c, al / max(o, .001)); return half4(Safe(c), o * A_);
                }
                { float r = length(q), a = atan2(q.y, q.x); float s = frac(a / 3.14159 + .1); float d = max(abs(r - 9.5) - 1.8, (s - .74) * 9); float2 z = Rot(q, floor(a / 3.14159 + .1) * 3.14159 + .74 * 3.14159 - .1 * 3.14159); z -= float2(9.5, 0); d = min(d, max(abs(z.x) + z.y - 5.4, -z.y)); float3 c = lerp(SRGB(58, 10, 11), T, CUT(d)); return half4(c, CUT(d - 1.6) * A_); }
            }
        #endif
            ENDHLSL
        }
    }
}
