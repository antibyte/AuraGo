package tools

import (
	"context"
	"errors"
	"io"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/pkg/sftp"
)

func testHomepageSFTPClient(t *testing.T, handlers sftp.Handlers) *sftp.Client {
	t.Helper()
	local, remote := net.Pipe()
	server := sftp.NewRequestServer(remote, handlers)
	go func() { _ = server.Serve(); _ = server.Close() }()
	client, err := sftp.NewClientPipe(local, local)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = client.Close(); _ = remote.Close() })
	return client
}

type interruptedHomepageSFTP struct {
	sftp.FileWriter
	files int
	drop  func()
}

func (h *interruptedHomepageSFTP) Filewrite(r *sftp.Request) (io.WriterAt, error) {
	out, err := h.FileWriter.Filewrite(r)
	h.files++
	if err == nil && h.files == 2 {
		return interruptedHomepageWrite{out, h.drop}, nil
	}
	return out, err
}

type interruptedHomepageWrite struct {
	io.WriterAt
	drop func()
}

func (w interruptedHomepageWrite) WriteAt(p []byte, off int64) (int, error) {
	n, _ := w.WriterAt.WriteAt(p[:len(p)/2], off)
	if w.drop != nil {
		w.drop()
	}
	return n, errors.New("interrupted during upload")
}

func TestHomepageStudioSFTPStaging(t *testing.T) {
	for _, failure := range []string{"write error", "disconnect", "success"} {
		t.Run(failure, func(t *testing.T) {
			fs := sftp.InMemHandler()
			admin := testHomepageSFTPClient(t, fs)
			dir := t.TempDir()
			if err := admin.MkdirAll("/public"); err != nil {
				t.Fatal(err)
			}
			files := []string{"about.html", "index.html"}
			for _, name := range files {
				f, err := admin.Create("/public/" + name)
				if err != nil {
					t.Fatal(err)
				}
				if _, err := f.Write([]byte("previous")); err != nil {
					t.Fatal(err)
				}
				if err := f.Close(); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(filepath.Join(dir, name), []byte("complete replacement"), 0600); err != nil {
					t.Fatal(err)
				}
			}
			var client *sftp.Client
			if failure != "success" {
				writer := &interruptedHomepageSFTP{FileWriter: fs.FilePut}
				if failure == "disconnect" {
					writer.drop = func() { _ = client.Close() }
				}
				fs.FilePut = writer
			}
			client = testHomepageSFTPClient(t, fs)
			n, err := uploadHomepageSFTP(context.Background(), client, dir, "/public")
			want := "previous"
			if failure == "success" {
				want = "complete replacement"
				if n != 2 || err != nil {
					t.Fatalf("activated %d: %v", n, err)
				}
			} else if err == nil || n != 0 {
				t.Fatalf("activated %d: %v", n, err)
			}
			for _, name := range files {
				f, err := admin.Open("/public/" + name)
				if err != nil {
					t.Fatal(err)
				}
				data, err := io.ReadAll(f)
				_ = f.Close()
				if err != nil || string(data) != want {
					t.Errorf("%s = %q, %v", name, data, err)
				}
			}
			entries, err := admin.ReadDir("/public")
			if err != nil {
				t.Fatal(err)
			}
			for _, item := range entries {
				if failure != "disconnect" && strings.HasPrefix(item.Name(), ".aurago-") {
					t.Error("temporary file left behind")
				}
			}
		})
	}
}
