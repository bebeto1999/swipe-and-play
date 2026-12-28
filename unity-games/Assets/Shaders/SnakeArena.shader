// A Roman mosaic in the sun. The floor is laid in rings of small stones, the snakes are rows of coloured glass, food is a loose glass cube. When the arena closes in, the stones at its edge drop out of the floor one by one.
// _Fx.z: 1 the floor; 2 a snake's body (uv: across, along; x its pattern, y its half width, w how it flickers); 3 its shadow; 4 its head (x pattern, y tongue, w flicker); 5 a loose cube (x its number, w how high it flies); 6 a soft shadow; 7 a part of a ring (x how much); 8 the dash pad (x how full, y pressed); 9 the laurel; 10 a disc of the little map.
Shader "Sap/SnakeArena"
{
    Properties { [HideInInspector] _Src("Src", Float) = 1 [HideInInspector] _Dst("Dst", Float) = 0 [HideInInspector] _Zw("Zw", Float) = 1 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float2 uv : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _SaAt; /* where the camera is, seconds, how many units one pixel is */ float4 _SaRim; /* the rim now, 1 while it closes */
    static const float3 L = normalize(float3(-.52, .62, .58));
    /// Sun on one little stone: every one lies a bit askew, so some flash as the camera passes.
    float3 Stone(float3 al, float2 inside, float2 id, float gloss)
    {
        float2 tilt = float2(Hash21(id), Hash21(id + 7.3)) - .5; float2 bev = sign(inside) * smoothstep(.62, 1, abs(inside)); float3 n = normalize(float3(tilt * .26 + bev * .85, 1)); float3 v = normalize(float3((_SaAt.xy - id * .13) * .05, 1)); float3 h = normalize(L + normalize(float3(-tilt * 1.4 + sin(_SaAt.xy * .55 + id.yx * 9) * .22, 1)));
        float d = saturate(dot(n, L)); return al * (float3(.34, .40, .52) + float3(1.30, 1.16, .92) * d) + float3(1, .94, .80) * gloss * pow(saturate(dot(n, h)), 46);
    }
    /* colours, not numbers: on the web a whole number given back by a function came out as 0 (Edge, 2026-12-28); w: 1 for an ornament */
    static const float4 CREAM = float4(.62, .52, .36, 0), NAVY = float4(.055, .085, .16, 1), BRICK = float4(.42, .10, .045, 1), TEAL = float4(.10, .27, .33, 1), OCHRE = float4(.70, .42, .10, 1);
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
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 w = TransformObjectToWorld(i.pos); o.ws = w.xy; o.os = o.f.z > 1.5 && o.f.z < 3.5 ? i.uv : i.pos.xy * 2; o.cs = TransformWorldToHClip(w); o.t = half4(Lin(t.rgb), t.a); float2 a = TransformObjectToWorldDir(float3(1, 0, 0)).xy; o.ax = normalize(a + float2(1e-5, 0)); return o; }

            // ---- the floor
            float Wave(float a, float n) { return abs(frac(a * n) - .5) * 2; }
            /// What colour the design has at a place: rings of ornament on calm cream.
            float4 Design(float r, float a)
            {
                float q; if (r < 3.4) { if (r < .55) return OCHRE; float ray = abs(frac(a * 12) - .5) * 2; if (r < 2.6 && ray < 1 - r / 2.7) return frac(a * 6) < .5 ? BRICK : OCHRE; if (r > 2.95) return NAVY; return CREAM; }
                if (r > 7.2 && r < 9.4) { q = (r - 7.2) / 2.2; if (q < .12 || q > .88) return NAVY; float s = sin(a * 6.28318 * 14) * .28; if (abs(q - .5 - s) < .10) return BRICK; if (abs(q - .5 + s) < .10) return TEAL; return CREAM; }
                if (r > 14.4 && r < 16.8) { q = (r - 14.4) / 2.4; if (q < .11 || q > .89) return NAVY; float u = frac(a * 40), v = (q - .11) / .78; bool k = v < .22 || (u < .22) || (v > .78 && u < .75) || (u > .53 && u < .75 && v > .44) || (v > .44 && v < .62 && u > .40 && u < .75); return k ? TEAL : CREAM; }
                if (r > 21 && r < 23) { q = (r - 21) / 2; if (q < .14 || q > .86) return NAVY; return Wave(a, 60) < q * 1.1 ? BRICK : CREAM; } return CREAM;
            }
            float3 Floor(float2 p)
            {
                const float S = .40; float r = length(p), a = atan2(p.y, p.x) / 6.28318 + .5; float i = floor(r / S), n = max(1, round((i + .5) * 6.28318)); float j = floor(a * n + Hash21(float2(i, 2))); float2 inside = float2(frac(a * n + Hash21(float2(i, 2))) * 2 - 1, frac(r / S) * 2 - 1); float2 id = float2(j, i);
                float mid_r = (i + .5) * S, mid_a = (j + .5 - Hash21(float2(i, 2))) / n; float h = Hash21(id), h2 = Hash21(id + 31); float gone = (mid_r + (h - .5) * 1.5 - _SaRim.x) / .95; float fall = saturate(gone);
                // beneath the floor: dark vaults
                float pit = exp(-max(0, r - _SaRim.x) * .34); float arch = smoothstep(.36, .5, abs(frac(a * 48) - .5)) * .5 + smoothstep(.40, .5, abs(frac(r / 3.1) - .5)) * .5; float3 deep = lerp(float3(.010, .009, .014), float3(.085, .052, .034), pit * .8) * (.6 + .7 * arch); if (fall >= 1) return deep;
                float4 k = Design(mid_r, mid_a); float3 al = k.rgb * lerp(.80 + .34 * h2, .72 + .56 * h2, k.w); if (k.w < .5) al = lerp(al, h < .5 ? float3(.66, .47, .30) : float3(.58, .56, .50), .35 * h2); float edge = smoothstep(1.5, .6, _SaRim.x - mid_r); if (edge > 0) al = lerp(al, h2 < .5 ? float3(.50, .035, .025) : float3(.34, .02, .03), step(.5, edge)) * (1 + .5 * _SaRim.y * (.5 + .5 * sin(_SaAt.z * 7 + mid_a * 50)) * edge);
                float size = 1 - fall; float2 w = inside / max(.05, size); float gap = .17 + .10 * h; float aa = _SaAt.w / S * 2.2; float cover = smoothstep(1 - gap + aa, 1 - gap - aa, abs(w.x)) * smoothstep(1 - gap + aa, 1 - gap - aa, abs(w.y)); float3 st = Stone(al, w / (1 - gap), id, .9 + 1.2 * k.w) * (1 - fall * .8); float3 grout = lerp(float3(.20, .155, .11), deep, step(.001, fall)); return lerp(grout, st, cover);
            }

            // ---- snakes: which glass lies in row s, place c (-2..2)
            float3 Glass(int k, float s, float c, float3 main_)
            {
                float3 gold = float3(1.0, .58, .08), milk = float3(.92, .88, .76), dark = float3(.02, .025, .06); float m = fmod(s, 8), q = abs(c);
                if (k == 0) { float d = abs(m - 3.5) - .5; return d + q < 2.1 ? (d + q < 1.1 ? gold : milk) : main_; } if (k == 1) return m < 2 ? milk : m < 3 ? dark : main_; if (k == 2) return q < .5 ? milk : fmod(s, 4) < 1 ? gold : main_; if (k == 3) return fmod(s + c + 80, 5) < 1.5 ? milk : main_;
                if (k == 4) return q > 1.5 ? dark : m < 1 ? milk : main_; if (k == 5) return fmod(s + q * 2, 6) < 2 ? dark : main_; return (fmod(s, 4) < 2) == (q > .5) ? milk : main_;
            }
            float4 Body(float2 q, float r, int k, float3 main_)
            {
                float a = q.x, aw = fwidth(a) + 1e-4; float cover = smoothstep(1 + aw * .5, 1 - aw * .5, abs(a)); float s = q.y / (r * .42), row = floor(s); float c5 = a * 2.62, c = floor(c5 + .5); c = clamp(c, -2, 2); float2 inside = float2((c5 - c) * 2, frac(s) * 2 - 1); float h = Hash21(float2(row, c + k * 9)); float3 al = Glass(k, row, c, main_) * (.72 + .5 * h);
                float3 n = normalize(float3(a * 1.05, 0, sqrt(saturate(1.12 - a * a)))); float round_ = .52 + .62 * saturate(n.z) ; float fine = saturate(1.6 - fwidth(s) * 2.2); float g = max(abs(inside.x), abs(inside.y)); float seam = smoothstep(.72, .90, g) * fine; float2 bev = sign(inside) * smoothstep(.5, .95, abs(inside)) * fine; float lit = .62 + .55 * saturate(dot(normalize(float3(a * .8 + bev.x * .4 + (h - .5) * .3, bev.y * .4, 1)), L));
                float3 c3 = al * lit * round_ * 1.75; float spark = pow(saturate(1 - length(float2(a + .34 + (h - .5) * .25, (inside.y) * .28))), 7); c3 += float3(1, .97, .9) * spark * 1.25 * fine; c3 = lerp(c3, al * .20 + float3(.012, .010, .02), seam); c3 = lerp(c3, float3(.018, .014, .03), smoothstep(.86, .97, abs(a))); return float4(c3, cover);
            }
            float4 Head(float2 p, int k, float3 main_, float tongue)
            {
                float2 q = float2(p.x * 1.32, p.y * 1.32); /* looks to +x */ float w = lerp(.86, .62, smoothstep(-.2, 1, q.x)); float d = length(float2(max(abs(q.x + .06) - .28, 0), q.y * .80 / w)) - .66; float aa = fwidth(q.y) + 1e-4; float cover = smoothstep(aa, -aa, d);
                float2 g = q * 4.1, id = floor(g), in_ = frac(g) * 2 - 1; float h = Hash21(id + k * 5); float3 al = (h < .16 ? Glass(k, 3, 0, main_) : main_) * (.74 + .5 * h); if (abs(id.y + .5) < 1 && id.x > -4 && id.x < 0) al = Glass(k, 3, 0, main_) * (.8 + .4 * h); float hgt = saturate(-d / .5); float lit = (.75 + .55 * hgt) * (.85 + .3 * saturate(dot(normalize(float3(q * .5, 1)), L))); float3 c = al * lit * 1.45; c = lerp(c, al * .2, smoothstep(.70, .92, max(abs(in_.x), abs(in_.y))) * .85); c += pow(saturate(1 - length(q - float2(-.15, .26)) * 1.7), 4) * .8; c = lerp(c, float3(.018, .014, .03), smoothstep(-.09, -.03, d));
                float2 e = float2(q.x - .26, abs(q.y) - .36); float eye = length(e) - .245; c = lerp(c, float3(.02, .015, .03), smoothstep(aa, -aa, eye - .05)); c = lerp(c, float3(1.25, 1.22, 1.12), smoothstep(aa, -aa, eye)); c = lerp(c, float3(.01, .01, .02), smoothstep(aa, -aa, length(e - float2(.09, -.01)) - .135)); c = lerp(c, 1.6, smoothstep(aa, -aa, length(e - float2(.02, .06)) - .045));
                float2 u = float2(q.x - .85, q.y); float tl = .42 * tongue, tw = .05 + saturate(u.x - tl * .6) * .0; float fork = abs(u.y) - max(0, u.x - tl * .62) * .7; float tg = smoothstep(aa, -aa, max(abs(fork) - .045, max(-u.x - .2, u.x - tl))) * step(.02, tongue) * (1 - cover); return float4(lerp(c, float3(.75, .03, .06), tg), max(cover, tg));
            }
            half4 frag(V i) : SV_Target
            {
                int kind = (int)round(i.f.z); float2 p = i.os; if (kind == 1) return half4(Safe(Floor(i.ws)), 1);
                if (kind == 2) { float4 c = Body(p, i.f.y, (int)round(i.f.x), i.t.rgb); c.rgb = lerp(c.rgb, 1.3, i.f.w); return half4(Safe(c.rgb), c.a * i.t.a); }
                if (kind == 3) { float a = smoothstep(1, .35, abs(p.x)); return half4(.03, .02, .05, a * i.t.a); }
                if (kind == 4) { float4 c = Head(p, (int)round(i.f.x), i.t.rgb, i.f.y); c.rgb = lerp(c.rgb, 1.3, i.f.w); return half4(Safe(c.rgb), c.a * i.t.a); }
                if (kind == 5) { float2 q = p * 1.25; float g = max(abs(q.x), abs(q.y)); float aa = fwidth(q.x) + 1e-4; float d = length(max(abs(q) - .74, 0)) - .20; float cover = smoothstep(aa, -aa, d); float2 bev = sign(q) * smoothstep(.55, .86, abs(q)) * step(abs(q.yx), abs(q) + .02); bev = float2(bev.x * i.ax.x - bev.y * i.ax.y, bev.x * i.ax.y + bev.y * i.ax.x); float3 n = normalize(float3(bev * 1.1, 1)); float lit = .55 + 1.0 * saturate(dot(n, L)); float3 c = i.t.rgb * lit * 1.35; float2 f = q - .35 * float2(-i.ax.x - i.ax.y, i.ax.x - i.ax.y) * .8; c += pow(saturate(1 - length(f) * 1.3), 3) * 1.0; c += i.t.rgb * pow(saturate(1 - length(q + .30) * .9), 2) * .8; c = lerp(c, i.t.rgb * .22, smoothstep(.10, .18, d + .05) ); return half4(Safe(c), cover * i.t.a); }
                float r = length(p); if (kind == 6) return half4(i.t.rgb, i.t.a * smoothstep(1, .2, r)); float aa = fwidth(r) + 1e-4;
                if (kind == 7) { float a = frac(atan2(p.x, p.y) / 6.28318 + 1); float band = smoothstep(.055 + aa, .055 - aa, abs(r - .90)); float on = step(a, i.f.x); return half4(lerp(float3(.03, .02, .05), i.t.rgb * 1.5, on), band * i.t.a * lerp(.35, 1, on)); }
                if (kind == 8) { float disc = smoothstep(.98, .98 - aa * 1.5, r); float2 q = p * 1.25; float bolt = 0; { float2 z = q; z.x += z.y * .38; float up = step(abs(z.x - .10) , .20) * step(-.10, z.y) * step(z.y, .66), dn = step(abs(z.x + .10), .20) * step(z.y, .10) * step(-.66, z.y); bolt = max(up, dn); } float fill = step(p.y, i.f.x * 2 - 1); float3 c = lerp(float3(.05, .04, .08), float3(.85, .45, .05), fill * .9); c = lerp(c, float3(1, .92, .72), bolt); c = lerp(c, float3(1, .85, .5), smoothstep(.86 - aa, .86 + aa, r)); return half4(c * (1 + i.f.y * .5), disc * i.t.a); }
                if (kind == 9) { float a = atan2(p.y, p.x), u = (a / 3.14159 + 1) * .5; float x = abs(a) / 3.14159; float n = floor(x * 9), f = frac(x * 9) - .5; float w = .115 * sqrt(saturate(1 - 4 * f * f)); float leaf = smoothstep(w + aa, w - aa, abs(r - .72 - (fmod(n, 2) < 1 ? .09 : -.09))); leaf *= step(.06, x) * step(x, .97); return half4(i.t.rgb * (1.1 + .5 * f), leaf * i.t.a); }
                return half4(i.t.rgb, smoothstep(1, 1 - aa * 1.5, r) * i.t.a);
            }
            ENDHLSL
        }
    }
}
