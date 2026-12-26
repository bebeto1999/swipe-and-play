// The whole sky behind the road, laid out in the glass's own pixels: sun or moon, stars, distant hills of cloud, and a sea of clouds that rolls towards the player.
Shader "Sap/Bopalong"
{
    Properties { _Top("Top", Color) = (0,0,1,1) _Mid("Mid", Color) = (1,1,1,1) _Low("Low", Color) = (0,0,1,1) _Sun("Sun", Color) = (1,1,1,1) _Puff("Puff", Color) = (1,1,1,1) _Show("Show", Vector) = (0,0,0,0) _Beat("Beat", Vector) = (0,0,0,0) }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    half4 _Top, _Mid, _Low, _Sun, _Puff; float4 _Show, _Beat; // night, the sun's place, time, how far the road has come; the beat, the crowd's warmth, a flash
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent-100" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } ZWrite Off Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options nolightprobe nolightmap
            struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 cs : SV_POSITION; float2 q : TEXCOORD1; nointerpolation float4 f : TEXCOORD3; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.cs = TransformWorldToHClip(TransformObjectToWorld(i.pos)); o.q = i.pos.xy; o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); return o; }
            float Vn(float2 p) { float2 i = floor(p), f = frac(p); f = f * f * (3 - 2 * f); return lerp(lerp(Hash21(i), Hash21(i + float2(1, 0)), f.x), lerp(Hash21(i + float2(0, 1)), Hash21(i + 1), f.x), f.y); }
            // a row of round puffs: how far under its edge a point lies, in pixels
            float Row(float x, float y, float s, float seed) { float d = 1e5; float gx = x / s; for (int k = -1; k <= 1; k++) { float id = floor(gx) + k, r = Hash21(float2(id, seed)); float2 c = float2((id + .5 + (r - .5) * .5) * s, s * (.10 + .35 * r)); d = min(d, length(float2(x, y) - c) - s * (.60 + .20 * r)); } return min(d, s * .22 - y); }
            half4 frag(V i) : SV_Target
            {
                float H = i.f.y; float2 p = float2(i.q.x * 412 * i.f.z, (.5 - i.q.y) * H); float hor = H * .30, v = p.y / hor; half3 top = _Top.rgb, mid = _Mid.rgb, low = _Low.rgb;
                half3 c = p.y < hor ? lerp(top, mid, saturate(v) * saturate(v)) : lerp(mid, low, saturate((p.y - hor) / (H * .5)));
                float2 sp = float2(_Show.y * 150, H * .17); float sd = length(p - sp); c += _Sun.rgb * (exp(-sd / 60) * .55 + exp(-sd / 170) * .25) * (1 - .5 * _Show.x);
                float an = atan2(p.y - sp.y, p.x - sp.x); c += _Sun.rgb * pow(saturate(sin(an * 9 + _Show.z * .15) * .5 + .5), 3) * exp(-sd / 210) * (.10 + .30 * _Beat.x);
                if (p.y < hor + 40) { float2 st = p / 17; float2 cell = floor(st), u = frac(st) - .5; float r = Hash21(cell); c += _Show.x * step(.72, r) * saturate(1 - length(u - (r - .86)) * 9) * (.5 + .5 * sin(_Show.z * 2 + r * 60)) * 1.4; float au = Vn(float2(p.x * .012 + _Show.z * .05, _Show.z * .06)) * 60 + H * .10; c += lerp(half3(.1, .9, .6), half3(.6, .2, 1), saturate(v)) * _Show.x * exp(-abs(p.y - au) / 26) * .22; }
                c = lerp(c, _Sun.rgb * 1.25, saturate(26 + 3 * _Beat.x - sd)); 
                // far cloud hills on the horizon, two rows, hardly moving
                float far = Row(p.x + _Show.w * 3, p.y - hor + 16, 46, 3); c = lerp(c, lerp(mid, _Puff.rgb, .35), saturate(.5 - far)); float f2 = Row(p.x - 20 + _Show.w * 6, p.y - hor - 4, 62, 5); c = lerp(c, lerp(lerp(low, mid, .4), _Puff.rgb, .45) * (1 + .12 * saturate(1 - abs(f2) / 7)), saturate(.5 - f2));
                // the sea of clouds under the road: rows that come nearer and grow
                for (int k = 0; k < 6; k++) { float n = frac(k / 6.0 + _Show.w * .16), id = floor(k / 6.0 + _Show.w * .16) * 6 + k, s = 1 / (1.12 - n), y = hor + 26 + (s - .89) * H * .105; float d = Row(p.x / s + id * 37, (p.y - y) / s, 74, id) * s; if (d > 1) continue; half3 q = lerp(lerp(low, mid, .25), _Puff.rgb, saturate(.18 + .30 * (1 - n) + .60 * saturate(1 + d / (22 * s)))); float a = saturate(.5 - d) * saturate(n * 5) * saturate((1 - n) * 4) * .80 * saturate(1.1 + d / (90 * s)); c = lerp(c, q, a); }
                c += (_Beat.z * .22) * _Sun.rgb; c *= 1 - .16 * saturate(length(float2(p.x / 300, (p.y - H * .5) / H * 1.1)) - .35);
                return half4(Safe(Lin((half3)c)), 1);
            }
            ENDHLSL
        }
    }
}
