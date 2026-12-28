Shader "Sap/Text"
{
    Properties { _MainTex("Sheet", 2D) = "black" {} [HideInInspector] _ZTest("ZTest", Float) = 8 }
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent+100" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Blend One OneMinusSrcAlpha ZWrite Off ZTest [_ZTest] Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Sap.hlsl"
            TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex);
            struct A { float3 pos : POSITION; half4 col : COLOR; float4 uv : TEXCOORD0; half4 edge : TEXCOORD1; };
            struct V { float4 cs : SV_POSITION; half4 col : COLOR; float4 uv : TEXCOORD0; half4 edge : TEXCOORD1; };
            V vert(A i) { V o; o.cs = TransformWorldToHClip(i.pos); o.col = half4(Lin(i.col.rgb), i.col.a); o.edge = half4(Lin(i.edge.rgb), i.edge.a); o.uv = i.uv; return o; }
            half4 frag(V i) : SV_Target
            {
                float fill, line_;
                if (i.uv.z > .5)
                {
                    float2 hs = float2(floor(i.uv.w) / 4, frac(i.uv.w) * 512); float rad = min(i.uv.z - 1, min(hs.x, hs.y));
                    float2 q = abs(i.uv.xy) - hs + rad; float d = length(max(q, 0)) + min(max(q.x, q.y), 0) - rad; float w = fwidth(i.uv.x) + 1e-4;
                    fill = saturate(-d / w + .5); line_ = saturate((1.5 - d) / w); 
                }
                else
                {
                    float s = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv.xy).r, w = max(fwidth(s), .004);
                    fill = saturate((s - .5) / w + .5); line_ = saturate((s - .22) / w + .5);
                }
                fill *= i.col.a; line_ *= i.edge.a;
                half3 c = lerp(i.edge.rgb * line_, i.col.rgb, fill); return half4(c, max(fill, line_));
            }
            ENDHLSL
        }
    }
}
