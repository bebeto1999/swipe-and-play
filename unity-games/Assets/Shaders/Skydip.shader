// A ball of water: the morning upside down inside it, a bright edge, and a skin that wobbles.
Shader "Sap/Skydip"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent-60" "RenderType" = "Transparent" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } ZWrite Off Blend SrcAlpha OneMinusSrcAlpha
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap
            #include "Sap.hlsl"
            half4 _Up, _Down; float _Now;
            UNITY_INSTANCING_BUFFER_START(P)
                UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
                UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
            UNITY_INSTANCING_BUFFER_END(P)
            struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; float3 o : TEXCOORD2; half3 t : TEXCOORD3; float2 k : TEXCOORD4; };
            // How far the skin stands out here: slow lumps, and rings that run down from the top after a hit (x how strong, w how deep the dent).
            float Skin(float3 p, float4 f)
            {
                float s = f.y * 7; float w = sin(p.x * 3.1 + _Now * 2.1 + s) * sin(p.y * 2.7 - _Now * 1.7 + s) * .018 + sin(p.y * 5 + p.x * 2 + _Now * 3.3 + s) * .008;
                float th = acos(clamp(p.y, -1, 1)); w += f.x * sin(th * 7 - _Now * 15) * exp(-th * .7) * .5 - f.w * exp(-th * th * 7); return w;
            }
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint), f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 p = i.pos;
                float3 a = normalize(cross(p, abs(p.y) < .9 ? float3(0, 1, 0) : float3(1, 0, 0))), b = cross(p, a); float h = Skin(p, f), e = .06; float3 n = p - a * (Skin(normalize(p + a * e), f) - h) / e - b * (Skin(normalize(p + b * e), f) - h) / e;
                o.ws = TransformObjectToWorld(p * (1 + h)); o.n = NormalWS(n); o.cs = TransformWorldToHClip(o.ws); o.o = p; o.t = Lin(t.rgb); o.k = f.zy; return o;
            }
            half4 frag(V i) : SV_Target
            {
                float3 n = normalize(i.n), v = normalize(_WorldSpaceCameraPos - i.ws), l = _MainLightPosition.xyz; half ndv = saturate(dot(n, v));
                float3 r = refract(-v, n, .75); half3 c = lerp(_Up.rgb, _Down.rgb, smoothstep(-.75, .75, n.y * .8 - r.y * .3)); c = c * .20 + i.t * (c * .72 + .12);
                // light that gathers on the far side, and its web
                float3 q = i.o * 2.6 + float3(i.k.y, _Now * .22, 0); half web = 1 - abs(Noise3(q + Noise3(q * 1.7 + _Now * .3) * .9) * 2 - 1); web = pow(web, 7); half far = saturate(dot(n, normalize(l * float3(-1, -1, 1))) * .8 + .35);
                c += (web * .30 + .20 * far * far) * lerp(i.t, 1, .55) * far;
                if (i.k.x > .5) { float a = atan2(i.o.y, i.o.x), d = length(i.o.xy); half s = smoothstep(.62, .95, sin(a * 3 + d * 7 - _Now * 4.4)); c = lerp(c, 1.05, s * .42 * smoothstep(.12, .4, d) * smoothstep(1, .72, d)); }
                half f = pow(1 - ndv, 2.6); c += lerp(i.t, half3(1, .97, .93), .6) * f * .8; half3 h = normalize(l + v); c += _MainLightColor.rgb * (pow(saturate(dot(n, h)), 320) * 2.6 + pow(saturate(dot(n, h)), 34) * .22);
                half2 w = half2(dot(n, UNITY_MATRIX_V[0].xyz) + .42, dot(n, UNITY_MATRIX_V[1].xyz) - .46); half pane = smoothstep(.17, .13, abs(w.x + w.y * .35)) * smoothstep(.13, .09, abs(w.y)); c += pane * .55;
                return half4(Safe(c), saturate(.46 + .12 * smoothstep(.3, -.8, i.o.y) + f * .7 + web * .16 + pane * .4));
            }
            ENDHLSL
        }
    }
}
