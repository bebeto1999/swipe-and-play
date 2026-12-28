// A court between painted walls. The walls, the stairs and the floor are worked out per point: a few boxes, one sun, hard shadows that turn with the day. The hoop and the balls throw their shadows on them too.
// _Fx.z: 1 the court and the sky; 2 a ball (x how golden, y how much on fire); 3 painted steel; 4 the board (x how full its frame, y how it glows); 5 net cord; 6 a soft glow; 7 a disc or a bar (w: how round); 8 a flame.
Shader "Sap/HoopFlick"
{
    Properties { [HideInInspector] _Src("Src", Float) = 1 [HideInInspector] _Dst("Dst", Float) = 0 [HideInInspector] _Zw("Zw", Float) = 1 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _HoSun, _HoSunC, _HoTop, _HoLow, _HoAmb, _HoHoop, _HoWipe; /* sun: the way to it, w the seconds; amb.w: how much the lamps burn; hoop: the ring's middle, w how it glows; wipe: from where the new paint spreads, w how far */
    float4 _HoOld[4], _HoNew[4], _HoBall[5];
    #define NB 12
    static const float3 LO[NB] = { float3(-3.4, 0, 4.2), float3(-7, 0, 10), float3(-1.75, 3.05, 10), float3(-.55, 0, 10), float3(1.72, 0, 6.6), float3(1.72, 0, 7.25), float3(1.72, 0, 7.9), float3(1.72, 0, 8.55), float3(1.72, 0, 9.2), float3(2.9, 0, 3.4), float3(-9, 0, 14), float3(-2.6, 0, 16) };
    static const float3 HI[NB] = { float3(-2.45, 6.6, 12), float3(-1.75, 4.9, 10.5), float3(-.55, 4.9, 10.5), float3(7, 4.9, 10.5), float3(2.9, .42, 10), float3(2.9, .84, 10), float3(2.9, 1.26, 10), float3(2.9, 1.68, 10), float3(2.9, 2.10, 10), float3(3.6, 3.7, 12), float3(3, 4.2, 14.5), float3(-1.2, 11.5, 17.4) };
    float2 Slab(float3 o, float3 inv, float3 a, float3 b) { float3 t0 = (a - o) * inv, t1 = (b - o) * inv, mi = min(t0, t1), ma = max(t0, t1); return float2(max(max(mi.x, mi.y), mi.z), min(min(ma.x, ma.y), ma.z)); }
    float Shade(float3 p, float3 l)
    {
        float3 inv = 1 / l; float s = 1; for (int i = 0; i < NB; i++) { float2 h = Slab(p, inv, LO[i], HI[i]); if (h.y > max(h.x, .01) && h.x > -.001) return 0; }
        float3 h3 = _HoHoop.xyz; float2 b = Slab(p, inv, h3 + float3(-.9, -.15, .40), h3 + float3(.9, .90, .45)); if (b.y > max(b.x, 0)) return .12; b = Slab(p, inv, float3(h3.x - .05, 0, h3.z + .98), float3(h3.x + .05, h3.y + .3, h3.z + 1.08)); if (b.y > max(b.x, 0)) return .15;
        float t = (h3.y - p.y) * inv.y; if (t > 0) { float r = length(p.xz + l.xz * t - h3.xz); s *= 1 - .8 * smoothstep(.040, .016, abs(r - .25)); }
        for (int k = 0; k < 5; k++) { float3 d = _HoBall[k].xyz - p; float a = dot(d, l); if (_HoBall[k].w > 0 && a > 0) s *= 1 - .88 * smoothstep(.135, .10, length(d - l * a)); } return s;
    }
    /* no whole number picks a paint: on the web it came out as 0 (Edge, 2026-12-28) */
    float3 Mix4(float4 a[4], float k) { return k < .5 ? a[0].rgb : k < 1.5 ? a[1].rgb : k < 2.5 ? a[2].rgb : a[3].rgb; }
    float3 Paint(float k, float3 p) { float w = length(p - _HoWipe.xyz) + (Noise3(p * 2.3) - .5) * 1.1; return lerp(Mix4(_HoOld, k), Mix4(_HoNew, k), smoothstep(_HoWipe.w, _HoWipe.w - .10, w)); }
    float3 Sky(float3 d)
    {
        float y = saturate(d.y); float3 c = lerp(_HoLow.rgb, _HoTop.rgb, pow(saturate(y * 1.55), .62)); float night = _HoAmb.w; float2 q = d.xy / max(.2, d.z); float cl = Noise3(float3(q.x * 1.6 + _HoSun.w * .012, q.y * 5.5, 3)) * .65 + Noise3(float3(q.x * 4 + _HoSun.w * .02, q.y * 13, 8)) * .35; c = lerp(c, lerp(_HoLow.rgb * 1.15, float3(1, .97, .93), saturate(_HoSunC.a)), smoothstep(.56, .78, cl) * .55 * smoothstep(.95, .4, y) * (1 - night * .7));
        float2 g = floor(q * 46); float2 in_ = frac(q * 46) - .5; float st = Hash21(g); c += smoothstep(.985, 1, st) * smoothstep(.16, .02, length(in_ - (Hash21(g + 9) - .5) * .5)) * saturate(night * 2 - 1) * 1.3; return c;
    }
    float3 Court(float3 o, float3 d)
    {
        float3 inv = 1 / d; float3 lo = 0, hi = 0; float t = 1e5; float hit = -1; for (int i = 0; i < NB; i++) { float2 h = Slab(o, inv, LO[i], HI[i]); if (h.y > h.x && h.x > 0 && h.x < t) { t = h.x; hit = i; lo = LO[i]; hi = HI[i]; } } float tf = -o.y * inv.y; bool flor = tf > 0 && tf < t; if (flor) t = tf; if (t > 9e4) return Sky(d);
        float3 p = o + d * t, n = float3(0, 1, 0), al; if (flor)
        {
            al = Paint(2, p); float2 f = p.xz; float aa = .004 + t * .0035; float2 tile = abs(frac(f / 1.1) - .5) * 1.1; al *= 1 - .16 * smoothstep(.538 - aa, .55, max(tile.x, tile.y)); al *= .92 + .16 * Noise3(float3(f * 2.2, 1)) + .05 * Hash21(floor(f / 1.1)); float3 key = Paint(3, p); if (abs(f.x) < 1.35 && f.y > 1.2 && f.y < 6.1) al = lerp(al, key, .82); float ln = min(abs(abs(f.x) - 1.35) + 9 * step(6.1, f.y) + 9 * step(f.y, 1.2), min(abs(f.y - 1.2), abs(f.y - 6.1)) + 9 * step(1.35, abs(f.x))); ln = min(ln, abs(length(f - float2(0, 1.2)) - 1.35) + 9 * step(1.2, f.y)); ln = min(ln, abs(length(f - float2(0, 6.1)) - 1.35) + 9 * step(f.y, 6.1)); al = lerp(al, float3(.93, .90, .82), smoothstep(.035 + aa, .035 - aa, ln) * .92);
        }
        else
        {
            float3 c = (p - (lo + hi) * .5) / ((hi - lo) * .5); float3 a = abs(c); n = a.x > a.y && a.x > a.z ? float3(sign(c.x), 0, 0) : a.y > a.z ? float3(0, sign(c.y), 0) : float3(0, 0, sign(c.z)); al = Paint(hit < .5 || hit > 8.5 ? 1 : hit < 3.5 ? 0 : 3, p); float g = Noise3(p * float3(1.3, .8, 1.3)) * .6 + Noise3(p * 6.5) * .3 + Noise3(p * 24) * .1; al *= .86 + .26 * g; al *= 1 - .22 * smoothstep(.30, 0, p.y) * step(hit, 9.5);
        }
        float3 l = normalize(_HoSun.xyz); float ndl = saturate(dot(n, l)); float sh = ndl > .001 ? Shade(p + n * .012, l) : 0;
        /* leaves of a tree one never sees stir on the wall */ float2 q = float2(p.x + p.z * .4, p.y) - l.xy * p.z * .1; float sway = .10 * sin(_HoSun.w * .8 + p.y * .7); float lf = Noise3(float3(q * 2.6 + sway, 2)) * .6 + Noise3(float3(q * 7 - sway * 2, 5)) * .4; float where = smoothstep(1.6, 3.4, p.y) * smoothstep(.4, -2.2, p.x) * step(9.5, p.z); sh *= 1 - where * .72 * smoothstep(.50, .58, lf);
        float up = n.y * .5 + .5; float3 sky = _HoAmb.rgb * (.72 + .5 * up); float3 bounce = _HoNew[2].rgb * _HoSunC.rgb * .16 * exp(-p.y * .55) * (1 - n.y); float corner = flor ? smoothstep(0, 1.1, min(p.x + 2.6, min(10.1 - p.z, 3.1 - p.x))) * .3 + .7 : 1; float3 c = al * (sky * corner + bounce + _HoSunC.rgb * ndl * sh);
        float lamp = _HoAmb.w; if (lamp > .01) { float3 v = float3(-1.15, 2.7, 9.75) - p; float d2 = dot(v, v); c += al * float3(1.5, .82, .36) * lamp * 3.2 * saturate(dot(n, v) / sqrt(d2) * .8 + .2) / (1 + d2 * .55); v = float3(2.3, .25, 6.2) - p; d2 = dot(v, v); c += al * float3(1.4, .7, .34) * lamp * 1.5 * saturate(dot(n, v) / sqrt(d2) * .7 + .3) / (1 + d2 * 1.1); v = float3(0, 4.9, 3.0) - p; d2 = dot(v, v); c += al * float3(1.1, .95, .75) * lamp * 5.5 * saturate(dot(n, v) / sqrt(d2)) / (2 + d2); if (abs(hit - 10) < .5) c = al * float3(1.7, 1.0, .5) * lamp * 1.1 + c * (1 - lamp * .5); }
        return lerp(c, _HoLow.rgb, saturate((t - 9) / 40));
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
            #pragma instancing_options assumeuniformscaling forcemaxcount:125 nolightprobe nolightmap
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 os : TEXCOORD1; half4 t : COLOR; float4 f : TEXCOORD2; float3 n : TEXCOORD3; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); o.ws = TransformObjectToWorld(i.pos); o.os = i.pos * 2; o.n = NormalWS(i.n); o.cs = TransformWorldToHClip(o.ws); o.t = half4(Lin(t.rgb), t.a); return o; }
            float3 Lit(float3 al, float3 n, float3 p, float gloss)
            {
                float3 l = normalize(_HoSun.xyz), v = normalize(_WorldSpaceCameraPos - p); float d = saturate(dot(n, l) * .85 + .15); float3 c = al * (_HoAmb.rgb * (.65 + .45 * n.y) + _HoSunC.rgb * d + _HoNew[2].rgb * _HoSunC.rgb * .28 * saturate(-n.y)); c += al * float3(1.1, .95, .75) * _HoAmb.w * (.35 + .55 * saturate(n.y * .7 + .3)); float3 h = normalize(l + v); return c + (_HoSunC.rgb + _HoAmb.w * .3) * gloss * pow(saturate(dot(n, h)), 40) + _HoLow.rgb * gloss * .25 * pow(1 - saturate(dot(n, v)), 4);
            }
            half4 frag(V i) : SV_Target
            {
                int kind = (int)round(i.f.z); if (kind == 1) return half4(Safe(Court(_WorldSpaceCameraPos, normalize(i.ws - _WorldSpaceCameraPos))), 1); float2 p = i.os.xy; float3 n = normalize(i.n);
                if (kind == 2)
                {
                    float3 q = normalize(i.os); float peb = Noise3(q * 46) - .5; n = normalize(n + (float3(Noise3(q * 40 + 3), Noise3(q * 40 + 11), Noise3(q * 40 + 23)) - .5) * .30); float s = min(min(abs(q.x), abs(q.y)), min(abs(length(q.xz - float2(1.05, 0)) - .78 + q.y * q.y * .1), abs(length(q.xz + float2(1.05, 0)) - .78 + q.y * q.y * .1))); float aa = fwidth(q.x) + .004; float3 al = i.t.rgb * (.92 + .5 * peb); al = lerp(al, float3(1.0, .62, .10), i.f.x); al = lerp(al, float3(.030, .018, .016), smoothstep(.026 + aa, .026 - aa * .5, s)); float3 c = Lit(al, n, i.ws, .35 + i.f.x * 1.2); c += i.f.x * float3(1, .55, .08) * (.25 + .5 * _HoAmb.w); float e = 1 - saturate(dot(n, normalize(_WorldSpaceCameraPos - i.ws))); c += i.f.y * float3(2.2, .55, .05) * (e * e * 1.2 + .18); return half4(Safe(c), i.t.a);
                }
                if (kind == 3) return half4(Safe(Lit(i.t.rgb, n, i.ws, .7) + i.t.rgb * i.f.y), i.t.a);
                if (kind == 4)
                {
                    float2 a = abs(p); float aa = fwidth(p.x) * 1.2 + 1e-4; float3 al = float3(.90, .87, .79) * (.96 + .08 * Noise3(float3(p * 7, 1))); float2 m = float2(p.x * .9, (p.y + 1) * .525); /* metres */ float bx = max(abs(m.x) - .30, abs(m.y - .375) - .225); al = lerp(al, i.t.rgb, smoothstep(.030 + aa, .030 - aa, abs(bx))); float fr = min(.9 - abs(m.x), min(m.y, 1.05 - m.y)); float edge = smoothstep(.085 + aa, .085 - aa, fr); /* the frame fills from the middle below, up both sides */ float way = m.y < .085 ? abs(m.x) : m.y > .965 ? .9 + 1.05 + (.9 - abs(m.x)) : .9 + m.y; float full = step(way / 2.85, i.f.x) * step(.001, i.f.x); float3 frame = lerp(float3(.10, .08, .09), float3(1.0, .60, .08), full); al = lerp(al, frame, edge * step(abs(i.n.z), 2)); float3 c = Lit(al, n, i.ws, .3); c += edge * full * float3(1, .55, .08) * (.22 + .5 * _HoAmb.w + i.f.y); c += (1 - edge) * i.f.y * .35; return half4(Safe(c), 1);
                }
                if (kind == 5) return half4(Safe(i.t.rgb * (_HoAmb.rgb * .9 + _HoSunC.rgb * .72 + _HoAmb.w * .6)), 1);
                float r = length(p); if (kind == 6) { float a = saturate(1 - r); return half4(i.t.rgb * 1.6, a * a * i.t.a); }
                if (kind == 8) { float w = Noise3(float3(p * 2.4 - float2(0, _HoSun.w * 5), i.f.x)); float a = smoothstep(.95, .25, r + (w - .5) * 1.1); return half4(lerp(float3(1.5, .16, .02), float3(1.7, .72, .08), saturate(a * 1.4 - .5 + i.f.w)), a * i.t.a); }
                float aa = fwidth(r) + 1e-4; if (i.f.w > .5) return half4(i.t.rgb, smoothstep(1, 1 - aa * 1.6, r) * i.t.a); return half4(i.t.rgb, i.t.a);
            }
            ENDHLSL
        }
    }
}
