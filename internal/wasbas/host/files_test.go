package host

import (
	"strconv"
	"strings"
	"testing"
)

// TestMachineStorage drives every wb_io operation of P4c Part 0 section 8.2
// on one store (P4b-29, P4b-30, CR-J4..CR-J6): open, write, zone, close, read,
// eof, lof, freefile, kill and the data rows, every error number, the quota
// edge, the commit on close and a dropped invalid entry. The check "wb_io
// keeps the store" in scripts/wasbas/test-runtime-unit.mjs runs the same steps
// on storage.js.
func TestMachineStorage(t *testing.T) {
	pad := strings.Repeat("x", StoreMaxUnits-100)
	old := " 12 , \"a, b\"  ,  c d  \r\n-3\n"
	line := "Hi" + strings.Repeat(" ", 12) + "x"
	src := &Store{Data: map[string]string{"pad": pad}, Files: map[string]string{"old.txt": old, "Bad.txt": "dropped"}}
	m := NewMachine(MachineOptions{Store: src})
	u := UTF16
	code := func(step string, got, want int32) {
		t.Helper()
		if got != want {
			t.Errorf("%s: %d, want %d", step, got, want)
		}
	}
	same := func(step, got, want string) {
		t.Helper()
		if got != want {
			t.Errorf("%s = %s, want %s", step, got, want)
		}
	}
	pair := func(v, rc int32) string { return strconv.Itoa(int(v)) + "/" + strconv.Itoa(int(rc)) }
	text := func(s []uint16, rc int32) string { return strconv.Quote(UTF8(s)) + "/" + strconv.Itoa(int(rc)) }
	if got := m.StoreUsed(); got != StoreMaxUnits-63 {
		t.Fatalf("StoreUsed at the start = %d, want %d (Bad.txt dropped)", got, StoreMaxUnits-63)
	}

	same("freefile", pair(m.FreeFile()), "1/0")
	code("open notes for output", m.FileOpen(u(" Notes.TXT "), FileOutput, 1), 0)
	code("write Hi", m.FileWrite(1, u("Hi")), 0)
	code("zone", m.FileZone(1), 0)
	code("write x", m.FileWrite(1, u("x\n")), 0)
	code("input while a writer has it", m.FileOpen(u("notes.txt"), FileInput, 2), 55)
	code("kill while open", m.FileKill(u("NOTES.txt")), 55)
	same("eof of a writer", pair(m.FileEOF(1)), "0/54")
	code("write to a number not open", m.FileWrite(3, u("a")), 52)
	code("write to number 256", m.FileWrite(256, u("a")), 52)
	code("number in use", m.FileOpen(u("a.txt"), FileOutput, 1), 55)
	code("bad name", m.FileOpen(u("a:b"), FileOutput, 2), 64)
	code("missing file", m.FileOpen(u("missing"), FileInput, 2), 53)
	code("bad mode", m.FileOpen(u("a.txt"), 4, 2), 5)
	m.FileClose(1)

	code("open notes for input", m.FileOpen(u("notes.txt"), FileInput, 2), 0)
	same("lof", pair(m.FileLOF(2)), "16/0")
	same("line input", text(m.FileReadLine(2)), strconv.Quote(line)+"/0")
	same("eof at the end", pair(m.FileEOF(2)), "-1/0")
	same("line input past the end", text(m.FileReadLine(2)), `""/62`)
	code("write to a reader", m.FileWrite(2, u("z")), 54)
	code("open old.txt", m.FileOpen(u("OLD.TXT"), FileInput, 1), 0)
	same("numeric item", text(m.FileReadItem(1, true)), `"12"/0`)
	same("quoted item", text(m.FileReadItem(1, false)), `"a, b"/0`)
	same("plain item", text(m.FileReadItem(1, false)), `"c d"/0`)
	same("eof inside", pair(m.FileEOF(1)), "0/0")
	same("line after the items", text(m.FileReadLine(1)), `"-3"/0`)
	same("eof after", pair(m.FileEOF(1)), "-1/0")
	same("item past the end", text(m.FileReadItem(1, false)), `""/62`)
	for n := int32(3); n <= StoreFiles; n++ {
		code("fill", m.FileOpen(u("old.txt"), FileInput, n), 0)
	}
	same("freefile when all are open", pair(m.FreeFile()), "0/67")
	m.FileClose(0)

	code("save with an empty key", m.SaveData(u(""), u("v")), 5)
	code("save k", m.SaveData(u("k"), u("v")), 0)
	same("load k", text(m.LoadData(u("k")), 0), `"v"/0`)
	same("load a missing key", text(m.LoadData(u("nope")), 0), `""/0`)
	code("save past the quota", m.SaveData(u("big"), u(strings.Repeat("y", 34))), 61)
	code("save up to the quota", m.SaveData(u("big"), u(strings.Repeat("y", 33))), 0)
	code("new file past the quota", m.FileOpen(u("z"), FileOutput, 1), 61)
	code("append without growth", m.FileOpen(u("notes.txt"), FileAppend, 1), 0)
	code("append past the quota", m.FileWrite(1, u("!")), 61)
	same("lof of the writer", pair(m.FileLOF(1)), "16/0")
	m.FileClose(1)
	code("delete big", m.DeleteData(u("big")), 0)
	code("delete with an empty key", m.DeleteData(u("")), 5)
	code("kill old.txt", m.FileKill(u("old.txt")), 0)
	code("kill it again", m.FileKill(u("old.txt")), 53)

	if got := m.StoreUsed(); got != StoreMaxUnits-70 {
		t.Errorf("StoreUsed at the end = %d, want %d", got, StoreMaxUnits-70)
	}
	out := m.StoreOut()
	if len(out.Data) != 2 || out.Data["pad"] != pad || out.Data["k"] != "v" || len(out.Files) != 1 || out.Files["notes.txt"] != line+"\n" {
		t.Errorf("StoreOut: %d data keys, files %q", len(out.Data), out.Files)
	}
	if len(src.Data) != 1 || len(src.Files) != 2 || src.Files["old.txt"] != old {
		t.Error("NewMachine changed the caller's store")
	}
}
