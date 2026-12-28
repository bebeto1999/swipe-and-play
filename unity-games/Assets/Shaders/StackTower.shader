// Polished stone over a sea of clouds. A block knows its own size: veins run through the whole stone, the edges are rounded and catch the light, the polish mirrors the sky, gold lies in the joint of a perfect stone.
// _Tint: the stone, a: gold in the joint. _Fx: x, z how far this piece lies from the middle of the stone it was cut from, z: 0 a stone (the part behind the point: how much it glows), 1 the pier below, w: which stone, and behind the point its seed.
Shader "Sap/StackTower"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    float4 _StTop, _StLow, _StSun, _StCloud, _StShade, _StDir, _StCur, _StNow; /* cur: middle x, z, half sizes of the moving stone; now: seconds, its lower side, where the clouds begin to hide the tower, how starry it is */
    float3 Env(float3 d)
    {
        float up = saturate(d.y); float3 c = lerp(_StLow.rgb, _StTop.rgb, smoothstep(0, .75, up)); c = lerp(c, lerp(_StCloud.rgb, _StShade.rgb, .35), smoothstep(.06, -.12, d.y)); float s = saturate(dot(d, _StDir.xyz)); return c + _StSun.rgb * (pow(s, 6) * .25 + pow(s, 48) * .9 + pow(s, 900) * 9);
    }
    float Fbm(float3 p) { return Noise3(p) * .54 + Noise3(p * 2.1 + 7) * .29 + Noise3(p * 4.3 + 3) * .17; }
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Back ZWrite On ZTest LEqual
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options forcemaxcount:125 nolightprobe nolightmap
            #pragma multi_compile_local_fragment _ CLOUDS
            struct A { float3 pos : POSITION; float3 n : NORMAL; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 cs : SV_POSITION; float3 p : TEXCOORD0; float3 h : TEXCOORD1; float3 w : TEXCOORD2; float3 n : TEXCOORD3; float3 ax : TEXCOORD4; float3 ay : TEXCOORD5; float4 t : TEXCOORD6; float4 f : TEXCOORD7; };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); o.t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.t.rgb = Lin(o.t.rgb); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float4x4 m = GetObjectToWorldMatrix(); float3 s = float3(length(m._m00_m10_m20), length(m._m01_m11_m21), length(m._m02_m12_m22)); o.p = i.pos * s; o.h = s * .5; o.w = TransformObjectToWorld(i.pos); o.cs = TransformWorldToHClip(o.w); o.n = i.n; o.ax = m._m00_m10_m20 / s.x; o.ay = m._m01_m11_m21 / s.y; return o;
            }
        #if defined(CLOUDS)
            half4 frag(V i) : SV_Target
            {
                float3 d = normalize(i.w - _WorldSpaceCameraPos); float T = _StNow.x; float dist = 17 / max(.05, -d.y); float2 q = (_WorldSpaceCameraPos.xz + d.xz * dist) * .085 + float2(T * .012, T * .008); float2 l = normalize(_StDir.xz) * .22;
                float a = Fbm(float3(q * 1.7, T * .015)), b = Fbm(float3((q + l) * 1.7, T * .015)); float fine = Noise3(float3(q * 15, T * .05)) * .6 + Noise3(float3(q * 37, T * .05)) * .4; float lit = saturate(.5 + (a - b) * 3.4 + (fine - .5) * .34); float body = smoothstep(.28, .66, a + (fine - .5) * .20); float3 c = lerp(_StShade.rgb, _StCloud.rgb, lit * (.35 + .65 * body)); c = lerp(lerp(_StTop.rgb, _StShade.rgb, .55) * .82, c, .25 + .75 * body);
                float far = smoothstep(-.42, -.13, d.y); c = lerp(c, _StLow.rgb, far * .85); c = lerp(c, lerp(_StLow.rgb, _StTop.rgb, smoothstep(-.08, .45, d.y)), smoothstep(-.17, -.09, d.y)); float s = saturate(dot(normalize(float3(d.x, 0, d.z)), normalize(float3(_StDir.x, 0, _StDir.z)))); c += _StSun.rgb * pow(s, 8) * .22 * (.3 + far); 
                float2 g = floor(i.cs.xy / 9), f = frac(i.cs.xy / 9) - .5; float h = Hash21(g + 3); c += step(.985, h) * smoothstep(.3, .0, length(f)) * _StNow.w * far * (.6 + .4 * sin(T * 2 + h * 90)); return half4(Safe(c), 1);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float3 p = i.p, h = i.h, n = i.n, e = h - abs(p); float r = i.f.z > .995 ? .03 : .055; float3 near = saturate(1 - e / r) * (1 - abs(n)); n = normalize(n + sign(p) * near * near * .95); float3 az = cross(i.ax, i.ay); float3 N = normalize(i.ax * n.x + i.ay * n.y + az * n.z * (dot(az, az) > 0 ? 1 : 1));
                float3 v = normalize(_WorldSpaceCameraPos - i.w), L = _StDir.xyz; float kind = floor(i.f.w), seed = frac(i.f.w) * 57; float3 base = i.t.rgb, s = p + float3(i.f.x, seed * 3.1, i.f.y); float3 a = base; float glow = 0, pol = 1, w1 = Fbm(s * float3(.75, 1.1, .75) + seed);
                if (kind < .5) { float v1 = abs(frac(w1 * 1.7 + dot(s, float3(.42, .75, .30))) - .5) * 2; a = lerp(a, base * float3(.42, .44, .50), smoothstep(.20, .0, v1) * .85); float v2 = abs(frac(w1 * 2.6 + dot(s, float3(-.9, .6, .75))) - .5) * 2; a = lerp(a, base * float3(.62, .62, .66), smoothstep(.16, 0, v2) * .5); a *= .92 + .14 * w1; }
                else if (kind < 1.5) { float b = w1 * 4.4 + .3 * Noise3(s * 2.4); float f = frac(b); a = lerp(base * .30, base * 1.55 + float3(.02, .10, .06), smoothstep(.0, .55, f) * smoothstep(1, .82, f)); a = lerp(a, base * .16, smoothstep(.10, .0, abs(f - .5) - .02) * .5); }
                else if (kind < 2.5) { float g = Noise3(s * 5.5 + 9), g2 = Noise3(s * 17); a = base * (.65 + .7 * w1); a = lerp(a, float3(.75, .78, .84), smoothstep(.60, .74, w1) * .5); float fl = smoothstep(.74, .80, g2) * smoothstep(.45, .6, g); a = lerp(a, float3(1.0, .70, .22), fl); }
                else if (kind < 3.5) { float v1 = abs(frac(w1 * 1.6 + dot(s, float3(.50, .9, -.38))) - .5) * 2; a = base * (.8 + .4 * w1); a = lerp(a, float3(.86, .84, .80), smoothstep(.10, .01, v1)); float v2 = abs(frac(w1 * 2.4 - dot(s, float3(1.1, .5, 1.0))) - .5) * 2; a = lerp(a, float3(.62, .60, .56), smoothstep(.07, .0, v2) * .55); }
                else if (kind < 4.5) { float b = s.y * 3.4 + w1 * 3.2 + s.x * .22; float f = abs(frac(b) - .5) * 2; a = lerp(base * 1.25 + .05, base * float3(.62, .40, .25), smoothstep(.35, .95, f)); a = lerp(a, float3(.98, .92, .78), smoothstep(.16, .02, f) * .7); glow = .32; }
                else { float v1 = abs(frac(w1 * 2.0 + dot(s, float3(.45, -.8, .40))) - .5) * 2; a = lerp(base * (.9 + .25 * w1), float3(.95, .88, .84), smoothstep(.24, .02, v1) * .75); a = lerp(a, base * float3(.45, .20, .24), smoothstep(.70, .78, w1)); }
                /* gold: in the joint, and as an inlaid band round a keystone */
                float key = step(.6, h.y * 2); float gold = i.t.a * smoothstep(.012, .0, p.y + h.y - .062) ; float band = abs(p.y) - .045; gold = max(gold, key * step(abs(i.n.y), .5) * smoothstep(.01, 0, band)); float rim = min(e.x, e.z); gold = max(gold, key * step(.5, i.n.y) * smoothstep(.012, 0, abs(rim - .20) - .028)); if (i.f.z > .995) gold = 0;
                float ndv = saturate(dot(N, v)), ndl = saturate(dot(N, L)); float sh = 1; { float y = _StNow.y - i.w.y; float3 q = i.w + L * (y / L.y); float2 b = abs(q.xz - _StCur.xy) - _StCur.zw; float d = max(b.x, b.y); sh = 1 - step(.001, y) * smoothstep(.09, -.12, d) * .72 * step(.01, _StCur.z); }
                float3 R = reflect(-v, N), en = Env(R); float3 sky = lerp(_StCloud.rgb * .55 + _StShade.rgb * .25, _StTop.rgb * .55 + _StLow.rgb * .45, N.y * .5 + .5); float ao = lerp(1, .72, saturate(1 - e.y / .06) * step(p.y, 0) * step(abs(i.n.y), .5));
                float3 c = a * (sky * .62 * ao + _StSun.rgb * ndl * sh * 1.15) + a * glow * (_StSun.rgb * saturate(dot(-v, L) * .5 + .5) * .9 + .15); float fr = .085 + .62 * pow(1 - ndv, 4); c += en * fr * pol * lerp(.55, 1, sh);
                float3 gc = float3(1.0, .66, .22); float hammered = Noise3(i.w * 26); float3 gN = normalize(N + (hammered - .5) * .35); float3 gl = gc * (Env(reflect(-v, gN)) * .85 + .28 * sky + _StSun.rgb * pow(saturate(dot(gN, normalize(L + v))), 24) * 1.6); c = lerp(c, gl, gold); float fl = i.f.z > .995 ? 0 : frac(i.f.z); c += gc * fl * (.35 + 2.4 * smoothstep(.16, 0, e.y) * step(p.y, 0) + 1.3 * step(.5, i.n.y) * smoothstep(.5, 0, rim));
                float deep = smoothstep(_StNow.z, _StNow.z - 7.5, i.w.y + (Noise3(float3(i.w.xz * .6, _StNow.x * .1)) - .5) * 1.5); c = lerp(c, lerp(_StShade.rgb, _StCloud.rgb, .55), deep); return half4(Safe(c), 1);
            }
        #endif
            ENDHLSL
        }
    }
}
