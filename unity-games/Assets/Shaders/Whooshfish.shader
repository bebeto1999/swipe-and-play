// The water behind the reef with its shafts of light (0), and the pink foam that rises from below (1).
Shader "Sap/Whooshfish"
{
    Properties { _Mode("Mode", Float) = 0 _Top("Top", Color) = (0,.4,.5,1) _Low("Low", Color) = (.1,0,.3,1) _Ray("Ray", Color) = (.4,1,.9,1) _Y("Surface", Float) = 0 }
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
            float _Mode, _Y; half4 _Top, _Low, _Ray;
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float2 uv : TEXCOORD1; };
            V vert(float3 pos : POSITION) { V o; o.ws = TransformObjectToWorld(pos); o.uv = pos.xz + .5; o.cs = TransformWorldToHClip(o.ws); return o; }
            float N2(float2 p) { float2 i = floor(p), f = frac(p); f = f * f * (3 - 2 * f); return lerp(lerp(Hash21(i), Hash21(i + float2(1,0)), f.x), lerp(Hash21(i + float2(0,1)), Hash21(i + float2(1,1)), f.x), f.y); }
            // round cells: x how far to the nearest rim, y its number
            float2 Cells(float2 p) { float2 g = floor(p), f = frac(p); float b = 9, id = 0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { float2 o = float2(x, y); float h = Hash21(g + o), k = frac(h * 57.3); float2 c = o + .5 + .34 * float2(cos(h * 6.28 + _Time.y * .7), sin(k * 6.28 + _Time.y * .6)) - f; float d = length(c) - .20 - .30 * k; if (d < b) { b = d; id = h; } } return float2(b, id); }
            half4 frag(V i) : SV_Target
            {
                if (_Mode < .5)
                {
                    float2 q = i.uv; half3 c = lerp(_Low.rgb, _Top.rgb, smoothstep(.12, .95, q.y + .08 * (N2(q * 3 + _Time.y * .05) - .5)));
                    float a = (q.x - .62) / (1.35 - q.y); float s = N2(float2(a * 9 + _Time.y * .05, 1)) * .6 + N2(float2(a * 23 - _Time.y * .07, 7)) * .4; c += _Ray.rgb * smoothstep(.46, .85, s) * smoothstep(.15, 1, q.y) * .75;
                    float2 w = i.ws.xy * .13; c = lerp(c, c * .55, smoothstep(.52, .60, N2(float2(w.x * 2.2 + 3, w.y)) * .7 + abs(q.x - .5) * .72) * .75); return half4(Safe(c), 1);
                }
                float y = i.ws.y, x = i.ws.x, z = i.ws.z; float top = _Y + .16 * sin(x * 1.9 + _Time.y * 1.7 + z) + .10 * sin(x * 4.3 - _Time.y * 2.3); clip(top - y); float deep = top - y;
                float2 a = Cells(float2(x, y - _Y * .8) * 1.15 + z), b = Cells(float2(x, y - _Y * .6) * 2.6 + 9 + z); half3 c = lerp(half3(1.0, .42, .66), half3(.62, .07, .42), saturate(deep * .22)); c = lerp(c, half3(1, .72, .86), smoothstep(.02, -.10, b.x) * .35);
                float rim = smoothstep(.055, .0, abs(a.x + .03)); c += half3(1, .55, .75) * rim * .5; c = lerp(c, lerp(half3(1, .6, .8), half3(1, .85, .75), a.y), smoothstep(-.02, -.22, a.x) * .32); c += half3(1, .8, .9) * smoothstep(.16, 0, deep) * .55; return half4(Safe(c), 1);
            }
            ENDHLSL
        }
    }
}
