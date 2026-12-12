// Browser speech is separate from Web Audio. Never hand program text to a
// remote voice and never keep adding utterances to the browser's global queue.
(function (R) {
  'use strict';
  R.modules.speech = function (host, opts) {
    host.imports.wb_speech = {};
    const def = (name, sig, fn) => R.defineImport(host, 'wb_speech', name, sig, fn);
    const api = opts.audioDevice && globalThis.speechSynthesis;
    const queue = [];
    let current, wait, listening = false;
    function voices() {
      if (!api) return [];
      try { return api.getVoices().filter(v => v.localService); }
      catch { return []; }
    }
    function stopWaiting() {
      if (!listening) return;
      clearTimeout(wait);
      api.removeEventListener('voiceschanged', pump);
      listening = false;
    }
    function pump() {
      if (!queue.length || current) return;
      const list = voices();
      if (!list.length) {
        if (!listening) {
          listening = true;
          api.addEventListener('voiceschanged', pump);
          wait = setTimeout(stop, 2500);
        }
        return;
      }
      stopWaiting();
      const { text, voice, rate, pitch, volume } = queue.shift();
      const lang = voice.toLowerCase().replaceAll('_', '-');
      const preferred = list.find(v => v.name.toLowerCase() === voice.toLowerCase()) ||
        list.find(v => v.lang.toLowerCase() === lang) ||
        list.find(v => v.lang.toLowerCase().split('-')[0] === lang.split('-')[0]) ||
        list.find(v => v.default) || list[0];
      const line = new SpeechSynthesisUtterance(text);
      line.voice = preferred;
      line.lang = preferred.lang;
      line.rate = rate;
      line.pitch = pitch;
      line.volume = volume;
      current = line;
      line.onend = line.onerror = function () {
        if (current !== line) return;
        current = null;
        pump();
      };
      try { api.speak(line); } catch { line.onerror(); }
    }
    function stop() {
      stopWaiting();
      queue.length = 0;
      if (!current) return;
      current = null;
      api.cancel();
    }
    function dispose() {
      stop();
      globalThis.removeEventListener?.('pagehide', stop);
    }
    if (api) {
      opts.audioDevice.session({ dispose });
      globalThis.addEventListener?.('pagehide', stop);
    }
    def('speak', 'ssddd', (text, voice, rate, pitch, volume) => {
      if (text.length > 2048 || voice.length > 128 || !(rate >= 0.1 && rate <= 10 &&
          pitch >= 0 && pitch <= 2 && volume >= 0 && volume <= 1)) return 5;
      if (api && text.trim() && queue.length < 16) {
        queue.push({ text, voice, rate, pitch, volume });
        pump();
      }
      return 0;
    });
    def('speaking', '', () => current || queue.length ? -1 : 0);
    def('stop_speech', '', stop);
    def('speech_voice', 'i', index => host.writeStr(voices()[index]?.name || ''));
  };
})(globalThis.WasBasRuntime);
