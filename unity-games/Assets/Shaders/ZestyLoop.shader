// The fruit whose skin comes off along a spiral (0; what is gone is one row of a small texture) and the ribbon it becomes (1).
Shader "Sap/ZestyLoop"
{
    Properties { _Mode("Mode", Float) = 0 _Row("Row", 2D) = "black" {} _Skin("Skin", Color) = (1,.5,0,1) _Skin2("Skin 2", Color) = (1,.7,.2,1) _Flesh("Flesh", Color) = (1,.9,.6,1) _Look("Look", Float) = 0 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    float _Mode, _Look, _Y; half4 _Skin, _Skin2, _Flesh; sampler2D _Row;
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 uv : TEXCOORD0; };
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
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; half4 col : COLOR; float4 uv : TEXCOORD2; float3 os : TEXCOORD3; };
            V vert(A i) { V o; o.ws = TransformObjectToWorld(i.pos); o.n = NormalWS(i.n); o.col = half4(Lin(i.col.rgb), i.col.a); o.uv = i.uv; o.os = i.pos; o.cs = TransformWorldToHClip(o.ws); return o; }
            half4 frag(V i, half face : VFACE) : SV_Target
            {
                half sh = SunShadow(i.ws); float3 n = normalize(i.n);
                if (_Mode > .5 && _Mode < 1.5)
                {
                    // the ribbon: skin outside, pale pith inside, and the sun shines through it
                    half3 skin = i.col.rgb * (.92 + .16 * Noise3(i.uv.xyx * float3(3, 14, 1))), pith = lerp(skin, half3(1, .92, .72), .72); half3 a = face < 0 ? skin : pith; if (face > 0) n = -n; float edge = abs(i.uv.x * 2 - 1); a = lerp(a, pith, smoothstep(.80, .95, edge) * .7);
                    half3 c = SapLight(a, n, i.ws, .55, 1, lerp(sh, 1, .25), .8); half back = saturate(dot(-n, _MainLightPosition.xyz)); c += skin * _MainLightColor.rgb * back * .55 * (.4 + .6 * sh); return half4(SapFog(c, i.ws), 1);
                }
                if (_Mode > 1.5)
                {
                    // white tiles with a green row and a coping on top
                    float2 p = float2(i.ws.x, i.ws.y - _Y); float2 g = p / .82; g.x += .5 * fmod(abs(floor(g.y)), 2); float2 id = floor(g), fr = abs(frac(g) - .5); float h = Hash21(id + 3); half3 t = lerp(half3(.36, .60, .48), half3(.52, .74, .60), h); if (fmod(abs(id.y), 4) == 1) t = lerp(half3(.03, .26, .16), half3(.07, .36, .22), h); float grout = smoothstep(.455, .485, max(fr.x, fr.y)); t = lerp(t, half3(.66, .78, .66), grout); clip(3.9 - p.y); if (p.y > 3.62) t = half3(.72, .62, .46);
                    float3 nt = normalize(float3((frac(g.x) - .5) * .20, (frac(g.y) - .5) * .20, -1)); half3 ct = SapLight(t, nt, i.ws, .8 * (1 - grout), 1 - .3 * grout, sh, .2); return half4(SapFog(ct, i.ws), 1);
                }
                const float TURNS = 4; float f = i.uv.x, u = i.uv.y, k = (u - .10) / .80 * TURNS, turn = round(k - f), s = f + turn, off = k - s; // off: -.5 .. .5 across the strip
                float4 r = tex2Dlod(_Row, float4(s / TURNS, .5, 0, 0)); float in0 = step(0, s) * step(s, TURNS); float gone = r.r * in0, gold = r.g * in0;
                float3 q = i.os; float dim = Noise3(q * 15); half3 skin = lerp(_Skin.rgb, _Skin2.rgb, saturate(Noise3(q * 1.7 + 3) * 1.3 - .25)); float3 bump = 0; half gloss = .62;
                if (_Look < .5) { skin *= .84 + .24 * dim; bump = (float3(Noise3(q * 17 + 9), Noise3(q * 17 + 27), Noise3(q * 17 + 51)) - .5) * .30; gloss = .55; }
                else if (_Look < 1.5) { float st = Noise3(float3(f * 60, u * 2.5, 1)); skin = lerp(_Skin.rgb, _Skin2.rgb, smoothstep(.55, .95, st + .35 * (u < .3 ? 1 - u * 3 : 0))); skin = lerp(skin, half3(1, .8, .5), smoothstep(.80, .84, Noise3(q * 13)) * .6); gloss = .92; }
                else if (_Look < 2.5) { skin = lerp(_Skin.rgb, _Skin2.rgb, smoothstep(.35, .9, Noise3(q * 2.2)) * .6); gloss = .93; }
                else if (_Look < 3.5) { skin = lerp(_Skin.rgb, _Skin2.rgb, smoothstep(.25, .75, u + .35 * (Noise3(q * 1.6) - .5))); gloss = .75; }
                else if (_Look < 4.5) { float2 g = float2(f * 9 + .5 * floor(u * 6.5), frac(u * 6.5)); float tip2 = 1 - abs(frac(g.x) - .5) * 2; skin = lerp(_Skin.rgb, _Skin2.rgb, smoothstep(.55, .9, tip2 * g.y * 1.25)); gloss = .5; }
                else { skin = lerp(_Skin.rgb * .72, _Skin2.rgb, pow(abs(sin(f * 6.28318 * 5)), .6)); gloss = .5; }
                if (gold > .5) { float gl = smoothstep(.55, .75, abs(frac(f * 14 + u * 9 - _Time.y * .9) - .5) * 2); skin = lerp(half3(.86, .36, .01), half3(1, .80, .16), gl); gloss = .98; }
                // wet flesh in the cut, with a rim where the skin was thick
                float cut = smoothstep(.42, .60, gone); float rim = smoothstep(.40, .49, abs(off)); half3 wet = _Flesh.rgb * (.86 + .22 * Noise3(float3(f * 40, u * 26, 2))); wet = lerp(wet, half3(1, .95, .80), rim * .75);
                half3 a = lerp(skin, wet, cut); float3 nn = normalize(n + bump * (1 - cut) + float3(0, off * .5, 0) * cut + (Noise3(q * 6) - .5) * .12 * cut); half3 c = SapLight(a, nn, i.ws, lerp(gloss, .93, cut), 1 - .25 * rim * cut, sh, .8); c += a * cut * .10; if (gold > .5 && cut < .5) c += skin * .55; return half4(SapFog(c, i.ws), 1);
            }
            ENDHLSL
        }
        Pass
        {
            Tags { "LightMode" = "ShadowCaster" } ColorMask 0 Cull Off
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
