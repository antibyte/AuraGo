package server

import (
	"archive/tar"
	"bytes"
	"context"
	"maps"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
)

// A host can print any archive. Nothing of it may lead a program that unpacks the ZIP out of
// its folder.
func TestCodeStudioFolderDownloadStaysInItsFolder(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioPut(t, b.root, "src/a")
		studioPut(t, filepath.Dir(b.root), "outside")
		var archive bytes.Buffer
		out := tar.NewWriter(&archive)
		put := func(kind byte, name, content string) {
			t.Helper()
			header := &tar.Header{Typeflag: kind, Name: name, Mode: 0o644, Format: tar.FormatPAX}
			if kind == tar.TypeReg {
				header.Size = int64(len(content))
			} else {
				header.Linkname = content
			}
			if err := out.WriteHeader(header); err != nil {
				t.Fatal(err)
			}
			if kind == tar.TypeReg {
				if _, err := out.Write([]byte(content)); err != nil {
					t.Fatal(err)
				}
			}
		}
		put(tar.TypeDir, "./", "")
		put(tar.TypeReg, "./a", "a")
		for _, name := range []string{"./../../evil1", "../evil2", "./x/../../../evil3", "/etc/evil4", `./..\..\evil5`, "C:/evil6", "./C:evil7", "./x/c:/evil8", "..", "./x/.."} {
			put(tar.TypeReg, name, "evil")
		}
		put(tar.TypeSymlink, "./link", "/tmp")
		put(tar.TypeReg, "./link/evil9", "evil")
		put(tar.TypeReg, "./link/deep/evil10", "evil")
		put(tar.TypeReg, "./link", "evil")
		put(tar.TypeReg, "./a", "again")
		put(tar.TypeLink, "./../../outside", "./a")
		put(tar.TypeReg, "./..hidden", "good")
		put(tar.TypeReg, "./10:30.log", "good")
		if err := out.Close(); err != nil {
			t.Fatal(err)
		}
		bin := t.TempDir()
		if err := os.WriteFile(filepath.Join(bin, "evil.tar"), archive.Bytes(), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(bin, "tar"), []byte("#!/bin/sh\ncase $1 in --help) exit ;; esac\nexec cat '"+filepath.Join(bin, "evil.tar")+"'\n"), 0o755); err != nil {
			t.Fatal(err)
		}
		t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
		_, data := b.pack("/workspace/src")
		found, note := unpackStudio(t, data)
		way := regexp.MustCompile(`(?:^|/)\.\.(?:/|$)|\\|(?:^|/)[A-Za-z]:|^/|link/`)
		for name, content := range found {
			if name != "src" && !strings.HasPrefix(name, "src/") || way.MatchString(name) || strings.HasSuffix(content, "x") {
				t.Errorf("the archive has %q: %s", name, content)
			}
		}
		if len(found) != 15 || !strings.HasSuffix(found["src/a"], " a") || !strings.HasPrefix(found["src/link"], "L") ||
			found["src/..hidden"] == "" || found["src/10:30.log"] == "" || found["src/%2E%2E/%2E%2E/evil1"] == "" || found["src/C%3A/evil6"] == "" {
			t.Errorf("%d entries: %q", len(found), slices.Sorted(maps.Keys(found)))
		}
		for _, line := range []string{"  link/evil9\r\n", "  link/deep/evil10\r\n", "  ../../evil1\r\n", "  ../../outside\r\n"} {
			if !strings.Contains(note, line) {
				t.Errorf("the note does not name %q: %s", line, note)
			}
		}
	})
}

func TestCodeStudioFolderDownloadNoteIsFast(t *testing.T) {
	p := newCodeStudioPack(context.Background(), &codeStudioSSHBackend{}, "/workspace/src", false)
	const many = 100_000
	var complaints strings.Builder
	for i := range many {
		name := strconv.Itoa(i)
		p.missing = append(p.missing, "./closed"+name, "./missing"+name)
		complaints.WriteString("find: './closed" + name + "': Permission denied\n")
	}
	if _, err := p.complaints.Write([]byte(complaints.String())); err != nil {
		t.Fatal(err)
	}
	var archive bytes.Buffer
	if err := p.write(&archive, tar.NewReader(&bytes.Buffer{}), &tar.Header{Typeflag: tar.TypeDir, Name: "./"}); err != nil {
		t.Fatal(err)
	}
	began := time.Now()
	if err := p.note(); err != nil {
		t.Fatal(err)
	}
	if took := time.Since(began); took > 5*time.Second {
		t.Errorf("the note took %s", took)
	} else {
		t.Logf("the note took %s", took)
	}
	if err := p.zip.Close(); err != nil {
		t.Fatal(err)
	}
	_, note := unpackStudio(t, archive.Bytes())
	if strings.Count(note, "  closed") != many || strings.Count(note, "  missing") != many {
		t.Errorf("the note has %d closed folders and %d missing files", strings.Count(note, "  closed"), strings.Count(note, "  missing"))
	}
}
