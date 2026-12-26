package interp

import (
	"fmt"
	"testing"

	"aurago/internal/wasbas/host"
)

func TestGUIIcons(t *testing.T) {
	it := mustInterp(t, newModule(), Options{})
	str := func(s string) *strObj { return it.newStr(host.UTF16(s)) }
	for _, kind := range []string{"Form", "Icon", "CommandButton", "ToolBar"} {
		args := []any{str(kind), str(kind), str(""), int64(0), int64(0), int64(40), int64(40)}
		if it.guiCall(host.IdxGuiAdd, args)[0].(int64) != 0 {
			t.Fatalf("cannot add %s", kind)
		}
	}
	get := func(name, key string) string {
		return host.UTF8(argU16(it.guiCall(host.IdxGuiGet, []any{str(name), str(key)}), 0))
	}
	for _, name := range []string{"Form", "Icon", "CommandButton", "ToolBar"} {
		if get(name, "IconColor") != "Color" {
			t.Errorf("%s has no default icon color", name)
		}
	}
	if get("Icon", "Icon") != "star" || get("Icon", "Clickable") != "1" || get("CommandButton", "Icon") != "" || get("CommandButton", "Clickable") != "" {
		t.Fatal("wrong icon defaults")
	}
	for _, tc := range [][3]string{
		{"Icon", "Icon", "home"}, {"Icon", "Clickable", "0"}, {"Icon", "clickable", "1"},
		{"CommandButton", "Icon", "save"}, {"ToolBar", "Icons", "open||save"},
		{"Form", "IconColor", "Black"}, {"Icon", "iconcolor", "White"}, {"ToolBar", "IconColor", "Color"},
	} {
		if it.guiCall(host.IdxGuiSet, []any{str(tc[0]), str(tc[1]), str(tc[2])})[0].(int64) != 0 || get(tc[0], tc[1]) != tc[2] {
			t.Errorf("failed to round trip %v", tc)
		}
	}
}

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
	if get("Main", "Theme") != "VB6" || set("Main", "Theme", "ubuntu") != 0 || set("Other", "Theme", "AMIGA") != 0 ||
		set("Other", "Theme", "unknown") != 5 || get("Main", "Theme") != "Ubuntu" || get("Other", "Theme") != "Amiga" {
		t.Fatal("themes must retain their canonical names independently across windows and invalid writes")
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

func TestGUIMediaHeadless(t *testing.T) {
	it := mustInterp(t, newModule(), Options{})
	str := func(s string) *strObj { return it.newStr(host.UTF16(s)) }
	for _, kind := range []string{"Form", "FileTransfer", "Canvas2D"} {
		if it.guiCall(host.IdxGuiAdd, []any{str(kind), str(kind + "1"), str(""), int64(0), int64(0), int64(100), int64(100)})[0].(int64) != 0 {
			t.Fatal(kind)
		}
	}
	get := func(key string) string {
		return host.UTF8(argU16(it.guiCall(host.IdxGuiGet, []any{str("FileTransfer1"), str(key)}), 0))
	}
	if get("Format") != "JSON" {
		t.Fatal("unexpected transfer default")
	}
	for _, op := range [][3]string{{"FileTransfer1", "Format", "Binary"}, {"FileTransfer1", "Action", "Import"}, {"Canvas2D1", "Focus", "1"}} {
		if it.guiCall(host.IdxGuiSet, []any{str(op[0]), str(op[1]), str(op[2])})[0].(int64) != 0 {
			t.Fatal(op)
		}
	}
	if get("Format") != "Binary" || get("Result") != "" || get("Action") != "" || host.UTF8(argU16(it.guiCall(host.IdxGuiEvent, nil), 0)) != "Form1_Close" {
		t.Fatal("headless import must leave the form ready to close")
	}
}
