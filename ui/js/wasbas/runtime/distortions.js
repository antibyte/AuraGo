// Colourless screen effects. A lens reads an immutable region of the current
// back buffer, including earlier lenses. Coordinates are in radii, +Y down.
(function () {
  'use strict';
  const R = globalThis.WasBasRuntime;

  R.distortionLens = function (m, w, h, kind, x, y, size, strength, angle, time, alpha) {
    const cx = m[0] * x + m[2] * y + m[4];
    const cy = m[1] * x + m[3] * y + m[5];
    const radius = Math.hypot(m[0], m[1]) * size;
    const turn = Math.atan2(m[1], m[0]) + angle * Math.PI / 180;
    const left = Math.max(0, Math.floor(cx - radius));
    const top = Math.max(0, Math.floor(cy - radius));
    const right = Math.min(w, Math.ceil(cx + radius));
    const bottom = Math.min(h, Math.ceil(cy + radius));
    if (!(left < right && top < bottom && radius > 0 && strength > 0 && alpha > 0) || kind > 47) return null;
    return { id: kind - 28, cx, cy, radius, left, top, right, bottom, c: Math.cos(turn), s: Math.sin(turn),
      power: 2 * strength / (1 + strength), time, alpha };
  };

  const vertex = `#version 300 es
    uniform vec4 bounds;
    uniform vec2 screenSize;
    void main() {
      vec2 uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
      vec2 pos = mix(bounds.xy, bounds.zw, uv) / screenSize;
      gl_Position = vec4(pos * vec2(2., -2.) + vec2(-1., 1.), 0., 1.);
    }`;

  const fragment = `#version 300 es
    precision highp float;
    uniform sampler2D image;
    uniform vec4 bounds;
    uniform vec2 screenSize, center, axis;
    uniform int kind;
    uniform float radius, power, time, opacity;
    out vec4 colour;
    vec2 rotateBy(vec2 p, float a) {
      float c = cos(a), s = sin(a);
      return mat2(c, s, -s, c) * p;
    }
    vec4 readAt(vec2 p) {
      vec2 pos = center + mat2(axis.x, axis.y, -axis.y, axis.x) * p * radius;
      pos = clamp(pos, bounds.xy + 0.5, bounds.zw - 0.5);
      return texture(image, vec2(pos.x, screenSize.y - pos.y) / screenSize);
    }
    vec4 filterAt(vec2 p, float r) {
      float t = time, k = power, f = 1. - r*r;
      // Four blur kernels and a one-sided brush trail.
      if (kind < 4 || kind == 5) {
        vec4 sum = vec4(0.);
        float total = 0.;
        for (int i = -6; i <= 6; i++) {
          float u = float(i)/6., w = 1. - abs(u)*0.55;
          vec2 q;
          if (kind == 0) {
            q = p + rotateBy(vec2(0.083*k*sqrt(abs(u)), 0.), float(i)*2.399963);
          } else if (kind == 1) q = p + vec2(u*k*0.19, 0.);
          else if (kind == 2) q = p * (1. + u*k*0.37);
          else if (kind == 3) q = rotateBy(p, u*k*0.35);
          else {
            float drag = (0.72 + 0.28*sin(p.y*13. + t*3.))*f*k;
            q = p - vec2(drag*(u+1.)*0.4, drag*0.08*sin(p.x*7. - t*2.));
          }
          sum += readAt(q) * w;
          total += w;
        }
        return sum / total;
      }
      vec2 q = p;
      if (kind == 4) q = rotateBy(p, -0.48*k) * (1. - 0.19*k) - vec2(0.24*k, 0.);
      if (kind == 6) q = rotateBy(p, -k*f*f*(3.3 + 0.9*sin(t*2.)));
      if (kind == 7) q *= 1. + 1.18*k*f*f;
      if (kind == 8) q /= 1. + 1.58*k*f;
      if (kind == 9) q.x += 0.15*k*sin(12.*p.y - t*4.);
      if (kind == 10) q *= 1. + 0.095*k*sin(30.*r - t*6.) / max(0.15, r);
      if (kind == 11) q += vec2(sin(29.*p.y + t*6. + sin(p.x*7.)), cos(17.*p.x - t*4. + p.y*5.))*k*0.046;
      if (kind == 12) {
        vec2 cell = floor(p*radius);
        vec2 noise = fract(52.982 * fract(mat2(0.06711,0.00583,0.00583,0.06711)*cell + floor(t*6.)*0.13));
        q += (noise - 0.5)*k*0.14;
      }
      if (kind == 13) {
        float stepSize = 0.135*k;
        q = (floor(p/stepSize) + 0.5)*stepSize;
      }
      if (kind == 14) q.x = mix(p.x, -abs(p.x), min(1., k));
      if (kind == 15) {
        float wedge = 3.14159265 / (3. + floor(3.*k));
        float a = abs(mod(atan(p.y, p.x + 0.000001) + t*0.32, wedge*2.) - wedge);
        q = rotateBy(vec2(r, 0.), a + t*0.41);
      }
      if (kind == 16) q.x -= p.y*k*0.84;
      if (kind == 17) q *= vec2(1. + 1.4*k*f, 1. - 0.46*k*f);
      if (kind == 18) q *= (0.5 + 0.5*cos((8.+6.*k)*r - t*2.5)) / max(0.05, r);
      if (kind == 19) q.x += floor(sin(floor(p.y*11.)*17. + t*3.)*3.)*k*0.105;
      return readAt(q);
    }
    void main() {
      vec2 d = (vec2(gl_FragCoord.x, screenSize.y - gl_FragCoord.y) - center) / radius;
      float r = length(d);
      if (r >= 1.) discard;
      vec2 p = mat2(axis.x, -axis.y, axis.y, axis.x) * d;
      float weight = opacity * (1. - smoothstep(0.72, 1., r));
      // Blend before quantisation. Rounding premultiplied edge samples to
      // RGBA8 separately would introduce a faint rim on a flat background.
      vec4 original = texelFetch(image, ivec2(gl_FragCoord.xy), 0);
      colour = mix(original, filterAt(p, r), weight);
    }`;

  // Resolve directly into a separate texture. Even with MSAA the blit uses
  // identical source and destination rectangles. Never sample the draw target.
  R.createDistortionPass = function (gl, compile, texture) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = compile(type, source);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    const u = {};
    for (const key of ['bounds', 'screenSize', 'center', 'axis', 'kind', 'radius', 'power', 'time', 'opacity']) {
      u[key] = gl.getUniformLocation(program, key);
    }
    const snapshot = texture(gl.LINEAR);
    const target = gl.createFramebuffer();
    let width = 0, height = 0;
    return function (back, w, h, lens) {
      const { left, top, right, bottom } = lens;
      gl.bindTexture(gl.TEXTURE_2D, snapshot);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target);
      if (width !== w || height !== h) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, snapshot, 0);
        width = w;
        height = h;
      }
      gl.blitFramebuffer(left, h-bottom, right, h-top, left, h-bottom, right, h-top, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, back);
      gl.useProgram(program);
      gl.bindVertexArray(null);
      gl.uniform4f(u.bounds, left, top, right, bottom);
      gl.uniform2f(u.screenSize, w, h);
      gl.uniform2f(u.center, lens.cx, lens.cy);
      gl.uniform2f(u.axis, lens.c, lens.s);
      gl.uniform1i(u.kind, lens.id);
      gl.uniform1f(u.radius, lens.radius);
      gl.uniform1f(u.power, lens.power);
      gl.uniform1f(u.time, lens.time);
      gl.uniform1f(u.opacity, lens.alpha);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
  };

  // Canvas2D fallback. The back buffer starts opaque and stays opaque. Sample
  // from one copy and write only the clipped rectangle, independent of style.
  R.distortCanvas = function (ctx, lens) {
    const { left, top, right, bottom, c, s, radius, cx, cy, time: t, power: k, id } = lens;
    const w = right - left, h = bottom - top;
    const image = ctx.getImageData(left, top, w, h);
    const out = image.data;
    const src = out.slice();
    const ox = cx - left - 0.5, oy = cy - top - 0.5;
    const fract = x => x - Math.floor(x);
    const noise = (i,j) => fract(52.982 * fract(0.06711*i + 0.00583*j + Math.floor(t*6)*0.13));
    let red, green, blue;
    function tap(x, y, weight) {
      const px = Math.max(0, Math.min(w - 1, ox + (c*x - s*y)*radius));
      const py = Math.max(0, Math.min(h - 1, oy + (s*x + c*y)*radius));
      const ix = Math.floor(px), iy = Math.floor(py);
      const a = (ix + iy*w)*4, b = ix + 1 < w ? a + 4 : a;
      const offset = iy + 1 < h ? w*4 : 0;
      const dx = px - ix, dy = py - iy;
      const wa = weight*(1-dx)*(1-dy), wb = weight*dx*(1-dy);
      const wc = weight*(1-dx)*dy, wd = weight*dx*dy;
      red += src[a]*wa + src[b]*wb + src[a+offset]*wc + src[b+offset]*wd;
      green += src[a+1]*wa + src[b+1]*wb + src[a+offset+1]*wc + src[b+offset+1]*wd;
      blue += src[a+2]*wa + src[b+2]*wb + src[a+offset+2]*wc + src[b+offset+2]*wd;
    }
    const taps = [];
    let total = 0;
    if (id < 4 || id === 5) {
      for (let i = -6; i <= 6; i++) {
        const u = i/6, weight = 1 - Math.abs(u)*0.55;
        const angle = id === 0 ? i*2.399963 : u*k*0.35;
        const length = id === 0 ? 0.083*k*Math.sqrt(Math.abs(u)) : 1;
        taps.push({ u, weight, a: Math.cos(angle)*length, b: Math.sin(angle)*length });
        total += weight;
      }
    }
    const wedge = Math.PI / (3 + Math.floor(3*k));
    for (let row = 0; row < h; row++) {
      const dy = (row - oy)/radius;
      for (let col = 0; col < w; col++) {
        const dx = (col - ox)/radius;
        const f = 1 - dx*dx - dy*dy;
        if (f <= 0) continue;
        const r = Math.sqrt(1 - f);
        const x = c*dx + s*dy, y = -s*dx + c*dy;
        let u = x, v = y;
        red = green = blue = 0;
        if (taps.length) {
          const drag = id === 5 ? (0.72 + 0.28*Math.sin(y*13 + t*3))*f*k : 0;
          const trail = id === 5 ? drag*0.08*Math.sin(x*7 - t*2) : 0;
          for (let j = 0; j < taps.length; j++) {
            const step = taps[j], a = step.a, b = step.b, d = step.u, weight = step.weight/total;
            if (id === 0) tap(x+a, y+b, weight);
            else if (id === 1) tap(x+d*k*0.19, y, weight);
            else if (id === 2) tap(x*(1+d*k*0.37), y*(1+d*k*0.37), weight);
            else if (id === 3) tap(x*a-y*b, y*a+x*b, weight);
            else tap(x-drag*(d+1)*0.4, y-trail, weight);
          }
        } else {
          switch (id) {
            case 4: case 6: {
              const angle = id === 4 ? -0.48*k : -k*f*f*(3.3+0.9*Math.sin(t*2));
              const scale = id === 4 ? 1-0.19*k : 1;
              const a = Math.cos(angle)*scale, b = Math.sin(angle)*scale;
              u = x*a - y*b - (id === 4 ? 0.24*k : 0);
              v = y*a + x*b;
              break;
            }
            case 7: case 8: case 10: case 18: {
              let scale;
              if (id === 7) scale = 1 + 1.18*k*f*f;
              if (id === 8) scale = 1 / (1 + 1.58*k*f);
              if (id === 10) scale = 1 + 0.095*k*Math.sin(30*r-t*6)/Math.max(0.15,r);
              if (id === 18) scale = (0.5+0.5*Math.cos((8+6*k)*r-t*2.5))/Math.max(0.05,r);
              u *= scale;
              v *= scale;
              break;
            }
            case 9: u += 0.15*k*Math.sin(12*y-t*4); break;
            case 11:
              u += Math.sin(29*y+t*6+Math.sin(x*7))*k*0.046;
              v += Math.cos(17*x-t*4+y*5)*k*0.046;
              break;
            case 12: {
              const a = Math.floor(x*radius), b = Math.floor(y*radius);
              u += (noise(a,b)-0.5)*k*0.14;
              v += (noise(b,a)-0.5)*k*0.14;
              break;
            }
            case 13:
              u = (Math.floor(x/(0.135*k))+0.5)*0.135*k;
              v = (Math.floor(y/(0.135*k))+0.5)*0.135*k;
              break;
            case 14: u += (-Math.abs(x)-x)*Math.min(1,k); break;
            case 15: {
              const a = Math.abs(fract((Math.atan2(y,x+0.000001)+t*0.32)/(2*wedge))*2*wedge-wedge)+t*0.41;
              u = r*Math.cos(a);
              v = r*Math.sin(a);
              break;
            }
            case 16: u -= y*k*0.84; break;
            case 17: u *= 1+1.4*k*f; v *= 1-0.46*k*f; break;
            case 19: u += Math.floor(Math.sin(Math.floor(y*11)*17+t*3)*3)*k*0.105; break;
          }
          tap(u, v, 1);
        }
        const edge = Math.min(1, (1-r)/0.28);
        const weight = lens.alpha*edge*edge*(3-2*edge);
        const i = (row*w + col)*4;
        out[i] += (red-src[i])*weight;
        out[i+1] += (green-src[i+1])*weight;
        out[i+2] += (blue-src[i+2])*weight;
      }
    }
    ctx.putImageData(image, left, top);
  };
})();
