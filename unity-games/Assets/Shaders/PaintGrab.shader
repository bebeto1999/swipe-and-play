// Enamel on a studio floor. FLOOR: oak boards, blue tape, the dust sheet, and the paint: thick, wet, with the skylights mirrored in it. FLAT: soft discs, rings, the little plan, brushes. Without a word: the solid things, tins and drops.
// The cells come as a small picture: red = whose (1 to 7 land, 9 to 15 trail), green = how thick by now.
Shader "Sap/PaintGrab"
{
    Properties { [HideInInspector] _Src("Src", Float) = 1 [HideInInspector] _Dst("Dst", Float) = 0 [HideInInspector] _Zw("Zw", Float) = 1 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _PgNow, _PgA, _PgB, _PgC, _PgD, _PgE, _PgF, _PgTin[8]; /* now: seconds, how golden the light is, how much my trail glows */ sampler2D _PgCells;
    float3 Tone(float k) { return k < 1.5 ? _PgA.rgb : k < 2.5 ? _PgB.rgb : k < 3.5 ? _PgC.rgb : k < 4.5 ? _PgD.rgb : k < 5.5 ? _PgE.rgb : _PgF.rgb; }
    float3 SunCol() { return lerp(float3(1.04, 1.0, .94), float3(1.45, .92, .42), _PgNow.y); }
    /* the skylights: two rows of panes with bars between them */
    float Panes(float2 u, float soft) { float2 c = u / float2(8.5, 12), f = abs(frac(c) - .5); float w = smoothstep(.36 + soft, .36 - soft, f.x) * smoothstep(.40 + soft * .7, .40 - soft * .7, f.y); return w * smoothstep(.012, .012 + soft * .8, f.x) * smoothstep(.010, .010 + soft * .6, abs(f.y - .19)) ; }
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
            #pragma multi_compile_local_fragment _ FLOOR FLAT
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; half4 c : COLOR; float4 f : TEXCOORD2; float3 os : TEXCOORD3; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); o.ws = TransformObjectToWorld(i.pos); o.os = float3(i.pos.xy * 2, i.mat.x); o.n = NormalWS(i.n); o.cs = TransformWorldToHClip(o.ws); o.c = half4(Lin(i.col.rgb) * lerp(Lin(t.rgb), 1, i.mat.z), t.a); return o; }
        #if defined(FLOOR)
            /* whose paint lies here and how far inside it one is: 0 at its edge, 1 in the middle */
            float2 Whose(float2 q)
            {
                q -= .5; float2 b = floor(q), f = q - b; float4 w = float4((1 - f.x) * (1 - f.y), f.x * (1 - f.y), (1 - f.x) * f.y, f.x * f.y); float2 c0 = tex2Dlod(_PgCells, float4((b + .5) / 48, 0, 0)).rg, c1 = tex2Dlod(_PgCells, float4((b + float2(1.5, .5)) / 48, 0, 0)).rg, c2 = tex2Dlod(_PgCells, float4((b + float2(.5, 1.5)) / 48, 0, 0)).rg, c3 = tex2Dlod(_PgCells, float4((b + 1.5) / 48, 0, 0)).rg;
                float4 a = float4(c0.r, c1.r, c2.r, c3.r) * 255, s = w * float4(c0.g, c1.g, c2.g, c3.g) * step(.5, a); float bare = 1 - dot(s, 1); float4 m = float4(dot(s, step(abs(a - a.x), .5)), dot(s, step(abs(a - a.y), .5)), dot(s, step(abs(a - a.z), .5)), dot(s, step(abs(a - a.w), .5)));
                float top = m.x, id = a.x; if (m.y > top) { top = m.y; id = a.y; } if (m.z > top) { top = m.z; id = a.z; } if (m.w > top) { top = m.w; id = a.w; } float4 o = m * step(.5, abs(a - id)); float next = max(bare, max(max(o.x, o.y), max(o.z, o.w))); return bare >= top ? float2(0, top - bare) : float2(id, top - next);
            }
            float High(float2 w) { float e = w.y; if (w.x < .5) return 0; if (w.x > 8.5) return .25 * smoothstep(0, .3, e); return smoothstep(0, .34, e) * (1 + .45 * (1 - smoothstep(.30, .95, e))); }
            float3 Boards(float2 p) { float id = floor(p.x / 2.6), l = p.y + Hash21(float2(id, 3)) * 17; float n = floor(l / 15); float g = Noise3(float3(p.x * 5.5 + id * 7, p.y * .42, id + n * 3)); float k = Hash21(float2(id, n)); float3 c = lerp(float3(.50, .33, .19), float3(.66, .47, .29), g * .8 + k * .3); c *= .93 + .12 * smoothstep(.3, .7, Noise3(float3(p.x * 19, p.y * 1.1, 5))); float2 e = float2(abs(frac(p.x / 2.6) - .5) * 2.6, abs(frac(l / 15) - .5) * 15); return c * (1 - .62 * max(smoothstep(1.26, 1.29, e.x), smoothstep(7.45, 7.48, e.y))); }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.ws.xz; float3 v = normalize(i.ws - _WorldSpaceCameraPos); float2 wp = float2(Noise3(float3(p * .95, 1)), Noise3(float3(p * .95, 7))) - .5; float2 q = p + wp * .62; float2 w = Whose(q); float edge = max(abs(p.x - 24), abs(p.y - 24)) - 24; float3 c, n = float3(0, 1, 0); float gloss = .10, spill = edge - wp.x * .7;
                /* light falls in through the skylights: long bright panes on the floor */
                float2 u = float2(p.x + p.y * .42, p.y); float lit = .60 + .52 * Panes(u + 2, .055); if (edge > 0 && spill > -.05) w.x = 0;
                if (w.x > .5)
                {
                    float E = .08, h = High(w), hx = High(Whose(q + float2(E, 0))), hy = High(Whose(q + float2(0, E))); bool trail = w.x > 8.5; float id = trail ? w.x - 8 : w.x; c = Tone(id);
                    if (trail) { float br = Noise3(float3(p.x * 9, p.y * 9, 3)); c = lerp(c, 1, .10 + (abs(id - 1) < .5 ? .28 * _PgNow.z : 0)); c = lerp(Boards(p), c, smoothstep(0, .16, w.y) * (.72 + .28 * step(.33, br))); gloss = .30; }
                    else
                    {
                        /* every painter's own pattern swims in the paint, so that nobody needs the colours to tell them apart */
                        float2 s = p + wp * .9; float k = 0; if (id > 1.5 && id < 2.5) k = smoothstep(.20, .16, length(frac(s * .62) - .5) / 1.0); else if (id < 3.5 && id > 2.5) k = smoothstep(.10, .14, abs(frac((s.x + s.y) * .42) - .5)); else if (id > 3.5 && id < 4.5) k = step(.5, frac(s.x * .33)) == step(.5, frac(s.y * .33)) ? 1 : 0; else if (id > 4.5 && id < 5.5) k = smoothstep(.08, .13, abs(frac(s.y * .5 + .16 * sin(s.x * 1.7)) - .5)); else if (id > 5.5) k = smoothstep(.11, .15, abs(frac(length(frac(s * .25) - .5) * 4) - .5)); c *= id < 1.5 ? 1 : lerp(.70, 1.08, k); gloss = 1;
                    }
                    n = normalize(float3(-(hx - h) / E * .42, 1, -(hy - h) / E * .42) + float3(wp.x, 0, wp.y) * .10); c *= .80 + .20 * smoothstep(0, .3, w.y);
                }
                else if (edge < 0) { c = Boards(p) * (1 - .38 * smoothstep(-.34, 0, w.y)); gloss = .16; }
                else if (edge < 1.05) { float cr = Noise3(float3(p * 5, 2)); c = float3(.055, .22, .56) * (.9 + .25 * cr); c *= 1 - .35 * smoothstep(.95, 1.05, edge); gloss = .12; }
                else { float f = Noise3(float3(p * .16, 3)) + .5 * Noise3(float3(p * .42, 6)); float fx = Noise3(float3((p + float2(.4, 0)) * .16, 3)) + .5 * Noise3(float3((p + float2(.4, 0)) * .42, 6)); c = float3(.55, .52, .46) * (.80 + .30 * f + (f - fx) * 2.4); float2 g = floor(p / 4.5), d = frac(p / 4.5) - .5 - (float2(Hash21(g), Hash21(g + 5)) - .5) * .5; float r = length(d) + .10 * Noise3(float3(p * 1.6, 4)); float sp = smoothstep(.15, .13, r) * step(.45, Hash21(g + 11)); c = lerp(c, Tone(floor(Hash21(g + 2) * 6) + 1) * .75 + .06, sp * .85); c *= lerp(.72, 1, smoothstep(1.05, 1.9, edge)); }
                float sh = 1; for (int k = 0; k < 8; k++) { float4 t = _PgTin[k]; if (t.z <= 0) continue; float2 a = p - t.xy, d = float2(1.15, -.55) * t.z; float dd = length(a - d * saturate(dot(a, d) / dot(d, d))); sh *= 1 - .50 * smoothstep(t.z * 1.05, t.z * .55, dd) * t.w; }
                float3 l = normalize(float3(-.5, .78, .28)); float3 L = SunCol(); c = c * (float3(.52, .57, .68) * (.62 + .1 * n.y) + L * saturate(dot(n, l)) * lit * sh * 1.02);
                float3 r = reflect(v, n); float fr = .10 + .55 * pow(1 - saturate(-dot(v, n)), 4); float2 hit = p + r.xz / max(.15, r.y) * 15; float win = Panes(hit, .05) * smoothstep(.62, .82, r.y); float3 h = normalize(l - v); c += gloss * (win * L * (.20 + fr) * .85 + float3(.30, .36, .48) * fr * .35 + L * pow(saturate(dot(n, h)), 90) * 1.1 * sh * gloss); return half4(Safe(c), 1);
            }
        #elif defined(FLAT)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.os.xy; float r = length(p), aa = fwidth(r) + 1e-4, k = i.f.z; if (k < .5) { float a = saturate(1 - r); return half4(i.c.rgb, a * a * i.c.a); } if (k < 1.5) { float d = abs(r - .86) - i.f.x; return half4(i.c.rgb, saturate(.5 - d / aa) * i.c.a); }
                if (k < 2.5) { float2 a = abs(p); float2 m = fwidth(p) + 1e-5; float bx = max(a.x, a.y); if (bx > .94) return half4(.96, .95, .90, i.c.a); float2 u = p / .94 * .5 + .5; float id = tex2Dlod(_PgCells, float4(u, 0, 0)).r * 255; float3 c = id < .5 ? float3(.44, .31, .19) : id > 8.5 ? lerp(Tone(id - 8), 1, .45) : Tone(id); return half4(c, i.c.a); }
                /* a brush: handle, metal, bristles full of paint */
                float2 q = float2(p.x, p.y); float hd = max(abs(q.x) - .13 - .05 * sin(q.y * 4), max(q.y - .95, .12 - q.y)), fe = max(abs(q.x) - .27, abs(q.y - .02) - .15), br = max(abs(q.x) - .27 - .05 * saturate(-q.y), max(q.y + .10, -.86 - q.y + .25 * q.x)); float w = fwidth(p.y) + 1e-4; float o = min(min(hd, fe), br); float4 c = float4(.10, .06, .12, saturate(.5 - (o - .09) / w)); c.rgb = lerp(c.rgb, float3(.62, .33, .12), saturate(.5 - hd / w)); c.rgb = lerp(c.rgb, float3(.72, .74, .78), saturate(.5 - fe / w)); c.rgb = lerp(c.rgb, i.c.rgb, saturate(.5 - br / w)); return half4(c.rgb, c.a * i.c.a);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float3 n = normalize(i.n), v = normalize(i.ws - _WorldSpaceCameraPos), l = normalize(float3(-.5, .78, .28)), L = SunCol(); float g = i.os.z; float3 c = i.c.rgb * (float3(.52, .57, .68) * (.55 + .30 * n.y) + L * saturate(dot(n, l) * .9 + .12) + float3(.40, .27, .16) * saturate(-n.y * .6 + .1)); float3 r = reflect(v, n); float fr = .10 + .6 * pow(1 - saturate(-dot(v, n)), 3); float win = Panes(i.ws.xz * .4 + r.xz / max(.2, r.y) * 6, .09) * smoothstep(.10, .3, r.y); float3 h = normalize(l - v); c += g * (win * L * (.25 + fr) + float3(.30, .36, .48) * fr * .5 + L * pow(saturate(dot(n, h)), 60) * 1.0); c += i.c.rgb * i.f.y; return half4(Safe(c), 1);
            }
        #endif
            ENDHLSL
        }
    }
}
