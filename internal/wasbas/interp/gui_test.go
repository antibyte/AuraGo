package interp

import (
	"fmt"
	"testing"

	"aurago/internal/wasbas/host"
)

func TestGUIWindowOwnership(t *testing.T) {
	it := mustInterp(t, newModule(), Options{})
	str := func(s string) *strObj { return it.newStr(host.UTF16(s)) }
	add := func(kind, name string) int64 {
		args := []any{str(kind), str(name), str(name), int64(0), int64(0), int64(164), int64(108)}
		return it.guiCall(host.IdxGuiAdd, args)[0].(int64)
	}
	set := func(name, key, value string) int64 {
		return it.guiCall(host.IdxGuiSet, []any{str(name), str(key), str(value)})[0].(int64)
	}
	get := func(name, key string) string {
		return host.UTF8(argU16(it.guiCall(host.IdxGuiGet, []any{str(name), str(key)}), 0))
	}
	if add("Label", "Early") != 5 || add("Form", "Main") != 0 || add("OptionButton", "A") != 0 ||
		set("A", "Value", "1") != 0 || add("Form", "Other") != 0 || add("Form", "main") != 5 {
		t.Fatal("form creation must preserve globally unique names")
	}
	if set("MAIN", "Active", "1") != 0 || add("OptionButton", "B") != 0 || get("B", "Parent") != "Other" ||
		set("B", "Parent", "Main") != 5 || set("B", "Value", "1") != 0 || get("A", "Value") != "1" {
		t.Fatal("changing the active window must preserve parentage and isolate option groups")
	}
	if set("Main", "Visible", "0") != 0 || get("Other", "Active") != "1" ||
		set("Main", "Active", "1") != 0 || get("Main", "Visible") != "1" || get("Other", "Active") != "0" {
		t.Fatal("hidden and active windows disagree")
	}
	for i := 1; i < 128; i++ {
		if add("Label", fmt.Sprintf("Label%d", i)) != 0 {
			t.Fatalf("rejected child %d", i)
		}
	}
	if add("Label", "Excess") != 5 {
		t.Fatal("expected per-window control limit")
	}
	for i := 1; i <= 160; i++ {
		if add("Form", fmt.Sprintf("Form%d", i)) != 0 {
			t.Fatalf("rejected form %d", i)
		}
	}
	if add("Label", "Last") != 0 || get("last", "parent") != "Form160" {
		t.Fatal("additional forms must start their own child count")
	}
	if got := host.UTF8(argU16(it.guiCall(host.IdxGuiEvent, nil), 0)); got != "Main_Close" {
		t.Fatalf("first event = %q", got)
	}
}
