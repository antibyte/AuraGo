package storymaker

import (
	"fmt"
	"strings"
)

// freeAPICardText is the code API in short, for the context of a free fill. It must stay within 2400 bytes with the two lines
// FreeAPICard adds; the code reference holds the long form.
const freeAPICardText = `API card; more: storymaker_catalog reference topic code.
export default function scene(api) { ... } builds once; each frame is a pure function of t.
timing = {start, dur, ease}; ease: linear, ease-in, ease-out, ease-in-out, back-out. api.cue(n): second of narration marker {n}.
api.duration(seconds)
api.safe() = {x, y, w, h}: 1920x1080 design-pixel drawing area above the captions.
api.text(text, 'title'|'label', {at}) and api.shape('rect'|'circle'|'line', {at, w, h, fill, stroke}) return handles; w, h in pixels.
handle.moveTo(at, timing), fadeIn/fadeOut(timing), scaleTo(scale, timing), rotateTo(degrees, timing)
api.tween(handle, {opacity, x, y, scale, rotation, width, height}, timing)
api.camera.zoom(factor, timing), pan(at, timing), shake(amount, timing)
api.random('seed') returns a seeded random function; use it while building.
api.onFrame(function (t, g) { ... }): g is NOT a canvas context (no fillStyle, fillRect, beginPath, arc, globalAlpha). Only g.save, restore, translate, rotate, scale, alpha(a), fill(color), stroke(color, width), rect/strokeRect(x, y, w, h), circle(x, y, r), line(x1, y1, x2, y2), path(svgPath, 'fill'|'stroke'|'both'), text(text, x, y, {size, weight, align, color}).
at is left, center, right or {x, y} in percent of the frame, not api.safe(); blocks also take full, top, board.
Blocks return a handle plus highlight(nodeId, timing). Options {at, entry, start, dur}; entry: draw, pop, fade, none.
api.icon(id, {style, label}): style: line, badge, card; find ids with storymaker_catalog operation search, kind icon, one English word.
api.diagram({layout, nodes, flow}, {reveals}): layout flow (2-5 nodes), cycle (3-6), hub (centre+2-6), stack (2-5), compare (2); node {id, label, icon, points (compare, max 3)}; flow: true animates arrows.
api.chart({type, labels, values, unit, title}): type bar (max 8), line (2-24), pie (2-6), counter (1 value).
api.headline('One *marked* word') and api.list(['line', ...]), max 4 lines; reveals: one start second per node or line, e.g. api.cue(2).
Colours are strings: '$bg', '$bg2', '$fg', '$accent', '$accent2', '$text', '$outline' or '#rrggbb', e.g. g.fill('$accent').
Never: api.add, Math.random, Date, timers, imports, DOM, per-frame state.`

// FreeAPICard is the card of a free fill packet: freeAPICardText, a palette line and a safe_box line, joined by "\n". The
// palette line names the tokens of the film's palette in catalog order and is left out when there are none.
func FreeAPICard(tokens map[string]string, box SafeBox) string {
	lines := []string{freeAPICardText}
	var parts []string
	for _, name := range paletteTokenNames {
		if hex := tokens[name]; hex != "" {
			parts = append(parts, "$"+name+" "+hex)
		}
	}
	if len(parts) > 0 {
		lines = append(lines, "Palette of this film: "+strings.Join(parts, ", "))
	}
	lines = append(lines, fmt.Sprintf("safe_box: x %d, y %d, w %d, h %d", box.X, box.Y, box.W, box.H))
	return strings.Join(lines, "\n")
}
