// Printer's ink: flat colour that darkens what lies under it (two inks over each other make a third), screened dots, a little missing ink. uv: how full the screen is (1 = solid), the angle of its dots.
Shader "Sap/BeatCube"
{
    Properties { [HideInInspector] _Src("Src", Float) = 2 [HideInInspector] _Dst("Dst", Float) = 0 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent-100" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Blend [_Src] [_Dst] ZWrite Off ZTest Always Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            struct A { float3 pos : POSITION; float4 c : COLOR; float4 uv : TEXCOORD0; };
            struct V { float4 cs : SV_POSITION; half4 c : COLOR; float4 uv : TEXCOORD0; float3 p : TEXCOORD1; };
            V vert(A i) { V o; o.p = i.pos; o.cs = TransformWorldToHClip(i.pos); o.c = half4(Lin(i.c.rgb), i.c.a); o.uv = i.uv; return o; }
            half4 frag(V i) : SV_Target
            {
                half3 c = i.c.rgb; float full = i.uv.x, a = i.uv.y; float2 p = i.p.xy;
                float cover = 1; if (full < .99) { float s, k; sincos(a, s, k); float2 g = float2(p.x * k - p.y * s, p.x * s + p.y * k) * 3.1; float2 f = frac(g) - .5; float r = sqrt(full) * .60, d = length(f), w = fwidth(g.x) * .8 + .0001; cover = saturate((r - d) / w + .5); }
                // where the ink did not take: fine specks and a slow unevenness, fixed to the paper
                float speck = Hash21(floor(p * 34) + 3), slow = Noise3(float3(p * 1.3, a)); cover *= 1 - (speck > .985 ? .55 : 0) - .05 * slow;
                return half4(Safe(lerp(half3(1, 1, 1), c, cover * i.c.a)), 1);
            }
            ENDHLSL
        }
    }
}
