// Mode 0: the patchwork rug the toys run on. Mode 1: the attic's floor boards. Mode 2: its papered slopes.
Shader "Sap/TickTrot"
{
    Properties { _Mode("Mode", Float) = 0 _Roll("Roll", Float) = 0 }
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
            float _Mode, _Roll;
            struct A { float3 pos : POSITION; float3 n : NORMAL; };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; };
            V vert(A i) { V o; o.ws = TransformObjectToWorld(i.pos); o.n = NormalWS(i.n); o.cs = TransformWorldToHClip(o.ws); return o; }
            half4 frag(V i) : SV_Target
            {
                float3 n = normalize(i.n); half sh = SunShadow(i.ws); float z = i.ws.z + _Roll, x = i.ws.x; float far = saturate(1 - distance(i.ws, _WorldSpaceCameraPos) / 34);
                if (_Mode > 1.5)
                {
                    float2 p = float2(z * .8, i.ws.y * .8); float2 g = p; g.x += .5 * fmod(abs(floor(g.y)), 2); float2 f = frac(g) - .5; half3 c = half3(.86, .56, .20); c = lerp(c, half3(.93, .68, .32), step(.5, frac(p.x * .5))); float star = length(f) * (1 + .35 * cos(atan2(f.y, f.x) * 5)); c = lerp(c, half3(.95, .86, .62), (1 - smoothstep(.13, .16, star)) * far); return half4(SapFog(SapLight(c, n, i.ws, .1, 1, 1, .2), i.ws), 1);
                }
                if (_Mode > .5)
                {
                    float b = x / 1.1, id = floor(b), l = z / 7 + Hash21(float2(id, 3)) * 7, e = min(frac(b), 1 - frac(b)), q = min(frac(l), 1 - frac(l)) * 6; half3 c = half3(.50, .23, .075) * (.78 + .44 * Hash21(float2(id, floor(l)))); c *= .88 + .24 * Noise3(float3(x * 7, z * .6, id)); c *= lerp(1, smoothstep(0, .035, e) * smoothstep(0, .03, q) * .6 + .4, saturate(far * 1.6)); return half4(SapFog(SapLight(c, n, i.ws, .55, 1, sh, .3), i.ws), 1);
                }
                // the rug: patches two metres wide, each with its own cloth, sewn with big stitches, a red border at the sides
                float2 p = float2(x, z) / 2; float2 id = floor(p), f = frac(p); float h = Hash21(id * 1.37 + 7), h2 = Hash21(id * 2.11 + 31); half3 c = h < .22 ? half3(.90, .60, .20) : h < .42 ? half3(.24, .56, .48) : h < .60 ? half3(.86, .70, .46) : h < .78 ? half3(.76, .30, .20) : h < .90 ? half3(.36, .50, .74) : half3(.90, .48, .42);
                half3 d = lerp(c, half3(1, .93, .76), .26); if (h2 < .28) c = lerp(c, d, step(.5, frac((f.x + f.y) * 3)) * far); else if (h2 < .52) { float2 k = frac(f * 4) - .5; c = lerp(c, d, (1 - smoothstep(.16, .2, length(k))) * far); } else if (h2 < .74) { float2 k = step(.5, frac(f * 3)); c = lerp(c, d, (k.x + k.y) * .4 * far); }
                float2 e2 = min(f, 1 - f); float e = min(e2.x, e2.y); float along = e2.x < e2.y ? f.y : f.x; float st = step(.32, frac(along * 9)) * smoothstep(.018, .026, e) * (1 - smoothstep(.040, .050, e)); c *= .72 + .28 * smoothstep(0, .05, e); c = lerp(c, half3(.98, .94, .84), st * far);
                float side = abs(x); if (side > 4) { c = lerp(half3(.70, .10, .07), half3(.95, .80, .50), step(.72, frac(z * 1.5)) * far); }
                float weave = sin(x * 88) * sin(z * 88); c *= 1 + .025 * weave * saturate(far * 2 - 1); c *= half3(.60, .56, .60); n = normalize(n + float3((f.x - .5) * .22, 0, (f.y - .5) * .22) * smoothstep(.25, 0, e)); return half4(SapFog(SapLight(c, n, i.ws, .08, 1, sh, .15), i.ws), 1);
            }
            ENDHLSL
        }
    }
}
