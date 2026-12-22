package desktop

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path"
	"sort"
	"strings"
	"sync"
	"testing"

	"github.com/pkg/sftp"
)

// modeHandlers is the in-memory SFTP server with working permission bits (the
// library's ignores chmod). It records chmods and first writes in order.
type modeHandlers struct {
	inner sftp.Handlers

	mu     sync.Mutex
	modes  map[string]os.FileMode
	events []string
	// noChmod refuses permission changes; newMode is then what new files get.
	noChmod bool
	newMode os.FileMode
}

func newModeHandlers() (*modeHandlers, sftp.Handlers) {
	m := &modeHandlers{inner: sftp.InMemHandler(), modes: map[string]os.FileMode{}}
	return m, sftp.Handlers{FileGet: m.inner.FileGet, FilePut: m, FileCmd: m, FileList: m}
}

func (m *modeHandlers) log(event string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.events = append(m.events, event)
}

type loggedWriterAt struct {
	io.WriterAt
	once func()
}

func (w *loggedWriterAt) WriteAt(p []byte, off int64) (int, error) {
	w.once()
	return w.WriterAt.WriteAt(p, off)
}

func (m *modeHandlers) Filewrite(r *sftp.Request) (io.WriterAt, error) {
	w, err := m.inner.FilePut.Filewrite(r)
	if err != nil {
		return nil, err
	}
	name := r.Filepath
	m.mu.Lock()
	if m.noChmod {
		m.modes[name] = m.newMode
	}
	m.mu.Unlock()
	// The in-memory file copies itself on every growth, far too slow for 50 MiB.
	if strings.Contains(name, "/.big.aurago-") {
		return discardAt{}, nil
	}
	return &loggedWriterAt{WriterAt: w, once: sync.OnceFunc(func() { m.log("data " + name) })}, nil
}

type discardAt struct{}

func (discardAt) WriteAt(p []byte, _ int64) (int, error) { return len(p), nil }

func (m *modeHandlers) move(from, to string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	mode, ok := m.modes[from]
	delete(m.modes, from)
	delete(m.modes, to)
	if ok {
		m.modes[to] = mode
	}
}

func (m *modeHandlers) Filecmd(r *sftp.Request) error {
	if r.Method == "Setstat" && r.AttrFlags().Permissions {
		m.mu.Lock()
		if m.noChmod {
			m.mu.Unlock()
			return sftp.ErrSSHFxOpUnsupported
		}
		m.modes[r.Filepath] = os.FileMode(r.Attributes().Mode) & os.ModePerm
		m.events = append(m.events, "chmod "+r.Filepath)
		m.mu.Unlock()
		return nil
	}
	if err := m.inner.FileCmd.Filecmd(r); err != nil {
		return err
	}
	if r.Method == "Rename" {
		m.move(r.Filepath, r.Target)
	}
	return nil
}

func (m *modeHandlers) PosixRename(r *sftp.Request) error {
	if err := m.inner.FileCmd.(sftp.PosixRenameFileCmder).PosixRename(r); err != nil {
		return err
	}
	m.move(r.Filepath, r.Target)
	return nil
}

type modeInfo struct {
	os.FileInfo
	mode os.FileMode
}

func (i modeInfo) Mode() os.FileMode { return i.mode }
func (i modeInfo) Sys() any          { return nil }

type modeList []os.FileInfo

func (l modeList) ListAt(out []os.FileInfo, off int64) (int, error) {
	if off >= int64(len(l)) {
		return 0, io.EOF
	}
	n := copy(out, l[off:])
	if n < len(out) {
		return n, io.EOF
	}
	return n, nil
}

