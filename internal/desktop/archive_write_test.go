package desktop

import (
	"archive/zip"
	"bytes"
	"context"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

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
