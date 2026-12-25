// Mode 0: the slide, candy stripes under running water. Mode 1: the sea. 
Shader "Sap/SlippyDerby"
{
    Properties { _Mode("Mode", Float) = 0 }
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        HLSLINCLUDE
        #include "Sap.hlsl"
        half4 _ColA, _ColB, _ColC, _SeaA, _SeaB, _Foam; float _Mode, _T;
        struct A { float3 pos : POSITION; float3 n : NORMAL; float4 uv : TEXCOORD0; };
        struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; float4 uv : TEXCOORD2; };
        float N2(float2 p) { float2 i = floor(p), f = frac(p); f = f * f * (3 - 2 * f); return lerp(lerp(Hash21(i), Hash21(i + float2(1,0)), f.x), lerp(Hash21(i + float2(0,1)), Hash21(i + float2(1,1)), f.x), f.y); }
        // Bright cell edges, the light nets of shallow water.
        float Net(float2 p, float t) { float m = 1; float2 i = floor(p), f = frac(p); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { float2 g = float2(x, y); float h = Hash21(i + g); float2 o = .5 + .4 * sin(t + 6.28 * float2(h, frac(h * 57.3))); m = min(m, dot(g + o - f, g + o - f)); } return m; }
        ENDHLSL
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            V vert(A i)
            {
                V o; o.ws = TransformObjectToWorld(i.pos); o.n = i.n; o.uv = i.uv;
                if (_Mode > .5) { o.ws.y += sin(o.ws.x * .22 + _T * 1.3) * .22 + sin(o.ws.z * .31 - _T * 1.7) * .16; }
                o.cs = TransformWorldToHClip(o.ws); return o;
            }
            half4 frag(V i, FRONT_FACE_TYPE face : FRONT_FACE_SEMANTIC) : SV_Target
            {
                float3 n = i.n / max(length(i.n), 1e-3); half sh = SunShadow(i.ws);
                if (_Mode < .5)
                {
                    float s = i.uv.y, a = i.uv.x, inner = i.uv.z; float w = fwidth(s) * .7 + .01; float st = abs(frac(s / 9) - .5) * 9; half3 alb = lerp(_ColA.rgb, _ColB.rgb, smoothstep(2.25 - w, 2.25 + w, st));
                    alb = lerp(alb, _ColC.rgb, step(.985, abs(a)));
                    if (inner > .5)
                    {
                        float wet = smoothstep(.86, .5, abs(a) + .10 * N2(float2(s * .5 - _T * 2.4, a * 3)));
                        float2 q = float2(a * 3.2, s * .42 - _T * 6.5); float f = N2(q * float2(2.1, 1)) * .6 + N2(q * float2(5, 2.3) + 7) * .4; float streak = smoothstep(.56, .74, f);
                        float net = smoothstep(.34, .02, Net(float2(a * 4.2, s * .75 - _T * 5), _T * 2)); net = Net(float2(a * 3.4, s * .55 - _T * 4.2), _T * 2); net = pow(saturate(net * 1.2), 4);
                        half3 water = lerp(alb * half3(.62, .95, 1.05), half3(.07, .66, .92), .60 + .12 * f); alb = lerp(alb, water, wet * .94); alb = lerp(alb, _Foam.rgb, streak * wet * .45); 
                        float rim = smoothstep(.05, 0, abs(wet - .45) - .1); alb = lerp(alb, _Foam.rgb, rim * .8);
                        n = normalize(n + (float3(N2(q * 3), N2(q * 3 + 9), N2(q * 3 + 21)) - .5) * .5 * wet);
                        half3 c = SapLight(alb, n, i.ws, lerp(.55, .95, wet), .72 + .28 * abs(a), sh, .5); c += _Foam.rgb * net * wet * .34 * (.45 + .55 * sh); return half4(SapFog(c, i.ws), 1);
                    }
                    half3 o = SapLight(alb * .92, n, i.ws, .7, .82, sh, .8); return half4(SapFog(o, i.ws), 1);
                }
                float2 p = i.ws.xz; float d1 = N2(p * .035 + _T * .02), net = Net(p * .28 + float2(_T * .12, 0), _T * 1.1), net2 = Net(p * .75 - float2(0, _T * .2), _T * 1.6 + 3); float dist = distance(i.ws, _WorldSpaceCameraPos); float far = saturate(dist / 170);
                half3 sea = lerp(_SeaA.rgb, _SeaB.rgb, smoothstep(.25, .8, d1)); float l1 = pow(saturate(net * 1.25), 4), l2 = pow(saturate(net2 * 1.2), 5); sea += _Foam.rgb * (l1 * .30 + l2 * .18) * (1 - far);
                float3 nn = normalize(float3(N2(p * .9 + _T * .6) - .5, 1.5, N2(p * .9 + 40 - _T * .5) - .5)); half3 v = normalize(_WorldSpaceCameraPos - i.ws); float fr = pow(1 - saturate(dot(nn, v)), 4);
                half3 c = sea * (.50 + .62 * sh); c = lerp(c, _SkyCol.rgb * 1.5, fr * .55); half3 h = normalize(_MainLightPosition.xyz + v); c += _MainLightColor.rgb * pow(saturate(dot(nn, h)), 180) * 2.2 * sh;
                return half4(SapFog(c, i.ws), 1);
            }
            ENDHLSL
        }
        Pass
        {
            Tags { "LightMode" = "ShadowCaster" } ColorMask 0 Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"
            float3 _LightDirection;
            float4 vert(A i) : SV_POSITION { float3 ws = TransformObjectToWorld(i.pos); return ApplyShadowClamping(TransformWorldToHClip(ApplyShadowBias(ws, i.n * .2, _LightDirection))); }
            half4 frag() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
