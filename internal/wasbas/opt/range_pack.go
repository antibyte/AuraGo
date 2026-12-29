package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// packPrivateArrays changes only the backing store. Every use must address
// the allocation directly, so no header, alias, call or public type changes.
// Use definition-site ranges after the walk, never a fact from just one path.
func (s *rangeState) packPrivateArrays() bool {
	var uses *analysis.UseTable
	changed := false
	for _, b := range s.f.Blocks {
		for _, data := range b.Values {
			if !s.packCandidate(data) {
				continue
			}
			if uses == nil {
				uses = analysis.NewUseTable(s.f)
			}
			pack := s.storageWidth(data, uses)
			if pack == ir.NarrowI32 {
				continue
			}
			h := s.pc.m.DataTypePacked(ir.I32, pack)
			data.Heap, data.Type = h, ir.Ref(h)
			for _, use := range uses.Of(data) {
				use.User.Heap = h
			}
			changed = true
		}
	}
	return changed
}

// packCandidate reports a private Integer buffer that is large enough to be worth packing.
func (s *rangeState) packCandidate(data *ir.Value) bool {
	if data.Op != ir.OpDataNew || data.Heap.Kind != ir.HData ||
		data.Heap.Pack != ir.NarrowI32 || data.Heap.Elem.Kind != ir.KI32 {
		return false
	}
	// Reserve the extra heap type for buffers of at least 4 KiB.
	n, _ := s.iv(data.Args[0])
	return n.lo >= 1024
}

// mayPack reports whether packPrivateArrays has anything to look at.
func (s *rangeState) mayPack() bool {
	for _, b := range s.f.Blocks {
		for _, data := range b.Values {
			if s.packCandidate(data) {
				return true
			}
		}
	}
	return false
}

func (s *rangeState) storageWidth(data *ir.Value, uses *analysis.UseTable) ir.NarrowKind {
	span, _ := s.iv(data.Args[1])
	for _, u := range uses.Of(data) {
		if u.Kind != analysis.UseArg || u.Index != 0 {
			return ir.NarrowI32
		}
		switch v := u.User; v.Op {
		case ir.OpDataLen:
		case ir.OpDataGet:
			// Keep direct copies eligible for same-type array.copy.
			for _, dst := range uses.Of(v) {
				if dst.Kind == analysis.UseArg && dst.User.Op == ir.OpDataSet && dst.Index == 2 {
					return ir.NarrowI32
				}
			}
		case ir.OpDataSet:
			if v.Args[2].Op == ir.OpDataGet && v.Args[2].Heap == data.Heap {
				return ir.NarrowI32
			}
			x, ok := s.writeIv[v]
			if !ok {
				x, _ = s.iv(v.Args[2])
			}
			span.lo, span.hi = min(span.lo, x.lo), max(span.hi, x.hi)
		case ir.OpDataFill:
			x, ok := s.writeIv[v]
			if !ok {
				x, _ = s.iv(v.Args[2])
			}
			span.lo, span.hi = min(span.lo, x.lo), max(span.hi, x.hi)
		default:
			return ir.NarrowI32
		}
	}
	for _, k := range [...]ir.NarrowKind{ir.NarrowU8, ir.NarrowS8, ir.NarrowU16, ir.NarrowS16} {
		if lo, hi := k.Range(); span.lo >= lo && span.hi <= hi {
			return k
		}
	}
	return ir.NarrowI32
}
