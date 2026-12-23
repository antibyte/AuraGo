// GLSL of the running water: the level surfaces (canals, pools, streams, basins) and the falling sheets.
// Everything is world space; colours are linear HDR.

export const COMMON = /* glsl */`
uniform sampler2D wNoise, wWave;
uniform float wTime, wFlowT, wFlow, wNight;
uniform vec3 wSun, wSunLight, wHorizon;
// light on white water: sun by visibility with forward scatter towards it, and the sky's fill
vec3 swLit(vec3 ray, float lit, vec3 skyUp){
  float toward = max(dot(ray, wSun), 0.0);
  vec3 sun = wSunLight * (0.2 * (0.35 + 0.65 * lit) + (0.55 * pow(toward, 5.0) + 0.1 * toward) * (0.4 + 0.6 * lit));
  return sun + skyUp * 0.85 + wHorizon * 0.16 + vec3(0.012, 0.022, 0.045) * wNight;
}`;

export const SURFACE_VERTEX = /* glsl */`
attribute vec2 aFlow;
attribute vec4 aData;       // depth of water (m), foam 0..1, shade under decks 0..1, sun visibility 0..1
attribute vec2 aCoord;      // across / along the current (m)
attribute float aKind;      // 0 canal, 1 plunge pool, 2 stream, 3 basin
varying vec3 vWorld; varying vec2 vFlow; varying vec4 vData; varying vec2 vCoord; varying float vKind; varying vec3 vSkyUp;
void main(){
  vWorld = position; vFlow = aFlow; vData = aData; vCoord = aCoord; vKind = aKind;
  vSkyUp = skyRadiance(vec3(0.0, 1.0, 0.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

export const SURFACE_FRAGMENT = /* glsl */`
uniform sampler2D swWColor, swWDepth;
uniform vec2 swWResolution;
uniform mat4 wViewProj, wInvViewProj;
uniform vec2 wProj;
uniform vec4 wRing[8];      // centre xz, radius where the jets land, surface height
uniform int wRings;
varying vec3 vWorld; varying vec2 vFlow; varying vec4 vData; varying vec2 vCoord; varying float vKind; varying vec3 vSkyUp;

float swViewDist(float depth){ return wProj.y / (depth * 2.0 - 1.0 + wProj.x); }
vec3 swWorldAt(vec2 uv, float depth){ vec4 p = wInvViewProj * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
vec2 swSlope(vec2 p){ return texture(wWave, p).rg * 2.0 - 1.0; }

#if SW_SSR > 0
vec4 swTrace(vec3 origin, vec3 dir){
  float t = 0.25, stride = 0.35, last = 0.0;
  for (int i = 0; i < SW_SSR; i++) {
    t += stride;
    vec4 c = wViewProj * vec4(origin + dir * t, 1.0);
    if (c.w <= 0.0) break;
    vec2 uv = c.xy / c.w * 0.5 + 0.5;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
    float depth = textureLod(swWDepth, uv, 0.0).r;
    float behind = c.w - swViewDist(depth);
    if (behind > 0.0 && depth < 0.99999) {
      if (behind < stride * 1.5 + 0.6) {
        float lo = last, hi = t;
        for (int j = 0; j < 4; j++) {
          float mid = 0.5 * (lo + hi);
          vec4 m = wViewProj * vec4(origin + dir * mid, 1.0);
          if (m.w > swViewDist(textureLod(swWDepth, m.xy / m.w * 0.5 + 0.5, 0.0).r)) hi = mid; else lo = mid;
        }
        vec4 h = wViewProj * vec4(origin + dir * hi, 1.0);
        uv = h.xy / h.w * 0.5 + 0.5;
        vec2 edge = smoothstep(vec2(0.0), vec2(0.06), uv) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - uv);
        return vec4(textureLod(swWColor, uv, 0.0).rgb, edge.x * edge.y);
      }
    }
    last = t; stride *= 1.24;
  }
  return vec4(0.0);
}
#endif

