// The little night planet: dark moss that wakes up where the serpent has been.
Shader "Sap/Glowcoil"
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
            half4 _NightA, _NightB, _DayA, _DayB, _EdgeCol; float4 _Pulse; half4 _PulseCol;
            struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; half4 col : COLOR; };
            V vert(A i) { V o; o.ws = TransformObjectToWorld(i.pos); o.n = i.n; o.cs = TransformWorldToHClip(o.ws); o.col = i.col; return o; }
            half4 frag(V i) : SV_Target
            {
                float3 p = i.ws; float n1 = Noise3(p * 1.1), n2 = Noise3(p * 3.7 + 9), n3 = Noise3(p * 11);
                float b = i.col.r + (n2 - .5) * .34 * saturate(i.col.r * 4) + (n3 - .5) * .12; float day = smoothstep(.24, .4, b), rich = smoothstep(.6, .95, b);
                half3 night = lerp(_NightA.rgb, _NightB.rgb, smoothstep(.3, .75, n1 * .7 + n2 * .3)); night *= .8 + .4 * n3;
                float3 cq = p * 1.7; float3 ci = floor(cq); float ch = Hash31(ci + 5); float cr = length(frac(cq) - .5 - (float3(ch, frac(ch * 13), frac(ch * 37)) - .5) * .5) - .30 * ch; night = lerp(night, _NightB.rgb * 1.35, smoothstep(.03, 0, cr) * step(.35, ch) * .8); night *= 1 - .35 * smoothstep(.05, 0, abs(cr - .03)) * step(.35, ch); night += _EdgeCol.rgb * smoothstep(.09, .02, length(frac(p * 3.1) - .5)) * step(.9, Hash31(floor(p * 3.1))) * .5;
                half3 grass = lerp(_DayA.rgb, _DayB.rgb, smoothstep(.25, .8, n2 * .6 + n1 * .4)); grass *= .72 + .5 * n3;
                half3 alb = lerp(night, grass, day);
                // tiny clover dots in the rich ground
                float3 q = p * 5.2; float3 id = floor(q); float h = Hash31(id); float dotd = length(frac(q) - .5 - (h - .5) * .4); 
                float d = smoothstep(.2, .1, dotd) * step(.72, h) * rich;
                float3 nn = normalize(i.n + (float3(Noise3(p * 6 + 3), Noise3(p * 6 + 17), Noise3(p * 6 + 31)) - .5) * .55);
                half3 c = SapLight(alb, nn, p, .22, i.col.a, SunShadow(p), .5);
                float edge = smoothstep(.14, .26, b) * smoothstep(.46, .3, b); c += _EdgeCol.rgb * edge * edge * .8;
                c += _EdgeCol.rgb * d * .9 + grass * (day * .16 + rich * .16);
                float pr = abs(distance(p, _Pulse.xyz) - _Pulse.w); c += _PulseCol.rgb * (smoothstep(.9, 0, pr) * .9 + smoothstep(.16, 0, pr) * 1.4);
                return half4(SapFog(c, p), 1);
            }
            ENDHLSL
        }
    }
}
