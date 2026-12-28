// A tapestry. _Fx.x says what a quad shows (the enum M in ArrowHero.Look.cs), y z w are its own numbers; places are in the world's units. The cloth is woven: its colours are asked for once per crossing of threads, so every shape in it has steps, as on a loom.
Shader "Sap/ArrowHero"
{
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    struct A { float3 pos : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float4 _AhAt; /* seconds, middle y, half width, half height */ float4 _AhHit; /* x, y, how hard, chapter */ float4 _AhA, _AhB, _AhW, _AhG; float _AhRoom; float4 _AhRoll; /* where the roll lies, how thick, whether the cloth is being rolled */
    static const float2 SUN = float2(-.5, .86); static const float3 CREAM = float3(.90, .79, .55), INK = float3(.022, .008, .014);
    float Bx(float2 p, float2 h, float r) { float2 q = abs(p) - h + r; return length(max(q, 0)) + min(max(q.x, q.y), 0) - r; }
    float Sg(float2 p, float2 a, float2 b, float r) { float2 e = b - a, q = p - a; return length(q - e * saturate(dot(q, e) / dot(e, e))) - r; }
    float El(float2 p, float2 r) { float k = length(p / r); return (k - 1) * min(r.x, r.y); }
    float SU(float a, float b, float k) { float h = saturate(.5 + .5 * (b - a) / k); return lerp(b, a, h) - k * h * (1 - h); }
    float N2(float2 p) { float2 i = floor(p), f = frac(p); f = f * f * (3 - 2 * f); return lerp(lerp(Hash21(i), Hash21(i + float2(1, 0)), f.x), lerp(Hash21(i + float2(0, 1)), Hash21(i + 1), f.x), f.y); }
    // ---- the large figures of the ground, as in old tapestries: a tree, a hare, a bird, a branch in flower; about two units high. x: how far outside, y: which part of it (0 body, 1 dark, 2 light, 3 fruit or petal)
    void Part(inout float2 o, float d, float part) { if (d < 0) o = float2(d, part); else if (o.x > 0) o.x = min(o.x, d); }
    float2 Figure(int k, float2 p)
    {
        float2 o = float2(9, 0);
        if (k == 0)
        {
            Part(o, min(Sg(p, float2(0, -1), float2(.05, .2), .085), min(Sg(p, float2(.03, -.2), float2(-.45, .22), .05), Sg(p, float2(.04, -.05), float2(.48, .30), .05))), 1); Part(o, Sg(p, float2(-.30, -1), float2(.30, -1), .05), 1);
            float2 b[6] = { float2(-.52, .28), float2(.54, .34), float2(-.30, .72), float2(.32, .78), float2(0, 1.06), float2(0, .42) }; for (int i = 0; i < 6; i++) { float2 q = p - b[i]; float r = length(q), an = atan2(q.y, q.x); Part(o, r - .30 - .035 * cos(an * 7), 0); Part(o, max(abs(r - .20) - .022, 0 - q.y), 1); Part(o, length(q - float2(.05, -.10)) - .062, 3); }
        }
        else if (k == 1)
        {
            // a hare that sits up and listens
            Part(o, El(p - float2(-.12, -.45), float2(.52, .44)), 0); Part(o, El(p - float2(.22, -.02), float2(.27, .40)), 0); Part(o, El(p - float2(.38, .42), float2(.27, .20)), 0); Part(o, min(Sg(p, float2(.28, .55), float2(.08, 1.12), .075), Sg(p, float2(.38, .58), float2(.34, 1.18), .075)), 0); Part(o, Sg(p, float2(.35, .02), float2(.42, -.80), .065), 0); Part(o, Sg(p, float2(-.35, -.84), float2(.12, -.84), .07), 0);
            Part(o, length(p - float2(-.64, -.42)) - .12, 2); Part(o, length(p - float2(.45, .46)) - .04, 1); Part(o, abs(El(p - float2(-.20, -.52), float2(.30, .26))) - .025, 1);
        }
        else if (k == 2)
        {
            // a bird with a long tail
            Part(o, El(float2(p.x * .94 + p.y * .34, p.y * .94 - p.x * .34) - float2(.02, .02), float2(.50, .30)), 0); Part(o, length(p - float2(.44, .40)) - .19, 0); for (int i = 0; i < 3; i++) Part(o, Sg(p, float2(-.35, -.14), float2(-1.05, -.62 + i * .24), .065), i == 1 ? 2 : 0); Part(o, Sg(p, float2(.60, .40), float2(.76, .35), .04), 3);
            Part(o, El(p - float2(-.10, .04), float2(.30, .16)), 2); Part(o, max(abs(frac(p.x * 7) - .5) - .17, El(p - float2(-.10, .04), float2(.27, .13))), 1); Part(o, length(p - float2(.48, .44)) - .04, 1); Part(o, min(Sg(p, float2(.02, -.28), float2(.08, -.60), .03), Sg(p, float2(.16, -.24), float2(.24, -.58), .03)), 1);
        }
        else
        {
            // a branch that swings from side to side, leaves by twos, three open flowers
            float y = clamp(p.y, -1.15, 1.1), x = .26 * sin(y * 2.6); Part(o, length(float2((p.x - x) * .8, p.y - y)) - .045, 1); for (int i = 0; i < 6; i++) { float h = -.95 + i * .36, s = i % 2 == 0 ? 1 : -1; float2 q = p - float2(.26 * sin(h * 2.6) + s * .24, h + .08); Part(o, El(float2(q.x * .85 + s * q.y * .5, q.y * .85 - s * q.x * .5), float2(.22, .085)), 0); }
            float2 f[3] = { float2(.12, 1.10), float2(-.52, .30), float2(.50, -.28) }; for (int j = 0; j < 3; j++) { float2 q = p - f[j]; float an = atan2(q.y, q.x); Part(o, length(q) - .20 - .06 * cos(an * 5 + j), 3); Part(o, length(q) - .075, 2); }
        }
        return o;
    }
    /// which figures lie on this room's ground: place, size (below 0: looks the other way) and kind
    float4 Lay(int room, int i)
    {
        int r = (room - 1) % 5; if (r == 0) return i == 0 ? float4(-1.7, 1.2, 1.35, 0) : i == 1 ? float4(1.75, -1.0, -1.05, 1) : i == 2 ? float4(1.7, 6.6, -1.0, 2) : float4(-1.9, 6.4, .8, 3);
        if (r == 1) return i == 0 ? float4(0, 1.3, 1.35, 3) : i == 1 ? float4(-2.2, -.6, 1.0, 2) : i == 2 ? float4(2.2, 1.6, -1.0, 2) : float4(0, 6.7, 1.0, 1);
        if (r == 2) return i == 0 ? float4(-1.7, -.6, 1.15, 1) : i == 1 ? float4(1.7, -.6, -1.15, 1) : i == 2 ? float4(0, 1.9, 1.2, 0) : float4(0, 6.6, 1.0, 2);
        if (r == 3) return i == 0 ? float4(1.6, .4, 1.4, 0) : i == 1 ? float4(-1.9, .9, 1.2, 3) : i == 2 ? float4(-1.4, -2.6, .9, 2) : float4(0, 6.5, -1.0, 1);
        return i == 0 ? float4(-2.1, .4, 1.3, 3) : i == 1 ? float4(2.1, .4, -1.3, 3) : i == 2 ? float4(0, 2.0, 1.6, 0) : float4(0, 6.8, -1.1, 2);
    }
    // ---- the woven picture: what colour the thread at c has
    float3 Woven(float2 c, float open)
    {
        float ch = _AhHit.w; float2 a = float2(abs(c.x), c.y); float room = max(a.x - 3.8, abs(c.y - 2.2) - 6.2), sel = max(a.x - 4.55, max(-4.95 - c.y, c.y - 40));
        if (room < 0)
        {
            // the meadow: two greens that comb into each other, and small flowers that stay behind everything that moves
            float comb = frac(floor(c.y / .08) * .5) * .16; float3 col = lerp(_AhA.rgb, _AhB.rgb, step(.5, N2(c * float2(.55, .42) + 3) + comb));
            float2 g = floor(c / 1.55), l = frac(c / 1.55) * 1.55 - .775; float h = Hash21(g + 7), k = Hash21(g + 31); l -= (float2(h, k) - .5) * .8; float r = length(l), an = atan2(l.y, l.x);
            float3 f = h < .33 ? float3(.46, .20, .19) : h < .66 ? float3(.24, .33, .50) : float3(.52, .43, .20); if (ch > .5) f = ch < 1.5 ? float3(.62, .17, .03) : float3(.42, .50, .72);
            float leaf = min(Sg(l, float2(0, -.42), float2(0, 0), .03), min(El(l - float2(.13, -.28), float2(.13, .06)), El(l - float2(-.13, -.34), float2(.13, .06)))); col = lerp(col, _AhB.rgb * (ch > 1.5 ? .8 : 1.7), step(leaf, 0) * step(.25, k) * .7);
            if (k > .25) { float pet = .13 + .055 * cos(an * 5 + h * 6); col = lerp(col, f, step(r, pet) * .75); col = lerp(col, _AhG.rgb * .8, step(r, .055) * .8); }
            // the figure takes the place of the small flowers; always close to the ground's own light, so that what moves is clearer
            // (only the nearest one is worked out: written out four times over, this made the shader so long that a computer took a quarter of a minute to compile it)
            float4 at = 0; float near = 1; for (int m = 0; m < 4; m++) { float4 a4 = Lay((int)(_AhRoom + .5), m); float2 e = abs(c - a4.xy) / abs(a4.z); float far = max(e.x / 1.3, e.y / 1.6); if (far < near) { near = far; at = a4; } }
            float s = max(abs(at.z), .01); float2 q = (c - at.xy) / s; q.x *= at.z < 0 ? -1 : 1; float2 fg = near < 1 ? Figure((int)(at.w + .5), q) : float2(9, 0); if (near < 1 && fg.x * s <= .13) { float3 gr = lerp(_AhA.rgb, _AhB.rgb, .5), lit = at.w > 1.5 && at.w < 2.5 ? gr * float3(.95, 1.10, 2.2) + float3(.015, .03, .05) : at.w > .5 && at.w < 1.5 ? gr * float3(2.0, 1.28, 1.35) : gr * float3(1.22, 1.36, .82);
                col = fg.x > 0 ? gr * .60 : fg.y < .5 ? lit : fg.y < 1.5 ? gr * float3(.72, .50, .50) : fg.y < 2.5 ? gr * float3(2.2, 1.65, 1.8) : gr * float3(2.6, .98, .95); if (ch > 1.5) col = lerp(gr, col, .5); }
            // the wall's shade on the floor
            col *= 1 - .42 * step(room, -0.0) * (step(-.24, c.x - 9e9) + step(8.4 - c.y, .34) + step(c.x + 3.8, .24) * step(8.4 - c.y, 99)) ; return col;
        }
        if (sel > 0) return float3(.012, .006, .008);
        if (room < .60 && c.y < 9.01 && c.y > -4.61)
        {
            float door = a.x - 1; if (c.y > 8.4 && door < 0) return lerp(INK * 1.5, float3(1.0, .78, .30), open * (.55 + .45 * step(.5, frac(c.y * 3 + floor(c.x * 6) * .5)))); if (c.y > 8.4 && door < .22) return _AhG.rgb * 1.05;
            // the wall: a dark band with a chain of lozenges between two gold threads
            float e = min(room, .60 - room); if (e < .085) return _AhG.rgb * .85; float s = a.x > 3.8 && abs(c.y - 2.2) < 6.2 ? c.y : c.x; float2 q = float2(abs(frac(s / .62) - .5) * .62, abs(room - .30)); float z = q.x + q.y; return z < .10 ? _AhG.rgb * .9 : z < .19 ? _AhW.rgb * .6 : z < .25 ? lerp(_AhW.rgb, CREAM, .55) : _AhW.rgb;
        }
        // the hem around it: deep madder, a fine tooth pattern along the edges
        float3 hem = float3(.105, .022, .040); float tooth = abs(frac(c.x / .5) - .5) * .5; if (c.y < -4.61) return -4.95 - c.y + .1 > -tooth ? _AhG.rgb * .5 : hem; float band = frac((c.y - 9) / 6.0) * 6.0; if (band < .30 && band > .06 + tooth * .7) return _AhG.rgb * .42; return hem * (1 + .25 * step(.5, frac(floor(c.y / .08) * .5 + floor(c.x / .16) * .5)));
    }
    ENDHLSL
    SubShader
    {
        Tags { "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent-100" }
        Pass
        {
            Tags { "LightMode" = "UniversalForward" } Blend SrcAlpha OneMinusSrcAlpha ZWrite Off ZTest Always Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling forcemaxcount:125 nolightprobe nolightmap
            // three small shaders instead of one long one: the cloth, the creatures, and all other pieces; each is compiled once, before the first picture
            #pragma multi_compile_local_fragment _ CLOTH FOLK
            struct V { float4 cs : SV_POSITION; float2 ws : TEXCOORD0; float2 q : TEXCOORD1; nointerpolation half4 t : TEXCOORD2; nointerpolation float4 f : TEXCOORD3; };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); float3 w = TransformObjectToWorld(i.pos); o.ws = w.xy; o.cs = TransformWorldToHClip(w); float4x4 m = GetObjectToWorldMatrix(); o.q = i.pos.xy * float2(length(m._m00_m10_m20), length(m._m01_m11_m21));
                float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.t = half4(Lin(t.rgb), t.a); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); return o;
            }
            // ---- sewn-on pieces, laid one over the other: d is the way to the edge (inside below 0), g which way out it is
            static float px; static float2 gx, gy;
            float2 Out(float d) { float2 g = float2(ddx(d) / gx.x, ddy(d) / gy.y); return g / max(length(g), 1e-3); }
            void Over(inout half4 o, half3 c, float a) { a = saturate(a); o.a = a + o.a * (1 - a); o.rgb = lerp(o.rgb, c, a / max(o.a, 1e-3)); }
            float In(float d) { return saturate(.5 - d / px); }
            /// satin stitch: threads side by side along dir, padded underneath so that the piece is round
            half3 Satin(half3 c, float2 p, float d, float2 dir, float fat)
            {
                float2 g = Out(d); float x = dot(p, float2(-dir.y, dir.x)), k = x / .055, n = Hash21(float2(floor(k), 3)), fine = saturate(1.35 - px / .055 * 1.6); float l = frac(k) - .5; float gap = floor(dot(p, dir) / .42 + n); float end = abs(frac(dot(p, dir) / .42 + n) - .5) * 2;
                float s = 1 + fine * (.26 * l * (dir.x > .5 ? 1 : -1) - .30 * smoothstep(.34, .5, abs(l)) - .22 * smoothstep(.90, 1, end)) + (Hash21(float2(floor(k), gap)) - .5) * .16; float up = saturate(1 + d / fat); return c * s * (1 + dot(g, SUN) * up * up * .62) + (half3)(pow(saturate(dot(g, SUN) * up), 3) * .10);
            }
            /// the edge: cream whip stitches all round, so that every creature stands off the floor
            void Hem(inout half4 o, float2 p, float d, half3 c, float n) { float an = atan2(p.y, p.x) / 6.2832 * n; float st = abs(frac(an) - .5) * 2, fine = saturate(1.6 - px * 26); half3 k = c * (1 + dot(Out(d), SUN) * .25) * lerp(.88, lerp(1.06, .42, smoothstep(.62, .92, st)), fine); Over(o, INK, In(d - .10) * .85); Over(o, k, In(d - .065)); }
            void Outline(inout half4 o, float d) { Over(o, INK, In(d - .15)); }
            void Shade(inout half4 o, float d) { Over(o, INK * .5, .55 * smoothstep(.17, -.10, d)); }
            void Eye(inout half4 o, float2 p, float r, float2 look) { float d = length(p) - r; Over(o, INK, In(d - .035)); Over(o, half3(.95, .92, .82), In(d)); Over(o, INK, In(length(p - look * r * .42) - r * .52)); Over(o, half3(1, 1, 1), In(length(p - look * r * .42 - float2(-.2, .24) * r) - r * .17)); }

            float Body(int m, float2 q, float s, float w)
            {
                q /= s; float d = 9;
                if (m == 0) { float y = q.y + .1; d = max(abs(q.x) - lerp(1.02, .42, saturate((y + 1.25) / 1.7)), max(-y - 1.2 - .07 * cos(q.x * 12), y - .45)); d = SU(d, length(q - float2(0, .78)) - .66, .12); d = SU(d, Sg(q, float2(-.1 * w, 1.15), float2(-.62 * w - .1, 1.62), .13), .22); }
                else if (m == 1) { d = max(El(q - float2(0, -.05), float2(1.04, 1.02)), -q.y - .74 - .08 * cos(q.x * 9.5 + 3.14)); }
                else if (m == 2) { float y = q.y; d = max(abs(q.x + .10 * smoothstep(.6, 1.5, y)) - lerp(.98, .04, saturate((y + 1.05) / 2.65)), -y - .98 - .06 * cos(q.x * 11)); d = SU(d, length(q - float2(0, .28)) - .56, .2); d = min(d, Sg(q, float2(.86, -.95), float2(.86, .85), .055)); d = min(d, length(q - float2(.86, 1.0)) - .21); }
                else if (m == 3) { float an = atan2(q.y, q.x); d = length(q * float2(.94, 1.04)) - 1 - .035 * sin(an * 5 + _AhAt.x * 3); d = SU(d, 9, .1); }
                else if (m == 4) d = length(q) - 1;
                else if (m == 5) { d = El(q, float2(.62, .66)); d = min(d, Sg(float2(abs(q.x), q.y), float2(.3, .5), float2(.42, .88), .09)); float2 a = float2(abs(q.x), q.y); float v = a.x - .3; a.y -= v * w * .55; float wing = max(max(a.y - .34 + v * .06, -a.y - .42 + .16 * abs(sin(v * 4.2))), a.x - 1.72); d = min(d, wing); }
                else if (m == 6) { float2 a = float2(abs(q.x), q.y); d = Bx(q - float2(0, -.12), float2(.80, .66), .16); d = min(d, Bx(q - float2(0, .80), float2(.46, .34), .14)); d = min(d, Bx(a - float2(1.02, -.18), float2(.21, .56), .14)); }
                else if (m == 7) { d = El(q - float2(0, -.12), float2(1.04, .90)); float2 a = float2(abs(frac((q.x + .6) / .4) - .5) * .4, q.y - .70); float crown = max(abs(q.x) - .60, max(-a.y, a.y - .52 + a.x * 1.9)); d = min(d, crown); }
                return d * s;
            }
            half4 frag(V i) : SV_Target
            {
                int m = (int)(i.f.x + .5); float2 q = i.q; float4 f = i.f; half3 c = i.t.rgb; float T = _AhAt.x; half4 o = 0; gx = float2(ddx(i.ws.x), 0); gy = float2(0, ddy(i.ws.y)); gx.x = abs(gx.x) < 1e-7 ? 1e-7 : gx.x; gy.y = abs(gy.y) < 1e-7 ? 1e-7 : gy.y; px = abs(gx.x) + 1e-6;
                #if defined(CLOTH)
                {
                    float2 p = i.ws; float2 v = p - _AhHit.xy; float r = length(v); p -= v / max(r, .2) * sin(r * 5 - T * 26) * exp(-r * 1.1) * .07 * _AhHit.z; float2 pit = float2(.16, .08); float row = floor(p.y / pit.y), sh = .5 * frac(row * .5) * 2; float cx = floor(p.x / pit.x + sh); float2 cell = float2((cx - sh + .5) * pit.x, (row + .5) * pit.y), l = (p - cell) / pit;
                    bool roll = _AhRoll.z > .5, wound = roll && abs(p.x) < 4.60 && abs(p.y - _AhRoll.x) < _AhRoll.y; float u = (p.y - _AhRoll.x) / max(_AhRoll.y, .01); float2 b = float2(p.x, clamp(_AhRoll.x + asin(clamp(u, -1, 1)) * _AhRoll.y, -4.5, 8.95)); b = (floor(b / pit) + .5) * pit;
                    float3 k = Woven(wound ? b : cell, wound ? 0 : f.y); float n = Hash21(float2(cx, row)), rw = Hash21(float2(row, 9)); float fine = saturate(1.5 - px / pit.y * 1.7); bool cloth = abs(cell.x) < 4.55 && cell.y > -4.95 && !(roll && cell.y < _AhRoll.x);
                    if (wound) { // the roll: the cloth's paler back wound round a rod
                        k = lerp(k, dot(k, .333) + .06, .35); k *= .35 + 1.05 * sqrt(saturate(1 - (u - .3) * (u - .3) / 1.7)) * (1 - .55 * u * u); k *= 1 - .4 * fine * smoothstep(.30, .5, abs(l.y)); if (abs(u) > .93) k = INK; return half4(Safe(k), 1); }
                    if (!cloth && abs(p.x) < 4.5 && (p.y <= -4.86 || roll && p.y < _AhRoll.x)) { // the warp hangs out below the last row and is tied to the beam
                        float w = p.x / .16, e = abs(frac(w) - .5) * 2, id = Hash21(float2(floor(w), 1)); float3 th = CREAM * (.34 + .18 * id) * (1 - e * e) * step(e, .62); float beam = _AhAt.y - _AhAt.w + .62; float3 wood = lerp(float3(.16, .062, .022), float3(.27, .115, .045), N2(float2(p.x * .8, p.y * 9))) * (.55 + .75 * saturate(1 - abs(p.y - beam) / .5)); k = lerp(k, th, step(e, .62)); if (p.y < beam + .42) k = wood * (p.y > beam + .36 ? .5 : 1); if (roll && p.y > -4.86) k *= 1 - .6 * smoothstep(_AhRoll.y + .7, _AhRoll.y, _AhRoll.x - p.y); return half4(Safe(k * (.75 + .25 * smoothstep(0, -.9, p.y + 5.2))), 1); }
                    if (abs(p.x) > 4.62) { // the posts of the loom on a wide screen, and the dark room behind
                        float e = abs(abs(p.x) - 5.12); k = e < .40 ? lerp(float3(.13, .050, .018), float3(.24, .10, .038), N2(float2(p.x * 9, p.y * .7))) * (.45 + .85 * saturate(1 - e / .42)) * (1 + .25 * sign(p.x) * (abs(p.x) - 5.12)) : float3(.020, .010, .013) * (1 + N2(p * 1.5)); return half4(Safe(k), 1); }
                    if (cloth) { k *= 1 + fine * (.36 * l.y + .10 * -l.x - .34 * smoothstep(.30, .5, abs(l.y)) - .20 * smoothstep(.36, .5, abs(l.x))) + (n - .5) * .16 + (rw - .5) * .10; k *= .94 + .10 * sin(p.x * 1.1 + p.y * .23 + sin(p.y * .5 + T * .35) * .9 + T * .3); k *= 1.10 - .20 * saturate(length(float2(p.x / 7, (p.y - 3.4) / 12))); }
                    return half4(Safe(k), 1);
                }
                #else
                if (_AhRoll.z > .5 && m < 21 && abs(i.ws.x) < 4.7 && i.ws.y > -4.7 && i.ws.y < min(8.95, _AhRoll.x + _AhRoll.y)) discard;
                #if !defined(FOLK)
                if (m == 21) { half4 t = i.t; if (f.y > 0) { float2 e = abs(i.ws - float2(0, _AhAt.y)) / _AhAt.zw; t.a *= smoothstep(.55, 1.15, max(e.x, e.y) * .7 + length(e) * .3); } return t; }
                if (m == 12) { float2 a = float2(abs(q.x) - f.y / 2 + f.z / 2, q.y); a.x = max(a.x, 0); float d = length(a) - f.z / 2; float tw = frac((q.x + q.y * 1.2) / (f.z * 1.3)); Over(o, INK, In(d - .025) * .5); Over(o, c * (.72 + .5 * tw) * (1 + q.y / f.z * .5), In(d)); o.a *= i.t.a; return half4(Safe(o.rgb), o.a); }
                #else
                if (m <= 7)
                {
                    float s = f.y, hot = m == 0 ? 0 : f.z, w = m == 0 ? f.z : m == 5 ? f.w : f.w; float d = Body(m, q, s, w); Shade(o, Body(m, q + float2(-.09, .13), s, w)); float2 u = q / s; half3 base = lerp(c, half3(1, .05, .02), hot * .75);
                    if (m == 0)
                    {
                        // the archer: a cloak of gold thread, two boots, a face in the hood's shade
                        float st = f.w; float2 b1 = u - float2(-.36, -1.30 + max(0, sin(st)) * .22), b2 = u - float2(.36, -1.30 + max(0, -sin(st)) * .22); float bo = min(El(b1, float2(.26, .20)), El(b2, float2(.26, .20))) * s; Over(o, CREAM, In(bo - .05)); Over(o, half3(.20, .055, .025), In(bo)); Outline(o, d); Hem(o, u, d, half3(1, .97, .86), 34);
                        half3 g = Satin(c, q, d, normalize(float2(u.x * .55, 1)), .22); float sheen = pow(saturate(1 - abs(frac((u.x * .5 + u.y) * .32 - T * .22) - .5) * 5), 2); g += c * sheen * .55; Over(o, g, In(d)); float belt = abs(u.y + .42) - .085; Over(o, half3(.42, .035, .03), In(max(belt * s, d + .02))); float cl = abs(u.x) - .035; Over(o, c * .42, In(max(max(cl, u.y - .15) * s, d + .02)));
                        float2 h = u - float2(.10 * w, .74); float fc = El(h, float2(.44, .46)); Over(o, half3(.13, .035, .02), In((fc - .10) * s)); Over(o, half3(.86, .50, .29), In(fc * s)); float2 e = float2(abs(h.x - .10 * w) - .17, h.y - .02); Over(o, INK, In((El(e, float2(.075, .115))) * s)); float fringe = max(fc, -(h.y - .20 - abs(h.x) * .3)); Over(o, half3(.45, .16, .03), In(fringe * s));
                    }
                    else
                    {
                        Hem(o, u, d, m == 7 ? half3(1, .80, .42) : CREAM, m >= 6 ? 64 : m == 4 ? 26 : 36); float2 dir = m == 2 ? normalize(float2(u.x * .35, 1)) : m == 5 ? float2(1, 0) : m == 6 ? float2(0, 1) : float2(.94, .34);
                        if (m == 6) { float2 b = floor(float2(u.x * 2.2 + frac(floor(u.y * 2.6) * .5), u.y * 2.6)); base *= .72 + .5 * Hash21(b + 3); if (u.y > .44 && u.y < .62 || u.y > 1.0) base = lerp(base, half3(.13, .30, .08), .85); } if (m == 7 && u.y > .60) base = half3(1, .58, .10); if (m == 2 && u.y > .62) base *= .62; if (m == 2 && u.x > .76) base = u.y > .75 ? half3(1, .10, .52) : half3(.30, .13, .05);
                        Over(o, Satin(base, q, d, dir, m == 5 ? .16 : .34 * s + .1), In(d)); float2 lk = float2(clamp(f.w, -1, 1), -.25);
                        if (m == 1) { Eye(o, q - float2(-.34, .20) * s, .25 * s, lk); Eye(o, q - float2(.34, .20) * s, .25 * s, lk); float mo = max(El(u - float2(0, -.30), float2(.34, .20)), u.y + .30); Over(o, INK, In(mo * s)); Over(o, half3(.95, .92, .82), In(max(mo, abs(abs(u.x) - .13) - .055) * s) * step(-.42, u.y)); float br = abs(u.y - .50 + abs(u.x) * -.34 * step(.1, hot)) - .05; Over(o, INK, In(max(br, abs(abs(u.x) - .34) - .27) * s)); }
                        if (m == 2) { float fc = El(u - float2(0, .24), float2(.42, .38)); Over(o, INK, In(fc * s)); float2 e = float2(abs(u.x - lk.x * .08) - .17, u.y - .26); Over(o, half3(1, .30, .75) * (1.1 + hot), In((El(e, float2(.10, .075))) * s)); float star = abs(frac(atan2(u.y + .38, u.x) / 6.2832 * 5) - .5); Over(o, half3(1, .62, .12), In((length(u - float2(0, -.38)) - .11 - star * .18) * s)); }
                        if (m == 3 || m == 4)
                        {
                            for (int k = m == 3 ? -1 : 0; k < 2; k += 2) { float2 e = u - float2(k * .44, .16); if (m == 4) e = u - float2(0, .1); float r = m == 3 ? .27 : .42; float b = length(e) - r; Over(o, INK, In((b - .06) * s)); Over(o, half3(.95, .92, .82) * (1 + dot(e, SUN) * .5), In(b * s)); float2 h = abs(e) - r * .32; Over(o, INK, In((length(h) - r * .17) * s)); if (m == 4) break; }
                            float2 mm = u - float2(0, m == 3 ? -.34 : -.50); float mo = abs(mm.y - mm.x * mm.x * .7) - .045; Over(o, INK, In(max(mo, abs(mm.x) - .34) * s)); if (m == 3) { float seam = abs(u.x) - .03, sz = max(abs(u.x) - .13, abs(frac(u.y * 4.5) - .5) / 4.5 - .035); float cut = step(.12, abs(u.y + .32)); Over(o, INK, In(max(seam * s, d + .05)) * cut); Over(o, CREAM, In(max(sz * s, d + .05)) * cut); }
                        }
                        if (m == 5) { float2 e = float2(abs(u.x) - .22, u.y - .12); Over(o, half3(1, .72, .10) * 1.2, In(El(e, float2(.15, .11)) * s)); Over(o, INK, In(El(e, float2(.04, .10)) * s)); Over(o, half3(.95, .92, .82), In(max(abs(abs(u.x) - .14) - .05, abs(u.y + .28) - .10) * s)); }
                        if (m == 6) { float e = Bx(float2(abs(u.x) - .21, u.y - .84), float2(.12, .075), .03); Over(o, INK, In((e - .05) * s)); Over(o, half3(1, .28, .04) * (1.2 + hot), In(e * s)); }
                        if (m == 7) { Eye(o, q - float2(-.36, .18) * s, .22 * s, lk); Eye(o, q - float2(.36, .18) * s, .22 * s, lk); Over(o, INK, In(max(abs(u.y - .46 + abs(u.x) * -.4) - .06, abs(abs(u.x) - .36) - .28) * s)); float mo = max(El(u - float2(0, -.30), float2(.46, .30)), u.y + .28); Over(o, INK, In(mo * s)); Over(o, half3(.95, .92, .82), In(max(mo, abs(frac(u.x * 3.2) - .5) / 3.2 - .10) * s) * step(-.40, u.y)); Over(o, half3(.75, .05, .20), In((length(float2(abs(u.x) - .30, u.y - .90)) - .08) * s)); Over(o, half3(.10, .35, .80), In((length(u - float2(0, .92)) - .09) * s)); }
                    }
                    o.a *= i.t.a; return half4(Safe(o.rgb), o.a);
                }
                #endif
                #if !defined(FOLK)
                if (m == 8) { float r = length(q), an = atan2(q.y, q.x), R = f.y * (.95 + .07 * sin(an * 14 + T * 9 + f.z)); Over(o, c * .8, .40 * smoothstep(R * 2, R * .6, r)); Over(o, half3(1, .95, .92), In(r - R - .055)); Over(o, half3(.20, .0, .10), In(r - R)); float y = abs(frac((q.x * cos(T * 4 + f.z) + q.y * sin(T * 4 + f.z)) / .075) - .5) * 2; Over(o, c * (.85 + .55 * y) * (1 + dot(q, SUN) * 1.6), In(r - R + .035)); return half4(Safe(o.rgb), o.a); }
                if (m == 9)
                {
                    // a quilted cushion: lozenges sewn down with a button where the seams cross
                    float2 h = f.yz; float d = Bx(q, h, .13); Over(o, INK * .4, .62 * smoothstep(.26, -.12, Bx(q + float2(-.13, .20), h, .16))); float2 a = float2(q.x + q.y, q.x - q.y) / .46; float2 e = abs(frac(a) - .5); float sm = (.5 - max(e.x, e.y)) * .46; float2 g = (frac(a) - .5); float2 bul = float2(g.x + g.y, g.x - g.y); Over(o, INK, In(d - .06)); Over(o, CREAM * (.8 + .2 * step(.5, frac((q.x + q.y) * 9))), In(d - .025));
                    half3 k = c * (.90 + dot(bul, SUN) * .42 + (N2(q * 40) - .5) * .12); k *= lerp(.52, 1, smoothstep(0, .07, sm)); float2 b = frac(a + .5) - .5; float bt = length(float2(b.x + b.y, b.x - b.y)) * .23 - .05; k = lerp(k, half3(.42, .05, .05), In(bt)); k *= 1 + dot(Out(d), SUN) * .5 * saturate(1 + d / .16); Over(o, k, In(d)); return half4(Safe(o.rgb), o.a);
                }
                if (m == 10)
                {
                    // water of blue silk: silver running stitches wander over it
                    float2 h = f.yz; float d = Bx(q, h, .34) + .04 * sin(q.x * 7 + q.y * 5); Over(o, INK, In(d - .10) * .8); Over(o, CREAM * lerp(.45, 1, step(.4, frac((atan2(q.y / h.y, q.x / h.x)) * 6))), In(d - .055)); float y = q.y + .05 * sin(q.x * 5 + T * 1.6); float row = floor(y / .17), l = frac(y / .17) - .5; float run = step(.45, frac(q.x / .5 + Hash21(float2(row, 2)) * 5 + T * (.15 + .1 * Hash21(float2(row, 5))))); half3 k = c * (.70 + .28 * sin(q.y * 38) * saturate(1.4 - px * 30) + .25 * N2(q * 2 + T * .3)); k = lerp(k, half3(.75, .88, 1), run * smoothstep(.16, .06, abs(l)) * .75); k *= 1 - .4 * smoothstep(-.22, 0, d); Over(o, k, In(d)); return half4(Safe(o.rgb), o.a);
                }
                if (m == 11) { float r = length(q), an = atan2(q.y, q.x) / 6.2832 * 14 + T * 1.2, d = abs(r - f.y) - .05, ds = max(d, (abs(frac(an) - .5) - .30) * 6.2832 * f.y / 14); Over(o, INK, In(ds - .035) * .7); Over(o, c * 1.15, In(ds)); return half4(Safe(o.rgb), o.a); }
                if (m == 13) { float op = f.y; for (int k = 0; k < 5; k++) { float x = -.8 + k * .4; float to = k < 2 ? -1.02 : k > 2 ? 1.02 : (k == 2 ? 1.04 : 0); x = lerp(x, to, op); float y = q.y; float b = sin((y + .5) * 3.1) * .05 * (1 - op); float d = max(abs(q.x - x - b) - .075, abs(y) - .40 * (1 - op * .15)); float tw = frac((q.x - x) * 4 + y * 5); Over(o, INK, In(d - .04) * .8); Over(o, c * (.62 + .55 * tw), In(d)); } if (op < 1) { float d = max(abs(q.y - .02) - .06, abs(q.x) - lerp(1, 0, op)); Over(o, INK, In(d - .035) * .8); Over(o, half3(.75, .06, .05) * (.7 + .5 * frac(q.x * 5 + q.y * 3)), In(d)); } return half4(Safe(o.rgb), o.a); }
                #else
                if (m == 14)
                {
                    // the bow, turned so that up is where he shoots; the string is drawn back, let go it snaps
                    float pull = f.y * f.z; float2 e = q - float2(0, -.16); float r = length(e), an = abs(atan2(e.x, e.y)); float d = max(abs(r - .62) - .055 * (1.2 - an * .5), (an - 1.05) * .6); float2 tip = float2(sin(1.05), cos(1.05)) * .62 + float2(0, -.16); float2 nock = float2(0, tip.y - .06 - .26 * pull), a = float2(abs(q.x), q.y); float s = Sg(a, tip, nock, .014); Over(o, half3(.95, .90, .75), In(s)); Over(o, CREAM, In(d - .045)); Over(o, half3(.30, .10, .03) * (1 + dot(normalize(e), SUN) * .4), In(d)); Over(o, half3(1, .60, .12), In(max(d, .88 - an)));
                    if (f.z > .5) { float ar = max(abs(q.x) - .03, abs(q.y - nock.y - .36) - .36); Over(o, INK, In(ar - .025)); Over(o, half3(.75, .50, .22), In(ar)); float2 h = q - float2(0, nock.y + .74); float hd = max(abs(h.x) - (.10 - h.y * .55), -h.y - .02); Over(o, INK, In(hd - .02)); Over(o, half3(1, .80, .35), In(hd)); } o.a *= i.t.a; return half4(Safe(o.rgb), o.a);
                }
                #endif
                #if !defined(FOLK)
                if (m == 15) { float sh = max(abs(q.x) - .035, abs(q.y) - .42); float2 h = q - float2(0, .40); float hd = max(abs(h.x) - (.13 - h.y * .55), -h.y); float2 w = q - float2(0, -.34); float fe = max(abs(w.x) - .11, abs(w.y - abs(w.x) * -.8) - .11); float d = min(sh, min(hd, fe)); Over(o, f.y > 0 ? half3(1, .35, .05) : CREAM, .35 * smoothstep(.20, 0, d)); Over(o, INK, In(d - .035)); Over(o, half3(.95, .82, .55), In(sh)); Over(o, half3(.95, .10, .06), In(fe)); Over(o, f.y > 0 ? half3(1.4, .60, .10) : half3(1.1, .85, .40), In(hd)); return half4(Safe(o.rgb), o.a); }
                if (m == 16) { float2 h = f.zw; float d = Bx(q, h, h.y * .8); Over(o, INK, In(d - .09)); Over(o, CREAM * .9, In(d - .045)); half3 e = half3(.10, .030, .045); float x = (q.x + h.x) / (2 * h.x); float st = abs(frac(q.x / .09) - .5) * 2; half3 k = lerp(e, c * (.70 + .40 * st * saturate(1.5 - px * 20)) * (1 + q.y / h.y * .32), step(x, f.y)); Over(o, k, In(d)); return half4(Safe(o.rgb), o.a); }
                if (m == 17) { float r = length(q), R = f.y; float d1 = abs(r - R) - .085, d2 = abs(r - R + .17) - .045; half3 wd = half3(.62, .34, .14) * (.85 + .3 * N2(float2(atan2(q.y, q.x) * 9, r * 40))) * (1 + dot(q / max(r, .01), SUN) * .25); Over(o, CREAM, .10 * In(r - R)); Over(o, INK, In(min(d1, d2) - .035) * .6); Over(o, wd, In(d1)); Over(o, wd * .72, In(d2)); float cl = Bx(q - float2(0, R + .12), float2(.16, .07), .02); Over(o, half3(.85, .58, .20), In(cl)); o.a *= i.t.a; return half4(Safe(o.rgb), o.a); }
                if (m == 18) { float r = length(q), R = f.y; Over(o, INK, .5 * smoothstep(R + .16, R - .1, length(q + float2(-.05, .10)))); half3 wd = half3(.90, .72, .42) * (1 + dot(q, SUN) * .5); Over(o, half3(.35, .15, .05), In(r - R)); Over(o, wd, In(r - R + .05)); Over(o, wd * .72, In(abs(r - R + .15) - .02)); float2 h = abs(q) - .11; Over(o, half3(.22, .08, .03), In(length(h) - .055)); o.a *= i.t.a; return half4(Safe(o.rgb), o.a); }
                if (m == 19)
                {
                    float2 h = f.yz; float d = Bx(q, h, .16); Over(o, INK * .3, .7 * smoothstep(.28, -.1, Bx(q + float2(-.08, .16), h, .2))); float2 t = q / .05; float w = sin(t.x * 3.14) * sin(t.y * 3.14); half3 k = c * (.93 + .09 * w * saturate(1.6 - px * 34)) * (1 + (N2(q * 3) - .5) * .08); Over(o, k, In(d)); float e = abs(d + .15) - .028; float along = abs(q.x) / h.x > abs(q.y) / h.y && abs(q.x) > h.x - .3 ? q.y : q.x; float ds = max(e, (abs(frac(along / .22) - .5) - .32) * .22); Over(o, half3(.62, .045, .035), In(ds)); return half4(Safe(o.rgb), o.a);
                }
                if (m == 22)
                {
                    // the eight skills as small embroidered badges
                    int k = (int)(f.y + .5); float R = f.z, r = length(q); float2 u = q / R; if (k == 5 && f.w > .5) { float2 a = float2(abs(u.x), u.y + .25); float h = a.y + a.x > 1 ? length(a - float2(.42, .72)) - .56 : max(a.x + a.y - 1.0, a.x * .72 - a.y * .72 - .16); h = min(length(float2(abs(u.x) - .42, u.y - .34)) - .50, max(abs(u.x) * .77 + -u.y * .64 - .60, u.y - .30)); Over(o, CREAM, In((h - .18) * R)); Over(o, c * (1 + dot(u, SUN) * .3), In(h * R)); return half4(Safe(o.rgb), o.a); }
                    Over(o, INK, In(r - R - .05)); float st = abs(frac(atan2(q.y, q.x) / 6.2832 * 30) - .5) * 2; Over(o, CREAM * lerp(1, .5, smoothstep(.6, .9, st)), In(r - R)); Over(o, c * .92 * (.9 + .16 * step(.5, frac(q.y / .07))), In(r - R + .08)); float d = 9;
                    if (k == 0) for (int j = -1; j < 2; j++) { float2 a = u - float2(j * .30, j == 0 ? .08 : -.06); d = min(d, min(max(abs(a.x) - .045, abs(a.y) - .40), max(abs(a.x) - .14 + (a.y - .30) * .5, max(.28 - a.y, a.y - .56)))); }
                    if (k == 1) { d = min(Sg(u, float2(-.52, .30), float2(-.05, -.34), .07), Sg(u, float2(-.05, -.34), float2(.40, .30), .07)); d = min(d, min(Sg(u, float2(.44, .36), float2(.14, .30), .07), Sg(u, float2(.44, .36), float2(.44, .04), .07))); }
                    if (k == 2) { d = Sg(u, float2(-.56, 0), float2(.42, 0), .06); d = min(d, min(Sg(u, float2(.56, 0), float2(.28, .20), .07), Sg(u, float2(.56, 0), float2(.28, -.20), .07))); float g = abs(abs(length(u - float2(-.02, 0)) - .32) - .0) - .06; d = min(d, max(g, .13 - abs(u.y))); }
                    if (k == 3) { float2 a = u - float2(0, -.12); a.x += sin(a.y * 7 + T * 5) * .05 * saturate(a.y + .3); d = SU(length(a) - .34, max(abs(a.x) - .30 + a.y * .42, max(-a.y, a.y - .72)), .12); d = max(d, .13 - length(a - float2(0, -.10))); }
                    if (k == 4) { d = min(max(abs(u.x - .12 - (u.y - .3) * .45) - .14, max(-.06 - u.y, u.y - .58)), max(abs(u.x + .10 - (u.y + .3) * .45) - .14 * saturate((u.y + .66) * 2.2), max(-u.y - .62, u.y - .10))); d = min(d, max(abs(u.x) - .26, abs(u.y - .02) - .09)); }
                    if (k == 5 || k == 7) { d = min(length(float2(abs(u.x) - .235, u.y - .16)) - .28, max(abs(u.x) * .77 - u.y * .64 - .345, u.y - .14)); if (k == 7) { float pl = min(max(abs(u.x) - .06, abs(u.y - .06) - .20), max(abs(u.y - .06) - .06, abs(u.x) - .20)); d = max(d, -pl); } }
                    if (k == 6) { d = max(abs(u.x) - .05, abs(u.y + .28) - .30); d = min(d, max(abs(u.x) - .26 + (u.y + .02) * .46, max(-u.y - .02 - abs(u.x) * .3, u.y - .60))); }
                    Over(o, INK, In((d - .07) * R) * .8); Over(o, half3(1, .96, .84), In(d * R)); return half4(Safe(o.rgb), o.a);
                }
                #endif
                return half4(1, 0, 1, 1);
                #endif
            }
            ENDHLSL
        }
    }
}
