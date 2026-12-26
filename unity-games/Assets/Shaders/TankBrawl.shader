// The play table: planks in the sun, and between the pencils a felt mat with a stitched edge and chalk marks.
Shader "Sap/TankBrawl"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    half4 _TbMat; float4 _TbSides;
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
                float2 p = i.ws.xz; half sh = SunShadow(i.ws); half3 c; half gloss = .1;
                float2 q = abs(p) - _TbSides.xy; float d = max(q.x, q.y);
                if (d > .12)
                {
                    float pl = p.x / 2.3 + .3, id = floor(pl), f = frac(pl); float g = Noise3(float3(p.x * 5 + id * 9, p.y * .55, id)), ring = sin((g * 9 + p.x * 3 + Noise3(float3(p.x * .8, p.y * .22, id * 3)) * 9) * 2.2); c = lerp(Lin(half3(.80, .58, .42)), Lin(half3(.90, .71, .54)), saturate(.5 + .20 * ring + .4 * (Hash21(float2(id, 2)) - .5))); c *= 1 - .45 * smoothstep(.03, 0, min(f, 1 - f)); gloss = .5;
                }
                else
                {
                    float n = Noise3(float3(p * 26, 1)), m = Noise3(float3(p * 1.1, 4)); float2 cell = floor(p + float2(0, .5)); float ck = fmod(abs(cell.x + cell.y), 2); c = _TbMat.rgb * (.90 + .16 * n) * (.94 + .12 * m) * lerp(1, 1.10, ck);
                    float2 fr = abs(frac(p + float2(0, .5)) - .5); float gr = max(fr.x, fr.y); c = lerp(c, c * 1.18 + .03, smoothstep(.485, .5, gr) * .35);
                    float along = q.x > q.y ? p.y : p.x; float st = smoothstep(.03, .015, abs(d + .16)) * step(.4, frac(along * 2.6)); c = lerp(c, half3(1, .95, .82), st * .85); c *= 1 - .25 * smoothstep(-.1, .12, d);
                    float r = length(p); float chalk = smoothstep(.05, .02, abs(r - 1.55)) + smoothstep(.04, .015, abs(p.y)) * step(1.55, abs(p.x)); chalk *= smoothstep(.25, .6, Noise3(float3(p * 9, 8))); c = lerp(c, half3(1, 1, .95), saturate(chalk) * .30);
                }
                half3 col = SapLight(c, half3(0, 1, 0), i.ws, gloss * .5, 1, sh, 0); col = lerp(col, half3(1, .9, .8), _TbSides.z * .22); return half4(Safe(col), 1);
            }
            ENDHLSL
        }
    }
}
