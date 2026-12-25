#ifndef SAP_INCLUDED
#define SAP_INCLUDED
#define _MAIN_LIGHT_SHADOWS 1
#define _SHADOWS_SOFT 1
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

half4 _SkyCol, _GroundCol, _RimCol, _ShadowCol, _FogA, _FogB; float4 _FogP; float4 _Lamp; half4 _LampCol;

half3 Lin(half3 c) { return c * (c * (c * 0.305306011h + 0.682171111h) + 0.012522878h); }
float Hash21(float2 p) { p = frac(p * float2(123.34, 456.21)); p += dot(p, p + 45.32); return frac(p.x * p.y); }
float Hash31(float3 p) { p = frac(p * float3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return frac((p.x + p.y) * p.z); }
float Noise3(float3 p)
{
    float3 i = floor(p), f = frac(p); f = f * f * (3 - 2 * f);
    return lerp(lerp(lerp(Hash31(i), Hash31(i + float3(1,0,0)), f.x), lerp(Hash31(i + float3(0,1,0)), Hash31(i + float3(1,1,0)), f.x), f.y),
                lerp(lerp(Hash31(i + float3(0,0,1)), Hash31(i + float3(1,0,1)), f.x), lerp(Hash31(i + float3(0,1,1)), Hash31(i + float3(1,1,1)), f.x), f.y), f.z);
}
// The normal of a scaled object without the inverse matrix (the scale may differ per axis).
float3 NormalWS(float3 n)
{
    float4x4 m = GetObjectToWorldMatrix();
    float3 s2 = float3(dot(m._m00_m10_m20, m._m00_m10_m20), dot(m._m01_m11_m21, m._m01_m11_m21), dot(m._m02_m12_m22, m._m02_m12_m22));
    float3 w = mul((float3x3)m, n / max(s2, 1e-8)); return w / max(length(w), 1e-6);
}
half SunShadow(float3 posWS)
{
    float4 sc = TransformWorldToShadowCoord(posWS);
    half s = MainLightRealtimeShadow(sc);
    return lerp(s, 1, GetMainLightShadowFade(posWS));
}
// One pixel that is not a number is enough for the bloom to paint a white disc over the screen: none leaves a shader.
half3 Safe(float3 c) { return (c.r >= 0 && c.g >= 0 && c.b >= 0 && c.r + c.g + c.b < 60) ? (half3)c : (half3)0; }
half3 SapFog(half3 c, float3 posWS)
{
    float f = saturate((distance(posWS, _WorldSpaceCameraPos) - _FogP.x) * _FogP.y); f = f * f * (3 - 2 * f);
    return lerp(Safe(c), lerp(_FogA.rgb, _FogB.rgb, f), f);
}
// Soft clay: wrapped sun, a two-colour sky, tinted shadows, a rim and a gloss.
half3 SapLight(half3 albedo, half3 n, float3 posWS, half gloss, half ao, half shadow, half rimK)
{
    half3 l = _MainLightPosition.xyz, v = normalize(_WorldSpaceCameraPos - posWS);
    half ndl = dot(n, l), lit = smoothstep(-0.18h, 0.85h, ndl) * shadow;
    half3 amb = lerp(_GroundCol.rgb, _SkyCol.rgb, n.y * .5h + .5h) * ao;
    ndl = clamp(ndl, -1, 1); half3 c = albedo * (amb + _MainLightColor.rgb * lit);
    c += albedo * _ShadowCol.rgb * (1 - lit) * (0.4h + 0.6h * ao);
    // light bleeding through at the edge between light and shade
    half edge = saturate(1 - abs(ndl - 0.1h) * 3.2h) * shadow; c += albedo * albedo * _MainLightColor.rgb * edge * 0.22h;
    half ndv = saturate(dot(n, v)); half rim = pow(1 - ndv, 3.2h);
    c += _RimCol.rgb * rim * rimK * (0.35h + 0.65h * ao) * (0.45h + 0.55h * saturate(n.y * .5h + .6h));
    half3 h = normalize(l + v); half ndh = saturate(dot(n, h));
    c += _MainLightColor.rgb * (pow(ndh, lerp(14, 220, gloss)) * gloss * gloss * 1.6h + pow(ndh, 9) * gloss * 0.10h) * shadow;
    float3 lp = _Lamp.xyz - posWS; half ld = length(lp) * _Lamp.w; half la = saturate(1 - ld); la *= la; c += albedo * _LampCol.rgb * la * (0.35h + 0.65h * saturate(dot(n, lp / max(1e-3, length(lp)))));
    c += _SkyCol.rgb * gloss * 0.35h * pow(1 - ndv, 4);
    return c;
}
#endif
