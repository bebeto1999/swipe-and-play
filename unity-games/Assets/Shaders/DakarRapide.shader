// The ground of the toy town: asphalt, kerbs, sand and sea out of one map of distances (_DkMap: metres to the kerb, minus on the road).
Shader "Sap/DakarRapide"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    TEXTURE2D(_DkMap); SAMPLER(sampler_DkMap); float4 _DkBox, _DkNow;
    float Road(float2 p) { return SAMPLE_TEXTURE2D_LOD(_DkMap, sampler_DkMap, (p - _DkBox.xy + .5) * _DkBox.zw, 0).r; }
    float Coast(float y) { return -30 + 5 * sin(y * .035) + 3 * sin(y * .083 + 1) + max(0, y - 186) * .9 + max(0, -14 - y) * .7; }
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling forcemaxcount:125 nolightprobe nolightmap
            struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.ws = TransformObjectToWorld(i.pos); o.cs = TransformWorldToHClip(o.ws); return o; }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.ws.xz; float d = Road(p), aa = fwidth(d) + 1e-3, sea = p.x - Coast(p.y); half3 c = lerp(half3(.60, .42, .24), half3(.66, .48, .28), Noise3(float3(p * .3, 1)));
                half3 walk = half3(.62, .55, .46) * (.9 + .1 * step(.06, abs(frac(p.x * .5) - .5) * 2) * step(.06, abs(frac(p.y * .5) - .5) * 2)); c = lerp(c, walk, saturate(.5 - (d - 2.6) / aa));
                half3 road = half3(.15, .145, .16) * (.9 + .2 * Noise3(float3(p * 1.7, 3))); c = lerp(c, road, saturate(.5 - d / aa)); c = lerp(c, half3(.86, .82, .74), saturate(.5 - (abs(d - .15) - .17) / aa));
                c = lerp(c, half3(.05, .32, .42), saturate(-sea * 2)); half3 r = SapLight(c, half3(0, 1, 0), i.ws, .1, 1, SunShadow(i.ws), 0); return half4(SapFog(r, i.ws), 1);
            }
            ENDHLSL
        }
    }
}
