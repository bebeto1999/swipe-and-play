// A toy gym in one plain colour. GROUND: the field, the soft floor, the next colour growing out of the brain. BRAIN: the brain with its bar. Without a word, by _Fx.z: 0 a card or a thick key, 1 a sign (_Fx.w says which), 3 a soft shadow, 4 a bar or a dot, 5 a ring that fades.
Shader "Sap/BrainBits"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _BbView, _BbFrom, _BbPose; half4 _BbA, _BbB; /* view: height, seconds, how far the new colour has come, floor; pose: lift, mood, blink, test */
    #define SRGB(r, g, b) Lin(half3(r, g, b) / 255)
    #define PLUM SRGB(43, 33, 64)
    float Box(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float Seg(float2 p, float2 a, float2 b) { float2 d = b - a, q = p - a; return length(q - d * saturate(dot(q, d) / dot(d, d))); }
    float Sm(float a, float b, float k) { float h = saturate(.5 + .5 * (b - a) / k); return lerp(b, a, h) - k * h * (1 - h); }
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
            #pragma multi_compile_local_fragment _ GROUND BRAIN
            struct V { float4 cs : SV_POSITION; float2 px : TEXCOORD0; float2 q : TEXCOORD1; half4 c : COLOR; float4 f : TEXCOORD2; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float3 ws = TransformObjectToWorld(i.pos); o.px = float2(ws.x / .02 + 206, _BbView.x * .5 - ws.y / .02); o.q = i.pos.xy * o.f.xy; o.cs = TransformWorldToHClip(ws); o.c = half4(Lin(t.rgb), t.a); return o; }
        #if defined(GROUND)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.px; float w = fwidth(p.x) + 1e-4, r = length(p - _BbFrom.xy); float3 c = lerp(_BbA.rgb, _BbB.rgb, saturate((_BbView.z - r) / w)); float ring = saturate(1 - abs(_BbView.z - r - 9) / 9); c = lerp(c, 1, ring * .55 * step(_BbView.z, 2000));
                /* a studio: the wall runs into the floor in one soft bend, the light comes from above */
                float fl = p.y - _BbView.w; c *= 1.05 - .10 * smoothstep(-60, 40, fl) + .07 * smoothstep(40, 330, fl); c *= 1 + .07 * exp(-dot((p - float2(206, 150)) / float2(230, 170), (p - float2(206, 150)) / float2(230, 170))); return half4(Safe(c), 1);
            }
        #elif defined(BRAIN)
            half4 frag(V i) : SV_Target
            {
                /* one unit is about a third of its height; y up, the feet at -1.18 */
                float s = i.f.y / 2.75; float2 p = i.q / s; p.y -= .06; float w = fwidth(p.x) + 1e-4, ol = max(.095, 2.4 / s), lift = _BbPose.x, mood = _BbPose.y; float2 m = float2(abs(p.x), p.y);
                /* the bar lies behind the head; its ends change with the test */
                float hy = lerp(-.22, .98, saturate(lift)) + min(lift, 0) * 1.2, hx = lerp(1.06, .86, saturate(lift)); int k = (int)(_BbPose.w + .5); float bar = Box(p - float2(0, hy), float2(1.62, .055), .05), side = p.x < 0 ? -1 : 1; float2 e = float2(m.x - 1.50, p.y - hy);
                float pl; float3 pc = SRGB(255, 200, 0); if (k == 0) { pl = min(Box(e, float2(.13, .40), .09), Box(e - float2(.21, 0), float2(.07, .26), .06)); pc = side < 0 ? SRGB(31, 79, 224) : SRGB(255, 200, 0); } else if (k == 1) { pl = side < 0 ? length(e) - .33 : Box(e, float2(.29, .29), .06); pc = side < 0 ? SRGB(77, 181, 245) : SRGB(255, 122, 133); } else if (k == 2) { pl = side < 0 ? Box(e, float2(.34, .11), .05) : min(Box(e, float2(.34, .11), .05), Box(e, float2(.11, .34), .05)); pc = side < 0 ? SRGB(255, 122, 133) : SRGB(255, 200, 0); }
                else if (k == 3) { pl = Box(abs(e) - .17, float2(.14, .14), .04); pc = SRGB(255, 200, 0); } else if (k == 4) { pl = min(length((e - float2(-.02, -.12)) * float2(1, 1.25)) - .20, min(Box(e - float2(.14, .14), float2(.035, .30), .03), Box(e - float2(.24, .40), float2(.13, .05), .04))); pc = SRGB(255, 122, 133); } else { pl = length(e) - .34; }
                float4 o = 0; float3 c; float d;
                #define LAY(dd, col) { d = dd; float al = saturate(.5 - (d - ol) / w); c = lerp(PLUM, col, saturate(.5 - d / w)); o.rgb = lerp(o.rgb, c, al); o.a = al + o.a * (1 - al); }
                LAY(bar, SRGB(206, 210, 224)) LAY(pl, pc * (1.0 + .12 * step(.0, e.y)))
                /* legs and shoes */
                LAY(Seg(m, float2(.30, -.70), float2(.33, -1.00)) - .085, SRGB(255, 168, 200)) LAY(Box(m - float2(.40, -1.07), float2(.19, .085), .08), SRGB(255, 248, 234))
                /* the brain itself: ten soft lumps */
                float b = length(m - float2(.30, .02)) - .56; b = Sm(b, length(m - float2(.27, .50)) - .33, .07); b = Sm(b, length(m - float2(.63, .32)) - .33, .07); b = Sm(b, length(m - float2(.76, -.08)) - .30, .07); b = Sm(b, length(m - float2(.60, -.42)) - .28, .07); b = Sm(b, length(m - float2(.24, -.50)) - .29, .07);
                float3 pk = SRGB(255, 211, 226) * (1 - .16 * smoothstep(.2, -.8, p.y)); float hi = length((p - float2(-.42, .52)) * float2(1, 1.5)); pk = lerp(pk, 1, .65 * smoothstep(.20, .12, hi));
                /* folds: the seam in the middle and bent lines that do not cross the face */
                float f = Seg(p, float2(.02, .74), float2(-.02, .22)) - .025; float2 a1 = m - float2(.40, .40); f = min(f, max(abs(length(a1) - .19) - .035, a1.y * .4 - a1.x - .02)); float2 a2 = m - float2(.76, .06); f = min(f, max(abs(length(a2) - .17) - .035, a2.y + .02)); float2 a3 = m - float2(.68, -.40); f = min(f, max(abs(length(a3) - .15) - .035, -a3.y + .02 - a3.x * .6)); float2 a4 = m - float2(.20, .60); f = min(f, max(abs(length(a4) - .13) - .03, a4.y));
                pk = lerp(pk, SRGB(242, 95, 176), saturate(.5 - f / w) * .9); LAY(b, pk)
                /* the face */
                float open = lerp(.115, .018, _BbPose.z); float2 ey = m - float2(.25, -.10); float eye = mood < -.5 ? min(Seg(ey, float2(-.09, .08), float2(.07, -.06)), Seg(ey, float2(-.09, -.06), float2(.07, .08))) - .035 : mood > .5 ? max(abs(length(ey + float2(0, .07)) - .11) - .035, -ey.y - .03) : length(ey * float2(1.25, .095 / open)) - .095; o.rgb = lerp(o.rgb, PLUM, saturate(.5 - eye / w)); if (abs(mood) < .5) o.rgb = lerp(o.rgb, 1, saturate(.5 - (length(ey - float2(-.03, .04)) - .035) / w) * (1 - _BbPose.z));
                float2 mo = p - float2(0, -.30); float mouth = mood > .5 ? max(length(mo - float2(0, .05)) - .17, mo.y - .03) : mood < -.5 ? length(mo * float2(1, 1.1)) - .075 : max(abs(length(mo - float2(0, .10)) - .13) - .03, mo.y - .04); o.rgb = lerp(o.rgb, SRGB(122, 20, 62), saturate(.5 - mouth / w)); o.rgb = lerp(o.rgb, SRGB(255, 120, 150), .55 * smoothstep(.10, .03, length((m - float2(.44, -.26)) * float2(1, 1.4))));
                /* arms and gloves */
                LAY(Seg(m, float2(.88, -.16), float2(hx + .08, lerp(-.42, .42, saturate(lift)))) - .075, SRGB(255, 168, 200)) LAY(Seg(m, float2(hx + .08, lerp(-.42, .42, saturate(lift))), float2(hx, hy)) - .075, SRGB(255, 168, 200)) LAY(length(m - float2(hx, hy)) - .135, SRGB(255, 248, 234))
                return half4(Safe(o.rgb), o.a);
            }
        #else
            /* signs, one unit high to either side */
            float Mark(int k, float2 p)
            {
                float r = length(p); if (k == 0) return r - .92; if (k == 1) return Box(p, .82, .16); if (k == 2) return min(Seg(p, float2(-.62, .02), float2(-.18, -.50)), Seg(p, float2(-.18, -.50), float2(.66, .52))) - .20; if (k == 3) return min(Seg(p, float2(-.52, -.52), float2(.52, .52)), Seg(p, float2(-.52, .52), float2(.52, -.52))) - .20;
                if (k == 4) { float a = atan2(p.x, p.y), st = 6.2831853 / 5; a = abs(a - st * floor(a / st + .5)); float2 q = float2(cos(a), sin(a)) * r; float2 t0 = float2(.92, 0), t1 = float2(.42 * cos(st * .5), .42 * sin(st * .5)), n = normalize(float2(t1.y - t0.y, t0.x - t1.x)); return dot(q - t0, n) * 1 - .03; }
                if (k == 5) { float2 q = float2(abs(p.x), p.y + .12); return max(dot(q, float2(.866, .5)), -q.y) - .52; } if (k == 6) { float a = atan2(p.y, p.x), st = 6.2831853 / 8; a = a - st * floor(a / st + .5); float2 q = float2(cos(a), sin(a)) * r; return min(r - .46, Seg(q, float2(.70, 0), float2(.86, 0)) - .10); }
                if (k == 7) { float a = atan2(p.x, p.y), st = 6.2831853 / 6; a = abs(a - st * floor(a / st + .5)); float2 q = float2(sin(a), cos(a)) * r; return min(Seg(q, 0, float2(0, .84)), Seg(q, float2(0, .48), float2(.24, .70))) - .085; }
                if (k == 8) { float2 q = float2(abs(p.x), p.y); float d = max(abs(p.y + .52) - .20, q.x - .78); float2 z = float2(q.x, p.y); float mid = max(z.x * .9 + (z.y - .62) * .36, -z.y - .4), out_ = max(max(abs(z.x - .66) * .92 + (z.y - .50) * .34 - .06, -z.y - .4), z.x - .84); return min(d, min(mid, out_)); }
                if (k == 9) return abs(r - .86) - .09; if (k == 10) return min(length(p - float2(-.34, .10)) - .46, length(p - float2(.34, .10)) - .46); if (k == 11) return min(Seg(p, float2(-.62, 0), float2(.62, 0)), Seg(p, float2(0, -.62), float2(0, .62))) - .19; if (k == 12) return min(min(length((p - float2(-.26, -.52)) * float2(.85, 1)) - .30, Seg(p, float2(.02, -.5), float2(.02, .70)) - .10), Seg(p, float2(.02, .70), float2(.48, .48)) - .13);
                { float2 q = p + float2(0, .22); float a = length(q) - .62; float2 z = float2(abs(q.x), q.y); return min(a, max(dot(z, float2(.86, .50)) - .62, -(q.y - .1))); } /* a drop */
            }
            half4 frag(V i) : SV_Target
            {
                float2 q = i.q; float w = fwidth(q.x) + 1e-4, k = i.f.z; float3 T = i.c.rgb;
                if (k < .5)
                {
                    float2 h = max(2, (i.f.xy - 32) * .5); float th = i.f.w, r = min(20, min(h.x, h.y) * .55), ol = min(3, h.y * .14 + 1); float d = Box(q, h, r), sd = Box(q + float2(0, th * .5), h + float2(0, th * .5), r); float a = saturate(.5 - (sd - 0) / w); float3 c = T * (1 - .28); c = lerp(c, PLUM, saturate(.5 + (sd + ol) / w));
                    float3 top = T * (1 + .05 * saturate(q.y / h.y)); top = lerp(top, PLUM, saturate(.5 + (d + ol) / w)); c = lerp(c, top, saturate(.5 - d / w)); float sh = (1 - smoothstep(-6, 12, Box(q + float2(0, th + 7), h, r + 4))) * .20 * step(.5, th); float al = a + sh * (1 - a); return half4(Safe(lerp(PLUM * .5, c, a / max(al, 1e-3))), al * i.c.a);
                }
                if (k < 1.5) { float s = i.f.x * .5 - 3; int n = (int)(i.f.w + .5); float d = Mark(n, q / s) * s, ol = clamp(s * .12, 1.2, 3); float3 c = lerp(T, PLUM, saturate(.5 + (d + ol * .5) / w)); return half4(Safe(c), i.c.a * saturate(.5 - (d - ol * .5) / w)); }
                if (k < 3.5) { float r = length(q / (i.f.xy * .5)); return half4(T, i.c.a * smoothstep(1, .35, r)); }
                if (k < 4.5) { float d = Box(q, i.f.xy * .5, i.f.y * .5); return half4(T, i.c.a * saturate(.5 - d / w)); }
                { float r = length(q) - i.f.x * .5 + 4; return half4(T, i.c.a * saturate(.5 - (abs(r) - 3) / w)); }
            }
        #endif
            ENDHLSL
        }
    }
}
