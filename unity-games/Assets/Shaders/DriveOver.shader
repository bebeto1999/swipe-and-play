// The room of the toy tracks. Vertex colour: r says which part (0 rug, 1 top of the track, 2 its sides, 3 the strip before a contraption), g, b, a are its own places.
Shader "Sap/DriveOver"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    float4 _DoP; // game time, real time
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry+300" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } ZWrite On Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            struct A { float3 pos : POSITION; float3 n : NORMAL; float4 c : COLOR; };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; float3 g : TEXCOORD2; nointerpolation float k : TEXCOORD3; };
            V vert(A i) { V o; o.ws = i.pos; o.cs = TransformWorldToHClip(i.pos); o.n = i.n; o.g = i.c.gba; o.k = i.c.r; return o; }
            half3 C(float r, float g, float b) { return Lin(half3(r, g, b)); }
            float Soft(float d, float px) { return saturate(d / px + .5); }
            half4 frag(V i) : SV_Target
            {
                int m = (int)(i.k + .5); half3 c, n = normalize(i.n);
                if (m == 0)
                {
                    // a rug: big soft dots in rows, a stitched line between them
                    float2 p = i.ws.xz / 7.5, id = floor(p), f = frac(p) - .5; float px = max(fwidth(p.x), fwidth(p.y)) + .004, h = Hash21(id + 5); c = C(.30, .62, .65); float d = length(f); half3 dot_ = h < .34 ? C(.37, .69, .71) : h < .67 ? C(.84, .72, .50) : C(.82, .56, .54); c = lerp(c, dot_, Soft(.30 - d, px) * .8); c = lerp(c, C(.30, .62, .65), Soft(.035 - abs(d - .22), px) * .5);
                    float2 e = abs(f); float st = max(Soft(e.x - .488, px) * step(.5, frac(p.y * 9)), Soft(e.y - .488, px) * step(.5, frac(p.x * 9))); c = lerp(c, C(.80, .93, .90), st * .6); c *= .97 + .05 * Hash21(floor(i.ws.xz * 9)); return half4(SapFog(SapLight(c, n, i.ws, 0, 1, SunShadow(i.ws), .1), i.ws), 1);
                }
                if (m == 1)
                {
                    float x = i.g.x * 1.15, z = i.g.y, px = fwidth(x) + .01, pz = fwidth(z) + .01; float grain = sin(x * 21 + sin(z * 1.3) * 2.2) * .5 + .5; c = lerp(C(.93, .72, .47), C(.87, .64, .39), grain * .7); float g = Soft(.135 - abs(abs(x) - .5), px); c = lerp(c, C(.70, .47, .28), g * .85);
                    float seam = Soft(.035 - abs(frac(z / 3.2) - .5) * 3.2, pz); c = lerp(c, C(.70, .47, .28), seam * .7); c = lerp(c, C(1, .90, .70), Soft(abs(x) - 1.05, px) * .8); return half4(SapFog(SapLight(c, n, i.ws, .35, 1, SunShadow(i.ws), .2), i.ws), 1);
                }
                if (m == 2) { c = lerp(C(.90, .66, .40), C(.72, .48, .28), i.g.x); return half4(SapFog(SapLight(c, n, i.ws, .2, 1, 1, .15), i.ws), 1); }
                int s = (int)(i.g.x + .5); float beat = .5 + .5 * sin(_DoP.y * 16); c = s == 0 ? C(.22, .86, .48) : s == 1 ? lerp(C(1, .74, .15), C(1, .95, .6), beat) : s == 2 ? C(1, .25, .32) : s == 3 ? lerp(C(1, .60, .16), C(1, .92, .75), step(.5, frac(i.g.y * 4))) : C(.23, .16, .29); return half4(SapFog(c, i.ws), 1);
            }
            ENDHLSL
        }
        Pass
        {
            Tags { "LightMode" = "ShadowCaster" } ZWrite On ZTest LEqual ColorMask 0 Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            struct A { float3 pos : POSITION; float4 c : COLOR; };
            float4 vert(A i) : SV_POSITION { float4 p = TransformWorldToHClip(i.pos); int k = (int)(i.c.r + .5); return k == 1 || k == 2 ? p : float4(2, 2, 2, 1); }
            half4 frag() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
