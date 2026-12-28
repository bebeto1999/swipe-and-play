// A plant in the morning sun, seen from very near. Light falls through the leaves from behind, the garden is only discs of light, and the drop holds it all upside down.
// _Fx.z: 0 a leaf, 1 a red leaf, 2 the stem, 3 water, 4 a petal, 5 the flower's heart. x: a leaf's place on the plant (its own shade), or how golden the water glows; y: how wet the leaf is, w: how much it has faded.
Shader "Sap/HelixFall"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    float4 _HfTop, _HfMid, _HfLow, _HfSun, _HfDir, _HfBall, _HfNow; /* ball: where it is and how big; now: seconds, how far the garden has gone by, camera height, 0 */
    float3 Garden(float2 p)
    {
        float t = saturate(p.y * 1.25 + .5); float3 c = lerp(_HfLow.rgb, _HfMid.rgb, smoothstep(0, .55, t)); c = lerp(c, _HfTop.rgb, smoothstep(.5, 1, t)); c += _HfSun.rgb * .20 * exp(-dot(p - float2(.16, .34), p - float2(.16, .34)) * 14);
        for (float k = 0; k < 3; k++) { float z = 5 + 3.2 * k; float2 q = p * z + float2(k * 3.7, _HfNow.y * (.10 + .05 * k) + k * 1.3), g = floor(q), f = frac(q) - .5; float h = Hash21(g + k * 17 + 2), r = .20 + .22 * Hash21(g + 5 + k); f -= (float2(Hash21(g + 9), Hash21(g + 13)) - .5) * (1 - 2 * r); float d = length(f); float a = smoothstep(r, r - .05, d) * (.55 + .45 * smoothstep(r - .12, r - .02, d)) * step(.42, h); float3 b = lerp(_HfTop.rgb, _HfSun.rgb, .35 + .5 * Hash21(g + 21)); c += b * a * (.06 + .16 * saturate(t + .1)) * (.6 + .4 * sin(_HfNow.x * .7 + h * 40)); }
        return c;
    }
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Off ZWrite On ZTest LEqual
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options forcemaxcount:125 nolightprobe nolightmap
            #pragma multi_compile_local_fragment _ GARDEN
            struct A { float3 pos : POSITION; float3 n : NORMAL; float2 uv : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 cs : SV_POSITION; float3 w : TEXCOORD0; float3 n : TEXCOORD1; float2 uv : TEXCOORD2; float3 t : TEXCOORD3; float4 f : TEXCOORD4; float3 p : TEXCOORD5; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.t = Lin(UNITY_ACCESS_INSTANCED_PROP(P, _Tint).rgb); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); o.w = TransformObjectToWorld(i.pos); o.cs = TransformWorldToHClip(o.w); o.n = NormalWS(i.n); o.uv = i.uv; o.p = i.pos; return o; }
        #if defined(GARDEN)
            half4 frag(V i) : SV_Target { /* by the direction one looks in, not by the picture's rows: the web counts those from the other end */ float3 d = i.w - _WorldSpaceCameraPos; float2 s = float2(dot(d, UNITY_MATRIX_V[0].xyz), dot(d, UNITY_MATRIX_V[1].xyz)) / max(.01, -dot(d, UNITY_MATRIX_V[2].xyz)) * abs(UNITY_MATRIX_P[1][1]) * .5; return half4(Safe(Garden(s)), 1); }
        #else
            half4 frag(V i, float face : VFACE) : SV_Target
            {
                float3 v = normalize(_WorldSpaceCameraPos - i.w), N = normalize(i.n), L = _HfDir.xyz; float k = i.f.z; float3 c;
                if (k > 2.5 && k < 3.5)
                {
                    float ndv = saturate(dot(N, v)); float3 vx = normalize(cross(float3(0, 1, 0), v)), vy = cross(v, vx); float2 s = float2(dot(N, vx), dot(N, vy)); float edge = 1 - ndv; c = Garden(-s * (.55 + .30 * edge)) * float3(1.02, 1.08, 1.12) * 1.15; c = lerp(c, _HfLow.rgb * .55, smoothstep(.62, .98, edge) * .75); c += _HfTop.rgb * smoothstep(.25, .9, -s.y) * (1 - edge) * .55 + _HfSun.rgb * smoothstep(.55, 0, length(s + float2(.30, .45))) * .35; float3 hv = normalize(L + v); float sp = saturate(dot(N, hv)); c += _HfSun.rgb * (pow(sp, 260) * 6 + pow(saturate(dot(N, normalize(float3(-.45, .75, -.6)))), 90) * 1.4); c += Garden(s * .8 + .3) * pow(edge, 4) * .7;
                    float g = i.f.x; c = lerp(c, c * float3(1.25, .95, .45) + float3(1.1, .62, .12) * (.35 + .9 * edge), g); return half4(Safe(c), 1);
                }
                N *= dot(N, v) < 0 ? -1 : 1; float2 u = i.uv; float3 a = i.t.rgb; float ndl = dot(N, L), thick = 1;
                if (k < 1.5)
                {
                    float au = abs(u.x); float mid = smoothstep(.10, .03, au * (1.2 - .5 * u.y)), side = abs(frac(u.y * 7 - au * 1.7) - .5) * 2; side = smoothstep(.22, .05, side) * smoothstep(1.0, .75, au); float n = Noise3(float3(i.p.xz * 5, i.f.x * 31)); a *= .84 + .32 * n; a = lerp(a, a * 1.5 + .05, max(mid, side * .45)); a = lerp(a, a * .72, smoothstep(.80, 1, au)); thick = 1 - .5 * max(mid, side * .5);
                    if (k > .5) { a = lerp(a, float3(.98, .55, .42), smoothstep(.80, 1, max(au, u.y)) * .55); a += float3(.42, .0, .02) * (.10 + .08 * sin(_HfNow.x * 6)); }
                }
                else if (k < 2.5) { float st = Noise3(float3(atan2(i.p.z, i.p.x) * 5, i.w.y * .25, 3)); a *= .72 + .5 * st; }
                else if (k < 4.5) { float au = abs(u.x); a = lerp(a, 1, smoothstep(.35, 1, u.y) * .30); a = lerp(a, a * float3(.86, .35, .55), smoothstep(.3, .0, u.y)); a *= .93 + .07 * sin(au * 22); }
                float3 amb = lerp(_HfLow.rgb, _HfTop.rgb, N.y * .5 + .5) * .75 + .06; c = a * (amb + _HfSun.rgb * saturate(ndl) * .82); c += a * (a + .10) * _HfSun.rgb * saturate(-ndl * .9 + .35) * thick * 1.15; float ndv = saturate(dot(N, v)); c += _HfTop.rgb * pow(1 - ndv, 3) * .22;
                float3 hv = normalize(L + v); float dew = k < 1.5 ? smoothstep(.84, .90, Noise3(float3(i.p.xz * 15 + i.f.x * 50, 1))) : 0; c += _HfSun.rgb * pow(saturate(dot(N, hv)), 40) * (.25 + .9 * dew);
                /* where the drop will land: a shadow with a bright heart, as water throws it */
                float dy = _HfBall.y - i.w.y; if (dy > 0 && N.y > .5 && k < 1.5) { float d = length(i.w.xz - _HfBall.xz) / (_HfBall.w * (1 + dy * .16)); float f = saturate(1.1 - dy * .13); c *= 1 - .50 * f * smoothstep(1.25, .85, d); c += (a + .25) * _HfSun.rgb * f * smoothstep(.55, .0, d) * .8; }
                float deep = saturate((_HfNow.z - i.w.y - 6.0) / 8.0); c = lerp(c, lerp(_HfLow.rgb, _HfMid.rgb, .5), deep * .80); c = lerp(c, _HfMid.rgb, i.f.w); return half4(Safe(c), 1);
            }
        #endif
            ENDHLSL
        }
    }
}
