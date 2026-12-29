// A film of 1902, coloured by hand: everything is grey paint on canvas and wood, each reel is bathed in one dye, and only stars, spikes and the acrobat's costume carry a colour of their own, laid on a little beside the lines. BACK: the painted backdrops. SET: the cloud boards he runs on. FIG: the acrobat. OVER: grain, scratches, the corners of the frame and the iris. Without a word: star, spike, thunder cloud on ropes, hat.
Shader "Sap/SkyRunner"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _SrNow, _SrCam, _SrScene, _SrIris, _SrDye; /* now: seconds, frame number of the film, flicker, flash; cam: x of the runner, points per metre, the ground's y, height; scene: this backdrop, the next, how far, lightning; iris: x, y, radius, grain; dye: the reel's colour */
    float3 Tone(float l) { l = saturate(l); return lerp(float3(.012, .010, .012), float3(1.0, .93, .80), l * l * .55 + l * .45) * lerp(float3(1, 1, 1), _SrDye.rgb, .78) * _SrNow.z; }
    /* what a brush leaves on canvas */
    float Brush(float2 p, float s) { return Noise3(float3(p.x * .022, p.y * .11, s)) * .6 + Noise3(float3(p.x * .09, p.y * .35, s + 5)) * .4 - .5; }
    float Seg(float2 p, float2 a, float2 b, float ra, float rb) { float2 d = b - a; float h = saturate(dot(p - a, d) / max(1e-5, dot(d, d))); return length(p - a - d * h) - lerp(ra, rb, h); }
    /* a friendly face, -1 to 1: brows, eyes, nose, smile, cheeks; darkness 0 to 1 */
    float Face(float2 q, float w) { float2 e = float2(abs(q.x) - .34, q.y - .16); float d = length(e * float2(1, .72)) - .10; d = min(d, abs(length(e - float2(0, .06)) - .24) + .0 - .030 + 9 * step(e.y, .16)); float m = abs(length(q - float2(0, .10)) - .56) - .045; m = max(m, q.y + .22); d = min(d, m); d = min(d, Seg(q, float2(.02, .12), float2(-.07, -.14), .022, .035)); return saturate(.5 - d / w) + .22 * smoothstep(.22, .05, length(float2(abs(q.x) - .52, q.y + .14))); }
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
            #pragma multi_compile_local_fragment _ BACK SET FIG OVER
            struct V { float4 cs : SV_POSITION; float4 px : TEXCOORD0; float2 p : TEXCOORD1; half4 c : COLOR; float4 f : TEXCOORD2; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); float2 q = float2(ws.x / .02 + 206, _SrCam.w * .5 - ws.y / .02); o.px = float4(q, (q.x - 74) / _SrCam.y + _SrCam.x, (_SrCam.z - q.y) / _SrCam.y); o.p = i.pos.xy * 2; o.cs = TransformWorldToHClip(ws); o.c = half4(Lin(t.rgb), t.a); return o; }
        #if defined(BACK)
            /* a painted cloud: three humps */
            float Puff(float2 q, float r) { float d = length(q * float2(.62, 1)) - r; d = min(d, length((q - float2(r * 1.15, r * .30)) * float2(.8, 1)) - r * .62); d = min(d, length((q + float2(r * 1.2, -r * .34)) * float2(.8, 1)) - r * .56); return max(d, q.y - r * .62); }
            float Scene(int id, float2 p, float w)
            {
                float H = _SrCam.z, u = saturate(p.y / H), cx = _SrCam.x * _SrCam.y, l, b = Brush(p + float2(cx * .02, 0), id); float2 s = float2(275, _SrCam.z * .42);
                if (id == 0) { l = lerp(.42, .74, u) + b * .16; float2 q = (p - s) / 62; float R = length(q), an = atan2(q.y, q.x) / 6.2831853 * 16 + _SrNow.y * .05; float ray = saturate(.5 - (abs(frac(an) - .5) * R * .39 - .20 * saturate(1.95 - R)) * 62 / w); l = lerp(l, .92, ray * step(1.1, R) * step(R, 1.95)); l = lerp(l, .20, saturate(.5 - (abs(R - 1) - .05) * 62 / w)); l = lerp(l, .90 - .22 * R * R, saturate(.5 - (R - .97) * 62 / w)); l -= Face(q * float2(1, -1), w / 62) * .62 * step(R, .97); }
                else if (id == 1) { l = lerp(.10, .30, u) + b * .10; float2 g = p + float2(cx * .03, 0); float2 c = floor(g / 46); float2 o = g - (c + .5) * 46 - (float2(Hash21(c), Hash21(c + 7)) - .5) * 30; float tw = .6 + .4 * sin(_SrNow.x * 5 + c.x * 3 + c.y); l += saturate(1.6 - (abs(o.x) + abs(o.y)) / 2.2) * tw * .8 * step(p.y, H * .86); float2 q = (p - s) / 74; float R = length(q); float cr = max(R - 1, .82 - length(q - float2(.62, -.05))); l = lerp(l, .86 - .25 * abs(q.y) + b * .15, saturate(.5 - cr * 74 / w)); l = lerp(l, .05, saturate(.5 - (abs(cr) - .025) * 74 / w)); float e = min(abs(length(q - float2(-.42, -.22)) - .15) - .025 + 9 * step(q.y, -.20), Seg(q, float2(-.40, .36), float2(-.22, .32), .03, .02)); l = lerp(l, .05, saturate(.5 - e * 74 / w)); }
                else if (id == 2) { l = lerp(.20, .44, u) + b * .22; for (int k = 0; k < 3; k++) { float y0 = H * (.20 + .17 * k), x = p.x + cx * (.03 + .03 * k) + k * 97; float hump = 26 * abs(sin(x * .019 + k)) + 13 * abs(sin(x * .047 + k * 2)); float d = p.y - y0 - hump; l = lerp(l, .13 + .09 * k + .20 * smoothstep(-46, 0, d) + b * .10, saturate(.5 - d / w)); l = lerp(l, .04, saturate(.5 - (abs(d) - 1) / w)); } float rx = p.x + p.y * .32 + _SrNow.y * 37; float r1 = step(.86, Hash21(float2(floor(rx / 5), floor(p.y / 60 + Hash21(float2(floor(rx / 5), 3)) * 9 - _SrNow.y * .6)))); l += r1 * .10; float2 z = p - float2(300, H * .34); float zz = abs(z.x + 16 * (abs(frac(z.y / 60) - .5) * 4 - 1)) - 2.4; l += _SrScene.w * (.25 + .8 * saturate(.5 - zz / w) * step(0, z.y) * step(z.y, H * .48)); }
                else if (id == 3) { l = lerp(.50, .82, u) + b * .14; float2 q = p - float2(300 - fmod(cx * .05, 700) + 200, H * .30 + 6 * sin(_SrNow.x)); float R = length(q * float2(1, .92)); float bl = R - 46; float st = step(.5, frac(asin(clamp(q.x / max(1, sqrt(max(1, 2116 - q.y * q.y * .85))), -1, 1)) * 2.2 + .25)); l = lerp(l, (.34 + .42 * st) * (1.1 - .006 * abs(q.x + 14)), saturate(.5 - bl / w)); l = lerp(l, .05, saturate(.5 - (abs(bl) - .8) / w)); float bk = max(abs(q.x) - 9, abs(q.y - 78) - 7); bk = min(bk, max(min(abs(q.x - 10 - (68 - q.y) * .55), abs(q.x + 10 + (68 - q.y) * .55)) - .7, abs(q.y - 56) - 16)); l = lerp(l, .10, saturate(.5 - bk / w)); for (int k = 0; k < 2; k++) { float cw = 58 + 24 * k, x = p.x + cx * (.10 + .08 * k), i2 = floor(x / cw), f = x / cw - i2, h = Hash21(float2(i2, k + 3)); float top = H * (.80 + .07 * k) - 62 * h + (abs(f - .5) - .5) * 34 * step(.35, h); float ch = max(abs(f - .28) * cw - 4, top - 26 - p.y); float d = min(top - p.y, ch); l = lerp(l, .44 - .20 * k + .10 * b - .1 * step(.5, frac(p.y / 7)) * step(top, p.y), saturate(.5 - d / w)); l = lerp(l, .04, saturate(.5 - (abs(d) - .8) / w)); } }
                else { l = lerp(.12, .34, u) + b * .20; float2 q = (p - s) / 50; float R = length(q); float2 g = p + float2(cx * .04, 0); float2 c = floor(g / 38); float2 o = g - (c + .5) * 38 - (float2(Hash21(c), Hash21(c + 7)) - .5) * 26; l += saturate(1.4 - length(o) / 1.5) * .7; float2 e = float2(q.x * .94 + q.y * .34, (q.y * .94 - q.x * .34) * 3.6); float E = length(e); float ring = max(E - 2.0, 1.45 - E); float pl = saturate(.5 - (R - 1) * 50 / w); float inF = step(0, e.y); float body = .82 - .40 * saturate(dot(q, float2(.6, .6))) - .16 * step(.5, frac(e.y * .42)); l = lerp(l, .78, saturate(.5 - ring * 14 / w) * (1 - pl)); l = lerp(l, body, pl); l = lerp(l, .05, saturate(.5 - (abs(R - 1) - .02) * 50 / w)); l = lerp(l, .92, saturate(.5 - ring * 14 / w) * inF); float2 k = p - float2(420 - fmod(_SrNow.x * 34 + 90, 620), H * .20 + fmod(_SrNow.x * 34 + 90, 620) * .10); l += saturate(1 - length(k) / 7) + .55 * saturate(1 - abs(k.y + k.x * .10) / (2 + k.x * .045)) * step(0, k.x) * saturate(1 - k.x / 120); }
                /* two flat clouds on wires pass in front of every backdrop */
                for (int j = 0; j < 2; j++) { float sp = j == 0 ? .16 : .30, W2 = 560 + 140 * j; float X = p.x + cx * sp + j * 260; float i3 = floor(X / W2); float2 q = float2(X - (i3 + .5) * W2, H * (j == 0 ? .60 : .26) + 40 * (Hash21(float2(i3, j)) - .5) - p.y); q.y = -q.y; float r = 24 + 10 * j; float d = Puff(q * float2(1, 1), r); float wr = min(abs(q.x - r * .6), abs(q.x + r * .6)) - .4; l = lerp(l, l * .6, saturate(.5 - wr / w) * step(q.y, 0)); float base = id == 1 || id == 4 ? .42 : id == 2 ? .34 : .86; l = lerp(l, base - .010 * q.y + b * .16, saturate(.5 - d / w)); l = lerp(l, base * .35, saturate(.5 - (abs(d) - .9) / w)); }
                return l;
            }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px.xy; float w = fwidth(p.x) * 1.3 + 1e-4; float a = Scene((int)(_SrScene.x + .5), p, w); if (_SrScene.z > .002) { float edge = saturate((_SrScene.z * 560 - 60 - p.x + 26 * Brush(p.yx, 3)) / 5); if (edge > 0) a = lerp(a, Scene((int)(_SrScene.y + .5), p, w), edge); a = lerp(a, .03, 1 - saturate(abs(_SrScene.z * 560 - 60 - p.x) / 6)); }
                a *= .90 + .10 * step(.06, abs(frac(p.x / 137 + .3) - .5) * 2); return half4(Safe(Tone(a) + _SrNow.w * .5), 1);
            }
        #elif defined(SET)
            /* boards and billows between the two ends; f: left end, right end (metres), top, 0 for the ground, 1 for a high cloud */
            half4 frag(V i) : SV_Target
            {
                float2 q = i.px.zw; float w = fwidth(q.x) * 1.3 + 1e-5, y = q.y - i.f.z, hi = i.f.w, e = min(q.x - i.f.x, i.f.y - q.x); float l = 0, a = 0; float b = Brush(i.px.zw * 46, 2);
                /* never a whole number that is chosen: the compiler packs it into a decimal of 1e-45 and the chip makes 0 of it */ float n = hi > .5 ? 1.5 : 5.5; for (int k = 0; k < 6; k++) { if (k > n) break; float cw = .92 + .16 * k, x = q.x + k * .47, c = floor(x / cw), f = (x / cw - c - .5) * 2, h = .30 + .22 * Hash21(float2(c, k + 11 + hi * 5)); float top = -.10 - k * (hi > .5 ? .20 : .62) + h * sqrt(saturate(1 - f * f)) * (k == 0 ? .30 : 1) - (hi > .5 ? .10 : 0); float side = e - .04 - .16 * k + .13 * abs(sin(y * 2.9 + k * 1.3)); if (hi > .5) { top = -.06; side = e + .16 - .5 * saturate(-y - .1); } float d = max(y - top, -side); if (hi > .5) d = max(d, -.16 - .34 * sqrt(saturate(1 - f * f)) * (1 - .35 * k) - y); float in_ = saturate(.5 - d / w); float sh = lerp(.88, .42, saturate((top - y) * 1.15)) - .20 * saturate(abs(f) - .55) - .05 * k + b * .20; l = lerp(l, sh, in_); l = lerp(l, .06, saturate(.5 - (abs(d) - .018) / w) * step(d, .02) * (hi > .5 || k == 0 ? 1 : step(-side, y - top + .01))); a = max(a, saturate(.5 - (d - .02) / w)); }
                /* the boards he runs on */
                float bd = max(abs(y + .065) - .065, -e); float pl = saturate(.5 - bd / w); float x2 = q.x / .84; float seam = abs(frac(x2) - .5) * .84; float wl = .60 + .16 * Hash21(float2(floor(x2 + .5), 1)) + b * .3; wl = lerp(wl, .95, saturate(.5 - (abs(y + .012) - .012) / w)); wl = lerp(wl, .05, saturate(.5 - (abs(y + .118) - .014) / w)); wl = lerp(wl, .08, saturate(.5 - (.42 - seam - .012) / w)); l = lerp(l, wl, pl); a = max(a, pl); return half4(Safe(Tone(l) + _SrNow.w * .5), a);
            }
        #elif defined(FIG)
            /* the acrobat, metres round his middle: f: step of the run (or -1 in the air), vertical speed -1 to 1, parasol open 0 to 1, hat 0 or 1 */
            half4 frag(V i) : SV_Target
            {
                float2 q = i.p * 1.25; float w = fwidth(q.x) * 1.3 + 1e-5; float go = step(0, i.f.x), s = sin(i.f.x), c0 = cos(i.f.x), air = 1 - go, vy = i.f.y; float l = 0, a = 0; float3 col = 1; float bob = go * abs(c0) * .045; float2 hip = float2(0, -.02 + bob), neck = float2(.075, .335 + bob), hd = float2(.115, .47 + bob);
                #define PART(d, v) { float dd = d; float o = saturate(.5 - (dd - .022) / w); l = lerp(l, .03, o); a = max(a, o); l = lerp(l, v, saturate(.5 - dd / w)); }
                float t1 = go * s * .95 + air * (.95 - .25 * vy), t2 = go * -s * .95 + air * (-.55 + .5 * vy), k1 = go * (.35 + .85 * saturate(-c0)) + air * 1.25, k2 = go * (.35 + .85 * saturate(c0)) + air * .75;
                float2 n1 = hip + .20 * float2(sin(t1), -cos(t1)), f1 = n1 + .21 * float2(sin(t1 - k1), -cos(t1 - k1)), n2 = hip + .20 * float2(sin(t2), -cos(t2)), f2 = n2 + .21 * float2(sin(t2 - k2), -cos(t2 - k2)); float u1 = go * -s + air * (1.9 + .5 * vy), u2 = go * s + air * (-1.5 - .5 * vy); float2 sh = float2(.05, .265 + bob); float2 e2 = sh + .15 * float2(sin(u2), -cos(u2)), h2 = e2 + .15 * float2(sin(u2 + .9), -cos(u2 + .9)), e1 = sh + .15 * float2(sin(u1), -cos(u1)), h1 = e1 + .15 * float2(sin(u1 + .9), -cos(u1 + .9));
                if (i.f.z > .01) { h1 = sh + float2(.12, .27); e1 = sh + float2(.13, .08); }
                PART(min(Seg(q, sh, e2, .045, .040), Seg(q, e2, h2, .038, .042)), .52) PART(min(min(Seg(q, hip, n2, .085, .060), Seg(q, n2, f2, .056, .040)), Seg(q, f2, f2 + float2(.075, -.012), .042, .030)), .40) PART(min(min(Seg(q, hip, n1, .090, .064), Seg(q, n1, f1, .060, .042)), Seg(q, f1, f1 + float2(.08, -.012), .045, .032)), .78)
                float tr = Seg(q, hip + float2(0, .02), sh + float2(.01, -.02), .108, .125); float stripe = step(.5, frac((q.y - bob) * 9.5)); PART(tr, .86) l = lerp(l, .30, stripe * saturate(.5 - (tr + .008) / w)); PART(Seg(q, neck - float2(0, .05), neck + float2(.02, .03), .045, .045), .74) PART(length((q - hd) * float2(1, .94)) - .125, .86) PART(length(q - hd - float2(.128, -.008)) - .026, .80)
                float mo = min(Seg(q, hd + float2(.08, -.045), hd + float2(.165, -.030), .022, .006), Seg(q, hd + float2(.08, -.045), hd + float2(.01, -.028), .020, .004)); l = lerp(l, .03, saturate(.5 - mo / w)); l = lerp(l, .03, saturate(.5 - (length((q - hd - float2(.068, .030)) * float2(1, .75)) - .016) / w));
                if (i.f.w > .5) { float2 o = q - hd - float2(-.012, .095); float ht = max(length(o * float2(1, 1.05)) - .115, -o.y); PART(min(ht, Seg(o, float2(-.155, .0), float2(.155, .0), .016, .016)), .13) l = lerp(l, .55, saturate(.5 - (abs(o.y - .03) - .014) / w) * saturate(.5 - ht / w)); }
                PART(min(Seg(q, sh, e1, .048, .042), Seg(q, e1, h1, .040, .046)), .86)
                float3 rose = float3(1.05, .30, .34), teal = float3(.07, .90, .84); float2 pj = q + float2(.016, .010) * float2(sin(_SrNow.y * 2.1), cos(_SrNow.y * 1.7));
                if (i.f.z > .01) { float2 o = q - h1 - float2(.02, .30); PART(Seg(q, h1 - float2(0, .06), h1 + float2(.02, .33), .012, .012), .2) float R = .36 * i.f.z + .05; float dm = max(length(o * float2(1, 1.25) + float2(0, .10)) - R, -o.y - .055 + .035 * abs(sin(o.x / R * 9.4))); PART(dm, .90) float rib = step(.5, frac(asin(clamp(o.x / R, -1, 1)) * 1.6 + .5)); l = lerp(l, .62, rib * saturate(.5 - (dm + .01) / w)); col = lerp(col, rose, saturate(.5 - (dm + .012 - (pj.x - q.x)) / w)); }
                float tint = min(tr, min(min(Seg(pj, hip, n1, .090, .064), Seg(pj, hip, n2, .085, .060)), Seg(pj, hip, sh, .11, .125))); col = lerp(col, teal, saturate(.5 - tint / w) * (1 - saturate(.5 - (length(pj - hd) - .11) / w))); float3 c = lerp(Tone(l), l * float3(1.10, .97, .80) * _SrNow.z, .6); c = lerp(c, l * col * 1.22 * _SrNow.z, 1 - step(.99, min(col.r, col.g))); return half4(Safe(lerp(c, float3(1, .95, .85), i.c.g > .5 ? 0 : .6)), a * i.c.a);
            }
        #elif defined(OVER)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px.xy; float H = _SrCam.w, fr = _SrNow.y; float g = Hash21(floor(p * .8) + float2(fmod(fr, 23) * 17.3, fmod(fr, 29) * 9.1)) - .5; float a = abs(g) * .12 * _SrIris.w; float3 c = g > 0 ? float3(1, .95, .85) : float3(0, 0, 0);
                /* scratches that wander from frame to frame, a hair, a speck */
                for (int k = 0; k < 2; k++) { float on = step(.45, Hash21(float2(floor(fr / 7), k))), x = 412 * Hash21(float2(floor(fr / 19), k + 4)) + 2 * sin(fr + k); float s = saturate(1.1 - abs(p.x - x - 2 * sin(p.y * .01)) / .7) * on * .30 * _SrIris.w; if (s > a) { a = s; c = k == 0 ? float3(1, .95, .85) : float3(.02, .02, .02); } }
                float2 sp = float2(412 * Hash21(float2(fr, 1)), H * Hash21(float2(fr, 2))); float bl = saturate((3.6 * Hash21(float2(fr, 3)) - length((p - sp) * float2(1, .7))) * 1.2) * step(.6, Hash21(float2(fr, 4))) * _SrIris.w; if (bl > a) { a = bl * .8; c = .02; }
                /* the gate of the projector: dark, round corners */
                float2 e = abs(p - float2(206, H * .5)) - float2(206, H * .5) + 34; float d = length(max(e, 0)) - 30; float dk = max(saturate(.5 + d / 3), .42 * smoothstep(.55, 1.15, length((p - float2(206, H * .5)) / float2(206, H * .5)) * .82)); c = lerp(c * a, 0, dk) / max(1e-3, 1 - (1 - a) * (1 - dk)); a = 1 - (1 - a) * (1 - dk);
                /* the iris */
                float R = length(p - _SrIris.xy) - _SrIris.z; float ir = saturate(.5 + R / 5); c = lerp(c, float3(.010, .009, .010), ir); a = max(a, ir); return half4(Safe(c), a);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float2 q = i.p; float k = i.f.z, w = fwidth(q.x) * 1.3 + 1e-4, wy = fwidth(q.y) * 1.3 + 1e-4; float2 j = float2(sin(_SrNow.y * 1.9 + i.f.y), cos(_SrNow.y * 2.3 + i.f.y)) * .05;
                if (k < .5) { /* a star with a face, gold laid on by hand */ q *= 1.12; float an = atan2(q.x, q.y); float R = length(q); float r5 = .74 / cos((abs(frac(an / 1.2566371 + .5) - .5) * 1.2566371 - 0)) * .0 + .62 + .30 * cos(an * 5) * .72 + .06 * cos(an * 10); float d = R - r5; float l = lerp(0, .96 - .25 * saturate(-q.y), saturate(.5 - d / w)); l -= Face(q / .52, w / .52) * .80 * step(R, .5); float2 q2 = q + j; float an2 = atan2(q2.x, q2.y); float d2 = length(q2) - (.62 + .216 * cos(an2 * 5) + .06 * cos(an2 * 10)); float a = saturate(.5 - (d - .085) / w); float3 c = lerp(Tone(l), l * float3(1.45, .88, .12) * _SrNow.z, saturate(.5 - (d2 + .02) / w)); return half4(Safe(c), a * i.c.a); }
                if (k < 1.5) { /* a painted spike, red; f.x: how high it is for its width */ float h = (q.y + 1) * .5; float d = (abs(q.x) - (1 - h) * .92) * .8; d = max(d, -h); float l = q.x < -.18 * (1 - h) ? .86 : .52; l += .12 * step(.5, frac(h * 5 + q.x * .4)) - .1; l = lerp(l, .03, saturate(.5 - (abs(d + .06) - .055) / w)); float a = saturate(.5 - d / w); float2 q2 = q + j; float d2 = (abs(q2.x) - (1 - (q2.y + 1) * .5) * .92); float3 c = lerp(Tone(l), l * float3(1.7, .16, .07) * _SrNow.z, saturate(.5 - d2 / w)); return half4(Safe(c), a); }
                if (k < 2.5) { /* a thunder cloud on ropes: f.x width against height */ float2 m = float2(q.x * i.f.x, q.y); float d = 9; for (int n = 0; n < 5; n++) { float t = (n - 2) / 2.0; d = min(d, length((m - float2(t * (i.f.x - .52), .28 + .16 * (n % 2))) * float2(1, 1)) - .50 + .06 * abs(t)); } d = max(d, -m.y - .20); float ww = fwidth(m.y) * 1.3 + 1e-4; float l = .30 + .34 * saturate(m.y * .8 + .3) + Brush(i.px.zw * 40, 4) * .2; l = lerp(l, .02, saturate(.5 - (abs(d) - .035) / ww)); float a = saturate(.5 - (d - .03) / ww); float bx = m.x / .42, bf = (frac(bx) - .5) * .42, by = saturate((m.y + 1) / .85); float bo = abs(bf + .06 * (step(.5, by) * 2 - 1) * (1 - abs(by * 2 - 1))) - .085 * by; bo = max(bo, max(abs(m.x) - i.f.x + .08, max(-m.y - 1, m.y + .12))); float ba = saturate(.5 - (bo - .03) / ww); float on = .72 + .28 * sin(_SrNow.y * 1.3 + floor(bx) * 2); float3 c = Tone(l); c = lerp(c, lerp(Tone(.03), float3(1.75, .18, .08) * on * _SrNow.z, saturate(.5 - bo / ww)), ba * (1 - saturate(.5 - d / ww))); return half4(Safe(c), max(a, ba)); }
                if (k < 3.5) { return half4(Tone(.10), saturate(.5 - (abs(q.x) - .5) / w)); } /* a rope */
                if (k < 4.5) { float2 o = q - float2(0, -.25); float d = min(max(length(o * float2(1.35, 1.05)) - .82, -o.y), max(abs(o.y) - .10, abs(q.x) - .95)); float ww = max(w, wy); float l = lerp(.03, i.f.x > .5 ? .80 : .16, saturate(.5 - (d + .09) / ww)); l = lerp(l, i.f.x > .5 ? .15 : .6, saturate(.5 - (abs(o.y - .22) - .07) / ww) * saturate(.5 - (d + .07) / ww)); return half4(Tone(l), saturate(.5 - d / ww) * i.c.a); } /* a hat */
                if (k < 5.5) { float an = atan2(q.y, q.x) / 6.2831853 * i.f.y, R = length(q); float d = max(abs(frac(an) - .5) * R - .10 * (1 - R), abs(R - i.f.x) - .22); return half4(i.c.rgb * _SrNow.z, i.c.a * saturate(.5 - d / w)); } /* strokes all round */
                float2 e = abs(q) * i.f.xy - i.f.xy; float d = max(e.x, e.y), wd = fwidth(d) + 1e-4; float ln = min(abs(d + 7) - 1.3, abs(d + 12) - .5); float3 c = lerp(float3(.012, .010, .012), float3(.85, .76, .58), saturate(.5 - ln / wd)); return half4(c, i.c.a * saturate(.5 - d / wd)); /* a title card */
            }
        #endif
            ENDHLSL
        }
    }
}
