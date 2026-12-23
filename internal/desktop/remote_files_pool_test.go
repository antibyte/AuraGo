package desktop

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/inventory"
)

// setRemotePool shortens pool settings for one test.
func setRemotePool[T any](t *testing.T, variable *T, value T) {
	t.Helper()
	previous := *variable
	*variable = value
	t.Cleanup(func() {
		remoteConns.closeIdle()
		*variable = previous
	})
}

func idleCount() int {
	remoteConns.mu.Lock()
	defer remoteConns.mu.Unlock()
	return len(remoteConns.idle)
}

func waitFor(t *testing.T, what string, ok func() bool) {
	t.Helper()
	for deadline := time.Now().Add(5 * time.Second); !ok(); time.Sleep(5 * time.Millisecond) {
		if time.Now().After(deadline) {
			t.Fatal("timed out waiting for " + what)
		}
	}
}

func (e *sftpTestEnv) open(t *testing.T, ctx context.Context, id string) remoteFS {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/x", nil).WithContext(ctx)
	fsys, err := openRemoteFS(req, id, newRemoteFilesDeps(e.db, e.vault, e.logger, nil))
	if err != nil {
		t.Fatal(err)
	}
	return fsys
}

// ---- 5. connection reuse ----

func TestRemotePoolReusesAndChecksTheTarget(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	e.write(t, "/home/u/a", "a")
	list := HandleSFTPList(e.db, e.vault, e.logger)
	base := e.auths.Load() // the direct test client
	logins := func(want int32) {
		t.Helper()
		if got := e.auths.Load() - base; got != want {
			t.Fatalf("logins = %d, want %d", got, want)
		}
	}
	ok := func() {
		t.Helper()
		wantStatus(t, e.get(t, list, url.Values{"path": {"/"}}), 200, "")
	}

	ok()
	ok()
	wantStatus(t, e.get(t, HandleSFTPDownload(e.db, e.vault, e.logger), url.Values{"path": {"a"}}), 200, "")
	wantStatus(t, e.get(t, list, url.Values{"path": {"/nope"}}), 404, codeRemoteNotFound) // a file status keeps it
	wantStatus(t, e.upload(t, "u", "device_id", "ssh1", "remote_path", "up"), 200, "")
	logins(1)

	// Probe after a longer pause: the test server answers, the login stays.
	setRemotePool(t, &remotePoolProbeAfter, time.Duration(0))
	ok()
	ok()
	logins(1)
}

func TestRemotePoolChangedTargetDialsAgain(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	list := HandleSFTPList(e.db, e.vault, e.logger)
	q := func() url.Values { return url.Values{"path": {"/"}} }
	base := e.auths.Load()
	wantStatus(t, e.get(t, list, q()), 200, "")

	// A changed password is used at once; the old connection is closed.
	if err := e.vault.WriteSecret("files/pw", "wrong"); err != nil {
		t.Fatal(err)
	}
	if rec := e.get(t, list, q()); rec.Code != http.StatusBadGateway {
		t.Fatalf("changed password reused the connection: %d %s", rec.Code, rec.Body.String())
	}
	if idleCount() != 0 {
		t.Fatal("old connection still pooled")
	}
	if err := e.vault.WriteSecret("files/pw", filesTestPassword); err != nil {
		t.Fatal(err)
	}
	wantStatus(t, e.get(t, list, q()), 200, "")
	before := e.auths.Load()

	// A changed host (same server, other name) is another target.
	device, err := inventory.GetDeviceByID(e.db, "ssh1")
	if err != nil {
		t.Fatal(err)
	}
	device.IPAddress = "localhost"
	if err := inventory.UpdateDevice(e.db, device); err != nil {
		t.Fatal(err)
	}
	if rec := e.get(t, list, q()); rec.Code == http.StatusOK && e.auths.Load() == before {
		t.Fatal("changed host reused the connection")
	}
	if idleCount() > 1 {
		t.Fatalf("idle = %d", idleCount())
	}

	// A deleted credential or device is refused and drops the connection.
	device.IPAddress = "127.0.0.1"
	if err := inventory.UpdateDevice(e.db, device); err != nil {
		t.Fatal(err)
	}
	wantStatus(t, e.get(t, list, q()), 200, "")
	if err := e.vault.DeleteSecret("files/pw"); err != nil {
		t.Fatal(err)
	}
	if rec := e.get(t, list, q()); rec.Code != http.StatusConflict || !strings.Contains(rec.Body.String(), `"code":"ssh_credential_unavailable"`) || idleCount() != 0 {
		t.Fatalf("deleted secret: %d idle=%d", rec.Code, idleCount())
	}
	if err := e.vault.WriteSecret("files/pw", filesTestPassword); err != nil {
		t.Fatal(err)
	}
	wantStatus(t, e.get(t, list, q()), 200, "")
	if err := inventory.DeleteDevice(e.db, "ssh1"); err != nil {
		t.Fatal(err)
	}
	if rec := e.get(t, list, q()); rec.Code != http.StatusBadGateway || idleCount() != 0 {
		t.Fatalf("deleted device: %d idle=%d", rec.Code, idleCount())
	}
	if e.auths.Load() == base {
		t.Fatal("no login counted")
	}
}

