// Sound events of the ThreeDee scene: scene:<name> with a stereo position from the screen position of the
// effect. emit(type, detail) is supplied by the caller; toScreen returns { x, y, visible } in -1..1.

const NAMES = ['laser', 'plasma', 'rocket', 'beam', 'hit', 'shield', 'dash', 'blink', 'mine', 'fire', 'nova',
    'emp', 'servo', 'splash', 'cheer', 'laugh', 'sad'];
const MIN_GAP = 0.09;       // seconds between two sounds of one kind

export function createSceneEvents(emit, toScreen) {
    const last = {};
    for (const name of NAMES) last[name] = -Infinity;
    let disposed = false;

    // Returns true when the event went out. Only what is really seen makes a sound.
    function play(name, position) {
        if (disposed || !(name in last)) return false;
        let pan = 0;
        if (position && toScreen) {
            const screen = toScreen(position);
            if (!screen.visible) return false;
            pan = Math.max(-1, Math.min(1, screen.x));
        }
        const now = performance.now() / 1000;
        if (now - last[name] < MIN_GAP) return false;
        last[name] = now;
        emit('scene:' + name, { pan });
        return true;
    }

    return {
        play,
        dispose() { disposed = true; }
    };
}
