// The arena of the stunt show. Vertex colour: r says which part (0 floor, 1 ramp, 2 stands, 3 water, 4 boards), g and b are its own places, a a seed.
Shader "Sap/StuntBike"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    float4 _SbP; // time, how loud the crowd is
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
                int m = (int)(i.k + .5); float t = _SbP.x, x = i.ws.x; half3 c, n = normalize(i.n);
                if (m == 0)
                {
                    float z = i.ws.z, pz = fwidth(z) + .02; c = lerp(C(.86, .54, .46), C(.79, .47, .44), smoothstep(-.2, .2, sin(x * .55 + sin(z * .8)) * sin(z * .7 + x * .13)));
                    float lane = Soft(1.9 - abs(z), pz); c = lerp(c, C(1, .74, .55), lane * .8); float dash = Soft(abs(frac(x * .25) - .5) - .25, fwidth(x) * .25 + .01); c = lerp(c, C(1, .95, .86), Soft(.09 - abs(abs(z) - 1.9), pz)); c = lerp(c, C(1, .95, .86), Soft(.06 - abs(z), pz) * dash * .6); c *= lerp(half3(1, 1, 1), half3(.42, .34, .58), saturate((-z - 3) / 13));
                    return half4(SapFog(SapLight(c, n, i.ws, 0, 1, SunShadow(i.ws), .1), i.ws), 1);
                }
                if (m == 1)
                {
                    float top = step(.5, n.y); float s = frac((i.g.x + (top > .5 ? 0 : i.g.y)) * .5), px = fwidth(i.g.x) * .5 + .01; float band = Soft(.25 - abs(s - .5), px); half3 a = i.g.z > .5 ? C(.30, .80, .50) : C(1, .30, .36); c = lerp(a, C(1, .95, .86), band);
                    if (top < .5) { c *= .92; c = lerp(C(.27, .18, .42), c, Soft(i.g.y - .12, fwidth(i.g.y) + .01)); } return half4(SapFog(SapLight(c, n, i.ws, .4, 1, top > .5 ? SunShadow(i.ws) : 1, .2), i.ws), 1);
                }
                if (m == 2)
                {
                    float2 g = i.g.xy, id = floor(g), f = frac(g) - .5; float h = Hash21(id + 3), h2 = Hash21(id * 1.7 + 9), loud = _SbP.y, px = clamp(max(fwidth(g.x), fwidth(g.y)), .02, .5); c = lerp(C(.20, .13, .36), C(.27, .17, .44), frac(id.y * .5) * 2);
                    float bob = (.04 + .18 * loud) * abs(sin(t * (2.5 + 6 * loud) + h * 20 + id.x * .35)); float2 b = f - float2(0, -.30 + bob), e = f - float2(0, .12 + bob); half3 shirt = h2 < .25 ? C(1, .44, .42) : h2 < .5 ? C(1, .80, .32) : h2 < .75 ? C(.42, .72, 1) : C(.60, .90, .60); half3 skin = lerp(C(.99, .80, .62), C(.50, .32, .26), step(.5, h));
                    float there = step(.12, h2); c = lerp(c, shirt * .72, there * smoothstep(px, -px, length(b / float2(1, 1.1)) - .34)); c = lerp(c, skin * .8, there * smoothstep(px, -px, length(e) - .21)); return half4(SapFog(c * lerp(.62, 1.05, saturate(1 - g.y * .09)), i.ws), 1);
                }
                if (m == 3) { float2 p = i.ws.xz; float r = sin(p.x * 2.2 + t * 1.6 + sin(p.y * 1.7 + t)) * sin(p.y * 2.6 - t * 1.2); c = lerp(C(.16, .60, .86), C(.40, .86, .96), smoothstep(.35, .6, r)); return half4(SapFog(c, i.ws), 1); }
                if (m == 5)
                {
                    // the row in front of you: dark heads and a few raised hands
                    float up = .02 + .10 * _SbP.y; float a = 1e3; float2 q; for (int r = 0; r < 2; r++) { float s = r == 0 ? 2.1 : 1.7, u = i.g.x * s + r * .5, id = floor(u), h = Hash21(float2(id, r + 3)); q = float2(frac(u) - .5, (i.g.y - (r == 0 ? .30 : .58) - .10 * h - up * abs(sin(t * (3 + h * 3) + h * 9))) * .95); float d = min(length(q) - .27, (length(float2(q.x / .44, max(0, q.y + .80) / .52)) - 1) * .44); if (h > .72) d = min(d, max(abs(q.x - .33 + .05 * sin(t * 7 + h * 9)) - .055, q.y - .42)); if (d < a) { a = d; c = r == 0 ? C(.10, .06, .20) : C(.17, .10, .30); if (d < 0 && r == 0) break; } }
                    clip(-a); return half4(c, 1);
                }
                float k = floor(i.g.x * .16), q = frac(i.g.x * .16); c = fmod(abs(k), 3) < 1 ? C(1, .48, .30) : fmod(abs(k), 3) < 2 ? C(.36, .78, .95) : C(1, .80, .28); float st = length(float2((q - .5) * 6.2, i.g.y - .5)); c = lerp(c, C(1, .97, .88), Soft(.27 - st, .03)); return half4(SapFog(c * .9, i.ws), 1);
            }
            ENDHLSL
        }
        // the ramps throw shadows
        Pass
        {
            Tags { "LightMode" = "ShadowCaster" } ZWrite On ZTest LEqual ColorMask 0 Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            struct A { float3 pos : POSITION; float4 c : COLOR; };
            float4 vert(A i) : SV_POSITION { float4 p = TransformWorldToHClip(i.pos); return (int)(i.c.r + .5) == 1 ? p : float4(2, 2, 2, 1); }
            half4 frag() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
