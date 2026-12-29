// A quiz show cut out of paper. GROUND: the two fields, orange and teal, divided by a slanting line, under two show lamps. HEAD: you (0) and the eight rivals: one head and shoulders, only ears, beak, mane, shell and colour differ; _Fx.w is who + 16 times the face (0 calm, 1 glad, 2 sad, 3 thinking, 4 still in the dark). Without a word, by _Fx.z: 0 a paper card (_Fx.w its line), 1 a sign, 3 a flat strip.
Shader "Sap/QuizDuel"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _QdView; /* height, seconds, where the line is, blink */
    #define SRGB(r, g, b) Lin(half3(r, g, b) / 255)
    #define INK SRGB(23, 38, 43)
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float Seg(float2 p, float2 a, float2 b) { float2 d = b - a, q = p - a; return length(q - d * saturate(dot(q, d) / dot(d, d))); }
    float Cone(float2 p, float2 a, float2 b, float ra, float rb) { float2 d = b - a, q = p - a; float h = saturate(dot(q, d) / dot(d, d)); return length(q - d * h) - lerp(ra, rb, h); }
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
            #pragma multi_compile_local_fragment _ GROUND HEAD
            struct V { float4 cs : SV_POSITION; float2 px : TEXCOORD0; float2 q : TEXCOORD1; half4 c : COLOR; float4 f : TEXCOORD2; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _QdView.x * .5 - ws.y / .02); o.q = i.pos.xy * o.f.xy; o.cs = TransformWorldToHClip(ws); o.c = half4(Lin(t.rgb), t.a); return o; }
        #if defined(GROUND)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4, mid = _QdView.x * .5, x = p.x - _QdView.z + (p.y - mid) * .16; /* the slant */
                float side = saturate(.5 + x / w); float3 l = SRGB(255, 107, 53), t = SRGB(11, 122, 117);
                /* broad paper stripes along the slant, a little lighter; each field moves toward the other */
                float st = frac((x - _QdView.y * 5) / 92), st2 = frac((x + _QdView.y * 5) / 92); float aw = w / 92; l *= 1 + .075 * saturate((abs(st - .5) - .25) / aw + .5); t *= 1 + .16 * saturate((abs(st2 - .5) - .25) / aw + .5);
                float3 c = lerp(l, t, side); /* two show lamps from above */
                float2 a = p - float2(60, -60), b = p - float2(352, -60); float la = smoothstep(.30, .22, abs(a.x / max(a.y, 1) - .22)), lb = smoothstep(.30, .22, abs(b.x / max(b.y, 1) + .22)); c *= 1 + .13 * (la + lb) * smoothstep(_QdView.x * .95, 40, p.y);
                /* the torn white edge between them */
                float e = abs(x + 1.2 * sin(p.y * .21) + .8 * sin(p.y * .53)) - 4; c = lerp(c, INK, .20 * smoothstep(12, 0, abs(x - 5))); c = lerp(c, SRGB(255, 248, 234), saturate(.5 - e / w)); return half4(Safe(c), 1);
            }
        #elif defined(HEAD)
            half4 frag(V i) : SV_Target
            {
                float s = i.f.x * .5; float2 p = i.q / s; float w = fwidth(p.x) + 1e-4, ol = clamp(2.6 / s, .045, .075); int id = (int)(i.f.w + .5), face = id / 16, who = id - face * 16; bool dark = face == 4; float2 m = float2(abs(p.x), p.y); float4 o = 0; float3 c;
                #define LAY(dd, col) { float d_ = dd; float al = saturate(.5 - (d_ - ol) / w); c = lerp(INK, col, saturate(.5 - d_ / w)); o.rgb = lerp(o.rgb, c, al); o.a = al + o.a * (1 - al); }
                #define DAB(dd, col) { o.rgb = lerp(o.rgb, col, saturate(.5 - (dd) / w)); }
                float3 fur = SRGB(255, 210, 63), coat = SRGB(255, 248, 234), two = SRGB(255, 176, 32); if (who == 1) { fur = SRGB(98, 190, 245); coat = SRGB(214, 72, 62); } else if (who == 2) { fur = SRGB(250, 226, 214); two = SRGB(245, 150, 165); coat = SRGB(120, 92, 190); } else if (who == 3) { fur = SRGB(140, 200, 104); two = SRGB(150, 104, 52); coat = SRGB(240, 200, 90); } else if (who == 4) { fur = SRGB(240, 128, 48); two = SRGB(255, 246, 232); coat = SRGB(44, 92, 160); } else if (who == 5) { fur = SRGB(244, 186, 98); two = SRGB(150, 70, 28); coat = SRGB(200, 48, 58); } else if (who == 6) { fur = SRGB(172, 156, 226); two = SRGB(245, 160, 190); coat = SRGB(255, 200, 60); } else if (who == 7) { fur = SRGB(226, 188, 146); two = SRGB(86, 64, 58); coat = SRGB(70, 150, 100); } else if (who == 8) { fur = SRGB(158, 116, 84); two = SRGB(255, 240, 214); coat = SRGB(60, 66, 110); }
                float a = atan2(p.x, p.y + .08), r = length(p - float2(0, -.08));
                /* what stands behind the head */
                if (who == 1) { LAY(min(Seg(p, float2(0, .3), float2(.02, .74)) - .075, min(Seg(p, float2(0, .3), float2(-.22, .62)) - .065, Seg(p, float2(0, .3), float2(.24, .60)) - .065)), fur) }
                if (who == 3) { float sh = length((p - float2(0, -.30)) * float2(1, .92)) - .86; float3 pl = lerp(two, two * 1.35, step(.5, frac(a * 1.5915 + .25))); LAY(sh, lerp(pl, two * .7, step(.74, length((p - float2(0, -.30)) * float2(1, .92))))) }
                if (who == 5) { LAY(r - .74 - .06 * cos(a * 12), two) }
                if (who == 7) { float k = abs(frac(a * 11 / 6.2831853) - .5) * 2; LAY((r - .56 - .34 * k) * .45, two) }
                if (who == 2) { float e = Cone(m, float2(.19, .28), float2(.30, .80), .12, .115); LAY(e, fur) DAB(e + .065, two) }
                if (who == 4 || who == 6) { float e = Cone(m, float2(.28, .18), float2(.47, .72), .21, .02); LAY(e, fur) DAB(e + .075, who == 4 ? INK : two) }
                if (who == 8) { LAY(Cone(m, float2(.28, .18), float2(.50, .66), .20, .02), fur) }
                if (who == 5) { float e = length(m - float2(.42, .36)) - .15; LAY(e, fur) DAB(e + .07, two) }
                if (who == 0) { LAY(Seg(p, float2(-.05, .32), float2(.05, .62)) - .04, fur) LAY(length(p - float2(.06, .68)) - .085, SRGB(255, 107, 53)) }
                /* shoulders, collar, head */
                LAY(Box(p - float2(0, -1.12), float2(.70, .56), .34), coat) DAB(max(abs(m.x * .75 + p.y + .62) - .05, m.x - .5), INK)
                float hd = who == 0 ? r - .50 : Box(p - float2(0, -.08), float2(.50, .46), .40); LAY(hd, fur) o.rgb *= 1 - .10 * saturate(.5 - hd / w) * smoothstep(-.05, -.52, p.y);
                if (who == 4) { DAB(max(hd + .02, p.y + .10 - abs(p.x) * .75), two) } if (who == 5 || who == 2 || who == 6) { DAB(length((m - float2(.12, -.27)) * float2(1, 1.15)) - .15, lerp(fur, 1, .5)) } if (who == 7) { DAB(max(hd + .02, .12 - p.y + abs(p.x) * .3 - .02), lerp(two, fur, .25)) } if (who == 3) { DAB(length(p - float2(-.22, .20)) - .06, fur * .72) DAB(length(p - float2(-.05, .27)) - .045, fur * .72) DAB(length(p - float2(.25, .22)) - .05, fur * .72) }
                float2 ec = float2(who == 8 ? .22 : .20, who == 8 ? .02 : .02); if (who == 8) { LAY(length(m - ec) - .19, two) }
                /* the eyes and brows say what they think */
                float2 e = m - ec; if (face == 3) e -= float2(p.x < 0 ? .02 : -.02, .045); float eye = face == 1 ? max(abs(length(e + float2(0, .055)) - .085) - .028, -e.y - .035) : length(e * float2(1.2, lerp(.92, 5.5, _QdView.w * step(face, .5)))) - .070; DAB(eye, INK)
                if (face == 2) { DAB(Seg(m, ec + float2(-.07, .19), ec + float2(.09, .12)) - .026, INK) } else if (face == 3) { DAB(Seg(p, float2(-.29, .22), float2(-.13, .22)) - .026, INK) DAB(Seg(p, float2(.13, .26), float2(.29, .29)) - .026, INK) } else { DAB(Seg(m, ec + float2(-.07, .165), ec + float2(.08, .165)) - .024, INK) }
                float2 mo = p - float2(0, -.30); if (who == 1 || who == 8) { float g = face == 1 ? .06 : 0; float2 bk = p - float2(0, -.20); LAY(abs(bk.x) * .85 + abs(bk.y + g) - (who == 1 ? .17 : .12), SRGB(255, 176, 32)) DAB(Seg(bk, float2(-.13, -g * .5), float2(.13, -g * .5)) - .012 - g * .45, INK) }
                else { if (who >= 2 && who != 3) DAB(length((p - float2(0, who == 7 ? -.17 : -.17)) * float2(.8, 1.1)) - (who == 5 ? .085 : .058), who == 2 || who == 6 ? SRGB(214, 84, 112) : INK) float mth = face == 1 ? max(length(mo - float2(0, .03)) - .14, mo.y - .02) : face == 2 ? max(abs(length(mo - float2(0, -.13)) - .12) - .026, -mo.y - .07) : face == 3 ? Seg(mo, float2(-.02, -.02), float2(.09, 0)) - .026 : max(abs(length(mo - float2(0, .09)) - .13) - .026, mo.y - .03); DAB(mth, face == 1 ? SRGB(122, 24, 34) : INK) if (who == 6) { DAB(min(Seg(m, float2(.26, -.20), float2(.46, -.15)), Seg(m, float2(.26, -.26), float2(.46, -.28))) - .012, INK) } }
                if (dark) o.rgb = lerp(o.rgb, SRGB(150, 170, 172), .0) * 0 + lerp(SRGB(168, 186, 188), SRGB(120, 140, 143), saturate(1 - dot(o.rgb, 1.5))); return half4(Safe(o.rgb), o.a);
            }
        #else
            float Star(float2 p, float r) { float a = atan2(p.x, p.y), st = 1.2566371; a = abs(a - st * floor(a / st + .5)); return length(p) * cos(a - .0) - r; }
            /* signs, one unit high to either side; what a sign leaves out shows what lies under it */
            float Mark(int k, float2 p)
            {
                float r = length(p); if (k == 0) return r - 1; if (k == 1) return min(Seg(p, float2(-.62, .02), float2(-.18, -.48)), Seg(p, float2(-.18, -.48), float2(.66, .52))) - .19; if (k == 2) return min(Seg(p, float2(-.55, -.55), float2(.55, .55)), Seg(p, float2(-.55, .55), float2(.55, -.55))) - .19;
                float2 m = float2(abs(p.x), p.y); if (k == 10) { /* a flask */ float b = min(Box(p - float2(0, .55), float2(.20, .36), .04), Box(p - float2(0, .88), float2(.32, .08), .06)); float t = max(max(m.x * .87 + (p.y - .42) * .50, p.y - .35), -p.y - .88) - .04; float cut = max(abs(p.y + .22) - .05, m.x - .32); return max(min(b, t), -cut); }
                if (k == 11) { /* a pin on the map */ float h = length(p - float2(0, .30)) - .60; float t = Cone(p, float2(0, .12), float2(0, -.86), .50, .04); return max(min(h, t), -(length(p - float2(0, .30)) - .24)); }
                if (k == 12) { /* an hourglass */ float f = min(Box(p - float2(0, .84), float2(.62, .12), .06), Box(p + float2(0, .84), float2(.62, .12), .06)); float g = max(m.x - .10 - abs(p.y) * .60, abs(p.y) - .74); float cut = max(max(m.x + .02 - p.y * .60, .30 - p.y), p.y - .62); return min(f, max(g, -max(m.x - p.y * .55 + .06, max(.42 - p.y, p.y - .66)))); }
                if (k == 13) { /* a leaf */ float2 q = float2(p.x + p.y, p.y - p.x) * .7071; float l = max(length(q - float2(0, .62)) - 1.05, length(q + float2(0, .62)) - 1.05); return min(max(l, -(Seg(q, float2(-.55, 0), float2(.50, 0)) - .055)), Seg(q, float2(-.98, 0), float2(-.62, 0)) - .08); }
                if (k == 14) { /* a ball */ float g = r - .90; float l = min(abs(p.x) - .05, min(abs(length(p - float2(1.18, 0)) - .86) - .05, abs(length(p + float2(1.18, 0)) - .86) - .05)); return max(g, -min(l, abs(p.y) - .05)); }
                { /* a book, open */ float2 q = float2(m.x, p.y - .12 * sin(m.x * 3.1)); float b = Box(q - float2(.47, -.02), float2(.43, .58), .06); float l = min(max(abs(q.y - .22) - .045, abs(q.x - .47) - .24), max(abs(q.y + .06) - .045, abs(q.x - .47) - .24)); return max(b, -l); }
            }
            half4 frag(V i) : SV_Target
            {
                float2 q = i.q; float w = fwidth(q.x) + 1e-4, k = i.f.z; float3 T = i.c.rgb;
                if (k < .5) { float2 h = max(1, (i.f.xy - 24) * .5); float ol = i.f.w, d = Box(q, h, 5), sh = Box(q - float2(3, -5), h, 5); float a = saturate(.5 - d / w), s = saturate(.5 - sh / w) * .24; float3 c = lerp(T, INK, saturate(.5 + (d + ol) / w)); float al = a + s * (1 - a); return half4(Safe(lerp(INK * .4, c, a / max(al, 1e-3))), al * i.c.a); }
                if (k < 1.5) { float s = i.f.x * .5 - 1; float d = Mark((int)(i.f.w + .5), q / s) * s; return half4(T, i.c.a * saturate(.5 - d / w)); }
                return half4(T, i.c.a * saturate(.5 - Box(q, i.f.xy * .5, min(3, i.f.y * .5)) / w));
            }
        #endif
            ENDHLSL
        }
    }
}
