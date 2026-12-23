// GLSL of the city ground. GROUND_*: every horizontal surface (paving settings, rails, gutters, lawns, soil), laid out
// from plan coordinates so nothing repeats; joints and details are filtered with screen derivatives.
// STONE_*: walls, copings, bridges, basins and quay, with water lines, algae and weathering by world height.
// Geometry is in plan space (bent by sysworld-land-view.js).

export const COMMON = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray swColor, swDetail;
uniform sampler2D swNoise;
uniform float swWet, swTime;
uniform vec3 swSunLight;
uniform vec4 swGlowUniform;   // lamps, night, warmth, inlay strength

float cgHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 cgHash3(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
float cgLum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
// joint of half width w at distance d, filtered over the footprint px
float cgLine(float d, float w, float px){ return clamp((w + px*.6 - d) / (px*1.2), 0.0, 1.0) * min(1.0, 2.4*w/px); }
float cgBand(float d, float w, float px){ return clamp((w - d)/px + .5, 0.0, 1.0); }

vec3 cgT, cgB, cgWorld;
void cgFrame(vec3 n, vec2 uv){
  vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition);
  vec2 d1 = dFdx(uv), d2 = dFdy(uv);
  vec3 a = cross(dp2, n), b = cross(n, dp1);
  vec3 t = a*d1.x + b*d2.x, s = a*d1.y + b*d2.y;
  float k = sign(dot(dp1, a)) * inversesqrt(max(max(dot(t,t), dot(s,s)), 1e-20));
  cgT = t*k; cgB = s*k;
  cgWorld = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition;
}
`;

export const GROUND_VERTEX_PARS = /* glsl */`
attribute vec2 swZone;
varying vec2 vPlan;
varying vec2 vZone;
`;
export const GROUND_VERTEX = `#include <begin_vertex>
vPlan = (modelMatrix * vec4(transformed, 1.0)).xz;
vZone = swZone;`;

export const GROUND_PARS = COMMON + /* glsl */`
varying vec2 vPlan;
varying vec2 vZone;
uniform sampler2D swMap;          // r shade, g damp/stain, b lamp pool, a moss
uniform float swPlot[25];
uniform vec2 swCentre[25];
uniform vec3 swLamps[14];         // world position of the nearest lamps
vec3 cgAlbedo, cgGlow; float cgRough, cgMetal, cgShade, cgPolish; vec2 cgTilt;

// one laid stone: id, distance to its nearest joint, direction towards that joint, grain direction, tint
struct Slab { vec2 id; float edge; vec2 out_; vec2 grain; vec3 tint; float size; float joint; };

