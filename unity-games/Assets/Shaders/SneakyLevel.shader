// The cloth and card of a toy theatre: _Fx.x says which (0 the wall of the house, 1 the painted backdrop, 2 a curtain, 3 the scalloped top).
// _Fx.y: the act for the backdrop, the number of folds for cloth. _Fx.z: how far a curtain is gathered. _SlSpot: the light of a dark room (place, size, how dark).
Shader "Sap/SneakyLevel"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    float4 _SlSpot; float _SlTime;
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
            float Hill(float x, float s) { return sin(x * .7 + s) * .5 + sin(x * 1.7 + s * 2.3) * .22; }
            half3 Card(float2 p, int act)
            {
                half3 c; float y = p.y, grain = Noise3(float3(p * 7, 2)) * .06 - .03;
                if (act == 0)
                {
                    c = lerp(C(1, .95, .80), C(.60, .85, .95), smoothstep(1, 10, y)); float2 s = p - float2(2.1, 9.4); float a = atan2(s.y, s.x), r = length(s); c = lerp(c, C(1, .86, .45), smoothstep(.03, 0, r - .75 - .12 * step(0, sin(a * 12 + _SlTime * .3))));
                    for (int k = 0; k < 3; k++) { float h = 6.0 - k * 2.3 + Hill(p.x * (1 - k * .15), k * 2.1); half3 g = lerp(C(.70, .88, .74), C(.52, .78, .60), k * .5); c = lerp(c, g, smoothstep(.02, -.02, y - h)); c = lerp(c, C(.95, 1, .92), .7 * smoothstep(.05, .02, abs(y - h + .08))); }
                }
                else if (act == 1)
                {
                    c = lerp(C(.99, .80, .70), C(.62, .62, .90), smoothstep(3, 11, y)); float2 s = p - float2(-1.9, 9.6); float moon = max(length(s) - .8, .72 - length(s - float2(.38, .15))); c = lerp(c, C(1, .97, .82), smoothstep(.03, 0, moon));
                    for (int k = 0; k < 4; k++) { float h = 6.4 - k * 1.9, x = p.x + (k % 2 ? 1 : -1) * _SlTime * .22 + k * .4; float w = h + .28 * abs(sin(x * 1.9)); half3 g = lerp(C(.62, .82, .93), C(.36, .62, .82), k / 3.0); c = lerp(c, g, smoothstep(.02, -.02, y - w)); c = lerp(c, C(1, 1, 1), .6 * smoothstep(.06, .03, abs(y - w + .10))); }
                }
                else if (act == 2)
                {
                    c = lerp(C(.86, .70, .92), C(.50, .46, .82), smoothstep(2, 11, y)); float2 g = floor(p * 1.1), f = frac(p * 1.1) - .5; float r = Hash21(g + 3), tw = .6 + .4 * sin(_SlTime * 2 + r * 40); if (y > 5) { float a = atan2(f.y, f.x); c = lerp(c, C(1, .95, .70), tw * step(.62, r) * smoothstep(.02, 0, length(f) - .06 - .035 * cos(a * 5))); }
                    float x = p.x; float t = 3.2 + step(abs(x + 2.6), .9) * 4.6 + step(abs(x - 2.4), .75) * 3.2 + step(abs(x), 1.5) * 1.6; float cren = .28 * step(.5, frac(x * 1.8)); c = lerp(c, C(.66, .58, .86), smoothstep(.02, -.02, y - t - cren)); float2 wq = float2(frac(x * .9 + .5) - .5, frac(y * .55) - .5); float win = max(abs(wq.x) - .10, abs(wq.y) - .16); if (y < t - .7 && y > .6) c = lerp(c, C(1, .88, .55), smoothstep(.02, 0, win) * step(.55, Hash21(floor(float2(x * .9 + .5, y * .55)))));
                }
                else { float2 o = p - float2(0, 13.5); float a = atan2(o.x, -o.y); float s = step(0, sin(a * 26)); c = lerp(C(1, .93, .82), C(.98, .72, .66), s * .85); c = lerp(c, C(.99, .85, .55), smoothstep(4.5, 0, y) * .5); float b = frac(p.x * .55) - .5; c = lerp(c, C(.45, .72, .86), smoothstep(.02, -.02, y - 11.4 + .9 * (1 - abs(b) * 2)) * step(10.2, y) * 0); }
                return c * (1 + grain);
            }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.ws.xy; int m = (int)(i.f.x + .5); half3 c; half a = 1; float lit = 1 - _SlSpot.w * (m == 0 ? .5 : 1) * (1 - .92 * smoothstep(_SlSpot.z, _SlSpot.z * .72, length(p - _SlSpot.xy)));
                if (m == 0) { float2 g = float2(p.x + step(.5, frac(p.y * .5)) * .6, p.y) / float2(1.2, 1); float2 f = abs(frac(g) - .5); float d = f.x + f.y; c = lerp(C(.36, .12, .26), C(.44, .16, .30), smoothstep(.02, 0, d - .26)); c = lerp(c, C(.80, .55, .30), .35 * smoothstep(.02, .005, abs(d - .30))); c *= .55 + .45 * smoothstep(-6, 4, p.y); }
                else if (m == 1) { c = Card(p, (int)(i.f.y + .5)); c *= .86 + .14 * smoothstep(0, 1.2, 4.7 - abs(p.x)); }
                else
                {
                    float u = i.q.x, v = i.q.y, k = i.f.y; if (m == 3) { float lobe = abs(frac(u * k) - .5) * 2; float edge = .30 * (1 - sqrt(max(0, 1 - lobe * lobe))); if (v < edge) discard; float r = v - edge; float s = .72 + .28 * cos((frac(u * k) - .5) * 9) ; c = i.t.rgb * s; c = lerp(c, C(1, .80, .32), smoothstep(.09, .07, r)); c *= .8 + .2 * v; }
                    else { float sway = .25 * sin(_SlTime * 1.3 + v * 3) * i.f.z; float s = sin((u * k + sway) * 6.2832), s2 = sin((u * k * 2.3 + sway + 1) * 6.2832); c = i.t.rgb * (.70 + .26 * s + .08 * s2); c += .10 * pow(saturate(s), 6); float hem = v * i.f.w; c = lerp(c, C(1, .80, .32) * (.75 + .25 * s), smoothstep(.36, .33, abs(hem - .45) + .15)); }
                }
                return half4(Safe(c * lit), a);
            }
            ENDHLSL
        }
    }
}
