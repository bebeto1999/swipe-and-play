// The slice of land the jeep drives over. Vertex colour: r says which part (0 ground, 1 the cut side, 2 far ridge, 3 near ridge), g the depth below the edge or the height over the foot of a ridge, a the land.
Shader "Sap/HillClimber"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    half4 _HcFar, _HcNear;
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent-100" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Blend SrcAlpha OneMinusSrcAlpha ZWrite On Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            struct A { float3 pos : POSITION; float3 n : NORMAL; float4 c : COLOR; };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; float2 g : TEXCOORD2; nointerpolation float2 k : TEXCOORD3; };
            V vert(A i) { V o; o.ws = i.pos; o.cs = TransformWorldToHClip(i.pos); o.n = i.n; o.g = i.c.gb; o.k = i.c.ra; return o; }
            half3 C(float r, float g, float b) { return Lin(half3(r, g, b)); }
            half3 Pick(int l, half3 a, half3 b, half3 c, half3 d, half3 e) { return l == 0 ? a : l == 1 ? b : l == 2 ? c : l == 3 ? d : e; }
            float Soft(float d, float px) { return saturate(d / px + .5); }
            half4 frag(V i) : SV_Target
            {
                int m = (int)(i.k.x + .5), l = (int)(i.k.y + .5); float x = i.ws.x; half3 c;
                if (m >= 2)
                {
                    float f = m == 2 ? .055 : .11, s = m == 2 ? 0 : 4; float ridge = m == 2 ? 9 + 3.2 * sin(x * f + s) + 1.7 * sin(x * f * 2.3 + 1) : 5 + 1.7 * sin(x * f + s) + .9 * sin(x * f * 2.7); float a = Soft(ridge - i.g.x, fwidth(i.g.x) * 1.5); clip(a - .01);
                    c = (m == 2 ? _HcFar : _HcNear).rgb; c *= 1 + .16 * saturate(1 - (ridge - i.g.x) * .5); return half4(Safe(c), a);
                }
                half3 grass = Pick(l, C(.49, .80, .33), C(.96, .74, .40), C(.78, .88, .97), C(.93, .56, .30), C(.66, .63, .84)), grass2 = Pick(l, C(.40, .72, .30), C(.92, .66, .33), C(.66, .81, .95), C(.85, .45, .28), C(.57, .54, .77));
                half3 soil = Pick(l, C(.66, .43, .28), C(.86, .52, .30), C(.55, .78, .95), C(.52, .32, .36), C(.44, .40, .64)), soil2 = Pick(l, C(.54, .33, .23), C(.74, .40, .27), C(.41, .65, .90), C(.41, .24, .32), C(.35, .31, .55)), soil3 = Pick(l, C(.41, .25, .21), C(.60, .30, .26), C(.29, .50, .80), C(.30, .18, .28), C(.26, .23, .45));
                half gloss = l == 2 ? .75 : .15; half3 n = normalize(i.n);
                if (m == 0)
                {
                    float z = i.ws.z, px = fwidth(x) + 1e-4; float patch_ = sin(x * .9 + sin(z * 1.3) * 1.2) * sin(z * 1.1 + x * .23); c = lerp(grass, grass2, smoothstep(-.1, .1, patch_) * .7);
                    float way = Soft(1.15 + .12 * sin(x * 2.1) - abs(z), fwidth(z) + .05); c = lerp(c, lerp(soil, grass, .45), way * .75); float rut = Soft(.17 - abs(abs(z) - .62), fwidth(z) + .04); c = lerp(c, lerp(soil, soil2, .4), rut * .55);
                }
                else
                {
                    float d = i.g.x, px = fwidth(d) + 1e-4; float lip = .34 + .13 * abs(sin(x * 2.6)) + .06 * sin(x * 1.1), w = .16 * sin(x * .8) + .09 * sin(x * 2.3 + 1);
                    c = lerp(soil, soil2, Soft(d - 1.7 - w, px)); c = lerp(c, soil3, Soft(d - 3.6 - w * 1.8, px)); float2 g = float2(x, d) * .95, id = floor(g), f = frac(g) - .5; float h = Hash21(id), h2 = Hash21(id + 7.3);
                    float stone = length((f - float2(h - .5, h2 - .5) * .5) * float2(1, 1.35)) - (.07 + .13 * h2); if (h > .62 && d > .9) c = lerp(c, lerp(c, half3(1, 1, 1), .22), Soft(-stone, fwidth(g.x) + .01));
                    c = lerp(lerp(grass, grass2, .35), c, Soft(d - lip, px)); c *= 1 - .22 * Soft(.10 - abs(d - lip - .08), .10) * step(lip, d); c *= lerp(1, .62, saturate((d - 2) / 7)); if (d > lip) gloss = 0;
                }
                half sh = m == 0 ? SunShadow(i.ws) : 1; c = SapLight(c, n, i.ws, gloss, 1, sh, .15); return half4(SapFog(c, i.ws), 1);
            }
            ENDHLSL
        }
    }
}
