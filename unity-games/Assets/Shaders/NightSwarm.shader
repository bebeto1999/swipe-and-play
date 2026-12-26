// The night garden's ground: tufts, small flowers and a pool of lantern light whose edge is how far the sparks reach.
Shader "Sap/NightSwarm"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    half4 _NsA, _NsB, _NsT; float4 _NsPool; float _NsDawn;
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry+10" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options nolightprobe nolightmap
            struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.ws = TransformObjectToWorld(i.pos); o.cs = TransformWorldToHClip(o.ws); return o; }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.ws.xz; float big = Noise3(float3(p * .33, 1)), mid = Noise3(float3(p * 1.3, 5));
                float2 to = p - _NsPool.xy; float r = length(to), an = atan2(to.y, to.x), R = _NsPool.z * (1 + .018 * sin(an * 5 + _Time.y * 1.3) + .012 * sin(an * 9 - _Time.y));
                // tufts: short strokes in rows that are pushed about
                float2 g = p * float2(5.2, 3.1); g.x += .5 * fmod(abs(floor(g.y)), 2) + (mid - .5) * .8; float2 id = floor(g), f = frac(g) - .5; float h = Hash21(id + 7); f.x += (h - .5) * .5 + (f.y + .5) * (h - .5) * .6; float blade = smoothstep(.13, .05, abs(f.x) + (f.y + .5) * .10) * step(.35, h) * smoothstep(-.5, -.2, f.y) * smoothstep(.45, .1, f.y);
                half3 dark = lerp(_NsA.rgb, _NsT.rgb, saturate(big * .7 - .1) * .7 + blade * .38);
                half3 lit = lerp(_NsB.rgb * .74, _NsB.rgb * 1.16 + .02, smoothstep(.35, .65, big * .65 + mid * .35)); lit = lerp(lit, lit * 1.5 + half3(.02, .04, 0), blade * .75);
                // small flowers
                float2 c = p * .9; float2 ci = floor(c); float ch = Hash21(ci + 31); float2 o = frac(c) - .5 - (float2(Hash21(ci + 3), Hash21(ci + 9)) - .5) * .6; float fa = atan2(o.y, o.x) + ch * 6, fr = length(o); float petal = smoothstep(.012, -.012, fr - .075 * (.68 + .32 * cos(fa * 5))) * step(.55, ch), heart = smoothstep(.034, .022, fr) * step(.55, ch); half3 fc = ch < .7 ? half3(1, .55, .75) : ch < .85 ? half3(1, .92, .7) : half3(.6, .75, 1);
                lit = lerp(lit, fc * .85, petal); lit = lerp(lit, half3(1, .7, .1), heart); dark = lerp(dark, dark * 1.6 + fc * .035, petal);
                float pool = smoothstep(R, R * .90, r), near = saturate(1 - r / max(R, .01)); half3 lamp = lerp(half3(1.0, .86, .58), half3(1.25, 1.02, .66), near); half sh = lerp(.55, 1, SunShadow(i.ws));
                half3 col = lerp(dark * lerp(.8, 1, sh), lit * lamp * (.62 + .55 * near) * sh, pool); col += half3(1, .78, .42) * .16 * smoothstep(.07, 0, abs(r - R * .95)) ; col = lerp(col, col + half3(.5, .02, .05), _NsPool.w * pool * .6);
                float ray = smoothstep(.45, .75, Noise3(float3((p.x - p.y * .8) * .55, 3, _Time.y * .2))); half3 day = lit * lerp(half3(1.25, 1.0, .80), half3(1.75, 1.35, .80), ray) * lerp(.55, 1, sh) + half3(.10, .04, .02); col = lerp(col, day, _NsDawn); return half4(Safe(col), 1);
            }
            ENDHLSL
        }
    }
}
