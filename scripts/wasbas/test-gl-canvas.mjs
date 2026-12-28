// fakeGLCanvas returns a canvas of a tiny fake document, the drawArrays calls of its WebGL2 context, each with the
// texture bound at that time, every other call as {name, args, ret} (calls) and the context itself (gl). The context
// answers every GL constant with a number of its own, every create* and get* call with a fresh object (getParameter
// with 4), the status queries with success and any other call with nothing.
// With webgl2 false, getContext('webgl2') gives null; getContext('2d') always gives an empty object.
export function fakeGLCanvas(webgl2) {
  const draws = [];
  const calls = [];
  const consts = new Map();
  let bound = null;
  const own = {
    bindTexture(target, texture) {
      bound = texture;
    },
    drawArrays(mode, first, count) {
      draws.push({ texture: bound, count });
    },
    getParameter: () => 4,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
  };
  const gl = new Proxy(own, {
    get(target, name) {
      if (typeof name !== 'string' || name in target) return target[name];
      if (/^[A-Z0-9_]+$/.test(name)) {
        if (!consts.has(name)) consts.set(name, consts.size + 1);
        return consts.get(name);
      }
      const made = /^(create|get)/.test(name);
      return (...args) => {
        const ret = made ? { name } : undefined;
        calls.push({ name, args, ret });
        return ret;
      };
    },
  });
  const canvas = {
    ownerDocument: { createElement: () => fakeGLCanvas(false).canvas },
    parentNode: {},
    attributes: [{ name: 'class', value: 'wb-canvas' }],
    attrs: {},
    asked: [],
    replacedBy: null,
    width: 300,
    height: 150,
    setAttribute(name, value) {
      canvas.attrs[name] = value;
    },
    replaceWith(other) {
      canvas.replacedBy = other;
    },
    addEventListener() {},
    getContext(type) {
      canvas.asked.push(type);
      if (type === '2d') return {};
      return type === 'webgl2' && webgl2 ? gl : null;
    },
  };
  return { canvas, draws, calls, gl };
}
