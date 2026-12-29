package desktop

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/binary"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"
)

func TestArchiveZipExtendedTimeWithoutDOSDate(t *testing.T) {
	// This real date equals the value archive/zip derives from an empty DOS header.
	stamp := time.Date(1979, time.November, 30, 0, 0, 0, 0, time.UTC)
	var data bytes.Buffer
	zw := zip.NewWriter(&data)
	other := []byte{0xaa, 0xbb, 1, 0, 1}
	extra := append(other, 0x55, 0x54, 5, 0, 1)
	extra = binary.LittleEndian.AppendUint32(extra, uint32(stamp.Unix()))
	// NTFS permits unknown attributes before its optional timestamp.
	ntfs := func(tag byte) []byte {
		field := []byte{0x0a, 0, 36, 0, 0, 0, 0, 0, 2, 0, 0, 0, tag, 0, 24, 0}
		epoch := time.Date(1601, 1, 1, 0, 0, 0, 0, time.UTC)
		field = binary.LittleEndian.AppendUint64(field, uint64(stamp.Unix()-epoch.Unix())*1e7)
		return append(field, make([]byte, 16)...)
	}
	for _, h := range []zip.FileHeader{
		{Name: "undated.txt", Extra: other},
		{Name: "dated.txt", Extra: extra},
		{Name: "unknown.txt", Extra: ntfs(3)},
		{Name: "ntfs.txt", Extra: ntfs(1)},
	} {
		if _, err := zw.CreateHeader(&h); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	list, err := listZip(bytes.NewReader(data.Bytes()), int64(data.Len()))
	if err != nil || len(list.Entries) != 4 || !list.Entries[0].ModTime.IsZero() || !list.Entries[1].ModTime.Equal(stamp) ||
		!list.Entries[2].ModTime.IsZero() || !list.Entries[3].ModTime.Equal(stamp) {
		t.Fatalf("ZIP timestamps = %+v, %v", list.Entries, err)
	}
}

func TestArchiveZipDatesDoNotWrap(t *testing.T) {
	for _, sec := range []int64{-1, 0, 1<<32 - 1, 1 << 32} {
		stamp := time.Unix(sec, 0).UTC()
		data, err := encodeZip([]archiveSourceFile{{name: "notes.txt", modified: stamp}})
		if err != nil {
			t.Fatal(err)
		}
		list, err := listZip(bytes.NewReader(data), int64(len(data)))
		if err != nil || len(list.Entries) != 1 {
			t.Fatalf("list ZIP: %+v, %v", list, err)
		}
		want := stamp
		if sec < 0 || sec >= 1<<32 {
			want = time.Time{}
		}
		if got := list.Entries[0].ModTime; !got.Equal(want) {
			t.Errorf("ZIP timestamp %d: got %v, want %v", sec, got, want)
		}
	}
}

func TestArchivePreservesSourceModificationTime(t *testing.T) {
	svc := testService(t)
	ctx := t.Context()
	name := "notes.txt"
	if err := svc.WriteFileBytes(ctx, name, []byte("one"), SourceUser); err != nil {
		t.Fatal(err)
	}
	stamp := time.Date(2022, 8, 7, 6, 5, 3, 0, time.UTC)
	if err := os.Chtimes(filepath.Join(svc.Config().WorkspaceDir, name), stamp, stamp); err != nil {
		t.Fatal(err)
	}
	for _, dest := range []string{"notes.zip", "notes.tar.gz"} {
		if err := svc.CreateArchive(ctx, []string{name}, dest, SourceUser); err != nil {
			t.Fatal(err)
		}
		list, err := svc.ListArchive(ctx, dest)
		if err != nil || len(list.Entries) != 1 || !list.Entries[0].ModTime.Equal(stamp) {
			t.Errorf("listing %s must preserve %v: %+v, %v", dest, stamp, list.Entries, err)
		}
		item, err := svc.ReadArchiveEntry(ctx, dest, name)
		if err != nil || !item.ModTime.Equal(stamp) {
			t.Errorf("preview %s modification time = %v, want %v: %v", dest, item.ModTime, stamp, err)
		}
	}
}

func TestArchiveExistingFileRejectsAllEntries(t *testing.T) {
	svc := testService(t)
	ctx := t.Context()
	for _, path := range []string{"source/first.txt", "source/last.txt", "target/last.txt", "old.zip"} {
		if err := svc.WriteFileBytes(ctx, path, []byte(path), SourceUser); err != nil {
			t.Fatal(err)
		}
	}
	files := []string{"source/first.txt", "source/last.txt"}
	if err := svc.CreateArchive(ctx, files, "old.zip", SourceUser); !os.IsExist(err) {
		t.Errorf("unguarded creation replaced an existing file or returned the wrong error: %v", err)
	}
	for _, archive := range []string{"source.zip", "source.tar.gz"} {
		if err := svc.CreateArchive(ctx, files, archive, SourceUser); err != nil {
			t.Fatal(err)
		}
		if err := svc.ExtractArchive(ctx, archive, "target", SourceUser); !os.IsExist(err) {
			t.Errorf("expected a file conflict extracting %s, got %v", archive, err)
		}
		if _, err := os.Stat(filepath.Join(svc.Config().WorkspaceDir, "target", "first.txt")); !os.IsNotExist(err) {
			t.Errorf("%s published an earlier entry before checking the last: %v", archive, err)
		}
	}
	for _, path := range []string{"target/last.txt", "old.zip"} {
		if data, _, err := svc.ReadFileBytes(ctx, path); err != nil || string(data) != path {
			t.Errorf("protected file %s changed: %v", path, err)
		}
	}
}

func TestArchiveExtractionPreflightsAllEntries(t *testing.T) {
	svc := testService(t)
	ctx := context.Background()
	if err := svc.WriteFileBytes(ctx, "target/keep.txt", []byte("original"), SourceUser); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"../target-sibling/escape.txt", "/absolute.txt", "C:/escape.txt", "a\\b", "a/../b"} {
		var data bytes.Buffer
		writer := zip.NewWriter(&data)
		first, _ := writer.Create("keep.txt")
		first.Write([]byte("changed"))
		last, _ := writer.Create(bad)
		last.Write([]byte("bad"))
		writer.Close()
		if err := svc.WriteFileBytes(ctx, "input.zip", data.Bytes(), SourceUser); err != nil {
			t.Fatal(err)
		}
		if err := svc.ExtractArchive(ctx, "input.zip", "target", SourceUser); err == nil {
			t.Fatalf("accepted bad path %q", bad)
		}
		content, err := os.ReadFile(filepath.Join(svc.Config().WorkspaceDir, "target", "keep.txt"))
		if err != nil || string(content) != "original" {
			t.Fatalf("invalid tail modified destination: %q, %v", content, err)
		}
	}
}

