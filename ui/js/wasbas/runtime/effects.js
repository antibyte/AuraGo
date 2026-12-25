// Immediate-mode effects. The BASIC prelude supplies a stream of world-space
// transforms. Share one linear-light shape library between the two renderers.
(function () {
  'use strict';
  const R = globalThis.WasBasRuntime;
  const LIMIT = 8192;
  const STRIDE = 13;
  const varyings = `
    varying vec2 coord;
    varying vec4 pigment;
    varying float shape;
    varying float age;
    varying float rim;
  `;
  // coord is in [-1,1], Y up. Nonzero alpha extinguishes background
  // light, zero alpha adds light. No screen reads or texture dependencies.
  const fragment = varyings + `
    float hash21(vec2 p) {
      vec3 a = fract(p.xyx * vec3(0.1031,0.11369,0.13787));
      a += dot(a, a.yzx + 19.19);
      return fract((a.x+a.y)*a.z);
    }
    float noise2(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f*f*(3.0-2.0*f);
      return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x),
                 mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), f.x), f.y);
    }
    float clouds(vec2 p) {
      mat2 m = mat2(1.63,1.21,-1.21,1.63);
      float n = 0.54*noise2(p);
      p = m*p + 9.0;
      n += 0.27*noise2(p);
      p = m*p + 12.0;
      return n + 0.13*noise2(p) + 0.06*noise2(m*p);
    }
    float edge(float x, float w) {
      float aa = max(fwidth(x)*0.55,0.001);
      return 1.0-smoothstep(w-aa,w+aa,abs(x));
    }
    float soft(float d, float k) { return exp2(-abs(d)*k); }
    float ring(float r, float rad, float w) {
      return edge(r-rad,w) + 0.46*soft(r-rad,46.0);
    }
    vec2 polar(float a) { return vec2(cos(a),sin(a)); }
    float sector(float a,float count) {
      float stepA=6.2831853/count;
      return mod(a+0.5*stepA,stepA)-0.5*stepA;
    }
    float hexDist(vec2 p) {
      vec2 s=vec2(1.73205,1.);
      vec2 u=mod(p,s)-0.5*s, v=mod(p+0.5*s,s)-0.5*s;
      vec2 q=abs(dot(u,u)<dot(v,v)?u:v);
      return max(dot(q,vec2(0.866025,0.5)),q.y);
    }

    void main() {
      int k=int(shape+0.5);
      float t=age, x=coord.x, y=coord.y;
      vec2 q=abs(coord);
      float r=length(coord), a=atan(y,x+1e-7);
      float f=0.0, white=0.0, occ=0.0;
      float border=1.0-smoothstep(0.83,1.0,max(q.x,q.y));
      vec3 col=pigment.rgb;
      if (k==0) { // feathered glow with a bright core
        f=exp2(-7.0*r*r)*0.72+soft(r,7.0)*0.5;
      } else if (k==1 || k==18) { // sparkle and anamorphic flare
        float s=k==1 ? 1.0 : 0.42;
        f=soft(q.x*q.y,112.0)*soft(r,2.4)*s + soft(y,42.0)*(1.0-q.x);
        f+=exp2(-20.0*r*r)*0.81;
        white=exp2(-80.0*r*r)+soft(q.x*q.y,250.0)*soft(r,4.0);
      } else if (k==2 || k==20) { // shards or a pulsed energy column
        f=soft(x,k==2 ? 3.0 : 6.0);
        white=soft(x,27.0);
        if(k==2) { f*=1.0-q.y*q.y; white*=1.0-q.y; }
        else f+=0.21*noise2(vec2(x*19.0,y*2.0-t*6.0))*soft(x,2.5);
      } else if (k==3) {
        f=ring(r,0.76,0.008)+soft(r-0.74,16.0)*0.42;
      } else if (k==4) { // turbulent flame tongues, anchored at the foot
        float h=y*0.5+0.5;
        float foot=smoothstep(0.01,0.22,h-0.18*x*x);
        vec2 st=coord*vec2(3.2,1.8)-vec2(0,t*2.7);
        float n=clouds(st);
        float swirl=clouds(st*1.83+n*2.3+vec2(t*0.28,0));
        float d=0.46-abs(x+(n-0.49)*h*0.94)-h*0.65+(swirl-0.38)*0.69;
        float heat=smoothstep(-0.17,0.43,d)*foot;
        heat*=0.69+0.37*swirl+0.18*n;
        f=heat*1.23+soft(d,12.0)*0.16*foot;
        col=mix(col*col,col,heat);
        white=smoothstep(0.56,0.98,heat)*0.73;
        occ=heat*0.64;
      } else if (k==5) { // stepped discharge and branching leaders
        float tick=floor(t*12.0);
        float jag=(clouds(vec2(y*7.0,tick))-0.5)*0.81+
                  (noise2(vec2(y*74.0,tick))-0.5)*0.091;
        float d=x-jag*(1.0-y*y);
        float fork=d+sign(y+0.28)*(0.17+0.5*q.y)-0.22*noise2(coord*5.0+tick);
        f=0.75*soft(d,11.0)+soft(d,66.0)+0.74*soft(fork,63.0);
        white=soft(d,95.0)*1.6;
      } else if (k==6) { // engraved seal: counter-rotating bands, stars, rune cells
        float b=a+t*0.76, h=sector(b,32.0);
        vec2 cell=r*polar(h)-vec2(0.782,0);
        float rune=abs(cell.x)+abs(cell.y)*1.3;
        float tri=r*cos(sector(a,3.0));
        float rev=r*cos(sector(a+3.14159265,3.0));
        f=ring(r,0.89,0.008)+ring(r,0.863,0.002)+ring(r,0.692,0.005);
        f+=edge(rune-0.046,0.006)+edge(cell.y,0.005)*edge(cell.x,0.062);
        f+=edge(min(tri,rev)-0.312,0.006)*step(r,0.65);
        f+=ring(r,0.27,0.005)+ring(r,0.63,0.005);
        f+=edge(sector(a-t*0.23,80.0),0.008)*edge(r-0.927,0.019);
        white=soft(r-0.89,47.0)*0.23;
      } else if (k==7) {
        f=0.7*ring(r,0.8,0.018)+0.45*soft(r-0.75,9.0);
        white=soft(length(coord-vec2(-0.41,0.49)),8.0);
        col=mix(col,col.brg,smoothstep(-0.5,0.5,y)*0.55);
      } else if (k==8 || k==19) {
        vec2 st=2.9*coord+vec2(0,-t*0.51);
        float n=clouds(st);
        float d=clouds(st*1.74+vec2(n*3.0,t*0.15));
        f=smoothstep(0.12,0.86,d+0.37*n-0.57*r);
        if(k==8) { occ=f*0.84; f*=0.74+n*0.48; }
        else { col=mix(col,col.bgr,d); white=f*f*0.65; }
      } else if (k==9 || k==26) { // portal and spiral disc
        float twist=a+2.7*log(max(r,0.03))-t*1.57;
        float n=clouds(polar(twist)*vec2(2.8,2.6)+r*4.5+t*0.42);
        if(k==9) {
          float d=r-0.724+(n-0.5)*0.17;
          f=ring(d,0.0,0.012)*0.83+soft(d,15.0)*(0.45+1.27*n);
          white=soft(d,64.0);
          occ=1.0-smoothstep(0.68,0.76,r);
        } else {
          f=(0.45+0.35*sin(twist*3.0)+0.18*sin(twist*7.0))*n*1.88;
          f*=smoothstep(0.0,0.071,r);
          f*=1.0-smoothstep(0.53,1.0,r);
          white=f*f*0.36;
        }
      } else if(k==10) {
        float colX=x+0.17*y;
        float base=0.38*sin(colX*4.5+t*0.7)+0.19*sin(x*8.0-t)-0.18;
        float h=y-base;
        f=soft(h,h<0.0 ? 17.0 : 3.0)*(0.35+noise2(vec2(38.0*colX+t,0.6*t)));
        col=mix(col,col.brg,smoothstep(-0.08,0.71,h));
      } else if(k==11) {
        float u=fract(4.0*r-t*1.39);
        f=(soft(u-0.23,12.0)+0.37*soft(u-0.36,9.0))*(1.0-r);
      } else if(k==12) {
        float ray=noise2(polar(a+t*0.14)*42.0);
        f=pow(ray,3.0)*max(0.0,1.0-r)*3.2+soft(r,4.0);
      } else if(k==13) {
        vec2 net=abs(fract(coord*8.0)-0.5);
        f=0.68*edge(min(net.x,net.y),0.031)+0.18;
        f+=soft(y-fract(t*0.6)*2.0+1.0,8.0);
        f*=0.76+0.22*sin(y*143.0+t*9.0);
      } else if(k==14) {
        float n=clouds(vec2(4.0*x+t*4.0,y*7.0));
        f=soft(y+(n-0.5)*(1.0-x),5.0)*(x+1.0);
        white=f*f*0.3;
      } else if(k==15) {
        vec2 arm=r*polar(sector(a,6.0));
        float twigs=abs(fract((arm.x-abs(arm.y))*4.1)-0.5);
        f=(edge(arm.y,0.033)+edge(twigs,0.085)*edge(arm.y,0.2))*step(r,0.91);
      } else if(k==16) {
        f=edge(x,0.54)*edge(y,0.81);
        occ=f;
      } else if(k==17) {
        float grid=hexDist(coord*vec2(11.0,6.35));
        f=0.05+rim*0.89+edge(grid-0.47,0.018)*(0.21+rim);
        f+=0.29*soft(y-sin(t*1.65),15.0);
        border=1.0;
      } else if(k==21) {
        float s=smoothstep(0.14,0.93,0.5+0.5*cos(a-1.0));
        float d=r-0.76;
        f=soft(d,20.0)*s+edge(d,s*0.062)*s;
        white=soft(d,64.0)*s;
      } else if(k==22 || k==23) {
        float n=clouds(coord*3.1+vec2(sin(t),t*0.46));
        float v=clouds(coord*6.0+n*4.4-t*0.39);
        if(k==23) {
          f=0.06+smoothstep(0.53,0.77,v)*2.0;
          occ=1.0;
        } else {
          float flow=abs(sin(v*10.0+n*5.0+t));
          col=mix(col,col.gbr,flow*0.67);
          f=0.26+soft(flow,5.0)+max(0.0,rim);
          white=soft(flow,16.0)*0.54;
        }
        if(rim>=0.0) border=1.0;
        else border=1.0-smoothstep(0.52,0.99,r);
      } else if(k==24) {
        float d=length(vec2(x,y-0.77*sqrt(q.x)+0.23))-0.58;
        f=0.68*edge(max(0.0,d),0.019)+0.43*soft(d,14.0);
        white=0.33*soft(length(coord-vec2(-0.3,0.38)),9.0);
      } else if(k==25) {
        float d=max(q.x*0.88+q.y*0.49,q.y*0.85);
        f=step(d,0.78)*(0.48+0.27*sign(x)+0.18*sign(y-x))+edge(d-0.78,0.024);
        occ=step(d,0.78)*0.8;
      } else if(k==27) {
        float d=max(min(q.x,q.y)-0.21,max(q.x,q.y)-0.67);
        f=edge(max(d,0.0),0.01)+0.4*soft(d,8.0);
      }
      // Round off the outer falloff of glows and rays even under HDR bloom.
      if(k==0 || k==1 || k==12 || k==18) border=1.0-smoothstep(0.73,1.0,r);
      float power=pigment.a*border;
      vec3 radiance=(col*max(f,0.0)+white)*power;
      #ifdef WORLD_EFFECT
        // Convert the palette from display RGB without blowing out bright
        // details in worlds which enable bloom.
        radiance=(col*col*max(f,0.0)+white)*power;
        radiance=min(radiance*1.24,vec3(2.7));
      #endif
      gl_FragColor=vec4(radiance,clamp(occ*power,0.0,1.0));
    }
  `;

  // Canvas2D fallback draws the same Wasm trajectories with vector motifs.
  R.canvasEffect = function (ctx, k, t, rgb) {
    const color = '#' + (0x1000000 | rgb).toString(16).slice(1);
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = 0.035;
    const ring = r => {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 2 * Math.PI);
      ctx.stroke();
    };
    const glow = () => {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, color);
      g.addColorStop(0.45, color + '66');
      g.addColorStop(1, color + '00');
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
    };
    if (k === 3 || k === 6 || k === 7 || k === 9 || k === 11 || k === 26) {
      ring(0.77);
      if (k === 7) {
        ctx.translate(-0.4, -0.5);
        ring(0.1);
      } else if (k !== 3) {
        ring(0.68);
        if (k === 6) {
          ctx.beginPath();
          for (let i = 0; i <= 12; i++) {
            const r = i % 2 ? 0.32 : 0.63;
            ctx.lineTo(r * Math.cos(i * Math.PI / 6), r * Math.sin(i * Math.PI / 6));
          }
          ctx.stroke();
          for (let i = 0; i < 32; i++) {
            ctx.rotate(Math.PI / 16);
            ctx.fillRect(0.79, 0, 0.09, 0.026);
          }
        } else {
          ctx.rotate(t * 3);
          for (let i = 0; i < 5; i++) {
            ctx.beginPath();
            ctx.arc(0, 0, 0.64 - i * 0.11, i, i + 2.8);
            ctx.stroke();
          }
        }
      }
    } else if (k === 5 || k === 10) {
      ctx.beginPath();
      for (let i = 0; i <= 32; i++) {
        const d = i / 16 - 1;
        if (k === 5) ctx.lineTo(0.22 * Math.sin(i * 35 + Math.floor(t * 12)) * (1 - d * d), d);
        else ctx.lineTo(d, 0.26 * Math.sin(4 * d + t));
      }
      ctx.stroke();
    } else if (k === 4) {
      for (let i = 0; i < 7; i++) {
        ctx.save();
        ctx.translate(0.12 * (i - 3), 0.06 + 0.21 * Math.sin(t * 7 + i));
        ctx.scale(0.26, 0.75 - 0.1 * Math.abs(i - 3));
        glow();
        ctx.restore();
      }
    } else if (k === 1 || k === 15 || k === 18 || k === 12) {
      const rays = k === 15 ? 6 : k === 12 ? 24 : 4;
      for (let i = 0; i < rays; i++) {
        ctx.rotate(Math.PI * 2 / rays);
        ctx.beginPath();
        ctx.moveTo(-0.11, 0);
        ctx.lineTo(0, 1);
        ctx.lineTo(0.11, 0);
        ctx.fill();
      }
      glow();
    } else if (k === 21) {
      ctx.beginPath();
      ctx.lineWidth = 0.12;
      ctx.arc(0, 0, 0.78, 0, 4.1);
      ctx.stroke();
    } else if (k === 27) {
      ctx.fillRect(-0.7, -0.21, 1.4, 0.42);
      ctx.fillRect(-0.21, -0.7, 0.42, 1.4);
    } else if (k === 24) {
      ctx.beginPath();
      ctx.moveTo(0, 0.84);
      ctx.bezierCurveTo(-1.83, -0.42, -0.51, -1, 0, -0.45);
      ctx.bezierCurveTo(0.51, -1, 1.83, -0.42, 0, 0.84);
      ctx.fill();
    } else if (k === 13) {
      for (let i = -10; i <= 10; i++) ctx.fillRect(-0.9, i / 12, 1.8, 0.02);
    } else if (k === 16) ctx.fillRect(-0.5, -0.8, 1, 1.6);
    else glow();
  };

  // Three vec4 attributes and a clock, shared by WebGL2 and Three.
  function append(batch, plane, kind, x, y, z, w, h, angle, t, rgb, alpha) {
    const data = batch.data;
    let j = batch.count++ * STRIDE;
    data[j++] = x;
    data[j++] = y;
    data[j++] = z;
    data[j++] = plane;
    data[j++] = w;
    data[j++] = h;
    data[j++] = angle * Math.PI / 180;
    data[j++] = kind;
    data[j++] = (rgb >> 16 & 255) / 255;
    data[j++] = (rgb >> 8 & 255) / 255;
    data[j++] = (rgb & 255) / 255;
    data[j++] = alpha;
    data[j] = t;
  }

  const screenVertex = `#version 300 es
    precision highp float;
    layout(location=0) in vec4 center;
    layout(location=1) in vec4 pose;
    layout(location=2) in vec4 ink;
    layout(location=3) in float clockTime;
    uniform vec2 screenSize;
    uniform vec3 axisX, axisY;
    #define varying out
    ` + varyings + `
    void main() {
      coord=vec2((gl_VertexID & 1)*2-1, (gl_VertexID >> 1)*2-1);
      float c=cos(pose.z), s=sin(pose.z);
      vec2 local=mat2(c,s,s,-c)*(coord*pose.xy*0.5);
      vec3 p=vec3(center.xy+local,1);
      vec2 pixel=vec2(dot(axisX,p),dot(axisY,p));
      gl_Position=vec4((2.0*pixel/screenSize-1.0)*vec2(1,-1),0,1);
      pigment=ink;
      shape=pose.w;
      age=clockTime;
      rim=-1.0;
    }
  `;
  const screenFragment = `#version 300 es
    precision highp float;
    out vec4 outputLight;
    #define varying in
    #define gl_FragColor outputLight
  ` + fragment;

  // One bounded instance stream per WebGL device. Ordinary draws, a camera
  // change or a full stream delimit a batch. No readback between layers.
  R.createEffectBatch = function (gl, shader) {
    const program = gl.createProgram();
    const vs = shader(gl.VERTEX_SHADER, screenVertex);
    const fs = shader(gl.FRAGMENT_SHADER, screenFragment);
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('WasBas effects: ' + gl.getProgramInfoLog(program));
    const size = gl.getUniformLocation(program, 'screenSize');
    const axisX = gl.getUniformLocation(program, 'axisX');
    const axisY = gl.getUniformLocation(program, 'axisY');
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i === 3 ? 1 : 4, gl.FLOAT, false, STRIDE * 4, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    const capacity = 2048;
    return {
      data: new Float32Array(STRIDE * capacity), count: 0, capacity,
      add(kind, x, y, w, h, angle, t, rgb, alpha) {
        append(this, 0, kind, x, y, 0, w, h, angle, t, rgb, alpha);
      },
      draw(w, h, m) {
        gl.useProgram(program);
        gl.uniform2f(size, w, h);
        gl.uniform3f(axisX, m[0], m[2], m[4]);
        gl.uniform3f(axisY, m[1], m[3], m[5]);
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.STREAM_DRAW, 0, this.count * STRIDE);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
        this.count = 0;
      },
    };
  };

  const worldVertex = varyings + `
    attribute vec4 originFx, pose, ink;
    attribute float clockTime;
    void main() {
      vec4 mv=viewMatrix*vec4(originFx.xyz,1);
      coord=uv*2.0-1.0;
      float c=cos(pose.z), s=sin(pose.z);
      vec3 p=position*vec3(pose.xy,pose.x);
      mat2 turn=mat2(c,-s,s,c);
      rim=-1.0;
      if(originFx.w<1.5) {
        mv.xy+=turn*p.xy;
      } else {
        if(originFx.w<2.5) p=vec3(p.x,0,-p.y);
        p.xz=turn*p.xz;
        mv.xyz+=mat3(viewMatrix)*p;
        if(originFx.w>3.5) {
          vec3 n=normalize(mat3(viewMatrix)*p);
          rim=pow(max(0.0,1.0-abs(dot(n,normalize(-mv.xyz)))),2.1);
        }
      }
      gl_Position=projectionMatrix*mv;
      pigment=ink;
      age=clockTime;
      shape=pose.w;
    }`;

  function worldBatch(T, shell) {
    const base = shell ? new T.SphereGeometry(0.5, 40, 24) : new T.PlaneGeometry(1, 1);
    const geom = new T.InstancedBufferGeometry();
    geom.index = base.index;
    geom.setAttribute('position', base.attributes.position);
    geom.setAttribute('uv', base.attributes.uv);
    const data = new Float32Array(STRIDE * LIMIT);
    const buf = new T.InstancedInterleavedBuffer(data, STRIDE);
    buf.setUsage(T.DynamicDrawUsage);
    ['originFx', 'pose', 'ink', 'clockTime'].forEach((name, i) => {
      geom.setAttribute(name, new T.InterleavedBufferAttribute(buf, i === 3 ? 1 : 4, i * 4));
    });
    const material = new T.ShaderMaterial({
      defines: { WORLD_EFFECT: 1 }, transparent: true, depthTest: true, depthWrite: false,
      side: shell ? T.FrontSide : T.DoubleSide, forceSinglePass: true,
      blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: worldVertex, fragmentShader: fragment,
    });
    const mesh = new T.Mesh(geom, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    return {
      data, count: 0,
      mount(scene) {
        if (!this.count) return;
        geom.instanceCount = this.count;
        buf.clearUpdateRanges();
        buf.addUpdateRange(0, this.count * STRIDE);
        buf.needsUpdate = true;
        scene.add(mesh);
      },
      clear() {
        mesh.removeFromParent();
        this.count = 0;
      },
      dispose() {
        this.clear();
        geom.dispose();
        material.dispose();
      },
    };
  }

  R.modules.effects = function (host, opts) {
    const dev = opts.gfxDevice;
    const batches = [];
    let queued = 0;
    host.imports.wb_fx = {};
    host.effects = {
      mount(scene) {
        for (const batch of batches) if (batch) batch.mount(scene);
      },
      clear() {
        for (const batch of batches) if (batch) batch.clear();
        queued = 0;
      },
      dispose() {
        for (const batch of batches) if (batch) batch.dispose();
        batches.length = queued = 0;
      },
    };
    const def = (name, sig, fn) => R.defineImport(host, 'wb_fx', name, sig, fn);
    def('stamp', 'iidddddddid', function (plane, kind, x, y, z, w, h, angle, t, rgb, alpha) {
      if (plane === 0) {
        host.gfx.open = true;
        if (dev && host.gfx.alpha > 0) dev.effect(kind, x, y, w, h, angle, t, rgb, alpha * host.gfx.alpha);
      } else {
        if (queued >= LIMIT) return 7;
        if (dev && !dev.context) return 73;
        queued++;
        if (dev && !host.g3dModel && host.g3dScene) {
          const index = plane === 4 ? 1 : 0;
          const g = host.g3dScene();
          g.effects = host.effects;
          const batch = batches[index] || (batches[index] = worldBatch(g.three, index === 1));
          append(batch, plane, kind, x, y, z, w, h, angle, t, rgb, alpha);
        }
      }
      return 0;
    });
  };
})();
