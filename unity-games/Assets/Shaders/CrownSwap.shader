// The pastry-shop throne room behind the board, the board itself with its ice, and the little signs above it. _Fx.x says which.
Shader "Sap/CrownSwap"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    float _Ice[56];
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
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float2 q : TEXCOORD1; nointerpolation float2 size : TEXCOORD2; nointerpolation half4 t : TEXCOORD3; nointerpolation float4 f : TEXCOORD4; };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); float4x4 m = GetObjectToWorldMatrix(); o.size = float2(length(m._m00_m10_m20), length(m._m01_m11_m21));
                o.ws = TransformObjectToWorld(i.pos); o.cs = TransformWorldToHClip(o.ws); o.q = i.pos.xy * o.size; o.t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); return o;
            }
            float Rr(float2 p, float2 h, float r) { p = abs(p) - h + r; return min(max(p.x, p.y), 0) + length(max(p, 0)) - r; }
            half3 C(float3 c) { return Lin((half3)c); }
            half3 Room(float2 p)
            {
                // wallpaper in two pinks with small gold drops, a lit middle, curtains to both sides and a swag above
                float s = smoothstep(-.06, .06, sin(p.x * 3.1416)); half3 c = lerp(C(float3(.96, .56, .66)), C(float3(.99, .68, .74)), s);
                float2 g = float2(p.x + .5, p.y); float row = floor(g.y / 1.3); g.x += frac(row * .5) * 2; float2 e = float2(frac(g.x / 2) * 2 - 1, frac(g.y / 1.3) * 1.3 - .65); float d = abs(e.x) * 1.5 + abs(e.y) - .16; c = lerp(c, C(float3(1, .82, .52)), saturate(-d * 30 + .5) * .75);
                float glow = exp(-dot(p * float2(.16, .11), p * float2(.16, .11))); c *= .50 + .72 * glow;
                float w = 3.9 + .5 * sin(p.y * .32 + 1) - .5 * smoothstep(0, -5, p.y), x = abs(p.x); float k = x - w; float fold = sin(x * 7 + sin(p.y * .5) * .8); half3 cur = lerp(C(float3(.55, .06, .22)), C(float3(.93, .20, .38)), fold * .5 + .5); cur = lerp(cur, C(float3(1, .80, .38)), saturate(.5 - abs(k - .09) * 14 + .4));
                float sh = smoothstep(-.8, 0, k); c *= 1 - .4 * sh * step(k, 0); c = lerp(c, cur, saturate(k * 40));
                return c;
            }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.q; float px = max(fwidth(p.y), 1e-4);
                if (i.f.x < .5) return half4(Safe(Room(p)), 1);
                half sh = SunShadow(i.ws);
                if (i.f.x < 1.5)
                {
                    float2 h = i.size * .5; float d = Rr(p, h, .42), e = d + .22; half3 c;
                    float lit = saturate(.5 + dot(normalize(p / h + 1e-4), float2(-.45, .75)) * .5);
                    float bar = 1 - abs(d + .11) / .11; c = lerp(C(float3(.72, .36, .10)), C(float3(1, .84, .42)), saturate(bar * .75 + lit * .4)); float bead = length(float2(frac((abs(d + .11) < .11 ? (abs(p.x) / h.x > abs(p.y) / h.y ? p.y : p.x) : 0) * 2.5) - .5, (d + .11) * 2.5)); c += C(float3(1, .9, .6)) * saturate((.22 - bead) * 14) * .5;
                    float2 g = p + float2(3.5, 4); int2 n = clamp((int2)floor(g), int2(0, 0), int2(6, 7)); float2 u = frac(g) - .5; float inside = saturate(-e / px);
                    half3 b = C(float3(.27, .10, .30)); float chk = (n.x + n.y) & 1; float cd = Rr(u, .47, .14); b = lerp(b, lerp(C(float3(.37, .15, .40)), C(float3(.43, .19, .46)), chk), saturate(-cd / px)); b *= 1 + .25 * saturate(1 + cd * 9) * (u.y < 0 ? 1 : -.8);
                    float ic = _Ice[n.x + n.y * 7]; if (ic > .5) { float q = Rr(u, .47, .10); float2 a = u + n * 3.7; float cr = abs(Noise3(float3(a * 3.1, 2)) - .5); half3 w = lerp(C(float3(.52, .82, 1)), C(float3(.93, .99, 1)), saturate(u.y + .5 + .25 * sin((u.x + u.y) * 9))); w = lerp(w, C(float3(1, 1, 1)), saturate(.5 - cr * 26) * .8); w += saturate(1 + q * 14) * .28; b = lerp(b, w, saturate(-q / px) * .94); }
                    b *= lerp(.45, 1, sh); c = lerp(c * lerp(.7, 1, sh), b, inside); return half4(Safe(c), saturate(-d / px));
                }
                if (i.f.x < 2.5)
                {
                    float2 h = i.size * .5; float d = Rr(p, h, min(h.x, h.y) * .55); half3 c = lerp(C(float3(1, .93, .82)), C(float3(1, .99, .95)), p.y / h.y * .5 + .5); c = lerp(c, lerp(C(float3(.80, .46, .14)), C(float3(1, .84, .42)), p.y / h.y * .5 + .5), saturate((d + .075) / px)); return half4(Safe(c * i.t.rgb), saturate(-d / px));
                }
                if (i.f.x > 3.5) { float2 u = p / i.size; float q = Rr(u, .47, .14); half3 w = lerp(C(float3(.45, .78, 1)), C(float3(.93, .99, 1)), saturate(u.y + .5 + .25 * sin((u.x + u.y) * 9))); w = lerp(w, C(float3(1, 1, 1)), saturate(.5 - abs(Noise3(float3(u * 3.1 + 4, 2)) - .5) * 26)); w = lerp(w, C(float3(.30, .62, .95)), saturate(1 + q * 14)); return half4(Safe(w), saturate(-q / fwidth(u.y))); }
                // a counter of pink marble with a cream edge
                float2 h = i.size * .5; float v = Noise3(float3(p * 1.7, 1)); half3 c = lerp(C(float3(.98, .78, .80)), C(float3(1, .92, .90)), saturate(.5 + (v - .5) * 2)); float drip = .34 + .13 * sin(p.x * 4.2) + .06 * sin(p.x * 9.7 + 1); float y = h.y - p.y; c = lerp(c, C(float3(1, .97, .90)) * (1 - .22 * saturate(1 - (drip - y) * 6)), saturate((drip - y) / px)); c *= lerp(.55, 1, sh); return half4(Safe(c), 1);
            }
            ENDHLSL
        }
    }
}
