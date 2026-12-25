Shader "Sap/Clay"
{
    Properties { _Rim("Rim", Float) = 1 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    float _Rim;
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; half3 n : TEXCOORD1; half4 col : COLOR; half4 m : TEXCOORD2; };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i);
                float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint), f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx);
                o.ws = TransformObjectToWorld(i.pos); o.n = NormalWS(i.n); o.cs = TransformWorldToHClip(o.ws);
                o.col = half4(Lin(i.col.rgb) * lerp(Lin(t.rgb), 1, i.mat.z), i.col.a);
                o.col.rgb = lerp(o.col.rgb, 1.4h, f.x);
                o.m = half4(i.mat.x, i.mat.y * 4 + f.y, f.z, 0);
                return o;
            }
            half4 frag(V i) : SV_Target
            {
                clip(1 - i.m.z - frac(dot(floor(i.cs.xy), float2(0.7548777, 0.5698403))) * step(0.001h, i.m.z) );
                half3 n = i.n / max(length(i.n), 1e-3);
                half3 c = SapLight(i.col.rgb, n, i.ws, i.m.x, i.col.a, SunShadow(i.ws), _Rim);
                c += i.col.rgb * i.m.y;
                return half4(SapFog(c, i.ws), 1);
            }
            ENDHLSL
        }
        Pass
        {
            Tags { "LightMode" = "ShadowCaster" } ColorMask 0
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"
            float3 _LightDirection;
            float4 vert(A i) : SV_POSITION
            {
                UNITY_SETUP_INSTANCE_ID(i);
                float3 ws = TransformObjectToWorld(i.pos); float4 cs = TransformWorldToHClip(ApplyShadowBias(ws, NormalWS(i.n), _LightDirection));
                return ApplyShadowClamping(cs);
            }
            half4 frag() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
