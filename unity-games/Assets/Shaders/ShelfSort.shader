// A perfumer's shop in the evening. GROUND: the window with the sun going down, the roofs of the town, the boards. BOTTLE: a glass body of revolution from its outline: the sky seen through it upside down, coloured by the depth of what is in it, dark at the rim, with a stopper and a label. Without a word: light on wood, rings, sparks.
Shader "Sap/ShelfSort"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _SsNow, _SsView, _SsGrid; /* now: seconds, daylight 1 to 0, lamp 0 to 1, how much the boards show; view: height, sun x, sun y, horizon; grid: left, first board's top, row height, rows */
    static const float SLOT = 57, GAP = 8;
    /* the evening sky, also what the bottles see */
    float3 Sky(float2 p)
    {
        float d = _SsNow.y, u = saturate(p.y / _SsView.w); float3 t = d > .5 ? lerp(float3(.36, .10, .17), float3(.44, .25, .20), d * 2 - 1) : lerp(float3(.012, .020, .085), float3(.36, .10, .17), d * 2), b = d > .5 ? lerp(float3(.95, .28, .05), float3(1.0, .52, .15), d * 2 - 1) : lerp(float3(.22, .045, .10), float3(.95, .28, .05), d * 2);
        float3 c = lerp(t, b, u * u * (1.5 - .5 * u)); float2 s = p - _SsView.yz; float r = length(s); c += float3(1.0, .52, .16) * (.65 * exp(-r / 60) + .22 * exp(-r / 210)) * (.30 + .70 * saturate(d * 3)); return c;
    }
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Cull Off Blend SrcAlpha OneMinusSrcAlpha ZWrite Off ZTest Always
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling forcemaxcount:125 nolightprobe nolightmap
            #pragma multi_compile_local_fragment _ GROUND BOTTLE
            struct V { float4 cs : SV_POSITION; float2 px : TEXCOORD0; float2 p : TEXCOORD1; half4 c : COLOR; float4 f : TEXCOORD2; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _SsView.x * .5 - ws.y / .02); o.p = i.pos.xy * 2; o.cs = TransformWorldToHClip(ws); o.c = half4(Lin(t.rgb), t.a); return o; }
        #if defined(GROUND)
            float3 Wood(float2 p, float s) { float g = Noise3(float3(p.x * .012 + s * 7, p.y * .30, s)), f = Noise3(float3(p.x * .05, p.y * 1.3, s + 4)); return lerp(float3(.115, .040, .016), float3(.270, .110, .042), .55 * g + .45 * f); }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4, d = _SsNow.y; float3 c = Sky(p); float2 s = p - _SsView.yz;
                /* bands of cloud, lit from below */
                float n = Noise3(float3(p.x * .007 + _SsNow.x * .012, p.y * .030, 1)) * .65 + Noise3(float3(p.x * .022 + _SsNow.x * .02, p.y * .085, 5)) * .35; float cl = smoothstep(.50, .74, n) * saturate(1.15 - p.y / _SsView.w); c = lerp(c, c * float3(.62, .50, .60) + float3(.34, .11, .05) * d, cl * .7);
                float r = length(s); c = lerp(c, float3(2.3, 1.35, .55) * lerp(float3(1, .45, .25), float3(1, 1, 1), saturate(d * 1.6)), saturate(.5 - (r - 21) / w));
                /* the town: two rows of roofs */
                for (int k = 0; k < 2; k++) { float cw = k == 0 ? 37 : 53, x = p.x + k * 19, id = floor(x / cw), fx = x / cw - id, h0 = Hash21(float2(id, k + 3)), top = _SsView.w + (k == 0 ? -6 : 16) - 20 * h0 - (h0 > .5 ? 14 * (.5 - abs(fx - .5)) : 0) - (abs(fx - .3) < .06 && h0 < .4 ? 9 : 0); float in_ = saturate(.5 + (p.y - top) / w); float3 roof = lerp(float3(.020, .012, .030), float3(.20, .070, .055), d * (k == 0 ? 1 : .55)); float2 q = float2(frac(x / 9), frac((p.y - top - 9) / 13)); float lit = step(.80, Hash21(floor(float2(x / 9, (p.y - top - 9) / 13)) + k * 17)) * step(abs(q.x - .5), .22) * step(abs(q.y - .5), .25) * step(9, p.y - top) * saturate(1.3 - d * 2); c = lerp(c, roof + lit * float3(1.1, .55, .16), in_); }
                /* the frame of the window */
                float by = fmod(p.y + 40, 172) - 86; float bar = min(abs(by) - 3.2, abs(p.x - 361) - 3.0); float ba = saturate(.5 - bar / w); c = lerp(c, Wood(p.yx, 2) * (.35 + .5 * d) + float3(.30, .12, .03) * d * smoothstep(-3.2, -1.5, bar), ba * .92);
                /* the boards, the posts, and the dark back of the shelf that lets the window through */
                float4 g = _SsGrid; float wide = SLOT * 6 + GAP; float2 q = p - g.xy; float row = floor(q.y / g.z), yy = q.y - row * g.z, light = .30 + .85 * d + .55 * _SsNow.z; float e = saturate(.5 + (_SsNow.w * 420 - p.x) / 30) * step(-8, q.x) * step(q.x, wide + 8);
                if (e > 0 && row > -1.5 && row < g.w)
                {
                    float in2 = step(-5, q.x) * step(q.x, wide + 5); { float back = in2 * (row < -.5 ? step(13, yy) : row < g.w - 1.5 ? 1 : step(yy, 0)); c = lerp(c, c * float3(.40, .32, .34), e * back); } if (row > -.5) { float3 wd = Wood(p + row * 31, row); c = lerp(c, c * (.40 + .037 * min(yy - 13, 16)), e * in2 * step(13, yy) * step(yy, 29)); float bd = max(yy - 13, -yy); float3 bc = wd * light * (yy < 3 ? 2.4 : 1.15 - .05 * yy) + (yy < 1.4 ? float3(.55, .25, .08) * d : 0); c = lerp(c, bc, e * saturate(.5 - bd / w)); }
                    float mid = abs(q.x - SLOT * 3 - GAP * .5) - 3, side = min(abs(q.x + 2.5) - 2.8, abs(q.x - wide - 2.5) - 2.8), po = min(mid, side); if ((row > -.5 ? row < g.w - 1.5 : yy > 10) || yy < 0) c = lerp(c, Wood(p.yx, 9) * light * (1.3 + .25 * po), e * saturate(.5 - po / w)); if (row < -.5) { float cb = abs(yy - 8) - 5; c = lerp(c, Wood(p + 99, 3) * light * (yy < 5 ? 2.0 : 1.1), e * saturate(.5 - cb / w)); }
                }
                /* the room in front is dark, and a lamp is lit when the sun goes */
                float vx = abs(p.x - 206) / 206, vy = p.y / _SsView.x; c *= 1 - .30 * vx * vx - .35 * smoothstep(.80, 1.05, vy); c += float3(.115, .052, .014) * _SsNow.z * exp(-length((p - float2(206, 90)) * float2(1, .55)) / 230) * 1.6;
                return half4(Safe(c), 1);
            }
        #elif defined(BOTTLE)
            /* outline: half width of the body, height of the shoulder, half width of the neck, top of the neck; form (0 round shoulders, 1 ball, 2 cone, 3 cut, 4 drop, 5 gourd), stopper (0 cork, 1 glass ball, 2 brass, 3 glass drop), its half width, how full */
            static const float4 SH[12] = { float4(.80,.40,.20,.72), float4(.60,.56,.24,.78), float4(.86,.62,.17,.76), float4(.72,.52,.22,.70), float4(.84,.60,.15,.74), float4(.74,.36,.17,.72), float4(.52,.66,.20,.80), float4(.88,.44,.18,.66), float4(.66,.50,.34,.70), float4(.80,.46,.26,.64), float4(.64,.70,.14,.80), float4(.58,.44,.18,.82) };
            static const float4 ST[12] = { float4(1,1,.30,.50), float4(0,0,.22,.52), float4(2,0,.18,.40), float4(3,2,.27,.50), float4(4,3,.24,.48), float4(5,1,.24,.56), float4(3,1,.28,.60), float4(1,3,.27,.40), float4(0,2,.40,.46), float4(3,3,.30,.42), float4(4,2,.20,.44), float4(5,0,.17,.60) };
            float Prof(int k, float v)
            {
                float4 b = SH[k]; float s = ST[k].x, r; if (s < .5) r = lerp(b.z, b.x, 1 - smoothstep(b.y, b.y + .16, v)); else if (s < 1.5) { float q = (v - b.y * .5) / (b.y * .56); r = b.x * sqrt(saturate(1 - q * q)); } else if (s < 2.5) r = lerp(b.x, b.z, pow(saturate(v / b.y), 1.15)); else if (s < 3.5) r = lerp(b.x, b.z, smoothstep(b.y, b.y + .05, v)); else if (s < 4.5) r = b.x * sin(3.14159 * pow(saturate(v / b.y * .97 + .015), .62)); else { float q = (v - .20) / .235, e = (v - .53) / .15; r = max(b.x * sqrt(saturate(1 - q * q)), b.x * .56 * sqrt(saturate(1 - e * e))); }
                float nk = b.z + .07 * smoothstep(b.w - .055, b.w - .035, v); float e2 = r - nk, h = saturate(.5 + .5 * e2 / .10); float top = lerp(nk, r, h) + .10 * h * (1 - h) * .5; float base = max(top, b.x * .58 * step(v, .045)); return lerp(base, base * sqrt(saturate(1 - pow(1 - v / .035, 2))) * .25 + base * .75, step(v, .035));
            }
            float Sign_(int k, float2 q)
            {
                float r = length(q), a = atan2(q.x, q.y); if (k == 0) return r - .55; if (k == 1) return abs(r - .52) - .17; if (k == 2) return max(q.y * -1 - .42, dot(float2(abs(q.x), q.y), float2(.87, .5)) - .42); if (k == 3) return max(abs(q.x), abs(q.y)) - .50; if (k == 4) return r - .42 - .26 * cos(a * 5); if (k == 5) return max(r - .66, .56 - length(q - float2(.32, .16))); if (k == 6) return abs(q.x) + abs(q.y) - .70; if (k == 7) { float2 h = float2(abs(q.x), q.y + .10); return min(length(h - float2(.27, .24)) - .31, max(dot(h, float2(.74, -.67)) - .33, h.y - .22)); } if (k == 8) return min(abs(q.x), abs(q.y)) < .17 && r < .72 ? -1 : 1; if (k == 9) return min(length(q - float2(-.36, 0)), length(q - float2(.36, 0))) - .28; if (k == 10) return max(length(q - float2(.38, 0)) - .74, length(q + float2(.38, 0)) - .74); return abs(q.y + .24 * sin(q.x * 6)) - .16 + step(.7, abs(q.x));
            }
            half4 frag(V i) : SV_Target
            {
                int k = (int)(i.f.x + .5); float X = i.p.x * 1.18, v = i.p.y * .54 + .50, wv = fwidth(v) + 1e-4, wx = fwidth(X) + 1e-4; float4 b = SH[k], st = ST[k]; float hpx = i.f.w, dim = i.f.y, flash = i.f.z, d = _SsNow.y; float3 T = i.c.rgb;
                float r = max(.02, Prof(k, v)), dr = (Prof(k, v + .012) - Prof(k, v - .012)) / .024 * 28 / hpx; float nx = X / r, cut = st.x > 2.5 && st.x < 3.5 ? 1 : 0; if (cut > .5) { float f = nx * 2.0; nx = clamp((floor(f + .5) + .18 * (f - floor(f + .5))) / 2.0, -.98, .98); } float nz = sqrt(saturate(1 - nx * nx)); float3 N = normalize(float3(nx, -dr * .8, nz + .05));
                float body = saturate(.5 - (abs(X) - r) / wx) * saturate(.5 - (v - b.w) / wv) * saturate(.5 + v / wv);
                float lvl = st.w + .012 * nz + .010 * sin(_SsNow.x * 2.1 + k * 1.7 + X * 2) ; float wet = saturate(.5 - (v - lvl) / wv) * step(.035, v);
                float3 see = Sky(i.px + float2(-N.x * 95, N.y * 60 - 14)); float lum = .55 + .45 * saturate(d * 1.5) + .25 * _SsNow.z; float depth = lerp(.22, .55 + 1.25 * nz * r, wet); float3 tr = pow(max(T, .004), depth); float3 c = see * tr * lerp(.80, 1.30, wet) + T * .20 * lum * wet; c *= lerp(1, .62 + .75 * saturate(v / st.w), wet);
                /* light gathers on the far side of a full bottle */
                float ca = exp(-(pow(nx + .42, 2) * 7 + pow((v - st.w * .42) * 5.2, 2))); c += T * ca * wet * 1.15 * lum; c *= lerp(.07, 1, smoothstep(.06, .60, nz)); c += (T * .5 + .5) * .20 * lum * smoothstep(.55, .16, nz) * smoothstep(.05, .22, nz);
                c += float3(1, .86, .62) * .50 * lum * saturate(.5 - (abs(v - lvl) - wv) / (wv * 1.5)) * nz; if (k == 8) c = float3(.86, .78, .66) * (.24 + .62 * nz) * lum + ca * float3(.5, .28, .1) * lum; if (k == 9) c = c * .55 + float3(.10, .09, .15) * nz;
                /* the lamp and the panes of the shop, mirrored */
                float hi = smoothstep(.09, .04, abs(nx + .56)) * smoothstep(.06, .12, v) * smoothstep(b.w, b.w - .1, v) * .55 + smoothstep(.05, .02, abs(nx - .66)) * smoothstep(.10, .2, v) * smoothstep(b.y, b.y - .1, v) * .22; c += float3(1, .90, .74) * hi * (.55 + .35 * lum); c *= 1 - .45 * smoothstep(.05, 0, v);
                /* the label: paper, a thin line, the sign of the house */
                float2 lq = float2(X / (cut > .5 ? 1 : max(.4, nz * .25 + .75)), (v - st.w * .48) * hpx / 28); float lr = min(.44, b.x * .60); float lb = (length(lq) - lr) * 1; float la = saturate(.5 - lb / wx); float3 pap = float3(.92, .80, .58) * (.38 + .50 * lum) * (.75 + .25 * nz); pap = lerp(pap, pap * .32, saturate(.5 - (abs(lb + .055) - .014) / wx)); float sg = Sign_(k, lq / lr * 1.55); pap = lerp(pap, lerp(T, float3(.03, .015, .02), k == 8 || k == 2 ? .85 : .55) * .5, saturate(.5 - sg / (wx / lr * 1.55))); c = lerp(c, pap, la * body);
                /* the stopper */
                float2 q = float2(X, (v - b.w) * hpx / 28); float sw = st.z, sd; float3 sc; if (st.y < .5) { sd = max(abs(q.x) - sw - .05 * q.y, abs(q.y - .14) - .30); sc = lerp(float3(.30, .13, .05), float3(.62, .34, .14), Noise3(float3(q * 14, k))) * (.45 + .6 * lum) * (.55 + .5 * sqrt(saturate(1 - pow(q.x / sw, 2)))); }
                else if (st.y < 1.5) { float2 o = q - float2(0, sw * .95); float R = length(o); sd = min(R - sw, max(abs(q.x) - sw * .45, abs(q.y) - .10)); float z = sqrt(saturate(1 - R * R / sw / sw)); sc = Sky(i.px + float2(-o.x, o.y) / sw * 60) * pow(max(T, .01), .5) * (.45 + .65 * z) + smoothstep(.10, .04, length(o / sw - float2(-.35, .38)) - .10) * .8; }
                else if (st.y < 2.5) { sd = max(abs(q.x) - sw, abs(q.y - .13) - .20); float u = q.x / sw, z = sqrt(saturate(1 - u * u)); sc = float3(.95, .52, .14) * (.12 + .55 * z + 1.1 * exp(-pow((u + .45) * 5, 2)) + .4 * exp(-pow((u - .55) * 7, 2))) * (.45 + .6 * lum) * (.8 + .2 * step(.5, frac(u * 5))); }
                else { float u = saturate(q.y / .78); float rr = sw * sin(3.14159 * pow(u * .96 + .03, .75)); sd = max(abs(q.x) - rr, max(-q.y, q.y - .78)); float nn = q.x / max(rr, .02); sc = Sky(i.px + float2(-nn, 0) * 70) * pow(max(T, .01), .6) * (.4 + .7 * sqrt(saturate(1 - nn * nn))) + smoothstep(.12, .05, abs(nn + .45)) * .45; }
                float sa = saturate(.5 - sd / wx); float a = max(body, sa); c = lerp(c, sc, sa * (1 - body * step(v, b.w - .02)));
                /* the row behind stands in the shade; a ring of light on one that is chosen or packed */
                c = lerp(c, c * float3(.15, .11, .13) + T * .022 + .006, dim); c = lerp(c, float3(1.5, 1.22, .74), flash * (.06 + .80 * pow(1 - nz, 2)) * a); c += float3(.35, .22, .08) * flash * .3; return half4(Safe(c), a * i.c.a);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float2 p = i.p; float r = length(p), k = i.f.z, w = fwidth(r) + 1e-4; if (k < .5) return half4(i.c.rgb, i.c.a * saturate(.5 - (r - .96) / w)); if (k < 1.5) return half4(i.c.rgb, i.c.a * saturate(.5 - (abs(r - .88) - i.f.x) / w));
                if (k < 2.5) { float a = saturate(1 - r); return half4(i.c.rgb * 1.3, i.c.a * a * a); } /* light through glass */
                if (k < 3.5) { float2 e = abs(p) * i.f.xy, h = i.f.xy; float2 q = e - h + 5; float dd = length(max(q, 0)) + min(max(q.x, q.y), 0) - 5; float wd = fwidth(dd) + 1e-4; float3 c = lerp(i.c.rgb, float3(.95, .56, .18) * (.65 + .5 * p.y), saturate(.5 + (dd + 3) / wd)); return half4(c, i.c.a * saturate(.5 - dd / wd)); } /* a plate with a brass rim */
                float an = atan2(p.y, p.x); float s = pow(abs(cos(an * 2)), 30) * saturate(1 - r) + exp(-r * r * 40); return half4(i.c.rgb * 1.6, i.c.a * saturate(s)); /* a spark */
            }
        #endif
            ENDHLSL
        }
    }
}
