// The pottery: 0 the turning pot (wet clay, then a glaze that runs down), 1 the plaster wall with the evening sun on it, 2 the table.
Shader "Sap/SnugPot"
{
    Properties { _Mode("Mode", Float) = 0 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    float _Mode; float4 _Tint, _Fx;
    struct A { float3 pos : POSITION; float3 n : NORMAL; float4 uv : TEXCOORD0; };
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; float4 uv : TEXCOORD2; };
            V vert(A i) { V o; o.ws = TransformObjectToWorld(i.pos); o.n = NormalWS(i.n); o.uv = i.uv; o.cs = TransformWorldToHClip(o.ws); return o; }
            float N2(float2 p) { float2 i = floor(p), f = frac(p); f = f * f * (3 - 2 * f); return lerp(lerp(Hash21(i), Hash21(i + float2(1,0)), f.x), lerp(Hash21(i + float2(0,1)), Hash21(i + float2(1,1)), f.x), f.y); }
            // round and round without a seam: the angle as a point on a circle
            half4 Pot(V i)
            {
                float a = i.uv.x * 6.28318, y = i.uv.y, in1 = i.uv.z; float2 ring = float2(cos(a), sin(a)); float3 q = float3(ring * 1.4, y);
                float wave = Noise3(float3(ring * 1.1, y * 3)) - .5, g = sin((y * 30 + wave * 2.2 + a * .16) * 2.2), fine = sin(y * 260 + wave * 9);
                float3 up = float3(0, 1, 0), n = normalize(i.n); half sh = SunShadow(i.ws);
                half3 clay = lerp(half3(.30, .085, .035), half3(.50, .17, .07), .5 + .28 * g + .10 * fine); clay *= .86 + .30 * Noise3(float3(ring * 5, y * 14)); clay = lerp(clay, half3(.22, .055, .025), in1 * .75);
                float3 nc = normalize(n + up * (cos((y * 30 + wave * 2.2 + a * .16) * 2.2) * .16 + cos(y * 260) * .05)); half gloss = lerp(.45, .85, saturate(_Fx.z)) * (1 - in1 * .5);
                half3 c = SapLight(clay, nc, i.ws, gloss, 1 - .55 * in1, sh, .7);
                // the glaze comes down from the rim in tongues and leaves the foot bare
                float run = Noise3(float3(ring * 3.2, 1)) * .6 + Noise3(float3(ring * 8, 4)) * .25, edge = 1 - _Fx.x * 1.35 + run * .30 * saturate(_Fx.x * 3), foot = .055 + run * .07; float on = step(.001, _Fx.x) * step(max(edge, foot), y + in1), lip = smoothstep(.05, 0, y - max(edge, foot)) * (1 - in1);
                if (on > 0)
                {
                    half3 g0 = _Tint.rgb, g1 = saturate(g0 * 1.25 + .10); float flow = Noise3(float3(ring * 7, y * 2.2)) * .6 + Noise3(float3(ring * 16, y * 5)) * .4; half3 k = lerp(g0 * .62, g1, smoothstep(.2, .8, flow + g * .08)); k = lerp(k, g0 * .45, lip * .8);
                    float pat = 0, w = fwidth(y) + .001; if (_Fx.w > 2.5) { float2 e = float2(frac(i.uv.x * 14) - .5, (y - .52) * 9); pat = smoothstep(.36, .28, length(e)); } else if (_Fx.w > 1.5) { float z = abs(frac(i.uv.x * 12) - .5) * .12; pat = smoothstep(w, -w, abs(y - .50 - z) - .022); } else if (_Fx.w > .5) pat = smoothstep(w, -w, abs(abs(y - .55) - .07) - .018); k = lerp(k, half3(.95, .86, .68), pat * .9 * (1 - in1));
                    c = SapLight(k, normalize(n + up * g * .02), i.ws, .97, 1 - .45 * in1, sh, 1.1); float3 v = normalize(_WorldSpaceCameraPos - i.ws), r = reflect(-v, n); c += half3(1, .78, .5) * smoothstep(.80, .93, r.x * -.62 + r.y * .50 - r.z * .60) * .55 * (1 - in1);
                }
                c += half3(1, .85, .6) * _Fx.y; return half4(SapFog(c, i.ws), 1);
            }
            half4 Wall(V i)
            {
                float2 p = i.ws.xy; float t = N2(p * .7) * .55 + N2(p * 2.3) * .3 + N2(p * 9) * .15; half3 a = lerp(half3(.13, .085, .17), half3(.24, .15, .25), t); a = lerp(a, half3(.10, .045, .09), smoothstep(.6, -.6, p.y - .2)); half sh = SunShadow(i.ws);
                half3 c = SapLight(a, normalize(i.n + float3(t - .5, 0, 0) * .3), i.ws, .06, 1, sh, .2);
                // the window's light lies slanted on the plaster
                float2 q = float2(p.x + (p.y - 3.0) * .42 - 1.15, p.y - 3.15); float2 b = abs(q) - float2(1.55, 1.75); float in0 = smoothstep(.12, -.12, max(b.x, b.y)); float bar = smoothstep(.05, .11, abs(q.x)) * smoothstep(.05, .11, abs(q.y + .1)); float leaf = smoothstep(.42, .58, N2(p * 1.7 + float2(_Time.y * .10, 3)) * .6 + N2(p * 4.1 - float2(_Time.y * .13, 0)) * .4);
                c += half3(1.0, .50, .16) * in0 * bar * lerp(.22, .85, leaf) * lerp(.55, 1.1, t); return half4(SapFog(c, i.ws), 1);
            }
            half4 Table(V i)
            {
                float2 p = i.ws.xz; float row = floor(p.y / 1.25), s = Hash21(float2(row, 3)); float2 g = float2(p.x * .55 + s * 20, p.y * 6 + s * 9); float w = N2(g + N2(p * 1.2) * 1.6); half3 a = lerp(half3(.20, .075, .035), half3(.42, .18, .075), w * .7 + N2(float2(p.x * 2, p.y * 34)) * .3); a *= .85 + .3 * s; float gap = abs(frac(p.y / 1.25) - .5) * 1.25; a *= lerp(1, .35, smoothstep(.60, .622, gap));
                float d = length(p * float2(1, 1.05)); float mud = smoothstep(.62, .46, N2(p * 2.6) * .5 + saturate((d - 1.6) / 2.4) * .55 + N2(p * 9) * .12); a = lerp(a, half3(.36, .13, .065) * (.8 + .4 * N2(p * 7)), mud * .8);
                half3 c = SapLight(a, normalize(float3((w - .5) * .10, 1, 0)), i.ws, lerp(.38, .72, mud), 1 - .5 * smoothstep(2.6, 1.5, d), SunShadow(i.ws), .4); return half4(SapFog(c, i.ws), 1);
            }
            half4 frag(V i, half face : VFACE) : SV_Target { if (face < 0) i.n = -i.n; return _Mode < .5 ? Pot(i) : _Mode < 1.5 ? Wall(i) : Table(i); }
            ENDHLSL
        }
        Pass
        {
            Tags { "LightMode" = "ShadowCaster" } ColorMask 0
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"
            float3 _LightDirection;
            float4 vert(A i) : SV_POSITION { float3 ws = TransformObjectToWorld(i.pos); return ApplyShadowClamping(TransformWorldToHClip(ApplyShadowBias(ws, NormalWS(i.n), _LightDirection))); }
            half4 frag() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
