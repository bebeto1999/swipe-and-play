// A paper sky with paint drops, and the patchwork body: every pixel measures how far it is from cells of another colour, which gives rounded jelly patches that
// flow together. _Fx.x says which (0 sky, 1 body).
Shader "Sap/ColourMatch"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    TEXTURE2D(_Cells); float4 _Body, _Wave, _From; float _Clock; half4 _J0, _J1, _J2, _J3, _J4;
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
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.ws = TransformObjectToWorld(i.pos); o.cs = TransformWorldToHClip(o.ws); o.q = i.pos.xy; o.t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); return o; }
            half3 C(float3 c) { return Lin((half3)c); }
            half3 J(int k) { half3 c = k <= 1 ? _J0.rgb : k == 2 ? _J1.rgb : k == 3 ? _J2.rgb : k == 4 ? _J3.rgb : _J4.rgb; return c; }
            float3 Cell(int2 n) { return round(LOAD_TEXTURE2D(_Cells, clamp(n + 2, 0, 11)).rgb * 255); }
            // the sign of each colour, for eyes that cannot tell them apart: dot, star, leaf, wave, triangle
            float Sign(int k, float2 u)
            {
                if (k <= 1) return length(u) - .13;
                if (k == 2) { float a = atan2(u.y, u.x); return length(u) - (.13 + .055 * cos(a * 5 - 1.57)); }
                if (k == 3) { u = float2(u.x + u.y, u.y - u.x) * .7071; u.x = abs(u.x); return length(u + float2(.10, 0)) - .20; }
                if (k == 4) return abs(u.y - .07 * sin(u.x * 14)) + max(0, abs(u.x) - .17) * 3 - .045;
                return max(abs(u.x) * .866 + u.y * .5, -u.y) - .085;
            }
            half4 frag(V i) : SV_Target
            {
                if (i.f.x < .5)
                {
                    float2 p = i.q * 30; half3 c = lerp(C(float3(1, .90, .80)), C(float3(.70, .86, 1)), smoothstep(-7, 6, p.y)); c = lerp(c, Lin(i.t.rgb), .10);
                    float2 r = p; float a = atan2(r.y + 2, r.x), s = smoothstep(-.02, .02, sin(a * 9 + _Clock * .12)); c += .035 * s;
                    for (int k = 0; k < 7; k++) { float2 o = float2(sin(k * 2.4) * 3.1 + .3 * sin(_Clock * .3 + k), -6.2 + frac(k * .381 + _Clock * .012) * 13); float2 d = p - o; float n = atan2(d.y, d.x), R = .75 + .35 * frac(k * .73) + .12 * sin(n * 5 + k) + .07 * sin(n * 8 + k * 3); half3 j = J(1 + (k + (int)_Body.z) % 5); c = lerp(c, lerp(c, j, .30), smoothstep(.02, -.02, length(d) - R)); }
                    float low = smoothstep(-4.2, -7.5, p.y); c = lerp(c, C(float3(.98, .78, .62)), low * .6); return half4(Safe(c), 1);
                }
                if (i.f.x > 1.5) { float2 e = i.q * .62; float se = Sign((int)(i.f.y + .5), e), pe = fwidth(e.y) + 1e-4; half ina = saturate(-se / pe + .5), outa = saturate((.055 - se) / pe + .5); return half4(lerp(C(float3(.17, .09, .28)), half3(1, 1, 1), ina), outa); } // the wish as a sign on the ears
                float2 q = i.q * (_Body.xy + 2) + _Body.xy * .5, dv = q - _Wave.xy; float r = length(dv), an = atan2(dv.y, dv.x), px = fwidth(q.y) + 1e-4;
                q += dv / max(r, .05) * _Wave.w * sin((r - _Wave.z) * 4) * exp(-abs(r - _Wave.z) * 1.3) * .09; q += .012 * float2(sin(q.y * 2.3 + _Clock * 2.6), sin(q.x * 2.1 + _Clock * 2.1));
                float edge = r - _Wave.z + .16 * sin(an * 7 + _Wave.z * 3) + .08 * sin(an * 13); bool now = edge < 0; int2 n0 = (int2)floor(q); float3 me = Cell(n0); int own = now ? me.y : me.x;
                if (own == 0)
                {
                    float d = 9, sh = 9; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { int2 n = n0 + int2(x, y); if (Cell(n).x > .5) d = min(d, length(max(abs(q - n - .5) - .5, 0))); }
                    float2 q2 = q + float2(-.16, .26); int2 n2 = (int2)floor(q2); for (int y2 = -1; y2 <= 1; y2++) for (int x2 = -1; x2 <= 1; x2++) { int2 n = n2 + int2(x2, y2); if (Cell(n).x > .5) sh = min(sh, length(max(abs(q2 - n - .5) - .5, 0))); }
                    float o = saturate((.085 - d) / px + .5); return half4(C(float3(.17, .09, .28)), max(o, .30 * smoothstep(.34, 0, sh)));
                }
                float sum = 0; float2 g = 0; for (int yy = -1; yy <= 1; yy++) for (int xx = -1; xx <= 1; xx++) { int2 n = n0 + int2(xx, yy); float3 o = Cell(n); if ((now ? o.y : o.x) == own) continue; float2 e = q - n - .5, a = max(abs(e) - .5, 0) * sign(e); float d = max(length(a), 1e-3), w = exp(-d * 15); sum += w; g += w * a / d; }
                float h = sum > 1e-6 ? -log(sum) / 15 : 1; g = sum > 1e-6 ? g / sum : 0; half3 base = J(own); float inside = h - .035; half3 dark = lerp(C(float3(.17, .09, .28)), base * .35, .35);
                float x1 = 1 - saturate(inside / .36); half3 nn = normalize(half3(-g * x1 * 1.25, -(1.05 - x1 * .75)));
                float2 u = frac(q) - .5; half3 c = lerp(base, saturate(base * 1.25 + .16), saturate(-Sign(own, u) / px + .5) * .62);
                if (me.z > .5 && me.z < 1.5) c = lerp(c, saturate(c * 1.25 + .12), .55 + .45 * sin(_Clock * 11)); if (me.z > 1.5) c = lerp(c, _From.rgb, .85 * smoothstep(-.1, .1, sin((q.x + q.y) * 9 - _Clock * 9)));
                half3 lit = SapLight(c * .60, nn, i.ws, .86, 1 - .35 * x1, 1, .22); lit += base * .06 + C(float3(1, 1, 1)) * pow(saturate(dot(nn, normalize(half3(-.42, .62, -.72)))), 60) * .75;
                float band = exp(-abs(edge) * 6) * saturate(_Wave.w * 1.6); lit = lerp(lit, half3(1.25, 1.2, 1.15), band * .75 * step(.5, abs(me.x - me.y)));
                return half4(Safe(lerp(dark, lit, saturate(inside / px + .5))), 1);
            }
            ENDHLSL
        }
    }
}
