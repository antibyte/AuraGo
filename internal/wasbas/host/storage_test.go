package host

import (
	"strings"
	"testing"
)

// TestStoreRules checks the stored form of QB file names (P4b-30), the unit
// count and Check (P4b-29) that the save route uses (Part K). storage.js
// mirrors the rules; TestMachineStorage and the JS unit check drive both.
func TestStoreRules(t *testing.T) {
	for _, c := range []struct {
		in, want string
		ok       bool
	}{
		{"  Notes.TXT ", "notes.txt", true},
		{"a_b-1.dat", "a_b-1.dat", true},
		{strings.Repeat("A", 64), strings.Repeat("a", 64), true},
		{strings.Repeat("a", 65), "", false},
		{".hidden", "", false},
		{"..", "", false},
		{"a:b", "", false},
		{"dir/x", "", false},
		{"   ", "", false},
		{"\ta", "", false},
		{string(rune(0xFC)) + "ber", "", false},
	} {
		got, ok := StoreFileName(UTF16(c.in))
		if got != c.want || ok != c.ok {
			t.Errorf("StoreFileName(%q) = %q, %v; want %q, %v", c.in, got, ok, c.want, c.ok)
		}
	}
	clef := string(rune(0x1D11E))
	s := &Store{Data: map[string]string{"k": "v" + clef}, Files: map[string]string{"a.txt": "xy"}}
	if s.Units() != 11 || s.Check() != nil {
		t.Errorf("Units %d, Check %v; want 11 and nil (a rune above U+FFFF counts two units)", s.Units(), s.Check())
	}
	full := &Store{Data: map[string]string{"k": strings.Repeat("v", StoreMaxUnits-1)}}
	if err := full.Check(); err != nil {
		t.Errorf("a store of exactly StoreMaxUnits units: %v", err)
	}
	for i, bad := range []*Store{
		{Data: map[string]string{"": "v"}},
		{Data: map[string]string{strings.Repeat("k", 65): "v"}},
		{Data: map[string]string{"\xff": "v"}},
		{Files: map[string]string{"A.txt": ""}},
		{Files: map[string]string{"../x": ""}},
		{Data: map[string]string{"k": strings.Repeat("v", StoreMaxUnits)}},
	} {
		if bad.Check() == nil {
			t.Errorf("bad store %d passes Check", i)
		}
	}
}
