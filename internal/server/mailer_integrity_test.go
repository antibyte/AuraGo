package server

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/mailer"
	"aurago/internal/security"
)

func TestMailerDisabledReadsAndReadOnlyRulePreview(t *testing.T) {
	s, adapter := newMailerHTTPTestServer(t)
	s.Cfg.VirtualDesktop.Enabled = false
	for _, path := range []string{"state", "threads", "threads/missing", "drafts", "outbox"} {
		if w := mailerHTTPRequest(s, "GET", path, ""); w.Code != 403 {
			t.Fatalf("disabled GET %s: %d", path, w.Code)
		}
	}
	s.Cfg.VirtualDesktop.Enabled = true
	s.Cfg.VirtualDesktop.ReadOnly = true
	if w := mailerHTTPRequest(s, "GET", "state", ""); w.Code != 200 {
		t.Fatal(w.Code)
	}
	messages, err := s.Mailer.Store().PutMessages(context.Background(), []mailer.Message{{AccountID: "fixture", FolderID: "inbox", RemoteID: "1", Subject: "Invoice", Unread: true}})
	if err != nil {
		t.Fatal(err)
	}
	body := fmt.Sprintf(`{"rule":{"account_id":"fixture","name":"Invoices","conditions":[{"field":"subject","operator":"contains","value":"Invoice"}],"actions":[{"kind":"read"}]},"message_ids":[%q]}`, messages[0].ID)
	if w := mailerHTTPRequest(s, "POST", "rules/preview", body); w.Code != 200 || !strings.Contains(w.Body.String(), `"match_count":1`) {
		t.Fatalf("preview %d %s", w.Code, w.Body)
	}
	for _, path := range []string{"rules", "rules/test/apply", "rules/preview/apply"} {
		if w := mailerHTTPRequest(s, "POST", path, body); w.Code != 403 || len(adapter.mutations) != 0 {
			t.Fatal("read-only rule write", path, w.Code)
		}
	}
	s.Cfg.VirtualDesktop.ReadOnly = false
	for _, collection := range []string{"rules", "signatures", "templates", "drafts"} {
		for _, tc := range []struct{ method, path, body string }{{"POST", collection, `{"id":"chosen","revision":2}`}, {"PUT", collection + "/one", `{"id":"other","revision":1}`}, {"PUT", collection + "/one", `{"id":"one","revision":0}`}} {
			if w := mailerHTTPRequest(s, tc.method, tc.path, tc.body); w.Code != 400 {
				t.Fatalf("%s %s malformed identity: %d", tc.method, tc.path, w.Code)
			}
		}
	}
}

type mailerTestScanner string

func (scan mailerTestScanner) Evaluate(context.Context, string) (float64, string, bool, error) {
	return .9, string(scan), true, nil
}

func TestMailerAssistUsesProtectedTextAndCombinedBudget(t *testing.T) {
	s, _ := newMailerHTTPTestServer(t)
	client := &writerAssistClient{}
	s.LLMClient = client
	s.Cfg.LLM.Model = "fixture"
	call := func(text, context string) int {
		policy, _ := mailerAssistPolicy(s.Cfg)
		body, _ := json.Marshal(map[string]string{"action": "rewrite", "text": text, "context": context, "assist_policy": policy})
		return mailerHTTPRequest(s, "POST", "assist", string(body)).Code
	}
	unregister := security.RegisterExternalContentScanner(mailerTestScanner("quarantine"))
	code := call("original text", "conversation")
	unregister()
	if code != 422 || client.calls != 0 {
		t.Fatal("held text reached writer", code, client.calls)
	}
	unregister = security.RegisterExternalContentScanner(mailerTestScanner("datamark"))
	code = call("original text", "conversation")
	unregister()
	if code != 200 || client.calls != 1 || !strings.Contains(client.request.Messages[1].Content, security.IsolateExternalData(security.Datamark("original text"))) ||
		!strings.Contains(client.request.Messages[1].Content, security.IsolateExternalData(security.Datamark("conversation"))) {
		t.Fatal("writer missing protected input", code, client.calls)
	}
	s.Cfg.LLMGuardian.ScanEmails = true
	if code := call(strings.Repeat("x", security.ContentScanMaxBytes/2), strings.Repeat("y", security.ContentScanMaxBytes/2)); code != 413 || client.calls != 1 {
		t.Fatal("combined scan budget including separator", code)
	}
	if code := call("hello", "there"); code != 422 || client.calls != 1 {
		t.Fatal("unavailable scanner must block disclosure", code)
	}
	before, _ := mailerAssistPolicy(s.Cfg)
	s.Cfg.LLM.GatewayID = "changed"
	if next, _ := mailerAssistPolicy(s.Cfg); before == next {
		t.Fatal("gateway not bound to disclosure")
	}
}

