// Mode 0: the snow of the hill, with powder and ice painted in from a small map. Mode 1: the track the ball leaves.
Shader "Sap/Snowplop"
{
    Properties { _Mode("Mode", Float) = 0 _Map("Map", 2D) = "black" {} }
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Sap.hlsl"
            float _Mode; TEXTURE2D(_Map); SAMPLER(sampler_Map);
            struct A { float3 pos : POSITION; float3 n : NORMAL; float2 uv : TEXCOORD0; };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; float2 uv : TEXCOORD2; };
            V vert(A i) { V o; o.ws = TransformObjectToWorld(i.pos); o.n = i.n; o.uv = i.uv; o.cs = TransformWorldToHClip(o.ws); return o; }
            float N2(float2 p) { float2 i = floor(p), f = frac(p); f = f * f * (3 - 2 * f); return lerp(lerp(Hash21(i), Hash21(i + float2(1,0)), f.x), lerp(Hash21(i + float2(0,1)), Hash21(i + float2(1,1)), f.x), f.y); }
            half4 frag(V i) : SV_Target
            {
                float3 n = normalize(i.n); float2 p = i.ws.xz; half sh = SunShadow(i.ws); float dist = distance(i.ws, _WorldSpaceCameraPos), near = saturate(1 - dist / 26);
                half3 a = half3(.40, .50, .80); half gloss = .12, ao = 1;
                if (_Mode > .5)
                {
                    float u = abs(i.uv.x); float grain = N2(p * 9) * .6 + N2(p * 21) * .4; clip(.97 + .10 * (grain - .5) - u);
                    a = lerp(half3(.24, .36, .80), half3(.40, .53, .92), smoothstep(.55, .95, u) + grain * .25); ao = lerp(.8, 1, smoothstep(.4, 1, u)); n = normalize(n + float3(sign(i.uv.x) * smoothstep(.35, .95, u) * -.55, 0, (N2(p * 7) - .5) * .5));
                }
                else
                {
                    half2 m = SAMPLE_TEXTURE2D(_Map, sampler_Map, i.uv).rg; float grain = N2(p * 2.6) * .6 + N2(p * 7) * .4;
                    half pow1 = smoothstep(.42, .56, m.r + (grain - .5) * .16), ice = smoothstep(.45, .52, m.g + (grain - .5) * .08), rim = ice * (1 - smoothstep(.52, .62, m.g));
                    float3 b = float3(N2(p * 1.6 + 9) - .5, 0, N2(p * 1.6 + 31) - .5) * .28; float3 bp = float3(N2(p * 3.4 + 5) - .5, 0, N2(p * 3.4 + 17) - .5) * 1.1; n = normalize(n + lerp(b, bp, pow1) * (.35 + .65 * near) * (1 - ice));
                    a = lerp(a, half3(.86, .88, .98), pow1); a = lerp(a, lerp(half3(.10, .47, .78), half3(.22, .66, .90), N2(p * float2(1.2, .5) + 3)), ice); a = lerp(a, half3(.92, .98, 1), rim * .8); gloss = lerp(.12, .95, ice);
                    float cr = abs(N2(p * 1.1 + 40) - .5); a = lerp(a, half3(.80, .95, 1), ice * smoothstep(.030, .010, cr) * .7);
                    float2 g = floor(p * 26); float tw = Hash21(g); float3 v = normalize(_WorldSpaceCameraPos - i.ws); a += step(.985, tw) * near * near * (1 - ice) * pow(saturate(sin(tw * 900 + dot(v, float3(40, 9, 40)))), 6) * 1.6;
                }
                return half4(SapFog(SapLight(a, n, i.ws, gloss, ao, sh, .35), i.ws), 1);
            }
            ENDHLSL
        }
    }
}
