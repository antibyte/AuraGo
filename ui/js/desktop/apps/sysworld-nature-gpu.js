// GPU time of the frames (EXT_disjoint_timer_query_webgl2), smoothed. Where the extension is missing, ms stays null.
export function createGpuTimer(renderer) {
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const pending = [], free = [];
  let ms = null, active = null, warm = 0;
  return {
    get ms() { return ms; },
    begin() {
      if (!ext || active || pending.length > 3) return;
      active = free.pop() || gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, active);
    },
    end() {
      if (active) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(active); active = null; }
      while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const query = pending.shift();
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
          const value = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
          // the first frames compile and upload; they say nothing about the running picture
          if (++warm > 8) ms = ms === null ? value : ms + (value - ms) * .05;
        }
        free.push(query);
      }
    },
    reset() { ms = null; warm = 0; },
    dispose() {
      if (active) { gl.endQuery(ext.TIME_ELAPSED_EXT); free.push(active); active = null; }
      for (const query of [...pending, ...free]) gl.deleteQuery(query);
      pending.length = free.length = 0;
    },
  };
}
