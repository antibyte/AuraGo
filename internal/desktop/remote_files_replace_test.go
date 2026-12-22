package desktop

import (
	"context"
	"errors"
	"io"
	"net"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/pkg/sftp"
)

// failingRename makes the next renames onto target fail.
type failingRename struct {
	sftp.FileCmder
	target string
	fail   atomic.Int32
}

func (f *failingRename) Filecmd(r *sftp.Request) error {
	if r.Method == "Rename" && r.Target == f.target && f.fail.Add(-1) >= 0 {
		return errors.New("injected rename failure")
	}
	return f.FileCmder.Filecmd(r)
}

func TestSFTPReplaceWithoutPosixRenameNeverLosesTheOldContent(t *testing.T) {
	// Server-wide pkg/sftp setting: do not advertise posix-rename@openssh.com.
	if err := sftp.SetSFTPExtensions("hardlink@openssh.com", "statvfs@openssh.com"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = sftp.SetSFTPExtensions("hardlink@openssh.com", "posix-rename@openssh.com", "statvfs@openssh.com")
	})
	handlers := sftp.InMemHandler()
	rename := &failingRename{FileCmder: handlers.FileCmd, target: "/w/doc.txt"}
	handlers.FileCmd = rename
	serverEnd, clientEnd := net.Pipe()
	server := sftp.NewRequestServer(serverEnd, handlers)
	go func() { _ = server.Serve() }()
	client, err := sftp.NewClientPipe(clientEnd, clientEnd)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = server.Close(); _ = client.Close() })
	if _, ok := client.HasExtension("posix-rename@openssh.com"); ok {
		t.Fatal("fixture still offers posix-rename")
	}
	if err := client.Mkdir("/w"); err != nil {
		t.Fatal(err)
	}
	fsys := &sftpFS{client: client}
	write := func(content string) error {
		return writeRemoteFileSafely(context.Background(), fsys, "/w/doc.txt", strings.NewReader(content), remoteWrite{})
	}
	// files returns name -> content of /w.
	files := func() map[string]string {
		infos, err := client.ReadDir("/w")
		if err != nil {
			t.Fatal(err)
		}
		out := map[string]string{}
		for _, info := range infos {
			f, err := client.Open("/w/" + info.Name())
			if err != nil {
				t.Fatal(err)
			}
			data, _ := io.ReadAll(f)
			_ = f.Close()
			out[info.Name()] = string(data)
		}
		return out
	}
	only := func(content string) {
		t.Helper()
		if got := files(); len(got) != 1 || got["doc.txt"] != content {
			t.Fatalf("directory = %q, want only doc.txt with %q", got, content)
		}
	}

	if err := write("old"); err != nil {
		t.Fatal(err)
	}
	if err := write("new"); err != nil {
		t.Fatal(err)
	}
	only("new")

	rename.fail.Store(1) // the new file cannot be moved into place
	if err := write("broken"); err == nil {
		t.Fatal("write succeeded despite the failed rename")
	}
	only("new")

	rename.fail.Store(2) // and the old one cannot be moved back
	err = write("broken")
	got := files()
	if err == nil || len(got) != 1 {
		t.Fatalf("double failure: err = %v, directory = %q", err, got)
	}
	for name, content := range got {
		if !strings.HasSuffix(name, ".bak") || content != "new" || !strings.Contains(err.Error(), "/w/"+name) {
			t.Fatalf("old content %q in %q, error %v", content, name, err)
		}
	}

	if err := client.Mkdir("/w/dir"); err != nil {
		t.Fatal(err)
	}
	before := len(got) + 1
	if err := writeRemoteFileSafely(context.Background(), fsys, "/w/dir", strings.NewReader("x"), remoteWrite{}); err == nil {
		t.Fatal("a directory was replaced by a file")
	}
	if infos, err := client.ReadDir("/w"); err != nil || len(infos) != before {
		t.Fatalf("directory target changed something: %v %v", infos, err)
	}
	if info, err := client.Stat("/w/dir"); err != nil || !info.IsDir() {
		t.Fatalf("directory target: %v %v", info, err)
	}
}
