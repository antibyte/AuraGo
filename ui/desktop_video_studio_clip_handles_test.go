package ui

import (
	"os/exec"
	"testing"
)

const videoStudioHandlesPrelude = `
const assert = require('node:assert/strict');
global.window = {addEventListener() {}, VideoStudioParts: {uiLocale: () => 'en-US'}};
for (const name of ['time', 'effects', 'timeline', 'navigation', 'edit', 'preview', 'ruler', 'tracks', 'clip-canvas', 'clip-handles', 'meter'])
    require('./js/desktop/apps/video-studio-' + name + '.js');
const P = window.VideoStudioParts, TL = P.TL, Ruler = window.VideoStudioRuler, T = window.VideoStudioTimeline;
const near = (actual, wanted, slack, text) => assert(Math.abs(actual - wanted) <= slack, (text || '') + ' ' + actual + ' is not ' + wanted);
`

func runVideoStudioHandlesScript(t *testing.T, script string) {
	t.Helper()
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("Node.js required for Video Studio clip handle checks")
	}
	if output, err := exec.Command(node, "-e", videoStudioHandlesPrelude+script).CombinedOutput(); err != nil {
		t.Fatalf("clip handle checks: %v\n%s", err, output)
	}
}

// The volume line and the fade grips write the values that the inspector shows.
func TestVideoStudioClipHandlesVolumeAndFades(t *testing.T) {
	runVideoStudioHandlesScript(t, `
for (const percent of [0, 1, 25, 50, 99, 100, 101, 150, 200]) near(TL.volumeAt(TL.volumePos(percent)), percent, 1e-9, 'place and value agree');
near(TL.volumePos(100), .75, 1e-9, '100 % leaves room above the line');
assert.equal(TL.volumeAt(-1), 0); assert.equal(TL.volumeAt(2), 200, 'the line stays between 0 and 200 %');
assert.equal(TL.volumeFor(TL.volumePos(97)), 100, 'it holds at 100 %');
assert.equal(TL.volumeFor(TL.volumePos(103.5)), 100);
assert.equal(TL.volumeFor(TL.volumePos(95)), 95);
assert.equal(TL.volumeFor(TL.volumePos(97), true), 97, 'Shift sets every percent');
assert(TL.volumeY({volume: 2}, 40) < TL.volumeY({volume: 1}, 40) && TL.volumeY({volume: 0}, 40) === 40, 'louder is higher, silence is the bottom');
assert.equal(TL.volumeY({}, 40), TL.volumeY({volume: 1}, 40), 'no value is 100 %');
assert.equal(TL.decibels(100), '0.0 dB');
assert.equal(TL.decibels(200), '+6.0 dB');
assert.equal(TL.decibels(50), String.fromCharCode(0x2212) + '6.0 dB');
assert(/dB$/.test(TL.decibels(0)) && !/\d/.test(TL.decibels(0)), 'silence has no number');

const clip = {duration: 300, fade_in: 30, fade_out: 60};
assert.equal(TL.fadeLength(clip, 'in', 45.4, 30), 45);
assert.equal(TL.fadeLength(clip, 'in', -10, 30), 0);
assert.equal(TL.fadeLength(clip, 'in', 900, 30), 150, 'at most 5 s');
assert.equal(TL.fadeLength({duration: 300, fade_in: 200, fade_out: 0}, 'in', 900, 30), 200, 'a longer fade keeps its length');
assert.equal(TL.fadeLength({duration: 100, fade_in: 0, fade_out: 60}, 'in', 90, 30), 40, 'the fades never overlap');
assert.equal(TL.fadeLength({duration: 100, fade_in: 80, fade_out: 0}, 'out', 90, 30), 20);
assert.equal(TL.fadeGain(clip, 0), 0); assert.equal(TL.fadeGain(clip, 15), .5); assert.equal(TL.fadeGain(clip, 150), 1); assert.equal(TL.fadeGain(clip, 270), .5);
`)
}

// Zoom slider, the clips in view and the halves of a transition.
func TestVideoStudioClipHandlesZoomAndWindow(t *testing.T) {
	runVideoStudioHandlesScript(t, `
near(Ruler.zoomAt(0), T.MIN_ZOOM, 1e-9); near(Ruler.zoomAt(100), T.MAX_ZOOM, 1e-9);
for (const zoom of [T.MIN_ZOOM, .05, .5, 1, 2.5, T.MAX_ZOOM]) near(Ruler.zoomAt(Ruler.zoomValue(zoom)), zoom, zoom * 1e-9, 'slider and zoom agree');
near(Ruler.zoomAt(60) / Ruler.zoomAt(50), Ruler.zoomAt(30) / Ruler.zoomAt(20), 1e-9, 'equal steps of the slider are equal factors');
assert.equal(Ruler.zoomValue(1e9), 100);

const range = TL.windowOf({scrollLeft: 1234, visible: 800}, 300, 100);
assert.deepEqual([range.from, range.to], [900, 2400], 'the range covers the margin and moves in steps');
const same = TL.windowOf({scrollLeft: 1250, visible: 800}, 300, 100);
assert.deepEqual(same, range, 'a small scroll draws nothing new');

const list = TL.spans([{id: 'b', start: 90, duration: 60}, {id: 'a', start: 0, duration: 110, transition: {type: 'fade', duration: 20}}, {id: 'c', start: 150, duration: 10}]);
assert.deepEqual(list.map(item => [item.clip.id, item.from, item.to]), [['a', 0, 100], ['b', 100, 150], ['c', 150, 160]], 'the cut stands in the middle of the transition');
`)
}

