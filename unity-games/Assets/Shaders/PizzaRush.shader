// A trattoria at night. One shader for everything in it: what a surface is made of stands in _Fx.x, what lights it are nine lamps (fires, pendants, candles, head lamps) and a weak light from the street.
Shader "Sap/PizzaRush"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    float4 _PzL[9]; half4 _PzC[9]; float4 _PzT; /* seconds, polish 0..1, how bright the mat at the counter shines, - */
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling forcemaxcount:125 nolightprobe nolightmap
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; half3 n : TEXCOORD1; half4 col : COLOR; half4 m : TEXCOORD2; nointerpolation float4 f : TEXCOORD3; float3 os : TEXCOORD4; };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); o.os = i.pos; o.ws = TransformObjectToWorld(i.pos); o.n = NormalWS(i.n); o.cs = TransformWorldToHClip(o.ws);
                o.col = half4(Lin(i.col.rgb) * lerp(Lin(t.rgb), 1, i.mat.z), i.col.a); o.m = half4(i.mat.x, i.mat.y * 4, t.a, 0); return o;
            }
            float2 Rot(float2 p, float a) { float s, c; sincos(a, s, c); return float2(p.x * c - p.y * s, p.x * s + p.y * c); }
            /// stone chips of one size: inside below 0, y: which stone
            float2 Chips(float2 p, float s) { float2 g = floor(p / s), l = frac(p / s) - .5; float h = Hash21(g), k = Hash21(g + 19.7); l = Rot(l - (float2(h, k) - .5) * .4, h * 6.3); return float2(max(abs(l.x) * (1 + k * .8) + l.y * .35, abs(l.y)) - .16 - .16 * k, frac(h * 7.3 + k)); }
            half3 Stone(float k) { return k < .28 ? half3(.52, .17, .09) : k < .5 ? half3(.62, .40, .16) : k < .72 ? half3(.10, .17, .13) : half3(.80, .74, .62); }
            half4 frag(V i) : SV_Target
            {
                int kind = (int)(i.f.x + .5); half3 n = i.n / max(length(i.n), 1e-3), c = i.col.rgb, glow = 0, v = normalize(_WorldSpaceCameraPos - i.ws); half gloss = i.m.x, metal = 0, ao = i.col.a; float2 p = i.ws.xz; float T = _PzT.x;
                if (kind == 1)
                {   // terrazzo with brass strips, a dark edge along the walls; the runner from the door to the counter
                    half3 base = lerp(half3(.25, .20, .155), half3(.34, .28, .215), Noise3(float3(p * .8, 3))); float2 a = Chips(p, .30), b = Chips(p + 5.3, .15); c = b.x < 0 ? lerp(base, Stone(b.y), .45) : base; if (a.x < 0) c = lerp(base, Stone(a.y), .55); gloss = .50 + .16 * _PzT.y;
                    float2 q = abs(p - float2(0, 1)) - float2(5.6, 8); float edge = -max(q.x, q.y); if (edge < .62) c = lerp(c, half3(.035, .075, .055), .86); float2 st = abs(frac(p / 2.24 + .5) - .5) * 2.24; float brass = min(st.x, st.y) < .022 && edge > .64 || abs(edge - .62) < .035 ? 1 : 0; /* a number, not a bool: on the web the bool was lost */
                    for (int k = 0; k < 4; k++) { float2 w = p - float2(k < 2 ? 3.6 : -3.6, k % 2 == 0 ? -.6 : -3.6); float r = length(w); if (r < 1.22) { float an = atan2(w.y, w.x), star = r - .55 - .35 * abs(frac(an * 1.2732) - .5) * 2; brass = abs(r - 1.18) < .035 || abs(star) < .02 ? 1 : 0; c = star < 0 ? lerp(c, half3(.35, .08, .05), .8) : lerp(c, half3(.035, .075, .055), .8); } }
                    // where pizzas are handed over the counter: a round straw mat with a red border, as large as the place that counts; it lights up while the chef carries some
                    float2 mt = p - float2(0, 4.1); float mr = length(mt); if (mr < 1.2) { brass = 0; float turnm = mr / .085, weave = .80 + .20 * sin(atan2(mt.y, mt.x) * 46 + floor(turnm) * 1.7) * (1 - abs(frac(turnm) - .5)); c = lerp(half3(.50, .33, .13), half3(.40, .25, .09), step(.5, frac(turnm * .5))) * weave; if (mr > 1.02) c = half3(.46, .045, .04) * weave; if (mr > 1.15) c = half3(.72, .46, .18); gloss = .04; glow = c * _PzT.z * (mr > 1.02 ? 1.5 : .5); }
                    if (brass > .5) { c = half3(.42, .26, .10); metal = 1; gloss = .55; }
                    float2 g = abs(p - float2(0, -2.85)) - float2(.95, 3.95); float rug = max(g.x, g.y); if (rug < 0) { metal = 0; gloss = .02; float weave = .82 + .18 * sin(p.x * 95) * sin(p.y * 95); float2 d = abs(frac(p / float2(.62, .62)) - .5); float loz = d.x + d.y; c = half3(.30, .030, .035); if (loz < .16) c = half3(.72, .44, .16); else if (abs(loz - .33) < .045) c = half3(.09, .035, .07); if (rug > -.26) c = half3(.075, .025, .055); if (abs(rug + .13) < .03 || abs(rug + .27) < .018) c = half3(.72, .44, .16); c *= weave; }
                    else ao *= 1 - .45 * smoothstep(.12, 0, rug);
                }
                else if (kind == 2) { float3 q = i.ws * 1.6; float w = Noise3(q * 1.3) + .5 * Noise3(q * 3.1); float ve = abs(frac(q.x * .55 + q.z * .8 + w * 1.7) - .5); c = lerp(half3(.80, .77, .72), half3(.26, .25, .25), smoothstep(.075, 0, ve) * .75 + .16 * w); c *= lerp(half3(1,1,1), i.col.rgb, .5); gloss = .92; }
                else if (kind == 3) { metal = 1; gloss = .78; c = i.col.rgb * (.9 + .2 * Noise3(i.ws * 14)); }
                else if (kind == 4) { float3 q = abs(n.y) > .6 ? i.ws : i.ws.yxz; float g = Noise3(float3(q.x * 2, q.y * 2, q.z * 17) + 3), pl = floor(q.z / .42); c = i.col.rgb * (.62 + .5 * g) * (.85 + .3 * Hash21(float2(pl, 2))); c *= 1 - .6 * step(frac(q.z / .42), .05); gloss = .38; }
                else if (kind == 5)
                {   // bricks to shoulder height, old plaster above, a brass rail between
                    float2 q = abs(n.x) > .5 ? i.ws.zy : abs(n.z) > .5 ? i.ws.xy : p; float row = floor(q.y / .17); float2 b = float2(q.x / .44 + .5 * fmod(abs(row), 2), q.y / .17), l = abs(frac(b) - .5); float id = Hash21(floor(b)); half3 br = lerp(half3(.34, .11, .06), half3(.50, .20, .11), id) * (.8 + .4 * Noise3(i.ws * 9)); bool mortar = l.x > .47 || l.y > .43;
                    c = mortar ? half3(.20, .15, .12) : br; gloss = mortar ? 0 : .12; if (i.ws.y > 1.32 && abs(n.y) < .5) { c = lerp(half3(.46, .27, .12), half3(.56, .37, .19), Noise3(i.ws * float3(1.1, 1.7, 1.1))); gloss = .05; if (i.ws.y < 1.42) { c = half3(.85, .56, .22); metal = 1; gloss = .7; } } if (abs(n.y) > .5) c = half3(.10, .07, .06);
                }
                else if (kind == 6)
                {   // checked linen: two threads crossing; the hem has a stripe
                    float2 q = i.os.y > .74 ? i.os.xz : float2(atan2(i.os.z, i.os.x) * .62, i.os.y); float2 ck = smoothstep(.46, .54, abs(frac(q / .21) - .5) * 2); float m = (ck.x + ck.y) * .5; c = lerp(half3(.86, .80, .70), i.col.rgb, m); c *= .92 + .08 * sin(i.os.x * 260) * sin(i.os.z * 260); if (i.os.y < .30) c = i.col.rgb * .8; gloss = .06;
                }
                else if (kind == 7)
                {   // the wet street: stones with water on them, rain rings
                    float2 q = p / float2(.52, .36); q.x += .5 * fmod(abs(floor(q.y)), 2); float2 l = abs(frac(q) - .5); float id = Hash21(floor(q)), jo = smoothstep(.38, .48, max(l.x, l.y)); c = lerp(half3(.055, .062, .080) * (.7 + .6 * id), half3(.012, .014, .02), jo); float wet = Noise3(float3(p * .7, 5)); gloss = lerp(.62, .97, smoothstep(.35, .6, wet));
                    float2 rg = floor(p / .8), rl = frac(p / .8) - .5; float ph = frac(T * 1.1 + Hash21(rg + 2)), rr = length(rl - (float2(Hash21(rg + floor(T * 1.1 + Hash21(rg + 2))), Hash21(rg + 7)) - .5) * .5); float wave = sin((rr - ph * .4) * 60) * exp(-abs(rr - ph * .4) * 22) * (1 - ph);
                    n = normalize(half3((rl.x) * wave * .8 + (Noise3(float3(p * 5, T * .4)) - .5) * .16, 1, rl.y * wave * .8 + (Noise3(float3(p.yx * 5, T * .5)) - .5) * .16)); 
                }
                else if (kind == 9)
                {   // fire: tongues that run up the back of the oven
                    float2 q = float2(i.os.x, i.os.y); float f = Noise3(float3(q.x * 5 + i.f.w, q.y * 3.2 - T * 2.6, T * .7)) * .75 + .35 * Noise3(float3(q.x * 11, q.y * 7 - T * 4.4, 2)); float h = f - (q.y + .5) * .85 - abs(q.x) * .55 + .25; c = 0; gloss = 0; return half4(lerp(half3(.10, .012, .004), lerp(half3(2.6, .52, .05), half3(3.4, 1.9, .55), saturate(h * 2.2)), saturate(h * 4 + .15)) * i.f.y, 1);
                }
                else if (kind == 10)
                {   // the slate in the floor on which the next thing for the shop is chalked: brass frame, filled with gold from the left
                    float2 q = abs(i.os.xz) * float2(1.84, 1.34); float d = max(q.x - .92, q.y - .67); c = half3(.035, .045, .045) * (.8 + .5 * Noise3(i.ws * 11)); gloss = .2; if (i.os.x + .5 < i.f.y) { c = half3(.55, .33, .07); gloss = .6; } if (d > -.07) { c = half3(.95, .63, .24); metal = 1; gloss = .85; glow = half3(.35, .20, .05) * (.5 + .5 * sin(T * 4)); }
                }
                else if (kind == 11)
                {   // a tall window at night: blue panes, the lights of the town far off, water that runs down
                    float2 q = i.ws.xy; float2 g = floor(q * 3.1), l = frac(q * 3.1) - .5; float run = Noise3(float3(q.x * 9, q.y * 1.1 + T * .7, 1)); float2 far = q + (run - .5) * .16; float2 tg = floor(far * 2.3), tl = frac(far * 2.3) - .5; float on = step(.72, Hash21(tg + 3)) * smoothstep(5.4, 3.2, q.y); glow = lerp(half3(.020, .032, .085), half3(.045, .075, .17), saturate((q.y - 2.6) * .35)) + half3(.95, .52, .18) * on * smoothstep(.34, .05, length(tl)) * .55 + half3(.12, .17, .30) * smoothstep(.70, .82, run) * .5;
                    float2 pane = abs(frac(q / float2(.52, .62)) - .5); if (max(pane.x, pane.y) > .465) glow = half3(.05, .03, .02); gloss = .9; c = 0;
                }
                if (kind == 0) glow = c * i.f.y;
                if (i.f.x < 0) { metal = 0; }
                // light
                half3 win = 0; if (kind == 1)
                {   // the street lamps fall in through the side windows: long panes of light on the polished floor, rain running through them
                    float2 q = float2(p.x + 5.6, p.y * -1 + (p.x + 5.6) * .42); float lane = frac(q.y / 4.1 + .18) * 4.1, x = q.x / 1.25; float2 pf = abs(float2(frac(x) - .5, frac(lane / 1.0) - .5)); float inside = step(.42, q.x) * step(q.x, 5.4) * step(lane, 2.0); float pane = smoothstep(.47, .43, max(pf.x, pf.y)) * inside; float run = Noise3(float3(q.x * 1.2 - T * .5, q.y * 7, 4)); win = half3(.62, .84, 1.35) * pane * (1 - q.x / 6.4) * (.55 + .75 * smoothstep(.42, .75, run));
                }
                half sh = SunShadow(i.ws); half3 amb = lerp(_GroundCol.rgb, _SkyCol.rgb, n.y * .5h + .5h) * ao; half ndv = saturate(dot(n, v)); half3 dif = amb + _MainLightColor.rgb * smoothstep(-.1h, .9h, dot(n, _MainLightPosition.xyz)) * sh, spec = 0; half pw = exp2(2 + gloss * 8), sk = (pw + 6) * .035 * gloss * gloss;
                { half3 h = normalize(_MainLightPosition.xyz + v); spec += _MainLightColor.rgb * pow(saturate(dot(n, h)), pw) * sk * sh; }
                for (int k = 0; k < 9; k++)
                {
                    float3 d = _PzL[k].xyz - i.ws; float r = length(d); half at = saturate(1 - r * _PzL[k].w); at *= at; half3 l = d / max(r, 1e-3); half nl = saturate(dot(n, l) * .8h + .2h); half3 li = _PzC[k].rgb * at; dif += li * nl * lerp(1, ao, .6h); half3 h = normalize(l + v); spec += li * pow(saturate(dot(n, h)), pw) * sk * (kind == 1 ? .55h : 1.6h);
                }
                dif += win; half fr = pow(1 - ndv, 5); half3 rf = reflect(-v, n); half up = rf.y; half3 env = lerp(half3(.05, .028, .018), half3(.42, .23, .10), smoothstep(-.2h, .9h, up)) + half3(.9, .5, .2) * smoothstep(.55h, .75h, up) * smoothstep(.95h, .8h, up) * .6h; if (kind == 7) env = half3(.03, .045, .09);
                half3 col = metal > .5 ? c * (env * 2.2h + dif * .35h) + spec * c * 2.2h : c * dif + spec + env * gloss * (.05h + .8h * fr);
                col += c * i.m.y + glow; col = lerp(col, 1.2h, i.f.z); return half4(Safe(col), 1);
            }
            ENDHLSL
        }
        Pass
        {
            Tags { "LightMode" = "ShadowCaster" } ColorMask 0
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling forcemaxcount:125 nolightprobe nolightmap
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"
            float3 _LightDirection;
            float4 vert(A i) : SV_POSITION { UNITY_SETUP_INSTANCE_ID(i); float3 ws = TransformObjectToWorld(i.pos); float4 cs = TransformWorldToHClip(ApplyShadowBias(ws, NormalWS(i.n), _LightDirection)); return ApplyShadowClamping(cs); }
            half4 frag() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
