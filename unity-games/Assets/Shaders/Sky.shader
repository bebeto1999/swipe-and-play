Shader "Sap/Sky"
{
    Properties { _Top("Top", Color) = (.2,.4,.9,1) _Mid("Mid", Color) = (.6,.8,1,1) _Low("Low", Color) = (1,.9,.8,1) _Stars("Stars", Float) = 0 _Clouds("Clouds", Float) = 0 _CloudCol("Cloud", Color) = (1,1,1,1) _SunDisc("Sun disc", Float) = 0 _Bend("Bend", Float) = 0 }
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry+400" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } ZWrite Off Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Sap.hlsl"
            half4 _Top, _Mid, _Low, _CloudCol; float _Stars, _Clouds, _SunDisc, _Bend;
            struct V { float4 cs : SV_POSITION; float3 d : TEXCOORD0; };
            V vert(float3 pos : POSITION)
            {
                V o; o.d = pos; o.cs = TransformWorldToHClip(pos * 10 + _WorldSpaceCameraPos);
                #if UNITY_REVERSED_Z
                o.cs.z = o.cs.w * 1e-6;
                #else
                o.cs.z = o.cs.w * 0.999999;
                #endif
                return o;
            }
            half4 frag(V i) : SV_Target
            {
                float3 d = normalize(i.d); float y = d.y + _Bend;
                half3 c = y > 0 ? lerp(_Mid.rgb, _Top.rgb, smoothstep(0, .75, y)) : lerp(_Mid.rgb, _Low.rgb, smoothstep(0, .5, -y));
                if (_SunDisc > 0) { float s = saturate(dot(d, _MainLightPosition.xyz)); c += _MainLightColor.rgb * (pow(s, 900) * 2 + pow(s, 24) * .28) * _SunDisc; }
                if (_Clouds > 0)
                {
                    float3 q = d * float3(2.6, 6, 2.6) + float3(_Time.y * .01, 0, 0); float n = Noise3(q) * .6 + Noise3(q * 2.3) * .3 + Noise3(q * 5) * .12;
                    c = lerp(c, _CloudCol.rgb, smoothstep(.5, .72, n) * _Clouds * smoothstep(-.15, .12, y));
                }
                if (_Stars > 0)
                {
                    float3 q = d * 46, id = floor(q); float h = Hash31(id); float3 f = frac(q) - .5 - (float3(h, frac(h * 17), frac(h * 71)) - .5) * .6;
                    float tw = .6 + .4 * sin(_Time.y * (1 + h * 3) + h * 90); c += step(.86, h) * smoothstep(.16 * frac(h * 33) + .03, 0, length(f)) * tw * _Stars * lerp(half3(1,.85,.7), half3(.7,.85,1), frac(h * 7));
                    float m = Noise3(d * 2.1 + 4) * Noise3(d * 4.3); c += _Mid.rgb * m * .5 * _Stars;
                }
                return half4(Safe(c), 1);
            }
            ENDHLSL
        }
    }
}
