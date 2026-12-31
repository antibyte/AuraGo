package desktoprestore

import (
	"path/filepath"
	"testing"
)

func TestCheckSpaceSumsRootsOfOneVolume(t *testing.T) {
	base := t.TempDir()
	free := func(string) (int64, error) { return spaceReserve + 15<<20, nil }
	one := Changes{NeededBytes: map[string]int64{filepath.Join(base, "a"): 10 << 20}}
	if short := one.CheckSpace(free); short != nil {
		t.Fatalf("one root = %v", short)
	}
	one.NeededBytes[filepath.Join(base, "b")] = 10 << 20
	if short := one.CheckSpace(free); short == nil || short.Need != 20<<20+spaceReserve {
		t.Fatalf("two roots = %v", short)
	}
}
