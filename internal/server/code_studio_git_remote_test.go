package server

import (
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestCodeStudioGitRemoteAddresses(t *testing.T) {
	const invalid, secret = "git_remote_url_invalid", "git_remote_url_password"
	for address, want := range map[string]string{
		"https://github.com/me/orbit.git":                      "",
		"https://me@dev.azure.com/me/x/_git/x":                 "",
		"http://192.168.6.2:3000/me/x":                         "",
		"https://[::1]:8443/x.git":                             "",
		"ssh://git@host.lan:2222/~me/x.git":                    "",
		"git@github.com:me/orbit.git":                          "",
		"git@[fe80::1]:/srv/x.git":                             "",
		"https://me:pw@github.com/me/x":                        secret,
		"https://ghp_0123456789@github.com/me/x":               secret,
		"https://" + strings.Repeat("a", 40) + "@git.lan/me/x": secret,
		"ssh://git:pw@host/x":                                  secret,
		"":                                                     invalid,
		"origin":                                               invalid,
		"/srv/git/x.git":                                       invalid,
		"../x":                                                 invalid,
		"file:///srv/x":                                        invalid,
		"git://host/x":                                         invalid,
		"ext::sh -c id":                                        invalid,
		"ext::sh%20-c%20id":                                    invalid,
		"--upload-pack=id":                                     invalid,
		"ssh://-oProxyCommand=id/x":                            invalid,
		"ssh://-l@host/x":                                      invalid,
		"-oProxyCommand=id@host:x":                             invalid,
		"git@-oProxyCommand=id:x":                              invalid,
		"git@host:-x":                                          invalid,
		"git@host::x":                                          invalid,
		"https://host":                                         invalid,
		"https://host/":                                        invalid,
		"https://host/x?token=1":                               invalid,
		"https://host/x#y":                                     invalid,
		"https://host/x\nurl = y":                              invalid,
		"https://host/x y":                                     invalid,
		"https://ho%2dst/x":                                    invalid,
		"https://host;id/x":                                    invalid,
		"https://" + strings.Repeat("a", 2100) + "/x":          invalid,
	} {
		code := ""
		if err := checkCodeStudioGitRemoteURL(address); err != nil {
			code = err.(*codeStudioRemoteError).Code
		}
		if code != want {
			t.Errorf("%q = %q, want %q", address, code, want)
		}
	}
	for saved, want := range map[string]string{
		"https://github.com/me/x.git":                 "https://github.com/me/x.git",
		"https://host/@scope/x":                       "https://host/@scope/x",
		"http://host:3000/@scope/x":                   "http://host:3000/@scope/x",
		"https://[::1]:8443/@x/y":                     "https://[::1]:8443/@x/y",
		"git@github.com:me/x.git":                     "git@github.com:me/x.git",
		"/srv/git/x.git":                              "/srv/git/x.git",
		"https://me:s3cret@github.com/me/x":           "https://github.com/me/x *",
		"https://s3cret@github.com/me/x":              "https://github.com/me/x *",
		"https://me:s3/cr@et@github.com/me/x":         "https://github.com/me/x *",
		"ssh://git:s3cret@host/x":                     "ssh://git@host/x *",
		"https://host/x?private_token=s3cret":         "https://host/x *",
		"https://host/x#s3cret":                       "https://host/x *",
		"ext::sh -c 'curl -u me:s3cret host/x'":       "ext:: *",
		"me:s3cret@host/x":                            "host/x *",
		"https://me:s3cret@host/x\nhttps://s3cret@y/": "https://host/xhttps://s3cret@y/ *",
	} {
		shown, redacted := codeStudioGitDisplayURL(saved)
		if redacted {
			shown += " *"
		}
		if shown != want {
			t.Errorf("%q is shown as %q, want %q", saved, shown, want)
		}
	}
}

func TestCodeStudioGitRemoteAndTagRoundTrip(t *testing.T) {
	h, dir := newStudioGitFixture(t)
	git := func(args ...string) string { t.Helper(); return studioGitRun(t, dir, args...) }
	h.docker = studioGitFixture{dir: dir, env: []string{"GIT_TRACE=1"}}
	type remotes struct{ Remotes []codeStudioGitRemote }
	change := func(action, name, address string, want ...codeStudioGitRemote) {
		t.Helper()
		var reply remotes
		studioGitCall(t, h.handleGitRemote, "remote", map[string]string{"action": action, "name": name, "url": address}, 200, &reply)
		if len(want) == 0 {
			want = []codeStudioGitRemote{}
		}
		if !reflect.DeepEqual(reply.Remotes, want) {
			t.Fatalf("%s %s: %+v, want %+v", action, name, reply.Remotes, want)
		}
	}
	change("add", "team/hub", "https://git.lan/me/x.git", codeStudioGitRemote{Name: "team/hub", URL: "https://git.lan/me/x.git"})
	change("set-url", "team/hub", "git@git.lan:me/x.git", codeStudioGitRemote{Name: "team/hub", URL: "git@git.lan:me/x.git"})
	studioGitCode(t, h.handleGitRemote, "remote", map[string]string{"action": "add", "name": "team/hub", "url": "https://a.lan/x"}, 409, "git_remote_exists")
	studioGitCode(t, h.handleGitRemote, "remote", map[string]string{"action": "set-url", "name": "nope", "url": "https://a.lan/x"}, 404, "git_remote_not_found")
	git("remote", "add", "legacy", "https://me:s3cret@git.lan/x")
	git("remote", "set-url", "--push", "legacy", "https://s3cret@push.lan/x")
	rec := httptest.NewRecorder()
	h.handleGitRemote(rec, httptest.NewRequest(http.MethodGet, "/api/code-studio/git/remote", nil))
	if body := rec.Body.String(); rec.Code != 200 || strings.Contains(body, "s3cret") ||
		!strings.Contains(body, `{"name":"legacy","url":"https://git.lan/x","push_url":"https://push.lan/x","redacted":true}`) {
		t.Fatalf("remote list %d %s", rec.Code, body)
	}
	change("remove", "legacy", "", codeStudioGitRemote{Name: "team/hub", URL: "git@git.lan:me/x.git"})
	change("remove", "team/hub", "")

	origin := t.TempDir()
	studioGitRun(t, origin, "init", "-q", "--bare", "-b", "main")
	git("remote", "add", "origin", filepath.ToSlash(origin))
	first := studioGitCommit(t, dir, 0, "first", "--allow-empty")
	second := studioGitCommit(t, dir, 1, "second", "--allow-empty")
	tag := func(status int, code string, body codeStudioGitTagRequest) {
		t.Helper()
		if code != "" {
			studioGitCode(t, h.handleGitTag, "tag", body, status, code)
			return
		}
		var reply map[string]string
		studioGitCall(t, h.handleGitTag, "tag", body, status, &reply)
		if reply["name"] != body.Name || !strings.HasPrefix(reply["hash"], body.Hash) || len(reply["hash"]) != 40 {
			t.Fatalf("tag %+v: %v", body, reply)
		}
	}
	const odd = "v1.0+build#3"
	tag(200, "", codeStudioGitTagRequest{Action: "create", Name: odd, Hash: first[:9]})
	tag(200, "", codeStudioGitTagRequest{Action: "create", Name: "v2", Hash: second, Message: "-F /etc/passwd\nsecond line"})
	tag(409, "git_tag_exists", codeStudioGitTagRequest{Action: "create", Name: "v2", Hash: first})
	tag(404, "git_ref_not_found", codeStudioGitTagRequest{Action: "create", Name: "v3", Hash: "deadbeef"})
	var list struct {
		Tags      []codeStudioGitTag
		Truncated bool
	}
	studioGitCall(t, h.handleGitTag, "tag", nil, 200, &list)
	if len(list.Tags) != 2 || list.Truncated {
		t.Fatalf("tags %+v", list)
	}
	for _, item := range list.Tags {
		if item.Name == odd && (item.Hash != first || item.Annotated || item.Subject != "first") ||
			item.Name == "v2" && (item.Hash != second || !item.Annotated || item.Subject != "-F /etc/passwd second line") || item.Date == "" {
			t.Fatalf("tag %+v", item)
		}
	}
	tag(200, "", codeStudioGitTagRequest{Action: "push", Name: odd, Remote: "origin"})
	if got := studioGitRun(t, origin, "for-each-ref", "--format=%(refname) %(objectname)"); got != "refs/tags/"+odd+" "+first {
		t.Fatalf("remote refs %q", got)
	}
	tag(404, "git_remote_not_found", codeStudioGitTagRequest{Action: "push", Name: odd, Remote: "elsewhere"})
	tag(404, "git_tag_not_found", codeStudioGitTagRequest{Action: "push", Name: "nope", Remote: "origin"})
	tag(200, "", codeStudioGitTagRequest{Action: "delete", Name: odd})
	tag(404, "git_tag_not_found", codeStudioGitTagRequest{Action: "delete", Name: odd})
	tag(200, "", codeStudioGitTagRequest{Action: "create", Name: odd, Hash: second})
	tag(409, "git_remote_tag_exists", codeStudioGitTagRequest{Action: "push", Name: odd, Remote: "origin"})
	if got := studioGitRun(t, origin, "rev-parse", "refs/tags/"+odd); got != first {
		t.Fatal("a tag on the remote was replaced")
	}
}
