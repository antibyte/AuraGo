package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"aurago/internal/desktop"
	templates "aurago/internal/server/code_studio_templates"
)

// The page can show what an app may do before it is published, and what it shows is what the
// user agrees to: a manifest that a program changes in the meantime is refused.
func TestCodeStudioProjectPublishPermissions(t *testing.T) {
	p := newProjectTest(t, false)
	app := func(permissions string) {
		p.write(t, "Apps/list/index.html", "<p>page</p>")
		p.write(t, "Apps/list/manifest.json", `{"id":"list","name":"My list","entry":"index.html","permissions":[`+permissions+`]}`)
	}
	ask := func(dir string) (int, string) {
		rec := httptest.NewRecorder()
		p.h.handlePublishProject(rec, httptest.NewRequest(http.MethodGet, "/api/code-studio/projects/publish?dir="+url.QueryEscape(dir), nil))
		return rec.Code, strings.TrimSpace(rec.Body.String())
	}
	seen := "" // the revision that goes along with the request
	publish := func(status int, permissions ...string) string {
		t.Helper()
		answer := p.post(t, p.h.handlePublishProject, map[string]any{"dir": "/workspace/Apps/list", "permissions": permissions, "revision": seen}, status)
		text, err := json.Marshal(answer)
		if err != nil {
			t.Fatal(err)
		}
		return string(text)
	}
	revision := "" // of the last good answer
	want := func(got, permissions, previous, added string) {
		t.Helper()
		var parsed map[string]any
		text := fmt.Sprintf(`{"status":"ok","app_id":"list","name":"My list","permissions":%s,"previous_permissions":%s,"new_permissions":%s}`, permissions, previous, added)
		if err := json.Unmarshal([]byte(got), &parsed); err != nil {
			t.Fatalf("%s: %v", got, err)
		}
		if revision, _ = parsed["revision"].(string); len(revision) != 64 {
			t.Fatalf("the answer names no revision: %s", got)
		}
		delete(parsed, "revision")
		sorted, _ := json.Marshal(parsed)
		parsed = nil
		if err := json.Unmarshal([]byte(text), &parsed); err != nil {
			t.Fatal(err)
		}
		if expected, _ := json.Marshal(parsed); string(sorted) != string(expected) {
			t.Fatalf("got %s, want %s", sorted, expected)
		}
	}
	review := func(permissions, previous, added string) {
		t.Helper()
		status, answer := ask("/workspace/Apps/list")
		if status != http.StatusOK {
			t.Fatalf("review = %d %s", status, answer)
		}
		want(answer, permissions, previous, added)
	}

	app(`"files:read"`)
	review(`["files:read"]`, `null`, `["files:read"]`)
	review(`["files:read"]`, `null`, `["files:read"]`) // asking changes nothing
	if answer := publish(http.StatusConflict); !strings.Contains(answer, `"app_permissions_new"`) {
		t.Fatalf("a new app without consent: %s", answer)
	}
	want(publish(http.StatusOK, "files:read"), `["files:read"]`, `null`, `["files:read"]`)
	want(publish(http.StatusOK), `["files:read"]`, `["files:read"]`, `[]`)

	app(`"files:read","files:write"`)
	review(`["files:read","files:write"]`, `["files:read"]`, `["files:write"]`)
	app(`"files:read","files:write","notifications"`) // after the user has looked
	if answer := publish(http.StatusConflict, "files:read", "files:write"); !strings.Contains(answer, `"app_permissions_new"`) {
		t.Fatalf("a permission that nobody saw: %s", answer)
	}
	review(`["files:read","files:write","notifications"]`, `["files:read"]`, `["files:write","notifications"]`)
	want(publish(http.StatusOK, "files:write", "notifications"), `["files:read","files:write","notifications"]`, `["files:read"]`, `["files:write","notifications"]`)
	app(``)
	want(publish(http.StatusOK), `[]`, `["files:read","files:write","notifications"]`, `[]`)

	// Another name under the same rights is not what the user has looked at.
	review(`[]`, `[]`, `[]`)
	seen = revision
	p.write(t, "Apps/list/manifest.json", `{"id":"list","name":"Your bank","entry":"index.html","permissions":[]}`)
	if answer := publish(http.StatusConflict); !strings.Contains(answer, `"app_manifest_changed"`) {
		t.Fatalf("a manifest that nobody saw: %s", answer)
	}
	app(`"notifications"`)
	if answer := publish(http.StatusConflict); !strings.Contains(answer, `"app_permissions_new"`) {
		t.Fatalf("new rights are told first: %s", answer)
	}
	app(``)
	want(publish(http.StatusOK), `[]`, `[]`, `[]`)

	for dir, code := range map[string]string{"": "invalid_path", "projects/list": "invalid_path", "Apps/nothing": "app_invalid", "Apps/calculator": "app_exists"} {
		if status, answer := ask(dir); status < 400 || !strings.Contains(answer, `"`+code+`"`) {
			t.Errorf("%q = %d %s", dir, status, answer)
		}
	}
}

func TestCodeStudioProjectPublishReviewNeedsRead(t *testing.T) {
	s, _, _ := testDesktopPermissionServer(t)
	t.Cleanup(s.closeCodeStudioHistory)
	s.Cfg.VirtualDesktop.CodeStudio.Enabled = true
	mux := http.NewServeMux()
	registerCodeStudioRoutes(mux, s)
	call := func(method string, scopes ...string) string {
		t.Helper()
		req := httptest.NewRequest(method, "/api/code-studio/projects/publish?dir=x", strings.NewReader("{"))
		if len(scopes) > 0 {
			token, _, err := s.TokenManager.Create("studio", scopes, nil)
			if err != nil {
				t.Fatal(err)
			}
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec.Body.String()
	}
	if answer := call(http.MethodGet); !strings.Contains(answer, "unauthorized") {
		t.Errorf("without a login: %s", answer)
	}
	if answer := call(http.MethodGet, desktopScopeRead); strings.Contains(answer, "scope") || strings.Contains(answer, "unauthorized") {
		t.Errorf("a reader may not look: %s", answer)
	}
	for _, method := range []string{http.MethodPost, http.MethodPut} {
		if answer := call(method, desktopScopeRead, desktopScopeWrite); !strings.Contains(answer, "desktop_scope_required") {
			t.Errorf("%s: %s", method, answer)
		}
	}
}

// The user agrees to what the template asks for, not to a manifest that was changed since.
func TestCodeStudioTemplatePermissions(t *testing.T) {
	_, files, err := templates.Create(templates.DesktopApp, "list")
	if err != nil {
		t.Fatal(err)
	}
	agreed, err := codeStudioTemplatePermissions(files)
	if err != nil || strings.Join(agreed, " ") != "files:read files:write" {
		t.Fatalf("permissions = %q, %v", agreed, err)
	}
	p := newProjectTest(t, false)
	p.write(t, "Apps/list/index.html", "<p>page</p>")
	p.write(t, "Apps/list/manifest.json", `{"id":"list","name":"List","entry":"index.html","permissions":["files:read","notifications"]}`)
	_, err = p.h.publishDesktopApp(t.Context(), p.DesktopService, desktop.NewHub(1), "list", desktop.AppConsent{Permissions: agreed})
	if coded, ok := err.(*codeStudioRemoteError); !ok || coded.Code != "app_permissions_new" {
		t.Fatalf("published a changed manifest: %v", err)
	}
}
