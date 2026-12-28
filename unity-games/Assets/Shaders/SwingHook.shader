// A woodblock print that moves: flat colours with a soft gradation, ink outlines, the grain of the block over everything.
// Three small variants: BACK the sky, hills and far sea; WATER the great wave and the sea in front; without a word the figures.
// _Fx.z says which figure: 0 disc, 1 stroke, 2 lantern, 3 mark round the next lantern, 4 drum, 5 umbrella, 6 timber or roof, 7 gate, 8 frog, 9 petal, 10 carp, 11 ring.  WATER: 0 the great wave, 1 the sea in front.
Shader "Sap/SwingHook"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    float4 _WbCam, _WbNow; /* cam: middle x, y, half the width, half the height; now: seconds, rain, night, snow */
    float4 _WbTop, _WbMid, _WbLow, _WbSun, _WbSeaA, _WbSeaB, _WbHillA, _WbHillB, _WbInk;
    float Cap(float2 p, float2 a, float2 b, float r) { float2 q = p - a, d = b - a; return length(q - d * saturate(dot(q, d) / max(dot(d, d), 1e-5))) - r; }
    float Ell(float2 p, float2 c, float2 r) { float2 q = (p - c) / r; return (length(q) - 1) * min(r.x, r.y); }
    float Rect(float2 p, float2 h) { float2 q = abs(p) - h; return length(max(q, 0)) + min(max(q.x, q.y), 0); }
    void Put(inout float4 c, float d, float3 col, float aa) { float a = saturate(.5 - d / aa); c.rgb = lerp(c.rgb, col, a); c.a = max(c.a, a); }
    void Inked(inout float4 c, float d, float3 col, float aa, float w) { Put(c, d - w, _WbInk.rgb, aa); Put(c, d, col, aa); }
    float3 Print(float3 c, float2 s) { float g = Noise3(float3(s.x * .55, s.y * 13, 1)) * .6 + Noise3(float3(s.x * 1.4 + 7, s.y * 31, 4)) * .4; float k = Noise3(float3(s * 17, 9)); return c * (.90 + .15 * g) * (.965 + .07 * k); }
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
            #pragma multi_compile_local_fragment _ BACK WATER
            struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 cs : SV_POSITION; float4 p : TEXCOORD0; float2 h : TEXCOORD1; half4 t : COLOR; float4 f : TEXCOORD2; };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float4x4 m = GetObjectToWorldMatrix(); float2 s = float2(length(m._m00_m10_m20), length(m._m01_m11_m21)); float3 w = TransformObjectToWorld(i.pos); o.p = float4(i.pos.xy * s, w.xy); o.h = s * .5; o.cs = TransformWorldToHClip(w); o.t = half4(Lin(t.rgb), t.a); return o;
            }
        #if defined(BACK)
            half4 frag(V i) : SV_Target
            {
                float2 w = i.p.zw, c0 = _WbCam.xy, s = w - c0; float aa = fwidth(w.x) * 1.3 + 1e-5, hh = _WbCam.w, T = _WbNow.x; float t = saturate(s.y / hh * .5 + .5); float3 c = lerp(_WbLow.rgb, _WbMid.rgb, smoothstep(.26, .56, t)); c = lerp(c, _WbTop.rgb, smoothstep(.66, .98, t));
                float2 g = floor(s * 1.7), f = frac(s * 1.7) - .5; float st = Hash21(g + 3); c = lerp(c, float3(1, .95, .8), step(.90, st) * smoothstep(.10, .04, length(f - (Hash21(g + 9) - .5) * .5)) * _WbNow.z * smoothstep(.45, .7, t));
                float sun = length(s - float2(_WbCam.z * .30, hh * .36)) - 1.75; c = lerp(c, _WbSun.rgb, saturate(.5 - sun / aa));
                for (float k = 0; k < 3; k++) { float X = s.x + c0.x * (.05 + .04 * k) + k * 7.3 + T * (.10 + .05 * k), id = floor(X / 11), x = X - (id + .5) * 11, r = Hash21(float2(id, k + 2)); float y = s.y - hh * (.12 + .23 * k) - (r - .5) * 1.6; float d = min(Cap(float2(x, y), float2(-2.2 - r, 0), float2(2.4, 0), .24), min(Cap(float2(x, y), float2(-1.1, .42), float2(3.1 + r, .42), .22), Cap(float2(x, y), float2(-3.0, -.40), float2(.7 + r, -.40), .20))); float3 cl = lerp(float3(1, .97, .90), _WbLow.rgb, .35 + .4 * _WbNow.z); c = lerp(c, lerp(c, _WbInk.rgb, .45), saturate(.5 - (d - .045) / aa)); c = lerp(c, cl, saturate(.5 - d / aa)); }
                float hor = 2.5 - c0.y; { float X = s.x + c0.x * .05 + 1.5, id = floor(X / 26), x = X - (id + .5) * 26; float hi = 7.4 * exp(-(sqrt(x * x + .30) - .20) * .36), d = s.y - hor - hi; float top = s.y - hor - 3.5 - .55 * abs(frac(x * 1.1) * 2 - 1) - .35 * abs(frac(x * 2.3 + .3) * 2 - 1); float3 m = lerp(_WbHillB.rgb, _WbHillA.rgb, saturate((s.y - hor) / 4)); m = lerp(m, float3(1, .98, .94) * lerp(1, .62, _WbNow.z), saturate(top / aa + .5)); c = lerp(c, _WbInk.rgb, saturate(.5 - (d - .05) / aa)); c = lerp(c, m, saturate(.5 - d / aa)); }
                for (float q = 0; q < 2; q++) { float X = s.x + c0.x * (.13 + .10 * q) + q * 11; float hi = 1.55 - .75 * q + .62 * sin(X * .43) + .34 * sin(X * 1.07 + 1.3) + .07 * sin(X * 7) , d = s.y - hor - hi; float3 m = lerp(_WbHillB.rgb, _WbHillA.rgb, saturate(1 + d * (.55 + .3 * q))) * (1 - .16 * q); c = lerp(c, _WbInk.rgb, saturate(.5 - (d - .04) / aa)); c = lerp(c, m, saturate(.5 - d / aa)); }
                if (s.y < hor) { float dz = hor - s.y, X = s.x + c0.x * (.26 + .11 * dz); c = lerp(_WbSeaB.rgb, _WbSeaA.rgb, saturate(dz / 4.5)); float v = sqrt(dz) * 5 + .16 * sin(X * 1.9 + T * .8 + floor(sqrt(dz) * 5) * 2.1); float l = abs(frac(v) - .5) / max(.2, fwidth(v) * .8 + .05); c = lerp(c, lerp(_WbSeaB.rgb, 1, .45), saturate(.65 - l) * .75 * step(.18, frac(X * .23 + floor(v) * .37))); }
                if (_WbNow.y > .01) { float u = s.x + s.y * .22, id = floor(u * 2.6), l = abs(frac(u * 2.6) - .5) / 2.6; float y = frac(s.y * .085 + T * (1.1 + .5 * Hash21(float2(id, 1))) + Hash21(float2(id, 5))); c = lerp(c, _WbInk.rgb, saturate(.5 - (l - .012) / aa) * step(y, .62) * .55 * _WbNow.y); }
                return half4(Safe(Print(c, s)), 1);
            }
        #elif defined(WATER)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.p.xy, w = i.p.zw, s = w - _WbCam.xy; float aa = fwidth(w.x) * 1.3 + 1e-5, T = _WbNow.x; float4 c = float4(_WbInk.rgb, 0); float3 foam = lerp(float3(1, .98, .93), _WbLow.rgb, .12 + .25 * _WbNow.z);
                if (i.f.z < .5)
                {
                    /* the great wave: a swell with a hollow face, its lip leans over; foam like fingers along the edge. p.x 0 is where it swallows, p.y 0 the sea */
                    p.x -= i.f.x; p.y += i.h.y; float2 q = p - float2(.9, 3.0); float hollow = (length(q / float2(2.3, 3.3)) - 1) * 2.5; float2 o = p - float2(-1.6, 2.2 + .15 * sin(T * 1.1) + .15 * sin(p.x * 1.3 + T)); float outer = (length(float2(max(0, o.x), max(0, o.y)) / float2(3.4, 6.2)) - 1) * 3.8; float d = max(outer, -hollow), high = smoothstep(1.5, 5, p.y);
                    float a = atan2(q.y / 3.3, -q.x / 2.3); float along = -hollow > outer ? a * 2.8 : p.x * 1.1; float wob = abs(sin(along * 2.4 + T * 1.7)) * .55 + abs(sin(along * 5.3 - T * 2.3)) * .3; float body = d - .36 * wob * high;
                    float band = frac(hollow * .95 - .12 * sin(a * 4 + T)); float3 blue = lerp(_WbSeaA.rgb, _WbSeaB.rgb, smoothstep(.44, .52, band) * .85); blue = lerp(blue, foam, smoothstep(.88, .92, band) * .85); Inked(c, body, blue, aa, .075);
                    float wide = .16 + .16 * high + .62 * wob * high; float inside = -body - wide; float a1 = saturate(.5 - body / aa); c.rgb = lerp(c.rgb, _WbInk.rgb, a1 * saturate(.5 - (inside - .05) / aa)); c.rgb = lerp(c.rgb, foam, a1 * saturate(.5 - inside / aa)); float2 g = floor(p * 2.6), dq = frac(p * 2.6) - .5 - (float2(Hash21(g + 2), Hash21(g + 7)) - .5) * .46; float dr = (.03 + .055 * Hash21(g + 4)) * saturate(1.7 - body * 1.9) * smoothstep(3, 4.2, p.y); Inked(c, length(dq) / 2.6 - dr + step(Hash21(g), .62) + step(dr, .022), foam, aa, .02); if (c.a < .01) discard; return half4(Safe(Print(c.rgb, s)), c.a);
                }
                for (float k = 0; k < 3; k++)
                {
                    float X = s.x + _WbCam.x * (1 + .16 * k) + k * 1.7 + T * (.35 + .2 * k), L = 2.3 + .5 * k; float u = frac(X / L) - .5, cusp = 1 - abs(sin(3.14159 * X / L)); float y = w.y - (.30 - .95 * k + .10 * sin(T * 1.6 + k * 2 + X * .4)) - .42 * cusp * cusp; float m = frac(-y * 1.45); float3 b = lerp(_WbSeaB.rgb, _WbSeaA.rgb, saturate(.25 + .3 * k - y * .45)); b = lerp(b, _WbSeaA.rgb * .72, smoothstep(.55, .60, m) * smoothstep(1.0, .95, m) * .75); Inked(c, y, b, aa, .05); float cap = max(y, -y - .10 - .22 * cusp); c.rgb = lerp(c.rgb, foam, saturate(.5 - cap / aa));
                }
                return half4(Safe(Print(c.rgb, s)), c.a);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float2 p = i.p.xy, h = i.h, s = i.p.zw - _WbCam.xy; float aa = fwidth(i.p.z) + fwidth(i.p.w); aa = aa * .8 + 1e-5; float k = i.f.z, T = _WbNow.x; float3 tint = i.t.rgb, ink = _WbInk.rgb, cream = float3(.94, .86, .68), red = float3(.72, .085, .045); float4 c = float4(ink, 0);
                if (k < .5) Inked(c, length(p) - h.x * .82, tint, aa, i.f.x);
                else if (k < 1.5) { float d = Rect(p, float2(max(.001, h.x - i.f.y - .03), h.y)); d = abs(p.x) - (h.x - .05); float3 q = lerp(tint, tint * .55, smoothstep(.25, .0, abs(frac(p.y * 3.2 + p.x * 3) - .5) - .08) * i.f.w); Inked(c, d, q, aa, .045 * i.f.x); }
                else if (k < 2.5)
                {
                    float gl = i.f.x; float halo = saturate(1 - length(p) / 1.7); c = float4(float3(1, .62, .18), halo * halo * gl * .55); Put(c, max(abs(p.x) - .022, .5 - p.y), ink, aa); float b = Ell(p, float2(0, 0), float2(.50, .56)); float3 col = lerp(tint, tint * .74, smoothstep(.36, .47, abs(frac(p.y * 7.2) - .5))); col = lerp(col, col * float3(1.0, .82, .60) + float3(.55, .24, .03) * (1 - saturate(length(p) * 1.5)), gl); float r = abs(length(p) - .20) - .045; Inked(c, b, col, aa, .05); Put(c, max(r, b), lerp(cream, red, step(.5, i.f.w)), aa); Inked(c, Rect(p - float2(0, .55), float2(.20, .055)), ink, aa, .02); Inked(c, Rect(p + float2(0, .55), float2(.20, .055)), ink, aa, .02); Put(c, Cap(p, float2(0, -.6), float2(.04 * sin(T * 2 + i.f.w * 9), -.92), .035), red, aa);
                }
                else if (k < 3.5) { float a = atan2(p.y, p.x), r = length(p); float d = max(abs(r - h.x * .74) - .055, .10 - abs(frac(a / 6.28318 * 8 + T * .25) - .5)); Inked(c, d, tint, aa, .035); }
                else if (k < 4.5)
                {
                    float sq = i.f.x; p.y += sq * .16 * saturate(1 - abs(p.x) / h.x); float2 b = float2(h.x - .12, h.y - .1); float bulge = abs(p.x) - b.x + .16 * (p.y / b.y) * (p.y / b.y); float d = max(bulge, abs(p.y) - b.y); float3 col = lerp(red, red * .62, smoothstep(.30, .42, abs(frac(p.x * 1.3 + .5) - .5)) * .7); col = lerp(col, red * .5, saturate(-p.y / b.y) * .5); Inked(c, d, col, aa, .06); float dd = max(d, b.y - .30 - p.y); Inked(c, dd, cream, aa, .05); float2 q = float2((frac(p.x * 2.4) - .5) / 2.4, p.y - b.y + .40); Put(c, max(length(q) - .065, abs(p.x) - b.x + .2), float3(.86, .62, .16), aa); float r = length(p + float2(0, .20)); Put(c, abs(r - .36) - .05, float3(.86, .62, .16), aa); Put(c, r - .16, float3(.86, .62, .16), aa);
                }
                else if (k < 5.5)
                {
                    float R = i.f.x, a = atan2(p.y, p.x), r = length(p), n = a / 6.28318 * 16; float scal = R - .06 * R * (1 - abs(cos(a * 8))) ; float d = r - scal; float3 col = abs(r / R - .64) < .12 ? cream : tint; col *= 1 - .22 * step(.5, frac(n * .5)); col = lerp(col, ink, saturate(.5 - (abs(frac(n + .5) - .5) / 16 * 6.28318 * r - .012) / aa) * .8); Inked(c, d, col, aa, .055); Inked(c, r - .10 * R, ink, aa, .02);
                }
                else if (k < 6.5)
                {
                    float2 b = h - .08; float d = Rect(p, b); if (i.f.x > .5) { float2 q = float2(frac(i.p.z * 1.25) - .5, (p.y + b.y - .42) * 1.25); float3 col = lerp(_WbHillA.rgb, _WbHillB.rgb, .35); col = lerp(col, col * .6, smoothstep(.30, .46, abs(q.x))); Inked(c, max(d, .42 - b.y - p.y), col, aa, .06); float e = length(q / 1.25) - .36; Inked(c, max(e, abs(p.x) - b.x), lerp(col, cream, .35), aa, .05); Put(c, max(abs(length(q / 1.25) - .19) - .035, abs(p.x) - b.x), ink, aa); }
                    else { float g = Noise3(float3(p.x * 7 + i.p.z * .3, p.y * .55, 2)); float3 col = lerp(float3(.34, .17, .075), float3(.56, .32, .15), g); col = lerp(col, float3(.20, .09, .04), smoothstep(.09, .02, abs(frac(g * 5) - .5)) * .6); Inked(c, d, col, aa, .07); float bd = min(abs(p.y - b.y + .55), abs(p.y + b.y - .55)) - .16; Inked(c, max(bd, abs(p.x) - b.x - .05), float3(.86, .62, .16), aa, .04); }
                }
                else if (k < 7.5)
                {
                    p.y += h.y; float lit = i.f.x; float3 col = lerp(float3(.80, .115, .05), float3(1.0, .60, .12), lit); float up = .035 * p.x * p.x, x = abs(p.x); float hi = i.f.y; float post = max(x - 1.98 + p.y * .035, 1.62 - p.y * .035 - x); post = max(post, p.y - hi); Inked(c, max(post, -p.y), col, aa, .055); Put(c, max(max(post, -p.y), p.y - 1.15), ink, aa); Inked(c, Rect(p - float2(0, hi - 1.35), float2(2.15, .16)), col, aa, .055); Inked(c, Rect(p - float2(0, hi - .75), float2(.20, .46)), cream, aa, .05); Inked(c, max(abs(p.y - hi - up) - .24, x - 2.75 + (p.y - hi) * -.4), col, aa, .055); Inked(c, max(abs(p.y - hi - .33 - up) - .12, x - 2.95), ink, aa, .02);
                }
                else if (k < 8.5)
                {
                    p /= i.f.w; float aq = aa / i.f.w, o = .042, hg = i.f.x; float3 gr = float3(.235, .47, .115), dk = float3(.13, .31, .075); float2 k1 = lerp(float2(-.40, -.16), float2(-.20, -.50), hg), f1 = lerp(float2(-.16, -.42), float2(-.02, -.74), hg), k2 = lerp(float2(.34, -.26), float2(.16, -.48), hg), f2 = lerp(float2(.12, -.46), float2(.24, -.72), hg), ha = lerp(float2(.44, .10), float2(.03, .64), hg), hb = lerp(float2(-.36, .16), float2(-.04, .60), hg);
                    float l1 = min(Cap(p, float2(-.12, -.26), k1, .085), Cap(p, k1, f1, .06)); l1 = min(l1, Cap(p, f1, f1 + float2(.12, -.02), .055)); Inked(c, l1, dk, aq, o); Inked(c, Cap(p, float2(-.10, .02), hb, .06), dk, aq, o); float l2 = min(Cap(p, float2(.10, -.28), k2, .085), Cap(p, k2, f2, .06)); l2 = min(l2, Cap(p, f2, f2 + float2(.13, -.02), .055)); Inked(c, l2, gr, aq, o); Inked(c, Ell(p, float2(0, -.13), float2(.25, .29)), gr, aq, o); Put(c, Ell(p, float2(.075, -.15), float2(.155, .215)), cream, aq); Inked(c, Cap(p, float2(.12, -.02), ha, .065), gr, aq, o); Inked(c, length(p - ha) - .085, gr, aq, o * .7);
                    float e1 = length(p - float2(-.035, .385)) - .115, e2 = length(p - float2(.215, .385)) - .115; Inked(c, min(min(e1, e2), Ell(p, float2(.08, .225), float2(.315, .205))), gr, aq, o); Put(c, Ell(p, float2(.10, .145), float2(.25, .11)), cream, aq); float bl = i.f.y; float2 lk = float2(.022, 0); Put(c, max(min(e1, e2) + .035, p.y - .385 - .1 + bl * .2), float3(1, .98, .92), aq); Put(c, max(min(length(p - float2(-.035, .385) - lk), length(p - float2(.215, .385) - lk)) - .042, p.y - .485 + bl * .2), ink, aq); float my = p.y - .195 + .06 * cos((p.x - .10) * 7); Put(c, max(abs(my) - .013, abs(p.x - .10) - .22), ink, aq); Put(c, min(length(p - float2(-.14, .24)), length(p - float2(-.17, -.05))) - .035, dk, aq); Inked(c, Cap(p, float2(-.19, .035), float2(.20, .015), .05), red, aq, o * .8);
                }
                else if (k < 9.5) { float2 q = p / h; float d = (length(float2(q.x, q.y * 1.7)) - .72 + .25 * saturate(q.x) * abs(q.y)) * h.x; Put(c, d, tint, aa); }
                else if (k < 10.5)
                {
                    p /= i.f.w; aa /= i.f.w; float2 q = p; q.y += .28 * q.x * q.x * .35; float b = Ell(q, float2(.15, 0), float2(1.05, .42)); float tail = max(abs(q.y) - .10 - (-.72 - q.x) * .75, max(q.x + .72, -1.42 - q.x + abs(q.y) * -.25)); float fin = max(Ell(q, float2(.1, .42), float2(.45, .24)), -q.y); Inked(c, tail, tint, aa, .05); Inked(c, fin, tint * .8, aa, .05); float2 g = q * float2(5.2, 6.5); g.x += .5 * step(.5, frac(floor(g.y) * .5)); float sc = abs(length(frac(g) - float2(.2, .5)) - .46); float3 col = lerp(tint, float3(1, .96, .88), smoothstep(.02, .20, -q.y)); col = lerp(col, col * .55, saturate(1 - sc * 9) * step(q.x, .62) * .8); Inked(c, b, col, aa, .055); Inked(c, length(q - float2(.86, .08)) - .075, float3(1, .98, .9), aa, .025); Put(c, length(q - float2(.88, .08)) - .035, ink, aa);
                }
                else { float d = abs(length(p) - h.x * .86) - i.f.x; Put(c, d, tint, aa); }
                c.a *= i.t.a; return half4(Safe(k > 1.5 && k < 2.5 && c.a < .6 ? c.rgb : Print(c.rgb, s)), c.a);
            }
        #endif
            ENDHLSL
        }
    }
}
