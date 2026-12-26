// Cut paper: matt, with a fine tooth and a few fibres, printed dots where the colour's alpha says so, pale at the cut edge; lit by one lamp whose shadows are soft and warm.
Shader "Sap/BurgerStack"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; UNITY_VERTEX_INPUT_INSTANCE_ID };
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Cull Off
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; half3 n : TEXCOORD1; half4 col : COLOR; float3 os : TEXCOORD2; half2 f : TEXCOORD3; };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint), f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx);
                o.ws = TransformObjectToWorld(i.pos); o.n = NormalWS(i.n); o.cs = TransformWorldToHClip(o.ws); o.os = i.pos; o.col = half4(Lin(i.col.rgb) * Lin(t.rgb), i.col.a); o.f = f.xy; return o;
            }
            half4 frag(V i) : SV_Target
            {
                half3 n = normalize(i.n), c = i.col.rgb; half edge = step(.5h, i.col.a) * 0; float2 p = i.os.xy;
                // printed dots: a = .2 light dots, .4 dark dots, .6 stripes, .8 the cut edge, 1 plain
                half k = i.col.a; float2 g = frac(float2(p.x + p.y, p.y - p.x) * 2.6) - .5; float w = fwidth(p.x) * 2.6 + .001; half dot1 = saturate((.23 - length(g)) / w + .5);
                if (k < .3h) c = lerp(c, 1 - (1 - c) * .55, dot1); else if (k < .5h) c *= 1 - .20h * dot1; else if (k < .7h) { half s = saturate((abs(frac((p.x + p.y) * 1.5) - .5) - .25) / (fwidth(p.x + p.y) * 1.5 + .001) + .5); c *= 1 - .13h * s; }
                float grain = Noise3(i.os * 21) * .6 + Noise3(i.os * float3(60, 9, 9)) * .4; c *= .94h + .12h * grain;
                half ndl = saturate(dot(n, _MainLightPosition.xyz)), sh = SunShadow(i.ws); half3 l = _SkyCol.rgb * (.75h + .25h * n.y) + _MainLightColor.rgb * ndl * sh + _ShadowCol.rgb * (1 - sh);
                c *= l; c = lerp(c, 1.2h, i.f.x); return half4(SapFog(c, i.ws), 1);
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
            float4 vert(A i) : SV_POSITION { UNITY_SETUP_INSTANCE_ID(i); float3 ws = TransformObjectToWorld(i.pos); return ApplyShadowClamping(TransformWorldToHClip(ApplyShadowBias(ws, 0, _LightDirection))); }
            half4 frag() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
