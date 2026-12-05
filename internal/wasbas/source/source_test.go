package source

import "testing"

func TestFileSetLookup(t *testing.T) {
	fs := NewFileSet()
	a := fs.Add("main.bas", "x")
	b := fs.Add("src/b.bas", "")
	if a.ID != 0 || b.ID != 1 {
		t.Fatalf("ids = %d, %d; want 0, 1", a.ID, b.ID)
	}
	if fs.File(1) != b || fs.File(2) != nil || fs.File(-1) != nil {
		t.Fatal("File lookup is wrong")
	}
	if fs.Path(1) != "src/b.bas" || fs.Path(5) != "" {
		t.Fatalf("Path lookup is wrong: %q %q", fs.Path(1), fs.Path(5))
	}
	var none *FileSet
	if none.Path(0) != "" || none.File(0) != nil {
		t.Fatal("a nil FileSet must give no file")
	}
}

func TestPosAtLineEndings(t *testing.T) {
	f := NewFileSet().Add("main.bas", "ab\r\ncd\ne\rf")
	cases := []struct{ off, line, col, offset int }{
		{0, 1, 1, 0},
		{2, 1, 3, 2},
		{3, 1, 3, 2},
		{4, 2, 1, 3},
		{7, 3, 1, 6},
		{8, 3, 2, 7},
		{9, 4, 1, 8},
		{10, 4, 2, 9},
	}
	for _, c := range cases {
		got := f.PosAt(c.off)
		want := Pos{File: 0, Offset: c.offset, Line: c.line, Col: c.col}
		if got != want {
			t.Errorf("PosAt(%d) = %+v, want %+v", c.off, got, want)
		}
	}
	if f.LineCount() != 4 {
		t.Errorf("LineCount = %d, want 4", f.LineCount())
	}
	for i, want := range []string{"", "ab", "cd", "e", "f", ""} {
		if got := f.LineText(i); got != want {
			t.Errorf("LineText(%d) = %q, want %q", i, got, want)
		}
	}
}

func TestPosAtUTF16(t *testing.T) {
	text := "x" + string(rune(0x1F600)) + "y" + string(rune(0xE4)) + "z"
	f := NewFileSet().Add("u.bas", text)
	if p := f.PosAt(5); p.Col != 4 || p.Offset != 3 {
		t.Errorf("PosAt(5) = %+v, want col 4 offset 3", p)
	}
	if p := f.PosAt(8); p.Col != 6 || p.Offset != 5 {
		t.Errorf("PosAt(8) = %+v, want col 6 offset 5", p)
	}
	if p := f.PosAt(len(text)); p.Col != 7 || p.Offset != 6 {
		t.Errorf("PosAt(end) = %+v, want col 7 offset 6", p)
	}
}

func TestTrailingNewlineSpansAndZeroValues(t *testing.T) {
	f := NewFileSet().Add("t.bas", "a\n")
	if f.LineCount() != 2 {
		t.Fatalf("LineCount = %d, want 2", f.LineCount())
	}
	if p := f.PosAt(2); p.Line != 2 || p.Col != 1 || p.Offset != 2 {
		t.Errorf("PosAt(2) = %+v, want 2:1 offset 2", p)
	}
	if p := f.PosAt(99); p.Offset != 2 {
		t.Errorf("PosAt(99) must clamp to the end, got %+v", p)
	}
	s := f.SpanAt(0, 1)
	if !s.IsValid() || s.Start.Col != 1 || s.End.Col != 2 {
		t.Errorf("SpanAt(0, 1) = %+v", s)
	}
	if (Pos{}).IsValid() || (Span{}).IsValid() {
		t.Error("zero Pos and Span must be invalid")
	}
	lazy := &File{Text: "a\nb"}
	if p := lazy.PosAt(2); p.Line != 2 || p.Col != 1 {
		t.Errorf("File without Add: PosAt(2) = %+v", p)
	}
}