func TestRemotePoolExclusiveLeasesCancelAndLimits(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	base := e.auths.Load()
	ctx := context.Background()

	// Parallel requests get their own connection.
	a, b, c := e.open(t, ctx, "ssh1"), e.open(t, ctx, "ssh1"), e.open(t, ctx, "ssh1")
	if got := e.auths.Load() - base; got != 3 {
		t.Fatalf("parallel logins = %d", got)
	}
	if a.(*remoteLease).conn == b.(*remoteLease).conn || b.(*remoteLease).conn == c.(*remoteLease).conn {
		t.Fatal("a connection was leased twice")
	}
	a.Close()
	b.Close()
	c.Close()
	c.Close() // releasing twice must not pool twice
	if idleCount() != remotePoolMaxIdlePerDevice {
		t.Fatalf("idle per device = %d", idleCount())
	}

	// A cancelled request does not return its connection, whether or not the
	// cancel handler ran before the release.
	remoteConns.closeIdle()
	for _, wait := range []bool{true, false} {
		reqCtx, cancel := context.WithCancel(ctx)
		lease := e.open(t, reqCtx, "ssh1")
		cancel()
		if wait {
			waitFor(t, "cancel close", func() bool {
				_, err := lease.(*remoteLease).conn.fsys.ReadDir(ctx, ".")
				return err != nil
			})
		}
		lease.Close()
		if idleCount() != 0 {
			t.Fatalf("cancelled request returned its connection (wait=%v)", wait)
		}
	}

	// An error that is no file status keeps the connection out of the pool.
	lease := e.open(t, ctx, "ssh1")
	lease.(*remoteLease).note(io.EOF)
	lease.Close()
	if idleCount() != 0 {
		t.Fatal("broken connection pooled")
	}

	// The total is bounded, the longest idle connection goes first.
	setRemotePool(t, &remotePoolMaxIdleTotal, 2)
	for _, id := range []string{"d2", "d3"} {
		e.addSSHDevice(t, id)
	}
	for _, id := range []string{"ssh1", "d2", "d3"} {
		e.open(t, ctx, id).Close()
	}
	remoteConns.mu.Lock()
	var ids []string
	for _, conn := range remoteConns.idle {
		ids = append(ids, conn.deviceID)
	}
	remoteConns.mu.Unlock()
	if strings.Join(ids, ",") != "d2,d3" {
		t.Fatalf("idle devices = %v", ids)
	}
}

func TestRemotePoolDropsDeadIdleAndOldConnections(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	list := HandleSFTPList(e.db, e.vault, e.logger)
	call := func() {
		t.Helper()
		wantStatus(t, e.get(t, list, url.Values{"path": {"/"}}), 200, "")
	}

	// A dead connection leaves the pool on its own and is replaced.
	call()
	e.killConnections()
	waitFor(t, "dead connection to leave", func() bool { return idleCount() == 0 })
	before := e.auths.Load()
	call()
	if e.auths.Load() != before+1 {
		t.Fatal("dead connection not replaced")
	}

	// Idle timeout closes without another request.
	remoteConns.closeIdle()
	setRemotePool(t, &remotePoolIdleTimeout, 50*time.Millisecond)
	lease := e.open(t, context.Background(), "ssh1")
	fsys := lease.(*remoteLease).conn.fsys
	lease.Close()
	waitFor(t, "idle timeout", func() bool { return idleCount() == 0 })
	waitFor(t, "closed connection", func() bool {
		_, err := fsys.ReadDir(context.Background(), ".")
		return err != nil
	})

	// The maximum age ends a connection however busy it was.
	setRemotePool(t, &remotePoolIdleTimeout, time.Hour)
	setRemotePool(t, &remotePoolMaxAge, 20*time.Millisecond)
	call()
	waitFor(t, "over-age connection to go", func() bool { return idleCount() == 0 })
}

