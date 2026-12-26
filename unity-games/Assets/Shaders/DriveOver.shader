// A blueprint: lines of a steady width on the screen, drawn by a hand that is never quite still, and flat paper faces that hide what lies behind them.
// Vertex colour: r 0 a line, 1 a face; g which side of the line, b which end. Normal: from this end to the other. uv: colour, width in HUD pixels, place on the way (-9999: the instance says how far it is drawn), length for dashes.
Shader "Sap/DriveOver"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    float4 _DoP; // real time, screen width / height, place on the way that is drawn already, 0
    float4 _DoC; // where the truck is; w: how heavy it presses
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry+300" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } ZWrite On Cull Off Blend SrcAlpha OneMinusSrcAlpha, One OneMinusSrcAlpha
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            struct A { float3 pos : POSITION; float3 n : NORMAL; float4 c : COLOR; float4 uv : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; half4 tint : TEXCOORD1; float3 l : TEXCOORD2; nointerpolation float2 id : TEXCOORD3; };
            float3 Shaky(float3 w, float much) { float3 k = floor(w * 7 + .5) + floor(_DoP.x * 5) * 3.7; return w + (float3(Hash31(k), Hash31(k + 17.3), Hash31(k + 41.9)) - .5) * much; }
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint), f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float pr = i.uv.z > -9000 ? saturate((_DoP.z - i.uv.z) / 3) : f.x; bool face = i.c.r > .5;
                o.tint = half4(Lin(t.rgb), t.a); o.id = float2(i.uv.x, face ? 1 : 0); float3 a = TransformObjectToWorld(i.pos), b = TransformObjectToWorld(i.pos + i.n); o.l = float3(i.c.b * i.uv.w, i.c.g * 2 - 1, i.uv.w);
                if (face) { o.ws = a; o.cs = TransformWorldToHClip(a); if (pr < .75) o.cs = float4(2, 2, 2, 1); return o; }
                if (i.c.b > .5) a = lerp(b, a, pr); a = Shaky(a, .05); b = Shaky(b, .05); o.ws = a; a += normalize(_WorldSpaceCameraPos - a) * .07; float4 ca = TransformWorldToHClip(a), cb = TransformWorldToHClip(b); float2 asp = float2(_DoP.y, 1), d = (cb.xy / cb.w - ca.xy / ca.w) * asp; d /= max(length(d), 1e-5); if (i.c.b > .5) d = -d;
                float wide = (i.uv.y + 412 / _ScreenParams.x) * (_DoP.y / 412) * (i.c.b > .5 ? .8 : 1.1), side = i.c.g * 2 - 1, past = (i.c.b > .5 ? 1 : -1) * 1.2 * _DoP.y / 412 * 2; ca.xy += (float2(-d.y, d.x) * side * wide + d * past) / asp * ca.w; o.cs = pr <= .01 ? float4(2, 2, 2, 1) : ca; return o;
            }
            half3 C(float r, float g, float b) { return Lin(half3(r, g, b)); }
            float Grid(float2 p, float w) { float2 q = abs(frac(p - .5) - .5) / max(fwidth(p), 1e-4); return saturate(w - min(q.x, q.y)); }
            half4 frag(V i) : SV_Target
            {
                int k = (int)(i.id.x + .5); half3 paper = C(.075, .245, .56), c = paper;
                if (i.id.y < .5)
                {
                    if (i.l.z > 0) clip(.55 - frac(i.l.x / .34)); c = k == 1 ? C(1, .85, .30) : k == 2 ? i.tint.rgb : k == 3 ? C(.40, .62, .92) : k == 4 ? C(.045, .13, .34) : k == 5 ? C(1, .37, .34) : k == 7 ? C(.24, .44, .78) : C(.94, .97, 1);
                    if (k == 6) { float near = saturate(1.35 - length(i.ws.xz - _DoC.xz) / 1.7) * _DoC.w; c = lerp(c, C(1, .80, .22), near); }
                    // a soft edge of one pixel, whatever the screen
                    float w = max(fwidth(i.l.y), 1e-3), al = saturate((1 - abs(i.l.y)) / w * .9 + .1); clip(al - .12); c *= .9 + .16 * Noise3(i.ws * 9); return half4(c, al);
                }
                if (k == 8)
                {
                    // the sheet itself: fine squares, every fifth line stronger, a soft fold, fibres
                    float2 p = i.ws.xz; c *= .86 + .22 * Noise3(float3(p * .11, 1)); c += C(.20, .42, .78) * (Grid(p, 1) * .16 + Grid(p / 5, 1.3) * .30); float2 q = abs(frac(p / 26 + .3) - .5) * 26; c *= 1 + .10 * exp(-q.x * q.x * 5) - .10 * exp(-(q.x - .5) * (q.x - .5) * 6) + .08 * exp(-q.y * q.y * 5); c *= .97 + .06 * Hash21(floor(p * 14)); return half4(c, 1);
                }
                float h = abs(frac((i.ws.x + i.ws.z) * 1.9 + i.ws.y * 1.2) - .5), px = fwidth((i.ws.x + i.ws.z) * 1.9 + i.ws.y * 1.2) + .001;
                if (k == 0) c = C(.12, .33, .68); else if (k == 1) c = lerp(C(.07, .22, .52), C(.30, .52, .86), saturate((h - .42) / px + .5) * .8); else if (k == 2) c = C(.95, .97, 1); else if (k == 9) c = lerp(C(.76, .84, .95), C(.45, .57, .78), saturate((h - .38) / px + .5)); else if (k == 3) c = C(1, .82, .22); else if (k == 4) c = i.tint.rgb; else if (k == 6) c = lerp(paper * .72, paper * .45, saturate((h - .3) / px + .5)); else if (k == 7) c = C(.045, .13, .34);
                else if (k == 5) { clip(h - .32); c = i.tint.rgb; } return half4(c, 1);
            }
            ENDHLSL
        }
    }
}
