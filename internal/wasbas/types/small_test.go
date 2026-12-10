package types

import "testing"

// TestSmallTypes pins the P4b small-integer rules (Part 0 sections 6.1 and
// 6.6): widening, promotion, ranges and the overload tie-break order.
func TestSmallTypes(t *testing.T) {
	rangeIs := func(ty Type, lo, hi int64) bool {
		l, h := IntRange(ty)
		return l == lo && h == hi
	}
	cases := []struct {
		name string
		ok   bool
	}{
		{"Byte widens to UShort", Widens(TByte, TUShort)},
		{"SByte does not widen to UShort", !Widens(TSByte, TUShort)},
		{"Short widens to Single", Widens(TShort, TSingle)},
		{"Integer does not widen to Short", !Widens(TInteger, TShort)},
		{"Byte+SByte is Short", Promote(TByte, TSByte) == TShort},
		{"Short+UShort is Integer", Promote(TShort, TUShort) == TInteger},
		{"Byte+Single is Single", Promote(TByte, TSingle) == TSingle},
		{"UShort range", rangeIs(TUShort, 0, 65535)},
		{"SByte range", rangeIs(TSByte, -128, 127)},
		{"Short ranks below Integer", NarrowerOrEqual(TShort, TInteger) && !NarrowerOrEqual(TInteger, TShort) && NarrowerOrEqual(TSByte, TUShort)},
	}
	for _, c := range cases {
		if !c.ok {
			t.Error(c.name)
		}
	}
}
