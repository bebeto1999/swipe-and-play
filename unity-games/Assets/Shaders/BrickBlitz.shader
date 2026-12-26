// A dark gallery and thick glass in it. The glass shows the wall behind it, bent at its cut edges and tinted, and lights up from inside when the ball of light is near.
// _Fx: x cracked 0..1, y where from (packed), z what it is (0 glass, 1 the wall, 2 clear glass, 3 the bar), w glow.
Shader "Sap/BrickBlitz"
{
    Properties { [HideInInspector] _Src("Src", Float) = 1 [HideInInspector] _Dst("Dst", Float) = 0 [HideInInspector] _Zw("Zw", Float) = 1 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; float3 n : NORMAL; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _BbBall[4]; float4 _BbRoom; // the balls: x, y, 0, how bright; the room: top, bottom, time, 0
    float3 Wall(float2 p)
    {
        // plaster, two spots from above, and the ball's own light on it
        float f = _BbRoom.y - p.y; if (f > 0) { p.y = _BbRoom.y + f * 1.3; p.x += (Noise3(float3(p.x * 2, f * 9, 2)) - .5) * .25 * f; }
        float n = Noise3(float3(p * 1.7, 1)) * .5 + Noise3(float3(p * 6, 4)) * .25; float3 c = float3(.010, .012, .021) * (.5 + n * .8); float2 g = abs(frac(float2(p.x / 1.6, p.y / 4.2)) - .5) * float2(1.6, 4.2); float brass = saturate((.030 - min(g.x, g.y)) / .012 + .5);
        float d = _BbRoom.x - p.y; for (int i = -1; i <= 1; i += 2) { float w = .9 + d * .30, x = (p.x - i * 2.9) / w; float cone = exp(-x * x * 1.6) * saturate(d * .5) / (1 + d * d * .035); c += float3(.13, .092, .055) * cone * (.6 + .4 * n) * (1 + 2.6 * brass); }
        for (int k = 0; k < 4; k++) { float2 q = p - _BbBall[k].xy; c += float3(1.0, .78, .48) * _BbBall[k].w * (.17 / (1 + dot(q, q) * .75)) * (.8 + .4 * n) * (1 + 4 * brass); }
        // a polished floor that gives the light back
        if (f > 0) c *= .45 * exp(-f * .35) + .10; return c;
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
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 n : TEXCOORD1; float3 os : TEXCOORD2; half4 t : COLOR; float4 f : TEXCOORD3; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); o.ws = TransformObjectToWorld(i.pos); o.n = NormalWS(i.n); o.os = i.pos; o.cs = TransformWorldToHClip(o.ws); o.t = half4(Lin(t.rgb), t.a); return o; }
            half4 frag(V i) : SV_Target
            {
                // colour that a pane throws on the wall
                if (i.f.z > 3.5) { float2 q = abs(i.os.xy) * 2; float2 e = smoothstep(1, .45, q); return half4(Safe(i.t.rgb * e.x * e.y * i.f.w), 0); }
                if (i.f.z > .5 && i.f.z < 1.5) return half4(Safe(Wall(i.ws.xy)), 1);
                float3 n = normalize(i.n), v = normalize(_WorldSpaceCameraPos - i.ws); n *= sign(dot(n, v) + 1e-4); bool clear = i.f.z > 1.5; float3 tint = i.t.rgb;
                float flatness = saturate(-n.z), edge = 1 - smoothstep(.80, .97, flatness), fres = pow(1 - saturate(dot(n, v)), 3);
                // the wall seen through it: a thick slab moves it a little, a cut edge a lot; waves in old glass
                float2 wave = float2(Noise3(float3(i.ws.xy * 1.9, 7)), Noise3(float3(i.ws.xy * 1.9, 19))) - .5; float2 at = i.ws.xy + n.xy * 1.9 - i.os.xy * .25 + wave * .35; float3 back = float3(Wall(at + n.xy * .16).r, Wall(at).g, Wall(at - n.xy * .16).b);
                float3 c = back * (clear ? 1.6 : tint * 6.5) + tint * (clear ? .012 : .034) * (1 + 2.6 * edge) * (.75 + .7 * saturate(.5 - i.os.y));
                // light from the balls inside the glass: strongest where the ball is near, and along the cut edges
                for (int k = 0; k < 4; k++) { float3 q = float3(_BbBall[k].xy, -.1) - i.ws; float d2 = dot(q, q), a = _BbBall[k].w / (1 + d2 * .75); float3 l = q / sqrt(d2 + .01); float lit = saturate(dot(n, l)); c += lerp(tint, 1, clear ? .5 : .10) * a * (.55 + 1.5 * edge * (.35 + lit)) + pow(saturate(dot(reflect(-v, n), l)), 60) * a * 1.6; }
                // the two gallery spots in the polish
                for (int s = -1; s <= 1; s += 2) { float3 l = normalize(float3(s * 2.9, _BbRoom.x + 2.5, -3.2) - i.ws); float3 hv = normalize(l + v); c += float3(1, .86, .68) * (pow(saturate(dot(n, hv)), 180) * .9 + edge * saturate(n.y) * .10); }
                c += fres * .10; if (i.f.w > 0) c += tint * i.f.w;
                // a pane that takes two hits has wire in it: a mesh of slanting wires, a knot where they cross, that catches the light of the balls
                if (i.f.z > .2 && i.f.z < .5) { float2 g = float2(i.os.x + i.os.y, i.os.x - i.os.y) / .37, gw = fwidth(g) + .001, gd = abs(frac(g) - .5); float2 ln = saturate((.052 + gw * .5 - (.5 - gd)) / gw); float wire = max(ln.x, ln.y), knot = saturate((.17 - length(.5 - gd)) / .05); wire = max(wire, knot) * step(.5, flatness); float on = .10; for (int m2 = 0; m2 < 4; m2++) { float2 w = _BbBall[m2].xy - i.ws.xy; on += _BbBall[m2].w / (1 + dot(w, w) * .35); } c = lerp(c, lerp(float3(1, .86, .62), tint, .25) * (.05 + .85 * on) * (.7 + .6 * knot), wire * .9); }
                // cracks from where it was hit
                if (i.f.x > .01) { float2 o = float2(floor(i.f.y), frac(i.f.y) * 1.25) / float2(64, 1) - float2(1, .5); o.x = (floor(i.f.y) / 64 - 1); float2 q = i.os.xy - o; float r = length(q), ang = atan2(q.y, q.x), j = Noise3(float3(q * 5, 3)) - .5; float u = frac(ang * 1.75 + j * .9 + o.x * 3) - .5, wid = fwidth(ang * 1.75) + .001; float ray = saturate((.010 + .02 / (r + .3) - abs(u) * r * .57) / .022 + .3) * step(r, 1.3 + j); float ring = saturate((.018 - abs(r - .30 - .22 * j)) / .014) * step(.0, sin(ang * 5 + j * 9)); float crack = saturate(ray + ring) * i.f.x; float near = 0; for (int m = 0; m < 4; m++) { float2 w = _BbBall[m].xy - i.ws.xy; near += _BbBall[m].w / (1 + dot(w, w) * .5); } c = lerp(c, lerp(tint, 1, .65) * (.16 + 1.1 * near), crack * .85); }
                return half4(Safe(c), 1);
            }
            ENDHLSL
        }
    }
}
