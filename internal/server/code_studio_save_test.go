package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/codehistory"

	"github.com/pkg/sftp"
)

// countingFiles counts the files that are read over SFTP and those that are still open.
type countingFiles struct {
	sftp.FileReader
	opened, open atomic.Int32
}

type countedFile struct {
	io.ReaderAt
	files *countingFiles
}

func (c *countingFiles) Fileread(r *sftp.Request) (io.ReaderAt, error) {
	f, err := c.FileReader.Fileread(r)
	if err != nil {
		return nil, err
	}
	c.opened.Add(1)
	c.open.Add(1)
	return countedFile{f, c}, nil
}

func (f countedFile) Close() error { f.files.open.Add(-1); return nil }

// countFiles counts on the connections that the server opens from now on.
func (b *codeStudioHistoryBench) countFiles() *countingFiles {
	counter := &countingFiles{}
	b.fixture.files = func(fs sftp.Handlers) sftp.Handlers {
		counter.FileReader = fs.FileGet
		fs.FileGet = counter
		return fs
	}
	return counter
}

func (b *codeStudioHistoryBench) saveExpecting(want int, path, content, sha string) codeStudioHistoryAnswer {
	b.t.Helper()
	return b.call(want, b.one, http.MethodPut, "file", map[string]any{"path": path, "content": content, "expected_sha": sha})
}

func (b *codeStudioHistoryBench) newest(path string, sources ...string) string {
	b.t.Helper()
	list := b.history(path, sources...)
	return b.call(http.StatusOK, b.one, http.MethodGet, "history/"+list.Versions[0].ID, nil).Content
}

func TestCodeStudioSaveNeverLosesTheFileOnDisk(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	files := b.countFiles()
	const file, disk = "/workspace/src/main.go", "/home/dev/one/src/main.go"
	sha := func(s string) string { return codehistory.SHA256([]byte(s)) }
	conflict := func(got codeStudioHistoryAnswer, current string, kept bool) {
		t.Helper()
		if got.Code != "file_changed" || got.CurrentSHA != current || got.Kept != kept {
			t.Fatalf("conflict = %+v, want the hash %q, kept %v", got, current, kept)
		}
	}

	created := b.saveExpecting(http.StatusOK, file, "one", "")
	if created.Sha != sha("one") || files.opened.Load() != 0 {
		t.Fatalf("a new file: %+v after %d reads", created, files.opened.Load())
	}
	b.saveExpecting(http.StatusOK, file, "two", created.Sha)
	if files.opened.Load() != 1 || b.onDisk(disk) != "two" {
		t.Fatalf("%d reads for one save, on disk %q", files.opened.Load(), b.onDisk(disk))
	}
	b.history(file, "save") // saves in quick succession are one version

	b.putOnDisk(disk, "by git")
	conflict(b.saveExpecting(http.StatusConflict, file, "three", sha("two")), sha("by git"), true)
	if b.onDisk(disk) != "by git" || b.newest(file, "baseline", "save") != "by git" {
		t.Fatalf("on disk %q", b.onDisk(disk))
	}
	conflict(b.saveExpecting(http.StatusConflict, file, "three", ""), sha("by git"), true)
	b.saveExpecting(http.StatusOK, file, "three", strings.ToUpper(sha("by git")))
	b.history(file, "save", "baseline", "save")

	// Callers without the new field keep what they replace as well, also when the file has versions.
	b.putOnDisk(disk, "by the terminal")
	b.save(file, "four")
	b.history(file, "save", "baseline", "save", "baseline", "save")
	if got := b.call(http.StatusConflict, b.one, http.MethodPut, "file", map[string]any{"path": file, "content": "x", "create_only": true}); got.Code != "file_exists" {
		t.Fatalf("create_only = %+v", got)
	}

	// The history does not take binary files, so the page has to warn.
	b.putOnDisk(disk, "\x00\x01")
	conflict(b.saveExpecting(http.StatusConflict, file, "five", sha("four")), sha("\x00\x01"), false)

	// Too large to be compared is not the same as missing.
	big := strings.Repeat("x", 1<<20+1)
	b.putOnDisk(disk, big)
	for _, seen := range []string{sha("four"), ""} {
		if got := b.saveExpecting(http.StatusConflict, file, "five", seen); got.Code != "file_unreadable" {
			t.Fatalf("a file over the limit = %+v", got)
		}
	}
	if b.onDisk(disk) != big {
		t.Fatal("the file over the limit was replaced")
	}

	// A vanished file does not come back, and neither does its folder.
	if err := errors.Join(b.disk.Remove(disk), b.disk.RemoveDirectory("/home/dev/one/src")); err != nil {
		t.Fatal(err)
	}
	conflict(b.saveExpecting(http.StatusConflict, file, "five", sha("four")), "", true)
	if _, err := b.disk.Stat("/home/dev/one/src"); err == nil {
		t.Fatal("the refused save created a folder")
	}
	b.saveExpecting(http.StatusOK, file, "five", "")
	if left, err := b.disk.ReadDir("/home/dev/one/src"); err != nil || len(left) != 1 || b.onDisk(disk) != "five" {
		t.Fatalf("folder after the saves: %v, %v", left, err)
	}
}

