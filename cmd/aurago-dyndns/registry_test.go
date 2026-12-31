package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/dyndns"
)

func TestRegistryRejectsMismatchedBackup(t *testing.T) {
	path := filepath.Join(t.TempDir(), "owners.db")
	testRegistry(t, path).db.Close()
	wrong := make([]byte, 32)
	wrong[0] = 1
	if other, err := openRegistry(path, wrong); err == nil {
		other.db.Close()
		t.Fatal("accepted a different owner credential")
	}
	testRegistry(t, path)
}

func testRegistry(t *testing.T, path string) *registry {
	t.Helper()
	s, err := openRegistry(path, make([]byte, 32))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.db.Close() })
	s.publish = func(context.Context, string, string, string) error { return nil }
	s.auth.send = func(context.Context, string, string, string) error { t.Fatal("unexpected mail"); return nil }
	return s
}

func api(t *testing.T, s *registry, id, body string) dyndns.Reply {
	t.Helper()
	req := httptest.NewRequest("POST", "/api", strings.NewReader(body))
	req.Header.Set("X-Real-IP", "8.8.8.8")
	req.Header.Set("Content-Type", "application/json")
	if id != "" {
		req.Header.Set("Authorization", "Bearer "+id)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, req)
	var out dyndns.Reply
	if w.Code != 200 || json.NewDecoder(w.Body).Decode(&out) != nil {
		t.Fatalf("expected JSON, status %d", w.Code)
	}
	return out
}

func signIn(t *testing.T, s *registry, email string) string {
	t.Helper()
	var code string
	s.auth.send = func(_ context.Context, to, pin, lang string) error {
		if to != strings.ToLower(email) || len(pin) != 8 || lang != "de" {
			t.Fatal("invalid code message")
		}
		code = pin
		return nil
	}
	p := api(t, s, "", fmt.Sprintf(`{"action":"request","email":%q,"language":"de"}`, email))
	if p.Token == "" || p.Key != "" || p.Error != "" {
		t.Fatal("no challenge", p.Error)
	}
	if api(t, s, p.Token, `{"action":"list"}`).Error != "expired" {
		t.Fatal("unverified access")
	}
	verify := fmt.Sprintf(`{"action":"verify","code":%q}`, code)
	if api(t, s, token(), verify).Error != "expired" {
		t.Fatal("code accepted in different session")
	}
	login := api(t, s, p.Token, verify)
	if login.Token == "" || login.Token == p.Token || login.Error != "" {
		t.Fatal("bad sign-in", login.Error)
	}
	if api(t, s, p.Token, verify).Error != "expired" {
		t.Fatal("replayed mail code")
	}
	return login.Token
}

func TestRegistryPersistsOnlyEmailHash(t *testing.T) {
	const email = "dyn-test@example.org"
	path := filepath.Join(t.TempDir(), "owners.db")
	s := testRegistry(t, path)
	id := signIn(t, s, "Dyn-Test@Example.org")
	if out := api(t, s, id, `{"action":"reserve","name":"desk"}`); out.Error != "" {
		t.Fatal(out.Error)
	}
	var owner string
	if err := s.db.QueryRow("SELECT owner FROM hosts WHERE name='desk'").Scan(&owner); err != nil || owner != s.auth.digest("owner", email) {
		t.Fatal("expected the keyed hash of the normalized address")
	}
	if err := s.db.Close(); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(path)
	if err != nil || !bytes.Contains(raw, []byte(owner)) || bytes.Contains(bytes.ToLower(raw), []byte(email)) {
		t.Fatal("registry must persist the owner hash without the email address")
	}
}

func TestMailCodes(t *testing.T) {
	s := testRegistry(t, ":memory:")
	now := time.Now()
	ip := netip.MustParseAddr("8.8.8.8")
	ctx := t.Context()
	for _, bad := range []string{"Name <test@example.org>", "test@localhost", "test@a..b.org", "abc@example.org\r\nBcc: other@example.org", "root@[127.0.0.1]", "a@.example.org"} {
		if _, e := s.auth.start(ctx, now, ip, bad, "de"); e != "invalid_email" {
			t.Fatal("accepted invalid address")
		}
	}
	var pin string
	s.auth.send = func(_ context.Context, to, code, lang string) error { pin = code; return nil }
	pending, e := s.auth.start(ctx, now, ip, "First@Example.org", "de")
	if e != "" {
		t.Fatal(e)
	}
	if _, e = s.auth.start(ctx, now, ip, " first@example.ORG ", "de"); e != "rate_limit" {
		t.Fatal("case bypass")
	}
	for i := range 5 {
		_, e = s.auth.verify(now, pending, "incorrect")
		if i < 4 && e != "wrong_code" || i == 4 && e != "expired" {
			t.Fatalf("attempt %d gave %s", i, e)
		}
	}
	if _, e = s.auth.verify(now, pending, pin); e != "expired" {
		t.Fatal("code not retired")
	}
	pending, _ = s.auth.start(ctx, now.Add(time.Minute), ip, "first@example.org", "de")
	if _, e = s.auth.verify(now.Add(11*time.Minute), pending, pin); e != "expired" {
		t.Fatal("stale code accepted")
	}
	for i := range 6 {
		if _, e = s.auth.start(ctx, now, ip, fmt.Sprintf("e%d@example.org", i), "de"); e != "" {
			t.Fatal(e)
		}
	}
	if _, e = s.auth.start(ctx, now, netip.MustParseAddr("8.8.8.9"), "more@example.org", "de"); e != "rate_limit" {
		t.Fatal("network bypass")
	}
}