void main(){
  float depth0 = vData.x;
  if (depth0 < -0.02) discard;
  vec3 P = vWorld;
  // a level surface has no underside: from below the lip only the falling water shows
  if (cameraPosition.y < P.y - 0.05) discard;
  vec3 toEye = cameraPosition - P;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  float speed = length(vFlow), shade = vData.z, lit = vData.w;
  float stream = step(1.5, vKind) * (1.0 - step(2.5, vKind));
  if (stream > 0.5 && abs(vCoord.x) + (texture(wNoise, P.xz * 0.21).r - 0.5) * 0.9 + (texture(wNoise, P.xz * 0.67).a - 0.5) * 0.4 > 0.82) discard;

  // ---- ripples carried by the current: two phases of one flow map, so nothing stretches or pops ----
  const float PERIOD = 1.6;
  float ta = fract(wFlowT / PERIOD), tb = fract(wFlowT / PERIOD + 0.5), wa = 1.0 - abs(2.0 * ta - 1.0), wb = 1.0 - wa;
  vec2 ca = P.xz - vFlow * (ta - 0.5) * PERIOD, cb = P.xz - vFlow * (tb - 0.5) * PERIOD + vec2(0.37, 0.61) * 3.1;
  float rough = 0.022 + 0.05 * min(speed, 2.0) + 0.09 * vData.y + 0.05 * stream;
  vec2 slope = (swSlope(ca * 0.31) * wa + swSlope(cb * 0.31) * wb) * rough * 1.5
    + (swSlope(mat2(0.8, 0.6, -0.6, 0.8) * ca * 0.93) * wa + swSlope(mat2(0.8, 0.6, -0.6, 0.8) * cb * 0.93) * wb) * rough
    + swSlope(P.xz * 0.12 + vec2(wTime * 0.013, -wTime * 0.009)) * 0.028;
  // the flat top of a quickening lip stretches into streaks
  float ringFoam = 0.0;
  for (int i = 0; i < wRings; i++) {
    vec4 r = wRing[i];
    vec2 d = P.xz - r.xy; float l = length(d);
    if (abs(P.y - r.w) > 0.35 || l > r.z + 2.5) continue;
    float off = l - r.z;
    slope += d / max(l, 0.01) * sin(abs(off) * 19.0 - wTime * 11.0) * exp(-abs(off) * 2.2) * 0.22;
    ringFoam = max(ringFoam, exp(-off * off * 22.0) * 0.5);
  }
  slope *= 1.0 / (1.0 + dist * 0.006);
  vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
  if (dot(N, V) < 0.04) N = normalize(N + V * (0.04 - dot(N, V)));
  float NoV = clamp(dot(N, V), 0.001, 1.0);
  vec3 L = wSun;
  vec3 skyUp = vSkyUp;
  float sunUp = smoothstep(0.02, 0.4, L.y);

  // ---- what lies below ----
  vec3 floorColor; float path, thick;
#if SW_GRAB
  vec2 uv = gl_FragCoord.xy / swWResolution;
  float d0 = texture(swWDepth, uv).r;
  vec3 floor0 = swWorldAt(uv, d0);
  float column = clamp(P.y - floor0.y, 0.0, 3.0);
  // shift the picture by the bent ray; keep the straight one where that would grab something above the water
  vec4 c = wViewProj * vec4(P + vec3(-N.x, 0.0, -N.z) * (0.6 * min(column, 1.0)), 1.0);
  // the shift dies away towards the border of the picture, or its last row would be drawn out into streaks
  vec2 shift = c.xy / c.w * 0.5 + 0.5 - uv, room = mix(uv, 1.0 - uv, step(0.0, shift));
  vec2 ease = smoothstep(vec2(0.0), abs(shift) * 3.0 + 1e-4, room);
  vec2 ruv = clamp(uv + shift * ease.x * ease.y, vec2(0.001), vec2(0.999));
  float d1 = texture(swWDepth, ruv).r;
  vec3 floorP = swWorldAt(ruv, d1);
  if (floorP.y > P.y - 0.01) { ruv = uv; floorP = floor0; d1 = d0; }
  bool open = d1 > 0.999999;
  path = open ? 3.0 : distance(floorP, P);
  thick = open ? 2.0 : max(P.y - floorP.y, 0.0);
  floorColor = open ? vec3(0.0) : textureLod(swWColor, ruv, 0.0).rgb;
#else
  thick = max(depth0, 0.0);
  path = thick / max(V.y, 0.25);
  vec3 floorP = P - V * path;
  vec3 stone = mix(vec3(0.44, 0.37, 0.25), vec3(0.2, 0.19, 0.13), stream);
  floorColor = stone * (0.75 + 0.5 * texture(wNoise, floorP.xz * 0.35).r) * (wSunLight * 0.2 * lit + skyUp * 0.7);
#endif
  if (vKind > 0.5 && vKind < 2.5) {
    float tone = dot(floorColor, vec3(0.3, 0.6, 0.1));
    floorColor = mix(floorColor, tone * vec3(1.05, 0.92, 0.7) * (0.45 + 1.1 * texture(wNoise, floorP.xz * 0.45).b), 0.75);
  }
  // caustics: two drifting nets on the floor and the walls, projected along the sun
  if (wSun.y > 0.03 && thick > 0.02) {
    vec2 q = floorP.xz + L.xz / max(L.y, 0.35) * (floorP.y - P.y) + slope * 1.5;
    float a = texture(wNoise, q * 0.19 + vec2(wTime * 0.021, wTime * 0.013)).b;
    float b = texture(wNoise, mat2(0.6, -0.8, 0.8, 0.6) * q * 0.26 - vec2(wTime * 0.017, -wTime * 0.024)).b;
    float net = a * b * 4.0 + (a + b) * 0.35;
    float k = lit * sunUp * (1.0 - shade) * smoothstep(0.02, 0.25, thick) * exp(-thick * 0.35) * (1.0 - smoothstep(30.0, 90.0, dist));
    floorColor *= 1.0 + (net * 1.25 - 0.45) * k;
  }
  vec3 sigma = vec3(0.62, 0.11, 0.13);
  vec3 through = exp(-sigma * (path * 0.75 + thick * 0.55));
  vec3 body = vec3(0.012, 0.27, 0.26) * (wSunLight * (0.05 + 0.11 * lit) + skyUp * 0.55 + wHorizon * 0.08);
  // the stream on the massif is thinner and clearer than the deep basins
  float scatter = (1.0 - exp(-path * mix(0.55, 0.3, stream))) * smoothstep(0.0, 0.3, thick);
  vec3 water = floorColor * through + body * scatter;
  water *= 1.0 - 0.5 * shade;

  // ---- mirror ----
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.015;
  R = normalize(R);
  vec3 env = min(skyRadiance(R), vec3(6.0));
  // a current in a gorge or between walls mirrors less open sky the flatter the ray leaves it
  float open2 = mix(1.0, smoothstep(0.02, 0.45, R.y), stream * 0.8);
  env = mix(vec3(0.16, 0.14, 0.1) * (wSunLight * 0.07 + skyUp * 0.6), env, open2 * (1.0 - 0.8 * shade));
#if SW_SSR > 0
  if (dist < 120.0 && vKind < 1.5) {
    vec4 hit = swTrace(P + vec3(0.0, 0.02, 0.0), R);
    env = mix(env, hit.rgb, hit.a);
  }
#endif
  float fresnel = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);
  float surface = smoothstep(0.0, 0.1, thick);
  vec3 color = mix(water, env, fresnel * surface);
  vec3 H = normalize(V + L);
  float a2 = 0.0016 + 0.01 * min(speed, 1.5) + dist * 0.00002;
  float NoH = max(dot(N, H), 0.0), denom = NoH * NoH * (a2 - 1.0) + 1.0;
  float spec = a2 / (3.14159 * denom * denom) * (0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0));
  color += wSunLight * min(spec, 6.0) * lit * (1.0 - shade) * surface * step(0.0, L.y);

  // ---- foam: torn lace carried by the same two phases, solid where it boils ----
  float edge = smoothstep(0.09, 0.0, thick) * step(0.001, thick) * (0.22 + 0.45 * stream);
  float amount = clamp(max(max(vData.y * (0.45 + 0.75 * wFlow), edge), ringFoam), 0.0, 1.0);
  if (amount > 0.01) {
    vec2 sa = vec2(ca.x, ca.y), sb = vec2(cb.x, cb.y);
    float lace = texture(wNoise, sa * 0.42).b * wa + texture(wNoise, sb * 0.42).b * wb;
    float fine = texture(wNoise, sa * 1.35).b * wa + texture(wNoise, sb * 1.35).b * wb;
    float torn = texture(wNoise, sa * 0.13).r * wa + texture(wNoise, sb * 0.13).r * wb;
    float pattern = lace * 0.55 + fine * 0.3 + torn * 0.45;
    float alpha = smoothstep(1.02 - amount * 1.05, 1.22 - amount * 0.8, pattern);
    alpha = max(alpha * (0.45 + 0.5 * amount), smoothstep(0.78, 1.05, amount + (torn - 0.5) * 0.5));
    float heap = texture(wNoise, sa * 0.6 + vec2(0.0, wTime * 0.11)).r * wa + texture(wNoise, sb * 0.6 - vec2(wTime * 0.09, 0.0)).r * wb;
    vec3 white = vec3(0.76, 0.82, 0.85) * swLit(-V, lit, skyUp) * (1.0 - 0.45 * shade) * (0.42 + 0.5 * fine + 0.75 * heap * heap);
    color = mix(color, white, clamp(alpha, 0.0, 0.94));
  }
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export const SHEET_VERTEX = /* glsl */`
attribute vec3 aOut;        // unit normal pointing away from the rock
attribute vec4 aSheet;      // across (m), seconds since the lip, half width (m), seed
attribute vec2 aKind;       // 0 curtain, 1 torn outer strands, 2 trickle, 3 cascade, 4 foam on the sea, 5 basin overflow; sun visibility
varying vec3 vWorld; varying vec3 vOut; varying vec4 vSheet; varying vec2 vKind; varying vec3 vSkyUp; varying vec3 vSkyBack;
uniform float wTime, wFlow;
void main(){
  vec3 p = position;
  float tau = max(aSheet.y, 0.0), k = aKind.x;
  // the falling curtain breathes: slow bulges travel down with the water
  float sway = sin(aSheet.x * 2.3 + (tau - wTime) * 5.1 + aSheet.w) * 0.6 + sin(aSheet.x * 4.7 - (tau - wTime) * 8.3 + aSheet.w * 3.0) * 0.4;
  p += aOut * sway * min(tau, 1.6) * (k < 1.5 ? 0.22 : k > 5.5 ? 0.45 : 0.03);
  vWorld = p; vOut = aOut; vSheet = aSheet; vKind = aKind;
  vSkyUp = skyRadiance(vec3(0.0, 1.0, 0.0));
  vec3 eye = normalize(cameraPosition - p);
  vec3 mirror = reflect(-eye, aOut);
  mirror.y = abs(mirror.y) + 0.05;
  vSkyBack = min(skyRadiance(normalize(mirror)), vec3(5.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const SHEET_FRAGMENT = /* glsl */`