// A store that opens later than anything waits for it must not cost the contents that are
// replaced or deleted meanwhile.
func TestCodeStudioHistoryKeepsContentsWhileTheStoreOpens(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	b.putOnDisk("/home/dev/one/saved.go", "before the save")
	b.putOnDisk("/home/dev/one/deleted.go", "before the delete")
	rt := &b.server.codeStudioHistory
	opening := make(chan struct{})
	rt.mu.Lock()
	early := rt.store != nil
	rt.opening = opening
	rt.mu.Unlock()
	if early {
		t.Fatal("the store is already open")
	}
	var limit time.Time
	if _, err := b.server.queueCodeStudioHistory(b.one, false, func(ctx context.Context, _ *codehistory.Store) error {
		limit, _ = ctx.Deadline()
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	b.save("/workspace/saved.go", "after the save")
	// The delete does not wait for ever, and does not promise what is not there yet.
	usual := codeStudioHistoryReadWait
	codeStudioHistoryReadWait = 10 * time.Millisecond
	deleted := b.remove(http.MethodDelete, "file?path=/workspace/deleted.go", nil)
	codeStudioHistoryReadWait = usual
	if len(deleted.Kept) != 0 || deleted.NotKept.Count != 1 || !slices.Equal(deleted.NotKept.Paths, []string{"/workspace/deleted.go"}) {
		t.Fatalf("deleted before the store was open: %+v", deleted)
	}

	store, err := codehistory.Open(codeStudioHistoryDir(b.server.Cfg.Directories.DataDir), nil)
	if err != nil {
		t.Fatal(err)
	}
	opened := time.Now()
	rt.mu.Lock()
	rt.store, rt.opening = store, nil
	rt.mu.Unlock()
	close(opening)
	if got := b.history("/workspace/saved.go", "save", "baseline").Versions[1].SHA; got != codehistory.SHA256([]byte("before the save")) {
		t.Fatal("the replaced content is not in the history")
	}
	if got := b.newest("/workspace/deleted.go", "baseline"); got != "before the delete" {
		t.Fatalf("the deleted file is in the history as %q", got)
	}
	if limit.Before(opened.Add(codeStudioHistoryJobLimit)) {
		t.Fatal("the time to open the store counts against the changes that wait for it")
	}
}

type unreadableBackend struct {
	codeStudioBackend
	err error
}

func (b unreadableBackend) Look(context.Context, string, int64) (codeStudioStanding, error) {
	return codeStudioStanding{}, b.err
}

func TestCodeStudioHistoryReportsContentItCannotRead(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	var log bytes.Buffer
	s.Logger = slog.New(slog.NewTextHandler(&log, nil))
	for err, reported := range map[error]bool{
		errCodeStudioSpecialFile: false,
		codeStudioProbeRejection{message: "path is outside the workspace"}:                          false,
		codeStudioBadRequest("[Errno 13] Permission denied: 'a.go'"):                                true,
		fmt.Errorf("look at code studio file: %w", context.DeadlineExceeded):                        true,
		&codeStudioRemoteError{Code: "ssh_connection_lost", Message: "lost", Err: io.ErrClosedPipe}: true,
	} {
		log.Reset()
		s.codeStudioHistory.failing.Store(false)
		codeStudioHandlers{server: s}.keepCodeStudioFile(t.Context(), unreadableBackend{err: err}, "/workspace/a.go")
		if got := strings.Contains(log.String(), "/workspace/a.go"); got != reported {
			t.Errorf("%v: reported %v, want %v", err, got, reported)
		}
	}
}

// containerFile is one file behind the scripts of the managed container.
type containerFile struct {
	fakeCodeStudioDockerAPI
	content string
	between string // replaces content after the next read
	reads   int
	compare []string // the hashes the install script has to compare
}

func (d *containerFile) Exec(_ context.Context, _ string, cmd []string, _ time.Duration) (codeStudioExecResult, error) {
	switch {
	case cmd[0] == "rm":
	case cmd[2] == codeStudioInstallFileScript:
		d.compare = append(d.compare, cmd[9])
		if cmd[9] != codehistory.SHA256([]byte(d.content)) {
			return codeStudioExecResult{ExitCode: codeStudioFileMoved}, nil
		}
	case cmd[4] == "look":
		d.reads++
		found, _ := json.Marshal(map[string]any{"type": "file", "mode": 0o644, "size": len(d.content), "content": []byte(d.content)})
		result := codeStudioExecResult{Output: string(found)}
		if d.between != "" {
			d.content, d.between = d.between, ""
		}
		return result, nil
	}
	return codeStudioExecResult{}, nil
}

func TestCodeStudioSaveInTheContainerComparesTwice(t *testing.T) {
	docker := &containerFile{content: "seen"}
	h := codeStudioHandlers{server: testCodeStudioServerWithFakeCodeContainer(t, 1), docker: docker}
	save := func() *httptest.ResponseRecorder {
		body, _ := json.Marshal(map[string]string{"path": "/workspace/a.go", "content": "mine", "expected_sha": codehistory.SHA256([]byte("seen"))})
		rec := httptest.NewRecorder()
		h.handleWriteFile(rec, httptest.NewRequest(http.MethodPut, "/api/code-studio/file", bytes.NewReader(body)))
		return rec
	}
	if rec := save(); rec.Code != http.StatusOK || docker.reads != 1 || len(docker.compare) != 1 {
		t.Fatalf("save = %d %s after %d reads", rec.Code, rec.Body, docker.reads)
	}
	docker.between = "changed after the check"
	rec := save()
	if rec.Code != http.StatusConflict || !strings.Contains(rec.Body.String(), codehistory.SHA256([]byte("changed after the check"))) {
		t.Fatalf("save = %d %s", rec.Code, rec.Body)
	}
}

func TestCodeStudioUploadKeepsWhatItReplaces(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	type answer struct {
		codeStudioHistoryAnswer
		Kept    []codeStudioKeptFile
		NotKept *codeStudioNotKept `json:"not_kept"`
	}
	upload := func(want int, content, createOnly string) answer {
		t.Helper()
		var body bytes.Buffer
		form := multipart.NewWriter(&body)
		_ = form.WriteField("path", "/workspace")
		if createOnly != "" {
			_ = form.WriteField("create_only", createOnly)
		}
		part, _ := form.CreateFormFile("file", "notes.txt")
		_, _ = io.WriteString(part, content)
		_ = form.Close()
		req := httptest.NewRequest(http.MethodPost, "/api/code-studio/upload", &body)
		req.Header.Set("Content-Type", form.FormDataContentType())
		req.Header.Set(codeStudioWorkspaceHeader, b.one)
		rec := httptest.NewRecorder()
		b.handlers.handleUpload(rec, req)
		var answer answer
		if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil || rec.Code != want {
			t.Fatalf("upload = %d %s, want %d", rec.Code, rec.Body, want)
		}
		if want == http.StatusOK && (answer.Kept == nil || answer.NotKept == nil) {
			t.Fatalf("a list is missing in %s", rec.Body)
		}
		return answer
	}
	if got := upload(http.StatusOK, "first", "true"); len(got.Kept) != 0 || got.NotKept.Count != 0 {
		t.Fatalf("a new file = %+v", got)
	}
	b.putOnDisk("/home/dev/one/notes.txt", "edited in the terminal")
	if got := upload(http.StatusConflict, "second", "true"); got.Code != "file_exists" || b.onDisk("/home/dev/one/notes.txt") != "edited in the terminal" {
		t.Fatalf("create_only = %+v, on disk %q", got, b.onDisk("/home/dev/one/notes.txt"))
	}
	got, second := upload(http.StatusOK, "second", ""), codehistory.SHA256([]byte("second"))
	if got.Sha != second || got.NotKept.Count != 0 || len(got.Kept) != 1 || got.Kept[0].Path != "/workspace/notes.txt" || got.Kept[0].SHA != second {
		t.Fatalf("upload = %+v", got)
	}
	b.clean()
	b.readBack(got.Kept[0].ID, "edited in the terminal")
	b.history("/workspace/notes.txt", "save", "baseline", "save")
	if got := upload(http.StatusOK, "second", ""); len(got.Kept) != 0 || got.NotKept.Count != 0 {
		t.Fatalf("the same file once more = %+v", got)
	}
	b.putOnDisk("/home/dev/one/notes.txt", "\x00\x01")
	if got := upload(http.StatusOK, "third", ""); len(got.Kept) != 0 || got.NotKept.Count != 1 || got.NotKept.Reasons["/workspace/notes.txt"] != codeStudioLossBinary {
		t.Fatalf("over a binary file = %+v", got)
	}
	if got := upload(http.StatusRequestEntityTooLarge, strings.Repeat("x", 1<<20+1), ""); got.Code != "file_too_large" || got.Limit != 1<<20 {
		t.Fatalf("too large = %+v", got)
	}
}

// downloadServer serves the route and reports every handler that has returned.
func downloadServer(t *testing.T, h codeStudioHandlers) (*httptest.Server, chan struct{}) {
	t.Helper()
	returned := make(chan struct{}, 8)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() { returned <- struct{}{} }()
		gzipMiddleware(http.HandlerFunc(h.handleDownload)).ServeHTTP(w, r)
	}))
	t.Cleanup(srv.Close)
	return srv, returned
}

