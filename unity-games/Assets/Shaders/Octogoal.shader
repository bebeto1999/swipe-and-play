// The beach: raked sand with the pitch drawn on it, wet sand, foam that comes and goes, and the lagoon.
Shader "Sap/Octogoal"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry+10" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Sap.hlsl"
            float _Now;
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; };
            V vert(float3 pos : POSITION) { V o; o.ws = TransformObjectToWorld(pos); o.cs = TransformWorldToHClip(o.ws); return o; }
            float N2(float2 p) { float2 i = floor(p), f = frac(p); f = f * f * (3 - 2 * f); return lerp(lerp(Hash21(i), Hash21(i + float2(1, 0)), f.x), lerp(Hash21(i + float2(0, 1)), Hash21(i + 1), f.x), f.y); }
            half Mark(float d, float w) { float a = fwidth(d) + .005; return smoothstep(w + a, w - a, abs(d)); }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.ws.xz; float shore = 23 + sin(p.x * .35 + _Now * .5) * .7 + sin(p.x * .13 - _Now * .3) * 1.2, d = p.y - shore; float n = N2(p * 1.3), n2 = N2(p * 6);
                // sand, raked across, with the dents of many feet
                float rake = sin(p.y * 9 + N2(p * .6) * 5); half3 sand = lerp(half3(.72, .47, .25), half3(.86, .61, .36), n * .7 + .2); sand *= 1 + rake * .022 + (n2 - .5) * .07;
                half lines = max(max(Mark(max(abs(p.x) - 4.6, abs(p.y - 8.4) - 3.0), .07) * step(p.y, 11.4), Mark(p.y - 11, .07) * step(abs(p.x), 5.4)), max(Mark(length(p) - .75, .055), smoothstep(.17, .13, length(p)))); lines *= .72 + .28 * smoothstep(.25, .5, n2); sand = lerp(sand, half3(1, .97, .9), lines * .8);
                float wet = smoothstep(-2.4, -.2, d); sand = lerp(sand, half3(.52, .38, .25), wet * .7); float3 nn = normalize(float3(cos(p.y * 9) * .03 + (n2 - .5) * .12, 1, rake * .05));
                half sh = SunShadow(i.ws); half3 c = SapLight(sand, nn, i.ws, .12 + wet * .5, 1, sh, .15);
                // light through moving leaves and air
                half web = 1 - abs(Noise3(float3(p * .55, _Now * .25)) * 2 - 1); c += sand * half3(1, .86, .55) * pow(web, 8) * .20 * sh;
                if (d > -1.5)
                {
                    float w = 1 - abs(N2(p * float2(.8, 1.6) + float2(_Now * .3, _Now * .5)) + N2(p * float2(1.9, 3.1) - _Now * .4) - 1); half3 sea = lerp(half3(.10, .78, .72), half3(.02, .36, .66), smoothstep(0, 40, d)); sea += pow(w, 9) * half3(.7, .9, .9) * .55;
                    half foam = smoothstep(.55, .75, N2(p * 2.6 + _Now * .3) + smoothstep(1.4, 0, d) - .25) * smoothstep(3.2, .3, d); sea = lerp(sea, 1.02, foam * .9); c = lerp(c, sea, smoothstep(-.12, .12, d));
                }
                return half4(SapFog(c, i.ws), 1);
            }
            ENDHLSL
        }
    }
}