func TestArchiveExtractionRejectsDestinationCollisionsBeforeWrites(t *testing.T) {
	svc := testService(t)
	ctx := context.Background()
	if err := svc.WriteFileBytes(ctx, "target/keep.txt", []byte("original"), SourceUser); err != nil {
		t.Fatal(err)
	}
	type entry struct{ name, data string }
	cases := [][]entry{{
		{name: "keep.txt", data: "changed"},
		{name: "collision", data: "file"},
		{name: "collision/"},
	}}
	if runtime.GOOS == "windows" {
		cases = append(cases, []entry{{name: "keep.txt", data: "changed"}, {name: "Case.txt", data: "one"}, {name: "case.txt", data: "two"}})
	}
	for i, entries := range cases {
		var data bytes.Buffer
		writer := zip.NewWriter(&data)
		for _, item := range entries {
			file, err := writer.Create(item.name)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := file.Write([]byte(item.data)); err != nil {
				t.Fatal(err)
			}
		}
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		if err := svc.WriteFileBytes(ctx, "input.zip", data.Bytes(), SourceUser); err != nil {
			t.Fatal(err)
		}
		if err := svc.ExtractArchive(ctx, "input.zip", "target", SourceUser); err == nil {
			t.Fatalf("collision case %d was accepted", i)
		}
		content, err := os.ReadFile(filepath.Join(svc.Config().WorkspaceDir, "target", "keep.txt"))
		if err != nil || string(content) != "original" {
			t.Fatalf("collision case %d modified an earlier destination: %q, %v", i, content, err)
		}
	}
}

func TestArchiveRoundTripAndReadOnly(t *testing.T) {
	svc := testService(t)
	ctx := context.Background()
	if err := svc.WriteFileBytes(ctx, "folder/source.txt", []byte("fixture"), SourceUser); err != nil {
		t.Fatal(err)
	}
	if err := svc.CreateArchive(ctx, []string{"folder"}, "output.zip", SourceUser); err != nil {
		t.Fatal(err)
	}
	if err := svc.ExtractArchive(ctx, "output.zip", "unpacked", SourceUser); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(svc.Config().WorkspaceDir, "unpacked", "folder", "source.txt"))
	if err != nil || string(data) != "fixture" {
		t.Fatalf("round trip: %q %v", data, err)
	}
	svc.mu.Lock()
	svc.cfg.ReadOnly = true
	svc.mu.Unlock()
	if err := svc.CreateArchive(ctx, []string{"folder"}, "denied.zip", SourceUser); err == nil {
		t.Fatal("read-only archive permitted")
	}
	if err := svc.ExtractArchive(ctx, "output.zip", "denied", SourceUser); err == nil {
		t.Fatal("read-only extract permitted")
	}
}
