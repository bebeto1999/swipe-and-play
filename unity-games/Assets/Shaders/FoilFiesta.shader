// Foil balloons over a street on a feast day. Balloons are heights made from distances, and what they mirror is worked out for every pixel: sky, sun, the painted houses, the street. No models, no pictures.
// _Fx.z: 1 the street and the sky; 2 a balloon (x kind, y its own number, w how crumpled); 3 a strip of foil (x how it is turned to the light); 4 the ribbon (x its length in widths, y seconds since it snapped); 5 a lamp of the party (x how bright); 6 a ring round what to tap; 7 a flash.
Shader "Sap/FoilFiesta"
{
    Properties { [HideInInspector] _Src("Src", Float) = 1 [HideInInspector] _Dst("Dst", Float) = 0 [HideInInspector] _Zw("Zw", Float) = 1 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _FoAt; /* half the height of the picture, seconds, how far the finale is on, 0 */
    static const float3 SUN = normalize(float3(.42, .74, .52));
    float3 Paint(float h) { h = frac(h) * 5; return h < 1 ? float3(.92, .34, .16) : h < 2 ? float3(.98, .66, .14) : h < 3 ? float3(.10, .50, .56) : h < 4 ? float3(.90, .30, .42) : float3(.94, .82, .62); }
    float3 SkyAt(float up) { return lerp(float3(.52, .80, .98), float3(.035, .20, .66), smoothstep(-.05, .95, up)); }
    /// What a mirror sees that looks along r (z towards us): the sky, a row of houses on either side, the street, the sun.
    float3 Mirror(float3 r, float id)
    {
        float3 c = SkyAt(r.y); float side = abs(r.x) + .12, v = r.y / side, along = atan2(r.z, abs(r.x)) * 3.1 + (r.x > 0 ? 7.3 : 0), n = floor(along), roof = .55 + .5 * Hash21(float2(n, 3));
        float3 wall = Paint(Hash21(float2(n, 9))) * (r.x > 0 ? .62 : 1.05); float2 w = float2(frac(along) * 2, frac(v * 5)); w = abs(frac(w) - .5); wall *= 1 - .55 * step(w.x, .20) * step(w.y, .30); c = lerp(c, wall, smoothstep(.03, -.03, v - roof));
        float down = saturate(-r.y); float3 pave = lerp(float3(1.25, .92, .62), float3(.40, .24, .20), smoothstep(.22, .95, down)); float2 st = float2(r.x, r.z) / max(.12, down) * 2.2; pave *= .80 + .36 * smoothstep(.35, .65, Noise3(float3(st, 4))); c = lerp(c, pave, smoothstep(-.14, -.24, r.y)); c += float3(1, .90, .72) * exp(-abs(r.y + .16) * 26) * .55; float s = saturate(dot(r, SUN)); c += float3(1, .93, .78) * (pow(s, 260) * 26 + pow(s, 22) * .9);
        c += float3(.95, .97, 1) * smoothstep(.955, .975, dot(r, normalize(float3(-.55, .60, .58)))) * 1.1; return c;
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
            struct V { float4 cs : SV_POSITION; float2 ws : TEXCOORD0; float2 os : TEXCOORD1; half4 t : COLOR; float4 f : TEXCOORD2; float2 ax : TEXCOORD3; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 w = TransformObjectToWorld(i.pos); o.ws = w.xy; o.os = i.pos.xy * 2; o.cs = TransformWorldToHClip(w); o.t = half4(Lin(t.rgb), t.a); float2 a = TransformObjectToWorldDir(float3(1, 0, 0)).xy; o.ax = normalize(a + float2(1e-5, 0)); return o; }

            // ---- shapes, about 1 in half width
            float Star(float2 p) { const float2 k1 = float2(.809017, -.587785), k2 = float2(-.809017, -.587785); p.x = abs(p.x); p -= 2 * max(dot(k1, p), 0) * k1; p -= 2 * max(dot(k2, p), 0) * k2; p.x = abs(p.x); p.y -= .84; const float2 ba = .50 * float2(.587785, .809017) - float2(0, 1); float2 q = .84 * ba; float h = clamp(dot(p, q) / dot(q, q), 0, 1); float2 d = p - q * h; return length(d) * sign(p.y * q.x - p.x * q.y); }
            float Heart(float2 p) { p = (p + float2(0, .94)) / 1.56; p.x = abs(p.x); float d; if (p.y + p.x > 1) d = length(p - float2(.25, .75)) - .353553; else { float2 a = p - float2(0, 1), b = p - .5 * max(p.x + p.y, 0); d = sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y); } return d * 1.56; }
            float Shape(int k, float2 p, out float deep)
            {
                if (k == 0) { deep = .62; return Star(p + float2(0, .04)) - .20; } if (k == 1) { deep = .66; return Heart(p) - .10; } if (k == 2) { deep = .97; return length(p) - .97; }
                deep = .80; float2 q = abs(float2(p.x + p.y, p.y - p.x) * .70711) - .56; return length(max(q, 0)) + min(max(q.x, q.y), 0) - .22;
            }
            /// The skin: blown up round, with a flat welded seam and creases that run in from it; crumple makes it cave in.
            float Skin(int k, float2 p, float id, float crumple, out float d)
            {
                float deep; d = Shape(k, p, deep); float t = saturate((-d - .055) / deep), h = sqrt(saturate(1 - (1 - t) * (1 - t))) * (k == 2 ? .62 : .52); float a = atan2(p.y, p.x), in_ = saturate(-d - .03);
                float cr = Noise3(float3(cos(a) * 6.5, sin(a) * 6.5, id * 9)) - .5, fine = Noise3(float3(cos(a) * 17, sin(a) * 17, id * 5)) - .5; h += (cr * .19 + fine * .10) * exp(-in_ * 5.2) * smoothstep(0, .05, in_) * smoothstep(.10, .55, length(p)); h += (Noise3(float3(p * 2.6, id * 7)) - .5) * .045 * (1 - .7 * t);
                if (crumple > 0) h += (abs(Noise3(float3(p * 4.2, id * 3)) - .5) + .5 * abs(Noise3(float3(p * 9, id)) - .5)) * crumple * .8; return h;
            }
            float4 Balloon(float2 p, int k, float id, float crumple, float3 tint, float2 ax)
            {
                const float e = .022; float d, d2; float h = Skin(k, p, id, crumple, d); float aa = fwidth(p.y) + 1e-4; float cover = smoothstep(aa, -aa, d); if (cover <= 0) return 0;
                float hx = Skin(k, p + float2(e, 0), id, crumple, d2), hy = Skin(k, p + float2(0, e), id, crumple, d2); float3 n = normalize(float3(h - hx, h - hy, e * 1.15)); n.xy = float2(n.x * ax.x - n.y * ax.y, n.x * ax.y + n.y * ax.x);
                float3 r = float3(2 * n.z * n.x, 2 * n.z * n.y, 2 * n.z * n.z - 1); float3 m = Mirror(normalize(r), id); float bright = dot(m, float3(.3, .5, .2)); float3 c = m * lerp(tint, 1, smoothstep(.95, 2.6, bright)) * 1.18 + tint * .14; float edge = 1 - n.z; c = lerp(c, m * .8 + tint * .25, edge * edge * .45);
                float seam = smoothstep(-.075, -.055, d); float crimp = .5 + .5 * sin(atan2(p.y, p.x) * 90); c = lerp(c, tint * (.42 + .30 * crimp) + .05, seam * .85); return float4(c, cover);
            }

            // ---- the street
            float3 Picado(float2 p, float3 c, float y0, float sag, float wide, float seed, float dim)
            {
                float t = _FoAt.y, y = y0 + sag * p.x * p.x / 25 + .06 * sin(t * .9 + seed + p.x * .5); float u = p.x / wide + seed, i = floor(u), f = frac(u) - .5, v = (y - p.y) / wide; float line_ = smoothstep(.05, .02, abs(v) * wide); c = lerp(c, float3(.25, .16, .20), line_ * .6 * dim); f += v * .10 * sin(t * 1.7 + i * 1.9);
                float low = 1.12 + .10 * abs(sin(f * 9.42)); float s = smoothstep(.47, .44, abs(f)) * smoothstep(.0, .03, v) * smoothstep(low + .02, low - .02, v); float2 q = float2(abs(f), v - .56); float hole = max(smoothstep(.09, .06, abs(length(q) - .20) - .01), smoothstep(.055, .035, length(q - float2(.31, .30)))); hole = max(hole, smoothstep(.055, .035, length(q - float2(.31, -.30)))); hole = max(hole, smoothstep(.09, .06, length(q)));
                float3 pap = Paint(i * .37 + seed * .21 + .1); pap = lerp(pap, 1, .18) * 1.02; return lerp(c, pap, s * (1 - hole * .85) * dim);
            }
            float3 Street(float2 p)
            {
                float hh = _FoAt.x, t = _FoAt.y; float2 v0 = float2(0, -hh + 1.6); float x = abs(p.x) + .02, v = (p.y - v0.y) / x; float up = saturate((p.y + hh * .55) / (hh * 1.5)); float3 c = SkyAt(up * .92); float2 sun = p - float2(3.4, hh * .92); c += float3(1, .90, .70) * (.55 * exp(-length(sun) * .30) + .5 * exp(-length(sun) * 1.1));
                float cl = Noise3(float3(p * float2(.22, .55) + float2(t * .02, 0), 5)) * .65 + Noise3(float3(p * float2(.6, 1.4) + float2(t * .03, 0), 9)) * .35; c = lerp(c, float3(1, .99, .96), smoothstep(.60, .80, cl) * .42 * (1 - up * .5));
                float along = 5.2 / x + (p.x > 0 ? 40.4 : 11), n = floor(along), f = frac(along), roof = 1.22 + .50 * Hash21(float2(n, 3)); float soft = .02 + .05 / x; float in_ = smoothstep(soft, -soft, v - roof);
                float3 wall = Paint(Hash21(float2(n, 21))); bool lit = p.x < 0; wall = wall * (lit ? 1.12 : .72) * (lit ? 1 : float3(.92, .90, 1.10)); float far = smoothstep(1.6, .4, x); 
                float2 w = float2(f * 2, v * 2.6 + Hash21(float2(n, 5))); float2 wi = floor(w), wf = frac(w) - .5; float sx = .04 + soft; float win = smoothstep(.20 + sx, .20 - sx, abs(wf.x)) * smoothstep(.34 + sx, .34 - sx, abs(wf.y)); float shut = smoothstep(.36 + sx, .36 - sx, abs(wf.x)) * smoothstep(.36 + sx, .36 - sx, abs(wf.y)); float3 leaf = Paint(Hash21(float2(n, 44)) + .4) * (lit ? .8 : .45); wall = lerp(wall, leaf, shut * .8); wall = lerp(wall, float3(.10, .12, .18) + (lit ? .12 : .04), win * .85);
                float ledge = smoothstep(.06, .0, abs(wf.y + .42)); wall *= 1 - .28 * ledge; float flowers = smoothstep(.12, .0, abs(wf.y + .36)) * step(.45, Hash21(wi + n)) * smoothstep(.40, .30, abs(wf.x)); wall = lerp(wall, lerp(float3(.12, .36, .10), float3(.95, .16, .30), step(.55, Noise3(float3(p * 5, 2)))), flowers * .85); wall *= smoothstep(-.02, .06, abs(f - .5) < .47 ? 1 : 0) * .25 + .75; wall *= lerp(.82, 1.06, saturate(v * .6 + .3));
                wall = lerp(wall, c * .9 + .06, far * .55 + .03); c = lerp(c, wall, in_); float g = smoothstep(.02, -.03, v + .02); float3 pave = float3(.74, .50, .34) * (p.x < 1.4 ? 1.05 : .62) * (.9 + .1 * sin(v * 40)); c = lerp(c, lerp(pave, c, far * .5), g);
                /* the people of the street, out of focus */ for (int row = 0; row < 3; row++) { float s = .58 + .30 * row, y0 = -hh + 1.75 - .72 * row; float u = p.x / s / 1.5 + row * .37, i = floor(u); float2 q = float2((frac(u) - .5) * s * 1.5, p.y - y0 - (Hash21(float2(i, row)) - .5) * .5 - .07 * sin(t * (4 + 2 * Hash21(float2(i, 8))) + i * 2.1)); float e = .10 + .05 * row; float3 shirt = Paint(Hash21(float2(i, row + 30))) * (.62 + .30 * Hash21(float2(i, 77))); float2 b = float2(q.x, q.y + s * 1.35); float body = smoothstep(e, -e, max(length(float2(b.x, max(b.y, 0))) - s * .66, 0) - .02); float head = smoothstep(e, -e, length(q) - s * .40); float3 skin = lerp(float3(.28, .13, .07), float3(.78, .48, .32), Hash21(float2(i, row + 11))); float3 hair = lerp(float3(.05, .03, .03), float3(.30, .15, .06), Hash21(float2(i, row + 61))); c = lerp(c, shirt, body); c = lerp(c, lerp(skin, hair, smoothstep(-.15, .10, q.y / s)), head); }
                c = Picado(p, c, hh * .80, 1.5, 1.05, .3, .80); c = Picado(p, c, hh * .30, 1.9, .74, 5.7, .50); return c;
            }
            half4 frag(V i) : SV_Target
            {
                int kind = (int)round(i.f.z); float2 p = i.os; float t = _FoAt.y; if (kind == 1) return half4(Safe(Street(i.ws)), 1);
                if (kind == 2) { float4 c = Balloon(p * 1.16, (int)round(i.f.x), i.f.y, i.f.w, i.t.rgb, i.ax); return half4(Safe(c.rgb), c.a * i.t.a); }
                if (kind == 3) { float2 q = p; float a = smoothstep(1, .9, abs(q.x)) * smoothstep(1, .82, abs(q.y)); float bend = sin(q.x * 2.2 + i.f.x) ; float3 n = normalize(float3(bend * .8, cos(i.f.x) * .9, .7)); float3 m = Mirror(float3(2 * n.z * n.x, 2 * n.z * n.y, 2 * n.z * n.z - 1), i.f.y); return half4(Safe(m * lerp(i.t.rgb, 1, smoothstep(1.5, 4, m.g)) + i.t.rgb * .2), a * i.t.a); }
                if (kind == 4) { float len = i.f.x, x = p.x * len, curl = .30 * sin(x * .55 + i.f.w * 7) * (1 - saturate(i.f.y * 6)); float v = p.y * 1.7 - curl; float a = smoothstep(.62, .46, abs(v)); float tw = cos(x * .55 + i.f.w * 7); float3 c = i.t.rgb * (.55 + .75 * abs(tw)) + pow(abs(tw), 14) * .8; c += float3(1, .85, .5) * saturate(1 - i.f.y * 3) * step(1e-3, i.f.y) * 1.6; return half4(Safe(c), a * i.t.a); }
                if (kind == 5) { float r = length(p); float glass = smoothstep(.42, .38, r); float3 c = lerp(float3(.30, .16, .12), i.t.rgb * 2.6, i.f.x); c += pow(saturate(1 - length(p - float2(-.12, .14)) * 5), 2) * 1.2; float glow = exp(-r * 3.4) * i.f.x * .75 * smoothstep(1, .6, r); return half4(Safe(lerp(i.t.rgb * 1.5, c, glass)), max(glass, glow) * i.t.a); }
                if (kind == 6) { float r = length(p); float a = smoothstep(.10, .03, abs(r - .84)); return half4(i.t.rgb * 1.5, a * i.t.a); }
                float r = length(p), ang = atan2(p.y, p.x); float ray = pow(saturate(.5 + .5 * cos(ang * 7 + i.f.x * 6)), 5); return half4(Safe(i.t.rgb * 2.2), saturate((1 - r) * (ray + .35 * exp(-r * 3))) * i.t.a);
            }
            ENDHLSL
        }
    }
}
