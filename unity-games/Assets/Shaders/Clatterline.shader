// The table: plum velvet with a woven border on both sides.
Shader "Sap/Clatterline"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Sap.hlsl"
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; };
            V vert(float3 pos : POSITION) { V o; o.ws = TransformObjectToWorld(pos); o.cs = TransformWorldToHClip(o.ws); return o; }
            float N2(float2 p) { float2 i = floor(p), f = frac(p); f = f * f * (3 - 2 * f); return lerp(lerp(Hash21(i), Hash21(i + float2(1,0)), f.x), lerp(Hash21(i + float2(0,1)), Hash21(i + float2(1,1)), f.x), f.y); }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.ws.xz; half sh = SunShadow(i.ws); float nap = N2(p * .8) * .6 + N2(p * 2.6) * .4; half3 a = lerp(half3(.13, .035, .15), half3(.21, .06, .22), nap); a *= .94 + .12 * N2(p * 38);
                float e = abs(p.x) - 4.15, w = fwidth(p.x) + .004; half band = smoothstep(w, -w, abs(e) - .22); float zig = abs(frac(p.y * .8) - .5) * .5 - .12; half z = smoothstep(w, -w, abs(e - zig) - .045); a = lerp(a, half3(.48, .20, .07), band); a = lerp(a, half3(.95, .62, .24), band * z);
                float3 n = normalize(float3((N2(p * 1.3 + 4) - .5) * .25, 1, (N2(p * 1.3 + 21) - .5) * .25)); float3 v = normalize(_WorldSpaceCameraPos - i.ws); half3 c = SapLight(a, n, i.ws, .08, 1, sh, .2); c += half3(.30, .10, .30) * pow(1 - saturate(dot(n, v)), 2) * (.5 + nap) * .7;
                return half4(SapFog(c, i.ws), 1);
            }
            ENDHLSL
        }
    }
}
