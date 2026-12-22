/* StarTrader music-recorded: recorded music with crossfades; the synthesised music stays as the second choice. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    // ST.musicRecorded = { create(o) } with the options and the interface of ST.music.create (setSituation, setVolume, setMuted, suspend,
    // resume, unlock, state, dispose), the option mode() -> 'recorded' | 'synth' and the function setMode(value).
    void ST;
}(typeof window !== 'undefined' ? window : globalThis));