// Six tracks fit without scrolling, sizes and phones keep their heights.
func TestVideoStudioClipHandlesRowHeights(t *testing.T) {
	runVideoStudioHandlesScript(t, `
const kinds = ['overlay', 'video', 'video', 'audio', 'audio', 'audio'], tracks = kinds.map(kind => ({kind})), all = size => kinds.map(() => size);
const sum = list => list.reduce((a, b) => a + b, 0);
for (const room of [181, 190, 206, 230, 300, 400]) {
    const heights = TL.rowHeights(tracks, all('m'), room, false);
    assert(sum(heights) <= room, 'six tracks fit into ' + room + ' px: ' + heights);
    assert(heights[1] >= 36 && heights[3] >= 28, 'rows stay readable');
}
assert.deepEqual(TL.rowHeights(tracks, all('m'), 206, false), [26, 42, 42, 32, 32, 32], 'the heights of the design at 1440 x 776');
assert(sum(TL.rowHeights(tracks, all('m'), 100, false)) > 100, 'below the least height the lanes scroll');
const mixed = TL.rowHeights(tracks, ['m', 'l', 's', 'm', 'm', 'l'], 400, false);
assert.deepEqual([mixed[1], mixed[2], mixed[5]], [96, 30, 88], 'small and large are fixed');
assert(TL.rowHeights(tracks, all('m'), 150, true).every(height => height >= 41), 'a finger hits every row');
`)
}

// The meter: levels from the waveforms, a calm fall, a held peak, and silence stays silent.
func TestVideoStudioClipHandlesMeter(t *testing.T) {
	runVideoStudioHandlesScript(t, `
let state = TL.meterStep({now: 0, hold: 0, held: 0}, 1, 1 / 60);
assert.equal(state.now, 1, 'a louder level shows at once');
for (let i = 0; i < 60; i++) state = TL.meterStep(state, 0, 1 / 60);
near(20 * Math.log10(state.now), -24, .1, 'it falls by 24 dB in a second');
assert.equal(state.hold, 1, 'the peak stays');
for (let i = 0; i < 30; i++) state = TL.meterStep(state, 0, 1 / 60);
assert(state.hold < 1, 'and then goes');
for (let i = 0; i < 400; i++) state = TL.meterStep(state, 0, 1 / 60);
assert.deepEqual([state.now, state.hold], [0, 0], 'silence is silence');
assert.equal(TL.meterMark(3), 1, 'the scale ends 3 dB above full'); assert.equal(TL.meterMark(-99), 0);
let last = 2;
for (const db of [0, -3, -6, -12, -18, -24, -36, -48]) { const at = TL.meterMark(db); assert(at < last, 'the scale goes down at ' + db); last = at; }

const asset = {id: 'a', kind: 'audio', has_audio: true, duration_frames: 300}, peaks = {peaks: new Float32Array(1000).fill(.5), perSecond: 100};
const clip = {id: 'c', asset_id: 'a', start: 30, duration: 60, offset: 0, speed: 1, volume: 1, fade_in: 30, fade_out: 0};
const track = {id: 't', kind: 'audio', clips: [clip]}, project = {fps: 30, assets: [asset], tracks: [track]}, level = (frame, solo) => TL.levelAt(project, frame, 30, () => peaks, solo);
assert.equal(level(10), 0, 'no clip, no level'); assert.equal(level(90), 0);
near(level(75), .5, 1e-6); near(level(45), .25, 1e-6, 'the fade counts');
clip.volume = .5; near(level(75), .25, 1e-6, 'the volume counts'); clip.volume = 1;
assert.equal(level(75, new Set(['other'])), 0, 'another track is solo'); near(level(75, new Set(['t'])), .5, 1e-6);
track.muted = true; assert.equal(level(75), 0); track.muted = false;
clip.disabled = true; assert.equal(level(75), 0); clip.disabled = false;
assert.equal(TL.levelAt(project, 75, 30, () => null), 0, 'no waveform yet');
`)
}
