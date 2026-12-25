//go:build linux

package server

import (
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"
)

// Special files are left out and named. What a dead copy has left goes with the next one.
func TestCodeStudioFileCopyLeavesSpecialFilesOut(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioPut(t, b.root, "src/a", "src/deep/b")
		if err := syscall.Mkfifo(filepath.Join(b.root, "src/deep/pipe"), 0o600); err != nil {
			t.Fatal(err)
		}
		want := []string{"/workspace/src/deep/pipe", "/workspace/src/socket"}
		t.Chdir(filepath.Join(b.root, "src")) // the path of a socket must be short
		listener, err := net.Listen("unix", "socket")
		if err != nil {
			t.Fatal(err)
		}
		defer listener.Close()
		if os.Geteuid() == 0 && syscall.Mknod(filepath.Join(b.root, "src/null"), syscall.S_IFCHR|0o666, 1<<8|3) == nil {
			want = append(want, "/workspace/src/null")
		}
		now := time.Now().Unix()
		name := func(age int64) string { return ".aurago-copy-" + strconv.FormatInt(now-age, 10) + "-0123" }
		studioPut(t, b.root, name(3*3600)+"/closed/x", name(60)+"/x", ".aurago-copy-x-1/x")
		if err := os.Chmod(filepath.Join(b.root, name(3*3600), "closed"), 0o555); err != nil {
			t.Fatal(err)
		}

		answer := b.copy("/workspace/src", "/workspace/copy", false, http.StatusOK, "")
		slices.Sort(answer.Skipped.Paths)
		slices.Sort(want)
		if answer.Skipped.Count != len(want) || !slices.Equal(answer.Skipped.Paths, want) {
			t.Errorf("left out: %+v, want %q", answer.Skipped, want)
		}
		sameNames(t, studioNamesBelow(t, filepath.Join(b.root, "copy")), "a", "deep", "deep/b")
		b.copy("/workspace/src/deep/pipe", "/workspace/pipe", false, http.StatusBadRequest, "not_a_file")
		entries, err := os.ReadDir(b.root)
		if err != nil {
			t.Fatal(err)
		}
		var left []string
		for _, entry := range entries {
			if strings.HasPrefix(entry.Name(), ".") {
				left = append(left, entry.Name())
			}
		}
		sameNames(t, left, name(60), ".aurago-copy-x-1")
	})
}

func studioNamesBelow(t *testing.T, root string) (names []string) {
	t.Helper()
	for name := range studioSnapshot(t, root) {
		if name != "." {
			names = append(names, name)
		}
	}
	return names
}
