// An orchard in the late morning: a branch, a table, a glass jar and ripe fruit. BACK: the trees out of focus, the table, the back of the jar. FRUIT: a ball that rolls, eleven skins, or gold. JAR: the glass in front of the fruit. Without a word: branch, leaves, stalk, drops of juice, rings, glints, the line.
Shader "Sap/FruitDrop"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _FdNow, _FdJar, _FdView; /* now: seconds, danger 0 to 1, gold in the jar 0 to 1, -; jar: left, right, floor, rim (in points); view: height, table's edge, branch, line */
    static const float3 SUN = float3(-.46, .66, .59);
    float Leaf(float2 q) { q.x = abs(q.x); return length(q + float2(.62, 0)) - 1.18; } /* a pointed leaf, 2 high, about 1.1 wide */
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
            #pragma multi_compile_local_fragment _ BACK FRUIT JAR
            struct V { float4 cs : SV_POSITION; float2 px : TEXCOORD0; float2 p : TEXCOORD1; half4 c : COLOR; float4 f : TEXCOORD2; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _FdView.x * .5 - ws.y / .02); o.p = i.pos.xy * 2; o.cs = TransformWorldToHClip(ws); o.c = half4(Lin(t.rgb), t.a); return o; }
        #if defined(BACK)
            /* discs of light between the leaves, out of focus */
            float3 Discs(float2 p, float cell, float s, float3 c, float3 add) { float2 g = floor(p / cell); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { float2 k = g + float2(x, y); float h = Hash21(k + s), h2 = Hash21(k * 1.7 + s + 9); float2 o = (k + .5 + (float2(h, h2) - .5) * .9) * cell; float r = cell * (.22 + .30 * h2), d = length(p - o); c += add * saturate((r - d) / 5) * (.55 + .45 * smoothstep(r * .6, r, d)) * step(.52, h) * (h - .4); } return c; }
            float3 Wood(float2 p, float s) { float g = Noise3(float3(p.x * .010 + s * 7, p.y * .28, s)), f = Noise3(float3(p.x * .06, p.y * 1.5, s + 4)); return lerp(float3(.245, .120, .050), float3(.520, .300, .140), .6 * g + .4 * f); }
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float tb = _FdView.y, u = saturate(p.y / tb), w = fwidth(p.x) + 1e-4;
                /* trees and the light behind them */
                float n = Noise3(float3(p * .0075, 1)) * .6 + Noise3(float3(p * .021, 4)) * .4; float3 c = lerp(float3(.045, .165, .035), float3(.36, .58, .14), smoothstep(.28, .75, n + .18 * u)); c = lerp(c, float3(.95, .93, .62), saturate(.78 * exp(-length((p - float2(70, tb * .44)) * float2(1, .9)) / 150))); c = lerp(c, float3(.30, .44, .12), smoothstep(.80, 1, u) * .7);
                c = Discs(p, 74, 3, c, float3(.34, .38, .13)); c = Discs(p + 31, 47, 11, c, float3(.24, .30, .12));
                /* the table: boards that run away from the eye */
                float y = p.y - tb; if (y > -1)
                {
                    float dep = (y + 34) / 200, x = (p.x - 206) / (.62 + dep * .75) + 206, id = floor(x / 92), fx = x / 92 - id; float3 wd = Wood(float2(y * 1.4 / (.6 + dep), x), id + 2) * (.90 + .22 * Hash21(float2(id, 3))); float gap = min(fx, 1 - fx) * 92 * (.62 + dep * .75); wd *= lerp(.25, 1, saturate(gap / 2.2)); wd *= 1.12 - .30 * dep;
                    /* leaf shadows, and the jar's own: dark near the glass, with the light it gathers */
                    float sh = Noise3(float3(p.x * .018 + .3 * sin(_FdNow.x * .5), y * .045, 7)); wd *= lerp(.62, 1.12, smoothstep(.36, .62, sh)); float2 j = float2((p.x - (_FdJar.x + _FdJar.y) * .5 - 26) / ((_FdJar.y - _FdJar.x) * .56), (p.y - _FdJar.z - 9) / 30); float jr = length(j); wd *= 1 - .62 * smoothstep(1.15, .45, jr); wd += float3(.42, .30, .10) * exp(-6 * abs(jr - .62)) * smoothstep(.1, .5, j.x) * .5;
                    c = lerp(c, wd, saturate(y / w + .5)); c += float3(.5, .38, .18) * saturate(1 - abs(y - 1) / 1.6) * .35;
                }
                /* the back of the jar: a little lighter and greener than what is behind it */
                float2 hs = float2((_FdJar.y - _FdJar.x) * .5 + 5, (_FdJar.z - _FdJar.w) * .5 + 3), q = p - float2((_FdJar.x + _FdJar.y) * .5, (_FdJar.z + _FdJar.w) * .5 + 3); float2 e = abs(q) - hs + 20; float d = length(max(e, 0)) + min(max(e.x, e.y), 0) - 20; float ins = saturate(.5 - d / w); c = lerp(c, c * float3(.70, .80, .78) + float3(.085, .125, .115), ins); c += float3(.30, .38, .34) * ins * exp(-(hs.x - abs(q.x)) / 9) * .35;
                float ell = length((p - float2((_FdJar.x + _FdJar.y) * .5, _FdJar.w)) / float2(hs.x, 11)); c += float3(.25, .32, .30) * saturate(1 - abs(ell - 1) * 7) * .5;
                return half4(Safe(c), 1);
            }
        #elif defined(FRUIT)
            float Ax(float3 m) { return acos(clamp(dot(m, float3(0, .60, .80)), -1, 1)); } /* angle from the stalk */
            float An(float3 m) { return atan2(m.x, dot(m, float3(0, .80, -.60))); }
            /* colour in rgb, gloss in a */
            float4 Skin(float k, float3 m)
            {
                float d = Ax(m), a = An(m), n = Noise3(m * 3 + k * 7), f = Noise3(m * 14 + k); float3 c; float g;
                if (k < 1.5) { c = lerp(float3(.62, .008, .02), float3(.30, .002, .012), smoothstep(.3, .9, n)); c = lerp(c, float3(.10, .004, .006), smoothstep(.34, .10, d)); g = 1; }
                else if (k < 2.5) { c = lerp(float3(.045, .070, .260), float3(.190, .270, .560), smoothstep(.25, .8, n * .7 + f * .3)); float st = .34 + .10 * cos(a * 5); c = lerp(c, float3(.030, .035, .110), smoothstep(st + .05, st - .05, d)); c = lerp(c, float3(.10, .13, .32), smoothstep(.20, .12, d)); g = .25; }
                else if (k < 3.5) { c = lerp(float3(.98, .50, .09), float3(.95, .20, .04), smoothstep(.35, .8, n + m.x * .3)); c *= 1 - .45 * exp(-abs(a) * 16) * smoothstep(2.0, .3, d); c = lerp(c, float3(.30, .13, .03), smoothstep(.20, .06, d)); g = .2; }
                else if (k < 4.5) { c = lerp(float3(.16, .42, .015), float3(.42, .66, .06), n) * (.86 + .28 * f); c = lerp(c, float3(.52, .60, .16), smoothstep(.34, .10, d)); c = lerp(c, float3(.13, .18, .03), smoothstep(.10, .05, d)); g = .8; }
                else if (k < 5.5) { c = lerp(float3(.160, .015, .150), float3(.360, .110, .420), smoothstep(.35, .85, n * .7 + f * .3)); c *= 1 - .5 * exp(-abs(a) * 18) * smoothstep(2.4, .3, d); c = lerp(c, float3(.05, .02, .03), smoothstep(.18, .06, d)); g = .45; }
                else if (k < 6.5) { float po = Noise3(m * 26); c = lerp(float3(1, .27, .008), float3(1, .42, .03), n) * (.80 + .30 * smoothstep(.25, .6, po)); float st = .17 + .06 * cos(a * 5); c = lerp(c, float3(.16, .25, .03), smoothstep(st + .03, st - .03, d)); g = .7; }
                else if (k < 7.5) { float s = Noise3(float3(cos(a) * 9, sin(a) * 9, d * 1.3)); c = lerp(float3(.70, .012, .015), float3(.92, .42, .07), smoothstep(.56, .88, s * .75 + .35 * n)); c = lerp(c, float3(.55, .50, .08), smoothstep(.52, .16, d + .12 * s)); c = lerp(c, float3(.10, .05, .01), smoothstep(.14, .05, d)); g = 1; }
                else if (k < 8.5) { float s = Noise3(float3(a * 9, d * 3, 2)) * .6 + Noise3(float3(a * 24, d * 5, 5)) * .4; c = lerp(float3(.085, .034, .012), float3(.38, .19, .080), s); float e = 9; for (int q = 0; q < 3; q++) { float t = q * 2.094 + 1.57; e = min(e, length(float2(d * sin(a), d * cos(a)) - .27 * float2(cos(t), sin(t)))); } c = lerp(c, float3(.022, .010, .006), smoothstep(.13, .085, e)); g = .05; }
                else if (k < 9.5) { float s = cos(a * 11 + 1.2 * n); c = lerp(float3(.95, .52, .010), float3(1, .74, .06), .5 + .5 * s) * (.92 + .16 * f); c = lerp(c, float3(.48, .46, .07), smoothstep(.30, .08, d)); g = .6; }
                else if (k < 10.5) { float net = min(abs(Noise3(m * 8 + 3) - .5), abs(Noise3(m * 8.7 + 17) - .5)); float rib = cos(a * 10); c = lerp(float3(.42, .40, .12), float3(.24, .36, .11), smoothstep(-.5, -1, rib)); c = lerp(c, float3(.78, .66, .40), smoothstep(.085, .025, net) * .85); c = lerp(c, float3(.30, .27, .10), smoothstep(.18, .06, d)); g = .12; }
                else { float s = cos(a * 7 + 2.6 * (Noise3(m * 5 + 2) - .5) + 1.1 * (Noise3(m * 15) - .5)); c = lerp(float3(.018, .105, .022), float3(.27, .50, .10), smoothstep(-.05, .45, s)) * (.88 + .24 * f); c = lerp(c, float3(.40, .38, .14), smoothstep(.14, .06, d)); g = .75; }
                return float4(c, g);
            }
            half4 frag(V i) : SV_Target
            {
                /* f: kind, turn, gold's strength (1 fresh, 0 gone, below 0 none), flash */
                float2 q = i.p * 1.5; float R = length(q), w = fwidth(q.x) + 1e-4, au = i.f.z; float cover = saturate(.5 + (1 - R) / w);
                float ha = au > -.5 ? exp(-max(0, R - 1) * 7) * saturate(1 - (R - 1) / .5) * (.75 + .2 * sin(_FdNow.x * 7)) * saturate(au * 5) : 0; if (cover <= 0) return half4(float3(1.7, 1.05, .25), ha * i.c.a * saturate(1.5 - max(abs(i.p.x), abs(i.p.y))));
                float z = sqrt(saturate(1 - R * R)); float3 n = float3(q.x, q.y, z); float cs = cos(i.f.y), sn = sin(i.f.y); float3 m = float3(cs * q.x + sn * q.y, cs * q.y - sn * q.x, z); float4 sk = Skin(i.f.x, m); float3 al = sk.rgb; float g = sk.a;
                float dif = dot(n, SUN), lit = smoothstep(-.35, 1, dif), rim = pow(1 - z, 3); float3 c = al * (float3(1.95, 1.72, 1.32) * lit * lit + lerp(float3(.20, .17, .10), float3(.30, .42, .36), n.y * .5 + .5)); c += al * al * float3(1.1, .7, .3) * smoothstep(.45, -.55, dif) * rim * 1.3;
                /* the window of light in it, and the sky along the edge */
                float3 r = reflect(float3(0, 0, -1), n); float sp = pow(saturate(dot(r, SUN)), 46), br = pow(saturate(dot(r, SUN)), 7); c += float3(1.5, 1.4, 1.15) * (sp * g * 1.5 + br * .10 * (.3 + g)) + float3(.34, .48, .40) * rim * (.20 + .45 * g) * saturate(n.y + .7); c *= lerp(.50, 1, saturate(z * 2.6));
                if (au > -.5) { float y = r.y * .8 + .35 * r.x + .25 * (Noise3(m * 5) - .5); float3 e = lerp(float3(.42, .190, .006), float3(1.15, .68, .03), smoothstep(-.75, .10, y)); e = lerp(e, float3(1.75, 1.25, .22), smoothstep(.28, .75, y)); e = lerp(e, float3(.62, .30, .01), smoothstep(-.10, -.02, y) * smoothstep(.10, .03, y) * .6); float sw = frac(_FdNow.x * .45) * 4 - 2; float3 sh = float3(1.5, 1.2, .6) * exp(-pow((q.x + q.y * .5 - sw) * 5, 2)); e += sh; e += 1.2 * sp; float dk = 1 - .62 * saturate(1 - abs(R - .74) / .055); e *= dk; float on = saturate(au * 6); c = lerp(c, e, on * lerp(.12, 1, smoothstep(.70, .76, R))) + sh * .45 * on; } /* gold is a broad rim and a moving light; the middle keeps the fruit's own skin, so its twin can be told */
                c = lerp(c, float3(1.6, 1.5, 1.3), i.f.w); return half4(lerp(float3(1.7, 1.05, .25), Safe(c), cover), i.c.a * max(cover, ha));
            }
        #elif defined(JAR)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4; float2 mid = float2((_FdJar.x + _FdJar.y) * .5, (_FdJar.z + _FdJar.w) * .5 + 5), hs = float2((_FdJar.y - _FdJar.x) * .5 + 10, (_FdJar.z - _FdJar.w) * .5 + 5), q = p - mid; float2 e = abs(q) - hs + 26; float d = length(max(e, 0)) + min(max(e.x, e.y), 0) - 26; if (q.y < 0) d = abs(q.x) - hs.x; float up = saturate(.5 + (p.y - _FdJar.w) / w);
                float in_ = saturate(.5 - d / w) * up, wall = saturate(.5 + (d + 10) / w) * in_; float s = q.x / hs.x; float3 c = float3(.80, .92, .88); float a = 0;
                /* the wall: thick glass, bright at its two faces */
                a = wall * .20; a = max(a, in_ * saturate(1 - abs(d + 1.5) / 1.6) * .75); a = max(a, in_ * saturate(1 - abs(d + 9.5) / 1.3) * .42);
                /* light on the round front */
                float yy = saturate((p.y - _FdJar.w - 14) / 14) * saturate((_FdJar.z - 10 - p.y) / 22); float st = saturate(1 - abs(s + .80) / .045) * .50 + saturate(1 - abs(s + .68) / .018) * .30 + saturate(1 - abs(s - .86) / .030) * .24; a = max(a, st * yy * in_); a = max(a, .055 * in_ * smoothstep(-.2, -1, s));
                /* the thick foot */
                float ft = saturate(1 - abs(p.y - _FdJar.z - 5) / 5) * in_; a = max(a, ft * (.30 + .25 * sin(p.x * .05 + 1)));
                /* the lip: a flat ring seen a little from above */
                float2 l = (p - float2(mid.x, _FdJar.w)) / float2(hs.x + 5, 13); float lr = length(l), lw = fwidth(l.y) + 1e-4; float lip = saturate(.5 + (1.03 - lr) / lw) * saturate(.5 + (lr - .86) / lw) * (l.y > 0 ? 1 : .55); a = max(a, lip * (.55 + .35 * smoothstep(.2, -.8, l.x))); c = lerp(c, float3(1.25, 1.3, 1.22), saturate(lip + st));
                c = lerp(c, float3(1.6, .22, .10), _FdNow.y * .75 * (.6 + .4 * sin(_FdNow.x * 14))); a = max(a, _FdNow.y * .20 * in_ * smoothstep(90, 0, abs(p.y - _FdView.w))); return half4(c, a * i.c.a);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                float2 q = i.p; float k = i.f.z, w = fwidth(q.x) + 1e-4, wy = fwidth(q.y) + 1e-4;
                if (k < .5) { float l = length(q); return half4(i.c.rgb * (1.1 + .7 * saturate(q.y - q.x) - .3 * l), i.c.a * saturate(.5 + (1 - l) / w)); } /* a drop of juice */
                if (k < 1.5) { float2 l = q * float2(1, 1); float d = Leaf(float2(l.x * 1.12, l.y)); float v = abs(q.x + .05 * q.y) , ri = abs(frac((q.y - abs(q.x) * .9) * 3.2) - .5); float3 c = i.c.rgb * (.75 + .5 * saturate(-q.x * .8 + q.y * .4 + .4)); c = lerp(c, c * 1.5 + .03, saturate(1 - v / .05)); c *= .88 + .24 * smoothstep(.02, .12, ri); return half4(c, i.c.a * saturate(.5 - d / max(w, wy))); } /* a leaf */
                if (k < 2.5) { float b = abs(q.y + .12 * sin(i.px.x * .021)) - .72 + .10 * Noise3(float3(i.px.x * .05, 1, 2)); float g = Noise3(float3(i.px.x * .035, i.px.y * .42, 3)); float3 c = lerp(float3(.075, .038, .018), float3(.30, .18, .095), g) * (.55 + .75 * saturate(.6 + q.y)); return half4(c, saturate(.5 - b / wy)); } /* the branch */
                if (k < 3.5) { float R = length(q); float d = abs(R - .86) - i.f.x; return half4(i.c.rgb, i.c.a * saturate(.5 - d / w)); } /* a ring */
                if (k < 4.5) { float d = min(abs(q.x), abs(q.y)); float v = saturate(1 - length(q)) * exp(-d * 13) + exp(-length(q) * 9); return half4(i.c.rgb * 1.6, i.c.a * saturate(v)); } /* a glint */
                if (k < 5.5) { float da = abs(frac(i.px.x / 17) - .5); float a = saturate((.30 - da) * 17 / 1.2) * saturate(.5 - (abs(q.y) - .5) / wy); return half4(i.c.rgb, i.c.a * a); } /* the line */
                if (k < 6.5) { float R = length(q), an = atan2(q.x, q.y) / 6.2831853 + .5; float d = abs(R - .86) - .09; float on = step(frac(an + .5), i.f.x); return half4(lerp(float3(.03, .02, .015), i.c.rgb, on), i.c.a * saturate(.5 - d / w) * lerp(.45, 1, on)); } /* a clock that runs down */
                return half4(i.c.rgb, i.c.a * saturate(.5 - (abs(q.x) - .7) / w)); /* a stalk */
            }
        #endif
            ENDHLSL
        }
    }
}
