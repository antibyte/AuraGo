package codegen

import (
	"fmt"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// importInfo is one emitted wasm import and its value lowering (Part 0 section 5.2).
type importInfo struct {
	name      string
	module    string
	field     string
	strParams []bool
	strResult bool
	suspends  bool
	noReturn  bool
	params    []wasm.ValType
	results   []wasm.ValType
	index     uint32
}

// planImports selects the referenced imports (in m.Hosts order) plus wb.rt_error.
func (g *gen) planImports() error {
	used := make([]bool, len(g.m.Hosts))
	for _, f := range g.m.Funcs {
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op != ir.OpCallHost {
					continue
				}
				if v.AuxInt < 0 || int(v.AuxInt) >= len(g.m.Hosts) {
					return fmt.Errorf("%s: call.host index %d out of range", f.Name, v.AuxInt)
				}
				used[v.AuxInt] = true
			}
		}
	}
	g.hostImp = map[int]*importInfo{}
	haveErr := false
	for i, h := range g.m.Hosts {
		isErr := h.FullName() == "wb.rt_error"
		if !used[i] && !isErr {
			continue
		}
		ii, err := g.lowerImport(h)
		if err != nil {
			return err
		}
		ii.index = uint32(len(g.imports))
		g.imports = append(g.imports, ii)
		g.hostImp[i] = ii
		if isErr {
			haveErr = true
			g.rtError = ii.index
		}
	}
	if !haveErr {
		ii := &importInfo{name: "wb.rt_error", module: "wb", field: "rt_error", noReturn: true, strParams: []bool{false, false}}
		ii.params = []wasm.ValType{wasm.I32, wasm.I32}
		ii.index = uint32(len(g.imports))
		g.imports = append(g.imports, ii)
		g.rtError = ii.index
	}
	return nil
}

func (g *gen) lowerImport(h *ir.HostImport) (*importInfo, error) {
	ii := &importInfo{name: h.FullName(), module: h.Module, field: h.Name, suspends: h.Suspends, noReturn: h.NoReturn}
	for _, p := range h.Params {
		s := isStrType(p)
		ii.strParams = append(ii.strParams, s)
		if s {
			ii.params = append(ii.params, wasm.I32, wasm.I32)
		} else {
			ii.params = append(ii.params, g.valType(p))
		}
	}
	switch {
	case h.Suspends:
		ii.results = []wasm.ValType{wasm.I32}
	case h.NoReturn:
	case len(h.Results) == 1 && isStrType(h.Results[0]):
		ii.strResult = true
		ii.results = []wasm.ValType{wasm.I32}
	case len(h.Results) == 1:
		ii.results = []wasm.ValType{g.valType(h.Results[0])}
	case len(h.Results) > 1:
		return nil, fmt.Errorf("import %s has %d results", ii.name, len(h.Results))
	}
	return ii, nil
}