// withModes overrides the permissions of a single-entry answer.
func (m *modeHandlers) withModes(r *sftp.Request, l sftp.ListerAt, err error) (sftp.ListerAt, error) {
	if err != nil || r.Method == "List" {
		return l, err
	}
	out := make([]os.FileInfo, 1)
	if n, _ := l.ListAt(out, 0); n != 1 {
		return l, nil
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	mode := out[0].Mode()
	if perm, ok := m.modes[r.Filepath]; ok {
		mode = mode&^os.ModePerm | perm
	}
	return modeList{modeInfo{out[0], mode}}, nil
}

func (m *modeHandlers) Filelist(r *sftp.Request) (sftp.ListerAt, error) {
	l, err := m.inner.FileList.Filelist(r)
	return m.withModes(r, l, err)
}

func (m *modeHandlers) Lstat(r *sftp.Request) (sftp.ListerAt, error) {
	l, err := m.inner.FileList.(sftp.LstatFileLister).Lstat(r)
	return m.withModes(r, l, err)
}

func (m *modeHandlers) Readlink(p string) (string, error) {
	return m.inner.FileList.(sftp.ReadlinkFileLister).Readlink(p)
}

// ---- helpers ----

// sftpTestEnv is a device "ssh1" on a test server whose home is home.
type sftpTestEnv struct {
	*filesFixture
	modes  *modeHandlers
	client *sftp.Client // direct view of the server, bypassing the rules
}

func newSFTPTestEnv(t *testing.T, home string) *sftpTestEnv {
	t.Helper()
	modes, handlers := newModeHandlers()
	f := newFilesFixtureWith(t, handlers, sftp.WithStartDirectory(home))
	f.writeKnownHosts(t, f.hostKey)
	f.addSSHDevice(t, "ssh1")
	client, cleanup, err := connectSFTP("ssh1", f.db, f.vault, f.logger)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(cleanup)
	if err := client.MkdirAll(home); err != nil {
		t.Fatal(err)
	}
	return &sftpTestEnv{filesFixture: f, modes: modes, client: client}
}

func (e *sftpTestEnv) write(t *testing.T, p, content string) {
	t.Helper()
	if err := e.client.MkdirAll(path.Dir(p)); err != nil {
		t.Fatal(err)
	}
	f, err := e.client.Create(p)
	if err != nil {
		t.Fatalf("create %s: %v", p, err)
	}
	if _, err := io.WriteString(f, content); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
}

func (e *sftpTestEnv) read(t *testing.T, p string) string {
	t.Helper()
	f, err := e.client.Open(p)
	if err != nil {
		t.Fatalf("open %s: %v", p, err)
	}
	defer f.Close()
	data, err := io.ReadAll(f)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func (e *sftpTestEnv) names(t *testing.T, dir string) string {
	t.Helper()
	infos, err := e.client.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	names := []string{}
	for _, info := range infos {
		names = append(names, info.Name())
	}
	sort.Strings(names)
	return strings.Join(names, ",")
}

type handlerFactory = func(string, ...RemoteFilesOptions) http.HandlerFunc

func (e *sftpTestEnv) get(t *testing.T, h http.HandlerFunc, query url.Values) *httptest.ResponseRecorder {
	t.Helper()
	query.Set("device_id", "ssh1")
	rec := httptest.NewRecorder()
	h(rec, httptest.NewRequest(http.MethodGet, "/x?"+query.Encode(), nil))
	return rec
}

func (e *sftpTestEnv) post(t *testing.T, h http.HandlerFunc, payload map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	payload["device_id"] = "ssh1"
	body, err := json.Marshal(payload)
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	h(rec, httptest.NewRequest(http.MethodPost, "/x?device_id=ssh1", bytes.NewReader(body)))
	return rec
}

// upload sends the fields in the given order followed by the file.
func (e *sftpTestEnv) upload(t *testing.T, content string, fields ...string) *httptest.ResponseRecorder {
	t.Helper()
	body, contentType := uploadForTest(t, content, fields, nil)
	req := httptest.NewRequest(http.MethodPost, "/x?device_id=ssh1", body)
	req.Header.Set("Content-Type", contentType)
	rec := httptest.NewRecorder()
	HandleSFTPUpload(e.db, e.vault, e.logger)(rec, req)
	return rec
}

func wantStatus(t *testing.T, rec *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	got := ""
	var body map[string]any
	if json.Unmarshal(rec.Body.Bytes(), &body) == nil {
		got, _ = body["code"].(string)
	}
	if rec.Code != status || got != code {
		t.Fatalf("answer %d %s, want %d %q", rec.Code, rec.Body.String(), status, code)
	}
}

// ---- 1. path rule ----

func TestRemotePathNormalisationPerRoot(t *testing.T) {
	const refused = "!"
	for _, tc := range []struct{ raw, home, filesystem string }{
		{"/", ".", "/"},
		{"//", ".", "/"},
		{"/var/log", "var/log", "/var/log"},
		{"var/log/", "var/log", "/var/log"},
		{"~/dev", refused, refused},
		{"/dev", "dev", "/dev"},
		{"/etc/shadow", "etc/shadow", "/etc/shadow"},
		{"/C:/Users", refused, "/C:/Users"},
		{"/C:", refused, "/C:"},
		{`\C:\Users`, refused, "/C:/Users"},
		{"C:/Users", refused, refused},
		{"./C:/Users", refused, refused},
		{"/C:x", refused, refused},
		{"//server/share", refused, refused},
		{"/var/../etc", refused, refused},
		{"", refused, refused},
	} {
		for filesystem, want := range map[bool]string{false: tc.home, true: tc.filesystem} {
			got, err := normalizeSFTPRemotePath(tc.raw, filesystem)
			if err != nil {
				got = refused
			}
			if got != want {
				t.Errorf("normalizeSFTPRemotePath(%q, %v) = %q, want %q (%v)", tc.raw, filesystem, got, want, err)
			}
		}
	}
}

func TestRemoteSystemFolderRule(t *testing.T) {
	for _, tc := range []struct {
		p, home string
		blocked bool
	}{
		{".", "/home/u", false},
		{"dev", "/home/u", false}, // ~/dev
		{"run/x", "/home/u", false},
		{"etc", "/home/u", false},
		{"/var/log", "/home/u", false},
		{"/etc", "/home/u", true},
		{"/etc/shadow", "/home/u", true},
		{"/root/.ssh/id_rsa", "/home/u", true},
		{"/var/run/x", "/home/u", true},
		{"/run", "/home/u", true},
		{"/proc/1", "/home/u", true},
		{"/etcetera", "/home/u", false},
		{"/home/u/etc", "/home/u", false},
		{".", "/root", false},
		{"/root/x", "/root", false},
		{"/rootfs", "/root", false},
		{"/etc/shadow", "/root", true},
		{"/etc", "/", true},
		{"etc/passwd", "/", true},
		{"dev", "/", true},
		{"/var/log", "/", false},
		{"dev", "", true}, // unknown home: the old, stricter check
		{"etc/passwd", "", true},
		{"docs", "", false},
		{"../x", "", true},
		{"/root/x", "", true},
		{"/C:/Windows", "/C:/Users/u", false},
		{"/ETC/shadow", "/home/u", true}, // macOS ignores case
		{"/Var/Run/x", "/home/u", true},
		{"/private/etc/hosts", "/home/u", true},
		{"/Private/Var/Run", "/home/u", true},
		{"/private/tmp/x", "/home/u", false},
		{"/Root/x", "/root", true}, // the home comparison does not ignore case
	} {
		err := checkSystemFolder(tc.p, tc.home)
		if (err != nil) != tc.blocked {
			t.Errorf("checkSystemFolder(%q, %q) = %v, blocked want %v", tc.p, tc.home, err, tc.blocked)
		}
	}
	if got := hiddenSiblingPath("/name", ".part"); path.Dir(got) != "/" || !strings.HasPrefix(got, "/.name.aurago-") {
		t.Errorf("sibling below / = %q", got)
	}
	if got := hiddenSiblingPath("name", ".part"); strings.Contains(got, "/") {
		t.Errorf("relative sibling = %q", got)
	}
}

func TestRemoteFilesRootsOverSFTP(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	e.write(t, "/home/u/dev/a.txt", "a")
	e.write(t, "/etc/shadow", "s")
	e.write(t, "/root/.ssh/id_rsa", "k")
	e.write(t, "/var/log/syslog", "log")
	list := HandleSFTPList(e.db, e.vault, e.logger)

	rec := e.get(t, list, url.Values{"path": {"/var/log"}, "root": {"filesystem"}})
	wantStatus(t, rec, 200, "")
	body := decodeBody(t, rec)
	if body["root"] != "filesystem" || body["root_label"] != "/" || body["upload_max_bytes"] != float64(50<<20) ||
		!strings.Contains(rec.Body.String(), `"roots":["home","filesystem"]`) || !strings.Contains(rec.Body.String(), "syslog") {
		t.Fatalf("filesystem list: %s", rec.Body.String())
	}
	t.Logf("list answer: %s", rec.Body.String())
	rec = e.get(t, list, url.Values{"path": {"/dev"}}) // ~/dev
	wantStatus(t, rec, 200, "")
	if body := decodeBody(t, rec); body["root"] != "home" || body["root_label"] != "~" || !strings.Contains(rec.Body.String(), "a.txt") {
		t.Fatalf("home list: %s", rec.Body.String())
	}
	for _, p := range []string{"/etc", "/etc/shadow", "/root/.ssh/id_rsa", "/proc"} {
		q := url.Values{"path": {p}, "root": {"filesystem"}}
		wantStatus(t, e.get(t, HandleSFTPStat(e.db, e.vault, e.logger), q), 403, codePathBlocked)
		wantStatus(t, e.get(t, HandleSFTPDownload(e.db, e.vault, e.logger), q), 403, codePathBlocked)
		wantStatus(t, e.get(t, list, q), 403, codePathBlocked)
		wantStatus(t, e.post(t, HandleSFTPDelete(e.db, e.vault, e.logger), map[string]any{"path": p, "root": "filesystem"}), 403, codePathBlocked)
		wantStatus(t, e.post(t, HandleSFTPMkdir(e.db, e.vault, e.logger), map[string]any{"path": p + "/new", "root": "filesystem"}), 403, codePathBlocked)
	}
	for _, payload := range []map[string]any{
		{"src_path": "/etc/shadow", "dst_path": "/home/u/stolen"},
		{"src_path": "/home/u/dev/a.txt", "dst_path": "/etc/a.txt"},
	} {
		payload["root"] = "filesystem"
		wantStatus(t, e.post(t, HandleSFTPCopy(e.db, e.vault, e.logger), payload), 403, codePathBlocked)
		wantStatus(t, e.post(t, HandleSFTPMove(e.db, e.vault, e.logger), payload), 403, codePathBlocked)
	}
	wantStatus(t, e.upload(t, "x", "device_id", "ssh1", "remote_path", "/etc/new", "root", "filesystem"), 403, codePathBlocked)
	if e.read(t, "/etc/shadow") != "s" || e.names(t, "/etc") != "shadow" {
		t.Fatal("a blocked folder changed")
	}

	wantStatus(t, e.get(t, list, url.Values{"path": {"/"}, "root": {"all"}}), 400, codeInvalidRoot)
	wantStatus(t, e.get(t, list, url.Values{"path": {"/nope"}}), 404, codeRemoteNotFound)
	wantStatus(t, e.upload(t, "x", "device_id", "ssh1", "remote_path", "nope/x"), 404, codeRemoteNotFound)
}

func TestRemoteFilesHomeExceptionAndRootHome(t *testing.T) {
	t.Run("root account", func(t *testing.T) {
		e := newSFTPTestEnv(t, "/root")
		e.write(t, "/root/a", "a")
		list := HandleSFTPList(e.db, e.vault, e.logger)
		wantStatus(t, e.get(t, list, url.Values{"path": {"/"}}), 200, "")
		wantStatus(t, e.get(t, list, url.Values{"path": {"/root"}, "root": {"filesystem"}}), 200, "")
		wantStatus(t, e.get(t, list, url.Values{"path": {"/etc"}, "root": {"filesystem"}}), 403, codePathBlocked)
	})
	t.Run("home is /", func(t *testing.T) {
		e := newSFTPTestEnv(t, "/")
		e.write(t, "/etc/x", "x")
		list := HandleSFTPList(e.db, e.vault, e.logger)
		wantStatus(t, e.get(t, list, url.Values{"path": {"/"}}), 200, "")
		wantStatus(t, e.get(t, list, url.Values{"path": {"/etc"}}), 403, codePathBlocked)
		wantStatus(t, e.get(t, list, url.Values{"path": {"/etc"}, "root": {"filesystem"}}), 403, codePathBlocked)
	})
	t.Run("home unknown", func(t *testing.T) {
		modes, handlers := newModeHandlers()
		handlers.FileList = noRealPath{modes}
		f := newFilesFixtureWith(t, handlers)
		f.writeKnownHosts(t, f.hostKey)
		f.addSSHDevice(t, "ssh1")
		e := &sftpTestEnv{filesFixture: f}
		list := HandleSFTPList(f.db, f.vault, f.logger)
		wantStatus(t, e.get(t, list, url.Values{"path": {"/"}}), 200, "")
		wantStatus(t, e.get(t, list, url.Values{"path": {"/dev"}}), 403, codePathBlocked)
		wantStatus(t, e.get(t, list, url.Values{"path": {"/root"}, "root": {"filesystem"}}), 403, codePathBlocked)
		// Changes keep the textual rule alone, the stricter one of an unknown home.
		mkdir := HandleSFTPMkdir(f.db, f.vault, f.logger)
		wantStatus(t, e.post(t, mkdir, map[string]any{"path": "new"}), 200, "")
		wantStatus(t, e.post(t, mkdir, map[string]any{"path": "etc/new"}), 403, codePathBlocked)
	})
}

type noRealPath struct{ *modeHandlers }

func (noRealPath) RealPath(string) (string, error) { return "", sftp.ErrSSHFxOpUnsupported }

// ---- 2. writing through symbolic links ----

func TestRemoteFilesUploadFollowsSymlinks(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	e.write(t, "/srv/real.txt", "old")
	e.write(t, "/home/u/sub/rel.txt", "old")
	e.write(t, "/srv/out.txt", "old")
	e.write(t, "/etc/shadow", "secret")
	for _, l := range []struct{ target, link string }{
		{"/srv/real.txt", "/home/u/abs"},
		{"sub/rel.txt", "/home/u/rel"},
		{"../../srv/out.txt", "/home/u/up"},
		{"/home/u/abs", "/home/u/chain"},
		{"/home/u/made.txt", "/home/u/dangling"},
		{"/etc/shadow", "/home/u/bad"},
		{"/home/u/bad", "/home/u/bad2"},
		{"../../etc/shadow", "/home/u/badrel"},
		{"/home/u/loop2", "/home/u/loop1"},
		{"/home/u/loop1", "/home/u/loop2"},
		{"/srv", "/home/u/dirlink"},
	} {
		if err := e.client.Symlink(l.target, l.link); err != nil {
			t.Fatalf("symlink %v: %v", l, err)
		}
	}
	for _, p := range []string{"/srv/real.txt", "/home/u/sub/rel.txt"} {
		if err := e.client.Chmod(p, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	isLink := func(p string) {
		t.Helper()
		info, err := e.client.Lstat(p)
		if err != nil || info.Mode()&os.ModeSymlink == 0 {
			t.Fatalf("%s is no longer a link: %v %v", p, info, err)
		}
	}
	for _, tc := range []struct{ name, target string }{
		{"abs", "/srv/real.txt"}, {"rel", "/home/u/sub/rel.txt"}, {"up", "/srv/out.txt"},
		{"chain", "/srv/real.txt"}, {"dangling", "/home/u/made.txt"},
	} {
		wantStatus(t, e.upload(t, "new "+tc.name, "device_id", "ssh1", "remote_path", tc.name), 200, "")
		isLink("/home/u/" + tc.name)
		if got := e.read(t, tc.target); got != "new "+tc.name {
			t.Fatalf("%s: target %s = %q", tc.name, tc.target, got)
		}
	}
	for _, p := range []string{"/srv/real.txt", "/home/u/sub/rel.txt"} {
		if info, err := e.client.Lstat(p); err != nil || info.Mode().Perm() != 0o600 {
			t.Fatalf("%s: mode %v %v", p, info.Mode(), err)
		}
	}
	// The temporary file was private before the first byte arrived.
	e.modes.mu.Lock()
	chmodAt, dataAt := -1, -1
	for i, ev := range e.modes.events {
		if strings.HasPrefix(ev, "chmod /srv/.real.txt.aurago-") && chmodAt < 0 {
			chmodAt = i
		}
		if strings.HasPrefix(ev, "data /srv/.real.txt.aurago-") && dataAt < 0 {
			dataAt = i
		}
	}
	events := strings.Join(e.modes.events, "; ")
	e.modes.mu.Unlock()
	if chmodAt < 0 || dataAt < 0 || chmodAt > dataAt {
		t.Fatalf("chmod %d, data %d: %s", chmodAt, dataAt, events)
	}

	for _, name := range []string{"bad", "bad2", "badrel"} {
		wantStatus(t, e.upload(t, "x", "device_id", "ssh1", "remote_path", name), 403, codePathBlocked)
		wantStatus(t, e.upload(t, "x", "device_id", "ssh1", "remote_path", name, "overwrite", "false"), 403, codePathBlocked)
		wantStatus(t, e.post(t, HandleSFTPCopy(e.db, e.vault, e.logger), map[string]any{"src_path": "sub/rel.txt", "dst_path": name}), 403, codePathBlocked)
	}
	if e.read(t, "/etc/shadow") != "secret" || e.names(t, "/etc") != "shadow" {
		t.Fatal("the blocked folder changed")
	}
	rec := e.upload(t, "x", "device_id", "ssh1", "remote_path", "loop1")
	if rec.Code != 502 || !strings.Contains(rec.Body.String(), "symbolic links") {
		t.Fatalf("loop: %d %s", rec.Code, rec.Body.String())
	}
	// A link that exists is an existing destination; one to a folder a folder.
	wantStatus(t, e.upload(t, "x", "device_id", "ssh1", "remote_path", "abs", "overwrite", "false"), 409, codeDestinationExists)
	wantStatus(t, e.upload(t, "x", "device_id", "ssh1", "remote_path", "dirlink"), 409, codeDestinationIsDir)

	// rename and move treat links like mv: never followed.
	move := HandleSFTPMove(e.db, e.vault, e.logger)
	e.write(t, "/home/u/src.txt", "moved")
	wantStatus(t, e.post(t, move, map[string]any{"src_path": "src.txt", "dst_path": "abs"}), 409, codeDestinationExists)
	wantStatus(t, e.post(t, move, map[string]any{"src_path": "src.txt", "dst_path": "abs", "overwrite": true}), 200, "")
	if info, err := e.client.Lstat("/home/u/abs"); err != nil || !info.Mode().IsRegular() || e.read(t, "/srv/real.txt") != "new chain" {
		t.Fatalf("move over a link followed it: %v %v", info, err)
	}
	for _, name := range strings.Split(e.names(t, "/home/u")+","+e.names(t, "/srv"), ",") {
		if strings.Contains(name, ".aurago-") {
			t.Fatalf("temporary file left: %s", name)
		}
	}
}

type fakeLinks map[string]string // path -> link target; "" is a directory

type fakeLinkInfo struct {
	os.FileInfo
	link bool
}

func (i fakeLinkInfo) Mode() os.FileMode {
	if i.link {
		return os.ModeSymlink
	}
	return os.ModeDir
}

func (f fakeLinks) Lstat(p string) (os.FileInfo, error) {
	target, ok := f[p]
	if !ok {
		return nil, os.ErrNotExist
	}
	return fakeLinkInfo{link: target != ""}, nil
}

func (f fakeLinks) ReadLink(p string) (string, error) { return f[p], nil }

func TestRemoteLinkTargetWithParentSegmentsIsResolvedPhysically(t *testing.T) {
	links := fakeLinks{
		"/fits": strings.Repeat("a", maxLinkTargetBytes), "/long": strings.Repeat("a", maxLinkTargetBytes+1),
		"/home": "", "/home/u": "", "/home/u/d": "/srv/deep/dir", "/srv": "", "/srv/deep": "", "/srv/deep/dir": "",
		"/home/u/e": "/etc/x", "/etc": "", "/etc/x": "",
		"/a": "/b", "/b": "/a",
	}
	for _, tc := range []struct{ link, target, home, want string }{
		{"d/link", "../file", "/home/u", "/srv/deep/file"}, // not /home/u/file
		{"/home/u/d/link", "../file", "/home/u", "/srv/deep/file"},
		{"link", "d/../file", "/home/u", "/srv/deep/file"},
		{"link", "/home/u/d/../../x", "/home/u", "/srv/x"},
		{"link", "e/../shadow", "/home/u", "/etc/shadow"},
		{"d/link", "file", "/home/u", "d/file"}, // no "..": left to the server
		{"link", `C:\dir\f`, "/C:/Users/u", "/C:/dir/f"},
		{"/C:/Users/u/link", `sub\f`, "/C:/Users/u", "/C:/Users/u/sub/f"},
		{"/home/u/link", `a\b`, "/home/u", `/home/u/a\b`},
	} {
		got, err := linkDestination(links, tc.link, tc.target, tc.home)
		if err != nil || got != tc.want {
			t.Errorf("linkDestination(%q, %q) = %q %v, want %q", tc.link, tc.target, got, err, tc.want)
		}
	}
	if _, err := linkDestination(links, "link", "/a/x/../y", "/home/u"); !errors.Is(err, errTooManyLinks) {
		t.Errorf("loop: %v", err)
	}
	// An endless target is refused where it is read and inside a resolution.
	if got, err := readLink(links, "/fits"); err != nil || len(got) != maxLinkTargetBytes {
		t.Errorf("longest target: %d bytes, %v", len(got), err)
	}
	if _, err := readLink(links, "/long"); !errors.Is(err, errTooManyLinks) || !plainRemoteError(err) {
		t.Errorf("long target: %v", err)
	}
	if _, err := linkDestination(links, "link", "/long/../x", "/home/u"); !errors.Is(err, errTooManyLinks) {
		t.Errorf("long target inside a resolution: %v", err)
	}
	var fe *fileAccessError
	if _, err := linkDestination(links, "link", "../x", ""); !errors.As(err, &fe) || fe.Code != codePathBlocked {
		t.Errorf("above an unknown home: %v", err)
	}
}

// ---- 3. overwrite ----

func TestRemoteFilesOverwriteMatrix(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	handlers := map[string]struct {
		h        http.HandlerFunc
		from, to string
		// replaces reports whether a missing overwrite replaces.
		replaces bool
	}{
		"rename": {HandleSFTPRename(e.db, e.vault, e.logger), "old_path", "new_path", false},
		"move":   {HandleSFTPMove(e.db, e.vault, e.logger), "src_path", "dst_path", false},
		"copy":   {HandleSFTPCopy(e.db, e.vault, e.logger), "src_path", "dst_path", true},
		"upload": {nil, "", "", true},
	}
	n := 0
	for op, spec := range handlers {
		for _, overwrite := range []string{"", "false", "true"} {
			for _, dst := range []string{"missing", "file", "directory"} {
				n++
				dir := "/home/u/m" + op + "-" + overwrite + "-" + dst
				name := strings.TrimPrefix(dir, "/home/u/")
				t.Run(op+"/overwrite="+overwrite+"/"+dst, func(t *testing.T) {
					e.write(t, dir+"/src", "source")
					switch dst {
					case "file":
						e.write(t, dir+"/dst", "previous")
					case "directory":
						e.write(t, dir+"/dst/keep", "kept")
					}
					var rec *httptest.ResponseRecorder
					if op == "upload" {
						fields := []string{"device_id", "ssh1", "remote_path", name + "/dst"}
						if overwrite != "" {
							fields = append(fields, "overwrite", overwrite)
						}
						rec = e.upload(t, "source", fields...)
					} else {
						payload := map[string]any{spec.from: name + "/src", spec.to: name + "/dst"}
						if overwrite != "" {
							payload["overwrite"] = overwrite == "true"
						}
						rec = e.post(t, spec.h, payload)
					}
					replace := overwrite == "true" || (overwrite == "" && spec.replaces)
					keepsSource := op == "copy" || op == "upload"
					left := "dst,src"
					switch {
					case dst == "directory":
						wantStatus(t, rec, 409, codeDestinationIsDir)
						if e.read(t, dir+"/dst/keep") != "kept" || e.names(t, dir+"/dst") != "keep" {
							t.Fatal("directory changed")
						}
					case dst == "file" && !replace:
						wantStatus(t, rec, 409, codeDestinationExists)
						if e.read(t, dir+"/dst") != "previous" {
							t.Fatal("destination changed")
						}
						if op == "rename" && overwrite == "" {
							t.Logf("409 answer: %s", rec.Body.String())
						}
					default:
						wantStatus(t, rec, 200, "")
						if e.read(t, dir+"/dst") != "source" {
							t.Fatal("destination has not the source content")
						}
						if !keepsSource {
							left = "dst"
						}
					}
					if op == "upload" && dst == "missing" {
						left = "dst,src"
					}
					if got := e.names(t, dir); got != left {
						t.Fatalf("directory = %q, want %q", got, left)
					}
				})
			}
		}
	}

	// A folder as source never replaces anything.
	move := HandleSFTPMove(e.db, e.vault, e.logger)
	e.write(t, "/home/u/folder/x", "x")
	e.write(t, "/home/u/plain", "p")
	e.write(t, "/home/u/other/y", "y")
	wantStatus(t, e.post(t, move, map[string]any{"src_path": "folder", "dst_path": "plain", "overwrite": true}), 409, codeDestinationExists)
	wantStatus(t, e.post(t, move, map[string]any{"src_path": "folder", "dst_path": "other", "overwrite": true}), 409, codeDestinationIsDir)
	wantStatus(t, e.post(t, move, map[string]any{"src_path": "folder", "dst_path": "renamed"}), 200, "")
	if e.read(t, "/home/u/renamed/x") != "x" || e.read(t, "/home/u/plain") != "p" {
		t.Fatal("folder move")
	}
	// Same path, missing source, folder copy.
	wantStatus(t, e.post(t, move, map[string]any{"src_path": "plain", "dst_path": "plain"}), 409, codeDestinationExists)
	wantStatus(t, e.post(t, move, map[string]any{"src_path": "plain", "dst_path": "plain", "overwrite": true}), 200, "")
	wantStatus(t, e.post(t, move, map[string]any{"src_path": "gone", "dst_path": "plain", "overwrite": true}), 404, codeRemoteNotFound)
	wantStatus(t, e.post(t, HandleSFTPCopy(e.db, e.vault, e.logger), map[string]any{"src_path": "renamed", "dst_path": "c"}), 400, codeCopyDirUnsupported)
	wantStatus(t, e.post(t, HandleSFTPCopy(e.db, e.vault, e.logger), map[string]any{"src_path": "gone", "dst_path": "c"}), 404, codeRemoteNotFound)
	if e.read(t, "/home/u/plain") != "p" {
		t.Fatal("plain changed")
	}
}

func TestRemoteNoReplaceWriteKeepsAFileThatAppeared(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	req := httptest.NewRequest(http.MethodGet, "/x", nil)
	fsys, err := openRemoteFS(req, "ssh1", newRemoteFilesDeps(e.db, e.vault, e.logger, nil))
	if err != nil {
		t.Fatal(err)
	}
	defer fsys.Close()
	appear := func() error {
		e.write(t, "/home/u/late", "theirs")
		return nil
	}
	err = writeRemoteFileSafely(context.Background(), fsys, "late", strings.NewReader("mine"), remoteWrite{noReplace: true, beforeCommit: appear})
	var fe *fileAccessError
	if !errors.As(err, &fe) || fe.Code != codeDestinationExists {
		t.Fatalf("err = %v", err)
	}
	if e.read(t, "/home/u/late") != "theirs" || e.names(t, "/home/u") != "late" {
		t.Fatalf("directory = %q", e.names(t, "/home/u"))
	}
}

// ---- links in listings, deletes, case-only renames, clear errors ----

func TestRemoteFilesListingResolvesLinks(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	e.write(t, "/srv/dir/x", "x")
	e.write(t, "/srv/file", "12345")
	links := map[string]string{"todir": "/srv/dir", "tofile": "/srv/file", "dangling": "/srv/none", "loop": "/home/u/loop"}
	for i := range 80 { // more links than workers
		links[fmt.Sprintf("many%d", i)] = "/srv/file"
	}
	for name, target := range links {
		if err := e.client.Symlink(target, "/home/u/"+name); err != nil {
			t.Fatal(err)
		}
	}
	rec := e.get(t, HandleSFTPList(e.db, e.vault, e.logger), url.Values{"path": {"/"}})
	wantStatus(t, rec, 200, "")
	var body struct{ Entries []sftpEntry }
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || len(body.Entries) != len(links) {
		t.Fatalf("%d entries, %v", len(body.Entries), err)
	}
	for _, entry := range body.Entries {
		if !entry.IsLink || !strings.HasPrefix(entry.Mode, "L") {
			t.Fatalf("not reported as link: %+v", entry)
		}
		switch {
		case entry.Name == "todir":
			if !entry.IsDir {
				t.Fatalf("link to folder: %+v", entry)
			}
			raw, _ := json.Marshal(entry)
			t.Logf("link entry: %s", raw)
		case entry.Name == "tofile" || strings.HasPrefix(entry.Name, "many"):
			if entry.IsDir || entry.Size != 5 {
				t.Fatalf("link to file: %+v", entry)
			}
		default:
			if entry.IsDir {
				t.Fatalf("unresolvable link: %+v", entry)
			}
		}
	}
}

func TestRemoteFilesDeleteRemovesLinksNotTargets(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	e.write(t, "/srv/dir/x", "x")
	for name, target := range map[string]string{"todir": "/srv/dir", "dangling": "/srv/none"} {
		if err := e.client.Symlink(target, "/home/u/"+name); err != nil {
			t.Fatal(err)
		}
		wantStatus(t, e.post(t, HandleSFTPDelete(e.db, e.vault, e.logger), map[string]any{"path": name}), 200, "")
	}
	if e.names(t, "/home/u") != "" || e.read(t, "/srv/dir/x") != "x" {
		t.Fatalf("home = %q", e.names(t, "/home/u"))
	}
}

// caseless answers for /home/u/A.txt like a case-insensitive disk under
// OpenSSH: the name is found, and a plain rename onto it fails.
type caseless struct{ *modeHandlers }

func (c caseless) Lstat(r *sftp.Request) (sftp.ListerAt, error) {
	l, err := c.modeHandlers.Lstat(r)
	if err != nil && r.Filepath == "/home/u/A.txt" {
		return c.modeHandlers.Lstat(sftp.NewRequest("Lstat", "/home/u/a.txt"))
	}
	return l, err
}

func (c caseless) Filecmd(r *sftp.Request) error {
	if r.Method == "Rename" && r.Target == "/home/u/A.txt" {
		return os.ErrExist
	}
	return c.modeHandlers.Filecmd(r)
}

func TestRemoteFilesCaseOnlyRenameUsesPosixRename(t *testing.T) {
	modes, handlers := newModeHandlers()
	handlers.FileList, handlers.FileCmd = caseless{modes}, caseless{modes}
	f := newFilesFixtureWith(t, handlers, sftp.WithStartDirectory("/home/u"))
	f.writeKnownHosts(t, f.hostKey)
	f.addSSHDevice(t, "ssh1")
	client, cleanup, err := connectSFTP("ssh1", f.db, f.vault, f.logger)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(cleanup)
	e := &sftpTestEnv{filesFixture: f, modes: modes, client: client}
	e.write(t, "/home/u/a.txt", "a")
	wantStatus(t, e.post(t, HandleSFTPRename(f.db, f.vault, f.logger), map[string]any{"old_path": "a.txt", "new_path": "A.txt"}), 200, "")
	if got := e.names(t, "/home/u"); got != "A.txt" {
		t.Fatalf("directory = %q", got)
	}
}

func TestRemoteFilesClearErrors(t *testing.T) {
	e := newSFTPTestEnv(t, "/home/u")
	e.write(t, "/home/u/taken", "t")
	wantStatus(t, e.post(t, HandleSFTPMkdir(e.db, e.vault, e.logger), map[string]any{"path": "taken"}), 409, codeDestinationExists)
	rec := httptest.NewRecorder()
	writeRemoteOpError(rec, "op", fmt.Errorf("wrapped: %w", os.ErrExist))
	wantStatus(t, rec, 409, codeDestinationExists)

	// A server without chmod: a private file is replaced only when the new
	// one is at least as private anyway.
	e.modes.mu.Lock()
	e.modes.noChmod = true
	e.modes.modes["/home/u/taken"] = 0o600
	e.modes.newMode = 0o644
	e.modes.mu.Unlock()
	if rec := e.upload(t, "new", "device_id", "ssh1", "remote_path", "taken"); rec.Code != http.StatusBadGateway {
		t.Fatalf("widened a private file: %d %s", rec.Code, rec.Body.String())
	}
	if e.read(t, "/home/u/taken") != "t" || e.names(t, "/home/u") != "taken" {
		t.Fatalf("directory = %q", e.names(t, "/home/u"))
	}
	e.modes.mu.Lock()
	e.modes.newMode = 0o600
	e.modes.mu.Unlock()
	wantStatus(t, e.upload(t, "new", "device_id", "ssh1", "remote_path", "taken"), 200, "")
	if e.read(t, "/home/u/taken") != "new" {
		t.Fatal("not written")
	}
}

// ---- system folders reached through a linked folder ----

// linkedHandlers lets the in-memory server treat linked folders like a real
// one: it follows them inside a path and in RealPath, the library does neither.
type linkedHandlers struct {
	*modeHandlers
	start string
}

func (l linkedHandlers) resolve(p string) string {
	if !path.IsAbs(p) {
		p = path.Join(l.start, p)
	}
	queue, cur := strings.Split(p, "/"), "/"
	for hops := 0; len(queue) > 0; {
		part := queue[0]
		queue = queue[1:]
		next := path.Join(cur, part)
		target, err := l.modeHandlers.Readlink(next)
		if err != nil || hops >= maxSymlinkExpansions {
			cur = next
			continue
		}
		hops++
		if !path.IsAbs(target) {
			target = path.Join(cur, target)
		}
		queue, cur = append(strings.Split(target, "/"), queue...), "/"
	}
	return cur
}

// physical follows the links of the folders in p, not a link at its end.
func (l linkedHandlers) physical(p string) string {
	if p == "" || p == "/" {
		return p
	}
	return path.Join(l.resolve(path.Dir(p)), path.Base(p))
}

func (l linkedHandlers) Fileread(r *sftp.Request) (io.ReaderAt, error) {
	r.Filepath = l.physical(r.Filepath)
	return l.inner.FileGet.Fileread(r)
}

func (l linkedHandlers) Filewrite(r *sftp.Request) (io.WriterAt, error) {
	r.Filepath = l.physical(r.Filepath)
	return l.modeHandlers.Filewrite(r)
}

func (l linkedHandlers) Filecmd(r *sftp.Request) error {
	if r.Method != "Symlink" { // there Filepath is the link's target
		r.Filepath, r.Target = l.physical(r.Filepath), l.physical(r.Target)
	}
	return l.modeHandlers.Filecmd(r)
}

func (l linkedHandlers) PosixRename(r *sftp.Request) error {
	r.Filepath, r.Target = l.physical(r.Filepath), l.physical(r.Target)
	return l.modeHandlers.PosixRename(r)
}

func (l linkedHandlers) Filelist(r *sftp.Request) (sftp.ListerAt, error) {
	r.Filepath = l.physical(r.Filepath)
	return l.modeHandlers.Filelist(r)
}

func (l linkedHandlers) Lstat(r *sftp.Request) (sftp.ListerAt, error) {
	r.Filepath = l.physical(r.Filepath)
	return l.modeHandlers.Lstat(r)
}

func (l linkedHandlers) Readlink(p string) (string, error) {
	return l.modeHandlers.Readlink(l.physical(p))
}

func (l linkedHandlers) RealPath(p string) (string, error) {
	actual := l.resolve(p)
	_, err := l.inner.FileList.(sftp.LstatFileLister).Lstat(sftp.NewRequest("Lstat", actual))
	if err != nil {
		return "", err
	}
	return actual, nil
}

func newLinkedTestEnv(t *testing.T, home string) *sftpTestEnv {
	t.Helper()
	modes, _ := newModeHandlers()
	l := linkedHandlers{modes, home}
	f := newFilesFixtureWith(t, sftp.Handlers{FileGet: l, FilePut: l, FileCmd: l, FileList: l}, sftp.WithStartDirectory(home))
	f.writeKnownHosts(t, f.hostKey)
	f.addSSHDevice(t, "ssh1")
	client, cleanup, err := connectSFTP("ssh1", f.db, f.vault, f.logger)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(cleanup)
	return &sftpTestEnv{filesFixture: f, modes: modes, client: client}
}

func (e *sftpTestEnv) link(t *testing.T, target, name string) {
	t.Helper()
	if err := e.client.MkdirAll(path.Dir(name)); err != nil {
		t.Fatal(err)
	}
	if err := e.client.Symlink(target, name); err != nil {
		t.Fatal(err)
	}
}

// change runs every changing operation once on names below dir; the other
// end of a rename, move or copy lies below outside.
func (e *sftpTestEnv) change(t *testing.T, root, dir, outside string, status int, code string) {
	t.Helper()
	post := func(name string, h http.HandlerFunc, payload map[string]any) {
		t.Helper()
		payload["root"] = root
		t.Logf("%s in %q", name, dir)
		wantStatus(t, e.post(t, h, payload), status, code)
	}
	rename := HandleSFTPRename(e.db, e.vault, e.logger)
	move := HandleSFTPMove(e.db, e.vault, e.logger)
	mkdir := HandleSFTPMkdir(e.db, e.vault, e.logger)
	post("delete", HandleSFTPDelete(e.db, e.vault, e.logger), map[string]any{"path": dir + "/doomed"})
	post("mkdir", mkdir, map[string]any{"path": dir + "/newdir"})
	post("rename from", rename, map[string]any{"old_path": dir + "/old", "new_path": outside + "/renamed"})
	post("rename to", rename, map[string]any{"old_path": outside + "/mine", "new_path": dir + "/mine"})
	post("move from", move, map[string]any{"src_path": dir + "/old2", "dst_path": outside + "/moved"})
	post("move to", move, map[string]any{"src_path": outside + "/mine2", "dst_path": dir + "/mine2"})
	post("move onto", move, map[string]any{"src_path": outside + "/mine3", "dst_path": dir + "/kept", "overwrite": true})
	post("copy to", HandleSFTPCopy(e.db, e.vault, e.logger), map[string]any{"src_path": outside + "/mine4", "dst_path": dir + "/copied"})
	for _, name := range []string{"uploaded", "kept"} {
		t.Logf("upload %s in %q", name, dir)
		wantStatus(t, e.upload(t, "up", "device_id", "ssh1", "remote_path", dir+"/"+name, "root", root), status, code)
	}
}

func TestRemoteFilesChangesThroughLinkedFolders(t *testing.T) {
	for _, home := range []string{"/root", "/home/u"} {
		for _, root := range []string{"home", "filesystem"} {
			t.Run(home+" "+root, func(t *testing.T) {
				e := newLinkedTestEnv(t, home)
				for _, dir := range []string{"/etc", "/srv/data"} {
					for _, name := range []string{"doomed", "old", "old2", "kept"} {
						e.write(t, dir+"/"+name, name)
					}
				}
				e.write(t, "/etc/sub/x", "x")
				for _, name := range []string{"mine", "mine2", "mine3", "mine4"} {
					e.write(t, home+"/"+name, name)
				}
				e.link(t, "/etc", home+"/lnk")
				e.link(t, "/srv/data", home+"/ok")
				prefix := ""
				if root == "filesystem" {
					prefix = home + "/"
				}
				outside := strings.TrimSuffix(prefix, "/")
				if outside == "" {
					outside = "."
				}

				before := e.names(t, "/etc")
				e.change(t, root, prefix+"lnk", outside, 403, codePathBlocked)
				// An existing folder is refused as blocked, not as taken.
				wantStatus(t, e.post(t, HandleSFTPMkdir(e.db, e.vault, e.logger),
					map[string]any{"path": prefix + "lnk/sub", "root": root}), 403, codePathBlocked)
				if got := e.names(t, "/etc"); got != before || e.read(t, "/etc/kept") != "kept" || e.read(t, "/etc/old") != "old" {
					t.Fatalf("/etc changed: %q", got)
				}

				list := HandleSFTPList(e.db, e.vault, e.logger)
				for name, want := range map[string]string{"lnk": "doomed", "ok": "doomed"} {
					rec := e.get(t, list, url.Values{"path": {prefix + name}, "root": {root}})
					wantStatus(t, rec, 200, "")
					if !strings.Contains(rec.Body.String(), want) {
						t.Fatalf("list %s: %s", name, rec.Body.String())
					}
				}

				e.change(t, root, prefix+"ok", outside, 200, "")
				if got := e.names(t, "/srv/data"); got != "copied,kept,mine,mine2,newdir,uploaded" || e.read(t, "/srv/data/kept") != "up" {
					t.Fatalf("/srv/data = %q", got)
				}
				// The link itself can still be removed.
				wantStatus(t, e.post(t, HandleSFTPDelete(e.db, e.vault, e.logger),
					map[string]any{"path": prefix + "lnk", "root": root}), 200, "")
				wantStatus(t, e.post(t, HandleSFTPMkdir(e.db, e.vault, e.logger),
					map[string]any{"path": prefix + "nope/x", "root": root}), 404, codeRemoteNotFound)
			})
		}
	}
}

// The home and the real place are compared as physical paths, also when the
// way to the home is a link and even leads below a system folder.
func TestRemoteFilesHomeBelowALinkedFolder(t *testing.T) {
	for _, base := range []string{"/var/home", "/run/home"} {
		t.Run(base, func(t *testing.T) {
			e := newLinkedTestEnv(t, "/home/u")
			if err := e.client.MkdirAll(base + "/u"); err != nil {
				t.Fatal(err)
			}
			e.link(t, base, "/home")
			for _, root := range []string{"home", "filesystem"} {
				prefix := ""
				if root == "filesystem" {
					prefix = "/home/u/"
				}
				wantStatus(t, e.post(t, HandleSFTPMkdir(e.db, e.vault, e.logger),
					map[string]any{"path": prefix + "d-" + root, "root": root}), 200, "")
				wantStatus(t, e.upload(t, "u", "device_id", "ssh1", "remote_path", prefix+"d-"+root+"/f", "root", root), 200, "")
				wantStatus(t, e.post(t, HandleSFTPRename(e.db, e.vault, e.logger),
					map[string]any{"old_path": prefix + "d-" + root + "/f", "new_path": prefix + "d-" + root + "/g", "root": root}), 200, "")
				wantStatus(t, e.post(t, HandleSFTPDelete(e.db, e.vault, e.logger),
					map[string]any{"path": prefix + "d-" + root + "/g", "root": root}), 200, "")
			}
			if got := e.names(t, base+"/u"); got != "d-filesystem,d-home" {
				t.Fatalf("%s/u = %q", base, got)
			}
		})
	}
}

// lostRealPath answers every RealPath as a server whose connection is gone.
type lostRealPath struct{ *modeHandlers }

func (lostRealPath) RealPath(string) (string, error) { return "", sftp.ErrSSHFxConnectionLost }

func TestRemoteFilesLostConnectionDuringPlaceCheck(t *testing.T) {
	modes, handlers := newModeHandlers()
	handlers.FileList = lostRealPath{modes}
	f := newFilesFixtureWith(t, handlers)
	f.writeKnownHosts(t, f.hostKey)
	f.addSSHDevice(t, "ssh1")
	client, cleanup, err := connectSFTP("ssh1", f.db, f.vault, f.logger)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(cleanup)
	fsys := &sftpFS{client: client}
	if err := fsys.Mkdir(context.Background(), "new"); err == nil || !fsys.damaged() {
		t.Fatalf("err = %v, damaged = %v", err, fsys.damaged())
	}
	if _, err := client.Lstat("new"); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("created anyway: %v", err)
	}
}
