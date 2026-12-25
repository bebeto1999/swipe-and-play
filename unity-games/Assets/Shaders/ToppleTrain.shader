// Mode 0: the birthday table's cloth. Mode 1: rails that glow by how safe the way ahead is.
Shader "Sap/ToppleTrain"
{
    Properties { _Mode("Mode", Float) = 0 }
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
            float _Mode;
            struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; half4 col : COLOR; };
            V vert(A i) { V o; o.ws = TransformObjectToWorld(i.pos); o.n = i.n; o.col = i.col; o.cs = TransformWorldToHClip(o.ws); return o; }
            half4 frag(V i) : SV_Target
            {
                float3 n = normalize(i.n); half sh = SunShadow(i.ws);
                if (_Mode > .5) { half3 a = Lin(i.col.rgb); return half4(SapFog(SapLight(a, n, i.ws, .7, 1, sh, .5) * .6 + a * i.col.a * 2.2, i.ws), 1); }
                float2 p = i.ws.xz / 3.2; float2 f = abs(frac(p) - .5), w = fwidth(p) + .002; half2 st = smoothstep(.25 - w, .25 + w, f); half3 c = lerp(half3(.022, .105, .135), half3(.075, .27, .28), (st.x + st.y) * .5);
                float2 t = i.ws.xz * 14; float weave = (sin(t.x * 6.2832) * sin(t.y * 6.2832)) * saturate(1 - fwidth(t.x) * 2); c *= 1 + .08 * weave; n = normalize(n + float3(sin(i.ws.x * .9 + i.ws.z * .4), 0, sin(i.ws.z * .7 - i.ws.x * .3)) * .035);
                return half4(SapFog(SapLight(c, n, i.ws, .12, 1, sh, .2), i.ws), 1);
            }
            ENDHLSL
        }
    }
}