func TestMailPrivacyMatchesDesktop(t *testing.T) {
	if len(mailText) != 16 {
		t.Fatal("missing mail translations")
	}
	for lang, body := range mailText {
		data, err := os.ReadFile(filepath.Join("..", "..", "ui", "lang", "dyndns", lang+".json"))
		if err != nil {
			t.Fatal(err)
		}
		var messages map[string]string
		if err := json.Unmarshal(data, &messages); err != nil {
			t.Fatal(err)
		}
		if notice := messages["dyndns.email_privacy"]; notice == "" || !strings.HasSuffix(body[1], "\n\n"+notice) {
			t.Errorf("%s sign-in email must end with the Desktop privacy notice", lang)
		}
	}
}

func TestCheckNameBeforeLogin(t *testing.T) {
	s := testRegistry(t, ":memory:")
	const check = `{"action":"check","name":"  Home-Office "}`
	for i := range 12 {
		out := api(t, s, "", check)
		if out.Error != "" || out.Available == nil || !*out.Available || out.Key != "" || out.Token != "" || len(out.Names) != 0 {
			t.Fatalf("check %d did not return just availability: %s", i+1, out.Error)
		}
	}
	if api(t, s, "", check).Error != "rate_limit" || len(s.auth.sessions) != 0 || len(s.auth.sent) != 0 {
		t.Fatal("checks must be limited independently of email and login")
	}
	id := signIn(t, s, "user@example.org")
	if api(t, s, id, `{"action":"reserve","name":"home-office"}`).Error != "" {
		t.Fatal("checking should not have claimed the name or blocked reservation")
	}
}

func TestCheckNameVisibility(t *testing.T) {
	s := testRegistry(t, ":memory:")
	id := signIn(t, s, "user@example.org")
	for _, invalid := range []string{"mail", "ab", "bad--label", "other.test"} {
		out := api(t, s, "", fmt.Sprintf(`{"action":"check","name":%q}`, invalid))
		if out.Error != "invalid_name" || out.Available != nil {
			t.Fatal("invalid or reserved name was accepted")
		}
	}
	const check = `{"action":"check","name":"desk"}`
	if out := api(t, s, id, `{"action":"reserve","name":"desk"}`); out.Error != "" {
		t.Fatal(out.Error)
	}
	for _, login := range []string{"", id} {
		b, err := json.Marshal(api(t, s, login, check))
		if err != nil || string(b) != `{"available":false}` {
			t.Fatal("a reserved name must be unavailable without exposing its record")
		}
	}
	s.db.Close()
	if out := api(t, s, "", check); out.Error != "unavailable" || out.Available != nil {
		t.Fatal("database failure was reported as availability")
	}
}

func TestNameCheckWindow(t *testing.T) {
	var a auth
	now := time.Now()
	ip := netip.MustParseAddr("2001:db8:2::1")
	for range 12 {
		if !a.allowCheck(now, ip) {
			t.Fatal("limit reached early")
		}
	}
	if a.allowCheck(now.Add(59*time.Second), netip.MustParseAddr("2001:db8:2::2")) ||
		!a.allowCheck(now, netip.MustParseAddr("2001:db8:2:1::1")) ||
		!a.allowCheck(now.Add(time.Minute), ip) {
		t.Fatal("wrong client scope or expiry")
	}
}

func TestThreeNamesAndIsolation(t *testing.T) {
	s := testRegistry(t, ":memory:")
	id := signIn(t, s, "first@example.org")
	if api(t, s, id, `{"action":"reserve","name":"mail"}`).Error != "invalid_name" {
		t.Fatal("reserved name")
	}
	var wg sync.WaitGroup
	var added, limited atomic.Int32
	for i := range 16 {
		wg.Go(func() {
			res := api(t, s, id, fmt.Sprintf(`{"action":"reserve","name":"Home-%d"}`, i))
			switch res.Error {
			case "":
				added.Add(1)
			case "limit":
				limited.Add(1)
			default:
				t.Errorf("reserve: %s", res.Error)
			}
		})
	}
	wg.Wait()
	names := api(t, s, id, `{"action":"list"}`).Names
	if added.Load() != 3 || limited.Load() != 13 || len(names) != 3 {
		t.Fatal("quota violation", added.Load(), limited.Load())
	}
	n := names[0]
	if n.IPv4+n.IPv6+n.KeyID+n.Mode != "" {
		t.Fatal("reservation published a record")
	}
	other := signIn(t, s, "second@example.org")
	if api(t, s, other, fmt.Sprintf(`{"action":"reserve","name":%q}`, n.Name)).Error != "taken" {
		t.Fatal("collision")
	}
	for _, a := range []string{"configure", "stop", "delete"} {
		if api(t, s, other, fmt.Sprintf(`{"action":%q,"name":%q,"confirm":%q,"mode":"router","family":"ipv4"}`, a, n.Name, n.Name)).Error != "not_found" {
			t.Fatal("ownership check", a)
		}
	}
	if api(t, s, id, fmt.Sprintf(`{"action":"delete","name":%q}`, n.Name)).Error != "confirm" {
		t.Fatal("confirmation missing")
	}
	api(t, s, id, `{"action":"logout"}`)
	if api(t, s, id, `{"action":"list"}`).Error != "expired" {
		t.Fatal("stale session")
	}
}