type probedFS struct {
	remoteFS
	closed atomic.Bool
}

func (f *probedFS) Close() error { f.closed.Store(true); return nil }

func TestRemotePoolFailedOrHungProbeClosesTheConnection(t *testing.T) {
	resetFileAccessGlobals(t)
	setRemotePool(t, &remotePoolProbeAfter, time.Duration(0))
	setRemotePool(t, &remotePoolProbeTimeout, 30*time.Millisecond)
	for name, probe := range map[string]func(context.Context) error{
		"failed": func(context.Context) error { return errors.New("gone") },
		"hung":   func(ctx context.Context) error { <-ctx.Done(); return ctx.Err() },
	} {
		fsys := &probedFS{}
		remoteConns.put(&pooledRemote{fsys: fsys, probe: probe, deviceID: name, created: time.Now()})
		time.Sleep(time.Millisecond)
		if remoteConns.take(context.Background(), name, remoteFingerprint{}) != nil || !fsys.closed.Load() {
			t.Fatalf("%s probe: connection survived", name)
		}
	}
}

func TestRemoteFingerprintSeparatesFields(t *testing.T) {
	a := fingerprintTarget(fileTarget{Host: "ab", Username: "c"})
	if a != fingerprintTarget(fileTarget{Host: "ab", Username: "c"}) {
		t.Fatal("not stable")
	}
	for _, other := range []fileTarget{
		{Host: "a", Username: "bc"}, {Host: "ab", Username: "c", Secret: []byte("x")},
		{Host: "ab", Username: "c", Port: 1}, {Host: "ab", Username: "c", Domain: "d"},
		{Host: "ab", Username: "c", Share: "s"}, {Host: "ab", Username: "c", Backend: "smb"},
	} {
		if fingerprintTarget(other) == a {
			t.Fatalf("collision with %+v", other)
		}
	}
}

// ---- 6. RDP ----

func TestRemoteFilesRDPRootAndStrongCallerWithPooledConnection(t *testing.T) {
	f := newFilesFixture(t)
	f.writeKnownHosts(t, f.hostKey)
	f.addRDPDevice(t, "rdp1", &inventory.FileAccess{Mode: "sftp", SFTPPort: f.port()}, "files/pw")
	strong := true
	opts := RemoteFilesOptions{AllowStoredRDPSecret: func(*http.Request) bool { return strong }}
	list := HandleSFTPList(f.db, f.vault, f.logger, opts)

	rec := doList(t, list, "rdp1")
	wantStatus(t, rec, 200, "")
	if !strings.Contains(rec.Body.String(), `"roots":["home"]`) || idleCount() != 1 {
		t.Fatalf("rdp list: %s idle=%d", rec.Body.String(), idleCount())
	}
	req := httptest.NewRequest(http.MethodGet, "/x?device_id=rdp1&path=/&root=filesystem", nil)
	rec = httptest.NewRecorder()
	list(rec, req)
	wantStatus(t, rec, 403, codeRootNotAvailable)

	strong = false
	wantStatus(t, doList(t, list, "rdp1"), 403, codeFileAccessAdmin)
	strong = true
	if err := inventory.SetDeviceFileAccess(f.db, "rdp1", inventory.FileAccess{Mode: "off"}); err != nil {
		t.Fatal(err)
	}
	wantStatus(t, doList(t, list, "rdp1"), 403, codeFileAccessDisabled)
	if idleCount() != 0 {
		t.Fatal("switching file access off kept the connection")
	}
}

// ---- 7. streaming upload ----

