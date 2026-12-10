package types

import (
	"strconv"
	"sync"
)

// FixedStringType is QB's STRING * N (P4b-11): the declared type of a
// variable, TYPE field or array element. An expression that reads one has
// type String; every store pads or truncates to N.
type FixedStringType struct{ N int }

// Kind returns FixedString.
func (f *FixedStringType) Kind() Kind { return FixedString }

// String returns "String * N".
func (f *FixedStringType) String() string { return "String * " + strconv.Itoa(f.N) }

var fixedMu sync.Mutex

var fixedTypes = map[int]*FixedStringType{}

// FixedStringOf interns: equal n give the same pointer.
func FixedStringOf(n int) *FixedStringType {
	fixedMu.Lock()
	defer fixedMu.Unlock()
	if f, ok := fixedTypes[n]; ok {
		return f
	}
	f := &FixedStringType{N: n}
	fixedTypes[n] = f
	return f
}
