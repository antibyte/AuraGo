package resume

import (
	"fmt"
	"strings"

	"aurago/internal/wasbas/ir"
)

// frameLayout assigns every value that is live at some resume point to a frame slot.
// Slot s is frame field s+1 (field 0 is the state).
type frameLayout struct {
	slots  []ir.Type
	slotOf map[*ir.Value]int
}

// layoutFrame colours the values of the live sets greedily: two values that
// appear in one live set never share a slot, and a slot holds one type.
func layoutFrame(lives [][]*ir.Value) frameLayout {
	fl := frameLayout{slotOf: map[*ir.Value]int{}}
	nbrs := map[*ir.Value]map[*ir.Value]bool{}
	var order []*ir.Value
	for _, live := range lives {
		for _, x := range live {
			if nbrs[x] == nil {
				nbrs[x] = map[*ir.Value]bool{}
				order = append(order, x)
			}
			for _, y := range live {
				if y != x {
					nbrs[x][y] = true
				}
			}
		}
	}
	for _, x := range order {
		used := map[int]bool{}
		for y := range nbrs[x] {
			if s, ok := fl.slotOf[y]; ok {
				used[s] = true
			}
		}
		slot := -1
		for s, t := range fl.slots {
			if !used[s] && t.Equal(x.Type) {
				slot = s
				break
			}
		}
		if slot < 0 {
			slot = len(fl.slots)
			fl.slots = append(fl.slots, x.Type)
		}
		fl.slotOf[x] = slot
	}
	return fl
}

// fields returns the frame fields after the state: s0, s1, ...
func (fl frameLayout) fields() []ir.Field {
	out := make([]ir.Field, len(fl.slots))
	for i, t := range fl.slots {
		out[i] = ir.Field{Name: fmt.Sprintf("s%d", i), Type: t}
	}
	return out
}

func typeNamed(m *ir.Module, name string) bool {
	for _, h := range m.Types {
		if h.Name == name {
			return true
		}
	}
	return false
}

// frameName is "frame_" + the function name without a leading "$", made unique with _2, _3, ...
func frameName(m *ir.Module, f *ir.Func) string {
	base := "frame_" + strings.TrimPrefix(f.Name, "$")
	name := base
	for n := 2; typeNamed(m, name); n++ {
		name = fmt.Sprintf("%s_%d", base, n)
	}
	return name
}

// zeroValue appends the zero (or null) constant of t to b.
func zeroValue(b *ir.Block, t ir.Type) *ir.Value {
	switch t.Kind {
	case ir.KI32:
		return b.NewValue(ir.OpConstI32, t)
	case ir.KI64:
		return b.NewValue(ir.OpConstI64, t)
	case ir.KF32:
		return b.NewValue(ir.OpConstF32, t)
	case ir.KF64:
		return b.NewValue(ir.OpConstF64, t)
	}
	v := b.NewValue(ir.OpConstNull, t)
	v.Heap = t.Heap
	return v
}

func zeroValues(b *ir.Block, ts []ir.Type) []*ir.Value {
	out := make([]*ir.Value, len(ts))
	for i, t := range ts {
		out[i] = zeroValue(b, t)
	}
	return out
}
