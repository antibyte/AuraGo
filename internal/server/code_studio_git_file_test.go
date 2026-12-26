package server

import (
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// studioGitBlob reads content without the trimming of studioGitRun.
func studioGitBlob(t *testing.T, dir, object string) string {
	t.Helper()
	out, err := exec.Command("git", "-C", dir, "cat-file", "blob", object).Output()
	if err != nil {
		t.Fatalf("cat-file %s: %v", object, err)
	}
	return string(out)
}

func studioGitWrite(t *testing.T, dir, name, content string) {
	t.Helper()
	path := filepath.Join(dir, filepath.FromSlash(name))
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

func studioGitCode(t *testing.T, handler http.HandlerFunc, query string, body any, status int, code string) {
	t.Helper()
	var reply map[string]string
	studioGitCall(t, handler, query, body, status, &reply)
	if reply["code"] != code || reply["error"] == "" {
		t.Fatalf("%s %v: reply %v, want code %s", query, body, reply, code)
	}
}

func studioGitFileQuery(ref, path string) string {
	return "file?ref=" + url.QueryEscape(ref) + "&path=" + url.QueryEscape(path)
}

// Every Git command of this test writes to standard error first (GIT_TRACE), and the
// repository has an attributes line Git complains about. Both transports merge the
// streams, so none of it may reach file content, the index or a parsed answer.
func TestCodeStudioGitFileAndStageContent(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	const crlf, odd, noFinal = "crlf.txt", "sub/-Grüße [1].sh", "one\ntwo"
	files := map[string]string{
		".gitattributes": "!*.txt text\n*.lfs filter=lfs\n*.id ident\n",
		crlf:             "a\r\nb\r\nc\r\n",
		odd:              "\ufeffx\r\ny\nz",
		"plain.txt":      noFinal,
		"empty.txt":      "",
		"bin.dat":        "a\x00b",
		"latin.txt":      "caf\xe9\n",
		"big.txt":        strings.Repeat("0123456789abcde\n", codeStudioGitFileLimit/16) + "!",
		"model.lfs":      "pointer\n",
		"version.id":     "$Id$\n",
	}
	for name, content := range files {
		studioGitWrite(t, dir, name, content)
	}
	git("add", "-A")
	git("update-index", "--chmod=+x", odd)
	target := git("rev-parse", ":plain.txt")
	git("update-index", "--add", "--cacheinfo", "120000,"+target+",link", "--cacheinfo", "160000,"+strings.Repeat("1", 40)+",module")
	git("commit", "-q", "-m", "base")
	studioGitWrite(t, dir, "new.txt", "new\n")
	git("add", "-N", "new.txt")
	studioGitWrite(t, dir, "untracked.txt", "x\n")
	noisy := studioGitFixture{dir: dir, env: []string{"GIT_TRACE=1"}}
	h.docker = noisy

	read := func(ref, path string) (file codeStudioGitFile) {
		t.Helper()
		studioGitCall(t, h.handleGitFile, studioGitFileQuery(ref, path), nil, 200, &file)
		return file
	}
	head := git("rev-parse", "HEAD")
	got := read("HEAD", odd)
	if want := (codeStudioGitFile{Status: "ok", Path: odd, Ref: "HEAD", Commit: head, Blob: git("rev-parse", "HEAD:"+odd), IndexBlob: git("rev-parse", ":"+odd),
		Mode: "100755", Size: int64(len(files[odd])), Content: files[odd]}); got != want {
		t.Fatalf("HEAD file\n got %+v\nwant %+v", got, want)
	}
	var again codeStudioGitFile
	studioGitCall(t, h.handleGitFile, studioGitFileQuery(head[:12], odd)+"&known="+got.Blob, nil, 200, &again)
	if !again.Unchanged || again.Content != "" || again.Blob != got.Blob {
		t.Fatalf("known blob %+v", again)
	}
	for _, tc := range []struct {
		ref, path string
		ok        func(codeStudioGitFile) bool
	}{
		{":0", crlf, func(f codeStudioGitFile) bool {
			return f.Content == files[crlf] && f.Blob == f.IndexBlob && f.Commit == "" && f.Size == 9
		}},
		{"HEAD", "bin.dat", func(f codeStudioGitFile) bool { return f.Binary && f.Content == "" && f.Size == 3 }},
		{"HEAD", "latin.txt", func(f codeStudioGitFile) bool { return f.Binary && f.Content == "" }},
		{"HEAD", "big.txt", func(f codeStudioGitFile) bool {
			return f.Truncated && f.Content == "" && f.Size == codeStudioGitFileLimit+1
		}},
		{"HEAD", "empty.txt", func(f codeStudioGitFile) bool { return !f.Missing && !f.Binary && f.Size == 0 && f.Blob != "" }},
		{"HEAD", "link", func(f codeStudioGitFile) bool { return f.Mode == "120000" && f.Content == noFinal }},
		{"HEAD", "module", func(f codeStudioGitFile) bool {
			return f.Submodule && f.Content == "" && f.Blob == strings.Repeat("1", 40)
		}},
		{"HEAD", "sub", func(f codeStudioGitFile) bool { return f.Missing && f.IndexBlob == "" }},
		{"HEAD", "new.txt", func(f codeStudioGitFile) bool { return f.Missing && f.IndexBlob != "" }},
		{"HEAD^", crlf, func(f codeStudioGitFile) bool { return f.Missing && f.Commit == "" && f.IndexBlob != "" }},
		{":2", crlf, func(f codeStudioGitFile) bool { return f.Missing && !f.Conflicted }},
	} {
		if file := read(tc.ref, tc.path); !tc.ok(file) {
			t.Fatalf("%s:%s = %+v", tc.ref, tc.path, file)
		}
	}
	studioGitCode(t, h.handleGitFile, studioGitFileQuery("deadbeef", crlf), nil, 404, "git_ref_not_found")

	stage := func(path, content string) string {
		t.Helper()
		var reply map[string]string
		studioGitCall(t, h.handleGitStageContent, "stage-content",
			map[string]string{"path": path, "expected_blob": git("rev-parse", ":"+path), "content": content}, 200, &reply)
		if stored := studioGitBlob(t, dir, ":"+path); stored != content || reply["blob"] != git("rev-parse", ":"+path) {
			t.Fatalf("%s: index holds %q, want %q (%v)", path, stored, content, reply)
		}
		return reply["blob"]
	}
	const crlfNew, oddNew = "a\r\nB\r\nc", "\ufeffx\r\nY\nz\n"
	before := git("rev-parse", ":"+crlf)
	stage(crlf, crlfNew)
	stage(odd, oddNew)
	stage("new.txt", "")
	stage("new.txt", "ne")
	if modes := git("ls-files", "-s", "--", odd, crlf); !strings.Contains(modes, "100755 ") || !strings.Contains(modes, "100644 ") {
		t.Fatalf("modes changed: %s", modes)
	}
	changed := strings.Split(strings.Trim(git("diff", "--cached", "--name-only", "-z"), "\x00"), "\x00")
	slices.Sort(changed)
	if want := []string{crlf, "new.txt", odd}; !slices.Equal(changed, want) {
		t.Fatalf("staged %q, want %q", changed, want)
	}
	for _, name := range []string{crlf, odd} {
		if disk, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(name))); err != nil || string(disk) != files[name] {
			t.Fatalf("staging changed the working file %s: %q %v", name, disk, err)
		}
	}

	refuse := func(path, expected string, status int, code string) {
		t.Helper()
		index := git("ls-files", "-s")
		studioGitCode(t, h.handleGitStageContent, "stage-content", map[string]string{"path": path, "expected_blob": expected, "content": "other\n"}, status, code)
		if now := git("ls-files", "-s"); now != index {
			t.Fatalf("%s: refused staging changed the index:\n%s", path, now)
		}
	}
	refuse(crlf, before, 409, "git_diff_changed")
	refuse("untracked.txt", before, 409, "git_diff_changed")
	refuse("link", target, 409, "git_special_file")
	refuse("module", strings.Repeat("1", 40), 409, "git_special_file")
	refuse("model.lfs", git("rev-parse", ":model.lfs"), 409, "git_filtered_file")
	refuse("version.id", git("rev-parse", ":version.id"), 409, "git_filtered_file")

	// Another process stages the file between our check and our write.
	raced, once := git("rev-parse", ":plain.txt"), false
	racing := noisy
	racing.before = func(argv []string) {
		if slices.Contains(argv, "apply") && !once {
			once = true
			git("update-index", "--cacheinfo", "100644,"+before+",plain.txt")
		}
	}
	h.docker = racing
	studioGitCode(t, h.handleGitStageContent, "stage-content", map[string]string{"path": "plain.txt", "expected_blob": raced, "content": "mine\n"}, 409, "git_diff_changed")
	if !once || git("rev-parse", ":plain.txt") != before {
		t.Fatal("a change another process staged was lost")
	}
	h.docker = noisy
	lock := filepath.Join(dir, ".git", "index.lock")
	if err := os.WriteFile(lock, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	studioGitCode(t, h.handleGitStageContent, "stage-content", map[string]string{"path": crlf, "expected_blob": git("rev-parse", ":"+crlf), "content": "x"}, 409, "git_locked")
	if err := os.Remove(lock); err != nil {
		t.Fatal(err)
	}

	// A workspace below the root of its repository.
	noisy.dir = filepath.Join(dir, "sub")
	h.docker = noisy
	name := strings.TrimPrefix(odd, "sub/")
	inside := read("HEAD", name)
	if inside.Content != files[odd] || inside.IndexBlob != git("rev-parse", ":"+odd) {
		t.Fatalf("subfolder read %+v", inside)
	}
	studioGitCall(t, h.handleGitStageContent, "stage-content", map[string]string{"path": name, "expected_blob": inside.IndexBlob, "content": files[odd]}, 200, nil)
	if studioGitBlob(t, dir, ":"+odd) != files[odd] {
		t.Fatal("staging in a subfolder did not reach the entry of the repository")
	}
}

func TestCodeStudioGitObjectHelpers(t *testing.T) {
	if got := codeStudioGitBlobID(nil, 40); got != "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391" {
		t.Fatalf("empty SHA-1 blob = %s", got)
	}
	if got := codeStudioGitBlobID(nil, 64); got != "473a0f4c3be8a93681a267e3b1e9a7dcda1185436fe141f7749120a303721813" {
		t.Fatalf("empty SHA-256 blob = %s", got)
	}
	if got := codeStudioGitQuotePath("a\"b\\c\n\u00fc"); got != `a\"b\\c\012\303\274` {
		t.Fatalf("quoted path = %s", got)
	}
	for text, want := range map[string]string{
		"fatal: https://me:s3cret@host/x not found":        "fatal: https://host/x not found",
		"push to https://tok@host/x?private_token=abc&a=1": "push to https://host/x?private_token=***&a=1",
		"git@host:team/x": "git@host:team/x",
	} {
		if got := codeStudioGitScrub(text); got != want {
			t.Fatalf("scrub %q = %q", text, got)
		}
	}
}
