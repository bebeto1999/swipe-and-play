// The kitchen wall: glazed tiles in the evening sun.
Shader "Sap/ChopHop"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry+10" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Sap.hlsl"
            half4 _WallA, _WallB, _Grout, _Trim;
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; };
            V vert(float3 pos : POSITION) { V o; o.ws = TransformObjectToWorld(pos); o.cs = TransformWorldToHClip(o.ws); return o; }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.ws.xy / float2(1.7, .85); float row = floor(p.y); p.x += .5 * fmod(abs(row), 2); float2 id = floor(p), f = frac(p); float h = Hash21(id + 3.7);
                float2 e = min(f, 1 - f) * float2(1.7, .85); float d = min(e.x, e.y); float w = fwidth(i.ws.y) + .004; float tile = smoothstep(.022, .022 + w * 1.5, d); float bev = smoothstep(.13, .03, d);
                half3 a = lerp(_WallA.rgb, _WallB.rgb, h * .5 + .25 * step(.86, h)); float band = smoothstep(.02, 0, abs(frac(i.ws.y / 6.8 + .32) - .5) - .062); a = lerp(a, _Trim.rgb * (.86 + .2 * h), band);
                float3 n = normalize(float3((f.x < .5 ? -1 : 1) * bev * step(e.x, e.y) * .5 + (h - .5) * .10, (f.y < .5 ? -1 : 1) * bev * step(e.y, e.x) * .5 + (frac(h * 7) - .5) * .10, -1));
                a = lerp(_Grout.rgb, a, tile); half sh = SunShadow(i.ws);
                // evening light through a window somewhere behind us, moving slowly past
                float2 q = float2(i.ws.x + i.ws.y * .55, i.ws.y); float wx = frac(q.x / 13) * 13, wy = q.y; float pane = smoothstep(.0, .5, wx) * smoothstep(5.6, 5.1, wx) * smoothstep(.12, .3, abs(wx - 2.8)); pane *= smoothstep(-5, -3.5, wy) * smoothstep(9.5, 8, wy) * smoothstep(.1, .28, abs(frac(wy / 4.2) - .5) * 4.2);
                half3 c = SapLight(a, n, i.ws, .85 * tile, 1, sh * (.42 + .58 * pane), .25); c += a * half3(1, .62, .28) * pane * .28 * sh;
                c *= .80 + .20 * smoothstep(-9, 3, i.ws.y); return half4(SapFog(c, i.ws), 1);
            }
            ENDHLSL
        }
    }
}
