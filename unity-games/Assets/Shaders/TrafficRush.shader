// A main road from morning into the night. Everything bends away with the road (the vertex is moved by the square of its distance), so that the lanes under the wheels stay straight. SKY: sky, sun, moon, hills and the lit town. ROAD: asphalt, marks, verge, lamps' and headlights' pools. Without a word: lacquer, glass, lamps, trees, posts. SHADE: soft dark under a car, light pools, streaks of wind.
Shader "Sap/TrafficRush"
{
    Properties { [HideInInspector] _Src("Src", Float) = 1 [HideInInspector] _Dst("Dst", Float) = 0 [HideInInspector] _Zw("Zw", Float) = 1 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    /* now: seconds, night 0 to 1, turbo 0 to 1, height of the picture; bend: sideways, up, metres driven, horizon in points; me: x of the car, its headlights 0 to 1, flash, metres of the lamps' first post; sun: direction; the rest are colours of the hour, linear */
    float4 _TrNow, _TrBend, _TrMe, _TrSun, _TrSunC, _TrTop, _TrLow, _TrGrass, _TrAmb;
    float3 Bent(float3 p) { float z = max(0, p.z); p.x += _TrBend.x * z * z; p.y += _TrBend.y * z * z; return p; }
    float3 SkyAt(float3 r) { float u = saturate(r.y * 1.4 + .02); float3 c = lerp(_TrLow.rgb, _TrTop.rgb, sqrt(u)); c += _TrSunC.rgb * (.5 * pow(saturate(dot(r, _TrSun.xyz)), 24)); return r.y < 0 ? lerp(c, _TrLow.rgb * .28, saturate(-r.y * 7)) : c; }
    float3 Far(float3 c, float z) { float f = saturate((z - 45) / 165); return lerp(c, _TrLow.rgb, f * f * (3 - 2 * f)); }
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
            #pragma instancing_options assumeuniformscaling forcemaxcount:125 nolightprobe nolightmap
            #pragma multi_compile_local_fragment _ SKY ROAD SHADE
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; half3 n : TEXCOORD1; half4 c : COLOR; half4 m : TEXCOORD2; float2 q : TEXCOORD3; float4 f : TEXCOORD4; float3 eye : TEXCOORD5; };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); o.ws = TransformObjectToWorld(i.pos); o.n = NormalWS(i.n); float3 b = i.mat.w > .5 ? o.ws : Bent(o.ws); o.eye = b; o.cs = TransformWorldToHClip(b); o.c = half4(Lin(i.col.rgb) * lerp(Lin(t.rgb), 1, i.mat.z), t.a); o.m = half4(i.mat.x, i.mat.y * 4, i.col.a, 0); o.q = i.pos.xy; return o;
            }
        #if defined(SKY)
            half4 frag(V i) : SV_Target
            {
                float H = _TrNow.w; float2 p = float2(i.q.x * 412 + 206, H * .5 - i.q.y * H); float hz = _TrBend.w, y = hz - p.y, u = saturate(y / 420), w = fwidth(p.x) + 1e-4, nt = _TrNow.y; float cx = _TrBend.z * .05 + _TrBend.x * 60000; float3 c = lerp(_TrLow.rgb, _TrTop.rgb, sqrt(u));
                float2 s = p - _TrSunC.a * float2(0, 1) - float2(118, 0); float r = length(s); c += _TrSunC.rgb * (.85 * exp(-r / 34) + .30 * exp(-r / 130)) * (1 - nt); c = lerp(c, _TrSunC.rgb * 2.2 + .5, saturate(.5 - (r - 21) / w) * (1 - nt));
                float2 mo = p - float2(292, hz - 236); float mr = max(length(mo) - 19, 17 - length(mo - float2(9, -5))); c += nt * float3(.9, .92, .85) * saturate(.5 - mr / w) + nt * float3(.05, .07, .12) * exp(-length(mo) / 60); { float2 g = floor(p / 23); float h = Hash21(g + 5); float2 o = (g + .5 + (float2(h, Hash21(g + 9)) - .5) * .8) * 23; c += nt * saturate(1.4 - length(p - o)) * step(.55, h) * saturate(y / 90) * .9; }
                float cl = Noise3(float3(p.x * .008 + cx * .002 + _TrNow.x * .01, p.y * .030, 2)) * .62 + Noise3(float3(p.x * .024 + _TrNow.x * .014, p.y * .075, 7)) * .38; cl = smoothstep(.52, .76, cl) * saturate(y / 60) * saturate(1.4 - u); c = lerp(c, lerp(_TrLow.rgb * 1.12 + _TrSunC.rgb * .16, _TrTop.rgb, .25), cl * .72);
                /* two rows of hills, and the town before the nearer one */
                for (int k = 0; k < 2; k++) { float x = p.x + cx * (k == 0 ? .5 : 1) + k * 97; float h = (k == 0 ? 46 : 22) + (k == 0 ? 34 : 18) * (sin(x * .011 + k) * .6 + sin(x * .027 + 2 * k) * .4); float a = saturate(.5 + (h - y) / w); c = lerp(c, lerp(_TrGrass.rgb * .55, _TrLow.rgb, k == 0 ? .74 : .52), a); }
                { float x = p.x + cx * 1.15, cw = 19, id = floor(x / cw), fx = x - id * cw, h0 = Hash21(float2(id, 3)), town = smoothstep(.42, .60, Noise3(float3(id * .11, 1, 1))), top = town * (14 + 62 * h0 * h0 + (h0 > .8 ? 24 : 0)); float in_ = saturate(.5 + (top - y) / w) * step(1.5, fx); float3 b = lerp(_TrGrass.rgb * .20 + _TrAmb.rgb * .16, _TrLow.rgb, .38); float2 q = float2(frac(fx / 4.4), frac(y / 5.6)); float on = step(.52, Hash21(float2(id * 7 + floor(fx / 4.4), floor(y / 5.6)))) * step(abs(q.x - .5), .27) * step(abs(q.y - .5), .27); b += on * nt * float3(1.25, .80, .32); c = lerp(c, b, in_); }
                c = lerp(c, _TrLow.rgb, saturate(-y / 10 + .25) * .8); return half4(Safe(c), 1);
            }
        #elif defined(ROAD)
            half4 frag(V i) : SV_Target
            {
                float3 p = i.ws; float s = p.z + _TrBend.z, wx = fwidth(p.x) + 1e-4, ws = fwidth(s) + 1e-4, far = saturate(p.z / 120); float3 c;
                float gr = Noise3(float3(p.x * 7.3 + s * 3.1, s * 6.1 - p.x * 2.7, 1)) * .5 + Noise3(float3(p.x * 17 - s * 6, s * 15 + p.x * 5, 3)) * .5, pa = Noise3(float3(p.x * .55, s * .10, 4)); float3 asph = float3(.070, .072, .080) * (.82 + .30 * pa + .24 * (gr - .5) * (1 - far)); float ln = abs(frac((p.x + 6.4) / 3.2) - .5); asph *= .90 + .14 * smoothstep(.10, .34, ln); /* the wheels have polished two tracks a lane */
                float ax = abs(p.x); float dash = step(frac(s / 9), .40) * saturate(.5 + (.075 - min(abs(p.x), abs(ax - 3.2))) / wx) * step(ax, 4); float solid = saturate(.5 + (.09 - abs(ax - 6.62)) / wx); float mark = max(dash, solid) * (.80 + .3 * gr); float3 mk = float3(.86, .85, .80); 
                float3 grass = _TrGrass.rgb * (.55 + .55 * Noise3(float3(p.x * .22, s * .22, 3)) + .35 * Noise3(float3(p.x * 2.1, s * 2.1, 6)) * (1 - far * .7)); float field = step(17, ax) * (step(.5, frac(s / 160)) > .5 ? 1 : 0); grass = lerp(grass, _TrGrass.rgb * float3(2.0, 1.35, .55) * (.75 + .35 * step(.5, frac(ax * .5))), field * .55); float gravel = saturate(.5 + (8.7 + .3 * gr - ax) / .5);
                float3 al = lerp(grass, float3(.26, .23, .19) * (.7 + .6 * gr), gravel); al = lerp(al, lerp(asph, mk, mark), saturate(.5 + (7.35 - ax) / wx)); float sun = saturate(_TrSun.y * 1.1); c = al * (_TrSunC.rgb * sun + _TrAmb.rgb * 1.15);
                /* wet-looking shine towards the low sun and the sky, far off */
                float on = saturate(.5 + (7.35 - ax) / wx); float3 v = normalize(i.eye - _WorldSpaceCameraPos); float fr = pow(1 - saturate(-v.y), 6); c += on * SkyAt(reflect(v, float3(0, 1, 0))) * fr * .55;
                /* light: lamps every 60 m on both sides, and the car's own */
                float nt = _TrNow.y; float lz = (frac((s - _TrMe.w) / 60 + .5) - .5) * 60; float pool = exp(-(lz * lz) / 90) * (exp(-pow((ax - 6.5) / 5.5, 2))); c += al * nt * pool * float3(2.6, 1.65, .72) * 1.5; float2 b = float2(p.x - _TrMe.x, p.z - 2.2); float beam = 0; for (int k = -1; k <= 1; k += 2) { float2 q = b - float2(k * .55, 0); float wd = .5 + max(0, q.y) * .16; beam += exp(-pow(q.x / wd, 2)) * smoothstep(0, 2.5, q.y) * exp(-q.y / 13); } c += (al * 4 + .015) * beam * _TrMe.y * float3(1.1, 1.02, .85); c += al * mark * nt * exp(-max(0, p.z) / 40) * .5;
                c = Far(c, p.z); return half4(Safe(c), 1);
            }
        #elif defined(SHADE)
            half4 frag(V i) : SV_Target
            {
                float2 q = i.q * 2; float a; if (i.f.x < .5) { float2 e = abs(q) * float2(1.25, 1.25) - .62; a = saturate(1 - length(max(e, 0)) / .42); a = a * a * (3 - 2 * a); } /* a car's shade */
                else if (i.f.x < 1.5) { a = saturate(1 - abs(q.x)) * saturate(1 - abs(q.y)); a *= a; } /* wind */
                else { float r = length(q); a = pow(saturate(1 - r), 2); } /* a glow */
                return half4(i.c.rgb * i.f.y, i.c.a * a);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float3 n = i.n / max(length(i.n), 1e-3), v = normalize(_WorldSpaceCameraPos - i.eye), l = _TrSun.xyz; float ao = i.m.z, g = i.m.x, nt = _TrNow.y; float nl = dot(n, l); float3 al = i.c.rgb;
                float3 c = al * (_TrSunC.rgb * smoothstep(-.12, .95, nl) + lerp(_TrGrass.rgb * .5 + _TrAmb.rgb * .35, _TrAmb.rgb * 1.25, n.y * .5 + .5) * ao);
                float3 r = reflect(-v, n); float nv = saturate(dot(n, v)), fr = (.045 + .60 * pow(1 - nv, 4)) * g * g * lerp(.45, 1, ao); c += SkyAt(r) * fr * 1.25; c += _TrSunC.rgb * pow(saturate(dot(r, l)), 90) * g * g * 1.6;
                /* lamps along the road, seen in the lacquer */
                float s = i.ws.z + _TrBend.z, lz = (frac((s - _TrMe.w) / 60 + .5) - .5) * 60; c += nt * exp(-lz * lz / 90) * float3(2.6, 1.6, .7) * (al * saturate(n.y * .6 + .4) * .8 + g * g * .10 * pow(saturate(n.y), 4)); { float2 b = float2(i.ws.x - _TrMe.x, i.ws.z - 2.2); c += al * _TrMe.y * step(.5, b.y) * exp(-pow(b.x / (.9 + b.y * .16), 2)) * exp(-b.y / 14) * saturate(-n.z) * 2.2; }
                c += al * i.m.y * (.45 + 1.5 * nt + i.f.x); c = lerp(c, float3(1.7, 1.6, 1.4), i.f.y); return half4(Safe(Far(c, i.ws.z)), 1);
            }
        #endif
            ENDHLSL
        }
    }
}
