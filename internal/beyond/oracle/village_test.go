package oracle

import "testing"

func solve(t *testing.T, d *Day) {
	t.Helper()
	tale := Tales[d.Goal.Story]
	trigger := tale.Trigger
	switch trigger {
	case "alarm":
		trigger = "bell"
	case "deed":
		trigger = "drop"
	case "race":
		trigger = "sign"
	}
	for _, action := range []string{"knock", "lure", trigger} {
		if !d.Step(action, tale.Place) {
			t.Fatalf("couldn't play %s for %v", action, d.Goal)
		}
	}
	if !d.Pending || !d.Decide("approve") || !d.Goal.Won {
		t.Fatalf("unreachable: %+v", d.Goal)
	}
}

func TestAllPropheciesReachable(t *testing.T) {
	if len(Tales) < 24 || len(Tales)*len(Animals) <= 150 {
		t.Fatal("short catalogue")
	}
	for n := range Tales {
		for a := range Animals {
			d := New(4).Dawn()
			if !d.Select(n, a) {
				t.Fatal(n, a)
			}
			solve(t, d)
		}
	}
}
func TestHundredDays(t *testing.T) {
	v := New(39)
	for i := 0; i < 240; i++ {
		d := v.Dawn()
		if i%2 == 0 {
			solve(t, d)
		}
		for d.Turn < Turns {
			if !d.Step("wait", 0) {
				t.Fatal("stuck")
			}
		}
		next, ok := d.Dusk(v)
		if !ok || next.Day != i+1 || next.Chronicle[len(next.Chronicle)-1].Won != (i%2 == 0) {
			t.Fatalf("day %d", i)
		}
		v = next
	}
	if len(v.Chronicle) != 100 || v.Chronicle[0].Day != 141 {
		t.Fatal("history window")
	}
}
func TestOwnershipAndLimits(t *testing.T) {
	v := New(25)
	d := v.Dawn()
	solve(t, d)
	if _, ok := d.Dusk(v); ok || v.Owners[5] != 0 {
		t.Fatal("partial save")
	}
	for d.Turn < Turns {
		d.Step("wait", 0)
	}
	v, _ = d.Dusk(v)
	if v.Owners[5] != 2 || v.Dawn().Select(1, 1) {
		t.Fatal("lost goat ownership")
	}
	d = v.Dawn()
	for i := 0; i < Wonders; i++ {
		if !d.Step("jam", i) {
			t.Fatal(i)
		}
	}
	if d.Step("sign", 0) || d.Step("wait", 100) || d.Step("invent", 0) || d.Step("wait", -1) || d.Left != 0 {
		t.Fatal("illegal miracle")
	}
	for _, m := range Miracles {
		if !v.Dawn().Step(m, 1) {
			t.Error(m)
		}
	}
}