func nic(s *registry, name, key, ip, query string) string {
	req := httptest.NewRequest(http.MethodGet, "/nic/update"+query, nil)
	req.Header.Set("X-Real-IP", ip)
	req.Header.Set("X-Forwarded-For", "100.64.0.9")
	if key != "" {
		req.SetBasicAuth(name, key)
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, req)
	return strings.TrimSpace(w.Body.String())
}

func TestUpdateLifecycle(t *testing.T) {
	path := filepath.Join(t.TempDir(), "db")
	s := testRegistry(t, path)
	id := signIn(t, s, "owner@example.org")
	res := api(t, s, id, `{"action":"reserve","name":"my-box"}`)
	if res.Error != "" {
		t.Fatal(res.Error)
	}
	const setup = `{"action":"configure","name":"my-box","mode":"router","family":"both"}`
	key := api(t, s, id, setup).Key
	host := "my-box." + dyndns.Zone
	for _, c := range []struct{ name, key, ip, query, want string }{
		{host, key, "8.8.8.8", "?hostname=" + host, "good 8.8.8.8"},
		{"my-box", key, "8.8.8.8", "", "nochg 8.8.8.8"},
		{"my-box", key, "2606:4700:4700::1111", "", "good 2606:4700:4700::1111"},
		{"my-box", key, "8.8.8.8", "?hostname=not-me", "nohost"},
		{"my-box", key, "8.8.8.8", "?myip=1.1.1.1", "badip"},
		{"my-box", key, "8.8.8.8", "?password=ignored", "badagent"},
		{"my-box", key, "8.8.8.8", "?hostname=my-box&hostname=my-box", "badagent"},
		{"other", key, "8.8.8.8", "", "badauth"},
		{"my-box", "", "8.8.8.8", "", "badauth"},
		{"my-box", token(), "8.8.8.8", "", "badauth"},
	} {
		if got := nic(s, c.name, c.key, c.ip, c.query); got != c.want {
			t.Errorf("%s != %s", got, c.want)
		}
	}
	for _, ip := range []string{"127.0.0.1", "10.0.0.1", "169.254.169.254", "100.64.3.2", "::1", "fc00::1", "::ffff:10.1.2.3", "2001:db8::1", "ff02::1", "203.0.113.1", "194.13.80.197", "23.94.63.151", "64:ff9b::a00:1"} {
		if nic(s, host, key, ip, "") != "badip" {
			t.Fatalf("accepted %s", ip)
		}
	}
	l := api(t, s, id, `{"action":"list"}`)
	if len(l.Names) != 1 || l.Key != "" || l.Names[0].IPv4 != "8.8.8.8" || l.Names[0].IPv6 != "2606:4700:4700::1111" || !l.Names[0].Pending {
		t.Fatal("wrong public state")
	}
	if err := s.db.Close(); err != nil {
		t.Fatal(err)
	}
	s = testRegistry(t, path)
	var calls int
	s.publish = func(ctx context.Context, name, v4, v6 string) error {
		calls++
		if name != "my-box" || v4 != "8.8.8.8" || v6 == "" {
			t.Fatal("lost persistent intent")
		}
		return nil
	}
	if err := s.flush(t.Context(), time.Now()); err != nil || calls != 1 {
		t.Fatal(err, calls)
	}
	id = signIn(t, s, "OWNER@example.org")
	next := api(t, s, id, `{"action":"configure","name":"my-box","mode":"auto","family":"ipv4"}`)
	if next.Key == "" || next.Key == key || next.Names[0].IPv6 != "" || nic(s, host, key, "8.8.8.8", "") != "badauth" {
		t.Fatal("key replacement")
	}
	if nic(s, host, next.Key, "2606:4700:4700::1111", "") != "badip" {
		t.Fatal("family not restricted")
	}
	if nic(s, host, next.Key, "8.8.8.8", "") != "good 8.8.8.8" {
		t.Fatal("failed activation")
	}
	if api(t, s, id, `{"action":"stop","name":"my-box"}`).Error != "" || nic(s, host, next.Key, "8.8.8.8", "") != "badauth" {
		t.Fatal("stop failed")
	}
}
