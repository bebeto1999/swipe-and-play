// The toy town in late light. GROUND: asphalt, kerbs, sand and sea out of one map of distances (_DkMap: metres to the kerb, minus on the road). HOUSE: a plain box becomes a house with windows, shutters, a shop and pierced walls.
// CAR: the car rapide, its blue, white and yellow, and over them the painting (_DkArt), which grows with _DkPaint. Without a word: solid things with their own colours.
Shader "Sap/DakarRapide"
{
    Properties { _DkArt("Paint", 2D) = "black" {} _DkOrder("Order", 2D) = "black" {} _DkMap("Map", 2D) = "black" {} _DkThing("Thing", Float) = 0 }
    HLSLINCLUDE
    #include "Sap.hlsl"
    UNITY_INSTANCING_BUFFER_START(P)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Tint)
        UNITY_DEFINE_INSTANCED_PROP(float4, _Fx)
    UNITY_INSTANCING_BUFFER_END(P)
    TEXTURE2D(_DkMap); SAMPLER(sampler_DkMap); TEXTURE2D(_DkArt); SAMPLER(sampler_DkArt); TEXTURE2D(_DkOrder); SAMPLER(sampler_DkOrder);
    float4 _DkBox, _DkNow, _DkCar; float _DkThing; /* now: seconds, how much is painted (0 to 1), how much gold; car: where it is, and 1 while houses in front of it give way */
    struct A { float3 pos : POSITION; float3 n : NORMAL; half4 col : COLOR; float4 mat : TEXCOORD0; UNITY_VERTEX_INPUT_INSTANCE_ID };
    float Road(float2 p) { return SAMPLE_TEXTURE2D_LOD(_DkMap, sampler_DkMap, (p - _DkBox.xy + .5) * _DkBox.zw, 0).r; }
    float Coast(float y) { return -30 + 5 * sin(y * .035) + 3 * sin(y * .083 + 1) + max(0, y - 186) * .9 + max(0, -14 - y) * .7; }
    float Box2(float2 p, float2 h) { float2 q = abs(p) - h; return length(max(q, 0)) + min(max(q.x, q.y), 0); }
    float In(float d, float aa) { return saturate(.5 - d / aa); }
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
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap
            #pragma multi_compile_local _ GROUND HOUSE CAR
            struct V { float4 cs : SV_POSITION; float3 ws : TEXCOORD0; float3 p : TEXCOORD1; half3 n : TEXCOORD2; half3 on : TEXCOORD3; half4 col : COLOR; float4 m : TEXCOORD4; float4 f : TEXCOORD5; float3 size : TEXCOORD6; };
            V vert(A i)
            {
                V o; UNITY_SETUP_INSTANCE_ID(i); float4 t = UNITY_ACCESS_INSTANCED_PROP(P, _Tint); o.f = UNITY_ACCESS_INSTANCED_PROP(P, _Fx); float4x4 m = GetObjectToWorldMatrix(); o.size = float3(length(m._m00_m10_m20), length(m._m01_m11_m21), length(m._m02_m12_m22));
                o.ws = TransformObjectToWorld(i.pos); if (o.f.w > 0) { float sway = sin(_DkNow.x * 2.2 + o.ws.x * .6 + o.ws.z * .8) * o.f.w * (.5 - i.pos.y); o.ws.xz += float2(sway, sway * .6); } o.p = i.pos * o.size; o.on = i.n; o.n = NormalWS(i.n); o.cs = TransformWorldToHClip(o.ws); o.col = half4(Lin(i.col.rgb) * lerp(Lin(t.rgb), 1, i.mat.z), i.col.a); o.m = float4(i.mat.x, i.mat.y * 4, i.mat.z, t.a); return o;
            }
        #if defined(GROUND)
            half4 frag(V i) : SV_Target
            {
                float2 p = i.ws.xz; float T = _DkNow.x, d = Road(p), aa = fwidth(d) + 1e-3, far = saturate(length(i.ws - _WorldSpaceCameraPos) / 90 - .15); float e = .8; float2 g = float2(Road(p + float2(e, 0)) - Road(p - float2(e, 0)), Road(p + float2(0, e)) - Road(p - float2(0, e))); g /= max(length(g), 1e-4); float along = dot(p, float2(g.y, -g.x));
                float n1 = Noise3(float3(p * .22, 1)), n2 = Noise3(float3(p * 1.4, 2)), n3 = Noise3(float3(p * 6, 3)); half gloss = .06;
                /* earth and sand of the yards */
                half3 c = lerp(half3(.62, .36, .17), half3(.74, .50, .27), n1) * (.88 + .16 * n2 + .08 * n3); c = lerp(c, half3(.26, .34, .10), smoothstep(.60, .78, n1 * .7 + n2 * .35) * .55 * (1 - far));
                /* pavement */
                float2 q = float2(along, d) * 1.25; float2 cell = abs(frac(q) - .5); float seam = 1 - .28 * smoothstep(.46, .5, max(cell.x, cell.y)) * (1 - far); half3 walk = lerp(half3(.66, .54, .40), half3(.76, .65, .50), Hash21(floor(q))) * seam * (.92 + .12 * n2); c = lerp(c, walk, In(d - 2.7, aa)); c *= 1 - .30 * smoothstep(.5, 0, abs(d - 2.75)) * step(2.7, d);
                /* the road: darker where the wheels run, patches, sand blown to its edge */
                float lane = exp(-pow(frac((d + 1.1) / 1.9) - .5, 2) * 18) * step(d, -1.2) * .5; half3 road = half3(.215, .190, .190) * (.92 + .14 * n2 + .20 * n3) * (1 - .22 * lane); float patch_ = step(.80, Hash21(floor(p * .16 + n1 * .4))); road *= 1 - .18 * patch_; road = lerp(road, half3(.66, .44, .25), saturate(smoothstep(-3.4, -.1, d + (n2 - .5) * 2.4 + (n1 - .5) * 3) * .62)); c = lerp(c, road, In(d, aa));
                /* the kerb, painted in turns */
                float red = step(.5, frac(along / 2.2)); float w = fwidth(along) / 2.2; red = lerp(red, .5, saturate(w * 3)); half3 kerb = lerp(half3(.93, .88, .76), half3(.80, .16, .08), red); c = lerp(c, kerb * (.9 + .15 * n2), In(abs(d - .16) - .19, aa)); c *= 1 - .35 * smoothstep(.45, 0, -d - .02) * step(d, -.02);
                /* beach and sea */
                float s = p.x - Coast(p.y); float beach = smoothstep(17, 12.5, s + (n1 - .5) * 5) * In(2.9 - d, .4); half3 sand = lerp(half3(.88, .66, .40), half3(.95, .77, .50), n2) * (.94 + .10 * n3); c = lerp(c, sand, beach);
                float swash = 1.4 * sin(T * .55 + p.y * .05) + .8 * sin(T * .9 + p.y * .13); float line_ = s - swash; c = lerp(c, half3(.52, .36, .22), smoothstep(3.2, .4, line_) * step(s, 14)); half3 norm = half3(0, 1, 0); half shade = SunShadow(i.ws);
                if (line_ < .8)
                {
                    float deep = saturate(-line_ / 34); half3 sea = lerp(half3(.10, .62, .56), lerp(half3(.03, .40, .52), half3(.02, .15, .34), saturate(deep * 1.4 - .35)), saturate(deep * 2.6)); float2 r = p * .55 + float2(T * .25, -T * .18); float a = Noise3(float3(r, T * .3)) - .5, b = Noise3(float3(r * 2.3 + 7, T * .5)) - .5; norm = normalize(half3(a * .55 + b * .35, 1, b * .5 - a * .3));
                    float f1 = frac(line_ * .085 + T * .055 + .05 * sin(p.y * .21)); float foam = smoothstep(.10, 0, abs(f1 - .5) - .015 + (n2 - .5) * .10) * smoothstep(-34, -4, line_) * .75; foam = max(foam, smoothstep(1.3, 0, abs(line_ + .2) + (n2 - .5) * 1.2)); sea = lerp(sea, half3(1, .97, .90), saturate(foam)); c = lerp(c, sea, smoothstep(.8, -.2, line_)); gloss = .55;
                    float3 v = normalize(_WorldSpaceCameraPos - i.ws), h = normalize(_MainLightPosition.xyz + v); float gl = pow(saturate(dot(norm, h)), 90) * 5 + pow(saturate(dot(normalize(norm + half3(0, 1.5, 0)), h)), 24) * .35; c += _MainLightColor.rgb * gl * saturate(-line_ * .3) * (1 - foam); c = lerp(c, _SkyCol.rgb * 1.6 + half3(.30, .17, .08), pow(1 - saturate(dot(norm, v)), 4) * .5);
                }
                half3 r = SapLight(c, lerp(half3(0, 1, 0), norm, .4), i.ws, gloss, 1, shade, 0); return half4(SapFog(r, i.ws), 1);
            }
        #elif defined(HOUSE)
            half4 frag(V i) : SV_Target
            {
                if (_DkCar.w > .5) { float3 k = _DkCar.xyz - _WorldSpaceCameraPos, u = i.ws - _WorldSpaceCameraPos; float len = length(k), t = dot(u, k) / len; float off = length(u - k / len * t); if (t < len - 1.2) clip(smoothstep(2.6, 4.4, off) - frac(dot(floor(i.cs.xy), float2(0.7548777, 0.5698403))) * .97); }
                float seed = i.f.x, shop = i.f.y; float3 h = i.size * .5; half3 n = normalize(i.n), on = i.on; half3 wall = i.col.rgb, c = wall; float y = i.p.y + h.y; half gloss = .08, glow = 0, ao = saturate(.50 + y * .35); float grime = Noise3(float3(i.ws.xz * .7, y * .4)); c *= .90 + .18 * grime; c = lerp(c, c * half3(.72, .58, .46), smoothstep(1.3, 0, y + (grime - .5) * .9) * .6);
                if (on.y > .5)
                {
                    float2 q = h.xz - abs(i.p.xz); float e = min(q.x, q.y), aa = fwidth(e) + 1e-3; c = lerp(half3(.62, .52, .42), wall, .3) * (.85 + .25 * grime); c = lerp(c, wall * 1.08, In(e - .26, aa)); ao = lerp(.62, 1, smoothstep(.26, 1.4, e)); if (e < .26) ao = 1;
                }
                else if (on.y > -.5)
                {
                    float side = abs(on.x) > .5 ? i.p.z : i.p.x, wide = abs(on.x) > .5 ? h.z : h.x; float face = seed * 7 + (on.x > .5 ? 1 : on.x < -.5 ? 2 : on.z > .5 ? 3 : 4) * .37; float bays = max(1, floor(wide * 2 / 2.5)), bw = wide * 2 / bays, u = side + wide, b = floor(u / bw), x = (frac(u / bw) - .5) * bw; float fl = floor(y / 3.1), v = y - fl * 3.1; float r = Hash21(float2(b + face * 13, fl + seed * 31)); float aa = fwidth(u) + fwidth(y) + 1e-3; float top = h.y * 2 - y;
                    half3 door = r < .25 ? half3(.05, .30, .52) : r < .5 ? half3(.05, .40, .33) : r < .75 ? half3(.55, .14, .08) : half3(.80, .52, .10); float style = frac(seed * 5.7);
                    if (fl < .5)
                    {
                        if (shop > .5) { float d = Box2(float2(x, y - 1.15), float2(bw * .5 - .28, 1.15)); half3 inn = lerp(half3(.09, .05, .05), half3(.75, .42, .16), saturate(1 - abs(y - 1.9)) * .55 * step(.35, r)); float2 k = float2(x * 3.3, y * 3.3); float goods = Hash21(floor(k) + seed * 9 + b); half3 gc = goods < .3 ? half3(.85, .25, .08) : goods < .55 ? half3(.95, .70, .12) : goods < .8 ? half3(.18, .48, .16) : half3(.75, .15, .30); inn = lerp(inn, gc, step(length(frac(k) - .5), .42) * step(y, 1.25)); c = lerp(c, inn, In(d, aa)); c = lerp(c, door, In(abs(d) - .07, aa)); float sg = Box2(float2(side, y - 2.72), float2(wide - .22, .27)); c = lerp(c, door * .9, In(sg, aa)); float dash = Box2(float2((frac(side * 1.7) - .5) / 1.7, y - 2.72), float2(.16 + .08 * sin(floor(side * 1.7) * 3.1), .11)); c = lerp(c, half3(.96, .90, .74), In(max(dash, sg + .12), aa) * .95); }
                        else { bool dr = abs(b - floor(bays * .5)) < .5; if (dr) { float d = Box2(float2(x, y - 1.1), float2(.55, 1.1)); c = lerp(c, half3(.92, .86, .72), In(d - .12, aa)); half3 dc = door * (.8 + .25 * step(.5, frac(y * 1.6))) ; dc = lerp(dc, dc * .5, In(abs(x) - .015, aa)); c = lerp(c, dc, In(d, aa)); } else { float d = Box2(float2(x, y - 1.55), float2(.42, .5)); c = lerp(c, half3(.92, .86, .72), In(d - .10, aa)); c = lerp(c, half3(.09, .08, .12), In(d, aa)); float bar = min(abs(frac(x * 4) - .5), abs(frac(y * 4) - .5)) / 4; c = lerp(c, door, In(max(bar - .02, d), aa)); } }
                    }
                    else if (top > .9)
                    {
                        if (style > .72 && frac(b * .5) > .2) { /* pierced wall */ float d = Box2(float2(x, v - 1.5), float2(bw * .5 - .3, .95)); float2 q = float2(x, v) * 2.4; float2 k = abs(frac(q) - .5); float hole = max(k.x + k.y - .44, -(max(k.x, k.y) - .10)); half3 cl = lerp(wall * 1.12, wall * .22, saturate(.5 - hole * 6 / max(aa * 3.2 * 6, 1))); c = lerp(c, cl, In(d, aa)); c = lerp(c, half3(.92, .86, .72), In(abs(d - .04) - .05, aa)); }
                        else
                        {
                            float d = Box2(float2(x, v - 1.55), float2(.42, .62)); float lit = step(.80, frac(r * 7.3)); half3 gls = lerp(half3(.07, .08, .13) + half3(.35, .22, .12) * smoothstep(1.0, 2.2, v), half3(1.2, .66, .22), lit); glow = lit * In(d, aa) * .5; c = lerp(c, half3(.94, .88, .75), In(d - .10, aa)); c = lerp(c, gls, In(d, aa)); c = lerp(c, half3(.94, .88, .75), In(max(min(abs(x), abs(v - 1.75)) - .03, d), aa));
                            float sh = Box2(float2(abs(x) - .70, v - 1.55), float2(.23, .64)); half3 sc = door * (.75 + .35 * step(.45, frac(v * 6.5))); c = lerp(c, sc, In(sh, aa) * step(.18, frac(r * 3.1))); c *= 1 - .35 * In(Box2(float2(x, v - .78), float2(.62, .10)), .15) * step(d, 9);
                        }
                    }
                    c = lerp(c, wall * 1.15, In(abs(top - .30) - .06, aa)); c = lerp(c, lerp(door, wall, .35), In(y - .42, aa) * step(.4, style)); float corner = wide - abs(side); c *= 1 + .22 * smoothstep(.10, .02, corner) + .12 * smoothstep(.12, .02, top); ao *= .88 + .12 * smoothstep(0, .5, corner); ao *= 1 - .25 * smoothstep(.35, 0, abs(top - .55)) * .6;
                }
                half3 o = SapLight(c, n, i.ws, gloss, ao, SunShadow(i.ws), .35); o += c * glow; return half4(SapFog(o, i.ws), 1);
            }
        #elif defined(CAR)
            half4 frag(V i) : SV_Target
            {
                half3 n = normalize(i.n), on = normalize(i.on); float3 p = i.p; float y = p.y, aa = fwidth(y) + 1e-3; half keep = smoothstep(.42, .58, i.m.z); half gold = _DkNow.z;
                half3 c = half3(.97, .56, .012); c = lerp(c, half3(.93, .89, .80), In(y - 1.56, aa)); c = lerp(c, half3(.008, .085, .60), In(y - 1.28, aa)); c = lerp(c, half3(.93, .89, .80), In(y - .60, aa) * .9); c = lerp(c, half3(.02, .06, .20), In(abs(y - 1.56) - .018, aa) + In(abs(y - 1.28) - .018, aa));
                /* where on the sheet: side, back, front, roof */
                float2 uv; float3 w = abs(on); if (w.y > .62 && y > 1.9) uv = float2((p.z + 2.9) / 5.8, (748 + (p.x + 1.25) / 2.5 * 224) / 1024); else if (w.x > w.z) { uv = float2((p.z + 2.9) / 5.8, (y - .45) * 176.55 / 1024); if (on.x < 0 && y > 1.29 && y < 1.55) uv = float2((2.9 - p.z) / 5.8, (976 + (y - 1.28) * 171) / 1024); } else { float s = on.z < 0 ? p.x : -p.x; uv = float2(((s + 1.25) * 176 + (on.z < 0 ? 0 : 444)) / 1024, (344 + (y - .35) * 176) / 1024); }
                half4 art = SAMPLE_TEXTURE2D(_DkArt, sampler_DkArt, uv); float ord = SAMPLE_TEXTURE2D_LOD(_DkOrder, sampler_DkOrder, uv, 0).r; float P = _DkNow.y * 1.02 - ord; half on_ = art.a * saturate(P * 130) * step(.004, ord); half wet = on_ * smoothstep(.055, 0, P) * step(0, P); c = lerp(c, Lin(art.rgb), on_); c = lerp(c, i.col.rgb, keep); half gloss = lerp(.62 + .25 * gold, i.m.x, keep);
                float dust = Noise3(p * 2.3) * (1 - _DkNow.y); c = lerp(c, half3(.62, .44, .27), (smoothstep(.8, .4, y) * .4 + .03) * dust * (1 - keep)); half3 o = SapLight(c, n, i.ws, gloss, i.col.a, SunShadow(i.ws), .8);
                half3 v = normalize(_WorldSpaceCameraPos - i.ws), r = reflect(-v, n); half fr = pow(1 - saturate(dot(n, v)), 3); half3 sky = lerp(half3(.70, .36, .16), lerp(half3(1.0, .72, .42), half3(.30, .48, .78), saturate(r.y * 1.4)), smoothstep(-.12, .06, r.y)); o += sky * (.05 + .35 * fr) * gloss * i.col.a * (1 - keep * .7); o += wet * half3(1.0, .85, .5) * .9; o += i.col.rgb * i.m.y * keep;
                return half4(SapFog(o, i.ws), 1);
            }
        #else
            half4 frag(V i) : SV_Target
            {
                if (_DkThing > .5) { float3 k = _DkCar.xyz - _WorldSpaceCameraPos, u = i.ws - _WorldSpaceCameraPos; float len = length(k), t = dot(u, k) / len, off = length(u - k / len * t); if (t < len - .6) clip(smoothstep(1.7, 2.8, off) - frac(dot(floor(i.cs.xy), float2(0.7548777, 0.5698403))) * .97); } clip(i.m.w - frac(dot(floor(i.cs.xy), float2(0.7548777, 0.5698403))) * .98 - .01); half3 n = i.n / max(length(i.n), 1e-3), c = i.col.rgb;
                if (i.f.x > .5 && i.f.x < 1.5) { /* printed cloth */ float2 q = float2(atan2(i.p.z, i.p.x) * 1.6, i.p.y * 5 + i.f.y * 3); float k = Hash21(floor(float2(i.f.y * 9, 1))); float d = k < .4 ? length(frac(q) - .5) - .26 : k < .7 ? abs(frac(q.y + .3 * sin(q.x * 6.28)) - .5) - .16 : max(abs(frac(q.x) - .5), abs(frac(q.y) - .5)) - .27; half3 c2 = frac(k * 7) < .5 ? half3(.96, .86, .62) : c * .32; c = lerp(c, c2, In(d, fwidth(q.y) * 1.4 + 1e-3) * (1 - i.m.z)); }
                else if (i.f.x > 3.5) { /* the lighthouse */ float3 p = i.p / i.size / .4; float aa = fwidth(p.y) + 1e-3; float r = length(p.xz); c = lerp(c, half3(.72, .05, .03), (In(abs(p.y - 4.0) - .55, aa) + In(abs(p.y - 6.1) - .4, aa)) * step(r, 1.3) * step(2.4, p.y)); float2 w = float2(abs(frac(p.x * .7 + .5) - .5) / .7, p.y - 1.15); c = lerp(c, half3(.03, .16, .42), In(Box2(w, float2(.22, .42)), aa) * step(p.y, 2) * step(1.55, abs(p.z))); }
                else if (i.f.x > 2.5 && i.m.z < .5) { /* a pirogue, painted in bands: yellow, red and white, green, its own colour, tar */ float3 p = i.p / i.size; float t = p.z / 3.6, t2 = t * t, y = p.y - .9 * t2 * t2 - .22 * t2, wide = (.62 * sqrt(max(0, 1 - t2 * .97)) + .02) * saturate(.45 + y * .9), aa = fwidth(y) + 1e-3, az = fwidth(p.z) * 1.6 + 1e-3; half3 own = c; c = half3(.02, .05, .09); c = lerp(c, own * 1.15, In(.07 - y, aa)); float2 q = float2((frac(p.z * 1.1) - .5) / 1.1, y - .27); c = lerp(c, half3(.95, .88, .72), In(abs(q.x) * .7 + abs(q.y) - .085, aa)); c = lerp(c, half3(.02, .34, .10), In(.36 - y, aa)); half3 teeth = lerp(half3(.75, .04, .02), half3(.95, .88, .72), saturate((abs(frac(p.z * 1.6) - .5) - .25) / az + .5)); c = lerp(c, teeth, In(.42 - y, aa)); c = lerp(c, half3(1, .62, .03), In(.58 - y, aa)); if (abs(p.x) < wide - .10 && y > .24 && n.y > -.2) c = half3(.42, .23, .10); }
                else if (i.f.x > 1.5 && i.f.x < 2.5) { /* striped cloth */ float s = frac(i.p.x * i.f.y); float a = fwidth(i.p.x * i.f.y) + 1e-3; c = lerp(c, half3(.95, .90, .80), saturate((abs(s - .5) - .25) / a + .5) * (1 - i.m.z)); }
                half3 o = SapLight(c, n, i.ws, i.m.x, i.col.a, SunShadow(i.ws), .6); o += c * (i.m.y + i.f.z); return half4(SapFog(o, i.ws), 1);
            }
        #endif
            ENDHLSL
        }
        Pass
        {
            Tags { "LightMode" = "ShadowCaster" } ColorMask 0
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling nolightprobe nolightmap
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"
            float3 _LightDirection;
            float4 vert(A i) : SV_POSITION { UNITY_SETUP_INSTANCE_ID(i); float3 ws = TransformObjectToWorld(i.pos); return ApplyShadowClamping(TransformWorldToHClip(ApplyShadowBias(ws, NormalWS(i.n), _LightDirection))); }
            half4 frag() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
