// Pure light: ribbons and curtains that only add to the dark. uv: across (-1..1) or up (0..1), along, what it is (0 line, 1 curtain, 2 wide glow), how hot its heart is.
Shader "Sap/NeonWave"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    float4 _NwP; // real time, the beat 0..1, the height on the screen where the figures stand (the light is dim there) and where that begins
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent-100" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Blend One One ZWrite Off ZTest Always Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            struct A { float3 pos : POSITION; float4 c : COLOR; float4 uv : TEXCOORD0; };
            struct V { float4 cs : SV_POSITION; half4 c : COLOR; float4 uv : TEXCOORD0; };
            V vert(A i) { V o; o.cs = TransformWorldToHClip(i.pos); o.c = half4(Lin(i.c.rgb), i.c.a); o.uv = i.uv; float y = o.cs.y / o.cs.w * _ProjectionParams.x; y = -y; float top = saturate((abs(y) - _NwP.w) / max(_NwP.z - _NwP.w, .001)); o.c.a *= TransformWorldToView(i.pos).y > 0 ? 1 - .82 * top : 1; return o; }
            half4 frag(V i) : SV_Target
            {
                float k = i.uv.z, a; half3 c = i.c.rgb;
                if (k < .5) { float u = abs(i.uv.x), g = saturate(1 - u), w = fwidth(i.uv.x) + .001, heart = saturate((.16 - u) / max(w, .05) + .5); a = g * g * g * .55; c = c * a + lerp(c, half3(1, 1, 1), i.uv.w) * heart * 1.35; }
                else if (k < 1.5) { float v = i.uv.x, s = i.uv.y, rays = Noise3(float3(s * 1.7, _NwP.x * .5, 3)) * .7 + Noise3(float3(s * 6, _NwP.x * .9, 9)) * .5, h = saturate(1 - v / (.35 + rays * .65)); a = h * h * (.35 + .75 * rays) * (.75 + .35 * _NwP.y); c *= a * .8; }
                else { float g = saturate(1 - abs(i.uv.x)); c *= g * g; }
                return half4(Safe(c * i.c.a), 0);
            }
            ENDHLSL
        }
    }
}
