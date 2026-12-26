// The yard: mint paving with chalk drawings, apricot plaster with a tiled foot, and the shade of leaves moving over both.
Shader "Sap/RopeTroop"
{
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry+10" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Sap.hlsl"
            float _Now, _Len, _Party;
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; };
            V vert(float3 pos : POSITION, float3 n : NORMAL) { V o; o.ws = TransformObjectToWorld(pos); o.n = n; o.cs = TransformWorldToHClip(o.ws); return o; }
            float N2(float2 p) { float2 i = floor(p), f = frac(p); f = f * f * (3 - 2 * f); return lerp(lerp(Hash21(i), Hash21(i + float2(1, 0)), f.x), lerp(Hash21(i + float2(0, 1)), Hash21(i + 1), f.x), f.y); }
            half Mark(float d, float w) { float a = fwidth(d) + .004; return smoothstep(w + a, w - a, abs(d)); }
            float Rect(float2 p, float2 h) { float2 q = abs(p) - h; return length(max(q, 0)) + min(max(q.x, q.y), 0); }
            // How much sun comes through the leaves here.
            half Leaves(float2 p) { p += float2(sin(_Now * .7), cos(_Now * .5)) * .12; float n = N2(p * 1.1) * .6 + N2(p * 2.7 + _Now * .12) * .4; return smoothstep(.42, .60, n + .10); }
            half4 frag(V i) : SV_Target
            {
                half sh = SunShadow(i.ws); half3 c, a; float3 n = i.n; half gloss = .1;
                if (i.n.y > .5)
                {
                    float2 p = i.ws.xz, t = p / 1.15, id = floor(t), f = frac(t); float h = Hash21(id + 9.1); float e = min(min(f.x, 1 - f.x), min(f.y, 1 - f.y)) * 1.15, w = fwidth(p.x) + fwidth(p.y); half tile = smoothstep(.012, .030 + w, e);
                    a = lerp(half3(.27, .60, .47), half3(.36, .70, .55), h); a *= .93 + .12 * N2(p * 5); a = lerp(a * .66, a, tile); n = normalize(n + float3((N2(p * 3) - .5) * .10, 0, (h - .5) * .05));
                    // chalk: the line everybody stands on, a hopscotch, a sun, a flower and a snail
                    half k = Mark(p.y, .035) * step(abs(p.x), _Len + .1); float2 q = p - float2(-1.2, -3.2); for (int j = 0; j < 5; j++) { float2 o = q - float2(j * .82, 0); if (j % 2 == 0) k = max(k, Mark(Rect(o, .39), .024)); else k = max(k, max(Mark(Rect(o - float2(0, .41), .39), .024), Mark(Rect(o + float2(0, .41), .39), .024))); }
                    float2 s = p - float2(-3.3, -2.1); float an = atan2(s.y, s.x), r = length(s); k = max(k, Mark(r - .42, .03)); k = max(k, step(.55, r) * step(r, .86) * smoothstep(.12, .05, abs(frac(an / 6.2832 * 10) - .5) * r)); s = p - float2(-.6, 2.7); an = atan2(s.y, s.x); r = length(s); k = max(k, Mark(r - .42 - .16 * cos(an * 6), .028)); k = max(k, Mark(r - .15, .028));
                    s = p - float2(-6.6, -2.4); an = atan2(s.y, s.x); r = length(s); k = max(k, Mark(r - .42 - .16 * cos(an * 5), .028)); s = p - float2(4.8, 2.6); an = atan2(s.y, s.x); r = length(s); k = max(k, Mark(frac(r * 2.2 - an / 6.2832) - .5, .07) * step(r, .85)); k *= .55 + .45 * smoothstep(.3, .6, N2(p * 13)); half3 chalk = lerp(half3(1, .98, .92), lerp(half3(1, .55, .65), half3(1, .85, .35), step(0, p.y)), step(1.3, abs(p.y))); a = lerp(a, chalk, k * .82);
                    half l = Leaves(p); sh *= .50 + .50 * l;
                }
                else
                {
                    float2 p = float2(i.ws.x * abs(i.n.z) + i.ws.z * abs(i.n.x), i.ws.y); a = lerp(half3(.94, .50, .27), half3(1, .60, .36), N2(p * .7) * .8 + N2(p * 4) * .2); if (abs(i.n.x) > .5) a = lerp(half3(.95, .60, .42), half3(1, .70, .50), N2(p * .7));
                    // where the plaster has come off there are bricks
                    float hole = N2(p * .55 + 7.3) + N2(p * 2.1) * .22; float2 b = p / float2(.56, .24); b.x += .5 * fmod(floor(b.y), 2); float2 bf = abs(frac(b) - .5); half brick = smoothstep(.47, .42, bf.x) * smoothstep(.45, .34, bf.y); half open = smoothstep(.94, .955, hole); a = lerp(a, lerp(half3(.72, .50, .38), half3(.68, .27, .16) * (.85 + .4 * Hash21(floor(b))), brick), open);
                    float2 t = p / .46; float2 tf = abs(frac(t) - .5); half foot = smoothstep(.94, .925, p.y); half3 z = fmod(floor(t.x) + floor(t.y) + 40, 2) < 1 ? half3(.94, .90, .80) : half3(.10, .48, .46); z = lerp(half3(.80, .74, .64), z, smoothstep(.49, .46, max(tf.x, tf.y))); a = lerp(a, z, foot); gloss = .1 + .6 * foot; a = lerp(a, half3(.97, .92, .82), smoothstep(.93, .94, p.y) * smoothstep(1.04, 1.03, p.y));
                    sh *= .55 + .45 * Leaves(p * float2(1, 1.2) + 3);
                }
                c = SapLight(a, n, i.ws, gloss, 1, sh, .15); return half4(SapFog(c, i.ws), 1);
            }
            ENDHLSL
        }
    }
}
