Shader "Hidden/SapGlyph"
{
    Properties { _MainTex("t", 2D) = "black" {} }
    SubShader { Pass { ZTest Always ZWrite Off Cull Off
        HLSLPROGRAM
        #pragma vertex v
        #pragma fragment f
        #include "UnityCG.cginc"
        sampler2D _MainTex; struct A { float4 p : POSITION; float2 u : TEXCOORD0; }; struct V { float4 p : SV_POSITION; float2 u : TEXCOORD0; };
        V v(A i) { V o; o.p = UnityObjectToClipPos(i.p); o.u = i.u; return o; }
        float4 f(V i) : SV_Target { float a = tex2D(_MainTex, i.u).a; return float4(a, a, a, 1); }
        ENDHLSL } }
}
