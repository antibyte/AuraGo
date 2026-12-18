// Module wb_par: the host rows of WasBas threads, channels and Parallel For (rows 307-314).
// Base mode: no worker exists, spawn reports 0 and wait only suspends. The messages are opaque String blobs, so they
// never enter the command log (core.js excludes wb_par from it). No DOM access.
(function (R) {
  'use strict';
  R.modules.par = function (host, opts) {
    host.imports.wb_par = {};
    const def = (name, sig, fn) => R.defineImport(host, 'wb_par', name, sig, fn);
    host.wasmModule = opts.wasmModule || null;
    host.parStat = { running: 0, total: 0 };
    // wait suspends the program; the base host has nobody to wake it, so the scheduler simply resumes it.
    host.performers.par = function () {};
    const cores = () => {
      if (typeof process !== 'undefined' && process.versions && process.versions.node) return 4;
      const n = typeof navigator !== 'undefined' && navigator ? navigator.hardwareConcurrency : 0;
      return n > 0 ? n | 0 : 4;
    };
    def('cores', '', cores);
    def('spawn', '', () => 0);
    def('post', 'is', () => {});
    def('recv', '', () => host.writeStr(''));
    def('from', '', () => 0);
    def('wait', 'i', block => {
      host.pending = { kind: 'par', block: block | 0 };
      return 1;
    });
    def('kill', 'i', () => {});
    def('stat', 'ii', (running, total) => {
      host.parStat = { running: running | 0, total: total | 0 };
    });
  };
})(globalThis.WasBasRuntime);
