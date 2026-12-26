// A brushed steel plate with channels milled into it, and what flows in them. All drawn from distances: no models.
// _Fx.z: 1 the plate, 2 a bolt (x its length, y its half width), 3 a cast thing (x which), 4 a bolt's cap (x turned, y pulse), 5 a soft shadow, 6 an empty socket.
Shader "Sap/PinPull"
{
    Properties { [HideInInspector] _Src("Src", Float) = 1 [HideInInspector] _Dst("Dst", Float) = 0 [HideInInspector] _Zw("Zw", Float) = 1 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
    TEXTURE2D(_PpFlow); TEXTURE2D(_PpWarm);
    float4 _PpWall[16], _PpBox[2]; float4 _PpAt; /* x: slid sideways, y: foot of the plate, z: its top, w: seconds */ float4 _PpMore; /* x: walls, y: flash, z: the mould glows, w: 0 */
    static const float2 SUN = normalize(float2(-.45, .9));
    float Solid(float2 p, out float2 g)
    {
        float d = 1e3; g = float2(0, 1); int n = (int)_PpMore.x; for (int i = 0; i < n; i++) { float4 w = _PpWall[i]; float2 e = w.zw - w.xy, q = p - w.xy; q -= e * saturate(dot(q, e) / max(dot(e, e), 1e-6)); float l = length(q); if (l - .17 < d) { d = l - .17; g = q / max(l, 1e-5); } }
        float s = 4.55 - abs(p.x); if (s < d) { d = s; g = float2(-sign(p.x), 0); } s = _PpAt.z - p.y; if (s < d) { d = s; g = float2(0, -1); } s = p.y - (_PpAt.y - .75); if (s < d) { d = s; g = float2(0, 1); }
        for (int k = 0; k < 2; k++) { float4 b = _PpBox[k]; float2 c = (b.xy + b.zw) * .5, h = (b.zw - b.xy) * .5, q = abs(p - c) - h; float l = length(max(q, 0)) + min(max(q.x, q.y), 0); if (l < d) { d = l; g = q.x > q.y ? float2(sign(p.x - c.x), 0) : float2(0, sign(p.y - c.y)); } }
        return d;
    }
    float3 Studio(float2 n, float3 dark, float3 mid, float3 light) { float v = dot(n, SUN), u = dot(n, float2(.9, .45)); float3 c = lerp(dark, mid, smoothstep(-.75, .25, v)); c = lerp(c, light, smoothstep(.30, .46, v) * (1 - smoothstep(.66, .86, v))); return c + light * .35 * smoothstep(.35, .5, u) * (1 - smoothstep(.55, .75, u)); }
    float3 Gold(float2 n) { return Studio(n, float3(.20, .062, .006), float3(.80, .39, .045), float3(1.25, .98, .52)); }
    float3 Brass(float2 n) { return Studio(n, float3(.070, .034, .012), float3(.42, .235, .072), float3(1.0, .80, .48)); }
    float Star(float2 p) { float a = atan2(p.x, p.y), k = 6.2832 / 5; a = abs(frac(a / k + .5) - .5) * k; float2 q = length(p) * float2(sin(a), cos(a)); float2 u = float2(0, .92), v = .40 * float2(sin(k / 2), cos(k / 2)), e = v - u; float2 w = q - u; float s = sign(e.x * w.y - e.y * w.x); return -s * -length(w - e * saturate(dot(w, e) / dot(e, e))); }
    float Bx(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float Seg(float2 p, float2 a, float2 b, float r) { float2 e = b - a, q = p - a; return length(q - e * saturate(dot(q, e) / dot(e, e))) - r; }
    float Thing(int k, float2 p)
    {
        if (k == 0) return max(length(p) - .82, -(abs(length(p) - .60) - .035)); if (k == 1) { float2 q = p; q.x /= 1 - .22 * q.y; return Bx(q, float2(.82, .42), .08); } if (k == 2) return Star(p);
        if (k == 3) { float r = abs(length(p - float2(0, .50)) - .27) - .12; return min(min(r, Bx(p - float2(0, -.32), float2(.10, .56), .03)), min(Bx(p - float2(.22, -.74), float2(.2, .09), .02), Bx(p - float2(.18, -.46), float2(.16, .08), .02))); }
        if (k == 4) { float2 q = float2(abs(p.x), p.y + .80) / 1.45; if (q.y + q.x > 1) return (length(q - float2(.25, .75)) - .35355) * 1.45; float2 a = q - float2(0, 1), b = q - .5 * max(q.x + q.y, 0); return sqrt(min(dot(a, a), dot(b, b))) * sign(q.x - q.y) * 1.45; }
        if (k == 5) { float2 q = float2(abs(p.x), p.y); float d = Bx(p - float2(0, -.55), float2(.76, .17), .03); d = min(d, max(abs(q.x) - .76, max(-p.y - .5, p.y - lerp(.25, -.3, 1 - abs(frac(q.x * 1.32 + .5) * 2 - 1))))); return min(d, min(length(p - float2(0, .52)) - .15, length(q - float2(.74, .46)) - .13)); }
        if (k == 6) { float w = lerp(.72, .30, smoothstep(-.6, .1, p.y)); return min(min(max(abs(p.x) - w, max(-p.y - .55, p.y - .35)), length(p - float2(0, .32)) - .30), min(Bx(p - float2(0, -.56), float2(.82, .08), .05), length(p - float2(0, -.74)) - .15)); }
        if (k == 7) return min(abs(length(p - float2(0, -.18)) - .56) - .12, max(abs(p.x) + abs(p.y - .62) * .9 - .32, -1)); if (k == 8) return max(length(p) - .84, .70 - length(p - float2(.40, .16)));
        if (k == 9) { float a = abs(length(p - float2(0, .12)) - .56) - .20; return min(max(a, -p.y - .15), max(Bx(float2(abs(p.x) - .52, p.y + .42), float2(.19, .42), .03), -1)); }
        if (k == 10) { float2 q = float2(p.x * .86 + p.y * .5, p.y * .86 - p.x * .5); float2 h = q - float2(0, .46); float w = .26 - .13 * smoothstep(.1, .6, h.x); return min(Bx(q - float2(0, -.2), float2(.10, .66), .04), max(abs(h.y) - w, abs(h.x) - .60)); }
        float w2 = lerp(.12, .56, smoothstep(-.35, .3, p.y)); return min(min(max(abs(p.x) - w2, max(-p.y - .5, p.y - .78)), Bx(p - float2(0, -.68), float2(.42, .14), .04)), max(abs(length(float2(abs(p.x) - .56, p.y - .42)) - .22) - .06, -1));
    }
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Off Blend [_Src] [_Dst] ZWrite [_Zw]
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap
            struct V { float4 cs : SV_POSITION; float2 ws : TEXCOORD0; float2 os : TEXCOORD1; half4 t : COLOR; float4 f : TEXCOORD2; float2 ax : TEXCOORD3; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 w = TransformObjectToWorld(i.pos); o.ws = w.xy; o.os = i.pos.xy * 2; o.cs = TransformWorldToHClip(w); o.t = half4(Lin(t.rgb), t.a); float2 a = TransformObjectToWorldDir(float3(1, 0, 0), false).xy; o.ax = normalize(a); return o; }
            float4 Flow(float2 p) { float2 u = float2((p.x + 5) / 10, (p.y - _PpAt.y + 1.5) / 16); return SAMPLE_TEXTURE2D_LOD(_PpFlow, sampler_LinearClamp, u, 0) * 3; }
            float4 Plate(float2 p)
            {
                float2 g, g2; float d = Solid(p, g), aa = fwidth(p.x) * 1.2, time = _PpAt.w; float warm = SAMPLE_TEXTURE2D_LOD(_PpWarm, sampler_LinearClamp, float2((p.x + 5) / 10, (p.y - _PpAt.y + 1.5) / 16), 0).r * 2;
                // the face: long scratches of the brush, and the studio's lamps lying across it
                float br = Noise3(float3(p.x * .7, p.y * 46, 1)) * .55 + Noise3(float3(p.x * 2.6, p.y * 120, 5)) * .45 - .5; float sheen = .5 + .5 * sin(p.y * .52 + p.x * .22 + 1.2 + br * .35); sheen = sheen * sheen; float3 top = lerp(float3(.150, .170, .200), float3(.50, .54, .59), sheen) * (1 + br * .42);
                float bev = saturate(1 + d / .085); float3 rim = float3(.40, .44, .50) * (.18 + 1.7 * saturate(dot(g, SUN) * .6 + .42)) + pow(saturate(dot(g, SUN)), 6) * .55; top = lerp(top, rim, smoothstep(.0, .25, bev)); top += float3(1, .28, .05) * warm * (.10 + .5 * bev);
                // the floor of the channel: the cutter's rings, the wall's shadow
                float2 c = p - float2(sin(floor(p.y / 2.4) * 3.1) * 3, floor(p.y / 2.4) * 2.4 + 1.2); float rings = sin(length(c) * 34) * .5 + .5; float3 bed = float3(.026, .031, .042) * (1 + .55 * rings * (1 - saturate(aa * 14))); float sh = Solid(p + SUN * .30, g2); bed *= lerp(.30, 1, smoothstep(-.05, .10, sh)) * lerp(.55, 1, smoothstep(0, .30, d)); bed += float3(1, .20, .03) * warm * .30 * (.5 + .5 * rings);
                // what flows
                float e = .085; float4 f = Flow(p), fx = Flow(p + float2(e, 0)) - Flow(p - float2(e, 0)), fy = Flow(p + float2(0, e)) - Flow(p - float2(0, e)); float shade = max(max(f.r, f.g), max(f.b, f.a)); bed *= 1 - .55 * smoothstep(.10, .42, shade);
                float ms = smoothstep(.40, .50, f.a); if (ms > 0) { float2 n = -float2(fx.a, fy.a) * 1.1; float sp = Noise3(float3(p * 11, 2)); bed = lerp(bed, (float3(.085, .080, .085) + .05 * sp) * (.5 + 1.1 * saturate(dot(n, SUN) + .35)), ms); }
                float mw = smoothstep(.38, .46, f.b); if (mw > 0) { float2 n = -float2(fx.b, fy.b) * .9; float w = Noise3(float3(p * 2.2, time * .8)); float3 wc = float3(.030, .24, .36) * (.7 + .6 * w) + bed * .8; wc += float3(.7, .95, 1) * smoothstep(.30, .55, dot(n, SUN)) * .75 + float3(.1, .4, .5) * smoothstep(.3, .6, -dot(n, SUN)) * .5; bed = lerp(bed, wc, mw); }
                float mg = smoothstep(.40, .47, f.r); if (mg > 0) { float2 n = -float2(fx.r, fy.r); float2 w = float2(Noise3(float3(p.x * 1.6, p.y * 1.1 + time * .35, 3)), Noise3(float3(p.x * 1.3, p.y * 1.5 + time * .3, 11))) - .5; bed = lerp(bed, Gold(n * 1.15 + w * 1.15) + float3(1, .7, .2) * _PpMore.y, mg); }
                float ml = smoothstep(.40, .47, f.g); if (ml > 0) { float a = Noise3(float3(p * 2.6 + float2(0, time * .5), time * .35)), b = Noise3(float3(p * 6.5 - float2(0, time * .4), 9 + time * .5)); float h = saturate((a * .65 + b * .35 - .30) * 2.0) * smoothstep(.40, .95, f.g); bed = lerp(bed, lerp(float3(.30, .012, .002), lerp(float3(1.5, .20, .015), float3(2.0, .95, .16), h * h), smoothstep(.10, .42, h)), ml); }
                float inside = smoothstep(-aa, aa, d); return float4(lerp(top, bed, inside), 1);
            }
            half4 frag(V i) : SV_Target
            {
                float k = i.f.z; float2 p = i.os; if (k < 1.5) return half4(Safe(Plate(i.ws - float2(_PpAt.x, 0)).rgb), 1);
                float2 up = float2(-i.ax.y, i.ax.x);
                if (k < 2.5) { float hw = i.f.y, len = i.f.x; float2 q = float2(p.x * (len * .5 + hw), p.y * hw); float ex = max(abs(q.x) - len * .5, 0); float d = length(float2(ex, q.y)) - hw; float t = clamp(q.y / hw, -1, 1); float2 n = up * t + i.ax * sign(q.x) * ex / hw; float groove = smoothstep(.02, .0, abs(abs(frac(q.x * 1.6) - .5) - .47) * .6 - .006); float3 c = Brass(n * .95) * (1 - .45 * groove) + i.t.rgb * i.f.w; return half4(Safe(c), saturate(.5 - d / fwidth(d))); }
                if (k < 3.5) { int id = (int)(i.f.x + .5); float e = .035, d = Thing(id, p); float2 g = float2(Thing(id, p + float2(e, 0)) - Thing(id, p - float2(e, 0)), Thing(id, p + float2(0, e)) - Thing(id, p - float2(0, e))) / (2 * e); float bev = smoothstep(-.17, 0, d); float s = sin(p.y * 2.2 + p.x * 1.5 + i.f.y * 6) * .5; float3 c = Gold(normalize(g + 1e-4) * bev * .85 + float2(s * .25, s * .55) * (1 - bev)); return half4(Safe(c + i.t.rgb * i.f.w), saturate(.5 - d / fwidth(d)) * i.t.a); }
                if (k < 4.5) { float r = length(p); float an = atan2(p.y, p.x); float d = r - .92; float2 n = p / max(r, 1e-4); float conic = pow(abs(cos(an - .9)), 14) * .9 + pow(abs(sin(an - .7)), 22) * .4; float3 c = float3(.33, .185, .058) * (.55 + .25 * sin(r * 60)) + float3(.95, .74, .42) * conic; c = lerp(c, Brass(n * .9), smoothstep(.66, .74, r)); float sn, cs; sincos(i.f.x, sn, cs); float2 q = float2(p.x * cs + p.y * sn, p.y * cs - p.x * sn); float slot = saturate((.10 - abs(q.y)) / .05) * step(abs(q.x), .52); c = lerp(c, float3(.03, .015, .008), slot); c += float3(1, .75, .35) * i.f.y * .55; return half4(Safe(c * i.t.rgb), saturate(.5 - d / fwidth(d))); }
                if (k < 5.5) { float2 q = abs(p); float a = smoothstep(1, .35, q.x) * smoothstep(1, .2, q.y); return half4(0, 0, 0, a * i.t.a); }
                float d = Thing((int)(i.f.x + .5), p), e2 = .06, dl = Thing((int)(i.f.x + .5), p + SUN * e2 * 1.6); float in_ = saturate(.5 - d / fwidth(d)); float3 c = lerp(float3(.75, .8, .88), float3(.050, .056, .068) * (dl > 0 ? .45 : 1), in_); return half4(c, max(in_, saturate(.5 - (d - .05) / fwidth(d)) * .35));
            }
            ENDHLSL
        }
    }
}