func TestMailerNarrowOAuthAndRefreshHonorsCurrentGrant(t *testing.T) {
	s := newMailerOAuthTestServer(t)
	s.Cfg.Agent.AllowNetworkRequests = false
	a := config.EmailAccount{ID: "limited", OAuthSource: "mailer", OAuthProvider: "microsoft", OAuthClientID: "fixture-client", ReceiveProtocol: "imap", ReadOnly: true}
	s.Cfg.EmailAccounts = []config.EmailAccount{a}
	ctx := context.Background()
	id := "email:" + a.ID
	if source, err := s.mailerSource(ctx, id); err != nil || !source.Disabled {
		t.Fatal("new grant enabled implicitly", err)
	}
	s.Cfg.VirtualDesktop.AllowMailerOAuth = true
	if source, err := s.mailerSource(ctx, id); err != nil || source.Disabled || s.Cfg.Agent.AllowNetworkRequests {
		t.Fatal("narrow desktop consent", err)
	}
	key := "email_" + a.ID + "_oauth_token"
	if err := s.Vault.WriteSecret("email_"+a.ID+"_oauth_client_secret", "fixture-client-secret"); err != nil {
		t.Fatal(err)
	}
	full := a
	full.ReadOnly = false
	token := config.OAuthToken{AccessToken: "fixture-past", RefreshToken: "fixture-refresh", Scopes: microsoftMailerRequiredScopes(full)}
	save := func() {
		t.Helper()
		if err := s.Vault.WriteSecret(key, marshalOAuthToken(token)); err != nil {
			t.Fatal(err)
		}
	}
	save()
	if _, err := s.mailerOAuthAccessToken(ctx, a, "read"); err == nil {
		t.Fatal("missing expiry accepted")
	}
	token.Expiry = time.Now().Add(-time.Hour).Format(time.RFC3339)
	save()
	old := newMailerOAuthHTTPClient
	defer func() { newMailerOAuthHTTPClient = old }()
	var refresh atomic.Int32
	newMailerOAuthHTTPClient = func(time.Duration) *http.Client {
		return &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			refresh.Add(1)
			if r.ParseForm() != nil || r.Form.Get("scope") != strings.Join(microsoftMailerScopes(a), " ") || r.Form.Get("grant_type") != "refresh_token" {
				return nil, fmt.Errorf("unexpected refresh grant")
			}
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"access_token":"fixture-next","expires_in":3600}`)), Header: make(http.Header), Request: r}, nil
		})}
	}
	if _, err := s.mailerOAuthAccessToken(ctx, a, "smtp"); err == nil {
		t.Fatal("read-only SMTP allowed")
	}
	completed := make(chan error, 8)
	for range cap(completed) {
		go func() {
			v, err := s.mailerOAuthAccessToken(ctx, a, "read")
			if err == nil && v != "fixture-next" {
				err = fmt.Errorf("stale refresh")
			}
			completed <- err
		}()
	}
	for range cap(completed) {
		if err := <-completed; err != nil {
			t.Error(err)
		}
	}
	raw, err := s.Vault.ReadSecret(key)
	if err != nil || strings.Contains(raw, "SMTP.Send") || refresh.Load() != 1 {
		t.Fatal("concurrent refresh did not narrow rights", refresh.Load(), err)
	}
	newMailerOAuthHTTPClient = func(time.Duration) *http.Client {
		return &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"access_token":"unexpected","scope":"read send","expires_in":3600}`)), Header: make(http.Header), Request: r}, nil
		})}
	}
	token.Scopes = []string{"read"}
	save()
	if _, err := s.oauthTokenFromVault(ctx, key, "read", mailerGoogleTokenURL, "fixture", "fixture", "", nil); err == nil || err.Error() != "unexpected_scope" {
		t.Fatal("refresh expanded grants", err)
	}
	s.Cfg.VirtualDesktop.AllowMailerOAuth = false
	if _, err := s.mailerOAuthAccessToken(ctx, a, "read"); err == nil {
		t.Fatal("revoked desktop consent ignored")
	}
}
