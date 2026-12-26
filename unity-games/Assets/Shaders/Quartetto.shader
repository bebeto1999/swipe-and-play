// The opera house behind the singers, laid out in the glass's own pixels, and the lacquered track with its four lanes. _Fx.x says which.
Shader "Sap/Quartetto"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    float4 _Lanes, _Red, _Show; // pressed or sung per lane, a mistake per lane, (beat 0..1, crowd's warmth 0..1, song time, beats scrolled)
    float4 _Bars[24];           // the long tiles' light on the floor is not needed; beat lines: z of each
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent-100" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Blend SrcAlpha OneMinusSrcAlpha ZWrite Off Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options nolightprobe nolightmap
            struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float2 q : TEXCOORD1; nointerpolation half4 t : TEXCOORD2; nointerpolation float4 f : TEXCOORD3; };
            V vert(A i) { V o; UNITY_SETUP_INSTANCE_ID(i); o.ws = TransformObjectToWorld(i.pos); o.cs = TransformWorldToHClip(o.ws); o.q = i.pos.xy; o.t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); return o; }
            half3 C(float3 c) { return Lin((half3)c); }
            static const half3 LANE[4] = { half3(.30, .52, 1), half3(.25, .90, .40), half3(1, .52, .15), half3(1, .30, .62) };
            half3 House(float2 p, float H, half3 tint)
            {
                // p: pixels of a glass 412 wide, x from the middle, y from the top; the stage's edge is at 38 % of the height
                float edge = H * .385, up = saturate(1 - p.y / edge), x = abs(p.x); half3 c;
                if (p.y < edge)
                {
                    c = tint * (.16 + .75 * exp(-dot(float2(p.x / 150, (p.y - edge * .8) / 130), float2(p.x / 150, (p.y - edge * .8) / 130))));
                    float2 st = p / 26; float2 cell = floor(st), u = frac(st) - .5; float r = Hash21(cell); c += tint * saturate(.10 + .05 * r - length(u - (r - .5) * .5)) * 9 * step(.55, r) * (.5 + .5 * sin(_Show.z * 2 + r * 40));
                    for (int k = 0; k < 4; k++) { float sx = (k - 1.5) * 58, tx = (k - 1.5) * 105; float w = lerp(tx, sx, saturate(p.y / edge)); float on = lerp(.10, .55, _Lanes[k]) * (.4 + .6 * _Show.y); c += LANE[k] * saturate(1 - abs(p.x - w) / lerp(8, 34, p.y / edge)) * on * .55; }
                }
                else
                {
                    // the hall: rows of heads in the dark that bob to the beat, nearer rows larger
                    c = lerp(half3(.022, .010, .040), tint * .14, saturate(1 - (p.y - edge) / 160)); float y = edge + 6;
                    for (int k = 0; k < 7; k++) { float s = 15 + k * 7.0; y += s * 1.05; float bob = abs(sin((_Show.w + (k & 1) * .5) * 3.1416)) * s * .16 * _Show.y; float gx = (p.x + k * 17) / (s * 1.7), id = floor(gx), r = Hash21(float2(id, k)); float2 q = float2((frac(gx) - .5) * s * 1.7, p.y - y + bob + r * s * .2); float head = length(q) - s * .5, body = max(abs(q.x) - s * .72, -(q.y - s * .55)); float d = min(head, body); half3 h = lerp(half3(.030, .012, .060), tint * .10, .4 + .4 * r) * (1 - k * .06); h += tint * .55 * saturate(1 - abs(d + 1.5) / 2) * saturate(-q.y / s + .3) * (.35 + .65 * _Show.y); c = lerp(c, h, saturate(.5 - d)); }
                }
                // curtains to both sides and a swag with gold fringe above
                float w = 158 + 10 * sin(p.y / edge * 2.2 + .5), fold = sin(x * .33 + sin(p.y * .02) * 1.4); half3 cur = lerp(half3(.16, .005, .03), half3(.72, .035, .10), fold * .5 + .5) * (.35 + .65 * saturate(p.y / edge + .3));
                if (p.y < edge + 6) { float k = x - w; c *= 1 - .5 * saturate(1 + k / 22) * step(k, 0); c = lerp(c, cur, saturate(k)); c = lerp(c, half3(1, .55, .10), saturate(1.6 - abs(k - 2)) * .8); }
                float sw = 40 + 16 * abs(cos(p.x * .0229)), fold2 = sin(p.y * .42 - abs(cos(p.x * .0229)) * 5); half3 s2 = lerp(half3(.20, .006, .04), half3(.78, .04, .12), fold2 * .5 + .5); float sd = p.y - sw; c = lerp(c * (sd > 0 ? 1 - .5 * saturate(1 - sd / 18) : 1), s2, saturate(-sd)); c = lerp(c, half3(1, .58, .12) * (.7 + .3 * sin(p.x * 1.6)), saturate(3.4 - abs(sd + 2)));
                return c;
            }
            half4 frag(V i) : SV_Target
            {
                if (i.f.x < .5) return half4(Safe(House(float2(i.q.x * 412 * i.f.z, (.5 - i.q.y) * i.f.y), i.f.y, i.t.rgb)), 1);
                // the track: x -2 to 2, z along it; the line one plays on is at z = 0
                float x = i.ws.x + 2, z = i.ws.z, L = i.f.y; int k = clamp((int)floor(x), 0, 3); float u = frac(x) - .5, px = max(fwidth(x), 1e-4), pz = max(fwidth(z), 1e-4); half sh = SunShadow(i.ws);
                half3 c = lerp(half3(.020, .012, .045), half3(.060, .030, .120), (k & 1) * .6 + .2); c += i.t.rgb * .10 * saturate(z / L); c *= lerp(.5, 1, sh);
                float beam = saturate(1 - abs(u) * 1.7); c += LANE[k] * _Lanes[k] * beam * exp(-max(z, 0) * .55) * .55 * step(-.35, z); c += half3(1, .06, .08) * _Red[k] * beam * .8;
                for (int b = 0; b < 12; b++) c += half3(.42, .34, .62) * _Bars[b].y * saturate(1.2 - abs(z - _Bars[b].x) / (pz + .012)) * .35;
                float ln = min(frac(x), 1 - frac(x)); c = lerp(c, half3(.75, .42, .10) * .55, saturate(1.4 - ln / px) * .55); float side = min(x, 4 - x); half3 gold = lerp(half3(.95, .50, .10), half3(1, .85, .35), _Show.x * _Show.y); c = lerp(c, gold * (1 + .8 * _Show.y), saturate((.055 - side) / px));
                // where one taps: a soft frame in the lane's colour, with a bright line through it
                float2 q = abs(float2(u, z)) - float2(.43, .30) + .10; float d = min(max(q.x, q.y), 0) + length(max(q, 0)) - .10; float fr = saturate(1.5 - abs(d) / (px * 1.3)); c += LANE[k] * saturate(.5 - d / px) * (.10 + .35 * _Lanes[k]); c = lerp(c, lerp(LANE[k], half3(1, 1, 1), .35) * (1.1 + _Lanes[k]), fr); c = lerp(c, half3(1.5, 1.4, 1.1), saturate(1.3 - abs(z) / (pz * 1.4)) * .75);
                return half4(Safe(c), saturate((side + .02) / px));
            }
            ENDHLSL
        }
    }
}