void cgRect(vec2 local, vec2 size, inout Slab s){
  vec2 d = min(local, size - local);
  vec2 sg = sign(local - size*.5);
  if (d.x < d.y) { s.edge = d.x; s.out_ = vec2(sg.x, 0.0); } else { s.edge = d.y; s.out_ = vec2(0.0, sg.y); }
}
// running courses along q.x; lengths vary from slab to slab
Slab cgCourses(vec2 q, float len, float wide, float seed){
  Slab s; float row = floor(q.y/wide);
  float x = q.x/len + cgHash(vec2(row, seed))*7.0;
  float col = floor(x);
  // every border between two slabs wanders, so no two are alike
  float a = (cgHash(vec2(col, row + seed)) - .5)*.55, b = (cgHash(vec2(col + 1.0, row + seed)) - .5)*.55;
  float f = x - col;
  if (f < a) { col -= 1.0; f += 1.0; b = a; a = (cgHash(vec2(col, row + seed)) - .5)*.55; }
  else if (f > 1.0 + b) { col += 1.0; f -= 1.0; a = b; b = (cgHash(vec2(col + 1.0, row + seed)) - .5)*.55; }
  s.id = vec2(col, row) + seed;
  float w = (1.0 + b - a)*len;
  cgRect(vec2((f - a)*len, q.y - row*wide), vec2(w, wide), s);
  s.grain = vec2(1.0, 0.0); s.tint = vec3(1.0); s.size = min(w, wide); s.joint = .006;
  return s;
}
Slab cgHerring(vec2 q, float w, float seed){
  Slab s; vec2 p = q/w, c = floor(p);
  float t = mod(c.x - c.y, 4.0);
  vec2 o = t < 2.0 ? vec2(c.x - t, c.y) : vec2(c.x, c.y - (3.0 - t));
  vec2 size = t < 2.0 ? vec2(2.0, 1.0) : vec2(1.0, 2.0);
  s.id = o + seed;
  cgRect((p - o)*w, size*w, s);
  s.grain = t < 2.0 ? vec2(1.0, 0.0) : vec2(0.0, 1.0); s.tint = vec3(1.0); s.size = w; s.joint = .004;
  return s;
}
// rings of curved slabs around a centre
Slab cgRings(vec2 q, float wide, float arc, float seed){
  Slab s; float r = length(q), ring = floor(r/wide);
  float n = max(6.0, floor(6.2832*(ring + .5)*wide/arc));
  float a = (atan(q.y, q.x)/6.2832 + .5)*n + cgHash(vec2(ring, seed))*5.0;
  float col = floor(a), seg = 6.2832*max(r, .05)/n;
  s.id = vec2(mod(col, n), ring) + seed;
  float du = min(fract(a), 1.0 - fract(a))*seg, dv = min(r - ring*wide, (ring + 1.0)*wide - r);
  vec2 radial = q/max(r, 1e-4), tang = vec2(-radial.y, radial.x);
  if (du < dv) { s.edge = du; s.out_ = tang*sign(fract(a) - .5); } else { s.edge = dv; s.out_ = radial*sign(r - (ring + .5)*wide); }
  s.grain = tang; s.tint = vec3(1.0); s.size = min(wide, seg); s.joint = .006;
  return s;
}

float cgRoundRect(vec2 p, vec2 h, float r){ vec2 d = abs(p) - h + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }

struct Sample { vec3 col; float rough; vec2 n; float h; };
Sample cgTex(float layer, vec2 uv, float tile, vec2 grain, vec2 shift, vec2 dx, vec2 dy){
  mat2 m = mat2(grain.x, -grain.y, grain.y, grain.x);
  vec2 tc = m*uv/tile + shift, gx = m*dx/tile, gy = m*dy/tile;
  vec4 c = textureGrad(swColor, vec3(tc, layer), gx, gy), d = textureGrad(swDetail, vec3(tc, layer), gx, gy);
  return Sample(c.rgb, d.z, transpose(m)*(d.xy*2.0 - 1.0), c.a);
}
vec3 cgMean(float layer){ return textureLod(swColor, vec3(.5, .5, layer), 16.0).rgb; }

const vec3 CG_PALE = vec3(.88, .835, .76), CG_HONEY = vec3(.83, .66, .45), CG_ROSE = vec3(.84, .70, .58),
  CG_DARK = vec3(.17, .155, .145), CG_WARM = vec3(.87, .76, .59), CG_CREAM = vec3(.93, .88, .79);
const mat2 CG_SWAP = mat2(0.0, 1.0, 1.0, 0.0), CG_TILT = mat2(.7071, .7071, -.7071, .7071);   // p*CG_TILT turns the other way

