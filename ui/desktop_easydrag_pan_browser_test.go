package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/proto"
)

// Pan beyond the left edge of a wide flow. The changing minimap scale must
// not recreate its nodes and wires or walk the graph on every frame.
func TestDesktopEasyDragPanBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	s := startEasyDragSmoke(t, "/testdata/easydrag-groups-fixture.js")
	p := s.page
	id := p.MustEval(`() => {
		const id = edGroupsFixture.addDraft("Pan", 60), doc = edFixture.flow(id).rec.draft;
		doc.nodes.forEach((n, i) => { n.position.x = (i % 30) * 320; n.position.y = Math.floor(i / 30) * 180; });
		doc.edges = doc.nodes.slice(1).map((n, i) => ({
			id: 'e_' + n.id.slice(2), source: { node: doc.nodes[i].id, port: 'out' }, target: { node: n.id, port: 'in' }
		}));
		return id;
	}`).Str()
	s.s0OpenFlow(id, 60)
	box := p.MustElement(".ed-canvas").MustShape().Box()
	x, y := box.X+100, box.Y+100
	p.Mouse.MustMoveTo(x, y).MustDown(proto.InputMouseButtonMiddle)
	s.wait(`() => !!document.querySelector('.ed-canvas.is-panning')`)
	p.MustEval(`() => {
		const ed = edFixture.editor(), canvas = document.querySelector('.ed-canvas');
		const svg = canvas.querySelector('.ed-minimap svg');
		window.panStart = { view: {...ed.view}, version: ed.model.version, scans: ed.renderStats.allRects,
			scale: Number(svg.dataset.scale), node: svg.querySelector('[data-node-id]'),
			wire: svg.querySelector('line'), label: canvas.querySelector('.ed-zoom-value').firstChild };
	}`)
	for i := 1; i <= 8; i++ {
		p.Mouse.MustMoveTo(x+float64(i)*36, y+float64(i)*12)
	}
	p.Mouse.MustUp(proto.InputMouseButtonMiddle)
	s.wait(`() => {
		const canvas = document.querySelector('.ed-canvas'), v = panStart.view;
		const m = new DOMMatrixReadOnly(getComputedStyle(canvas.querySelector('.ed-world')).transform);
		return !canvas.classList.contains('is-panning') && Math.abs(m.a - v.zoom) < 0.001 &&
			Math.abs(m.e - v.x - 288) < 1 && Math.abs(m.f - v.y - 96) < 1 &&
			Number(canvas.querySelector('.ed-minimap svg').dataset.scale) < panStart.scale;
	}`)
	p.MustEval(`() => {
		const ed = edFixture.editor(), start = panStart, canvas = document.querySelector('.ed-canvas');
		if (!start.node?.isConnected || !start.wire?.isConnected || !start.label?.isConnected)
			throw Error('Panning rebuilt the minimap or zoom label');
		if (ed.renderStats.allRects !== start.scans) throw Error('Panning scanned the graph');
		if (ed.model.version !== start.version || edFixture.state.saves.length) throw Error('Panning edited the draft');
		const grid = canvas.querySelector('.ed-grid').getBoundingClientRect(), box = canvas.getBoundingClientRect();
		if (grid.left > box.left || grid.top > box.top || grid.right < box.right || grid.bottom < box.bottom)
			throw Error('Grid left a gap at the edge of the canvas');
	}`)
	s.failOnPageErrors("pan")
}