varying vec3 vWorld; varying vec3 vOut; varying vec4 vSheet; varying vec2 vKind; varying vec3 vSkyUp; varying vec3 vSkyBack;
void main(){
  float across = vSheet.x, tau = vSheet.y, half_ = vSheet.z, seed = vSheet.w, k = vKind.x, lit = vKind.y;
  vec3 ray = normalize(vWorld - cameraPosition);
  float a = across / max(half_, 0.01);
  // The pattern is fixed to the water, not to the rock: (tau - time) is the moment a drop left the lip, so under
  // gravity everything accelerates and stretches with the fallen distance on its own.
  float born = tau - wTime;
  vec3 white = vec3(0.74, 0.8, 0.84) * swLit(ray, lit, vSkyUp);
  float fresnel = 0.03 + 0.97 * pow(1.0 - abs(dot(ray, vOut)), 4.0);
  float alpha; vec3 color;
  if (k > 3.5 && k < 4.5) {           // foam spreading on the sea: across = radius (m), tau = angle
    // two phases drifting outwards over a world pattern: no radial spokes, no repeat
    vec2 dir = vec2(cos(tau), sin(tau)), warp2 = vec2(texture(wNoise, vWorld.xz * 0.06).r, texture(wNoise, vWorld.xz * 0.06 + 0.5).r) - 0.5;
    float fa = fract(wTime / 3.0), fb = fract(wTime / 3.0 + 0.5), mixA = 1.0 - abs(2.0 * fa - 1.0);
    vec2 pa = vWorld.xz + warp2 * 0.9 - dir * (fa - 0.5) * 1.4, pb = vWorld.xz + warp2 * 0.9 - dir * (fb - 0.5) * 1.4 + 3.7;
    float lace = mix(texture(wNoise, pb * 0.3).b, texture(wNoise, pa * 0.3).b, mixA);
    float fine = mix(texture(wNoise, pb * 0.83).b, texture(wNoise, pa * 0.83).b, mixA);
    float torn = mix(texture(wNoise, pb * 0.11).r, texture(wNoise, pa * 0.11).r, mixA);
    float amount = clamp(1.0 - smoothstep(0.0, 0.95, a + (torn - 0.5) * 0.9), 0.0, 1.0);
    float grain = texture(wNoise, (vWorld.xz - dir * wTime * 0.4) * 0.55).g;
    float pattern = lace * 0.35 + fine * 0.3 + torn * 0.6 + grain * 0.35;
    alpha = smoothstep(1.2 - amount * 1.15, 1.45 - amount * 0.8, pattern) * min(1.0, amount * 1.8) * 0.9 * (0.4 + 0.6 * wFlow);
    alpha = max(alpha, smoothstep(0.72, 1.0, amount) * (0.55 + 0.4 * fine));
    color = white * (0.6 + 0.4 * fine + 0.4 * grain);
  } else {
    bool veil = k > 5.5;              // the summit veil and its chute: tall, broad strands, bright
    bool small = k > 2.5 && !veil;    // cascades and overflows: a short fall, fine threads
    float warp = texture(wNoise, vec2(across * 0.09 + seed, born * 0.21)).a - 0.5;
    float x = across + warp * (small ? 0.25 : 0.45 * min(tau + 0.2, 1.4));
    // ropes hold together from the lip to the foot, strands ride inside them, clots race down and threads fray between
    float rope = texture(wNoise, vec2(x * (small ? 0.42 : 0.17) - seed, born * (small ? 0.16 : 0.05))).g;
    float strand = texture(wNoise, vec2(x * (small ? 1.2 : 0.55) + seed, born * (small ? 0.4 : 0.13))).g;
    vec2 clotAt = vec2(x * (small ? 0.5 : 0.23) + seed * 3.0, born * (small ? 0.95 : 0.46));
    float clot = texture(wNoise, clotAt).r;
    float fine = texture(wNoise, vec2(x * (small ? 2.6 : 1.7) - seed, born * (small ? 1.5 : 0.62))).g;
    float edge = 1.0 - smoothstep(0.55, 1.0, abs(a) / (small ? 1.0 : 0.42 + 0.72 * wFlow) + (texture(wNoise, vec2(born * 0.8, seed + sign(a) * 0.3)).r - 0.5) * 0.55);
    float broken = smoothstep(small ? 0.04 : 0.08, small ? 0.3 : 1.15, tau);
    float cover = k < 0.5 ? mix(1.1, 0.9, broken) : k < 1.5 ? mix(0.1, 0.5, broken) : k < 2.5 ? 0.5 : mix(0.95, 0.8, broken);
    if (veil) cover = mix(1.2, 1.0, smoothstep(0.3, 2.8, tau));
    cover *= 0.3 + 0.95 * wFlow - 0.2 * wFlow * wFlow;
    // the outer thirds of a curtain are thinner and torn into separate ropes
    float outer = smoothstep(0.3, 0.85, abs(a));
    if (k < 1.5 || veil) cover *= 1.0 - outer * broken * (veil ? 0.3 : 0.42);
    float n = rope * 0.36 + strand * 0.26 + clot * 0.28 + fine * 0.1 + (rope - 0.5) * outer * 0.6;
    float hole = 1.0 - cover;
    alpha = smoothstep(hole * 1.05 - 0.22, hole * 0.95 + 0.3, n) * edge;
    // clots are lit from above and shade themselves below, which gives the falling sheet its depth
    float relief = texture(wNoise, clotAt - vec2(0.0, 0.028)).r - texture(wNoise, clotAt + vec2(0.0, 0.028)).r;
    float core = smoothstep(0.3, 0.86, rope * 0.4 + strand * 0.34 + clot * 0.26 + (fine - 0.5) * 0.3);
    color = white * (0.5 + 0.72 * core + clamp(relief, -0.35, 0.35) * 1.1);
    // the shaded water between the strands is blue-green, not grey
    color = mix(color * vec3(0.6, 0.86, 0.98), color, smoothstep(0.1, 0.62, core));
    // the glassy lip: green water you can see into, with the sky on its bend and long drawn streaks
    float glass = (1.0 - smoothstep(small ? 0.05 : 0.14, small ? 0.2 : 0.55, tau)) * (k < 0.5 || (k > 2.5 && !veil) ? 1.0 : 0.0);
    if (glass > 0.001) {
      vec3 green = vec3(0.02, 0.2, 0.18) * (wSunLight * (0.09 + 0.1 * lit) + vSkyUp * 0.75);
      float streak = smoothstep(0.56, 0.85, texture(wNoise, vec2(x * 1.1 + seed, born * 0.45)).g);
      vec3 lip = mix(green, vSkyBack * 0.6, clamp(fresnel + 0.06, 0.0, 0.6)) + white * streak * 0.55;
      color = mix(color, lip, glass);
      alpha = mix(alpha, (0.7 + 0.25 * streak) * edge * (0.5 + 0.5 * wFlow), glass);
    }
    if (k > 0.5 && k < 2.5) alpha *= (k < 1.5 ? 0.75 : 0.62) * (0.25 + 1.25 * wFlow);
    // the veil catches light from the whole sky and the low sun, even in the shade of the gorge
    if (veil) {
      color = color * (0.62 + 0.5 * rope) + (wSunLight * 0.028 + vSkyUp * 0.2) * (0.35 + 0.9 * core);
      alpha *= 0.96;
    }
    // a basin's overflow is a few clear trickles, not a white curtain
    if (k > 4.5) alpha *= 0.06 + 0.5 * smoothstep(0.54, 0.76, texture(wNoise, vec2(x * 0.9 - seed, born * 0.05)).a);
    // the sheet dissolves at its start so it leaves the stream without a seam
    alpha *= smoothstep(-0.5, -0.22, tau);
  }
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha);
}`;