void cgGround(){
  vec2 p = vPlan, dx = dFdx(p), dy = dFdy(p);
  float px = max(length(vec2(dx.x, dy.x)) + length(vec2(dx.y, dy.y)), 1e-5)*.6;
  float zone = floor(vZone.x + .5);
  vec4 map = textureGrad(swMap, (p - vec2(-90.0, -99.0))/vec2(180.0, 184.0), dx/vec2(180.0, 184.0), dy/vec2(180.0, 184.0));
  vec3 nz1 = textureLod(swNoise, p*.047, 0.0).rgb, nz2 = textureLod(swNoise, p*.31, 0.0).rgb;
  float grit = textureGrad(swNoise, p*1.9, dx*1.9, dy*1.9).g;

  Slab s; s.edge = 9.0; s.id = vec2(0.0); s.out_ = vec2(0.0); s.grain = vec2(1.0, 0.0); s.tint = CG_PALE; s.size = 1.0; s.joint = .006;
  // The branches only choose a setting; the stones are laid out once after them (the driver copies every call, and
  // twenty of them took it ten seconds). lay: 0 nothing, 1 courses, 2 rings, 3 herringbone.
  int lay = 0, tintBy = 0; vec2 Q = vec2(0.0), G = vec2(1.0, 0.0); vec3 L = vec3(1.0, 1.0, 0.0), other = CG_CREAM;
  mat2 turn = mat2(1.0); float limit = 1e3, keepOut = 1.0;
  float brass = 0.0, glow = 0.0, grate = 0.0, basalt = 0.0, walk = 0.0, bevel = .45;
  vec2 brassTilt = vec2(0.0);

  if (zone < .5 || zone > 4.5) {
    // ---- where are we ----
    float ex = 99.0, lx = 0.0, ez = 99.0, lz = 0.0;
    float XS[4] = float[4](-67.0, -18.0, 18.0, 67.0), ZS[4] = float[4](-77.0, -32.0, 13.0, 59.0);
    for (int i = 0; i < 4; i++) {
      if (p.y <= 74.0 && abs(p.x - XS[i]) < ex) { ex = abs(p.x - XS[i]); lx = XS[i]; }
      if (abs(p.y - ZS[i]) < ez) { ez = abs(p.y - ZS[i]); lz = ZS[i]; }
    }
    bool onX = ex <= 6.0, onZ = ez <= 6.0, canal = onX && abs(lx) < 20.0;
    // the tram ring: its own centre line with curved corners
    float ring = cgRoundRect(p - vec2(0.0, -9.0), vec2(67.0, 68.0), 4.0);
    if (abs(ring) < 1.62) {
      vec2 g = normalize(vec2(cgRoundRect(p + vec2(.02, 9.0), vec2(67.0, 68.0), 4.0) - cgRoundRect(p + vec2(-.02, 9.0), vec2(67.0, 68.0), 4.0),
        cgRoundRect(p + vec2(0.0, 9.02), vec2(67.0, 68.0), 4.0) - cgRoundRect(p + vec2(0.0, 8.98), vec2(67.0, 68.0), 4.0)) + 1e-6);
      float alongT = abs(g.x) > abs(g.y) ? p.y : p.x, ad = abs(ring);
      lay = 1; G = vec2(-g.y, g.x);
      if (ad > 1.2) { Q = vec2(alongT, ad); L = vec3(1.45, .42, 5.0); keepOut = 0.0; s.tint = CG_CREAM; limit = abs(ad - 1.2); }
      else { Q = vec2(ring + 20.0, alongT); L = vec3(.72, .36, 3.0); turn = mat2(g, G); s.tint = mix(CG_HONEY, CG_WARM, .35); s.joint = .005; }
      // two flanged brass rails and brass edges of the stone bands
      float rail = abs(ad - .74);
      brass = max(cgBand(rail, .062, px), max(cgBand(abs(ad - 1.57), .032, px), cgBand(abs(ad - 1.2), .012, px)*.9));
      grate = cgBand(abs(ad - .665), .017, px);
      brassTilt = g*sign(ring)*sign(ad - .74)*smoothstep(.025, .062, rail)*.55;
      glow = cgLine(ad, .022, px);
      brass = max(brass, cgBand(abs(ad - .05), .012, px));
    } else if (onX && onZ) {
      vec2 q = p - vec2(lx, lz);
      float qx = ex - 3.3, qz = ez - 3.3, d = (ex <= 3.3 || ez <= 3.3) ? -1.0 : (qx < 1.2 && qz < 1.2 ? 1.2 - length(vec2(1.2 - qx, 1.2 - qz)) : min(qx, qz));
      float r = length(q);
      if (r < 3.25) {
        // a compass rose at every crossing
        lay = 2; Q = q; L = r < .55 ? vec3(.55, 1.2, lx) : vec3(.54, .8, lx + lz);
        float ringNo = floor(r/.54);
        s.tint = mod(ringNo, 3.0) == 1.0 ? CG_HONEY : ringNo == 4.0 ? CG_ROSE : CG_CREAM;
        float a = atan(q.y, q.x), star = abs(fract(a/6.2832*8.0 + .5) - .5)*6.2832/8.0*r;
        float ray = step(.55, r)*cgBand(r - (2.7 - star*5.0), 0.0, px);
        if (ray > .5) s.tint = mod(floor(a/6.2832*8.0 + .5), 2.0) < .5 ? CG_DARK*2.2 : CG_HONEY*.85;
        brass = max(cgBand(abs(r - 3.2), .035, px), max(cgBand(abs(r - 2.76), .014, px), cgBand(abs(r - .56), .022, px)));
      } else if (d < 0.0) {
        lay = 1; Q = ex > ez ? p.yx : p; L = vec3(1.05, .5, 11.0);
        if (ex <= ez) { turn = CG_SWAP; G = vec2(0.0, 1.0); }
        s.tint = CG_WARM;
      } else if (d < .36) {
        lay = 2; Q = vec2(3.3 + 1.2) - vec2(ex, ez); L = vec3(.4, 1.3, 13.0); keepOut = 0.0; s.tint = CG_CREAM; limit = abs(d - .36);
      } else { lay = 1; Q = p + vec2(0.0, .31); L = vec3(1.15, .78, 17.0); s.tint = CG_PALE; }
    } else if (onX || onZ) {
      float alongS = onZ ? p.x : p.y, across = onZ ? p.y - lz : p.x - lx;
      float sz = 99.0;
      for (int i = 0; i < 4; i++) { float c = onZ ? XS[i] : ZS[i]; sz = min(sz, min(abs(alongS - c - 8.0), abs(alongS - c + 8.0))); }
      float run = sz <= 1.2 ? 1.2 : sz >= 2.0 ? .14 : 1.2 - 1.06*(sz - 1.2)/.8;
      float d = abs(across) - 3.3;
      vec2 q = vec2(alongS, across);
      bool flip = !onZ;
      lay = 1;
      walk = exp(-pow((abs(across) - 4.75)/.55, 2.0));
      if (canal && !onZ && abs(across) < 3.45) {
        Q = q.yx; L = vec3(1.3, .46, 19.0); s.tint = CG_CREAM; other = CG_HONEY; tintBy = 3; flip = !flip;
      } else if (d < 0.0) {
        if (sz <= 1.2 && abs(across) < 3.0) {
          Q = vec2(alongS - 90.0, across); L = vec3(2.6, .5, 23.0);
          s.tint = mod(floor(across/.5), 2.0) == 0.0 ? CG_CREAM*1.04 : CG_HONEY*.93;
          brass = cgBand(abs(sz - 1.2), .02, px);
        } else if (d > -.3) {
          // basalt gutter with a bronze grille every nine metres
          Q = vec2(alongS, across + 3.3); L = vec3(.9, .3, 29.0); s.tint = CG_DARK; basalt = 1.0;
          float g = fract(alongS/9.0)*9.0 - 4.5;
          if (abs(g) < .62 && d > -.27 && d < -.03) {
            brass = 1.0; grate = max(grate, step(abs(g), .55)*cgBand(.02 - abs(fract(g/.085) - .5)*.085, 0.0, px)*step(abs(d + .15), .085));
            grate *= step(abs(d + .15), .085)*1.0;
            limit = -1.0;   // the grille has no joints
          }
        } else {
          // the lane: a setting of stones laid across the way of travel, honey with pale runners
          float runner = abs(abs(across) - 1.75);
          if (runner < .2) { Q = q; L = vec3(1.6, .4, 31.0); s.tint = CG_CREAM; limit = .2 - runner; }
          else { Q = vec2(across + 40.0, alongS); L = vec3(.84, .37, 37.0); flip = !flip; s.tint = mix(CG_HONEY, CG_WARM, .45); }
          s.joint = .007;
        }
      } else if (d < run + .2) {
        // bevelled border stones, flush across the dropped kerbs
        L = vec3(1.5, run + .2, 41.0); Q = vec2(alongS, d + 8.0*sign(across)*L.y);
        s.tint = CG_CREAM*1.03; bevel = 1.0; s.joint = .007;
        if (sz <= 2.0) { s.tint = mix(CG_CREAM, CG_HONEY, .3); }
      } else {
        float v = abs(across) - 3.3 - run - .2;
        if (canal && !onZ && abs(across) < 3.95) { Q = q; L = vec3(1.7, .5, 43.0); s.tint = CG_CREAM; }
        else if (abs(across) > 5.62) { Q = q; L = vec3(.52, .38, 47.0); s.tint = CG_HONEY*1.02; }
        else { Q = vec2(alongS, abs(across) - 3.44 + 30.0*sign(across) + (onZ ? 0.0 : .3)); L = vec3(1.28, .86, 53.0); s.tint = CG_PALE; }
      }
      if (flip) { turn = CG_SWAP; G = vec2(0.0, 1.0); }
    } else if (p.y > 73.2) {
      lay = 1; Q = vec2(p.x, p.y - 73.2); L = vec3(1.9, .68, 59.0); s.tint = mix(CG_PALE, vec3(.72, .70, .66), .45); s.joint = .01;
      if (p.y > 79.2) { Q = vec2(p.x, p.y - 79.2); L = vec3(2.2, .8, 61.0); s.tint = CG_CREAM; s.joint = .006; }
      brass = cgBand(abs(p.y - 73.3), .025, px);
    } else {
      // ---- plots ----
      int col = p.x < -67.0 ? 0 : p.x < -18.0 ? 1 : p.x < 18.0 ? 2 : p.x < 67.0 ? 3 : 4;
      int row = p.y < -77.0 ? 0 : p.y < -32.0 ? 1 : p.y < 13.0 ? 2 : p.y < 59.0 ? 3 : 4;
      int k = row*5 + col;
      float type = swPlot[k];
      float edge = min(ex - 6.0, ez - 6.0);
      vec2 q = p - swCentre[k];
      if (edge < .46) {
        bool horizontal = ez < ex;
        lay = 1; Q = vec2(horizontal ? p.x : p.y, edge); L = vec3(1.1, .46, 67.0); if (!horizontal) { turn = CG_SWAP; G = vec2(0.0, 1.0); }
        s.tint = CG_HONEY*1.04;
      } else if (type < .5) {
        float r = length(q);
        lay = 2; Q = q; L = vec3(.66, 1.05, float(k));
        float band = floor(r/.66), group = mod(band, 7.0);
        s.tint = group == 0.0 ? CG_HONEY : group == 3.0 ? CG_CREAM*1.03 : CG_PALE;
        if (group == 1.0 || group == 2.0) { L = vec3(.33, .46, float(k) + 3.0); s.tint = group == 1.0 ? CG_ROSE : CG_WARM; s.joint = .004; }
        float a = atan(q.y, q.x), spoke = abs(fract(a/6.2832*16.0 + .5) - .5)*6.2832/16.0*r;
        if (spoke < .17 && r > 3.0) { s.tint = CG_CREAM*1.05; limit = .17 - spoke; }
        brass = cgBand(abs(mod(r, 4.62) - 4.60), .02, px);
      } else if (type < 1.5) {
        vec2 g = abs(fract(p/4.2 + .5) - .5)*4.2;
        lay = 1;
        if (min(g.x, g.y) < .19) { bool h = g.y < g.x; Q = h ? p : p.yx; L = vec3(.9, .38, 73.0); s.tint = CG_CREAM; if (!h) { turn = CG_SWAP; G = vec2(0.0, 1.0); } limit = .19 - min(g.x, g.y); }
        else { Q = p*CG_TILT; L = vec3(.52, .34, 71.0); turn = CG_TILT; G = vec2(.7071, .7071); s.tint = CG_WARM; other = CG_ROSE; tintBy = 1; }
      } else if (type < 2.5) {
        vec2 g = abs(fract(p/5.4 + .5) - .5)*5.4;
        if (min(g.x, g.y) < .24) { bool h = g.y < g.x; lay = 1; Q = h ? p : p.yx; L = vec3(1.2, .48, 83.0); s.tint = CG_CREAM; if (!h) { turn = CG_SWAP; G = vec2(0.0, 1.0); } limit = .24 - min(g.x, g.y); }
        else { lay = 3; Q = p*CG_TILT; L = vec3(.235, 0.0, 79.0); turn = CG_TILT; s.tint = CG_WARM; other = CG_HONEY; tintBy = 2; s.joint = .004; }
      } else {
        vec2 g = p/1.5, c = floor(g), f = (g - c - .5)*1.5;
        vec2 cn = abs(f) - .75; float corner = (abs(cn.x) + abs(cn.y)) - .3;
        s.id = c + 89.0; cgRect(f + .75, vec2(1.5), s); s.size = 1.2; s.tint = mod(c.x + c.y, 2.0) == 0.0 ? CG_PALE : CG_CREAM;
        s.edge = min(s.edge, max(corner*.707, 0.0));
        if (corner < 0.0) { s.tint = CG_HONEY*.92; s.id = floor(g + .5) + 97.0; s.edge = -corner*.707; s.out_ = -sign(f)*.707; }
      }
      walk = .25;
    }
  }
  if (lay > 0) {
    vec3 tint = s.tint; float joint = s.joint;
    if (lay == 1) { s = cgCourses(Q, L.x, L.y, L.z); s.grain = G; }
    else if (lay == 2) s = cgRings(Q, L.x, L.y, L.z);
    else { s = cgHerring(Q, L.x, L.z); s.grain = turn*s.grain; }
    s.out_ = turn*s.out_*keepOut;
    s.edge = limit < 0.0 ? 9.0 : min(s.edge, limit);
    s.joint = joint;
    s.tint = tintBy == 0 ? tint : tintBy == 3 ? (mod(s.id.y, 4.0) < 1.0 ? other : tint) : mix(tint, other, tintBy == 1 ? cgHash(s.id)*.8 : cgHash(s.id + 3.0));
  }

  // ---- the stone itself ----
  vec3 h = cgHash3(s.id*1.37 + 11.0), h2 = cgHash3(s.id*.73 + 29.0);
  float flip = h2.x > .5 ? 1.0 : -1.0;
  Sample t = cgTex(9.0, p, 2.3, s.grain*flip, h.xy*7.0, dx, dy);
  vec3 mean = cgMean(9.0);
  float vary = 1.0 - smoothstep(.22, .85, px/s.size);
  vec3 grain = mix(vec3(1.0), t.col/max(mean, vec3(.02)), .72);
  vec3 c = s.tint*.66*grain;
  c *= 1.0 + (.25 + .75*vary)*(h.z - .5)*.2;
  c *= mix(vec3(1.0), h2.y > .5 ? vec3(1.05, .99, .915) : vec3(.965, 1.0, 1.045), vary*abs(h2.y - .5)*1.8);
  float rough = .4 + (t.rough - .48)*.8 + (h2.z - .5)*.16;
  // worn and polished where feet go, weathered and matt elsewhere
  float wear = clamp(walk*.9 + smoothstep(.45, .8, nz1.g)*.6, 0.0, 1.0);
  rough -= wear*.13;
  c *= 1.0 + wear*.05 - smoothstep(.55, .85, nz1.r)*.12*(1.0 - wear);
  c *= .9 + .2*textureLod(swNoise, p*.013, 0.0).r;
  c *= 1.0 + (grit - .5)*.12*(1.0 - smoothstep(.02, .09, px));
  // chips along the arrises and dark speckles
  float chip = smoothstep(.62, .76, textureLod(swNoise, p*.9, 0.0).r)*(1.0 - smoothstep(.0, .06, s.edge))*(1.0 - smoothstep(.01, .04, px));
  c *= 1.0 - chip*.3; rough += chip*.3;
  if (basalt > .5) { c = vec3(.055, .052, .052)*(.8 + .4*h.z)*grain; rough = .34 + (t.rough - .48)*.6; }

  // joints: dark and open, filled with sand or moss
  float joint = cgLine(s.edge, s.joint, px);
  float moss = smoothstep(.5, .72, nz2.r + map.a*.42 - .1)*(1.0 - walk*.8);
  vec3 fill = mix(vec3(.17, .125, .08), vec3(.055, .085, .02), moss);
  c = mix(c, fill, joint*(1.0 - .45*smoothstep(.01, .06, px)));
  float spill = moss*smoothstep(.035, .0, s.edge - grit*.02)*step(.62, nz2.g)*(1.0 - smoothstep(.015, .05, px));
  c = mix(c, vec3(.07, .11, .025)*(.6 + .8*grit), spill);
  rough = mix(rough, .95, max(joint, spill));
  float near = 1.0 - smoothstep(.01, .05, px);
  cgTilt = t.n*.32*near + s.out_*(1.0 - smoothstep(0.0, .024, s.edge))*bevel*near + (h.xy - .5)*.05*(1.0 - smoothstep(.1, .5, px/s.size))
    + (textureLod(swNoise, p*.23, 0.0).rg - .5)*.03;
  float metal = 0.0;

  if (brass > 0.001) {
    float scratch = textureGrad(swNoise, p*3.1, dx*3.1, dy*3.1).r;
    vec3 gold = vec3(.80, .56, .24)*(.8 + .4*textureLod(swNoise, p*.4, 0.0).g)*(.92 + .16*scratch);
    c = mix(c, gold, brass); rough = mix(rough, .2 + .2*scratch, brass); metal = brass;
    cgTilt = mix(cgTilt, brassTilt + (vec2(scratch, grit) - .5)*.08*near, brass);
  }
  c = mix(c, vec3(.012, .01, .008), grate); rough = mix(rough, .7, grate); metal *= 1.0 - grate;

  // ---- soft surfaces of beds and courts ----
  if (zone > .5 && zone < 4.5) {
    float layer = zone < 1.5 ? 3.0 : zone < 2.5 ? 4.0 : zone < 3.5 ? 2.0 : 9.0;
    float tile = zone < 1.5 ? 1.7 : zone < 2.5 ? 1.5 : zone < 3.5 ? .9 : 1.6;
    Sample a = cgTex(layer, p, tile, vec2(1.0, 0.0), vec2(0.0), dx, dy), b = cgTex(layer, p, tile*1.63, vec2(.8, .6), vec2(.37, .71), dx, dy);
    float w = smoothstep(.4, .6, nz2.g + (b.h - a.h)*.5);
    c = mix(a.col, b.col, w); rough = .95; metal = 0.0; cgTilt = mix(a.n, b.n, w)*.8;
    if (zone < 1.5) { c = mix(vec3(dot(c, vec3(.25, .65, .1))), c, .74)*vec3(.92, .94, .66)*(.75 + .55*nz1.g)*(.92 + .16*step(.5, fract(p.x*.45 + nz1.b*.3))); c = mix(c, c*vec3(1.3, 1.12, .7), smoothstep(.55, .8, nz1.b)); }
    else if (zone < 2.5) c *= vec3(.62, .5, .4)*(.7 + .6*nz2.r);
    else if (zone < 3.5) { c *= vec3(1.2, 1.08, .92)*(.75 + .55*grit); rough = .9; }
    else { c = vec3(.20, .42, .42)*(.8 + .4*cgHash(floor(p/.3)))*(1.0 - .4*cgLine(min(abs(fract(p.x/.3) - .5), abs(fract(p.y/.3) - .5))*.3, .006, px)); rough = .25; cgTilt = vec2(0.0); }
    glow = 0.0; joint = 0.0;
  }
  // ---- ground beyond the city edge: the paving breaks up and the earth takes over ----
  if (zone > 4.5) {
    float f = vZone.y;
    float keep = step(f*1.25 - .12, cgHash(s.id*3.1 + 7.0)*.6 + nz2.b*.4);
    float gap = max(1.0 - keep, cgBand(s.edge - .012 - f*.07, 0.0, px));
    vec3 earth = cgTex(4.0, p, 1.7, vec2(1.0, 0.0), vec2(0.0), dx, dy).col*vec3(1.1, .92, .68);
    vec3 turf = cgTex(3.0, p, 1.9, vec2(.8, .6), vec2(.2), dx, dy).col*vec3(.8, .95, .55);
    float green = smoothstep(.34, .66, textureLod(swNoise, p*.17, 0.0).g + f*.4 - .15);
    c = mix(c, mix(earth, turf, green), gap); rough = mix(rough, .95, gap); metal *= 1.0 - gap; glow *= 1.0 - gap; cgTilt *= 1.0 - gap*.6;
  }

  // ---- weather and light ----
  float damp = map.g*smoothstep(.25, .7, nz2.r + map.g*.35);
  c *= 1.0 - damp*.32; rough -= damp*.14;
  float puddle = swWet*smoothstep(.52, .64, textureLod(swNoise, p*.09, 0.0).r);
  c *= mix(1.0, .6, swWet*(1.0 - metal)); c *= 1.0 - puddle*.3;
  // a thin film leaves the grain of the stone standing out, puddles lie over it like a mirror
  rough = mix(rough, .16 + .22*nz1.g, swWet*.85); rough = mix(rough, .02, puddle);
  cgTilt *= 1.0 - puddle*.95;
  cgAlbedo = c; cgRough = clamp(rough, .06, 1.0); cgMetal = metal;
  cgShade = map.r;
  cgPolish = clamp((1.0 - cgRough)*1.4, 0.0, 1.0)*(1.0 - joint)*(zone > .5 && zone < 4.5 ? 0.0 : 1.0);
  float breathe = .92 + .08*sin(swTime*1.1 - (p.x + p.y)*.35);
  cgGlow = vec3(1.0, .60, .22)*glow*(.04 + swGlowUniform.w*3.4*breathe)*swGlowUniform.x
    + c*vec3(1.0, .60, .28)*map.b*map.b*swGlowUniform.y*1.5 + c*vec3(1.0, .6, .3)*map.b*swGlowUniform.x*.06;
}`;

export const GROUND_MAIN = /* glsl */`
  cgFrame(normal, vPlan);
  cgGround();
  diffuseColor.rgb = cgAlbedo;
  roughnessFactor = cgRough;
  metalnessFactor = cgMetal;
  normal = normalize(normal + (cgT*cgTilt.x + cgB*cgTilt.y)*.55);
  totalEmissiveRadiance = cgGlow;`;

// The sky's mirror at a glancing angle (what makes worn travertine shine towards the evening sun), streaks of the
// lamps in it, and the baked shade near walls and beds.
export const GROUND_AO = /* glsl */`
  {
    vec3 eye = normalize(vViewPosition);
    float graze = pow(1.0 - clamp(dot(normal, eye), 0.0, 1.0), 4.0);
    reflectedLight.indirectSpecular *= .55 + cgPolish*graze*.7 + swWet*.45;
    // Wet paving mirrors what stands around it. The environment light knows only the sky, so without this a rainy
    // plaza looks covered in snow: low rays meet houses and trees, except where they leave over the edge to the sea.
    if (swWet > .01) {
      vec3 ray = transpose(mat3(viewMatrix))*reflect(-eye, normal);
      vec2 flat_ = ray.xz/max(length(ray.xz), .001);
      float skyline = .04 + .3*textureLod(swNoise, cgWorld.xz*.021 + flat_*.19, 0.0).r;
      float rim = smoothstep(48.0, 84.0, length(cgWorld.xz));
      float leaves = rim*smoothstep(-.1, .45, dot(flat_, cgWorld.xz/max(length(cgWorld.xz), .001)));
      float seen = max(smoothstep(skyline - .12, skyline + .16, ray.y), leaves);
      reflectedLight.indirectSpecular *= mix(vec3(1.0), mix(vec3(.3, .29, .27), vec3(.85), seen), swWet);
    }
    reflectedLight.indirectDiffuse += diffuseColor.rgb*swSunLight*vec3(1.0, .84, .62)*.012;
    float open = 1.0 - cgShade*.62;
    reflectedLight.indirectDiffuse *= mix(vec3(.5, .42, .34), vec3(1.0), open);
    reflectedLight.indirectSpecular *= open*open;
    reflectedLight.directDiffuse *= mix(1.0, open, .4);
    float shine = swGlowUniform.x*(.05 + .95*graze)*cgPolish*(.5 + swWet*2.0);
    if (shine > .02) {
      vec3 r = transpose(mat3(viewMatrix))*reflect(-eye, normal);
      vec3 streak = vec3(0.0);
      for (int i = 0; i < 14; i++) {
        vec3 to = swLamps[i] - cgWorld; float len = length(to);
        if (len > 34.0) continue;
        vec3 off = to/len - r;
        // stretched along the view, narrow across
        float across = dot(off.xz, vec2(-r.z, r.x))/max(length(r.xz), .2);
        float e = across*across*len*len*2.2 + off.y*off.y*len*len*.06 + dot(off.xz, off.xz)*len*.04;
        streak += vec3(1.0, .62, .28)*exp(-e/(.05 + cgRough*1.2))/(1.0 + len*len*.006);
      }
      totalEmissiveRadiance += streak*shine;
    }
  }`;

// ---------------------------------------------------------------------------------------------------------------