func awaitDownloadEnd(t *testing.T, returned chan struct{}) {
	t.Helper()
	select {
	case <-returned:
	case <-time.After(time.Minute):
		t.Fatal("the download does not end")
	}
}

func getDownload(t *testing.T, srv *httptest.Server, path, ws string) *http.Response {
	t.Helper()
	resp, err := srv.Client().Get(srv.URL + "/api/code-studio/download?ws=" + ws + "&path=" + url.QueryEscape(path))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = resp.Body.Close() })
	return resp
}

func TestCodeStudioDownloadOverSFTP(t *testing.T) {
	b := newCodeStudioHistoryBench(t)
	files := b.countFiles()
	const name = `Übung "1"; größer.bin`
	content := bytes.Repeat([]byte("0123456789abcdef"), 1<<18) // 4 MiB, over the limit of 1 MiB
	f, err := b.disk.Create("/home/dev/one/" + name)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.ReadFrom(bytes.NewReader(content)); err != nil {
		t.Fatal(err)
	}
	_ = f.Close()
	srv, returned := downloadServer(t, b.handlers)

	resp := getDownload(t, srv, "/workspace/"+name, b.one)
	got, err := io.ReadAll(resp.Body)
	if err != nil || resp.StatusCode != http.StatusOK || resp.ContentLength != int64(len(content)) || !bytes.Equal(got, content) {
		t.Fatalf("download = %d, length %d, %d bytes, %v", resp.StatusCode, resp.ContentLength, len(got), err)
	}
	if kind, params, err := mime.ParseMediaType(resp.Header.Get("Content-Disposition")); err != nil || kind != "attachment" || params["filename"] != name {
		t.Fatalf("file name = %q from %q, %v", params["filename"], resp.Header.Get("Content-Disposition"), err)
	}
	awaitDownloadEnd(t, returned)
	if files.opened.Load() != 1 || files.open.Load() != 0 {
		t.Fatalf("%d of %d files are still open", files.open.Load(), files.opened.Load())
	}

	resp = getDownload(t, srv, "/workspace/"+name, b.one)
	if _, err := io.ReadFull(resp.Body, make([]byte, 1000)); err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	awaitDownloadEnd(t, returned)
	// Nobody waits for the host any more once the client is gone, so the file closes later.
	waitCodeStudioLSP(t, "the end of the file on the host", func() bool { return files.open.Load() == 0 })
	if files.opened.Load() != 2 {
		t.Fatalf("%d files opened", files.opened.Load())
	}
	if resp := getDownload(t, srv, "/workspace/missing.bin", b.one); resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("missing file = %d", resp.StatusCode)
	}
}