// uploadForTest builds the form: before, the file, then after.
func uploadForTest(t *testing.T, content string, before, after []string) (*bytes.Buffer, string) {
	t.Helper()
	body := &bytes.Buffer{}
	form := multipart.NewWriter(body)
	write := func(fields []string) {
		for i := 0; i+1 < len(fields); i += 2 {
			if err := form.WriteField(fields[i], fields[i+1]); err != nil {
				t.Fatal(err)
			}
		}
	}
	write(before)
	file, err := form.CreateFormFile("file", "name.bin")
	if err != nil {
		t.Fatal(err)
	}
	_, _ = io.WriteString(file, content)
	write(after)
	if err := form.Close(); err != nil {
		t.Fatal(err)
	}
	return body, form.FormDataContentType()
}

func TestRemoteUploadFieldOrderAndIncompleteBodies(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	spool := t.TempDir()
	t.Setenv("TMPDIR", spool)
	t.Setenv("TMP", spool)
	t.Setenv("TEMP", spool)
	e.write(t, "/home/u/keep", "keep")
	send := func(body []byte, contentType string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/x?device_id=ssh1", bytes.NewReader(body))
		req.Header.Set("Content-Type", contentType)
		rec := httptest.NewRecorder()
		HandleSFTPUpload(e.db, e.vault, e.logger)(rec, req)
		return rec
	}

	// File first (other API clients): spooled, then handled the same way.
	body, ct := uploadForTest(t, "spooled", nil, []string{"device_id", "ssh1", "remote_path", "dir/", "root", "filesystem"})
	if err := e.client.MkdirAll("/dir"); err != nil {
		t.Fatal(err)
	}
	wantStatus(t, send(body.Bytes(), ct), 200, "")
	if e.read(t, "/dir/name.bin") != "spooled" {
		t.Fatal("spooled upload")
	}
	body, ct = uploadForTest(t, "x", nil, []string{"device_id", "ssh1", "remote_path", "keep", "overwrite", "false"})
	wantStatus(t, send(body.Bytes(), ct), 409, codeDestinationExists)

	// A steering field after a streamed file must not be ignored.
	for _, late := range [][]string{{"overwrite", "false"}, {"root", "filesystem"}} {
		body, ct = uploadForTest(t, "x", []string{"device_id", "ssh1", "remote_path", "keep"}, late)
		rec := send(body.Bytes(), ct)
		if rec.Code != 400 || !strings.Contains(rec.Body.String(), "before the file") {
			t.Fatalf("late %s: %d %s", late[0], rec.Code, rec.Body.String())
		}
	}
	// A body cut inside the file, or right after it, commits nothing.
	body, ct = uploadForTest(t, strings.Repeat("y", 200_000), []string{"device_id", "ssh1", "remote_path", "keep"}, []string{"note", "n"})
	full := body.Bytes()
	for _, cut := range []int{len(full) / 2, len(full) - 60, bytes.Index(full, []byte(`name="note"`)) - 40} {
		rec := send(full[:cut], ct)
		if rec.Code != 400 {
			t.Fatalf("cut at %d of %d: %d %s", cut, len(full), rec.Code, rec.Body.String())
		}
	}
	wantStatus(t, send(full, "text/plain"), 400, "")
	body, ct = uploadForTest(t, "x", []string{"device_id", "ssh1", "remote_path", "keep", "overwrite", "maybe"}, nil)
	wantStatus(t, send(body.Bytes(), ct), 400, "")
	body, ct = uploadForTest(t, "x", []string{"device_id", "ssh1", "remote_path", "keep", "root", "nope"}, nil)
	wantStatus(t, send(body.Bytes(), ct), 400, codeInvalidRoot)

	if e.read(t, "/home/u/keep") != "keep" || e.names(t, "/home/u") != "keep" {
		t.Fatalf("directory = %q", e.names(t, "/home/u"))
	}
	if left, err := os.ReadDir(spool); err != nil || len(left) != 0 {
		t.Fatalf("spool files left: %v %v", left, err)
	}
}

