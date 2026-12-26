// The ground, the stands and the boards of the stadium. _Fx.x says which (0 ground, 1 stands, 2 boards along the field). _GiLines: line of the play, yellow line, length of the field, how loud the crowd is.
// _Fx.yz: size of the sheet, so that a seat is a seat everywhere; _Fx.w a seed.
Shader "Sap/Gridiron"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    float4 _GiLines; float _GiTime;
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent-100" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Blend SrcAlpha OneMinusSrcAlpha ZWrite Off Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options nolightprobe nolightmap
            struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float2 q : TEXCOORD1; nointerpolation half4 t : TEXCOORD2; nointerpolation float4 f : TEXCOORD3; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.ws = TransformObjectToWorld(i.pos); o.cs = TransformWorldToHClip(o.ws); o.q = i.pos.xy + .5; o.t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); return o; }
            half3 C(float r, float g, float b) { return Lin(half3(r, g, b)); }
            float Band(float d, float w, float px) { return saturate((w - abs(d)) / px + .5); }
            half4 frag(V i) : SV_Target
            {
                int m = (int)(i.f.x + .5); half3 c;
                if (m == 0)
                {
                    float2 p = i.ws.xz; float px = fwidth(p.x) + 1e-4, pz = fwidth(p.y) + 1e-4, len = _GiLines.z; float mow = smoothstep(-.02, .02, sin(p.y * 3.14159 / 5)); c = lerp(C(.36, .74, .38), C(.44, .82, .44), mow); c *= .95 + .10 * Noise3(float3(p * 2.2, 1));
                    float inside = step(abs(p.x), 9.8), zone = step(len, p.y) * step(p.y, len + 8) * inside; if (zone > 0) { float ch = frac((p.y - abs(p.x) * .6) * .32); c = lerp(C(1, .50, .20), C(1, .62, .30), step(.5, ch)); }
                    half3 w = C(1, .99, .94); float field = step(-12, p.y) * step(p.y, len + 8.2) * step(abs(p.x), 10.1); float five = abs(frac(p.y / 5 + .5) - .5) * 5, l = Band(five, .075, pz) * step(p.y, len - .5) * step(-9, p.y); float hash = Band(abs(frac(p.y + .5) - .5), .05, pz) * step(min(abs(abs(p.x) - 9.2), abs(abs(p.x) - 3)), .35) * step(p.y, len); 
                    c = lerp(c, w, max(l, hash) * .85 * inside); c = lerp(c, w, max(Band(abs(p.x) - 9.95, .16, px), max(Band(p.y - len, .22, pz), Band(p.y - len - 8, .16, pz))) * field);
                    c = lerp(c, C(.35, .62, 1), Band(p.y - _GiLines.x, .14, pz) * inside * .9); float glow = exp(-abs(p.y - _GiLines.y) * 1.6) * inside * step(_GiLines.y, len - .5); c = lerp(c, C(1, .84, .16), max(Band(p.y - _GiLines.y, .20, pz), glow * .35) * inside * step(_GiLines.y, len - .5));
                    if (abs(p.x) > 10.3 || p.y > len + 8.5) c = lerp(C(.86, .46, .36), C(.92, .54, .42), step(.5, frac((p.x + p.y) * .25))) ; half sh = SunShadow(i.ws); c *= lerp(half3(.52, .56, .78), half3(1.06, 1.04, .98), sh); return half4(Safe(c), 1);
                }
                if (m == 1)
                {
                    float2 g = i.q * i.f.yz, id = floor(g), f = frac(g) - .5; float h = Hash21(id + i.f.w), h2 = Hash21(id * 1.7 + 9 + i.f.w), loud = _GiLines.w; float px = max(fwidth(g.x), fwidth(g.y)); half3 step_ = lerp(C(.42, .40, .62), C(.50, .47, .70), step(0, f.y)); c = step_;
                    float bob = (.05 + .17 * loud) * abs(sin(_GiTime * (3 + 5 * loud) + h * 20 + id.x * .35)); float2 b = f - float2(0, -.30 + bob), e = f - float2(0, .12 + bob); half3 shirt = h2 < .42 ? C(1, .50, .20) : h2 < .58 ? C(1, .95, .82) : h2 < .72 ? C(1, .82, .25) : h2 < .86 ? C(.38, .32, .82) : C(.25, .70, .72); half3 skin = lerp(C(.98, .80, .64), C(.52, .33, .24), h);
                    float there = step(.10, h); float soft = clamp(px, .02, .5); c = lerp(c, shirt, there * smoothstep(soft, -soft, length(b / float2(1, 1.1)) - .34)); c = lerp(c, skin, there * smoothstep(soft, -soft, length(e) - .20)); half3 far = lerp(step_, lerp(shirt, skin, .3), .75 * there); c = lerp(c, far, saturate(px * 1.6 - .5)); if (frac(i.q.x * i.f.y / 14) < .05) c = C(.62, .58, .78); c *= .72 + .36 * i.q.y; return half4(Safe(c), 1);
                }
                float2 q = i.q * float2(i.f.y, 1); float k = frac(q.x * .22 + _GiTime * .12); float id2 = floor(q.x * .22 + _GiTime * .12); half3 base = fmod(abs(id2), 3) < 1 ? C(.25, .38, .91) : fmod(abs(id2), 3) < 2 ? C(1, .48, .18) : C(.98, .82, .24); c = base; float2 s = float2((k - .5) / .22, (q.y - .5) * 1.1); float a = atan2(s.y, s.x); float star = length(s) - .26 - .10 * cos(a * 5 - 1.57); c = lerp(c, C(1, .98, .90), smoothstep(.03, -.03, star)); c *= .75 + .3 * q.y; return half4(Safe(c), 1);
            }
            ENDHLSL
        }
    }
}
