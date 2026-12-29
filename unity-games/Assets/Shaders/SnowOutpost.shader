// A camp in the snow through a heat camera: every shape has a temperature, and the camera turns it into colour, from black over violet, red and orange to white; thin lines keep the shapes. GROUND: drifts, the ice, the glow round the furnace, the wind. THING: furnace, trees, rocks, ice hole, huts, signs, stores, smoke. FIG: one of the people. LENS: scan lines, grain, frost that grows from the corners.
Shader "Sap/SnowOutpost"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _SoNow, _SoFire, _SoView; /* now: seconds, how cold it is outside 0 to 1, storm 0 to 1, thaw 0 to 1; fire: x, y, heat 0 to 1, burst; view: height, frost on the lens, points per metre across, up */
    float3 Iron(float t)
    {
        t = saturate(t) * 7; static const float3 K[9] = { float3(.004, .004, .030), float3(.060, .018, .235), float3(.235, .022, .440), float3(.560, .045, .440), float3(.850, .170, .200), float3(.980, .400, .040), float3(1.0, .690, .100), float3(1.0, .960, .780), float3(1, 1, 1) };
        int i = (int)floor(t); return Lin(lerp(K[i], K[i + 1], t - i));
    }
    /* the thin line the camera lays round a shape */
    float3 Line(float3 c, float t, float d, float w, float th) { float a = saturate(.5 - (abs(d) - th) / w); return lerp(c, t < .5 ? c * 1.4 + float3(.13, .14, .25) : c * .30, a); }
    float Seg(float2 p, float2 a, float2 b, float ra, float rb) { float2 d = b - a; float h = saturate(dot(p - a, d) / max(1e-5, dot(d, d))); return length(p - a - d * h) - lerp(ra, rb, h); }
    float Rect(float2 p, float2 c, float2 h, float r) { float2 e = abs(p - c) - h + r; return length(max(e, 0)) + min(max(e.x, e.y), 0) - r; }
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
            #pragma multi_compile_local_fragment _ GROUND FIG LENS
            struct V { float4 cs : SV_POSITION; float2 px : TEXCOORD0; float2 p : TEXCOORD1; half4 c : COLOR; float4 f : TEXCOORD2; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _SoView.x * .5 - ws.y / .02); o.p = i.pos.xy * 2; o.cs = TransformWorldToHClip(ws); o.c = half4(t); return o; }
        #if defined(GROUND)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4; float n = Noise3(float3(p.x * .008, p.y * .014, 1)), m = Noise3(float3(p.x * .03, p.y * .05, 4)); float base = lerp(.235, .055, _SoNow.y); float t = base + (n - .5) * .10 + (m - .5) * .035;
                /* drifts: steps in the snow with a lit edge */
                float h = n * 5 + m * .5, fr = frac(h); t += .028 * fr; float ln = saturate(1 - fr / max(1e-4, fwidth(h) * 1.6));
                float2 o = (p - _SoFire.xy) * float2(1, 1.25); float R = length(o); float g = _SoFire.z * (exp(-R * R / 7200) * .34 + exp(-R / 95) * .16) * (1 + .05 * sin(_SoNow.x * 9)) + _SoFire.w * .30 * exp(-pow((R - 150 * (1 - _SoFire.w)) / 34, 2)); t += g;
                /* the thaw comes as a front of warm air from the right */
                float th = saturate((p.x + 60 * n - 520 * (1 - _SoNow.w) + 20) / 90) * step(.001, _SoNow.w); t = lerp(t, .60 + .22 * n + .10 * m, th);
                float3 c = Iron(t); c += ln * float3(.030, .034, .070) * (1 - .5 * _SoNow.y);
                /* wind: snow that is colder than everything */
                if (_SoNow.z > 0) { float a = 0; for (int k = 0; k < 2; k++) { float2 q = p * float2(.010 + .006 * k, .090 + .05 * k); q.x -= _SoNow.x * (3.4 + 1.6 * k); q.y += .5 * sin(p.x * .012 + k * 2 + _SoNow.x); a += smoothstep(.60, .92, Noise3(float3(q, k * 9))); } c = lerp(c, float3(.10, .14, .34), saturate(a) * .40 * _SoNow.z); }
                return half4(Safe(c), 1);
            }
        #elif defined(FIG)
            /* somebody in a coat, 1 is half the picture; f: warmth 0 to 1, step or -1, load (0 none, 1 wood, 2 coal, 3 fish, 4 a hand on somebody), flash */
            half4 frag(V i) : SV_Target
            {
                float2 q = i.p; float w = fwidth(q.x) * 1.2 + 1e-4, go = step(0, i.f.y), s = sin(i.f.y) * go, bob = abs(cos(i.f.y)) * go * .05, hp = i.f.x; float body = lerp(.16, .60, hp), face = lerp(.24, .97, hp); float a = 0, t = 0, al = 9;
                #define PART(d, v) { float dd_ = d; float oo_ = saturate(.5 - dd_ / w); t = lerp(t, v, oo_); a = max(a, oo_); al = min(al, dd_); }
                PART(Seg(q, float2(-.10, -.42), float2(-.12 - s * .24, -.86), .13, .10), body * .72) PART(Seg(q, float2(.10, -.42), float2(.12 + s * .24, -.86), .13, .10), body * .72)
                float2 o = q - float2(0, bob); if (i.f.z > .5 && i.f.z < 1.5) { for (int k = 0; k < 3; k++) PART(Seg(o, float2(-.62, .02 + k * .17), float2(.34, .16 + k * .17), .075, .075), .13 + .03 * k) } else if (i.f.z > 1.5 && i.f.z < 2.5) PART(length((o - float2(-.32, .10)) * float2(1, .9)) - .33, .20)
                PART(max(Seg(o, float2(0, -.32), float2(0, .20), .33, .23), -o.y - .52), body + .10 * o.y) PART(Seg(o, float2(-.22, .16), float2(-.36 - s * .12, -.22), .10, .085), body * .85) PART(Seg(o, float2(.22, .16), i.f.z > 3.5 ? float2(.60, .10) : float2(.36 - s * .12, -.22), .10, .085), body * .85) PART(length(o - float2(-.36 - s * .12, -.27)) - .075, face * .9) PART(length(o - (i.f.z > 3.5 ? float2(.64, .10) : float2(.36 - s * .12, -.27))) - .075, face * .9)
                PART(length(o - float2(0, .50)) - .285, body * .80) PART(length((o - float2(.03, .47)) * float2(1, .92)) - .185, face) t = lerp(t, face * .62, saturate(.5 - (length((o - float2(-.05, .50)) * float2(1, .7)) - .028) / w)); t = lerp(t, face * .62, saturate(.5 - (length((o - float2(.11, .50)) * float2(1, .7)) - .028) / w));
                if (i.f.z > 2.5 && i.f.z < 3.5) PART(min(length((o - float2(.40, -.44)) * float2(1.9, .85)) - .20, Seg(o, float2(.40, -.62), float2(.40, -.72), .02, .11)), .30)
                float3 c = Iron(t); c = lerp(c, t < .5 ? c * 1.3 + float3(.08, .09, .17) : c * .25, saturate(.5 - (abs(al + .025) - .022) / w)); c = lerp(c, float3(1, 1, .9), i.f.w * .7); return half4(Safe(c), a * i.c.a);
            }
        #elif defined(LENS)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float fr = floor(_SoNow.x * 12); float g = Hash21(floor(p * .7) + float2(fmod(fr, 23) * 13.7, fmod(fr, 29) * 5.1)) - .5; float a = abs(g) * .09; float3 c = g > 0 ? float3(.8, .85, 1) : 0; float sc = .07 * step(.5, frac(p.y / 4)); if (sc > a) { a = sc; c = 0; }
                float y0 = frac(_SoNow.x * .11) * (_SoView.x + 80) - 40; float band = .06 * saturate(1 - abs(p.y - y0) / 16); if (band > a) { a = band; c = float3(.7, .8, 1); }
                /* frost: needles from the edge */
                float f = _SoView.y; if (f > .001) { float2 e = min(p, float2(412, _SoView.x) - p); float d = min(e.x, e.y) - 14 * Noise3(float3(p * .02, 2)); float an = Noise3(float3(p * .030, 6)) * .7 + pow(1 - abs(Noise3(float3((p.x + p.y) * .115, (p.x - p.y) * .020, 8)) - .5) * 2, 5) * .34 + pow(1 - abs(Noise3(float3((p.x + p.y) * .020, (p.x - p.y) * .115, 4)) - .5) * 2, 5) * .34; float k = saturate((f * 235 - d) / 90 + (an - .5) * 1.0); float fa = smoothstep(.15, .9, k) * .82; c = lerp(c, lerp(float3(.12, .17, .42), float3(.60, .72, .98), smoothstep(.45, 1.1, k + (an - .5))), fa / max(1e-3, fa + a * (1 - fa))); a = 1 - (1 - a) * (1 - fa); }
                return half4(Safe(c), a);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float2 q = i.p; float k = i.f.z, w = fwidth(q.x) * 1.2 + 1e-4, lv = i.f.x, ht = i.f.y, T = _SoNow.x, cold = lerp(.21, .07, _SoNow.y); float t = 0, a = 0, al = 9; float n = Noise3(float3(i.px * .09, k)) - .5;
                if (k < .5) { /* the furnace: a boiler with a door, a taller chimney and more belts at each level; f: level, heat */
                    float big = .74 + .052 * lv; float2 o = q / big; float ww = w / big; float r = .40; float ch = Rect(o, float2(.0, .62), float2(.10 + .012 * lv, .42), .02); a = max(a, saturate(.5 - ch / ww)); t = lerp(cold, .40 + .14 * o.y, ht); al = ch; float bd = Rect(o, float2(0, -.18), float2(r + .02 * lv, .50), .16); float in_ = saturate(.5 - bd / ww); t = lerp(t, lerp(cold + .05, .54 + .20 * exp(-dot(o - float2(0, -.30), o - float2(0, -.30)) * 6) + n * .06, ht), in_); al = min(al, bd); a = max(a, in_); for (int b = 0; b < 5; b++) if (b < lv) { float y = .24 - b * .125; if (b >= 2) y -= .32; float be = abs(o.y - y) - .020; t = lerp(t, t * .66, saturate(.5 - be / ww) * in_); }
                    float lg = min(Rect(o, float2(-.30, -.74), float2(.05, .10), .01), Rect(o, float2(.30, -.74), float2(.05, .10), .01)); a = max(a, saturate(.5 - lg / ww)); t = lerp(t, cold + .12 * ht, saturate(.5 - lg / ww) * (1 - in_)); al = min(al, lg); float dr = Rect(o, float2(0, -.30), float2(.23, .17), .12); float fl = .90 + .10 * sin(T * 11 + o.x * 9) + .10 * Noise3(float3(o.x * 9, o.y * 6 - T * 5, 1)); t = lerp(t, lerp(.10, fl, saturate(ht * 1.4)), saturate(.5 - dr / ww)); float3 c = Iron(t); c = Line(c, t, al, ww, .018); c = Line(c, t, dr, ww, .022); float br = abs(o.x) - .014; c *= 1 - .75 * saturate(.5 - br / ww) * saturate(.5 - dr / ww); return half4(Safe(c * (1 + .5 * ht * saturate(.5 - dr / ww))), a); }
                if (k < 1.5) { /* firs and a pile of logs, a saw bench from the first enlargement on */
                    float3 c = 0; for (int j = 0; j < 4; j++) { float2 b = float2(-.62 + .40 * j, .02 + .20 * (j % 2)); float s = .92 - .12 * (j % 3); float2 o = (q - b) / s; float d = 9; for (int r2 = 0; r2 < 3; r2++) { float y0 = -.10 + r2 * .26; d = min(d, max(abs(o.x) - (.34 - .07 * r2) * saturate((y0 + .44 - o.y) / .44), y0 - o.y)); } d = min(d, Rect(o, float2(0, -.18), float2(.045, .10), .01)); float in_ = saturate(.5 - d * s / w); float tt = cold + .15 + .09 * o.y + n * .05; float3 cc = Line(Iron(tt), tt, d * s + .012, w, .012); c = lerp(c, cc, in_); a = max(a, in_); }
                    for (int g = 0; g < 6; g++) { float2 b = float2(-.34 + (g < 3 ? g * .23 : g < 5 ? .115 + (g - 3) * .23 : .23), g < 3 ? -.66 : g < 5 ? -.47 : -.28); float d = length(q - b) - .115; float in_ = saturate(.5 - d / w); float tt = cold + .20 + .10 * step(.5, frac(length(q - b) * 18)); c = lerp(c, Line(Iron(tt), tt, d + .012, w, .012), in_); a = max(a, in_); }
                    if (lv > .5) { float d = min(Rect(q, float2(.58, -.42), float2(.30, .05), .01), min(Rect(q, float2(.36, -.60), float2(.03, .16), .01), Rect(q, float2(.80, -.60), float2(.03, .16), .01))); if (lv > 1.5) d = min(d, abs(length(q - float2(.58, -.36)) - .13) - .04); float in_ = saturate(.5 - d / w); c = lerp(c, Line(Iron(.36), .36, d + .01, w, .012), in_); a = max(a, in_); } return half4(Safe(c), a); }
                if (k < 2.5) { /* rocks with the mouth of a mine: it is warmer inside */
                    float d = 9; for (int j = 0; j < 5; j++) { float2 b = float2(-.58 + .29 * j, -.24 + .20 * sin(j * 2.2 + 1)); float2 o = q - b; float r = .40 + .10 * (j == 2); d = min(d, max(max(abs(o.x) * .86 + abs(o.y) * .5, abs(o.y) * .95), abs(o.x + o.y * .3) * .92) - r); } d = max(d, -q.y - .62); a = saturate(.5 - d / w); t = cold + .10 + .07 * step(0, q.x + q.y * .6 - .1) + n * .06; float3 c = Line(Iron(t), t, d + .015, w, .014); float cr = abs(frac((q.x * 1.3 + q.y) * 2.2) - .5) * .4; c = lerp(c, c * .7, saturate(.5 - (cr - .008) / w)); float m = max(length((q - float2(0, -.30)) * float2(1, .86)) - .30, -q.y - .62); float mt = .42 + .12 * saturate(-q.y - .2) + .04 * sin(T * 3); c = lerp(c, Line(Iron(mt), mt, m, w, .03), saturate(.5 - (m - .03) / w)); if (lv > .5) { float x = min(min(abs(q.x - .06), abs(q.x + .06)) - .012, 9); x = max(x, max(q.y + .55, -q.y - .95)); float ca = Rect(q, float2(.0, -.66), float2(.20, .11), .03); a = max(a, saturate(.5 - min(x, ca) / w)); c = lerp(c, Iron(.30), saturate(.5 - x / w)); c = lerp(c, Line(Iron(.24), .24, ca + .01, w, .014), saturate(.5 - ca / w)); if (lv > 1.5) { float l2 = length(q - float2(0, .12)) - .06; c = lerp(c, Iron(.95), saturate(.5 - l2 / w)); a = max(a, saturate(.5 - l2 / w)); } } return half4(Safe(c), a); }
                if (k < 3.5) { /* a hole in the ice: the water is the warmest thing for miles; a tripod with a line */
                    float2 o = (q - float2(0, -.30)) * float2(1, 1.9); float R = length(o) + n * .05; float ice = R - .92; a = saturate(.5 - ice / w) * .9; t = cold - .03; float3 c = Line(Iron(t), t, ice + .01, w, .012); float hole = R - .46; t = .36 + .04 * sin(T * 2 + R * 18); c = lerp(c, Line(Iron(t), t, hole, w, .02), saturate(.5 - (hole - .02) / w)); float2 top = float2(.0, .62); float d = min(min(Seg(q, float2(-.52, -.46), top, .024, .024), Seg(q, float2(.52, -.46), top, .024, .024)), Seg(q, top, float2(.0, -.26 + .03 * sin(T * 2)), .008, .008)); if (lv > .5) { d = min(d, abs(length((q - float2(.0, .28)) * float2(1, 1.2)) - .16) - .012); } if (lv > 1.5) d = min(d, Rect(q, float2(.74, -.36), float2(.16, .11), .02)); float in_ = saturate(.5 - d / w); a = max(a, in_); c = lerp(c, Iron(.34) + float3(.08, .09, .15), in_); return half4(Safe(c), a); }
                if (k < 4.5) { /* a hut of snow and hide with a lit door; f.x: how far it is built */
                    float2 o = q - float2(0, -.38); float d = max(length(o * float2(.92, 1.05)) - .80, -o.y - .02); a = saturate(.5 - d / w); t = cold + .12 + ht * (.12 + .10 * saturate(.6 - o.y)); float3 c = Iron(t); float ri = abs(frac(o.y * 4.4) - .5) / 4.4; c = lerp(c, c * 1.3 + float3(.02, .02, .05), saturate(.5 - (ri - .006) / w)); c = Line(c, t, d + .015, w, .016); float dr = max(length((o - float2(0, .02)) * float2(1.25, .92)) - .33, -o.y - .02); float dt = lerp(.18, .80 + .06 * sin(T * 7), ht); c = lerp(c, Line(Iron(dt), dt, dr, w, .026), saturate(.5 - (dr - .02) / w)); float wi = length(o - float2(.46, .30)) - .085; c = lerp(c, Iron(lerp(.18, .74, ht)), saturate(.5 - wi / w)); return half4(Safe(c), a * smoothstep(o.y - .1, o.y + .1, lv * 1.2 - .1)); }
                if (k < 5.5) { /* a sign: something can be built; f.x: glow */
                    float d = Rect(q * float2(1, .84), 0, float2(.95, .79), .22); a = saturate(.5 - d / w); float3 c = Iron(.10); c = lerp(c, Iron(.80 + .12 * lv), saturate(.5 - (abs(d + .055) - .045) / w)); float2 o = q - float2(0, .36); float arw = min(max(abs(o.x) - (.30 - o.y) * 1.05 + .12, -o.y - .02 + .0), Rect(o, float2(0, -.12), float2(.085, .13), .01)); arw = max(arw, o.y - .28); c = lerp(c, Iron(.97), saturate(.5 - arw / w)); return half4(Safe(c), a * i.c.a); }
                if (k < 6.5) { /* the warm spot: somebody lies there; f.x: how much is left */ float R = length(q * float2(1, 1.25)); float pu = .5 + .5 * sin(T * 6); t = saturate(1 - R * 1.7) * (.42 + .40 * lv); float3 c = Iron(t + .10); a = saturate((1 - R * 1.75) * 2.2) * (.55 + .45 * lv); float bo = min(Seg(q, float2(-.16, -.06), float2(.14, -.06), .085, .075), length(q - float2(.27, -.02)) - .075); c = lerp(c, Iron(.62 + .36 * lv), saturate(.5 - bo / w)); a = max(a, saturate(.5 - bo / w)); float an = atan2(q.x, q.y) / 6.2831853; an = an < 0 ? an + 1 : an; float rg = abs(R - .86) - .045; float ra = saturate(.5 - rg / w) * (step(an, lv) * .85 + .15); c = lerp(c, Iron(.70 + .2 * pu), ra); a = max(a, ra); return half4(Safe(c), a * i.c.a); }
                if (k < 7.5) { /* a soft patch of warmth: smoke, footprints, breath */ float R = length(q); a = saturate(1 - R); return half4(Iron(lv), a * a * i.c.a); }
                if (k < 8.5) return half4(Iron(lv), i.c.a * saturate(.5 - (abs(length(q) - .9) - ht) / w));
                if (k < 9.5) { /* stores: 1 logs, 2 coal, 3 a fish */ float d; if (lv < 1.5) { d = min(min(length(q - float2(-.36, -.34)), length(q - float2(.36, -.34))), length(q - float2(0, .30))) - .33; float ring = min(min(abs(length(q - float2(-.36, -.34)) - .15), abs(length(q - float2(.36, -.34)) - .15)), abs(length(q - float2(0, .30)) - .15)) - .03; float3 c = lerp(Iron(.66), Iron(.40), saturate(.5 - ring / w)); return half4(c, saturate(.5 - d / w) * i.c.a); } if (lv < 2.5) { d = min(max(abs(q.x + .28) * .8 + abs(q.y + .30), abs(q.x + .28)) - .44, min(max(abs(q.x - .36) + abs(q.y + .36) * .7, abs(q.y + .36)) - .42, max(abs(q.x - .02) * .9 + abs(q.y - .26) * .8, abs(q.x - .02)) - .42)); float3 c = lerp(float3(.115, .135, .32), float3(.42, .49, .90), step(.1, q.x + q.y + .25 * step(.0, q.y))); c = lerp(c, float3(.62, .70, 1), saturate(.5 - (abs(d + .05) - .035) / w)); return half4(c, saturate(.5 - d / w) * i.c.a); } d = min(length((q - float2(-.14, 0)) * float2(.78, 1.5)) - .56, max(abs(q.y) - (q.x - .36) * .95, q.x - .92)); float ey = length(q - float2(-.52, .08)) - .07; float3 c = lerp(Iron(.52 + .1 * q.y), Iron(.1), saturate(.5 - ey / w)); return half4(c, saturate(.5 - d / w) * i.c.a); }
                /* the scale at the side: all the camera's colours; f.x: half the height in half widths */ float2 e = abs(q); float d = max(e.x - .92, (e.y - 1) * lv + .08); return half4(lerp(float3(.55, .60, .80), Iron(q.y * .5 + .5), saturate(.5 - (d + .16) / w)), saturate(.5 - d / w) * i.c.a);
            }
        #endif
            ENDHLSL
        }
    }
}
