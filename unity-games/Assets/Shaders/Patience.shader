// Patience in a train. GROUND: the window with the land going by, walnut, the table of green leather. Without a word, by _Fx.z: 0 a card (_Tint: which, rim; _Fx.w: face, back, gold back), 2 an empty place, 3 a soft shadow, 4 a ticket, 5 the bell, 6 one move back, 7 gold dust, 8 the pack may be turned.
Shader "Sap/Patience"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _PtView, _PtCard, _PtU[13], _PtB[13]; TEXTURE2D(_PtFont); SAMPLER(sampler_PtFont); /* view: height, seconds, foot of the window, time of day 0 to 2 */
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float Seg(float2 p, float2 a, float2 b) { float2 d = b - a, e = p - a; return length(e - d * saturate(dot(e, d) / dot(d, d))); }
    float Oval(float2 p, float2 r) { float a = length(p / r), b = length(p / (r * r)); return a * (a - 1) / max(b, 1e-3); }
    float2 Rot(float2 p, float a) { float s = sin(a), c = cos(a); return float2(p.x * c + p.y * s, -p.x * s + p.y * c); }
    #define SRGB(r, g, b) Lin(half3(r, g, b) / 255)
    #define CUT(d) saturate(.5 - (d) / w)
    /* spade, heart, diamond, club, two high */
    float Heart(float2 p) { p.x = abs(p.x); p.y += .92; if (p.x + p.y > 1.42) return length(p - float2(.46, 1.24)) - .56; return min(length(p - float2(0, 1.72 * 0 + 1.42)), length(p - .5 * max(p.x + p.y, 0))) * sign(p.x - p.y); }
    float Suit(float k, float2 p)
    {
        float foot = max(abs(p.x) - .10 - .30 * saturate(-p.y - .35), abs(p.y + .62) - .36);
        if (k < .5) return min(Heart(float2(p.x, .06 - p.y) * 1.06) / 1.06, foot);
        if (k < 1.5) return Heart(p);
        if (k < 2.5) { p = abs(p); return (p.x * 1.30 + p.y - .98) * .61 + .05 * sin(saturate(p.x / .75) * 3.14); }
        float2 q = float2(abs(p.x), p.y); return min(min(length(q - float2(0, .46)) - .44, length(q - float2(.46, -.16)) - .44), min(foot, length(q) - .2));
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
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.c = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _PtView.x * .5 - ws.y / .02); o.q = i.pos.xy * o.f.xy; o.cs = TransformWorldToHClip(ws); return o; }
        #if defined(GROUND)
            float3 Day(float3 a, float3 b, float3 c) { float d = _PtView.w; return d < 1 ? lerp(a, b, d) : lerp(b, c, saturate(d - 1)); }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4, t = _PtView.y, W = _PtView.z; float3 c;
                /* the light that comes through the window and wanders over wood and leather */
                float band = 0; { float x = frac((p.x * .8 + p.y * .55 - t * 95) / 1050); band = smoothstep(0, .09, x) * smoothstep(.22, .10, x); }
                if (p.y > W)
                {
                    float d = p.y - W; float g = Noise3(float3(p * .35, 2)) * .5 + Noise3(float3(p * .9, 7)) * .5; c = SRGB(53, 115, 111) * (.80 + .26 * g) * (1 - .30 * saturate((p.y - W) / (_PtView.x - W + 60))); c *= 1 - .45 * exp(-d / 7);
                    float2 b = p - float2(206, (W + _PtView.x) / 2 + 200); float e = min(min(p.x, 412 - p.x), d - 4) ; float st = abs(min(min(p.x + 3, 415 - p.x), d) - 2.5) - .7; st = max(st, (abs(frac((p.x + p.y) / 9) - .5) - .3) * 9); c = lerp(c, SRGB(201, 178, 128), CUT(st) * .55); c += SRGB(255, 214, 150) * band * .034; { float2 q = p - float2(174, _PtView.x * .66); float r = length(q), a = abs(frac(atan2(q.y, q.x) / .7854) - .5) * .7854 * r; float wh = min(min(abs(r - 58) - 2.4, abs(r - 46) - 1), min(abs(r - 11) - 2, max((.3927 * r - a) - 1.6, max(r - 46, 11 - r)))); c *= 1 - .16 * CUT(wh); c += .010 * CUT(abs(wh + .2 - 1.4) - .6); }
                }
                else
                {
                    /* the land */
                    float h = p.y / W; float3 s0 = Day(SRGB(124, 186, 222), SRGB(96, 178, 232), SRGB(92, 104, 170)), s1 = Day(SRGB(253, 226, 188), SRGB(214, 238, 246), SRGB(255, 176, 96)); c = lerp(s0, s1, smoothstep(.05, .85, h));
                    { float2 s = p - float2(300, lerp(66, 30, 0) + 0); float r = length(s) - lerp(9, 11, saturate(_PtView.w - 1)); c = lerp(c, Day(SRGB(255, 246, 214), SRGB(255, 252, 232), SRGB(255, 232, 160)), CUT(r)); c += Day(SRGB(255, 220, 160), SRGB(255, 240, 210), SRGB(255, 150, 70)) * .30 * exp(-max(r, 0) / 22); }
                    { float n = Noise3(float3((p.x + t * 3) * .017, p.y * .07, 3)); c = lerp(c, 1, .55 * smoothstep(.56, .8, n) * (1 - h)); }
                    float x = p.x + t * 9; float m = W * .56 - 14 * Noise3(float3(x * .014, 0, 1)) - 9 * Noise3(float3(x * .04, 0, 5)); c = lerp(c, Day(SRGB(132, 160, 184), SRGB(120, 164, 196), SRGB(134, 98, 138)), CUT(m - p.y));
                    /* the sea between, glittering */
                    { float y0 = W * .60; if (p.y > y0) { float3 sea = Day(SRGB(112, 176, 196), SRGB(58, 146, 186), SRGB(226, 132, 92)); float gl = Noise3(float3((p.x + t * 14) * .09, p.y * .8, t * .8)); c = lerp(sea, 1, .5 * smoothstep(.66, .85, gl)); } }
                    x = p.x + t * 34; m = W * .70 - 13 * Noise3(float3(x * .011, 0, 9)); c = lerp(c, Day(SRGB(118, 158, 108), SRGB(104, 168, 92), SRGB(138, 106, 82)), CUT(m - p.y));
                    { float k = floor(x / 27), u = frac(x / 27) - .5 + .3 * (Hash21(float2(k, 3)) - .5); float hh = 9 + 10 * Hash21(float2(k, 8)); float2 z = float2(u * 27, p.y - W * .70 + 6 + hh * .3); float tr = Oval(z, float2(5.5 + 2 * Hash21(float2(k, 1)), hh * .62)); c = lerp(c, Day(SRGB(70, 118, 84), SRGB(56, 126, 72), SRGB(92, 70, 72)), CUT(tr) * step(.3, Hash21(float2(k, 5)))); }
                    x = p.x + t * 120; m = W * .84 - 7 * Noise3(float3(x * .012, 0, 4)); float3 fld = Day(SRGB(156, 176, 84), SRGB(148, 184, 70), SRGB(150, 104, 58)); fld *= .88 + .2 * Noise3(float3(x * .06, p.y * .5, 1)); c = lerp(c, fld, CUT(m - p.y));
                    { float k = frac(x / 620) * 620; float po = abs(k - 300) - 1.8; c = lerp(c, SRGB(74, 52, 42), CUT(max(po, W * .22 - p.y)) * .9); c = lerp(c, SRGB(74, 52, 42), CUT(max(abs(k - 300) - 9, abs(p.y - W * .30) - 1.3)) * .9); float wr = (k - 300) / 310; wr = W * .30 + 9 * (1 - pow(abs(abs(wr) - .5) * 2, 2)) * 1.2; c = lerp(c, SRGB(74, 52, 42), CUT(abs(p.y - wr) - .35) * .45); }
                    c += .05 * smoothstep(.02, 0, abs(frac((p.x + p.y * .7) / 420) - .3) - .06); /* the pane */
                    /* walnut frame, a brass line in it */
                    float f = -Box(p - float2(206, W * .5 - 20), float2(196, W * .5 + 11), 14); float gr = Noise3(float3(p.x * .015, p.y * .55, 1)) * .6 + Noise3(float3(p.x * .05, p.y * 1.6, 6)) * .4; float3 wo = SRGB(91, 58, 38) * (.72 + .5 * gr); wo += SRGB(255, 214, 150) * band * .06; c = lerp(c, wo * (1 - .3 * exp(-abs(f) / 3)), CUT(f)); c = lerp(c, SRGB(201, 160, 78), CUT(abs(f + 2.2) - .9));
                }
                /* the plate with the score */
                { float2 q = p - float2(206, W - 18); float d = Box(q, float2(66, 19), 7); c *= 1 - .4 * smoothstep(9, -2, Box(q - float2(0, 4), float2(66, 19), 7)) * step(0, d); float gr = Noise3(float3(p.x * .02, p.y * .7, 11)); c = lerp(c, SRGB(74, 45, 29) * (.75 + .4 * gr), CUT(d)); c = lerp(c, SRGB(214, 172, 88), CUT(abs(d + 2.6) - .9)); }
                /* the brass strip that parts the columns from the homes */
                { float d = max(abs(p.x - 350.5) - .8, W + 12 - p.y); c = lerp(c, SRGB(201, 160, 78) * .8, CUT(d) * .45); }
                return half4(Safe(c), 1);
            }
        #else
            #define RED SRGB(210, 31, 53)
            #define BLK SRGB(23, 32, 46)
            /* a court card's animal in linocut, about 30 wide and 34 high, y up; x: the ink, y: what is cut out of it */
            float2 Court(float r, float2 p)
            {
                float2 a = float2(abs(p.x), p.y); float coat = max(max(a.x - 8.5 - .45 * (2 - p.y), p.y + 3.5), -17 - p.y), cut = 9;
                if (r < 11.5) { float hd = max(max(a.x * .82 + (7 - p.y) * -.0 - 8.4 + .62 * max(0, 7 - p.y), p.y - 9), -4 - p.y); float ear = max(abs(a.x - 6.6) + (p.y - 9) * .42 - 2.9, 7 - p.y); ear = max(ear, p.y - 16); float d = min(coat, min(hd, ear)); cut = max(a.x * .9 + p.y * .55 - 3.8 + 0, -3.2 - p.y); cut = max(abs(a.x - 4.9 + .3 * (p.y - 2)) - 2.0, abs(p.y - .9) - 3.2 + .5 * abs(a.x - 4.9)); cut = min(cut, Seg(a, float2(2.8, 5.0), float2(5.2, 6.2)) - .55); cut = min(cut, abs(p.y + 3.7) - .6); cut = min(cut, max(a.x - 1.1, abs(p.y + 10) - 6)); return float2(d, cut); }
                if (r < 12.5) { float nk = min(Seg(p, float2(-3, -4), float2(-4.5, 5)), Seg(p, float2(-4.5, 5), float2(1.5, 11))) - 2.8; float hd = length(p - float2(2.6, 9.6)) - 4.2; float bk = max(Seg(p, float2(5, 8.8), float2(10.5, 7)) - 2.6 + .20 * (p.x - 5), -99); float cr = max(abs(p.x - 2.6) - 4.2, max(13 - p.y, p.y - 16 - 1.6 * abs(frac((p.x - 2.6) / 2.8 + .5) - .5) * 2)); float d = min(min(coat, nk), min(min(hd, bk), cr)); cut = length(p - float2(4, 10.4)) - .9; cut = min(cut, abs(p.y + 3.7) - .6); cut = min(cut, max(abs(frac((a.x + .4 * p.y) / 4.2) - .5) * 4.2 - .6, max(p.y + 6, -15.5 - p.y))); cut = min(cut, abs(p.y - 13.2) - .5 + 9 * step(.1, abs(p.x - 2.6) - 5)); return float2(d, cut); }
                { float hd = Oval(p - float2(0, 4), float2(9.8, 8.4)); float ear = length(a - float2(7.6, 9.6)) - 3.1; float cr = max(a.x - 6.2, max(12.2 - p.y, p.y - 15.4 - 2.4 * abs(frac(p.x / 4.2 + .5) - .5) * 2)); float d = min(min(coat, hd), min(ear, cr)); cut = Oval(p - float2(0, .6), float2(4.4, 3.4)); cut = max(cut, -(Oval(p - float2(0, 2), float2(1.9, 1.3)))); cut = min(cut, Seg(a, float2(3.4, 6), float2(4.6, 6.2)) - .55); cut = min(cut, abs(p.y + 4.4) - .6); cut = min(cut, max(abs(p.y - 11.9) - .5, a.x - 7)); cut = min(cut, length(float2(p.x, frac(p.y / 4) * 4 - 2)) - .95 + 9 * step(-6, p.y)); return float2(d, cut); }
            }
            half4 frag(V i) : SV_Target
            {
                float2 q = i.q; float w = (fwidth(q.x) + fwidth(q.y)) * .72 + 1e-4, k = i.f.z, A_ = i.c.a; float2 C = _PtCard.xy; float s = C.x / 47;
                if (k < .5)
                {
                    float d = Box(q, C * .5, 5 * s), al = CUT(d); float3 c;
                    if (i.f.w < .5)
                    {
                        float id = floor(i.c.r + .5), su = floor(id / 13 + .01), r = id - su * 13; float3 ink = su > .5 && su < 2.5 ? RED : BLK; c = SRGB(255, 250, 240) * (1 - .05 * saturate(-q.y / C.y + .1)); float2 o = (q - float2(-C.x, C.y) * .5) / s; /* from the upper left corner */
                        { int n = (int)(r + .5); float em = 28; float4 b = _PtB[n], u = _PtU[n]; float nx = r > 8.5 && r < 9.5 ? .80 : .94; float2 g = float2((o.x - 13.4) / nx + (b.x + b.z * .5) * em, o.y + 14.6 + .36 * em * .94) / (em * float2(1, .94)); float2 f = (g - b.xy) / b.zw; float in_ = step(0, f.x) * step(f.x, 1) * step(0, f.y) * step(f.y, 1); float v = SAMPLE_TEXTURE2D_LOD(_PtFont, sampler_PtFont, lerp(u.xy, u.zw, saturate(f)), 0).r; float gw = max(.75 * w / s / em * 5.33, .02); c = lerp(c, ink, saturate((v - .5) / gw + .5) * in_); }
                        { float2 z = (o - float2(35.6, -13.8)) / 8.6; float g = Suit(su, z) * 8.6 * s; c = lerp(c, ink, CUT(g)); if (su < .5 || su > 2.5) c = lerp(c, SRGB(150, 162, 180), CUT(abs(g + 2.6 * s) - .5) * .9); }
                        float2 m = (o - float2(23.5, -47)); if (r < 9.5) { float2 z = (m - float2(4.5, -2.2)) / 12.4; float g = Suit(su, z) * 12.4 * s; c = lerp(c, ink, CUT(g)); if (su < .5 || su > 2.5) c = lerp(c, SRGB(150, 162, 180), CUT(abs(g + 3.6 * s) - .6) * .9); }
                        else { float2 z = m * 1.04 + float2(-2.5, 1.6); float2 g = Court(r + 1, z); float dd = max(g.x, abs(z.x) - 20) * s; c = lerp(c, z.y < -3.7 ? ink : lerp(ink, r < 10.5 ? SRGB(206, 104, 40) : r < 11.5 ? SRGB(96, 110, 128) : SRGB(112, 72, 46), .85), CUT(dd)); bool swan = r > 10.5 && r < 11.5 && z.y > -3.7; if (swan) { float3 fill = z.y > 12.6 ? SRGB(232, 180, 70) : z.x > 5.6 ? SRGB(238, 130, 40) : 1; c = lerp(c, BLK, CUT(dd)); c = lerp(c, fill, CUT(dd + 1.25 * s)); c = lerp(c, BLK, CUT((length(z - float2(3.6, 10.2)) - .8) * s)); } else c = lerp(c, SRGB(255, 250, 240), CUT(g.y * s) * CUT(dd)); }
                        c = lerp(c, SRGB(150, 136, 112), CUT(abs(d + .5) - .6) * .85);
                    }
                    else
                    {
                        bool gold = i.f.w > 1.5; float3 b = gold ? SRGB(232, 185, 58) : SRGB(126, 33, 53), l = gold ? SRGB(150, 98, 20) : SRGB(196, 108, 110); c = b; float in_ = d + 4 * s; float2 g = frac(float2(q.x + q.y, q.x - q.y) / (9.4 * s)) - .5; float lt = (.5 - max(abs(g.x), abs(g.y))) * 9.4 * s * .7; c = lerp(c, l, CUT(lt - .55) * CUT(in_ + 1.5) * .8);
                        if (gold) { float a = atan2(q.x, q.y), r = length(q) / s; float st = r * cos(abs(frac(a / 1.25664 + .5) - .5) * 1.25664 - 0) ; float ar = abs(frac(a / 1.25664 + .5) - .5) * 1.25664; float2 z = float2(sin(ar), cos(ar)) * r; float sd = dot(z - float2(0, 13), normalize(float2(1.0, .42))); c = lerp(c, b, CUT((r - 15) * s)); c = lerp(c, SRGB(126, 33, 53), CUT(sd * s)); }
                        c = lerp(c, l, CUT(abs(in_) - .7)); c = lerp(c, SRGB(255, 246, 226), CUT(-(d + 1.9 * s))); c = lerp(c, SRGB(90, 60, 50), CUT(abs(d + .3) - .4) * .7);
                    }
                    if (i.c.g > .01) { float gl = exp(-max(d, 0) / 3) * .8 * i.c.g; float3 gd = SRGB(255, 205, 90); c = lerp(gd, c, al); al = max(al, gl); }
                    return half4(Safe(c), al * A_);
                }
                float3 T = Lin(i.c.rgb);
                if (k < 2.5) { float d = Box(q, C * .5, 5 * s); float3 c = SRGB(28, 74, 74); float al = .55 * CUT(d); float st = max(abs(d + 3) - .7, (abs(frac((q.x + q.y) / 7) - .5) - .28) * 7); c = lerp(c, SRGB(214, 190, 138), CUT(st)); al = max(al, CUT(st) * .8); if (i.f.w > -.5) { float g = Suit(i.f.w, q / (11 * s)) * 11 * s; c = lerp(c, SRGB(214, 190, 138), CUT(g)); al = max(al, CUT(g) * .8); } return half4(c, al * A_); }
                if (k < 3.5) { float d = Box(q, i.f.xy * .5 - 9, 6); return half4(T, A_ * smoothstep(8, -5, d)); }
                if (k < 4.5) { float d = max(Box(q, float2(6, 5), 1.5), 1.9 - length(float2(abs(q.x) - 6.4, q.y))); float3 c = i.f.w > .5 ? SRGB(255, 226, 150) : SRGB(120, 104, 84); c = lerp(SRGB(60, 34, 20), c, CUT(d + 1.2)); float ho = length(q) - 2.4; float al = CUT(d); if (i.f.w < .5) { c = lerp(c, SRGB(30, 40, 40), CUT(ho)); } else c = lerp(c, SRGB(170, 60, 40), CUT(abs(q.y) - .7) * CUT(abs(q.x) - 3)); return half4(c, al); }
                if (k < 5.5)
                {
                    float3 br = SRGB(226, 180, 88), dk = SRGB(60, 34, 20); float r = length(q); float plate = r - 24; float3 c = lerp(SRGB(92, 56, 34), SRGB(116, 72, 44), saturate(q.y / 24 * .5 + .5)); float al = CUT(plate); float2 z = q - float2(0, -1); float bl = max(z.y > 0 ? length(z / float2(1, 1.05)) - 11.5 : abs(z.x) - 11.5 - .30 * -z.y, -z.y - 7); bl = min(bl, Box(q + float2(0, 10), float2(15, 2), 1.5)); bl = min(bl, length(q - float2(0, 12.5)) - 2.8); c = lerp(c, dk, CUT(bl - 1.3)); c = lerp(c, br * (.8 + .4 * saturate(.5 - z.x / 20 + z.y / 30)), CUT(bl)); c = lerp(c, 1, .6 * CUT(Seg(z, float2(-6, 0), float2(-4.5, 6)) - 1));
                    float a = atan2(q.x, q.y) / 6.28318; a = a < 0 ? a + 1 : a; float ring = abs(r - 22) - 2; c = lerp(c, br * .5, CUT(ring)); c = lerp(c, SRGB(255, 240, 190), CUT(ring) * step(a, i.f.w)); return half4(Safe(c), al * A_);
                }
                if (k < 6.5) { float on = i.f.w; float r = length(q); float3 br = SRGB(222, 178, 92) * (.86 + .3 * saturate(q.y / 50 + .5)); float3 c = lerp(br, SRGB(92, 56, 34), CUT(r - 21)); c = lerp(c, SRGB(60, 34, 20), CUT(abs(r - 21) - .7)); float2 z = q + float2(-1, 0); float arc = z.x > 4 ? abs(length(z - float2(4, 0)) - 6.8) : max(abs(abs(z.y) - 6.8), z.y > 0 ? -9 - z.x : -7 - z.x); arc -= 2.1; float2 y = z - float2(-15.5, 6.8); float g = min(arc, max(abs(y.y) * .77 - y.x * .64, y.x - 8.4)); c = lerp(c, SRGB(255, 244, 214), CUT(g)); float d = r - 26; return half4(Safe(c), CUT(d) * A_); }
                if (k < 7.5) { float r = length(q) / (i.f.x * .5); return half4(lerp(T, 1, saturate(1 - r * 3)), A_ * saturate(exp(-r * r * 9) * 1.4 - .02)); }
                { float r = length(q), a = atan2(q.y, q.x); float st = frac(a / 3.14159 + .1); float d = max(abs(r - 11) - 1.9, (st - .74) * 10); float2 z = Rot(q, (floor(a / 3.14159 + .1) + .64) * 3.14159) - float2(11, 0); d = min(d, max(abs(z.x) + z.y - 6, -z.y)); return half4(SRGB(240, 214, 158), CUT(d) * A_); }
            }
        #endif
            ENDHLSL
        }
    }
}
