// The sky behind the castle and the two circles the rules go by. _Fx.x: 0 sky (y: how much morning), 1 the light (y: how close to waking him), 2 the king's own circle (y: how far awake).
Shader "Sap/HauntedKeep"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    float _HkTime;
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent-100" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Blend SrcAlpha OneMinusSrcAlpha ZWrite Off Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options nolightprobe nolightmap
            struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float2 q : TEXCOORD1; nointerpolation half4 t : TEXCOORD2; nointerpolation float4 f : TEXCOORD3; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.ws = TransformObjectToWorld(i.pos); o.cs = TransformWorldToHClip(o.ws); o.q = i.pos.xy; o.t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); return o; }
            half3 C(float r, float g, float b) { return Lin(half3(r, g, b)); }
            half4 frag(V i) : SV_Target
            {
                int m = (int)(i.f.x + .5); float d = i.f.y;
                if (m == 0)
                {
                    float2 p = i.ws.xy; float y = saturate((p.y + 6) / 18); half3 c = lerp(lerp(C(.36, .30, .62), C(.10, .12, .32), y), lerp(C(1, .80, .56), C(.98, .62, .66), y), d);
                    float2 g = floor(p * .9), f = frac(p * .9) - .5; float h = Hash21(g + 5); f -= (float2(h, frac(h * 7)) - .5) * .5; c += (1 - d) * step(.55, h) * (.5 + .5 * sin(_HkTime * 1.5 + h * 40)) * smoothstep(.055, .02, length(f)) * .8;
                    float2 s = p - float2(-3.4, 8.9 - d * 9); float r = length(s); c += lerp(half3(.30, .30, .45), half3(.6, .35, .15), d) * exp(-max(0, r - 1.5) * .75) * .5; float crat = smoothstep(.02, -.02, length(s - float2(.4, .3)) - .32) + smoothstep(.02, -.02, length(s - float2(-.5, -.35)) - .24) + smoothstep(.02, -.02, length(s - float2(.25, -.65)) - .17); c = lerp(c, lerp(C(1, .95, .78) - crat * .07, C(1, .90, .62), d), smoothstep(.02, -.02, r - 1.5));
                    for (int k = 0; k < 3; k++) { float cy = 10.2 - k * 3.1; float2 q = p - float2(0, cy); q.x += _HkTime * (.12 + k * .05) + k * 5; float bl = abs(sin(q.x * .55)) * .55 + abs(sin(q.x * 1.3 + k)) * .22; float cl = smoothstep(.02, -.02, max(q.y - bl * step(.2, sin(q.x * .27 + k)), -q.y - .05)) ; c = lerp(c, lerp(C(.30, .28, .56), C(1, .86, .74), d), cl * .55 * step(.2, sin(q.x * .27 + k))); }
                    float hill = -3.4 + sin(p.x * .5 + 1) * .8 + sin(p.x * 1.3) * .2; c = lerp(c, lerp(C(.20, .20, .42), C(.62, .48, .62), d), smoothstep(.02, -.02, p.y - hill)); return half4(Safe(c), 1);
                }
                float r = length(i.q) * i.f.z, R = i.f.w, px = fwidth(r) + 1e-4, a = atan2(i.q.y, i.q.x);
                if (m == 1) { float w = .5 + .5 * sin(_HkTime * 2); half3 warm = lerp(C(1, .82, .42), C(1, .30, .25), d); float fill = smoothstep(R, R * .2, r) * .16 + .10; float edge = saturate((.045 - abs(r - R + .045)) / px + .5); float al = r < R ? fill : 0; al = max(al, edge * (.85 + .1 * w)); al += .22 * exp(-max(0, r - R) * 6) * step(R, r); return half4(warm * 1.25, saturate(al)); }
                float dash = step(.32, frac(a / 6.2832 * 18 + _HkTime * .06)); float ring = saturate((.035 - abs(r - R)) / px + .5) * dash; float full = saturate((.075 - abs(r - R)) / px + .5) * step(frac(a / 6.2832 + .75), d) * step(.001, d); half3 col = lerp(C(.75, .85, 1), C(1, .35, .30), saturate(max(d * 3, i.f.w * 0))); return half4(lerp(col, C(1, .30, .26), full), max(ring * .7, full));
            }
            ENDHLSL
        }
    }
}