func TestRemoteUploadOverHTTPConflictAndOversize(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	e.write(t, "/home/u/keep", "keep")
	server := httptest.NewServer(HandleSFTPUpload(e.db, e.vault, e.logger))
	defer server.Close()
	for _, tc := range []struct {
		path   string
		size   int
		status int
		code   string
	}{
		{"keep", 20 << 20, 409, codeDestinationExists},
		{"big", int(maxSFTPUploadBytes) + 1024, 413, codeUploadTooLarge},
	} {
		body, ct := uploadForTest(t, strings.Repeat("z", tc.size), []string{"device_id", "ssh1", "remote_path", tc.path, "overwrite", "false"}, nil)
		for _, chunked := range []bool{false, true} {
			var reader io.Reader = bytes.NewReader(body.Bytes())
			if chunked {
				reader = io.MultiReader(reader) // hides the length
			}
			resp, err := http.Post(server.URL, ct, reader)
			if err != nil {
				t.Fatalf("size %d chunked %v: %v", tc.size, chunked, err)
			}
			data, _ := io.ReadAll(resp.Body)
			resp.Body.Close()
			if resp.StatusCode != tc.status || !strings.Contains(string(data), `"`+tc.code+`"`) {
				t.Fatalf("size %d chunked %v: %d %s", tc.size, chunked, resp.StatusCode, data)
			}
		}
	}
	if e.read(t, "/home/u/keep") != "keep" || e.names(t, "/home/u") != "keep" {
		t.Fatalf("directory = %q", e.names(t, "/home/u"))
	}
}

// An aborted browser upload cancels the request context while the temporary
// file exists; it must still be removed.
func TestRemoteUploadAbortLeavesNothingBehind(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	e.write(t, "/home/u/keep", "keep")
	done := make(chan struct{}, 1)
	h := HandleSFTPUpload(e.db, e.vault, e.logger)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() { done <- struct{}{} }()
		h(w, r)
	}))
	defer server.Close()

	body, ct := uploadForTest(t, strings.Repeat("q", 4<<20), []string{"device_id", "ssh1", "remote_path", "keep"}, nil)
	conn, err := net.Dial("tcp", server.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	w := bufio.NewWriter(conn)
	fmt.Fprintf(w, "POST / HTTP/1.1\r\nHost: x\r\nContent-Type: %s\r\nContent-Length: %d\r\n\r\n", ct, body.Len())
	_, _ = w.Write(body.Bytes()[:1<<20])
	if err := w.Flush(); err != nil {
		t.Fatal(err)
	}
	waitFor(t, "the temporary file", func() bool { return strings.Contains(e.names(t, "/home/u"), ".part") })
	_ = conn.Close()
	select {
	case <-done:
	case <-time.After(20 * time.Second):
		t.Fatal("handler did not return")
	}
	if got := e.names(t, "/home/u"); got != "keep" || e.read(t, "/home/u/keep") != "keep" {
		t.Fatalf("after abort: %q", got)
	}
	if idleCount() != 0 {
		t.Fatal("the aborted request returned its connection")
	}
}

// The body is read at the speed of the remote host, so the server's read
// timeout must not end a slow upload, over HTTP/1.1 and HTTP/2.
func TestRemoteUploadOutlivesServerReadTimeout(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	for _, h2 := range []bool{false, true} {
		server := httptest.NewUnstartedServer(HandleSFTPUpload(e.db, e.vault, e.logger))
		server.Config.ReadTimeout = 300 * time.Millisecond
		if h2 {
			server.EnableHTTP2 = true
			server.StartTLS()
		} else {
			server.Start()
		}
		defer server.Close()

		body, ct := uploadForTest(t, strings.Repeat("s", 1<<20), []string{"device_id", "ssh1", "remote_path", "slow"}, nil)
		full := body.Bytes()
		pr, pw := io.Pipe()
		go func() {
			for i := 0; i < 8; i++ {
				_, _ = pw.Write(full[i*len(full)/8 : (i+1)*len(full)/8])
				time.Sleep(100 * time.Millisecond)
			}
			_ = pw.Close()
		}()
		resp, err := server.Client().Post(server.URL, ct, pr)
		if err != nil {
			t.Fatalf("h2=%v: %v", h2, err)
		}
		data, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if (resp.ProtoMajor == 2) != h2 || resp.StatusCode != 200 || len(e.read(t, "/home/u/slow")) != 1<<20 {
			t.Fatalf("h2=%v: %s %d %s", h2, resp.Proto, resp.StatusCode, data)
		}
	}
}