func TestCodeStudioDownloadFromTheContainer(t *testing.T) {
	docker := newRunTestDocker()
	srv, returned := downloadServer(t, codeStudioHandlers{server: testCodeStudioServerWithFakeCodeContainer(t, 1), docker: docker})
	content := bytes.Repeat([]byte{0, 255, '\n', 'x'}, 1<<20) // 4 MiB
	// The program stands for the path script: play writes its output and ends it.
	download := func(play func(p *runTestProcess)) (*http.Response, *runTestProcess) {
		t.Helper()
		started := make(chan *runTestProcess, 1)
		go func() {
			p := <-docker.started
			started <- p
			play(p)
		}()
		resp := getDownload(t, srv, "/workspace/data.bin", "")
		return resp, <-started
	}
	announce := func(p *runTestProcess, size int) { fmt.Fprintf(p.outW, "%d|1710000000\n/workspace/data.bin\x00", size) }
	ended := func(p *runTestProcess) {
		t.Helper()
		awaitDownloadEnd(t, returned)
		p.mu.Lock()
		closed := p.closed
		p.mu.Unlock()
		docker.mu.Lock()
		defer docker.mu.Unlock()
		if !closed || !slices.ContainsFunc(docker.ends, func(e codeStudioEndRequest) bool { return e.Want == p.spec.Tag }) {
			t.Fatal("the program is left behind")
		}
	}

	// A file that grows meanwhile arrives with the announced size.
	resp, p := download(func(p *runTestProcess) {
		announce(p, len(content))
		_, _ = p.outW.Write(content)
		_, _ = io.WriteString(p.outW, "added later")
		p.finish(0, nil)
	})
	got, err := io.ReadAll(resp.Body)
	if err != nil || resp.ContentLength != int64(len(content)) || !bytes.Equal(got, content) {
		t.Fatalf("download = length %d, %d bytes, %v", resp.ContentLength, len(got), err)
	}
	ended(p)
	if want := codeStudioPathCommand("stream", "/workspace/data.bin"); !slices.Equal(p.spec.Argv, want) {
		t.Fatalf("command = %q", p.spec.Argv[3:])
	}

	resp, p = download(func(p *runTestProcess) { // the client leaves while the program waits
		announce(p, len(content))
		_, _ = p.outW.Write(content[:100_000])
	})
	if _, err := io.ReadFull(resp.Body, make([]byte, 1)); err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	ended(p)

	resp, p = download(func(p *runTestProcess) { // the program breaks off
		announce(p, len(content))
		_, _ = p.outW.Write(content[:100_000])
		p.finish(1, nil)
	})
	if got, err := io.ReadAll(resp.Body); err == nil {
		t.Fatalf("%d of %d bytes look like the whole file", len(got), len(content))
	}
	ended(p)

	resp, p = download(func(p *runTestProcess) {
		_, _ = io.WriteString(p.errW, "[Errno 2] No such file or directory: 'data.bin'\n")
		p.finish(2, nil)
	})
	if body, _ := io.ReadAll(resp.Body); resp.StatusCode != http.StatusBadRequest || !strings.Contains(string(body), "file_not_found") {
		t.Fatalf("missing file = %d %s", resp.StatusCode, body)
	}
	ended(p)
}
