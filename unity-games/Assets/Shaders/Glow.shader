Shader "Sap/Glow"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Blend One OneMinusSrcAlpha ZWrite Off Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Sap.hlsl"
            struct A { float3 pos : POSITION; half4 col : COLOR; float4 uv : TEXCOORD0; };
            struct V { float4 cs : SV_POSITION; half4 col : COLOR; float4 uv : TEXCOORD0; };
            V vert(A i) { V o; o.cs = TransformWorldToHClip(i.pos); o.col = half4(Lin(i.col.rgb), i.col.a); o.uv = i.uv; return o; }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.uv.xy; float r = length(p), k = i.uv.z, a = 0; half3 c = i.col.rgb; float w = fwidth(r) + 1e-4;
                if (k < .5) { a = saturate(1 - r); a = a * a * (0.6 + 0.4 * a); }
                else if (k < 1.5) a = saturate((0.96 - r) / w);
                else if (k < 2.5) { a = saturate(1 - abs(r - .86) * 8); a *= a; }
                else if (k < 3.5) { float2 q = abs(p); a = saturate(1 - r); a = saturate(a * a * .35 + saturate(.055 / (q.x * q.y * 14 + .055) * (1 - r) - .12)); c += a * a * .6; }
                else if (k < 4.5) { a = saturate((0.9 - r) / max(w, .12)); float g = saturate(1 - length(p - float2(-.3, .35)) * 2.6); c = c * (0.75 + .35 * p.y) + g * .9; }
                else if (k < 5.5) { float2 q = float2(abs(p.x) * 1.9, p.y); float d = length(float2(q.x + .62, q.y)) - 1.15; a = saturate(-d / w); c *= .8 + .25 * p.y; }
                else if (k < 6.5) { float2 q = abs(p); a = saturate((.8 - max(q.x, q.y)) / w); }
                else { float n = Noise3(float3(p * 2.3, i.col.a * 3)); a = saturate((1 - r) * 1.8 - n * .55); a = smoothstep(0, .55, a) * .85; c *= .82 + .3 * p.y; }
                a *= i.col.a;
                return half4(Safe(c * a), saturate(a * (1 - i.uv.w)));
            }
            ENDHLSL
        }
    }
}
