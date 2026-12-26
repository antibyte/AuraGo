package codegen

import (
	"encoding/json"
	"sort"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// DebugMap is the debug map v1 (Part 0 section 7).
type DebugMap struct {
	Version int         `json:"version"`
	Profile string      `json:"profile"`
	Files   []string    `json:"files"`
	Stmts   [][5]int    `json:"stmts"`
	Funcs   []DebugFunc `json:"funcs"`
	Offsets [][3]int    `json:"offsets"`
}

// DebugFunc names one defined wasm function; Range is null for rtlib, generated and runtime code.
type DebugFunc struct {
	Name  string  `json:"name"`
	Index int     `json:"index"`
	Range *[5]int `json:"range"`
}

// JSON returns the compact encoding with the fields in declaration order.
func (d *DebugMap) JSON() ([]byte, error) {
	d.normalize()
	return json.Marshal(d)
}

// normalize replaces nil arrays with empty ones so that JSON never shows null arrays.
func (d *DebugMap) normalize() {
	if d.Files == nil {
		d.Files = []string{}
	}
	if d.Stmts == nil {
		d.Stmts = [][5]int{}
	}
	if d.Funcs == nil {
		d.Funcs = []DebugFunc{}
	}
	if d.Offsets == nil {
		d.Offsets = [][3]int{}
	}
}

// debugMap builds the map from the encoded layout and the per-function statement marks.
func (g *gen) debugMap(lay wasm.Layout, marks [][][2]int) *DebugMap {
	m := g.m
	d := &DebugMap{Version: 1, Profile: g.o.Profile.String(), Files: append([]string{}, m.Files...)}
	for _, s := range m.Stmts {
		d.Stmts = append(d.Stmts, [5]int{s.File, s.Line, s.Col, s.EndLine, s.EndCol})
	}
	for i, f := range m.Funcs {
		df := DebugFunc{Name: f.Name, Index: int(g.funcBase) + i}
		if f.Src != nil && (f.Kind == ir.FuncUser || f.Kind == ir.FuncMain) {
			r := [5]int{f.Src.File, f.Src.Line, f.Src.Col, f.Src.EndLine, f.Src.EndCol}
			df.Range = &r
		}
		d.Funcs = append(d.Funcs, df)
		if i < len(marks) {
			for _, mk := range marks[i] {
				d.Offsets = append(d.Offsets, [3]int{df.Index, lay.CodeBodyStart[i] + mk[0], mk[1]})
			}
		}
	}
	for k := 0; k < rtCount; k++ {
		d.Funcs = append(d.Funcs, DebugFunc{Name: rtNames[k], Index: int(g.rtIndex(k))})
	}
	sort.SliceStable(d.Offsets, func(i, j int) bool {
		a, b := d.Offsets[i], d.Offsets[j]
		if a[0] != b[0] {
			return a[0] < b[0]
		}
		return a[1] < b[1]
	})
	d.normalize()
	return d
}

// names builds the name section content.
func (g *gen) names() *wasm.Names {
	n := &wasm.Names{Module: g.m.Name}
	for _, ii := range g.imports {
		n.Funcs = append(n.Funcs, wasm.NameAssoc{Index: ii.index, Name: ii.name})
	}
	for i, f := range g.m.Funcs {
		n.Funcs = append(n.Funcs, wasm.NameAssoc{Index: g.funcBase + uint32(i), Name: f.Name})
	}
	for k := 0; k < rtCount; k++ {
		n.Funcs = append(n.Funcs, wasm.NameAssoc{Index: g.rtIndex(k), Name: rtNames[k]})
	}
	for _, h := range g.m.Types {
		n.Types = append(n.Types, wasm.NameAssoc{Index: g.typeIdx[h], Name: h.Name})
	}
	if g.synthStr {
		n.Types = append(n.Types, wasm.NameAssoc{Index: g.strIdx, Name: "str"})
	}
	if g.synthFrame {
		n.Types = append(n.Types, wasm.NameAssoc{Index: g.frameIdx, Name: "frame"})
	}
	n.Types = append(n.Types, wasm.NameAssoc{Index: g.stackIdx, Name: "wb_stack"})
	for i, gl := range g.m.Globals {
		n.Globals = append(n.Globals, wasm.NameAssoc{Index: uint32(i), Name: gl.Name})
	}
	n.Globals = append(n.Globals,
		wasm.NameAssoc{Index: g.gMode, Name: "wb_mode"},
		wasm.NameAssoc{Index: g.gFuel, Name: "wb_fuel"},
		wasm.NameAssoc{Index: g.gSp, Name: "wb_sp"},
		wasm.NameAssoc{Index: g.gStack, Name: "wb_stack"},
	)
	return n
}

// modules lists the JS host modules in a fixed order (P3 Part 0 section 4.4):
// "core" always, then "console", "gfx2d", "input", "audio", "qb-screen",
// the on-demand audio families, storage, graphics, physics and effects.
func (g *gen) modules() []string {
	used := map[string]bool{}
	for _, ii := range g.imports {
		if imp, ok := host.Lookup(ii.name); ok {
			used[imp.JSFile] = true
		}
	}
	out := []string{"core"}
	for _, m := range []string{"console", "gfx2d", "input", "audio", "synth", "midi", "mod", "bfxr", "speech", "qb-screen", "storage", "gfx3d", "physics", "effects"} {
		if used[m+".js"] {
			out = append(out, m)
		}
	}
	return out
}
