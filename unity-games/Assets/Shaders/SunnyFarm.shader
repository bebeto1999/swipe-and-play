// A farm on a sunny day, seen from above: the light turns and warms as the day goes by. GROUND: meadow, yard and track. SOIL: one plot, furrows, dark and damp when it is sown. CARD: the paper of the orders, bags, bars and bubbles. GLOW: soft light. Without a word: everything that stands there, leaves let the sun through and move in the wind.
Shader "Sap/SunnyFarm"
{
    Properties { [HideInInspector] _Src("Src", Float) = 1 [HideInInspector] _Dst("Dst", Float) = 0 [HideInInspector] _Zw("Zw", Float) = 1 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _SfNow, _SfSun, _SfSky; /* now: seconds, evening 0 to 1, the middle of the track (x), the middle of the yard (z); sun and sky: colours, linear */
    /* f: wind, white flash, paper world (1: no shade, own light), glow */
    float3 Wind(float3 w, float h, float k) { float a = _SfNow.x * 1.7 + w.x * .8 + w.z * .5; w.x += k * h * h * (.05 * sin(a) + .03 * sin(a * 2.3 + 1)); w.z += k * h * h * .03 * sin(a * 1.3 + 2); return w; }
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Blend [_Src] [_Dst] ZWrite [_Zw]
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling forcemaxcount:125 nolightprobe nolightmap
            #pragma multi_compile_local _ GROUND SOIL CARD GLOW
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; half3 n : TEXCOORD1; half4 c : COLOR; half4 m : TEXCOORD2; float2 q : TEXCOORD3; float4 f : TEXCOORD4; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); o.ws = TransformObjectToWorld(i.pos);
            #if !defined(GROUND) && !defined(SOIL) && !defined(CARD) && !defined(GLOW)
                if (o.f.x > 0) o.ws = Wind(o.ws, max(0, o.ws.y), o.f.x);
            #endif
                o.n = NormalWS(i.n); o.cs = TransformWorldToHClip(o.ws); o.c = half4(Lin(i.col.rgb) * lerp(Lin(t.rgb), 1, i.mat.z), t.a); o.m = half4(i.mat.x, i.mat.y * 4, i.col.a, 0); o.q = i.pos.xy; return o; }
        #if defined(GROUND)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.ws.xz; float a = Noise3(float3(p * .35, 1)), b = Noise3(float3(p * 1.6, 4)), d = Noise3(float3(p.x * 9, p.y * 6, 7)), e = Noise3(float3(p.x * 23, p.y * 13, 9)); float3 g = lerp(float3(.125, .300, .035), float3(.300, .480, .070), a * .55 + b * .45) * (.70 + .32 * d + .28 * e);
                float2 c = floor(p * 1.7), o = frac(p * 1.7) - .5 - (float2(Hash21(c), Hash21(c + 3)) - .5) * .7; float fl = step(.80, Hash21(c + 9)) * smoothstep(.11, .07, length(o)); g = lerp(g, lerp(float3(.95, .95, .88), float3(1, .70, .06), step(length(o), .035)), fl);
                float ed = .30 * (b - .5) + .16 * (d - .5); float3 dirt = lerp(float3(.40, .250, .120), float3(.60, .42, .230), a * .5 + b * .5) * (.80 + .26 * e + .14 * d);
                float tr = abs(p.x - _SfNow.z) - .42, yard = max(abs(p.x + .35) - 2.1, abs(p.y - _SfNow.w) - .42) - .1; float rut = abs(abs(p.x - _SfNow.z) - .23); g = lerp(g, dirt * lerp(.76, 1, smoothstep(.05, .13, rut)), smoothstep(.10, -.06, tr + ed * .5)); g = lerp(g, dirt * 1.04, smoothstep(.22, -.12, yard + ed));
                half s = SunShadow(i.ws); return half4(Safe(g * (_SfSun.rgb * s * .92 + _SfSky.rgb)), 1);
            }
        #elif defined(SOIL)
            half4 frag(V i) : SV_Target
            {
                /* tint alpha: how much it is there; f.y: sown, f.z: chosen by the finger, f.w: fallow */
                float2 p = i.ws.xz, q = abs(i.q) * 2; float n = Noise3(float3(p * 3.1, 2)), e = Noise3(float3(p * 15, 5)); float ed = max(q.x, q.y) + .05 * (n - .5); float fu = sin((i.q.y * 2 + .02 * n) * 15.7); float3 c = lerp(float3(.200, .095, .040), float3(.370, .205, .095), .5 + .5 * fu) * (.72 + .30 * n + .30 * e); c *= lerp(1, .60, i.f.y); c = lerp(c, lerp(float3(.21, .30, .06), float3(.36, .36, .12), n) * (.75 + .5 * e), i.f.w * .82); c += i.f.z * float3(.35, .28, .10); c *= 1 - .45 * smoothstep(.86, .98, ed); half s = SunShadow(i.ws); return half4(Safe(c * (_SfSun.rgb * s * (.85 + .18 * fu * (1 - i.f.w)) + _SfSky.rgb)), i.c.a * smoothstep(1.0, .95, ed));
            }
        #elif defined(CARD)
            half4 frag(V i) : SV_Target
            {
                /* f: width, height, radius (points), kind: 0 paper, 1 ring that fills (radius = share), 2 plain, 3 bag, 4 tick */
                float k = i.f.w; float2 s = i.f.xy, p = i.q * s; float w = fwidth(p.x) + 1e-4; if (k > .5 && k < 1.5) { float2 z = i.q * 2; float R = length(z), an = atan2(-z.x, -z.y) / 6.2831853 + .5; float d = abs(R - .82) - .16, wz = fwidth(z.x); float on = step(an, i.f.z); return half4(lerp(float3(.10, .06, .03), i.c.rgb, on), i.c.a * saturate(.5 - d / wz) * lerp(.35, 1, on)); }
                if (k > 3.5) { float2 a = p - float2(-.10, -.22) * s; float2 d1 = normalize(float2(.62, .78)), d2 = normalize(float2(-.62, .62)); float l1 = saturate(dot(a, d1) / (.70 * s.x)), l2 = saturate(dot(a, d2) / (.36 * s.x)); float d = min(length(a - d1 * l1 * .70 * s.x), length(a - d2 * l2 * .36 * s.x)) - .10 * s.x; return half4(lerp(float3(.03, .10, .02), i.c.rgb, saturate(.5 - (d + 1.6) / w)), i.c.a * saturate(.5 - (d - .8) / w)); }
                float2 h = s * .5 - 7; float2 q = abs(p) - h + i.f.z; float d = length(max(q, 0)) + min(max(q.x, q.y), 0) - i.f.z; float3 c = i.c.rgb; if (k < .5) { float n = Noise3(float3(p * .12, 3)) * .6 + Noise3(float3(p * .6, 5)) * .4; c *= .93 + .10 * n; c = lerp(c, c * .74, saturate(1 - abs(d + 4) / 1.1) * .7); c *= 1 + .05 * i.q.y; } if (k > 2.5) { float wv = sin(p.x * 1.6) * sin(p.y * 1.6); c *= .90 + .12 * wv; c = lerp(c, c * .62, saturate(1 - abs(p.y - h.y + 11) / 2.2)); }
                float sh = saturate(1 - (length(max(q - float2(0, -2), 0)) + min(max(q.x, q.y), 0) - i.f.z) / 6); float a = saturate(.5 - d / w); return half4(lerp(float3(.05, .025, .01), c, a), i.c.a * max(a, (k > 1.5 && k < 2.5) ? 0 : sh * sh * .38));
            }
        #elif defined(GLOW)
            half4 frag(V i) : SV_Target { float r = length(i.q) * 2; float a = pow(saturate(1 - r), i.f.y); if (i.f.z > .5) a = max(exp(-abs(i.q.x) * 34) * saturate(1 - abs(i.q.y) * 2), exp(-abs(i.q.y) * 34) * saturate(1 - abs(i.q.x) * 2)); return half4(i.c.rgb * i.f.x, i.c.a * a); }
        #else
            half4 frag(V i) : SV_Target
            {
                float3 n = i.n / max(length(i.n), 1e-3), l = _MainLightPosition.xyz, v = normalize(_WorldSpaceCameraPos - i.ws), al = i.c.rgb; float g = i.m.x, ao = i.m.z; if (i.f.z > .5) { float d = saturate(dot(n, normalize(float3(-.5, .75, -.55))) * .62 + .42); float3 c = al * (d * 1.32 + .16) * lerp(.55, 1, ao); c += pow(saturate(dot(reflect(-v, n), normalize(float3(-.45, .7, -.55)))), lerp(8, 60, g)) * g * .75; c = lerp(c, dot(c, .33) * float3(.75, .72, .66), i.f.w); return half4(Safe(lerp(c, float3(1.5, 1.4, 1.1), i.f.y)), 1); }
                half s = SunShadow(i.ws); float nl = dot(n, l), lit = smoothstep(-.15, .9, nl) * s; float leaf = step(.001, i.f.x); float3 c = al * (_SfSun.rgb * lit + _SfSky.rgb * (.55 + .6 * saturate(n.y)) * lerp(.45, 1, ao)); c += al * al * _SfSun.rgb * leaf * saturate(.35 - .5 * nl) * s * 1.5; c += _SfSun.rgb * pow(saturate(dot(reflect(-v, n), l)), lerp(10, 90, g)) * g * g * .9 * s; c += _SfSky.rgb * pow(1 - saturate(dot(n, v)), 3) * .30 * ao; c += al * i.m.y * (.3 + 1.6 * _SfNow.y); c = lerp(c, float3(1.7, 1.55, 1.15), i.f.y); return half4(Safe(c), 1);
            }
        #endif
            ENDHLSL
        }
        Pass
        {
            Tags { "LightMode" = "ShadowCaster" } ColorMask 0
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling forcemaxcount:125 nolightprobe nolightmap
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"
            float3 _LightDirection;
            float4 vert(A i) : SV_POSITION { UNITY_SETUP_INSTANCE_ID(i); float4 f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); if (f.x > 0) ws = Wind(ws, max(0, ws.y), f.x); float4 cs = TransformWorldToHClip(ApplyShadowBias(ws, NormalWS(i.n), _LightDirection)); return ApplyShadowClamping(cs); }
            half4 frag() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
