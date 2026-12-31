package desktopbackup

import (
	"bytes"
	"errors"
	"reflect"
	"strings"
	"testing"
)

var testSHA = strings.Repeat("a", 64)

func TestIndexRoundTrip(t *testing.T) {
	want := []Entry{
		{Path: "desktop/files/Documents/a.txt", Size: 0, SHA256: testSHA, Mode: 0o644, MTime: 1700000000},
		{Path: "desktop/files/empty", Dir: true},
		{Path: "desktop/cyd/my-project", Dir: true},
		{Path: "desktop/cyd/my-project/src/app/x.cpp", Size: 7, SHA256: testSHA},
		{Path: "desktop/game_blobs/aa/" + testSHA, Size: 3, SHA256: testSHA},
	}
	w := NewIndexWriter("linux")
	for _, e := range want {
		if err := w.Add(e); err != nil {
			t.Fatalf("Add(%q): %v", e.Path, err)
		}
	}
	if err := w.Add(want[0]); err == nil {
		t.Fatal("the writer accepted a duplicate")
	}
	var buf bytes.Buffer
	if _, err := w.WriteTo(&buf); err != nil {
		t.Fatal(err)
	}
	var got []Entry
	header, err := ReadIndex(&buf, func(e Entry) error { got = append(got, e); return nil })
	if err != nil {
		t.Fatal(err)
	}
	if header != (Header{Format: 1, OS: "linux"}) || !reflect.DeepEqual(got, want) {
		t.Fatalf("header = %+v, entries = %+v", header, got)
	}
}

func TestReadIndexRejects(t *testing.T) {
	const head = `{"format":1,"os":"linux"}` + "\n"
	file := func(p string) string { return `{"p":"` + p + `","s":1,"h":"` + testSHA + `","m":420,"t":1}` + "\n" }
	end := func(n, b string) string { return `{"end":true,"entries":` + n + `,"bytes":` + b + "}\n" }
	a := file("desktop/files/a")
	tests := []struct {
		name, index string
		want        error
	}{
		{"empty", "", ErrIndexInvalid},
		{"no header", a + end("1", "1"), ErrIndexInvalid},
		{"newer format", `{"format":2}` + "\n" + end("0", "0"), ErrFormatUnsupported},
		{"no end line", head + a, ErrIndexInvalid},
		{"cut end line", head + a + strings.TrimSuffix(end("1", "1"), "\n"), ErrIndexInvalid},
		{"wrong count", head + a + end("2", "1"), ErrIndexInvalid},
		{"wrong bytes", head + a + end("1", "2"), ErrIndexInvalid},
		{"data after end", head + end("0", "0") + "\n", ErrIndexInvalid},
		{"duplicate", head + a + a + end("2", "2"), ErrIndexInvalid},
		{"file then folder", head + a + file("desktop/files/a/b") + end("2", "2"), ErrIndexInvalid},
		{"folder then file", head + file("desktop/files/a/b") + a + end("2", "2"), ErrIndexInvalid},
		{"traversal", head + file("desktop/files/../x") + end("1", "1"), ErrIndexInvalid},
		{"outside layout", head + file("data/vault.bin") + end("1", "1"), ErrIndexInvalid},
		{"file as project", head + file("desktop/cyd/slug") + end("1", "1"), ErrIndexInvalid},
		{"blob hash", head + file("desktop/cyd_blobs/bb/"+strings.Repeat("b", 64)) + end("1", "1"), ErrIndexInvalid},
		{"negative size", head + strings.Replace(a, `"s":1`, `"s":-1`, 1) + end("1", "-1"), ErrIndexInvalid},
		{"long line", head + file("desktop/files/"+strings.Repeat("x/", maxIndexLineBytes)+"y"), ErrIndexInvalid},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if _, err := ReadIndex(strings.NewReader(tt.index), nil); !errors.Is(err, tt.want) {
				t.Fatalf("err = %v, want %v", err, tt.want)
			}
		})
	}
}
