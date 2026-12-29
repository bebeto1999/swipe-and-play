// Coloured chalk on a street, seen from above. The chalk only catches on the high grains of the asphalt, and the asphalt stays where it is while the drawings move over it. Water comes from below and takes everything with it.
// _Fx.z says what: 0 a row of the street (x: 0 meadow, 1 road, 2 river, 3 rails; y: see there; w: its number), 1 tree or rock, 2 car, 3 log, 4 lily pad, 5 train, 6 cat, 7 fish, 8 dust, 9 paw, 10 stroke, 11 ring, 12 warning light.
Shader "Sap/HopRoad"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    float4 _HrNow, _HrGround, _HrLight, _HrLamp; /* now: seconds, where the water stands, how much of the chalk is dust (0 to 1), how dark it is */
    float Cap(float2 p, float2 a, float2 b, float r) { float2 q = p - a, d = b - a; return length(q - d * saturate(dot(q, d) / max(dot(d, d), 1e-5))) - r; }
    float Ell(float2 p, float2 c, float2 r) { float2 q = (p - c) / r; return (length(q) - 1) * min(r.x, r.y); }
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float Grain(float2 w) { return Noise3(float3(w * 13, 3)) * .42 + Noise3(float3(w * 29, 7)) * .58; }
    float3 Ground(float2 w, float g) { float2 k = floor(w * 34); float h = Hash21(k + 11); float3 c = _HrGround.rgb * (.62 + .62 * g); c *= .86 + .26 * Noise3(float3(w * .45, 5)); c += _HrGround.rgb * (step(.90, h) * .55 - step(h, .10) * .35); return c; }
    /* how much chalk lies here: the harder it is pressed, the deeper into the grain it goes */
    float Lay(float d, float aa, float g, float press) { float a = saturate(.5 - (d + (g - .5) * .045) / aa); float t = .74 - press * .52; return a * smoothstep(t - .15, t + .15, g); }
    float Hatch(float2 p, float k) { return .50 + .50 * smoothstep(-.5, .4, sin((p.x * .82 + p.y) * k + sin(p.x * 3.1 + p.y * 1.7) * .9)); }
    float Wet(float2 w) { float e = _HrNow.y + .22 * sin(w.x * 1.7 + _HrNow.x * .9) + .12 * sin(w.x * 4.3 - _HrNow.x * 1.4); return smoothstep(.75, -.15, w.y - e + (Noise3(float3(w.x * 2.2, w.y * 1.6 - _HrNow.x * .3, 2)) - .5) * .7); }
    float3 Lit(float2 w) { float2 q = float2(w.x + 2.6, frac(w.y / 13) * 13 - 6.5); float l = exp(-dot(q, q) / 16); return _HrLight.rgb + _HrLamp.rgb * l; }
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
            #pragma multi_compile_local_fragment _ ROWS
            struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 cs : SV_POSITION; float4 p : TEXCOORD0; float2 h : TEXCOORD1; half4 t : COLOR; float4 f : TEXCOORD2; };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float4x4 m = GetObjectToWorldMatrix(); float2 s = float2(length(m._m00_m10_m20), length(m._m01_m11_m21)); float3 w = TransformObjectToWorld(i.pos); o.p = float4(i.pos.xy * s, w.xy); o.h = s * .5; o.cs = TransformWorldToHClip(w); o.t = half4(Lin(t.rgb), t.a); return o;
            }
        #if defined(ROWS)
            half4 frag(V i) : SV_Target
            {
                float2 w = i.p.zw; float y = i.p.y, aa = fwidth(w.x) * 1.4 + 1e-5, T = _HrNow.x, g = Grain(w), k = i.f.x, wet = Wet(w); float3 base = Ground(w, g), c = base; float n = i.f.w; float dry = 1 - wet;
                if (k < .5)
                {
                    float r = Hash21(float2(n, 3)); float press = (.44 + .06 * r) * (.80 + .4 * Noise3(float3(w * .7, 1))) * Hatch(w * float2(1, r > .5 ? 1 : -1) + r * 3, 13); c = lerp(c, i.t.rgb * 1.02, (.26 + .62 * Lay(-1, aa, g, press)) * dry);
                    float2 q = float2(w.x * 1.15 + r * 7, y); float id = floor(q.x); q.x = frac(q.x) - .5; float h1 = Hash21(float2(id, n)); float2 o = float2((h1 - .5) * .5, -.30 + .45 * Hash21(float2(n, id + 5))); float bl = min(Cap(q / float2(1.15, 1), o, o + float2(-.10, .17), .012), min(Cap(q / float2(1.15, 1), o, o + float2(.01, .22), .012), Cap(q / float2(1.15, 1), o, o + float2(.11, .15), .012))); c = lerp(c, i.t.rgb * 1.5 + .06, .9 * Lay(bl + step(.40, h1), aa, g, .95) * dry);
                }
                else if (k < 1.5)
                {
                    float3 wh = float3(.80, .78, .72); float up = step(.5, frac(i.f.y * .5)), dn = step(1.5, i.f.y); float line1 = max(abs(y - .5) - .035, .28 - abs(frac(w.x * .62 + n * .37) - .5)); c = lerp(c, wh, up * Lay(line1, aa, g, .88) * dry); line1 = max(abs(y + .5) - .035, .28 - abs(frac(w.x * .62 + (n - 1) * .37) - .5)); c = lerp(c, wh, dn * Lay(line1, aa, g, .88) * dry);
                    c = lerp(c, wh, (1 - up) * Lay(abs(y - .43) - .028, aa, g, .9) * dry); c = lerp(c, wh, (1 - dn) * Lay(abs(y + .43) - .028, aa, g, .9) * dry);
                }
                else if (k < 2.5)
                {
                    float v = i.f.y; float X = w.x - T * v; float press = .60 * (.8 + .4 * Noise3(float3(X * .8, y * 2 + n, 1))) * Hatch(float2(X * .35, w.y * 1.2), 22); c = lerp(c, i.t.rgb, (.34 + .62 * Lay(-1, aa, g, press)) * dry); float hue = 0;
                    for (float q = 0; q < 2; q++) { float yy = y + .24 - .47 * q + .07 * sin(X * 4.2 + q * 2.3 + n), seg = abs(frac(X * .33 + q * .5 + n * .21) - .5); hue = max(hue, Lay(max(abs(yy) - .024, seg - .30), aa, g, .9)); } c = lerp(c, i.t.rgb * .35 + .62, hue * dry);
                }
                else
                {
                    float wa = i.f.y; float sl = max(abs(frac(w.x * 1.35) - .5) / 1.35 - .10, abs(y) - .40); c = lerp(c, float3(.36, .19, .10), Lay(sl, aa, g, .72) * dry); c = lerp(c, float3(.72, .74, .80), Lay(abs(abs(y) - .24) - .035, aa, g, .98) * dry); c = lerp(c, float3(.95, .16, .10), wa * (.25 + .5 * Lay(-1, aa, g, .42 * Hatch(w, 22))) * dry);
                }
                /* the water: dark street with a glint, a last milky trace of the colours at its edge */
                float edge = wet * (1 - wet) * 4; float gl = Noise3(float3(w.x * .7, w.y * .32, 8)) * .7 + Noise3(float3(w.x * 2.1 + T * .1, w.y * .9 - T * .2, 4)) * .3; float2 rc = floor(w * .8), rf = frac(w * .8) - .5; float r1 = Hash21(rc + 5), rt = frac(T * .55 + r1); rf -= (float2(r1, Hash21(rc + 9)) - .5) * .5; float ring = smoothstep(.035, .0, abs(length(rf) - rt * .42)) * (1 - rt) * step(.45, frac(r1 * 7 + floor(T * .55 + r1) * .37)); c = lerp(c, base * float3(.42, .47, .56) + float3(.05, .075, .11) * smoothstep(.38, .72, gl) + ring * float3(.16, .19, .23), wet * .95); c += edge * float3(.16, .17, .18) * (.4 + .8 * g);
                return half4(Safe(c * Lit(w)), 1);
            }
        #else
            static float4 C; static float gr, aw; static float3 bs;
            /* wipes a place clean and draws on it: fill hatched, outline pressed hard */
            void Fill(float d, float3 col, float press) { float a = saturate(.5 - d / aw); C.rgb = lerp(C.rgb, lerp(bs, col, .42), a); C.a = max(C.a, a * .94); C.rgb = lerp(C.rgb, col, Lay(d, aw, gr, press)); }
            void Draw(float d, float3 col, float press) { float a = Lay(d, aw, gr, press); C.rgb = lerp(C.rgb, col, a); C.a = max(C.a, a); }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.p.xy, h = i.h, w = i.p.zw; float k = i.f.z, T = _HrNow.x, wet = k > 5.5 && k < 6.5 ? 0 : Wet(w); aw = (fwidth(w.x) + fwidth(w.y)) * .75 + 1e-5; gr = Grain(w); bs = Ground(w, gr) * .72; C = float4(bs, 0); float3 tint = i.t.rgb, wh = float3(.84, .82, .76);
                float st = floor(T * 5); float2 b = p + .013 * float2(sin(p.y * 11 + st * 2.4), sin(p.x * 11 + st * 1.7)); /* the drawings are redrawn five times a second */
                if (k < 1.5)
                {
                    if (i.f.x < .5) { float a = atan2(b.y, b.x), r = length(b) - .43 - .05 * sin(a * 7 + i.f.w * 5); Fill(r, tint, .80 * Hatch(b, 20)); Draw(abs(r) - .026, tint * 1.3 + float3(.42, .46, .30), 1); Draw(abs(length(b - float2(.05, .06)) - .20 - .03 * sin(a * 5)) - .018, tint * 1.3 + float3(.30, .34, .20), .9); }
                    else { float r = Box(b * float2(1, 1.15), float2(.36, .34), .22 + .06 * sin(i.f.w)); Fill(r, float3(.40, .40, .43), .85 * Hatch(b, 20)); Draw(abs(r) - .022, wh, .9); Draw(Cap(b, float2(-.12, .12), float2(.05, -.03), .016), wh, .8); Draw(Cap(b, float2(.05, -.03), float2(.02, -.18), .016), wh, .8); }
                }
                else if (k < 2.5)
                {
                    float len = i.f.w, dir = i.f.x; b.x *= dir; float hl = len * .5, tr = step(2, len); float wl = min(Box(float2(abs(b.x) - hl * .58, abs(b.y) - .37), float2(.14, .055), .03), 9); Fill(wl, float3(.10, .10, .11), .9); float d = Box(b, float2(hl - .03, .36), .15 - .07 * tr); Fill(d, tint, 1.05 * Hatch(b, 22)); Draw(abs(d) - .026, wh, 1.1);
                    if (tr > .5) { Draw(max(abs(b.x - hl + .62) - .022, d), wh, .95); Draw(Box(b - float2(hl - .36, 0), float2(.10, .25), .04), float3(.13, .20, .28), .95); float s = max(abs(frac(b.x * 1.9) - .5) / 1.9 - .02, max(abs(b.y) - .30, b.x - hl + .72)); Draw(max(s, d + .06), wh, .6); }
                    else { float g = Box(b - float2(.24, 0), float2(.10, .25), .05); g = min(g, Box(b + float2(.42, 0), float2(.07, .23), .04)); Draw(g, float3(.13, .20, .28), .95); Draw(abs(Box(b + float2(.10, 0), float2(.19, .24), .06)) - .016, wh, .8); if (i.f.y > .5 && i.f.y < 1.5) Draw(max(abs(abs(b.y) - .07) - .025, abs(b.x) - hl + .10), wh, .95); if (i.f.y > 1.5 && i.f.y < 2.5) Draw(length(b + float2(.10, 0)) - .10, wh, .95); if (i.f.y > 2.5) Draw(max(abs(b.x + .10) - .05, abs(b.y) - .17), float3(.95, .75, .15), 1); }
                    float2 lt = float2(hl - .08, .22); Draw(length(float2(b.x, abs(b.y)) - lt) - .065, float3(1, .86, .40), 1); float be = saturate((b.x - hl) / .9), cone = abs(abs(b.y) - .2) - .08 - be * .25; float cl = saturate(.5 - cone / .1) * (1 - be) * step(hl, b.x) * _HrNow.w; C.rgb = lerp(C.rgb, float3(1, .80, .42), cl * step(C.a, .01)); C.a = max(C.a, cl * .45);
                    Draw(length(float2(b.x + hl - .06, abs(b.y) - .22)) - .05, float3(.95, .13, .08), 1); float mo = max(abs(abs(b.y) - .2) - .014, max(b.x + hl + .10, -b.x - hl - .55 - .2 * sin(T * 20 + b.y * 9))); Draw(mo, wh, .55);
                }
                else if (k < 3.5) { float hl = i.f.w * .5; float d = Box(b, float2(hl - .02, .36), .20); Fill(d, tint, .95 * Hatch(b * float2(.3, 1.6), 24)); Draw(abs(d) - .024, tint * 1.6 + .08, .98); Draw(max(abs(b.y - .12 - .03 * sin(b.x * 4)) - .013, abs(b.x) - hl + .45), tint * .45, .9); Draw(max(abs(b.y + .11 - .03 * sin(b.x * 5 + 2)) - .013, abs(b.x + .2) - hl + .55), tint * .45, .9); float2 q = b - float2(hl - .20, 0); Draw(abs(length(q * float2(1.3, .75)) - .15) - .016, tint * 1.6 + .1, .95); Draw(length(q * float2(1.3, .75)) - .05, tint * 1.6 + .1, .9); }
                else if (k < 4.5) { float a = atan2(b.y, b.x) + i.f.x; float r = length(b) - .44; float cut = .30 - abs(a) * length(b) * 1.1; float d = max(r, cut * step(abs(a), .6)); Fill(d, tint, .78 * Hatch(b, 20)); Draw(abs(d) - .022, tint * 1.5 + .06, .95); Draw(max(abs(sin(a * 3.5)) * length(b) / 3.5 - .012, r + .10), tint * 1.5 + .06, .7); if (i.f.y > .5) { float a2 = atan2(b.y - .12, b.x + .14); float fl = length(b - float2(-.14, .12)) - .11 - .04 * cos(a2 * 5); Fill(fl, float3(.93, .40, .55), 1); Draw(length(b - float2(-.14, .12)) - .04, float3(1, .85, .3), 1); } }
                else if (k < 5.5) { float dir = i.f.x, hl = i.f.w * .5; b.x *= dir; float x = b.x + hl; float car = frac(x / 3) * 3 - 1.5; float d = Box(float2(car, b.y), float2(1.42, .40), .10); d = max(d, abs(b.x) - hl); Fill(d, tint, .92 * Hatch(b, 18)); Draw(abs(d) - .026, wh, 1); Draw(max(abs(abs(b.y) - .13) - .02, abs(car) - 1.25), wh, .85); Draw(Box(float2(abs(car) - .75, b.y), float2(.22, .055), .03), float3(.13, .20, .28), .95); float2 nose = float2(b.x - hl + .30, b.y); Draw(Box(nose, float2(.12, .28), .06), float3(1, .86, .40), 1); }
                else if (k < 6.5)
                {
                    /* the cat, seen from above, walking up its own y */
                    float s = i.f.w, hop = i.f.x; p /= s; b = p + .010 * float2(sin(p.y * 13 + st * 2.4), sin(p.x * 13 + st * 1.7)); aw /= s; float3 dk = tint * float3(.55, .38, .30); float sw = sin(i.f.y * 3.2) * .13, st2 = .10 * hop;
                    float2 t0 = float2(0, -.33 - st2 * .5), t1 = float2(sw, -.50 - st2), t2 = float2(sw * 2.1, -.62 - st2 * 1.6), t3 = float2(sw * 2.1 + .07 * cos(i.f.y * 3.2), -.75 - st2 * 1.6); float tail = min(Cap(b, t0, t1, .050), min(Cap(b, t1, t2, .046), Cap(b, t2, t3, .042))); Fill(tail - .026, wh, 1); Draw(tail, tint, 1); Draw(length(b - t3) - .042, wh, 1);
                    float ax = abs(b.x); float2 m = float2(ax, b.y); float legs = min(Cap(m, float2(.12, .10), float2(.165, .24 + hop * .22), .050), Cap(m, float2(.13, -.22), float2(.185, -.28 - hop * .22), .055)); Fill(legs - .026, wh, 1); Draw(legs, wh, 1);
                    float bod = Ell(b, float2(0, -.10), float2(.185, .295 + st2)); Fill(bod - .026, wh, 1); Draw(bod, tint, .97); float strp = max(abs(frac(b.y * 7.5 + .35 + ax * .8) - .5) / 7.5 - .022, max(bod + .02, .05 - ax)); Draw(strp, dk, .95);
                    float2 e0 = float2(ax, b.y - .24 - st2 * .6); float ear = max(dot(e0 - float2(.115, .235), normalize(float2(-.9, .55))), max(dot(e0 - float2(.115, .235), normalize(float2(1, .28))), -e0.y + .04)); Fill(ear - .026, wh, 1); Draw(ear, tint, 1); Draw(ear + .035, float3(.93, .42, .48), 1);
                    float hd = Ell(e0, float2(0, .055), float2(.178, .145)); Fill(hd - .026, wh, 1); Draw(hd, tint, 1); Draw(max(abs(b.x) - .016, max(-(e0.y - .06), e0.y - .165)), dk, .95); Draw(max(abs(ax - .06) - .013, max(-(e0.y - .08), e0.y - .16)), dk, .95); float2 wk = float2(ax - .15, e0.y - .11); Draw(max(min(abs(wk.y - wk.x * .25), abs(wk.y + wk.x * .22 - .02)) - .008, max(-wk.x, wk.x - .16)), wh, .9); Draw(Ell(e0, float2(0, .185), float2(.045, .028)), wh, 1);
                }
                else if (k < 7.5) { float2 q = b; q.y += .05 * sin(T * 4 + q.x * 6); float d = Ell(q, float2(.06, 0), float2(.25, .125)); float tl = max(abs(q.y) - .02 - (-.12 - q.x) * .75, max(q.x + .12, -.36 - q.x)); d = min(d, tl); Fill(d - .035, wh, 1); Draw(d, tint, 1); Draw(length(q - float2(.19, .025)) - .026, float3(.1, .1, .12), 1); Draw(abs(length(q - float2(.20, 0)) - .15) - .010 + step(q.x, .02) * 0, wh, .5 * step(q.x, .12)); }
                else if (k < 8.5) { float d = length(p) / h.x; float a = (1 - d) * i.t.a * 1.5; float t = .80 - saturate(a) * .55; C.a = smoothstep(t - .1, t + .1, gr) * saturate((1 - d) * 4) * saturate(a * 2); C.rgb = tint; return half4(Safe(C.rgb * Lit(w)), C.a * (1 - wet)); }
                else if (k < 9.5) { float2 q = p / i.f.w; float d = Ell(q, float2(0, -.10), float2(.13, .10)); d = min(d, min(length(q - float2(-.15, .04)) - .052, length(q - float2(.15, .04)) - .052)); d = min(d, min(length(q - float2(-.055, .12)) - .052, length(q - float2(.055, .12)) - .052)); Draw(d * i.f.w, tint, i.f.x > .5 ? 1.3 : .75); }
                else if (k < 10.5) { float d = Cap(p, float2(0, h.y - h.x), float2(0, -h.y + h.x), h.x * .55); Draw(d, tint, i.f.x); }
                else if (k < 11.5) { float d = abs(length(p) - h.x * .82) - i.f.x; Draw(d, tint, .9); }
                else { float r = length(b) - .16; Fill(r, lerp(float3(.25, .06, .05), float3(1, .20, .12), i.f.x), .95); Draw(abs(r) - .02, wh, 1); }
                C.a *= i.t.a * (1 - wet * .96); return half4(Safe(C.rgb * Lit(w)), C.a);
            }
        #endif
            ENDHLSL
        }
    }
}
