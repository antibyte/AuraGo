package wbserver

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/service"
	"aurago/internal/wbapp"
	"github.com/gorilla/websocket"
)

func testPackage(t *testing.T) (Config, *wbapp.Package) {
	t.Helper()
	c, e := Parse(Template)
	if e != nil {
		t.Fatal(e)
	}
	if c.Setup || c.Server.Guests || c.Server.Public || len(c.grants()) != 0 || c.Services.Webhooks || c.Services.Websockets {
		t.Fatal("unsafe defaults")
	}
	p := &wbapp.Package{Hash: strings.Repeat("a", 64), Page: []byte("visible")}
	if c.Validate(p) == nil {
		t.Fatal("unreviewed")
	}
	c.Setup = true
	c.Hash = p.Hash
	if e = c.Validate(p); e != nil {
		t.Fatal(e)
	}
	return c, p
}
func TestSecurityGates(t *testing.T) {
	c, p := testPackage(t)
	for _, alter := range []func(*Config){
		func(c *Config) { c.Server.Public = true }, func(c *Config) { c.Server.Listen = "0.0.0.0:80" },
		func(c *Config) { c.Services.Public = []string{"unknown"} }, func(c *Config) { c.Hash = "" }, func(c *Config) { c.LLM.Enabled = true },
		func(c *Config) {
			c.Network.HTTPS = true
			c.Network.Targets = map[string]Target{"s": {URL: "https://127.0.0.1/", Method: "GET"}}
		},
	} {
		copy := c
		alter(&copy)
		if copy.Validate(p) == nil {
			t.Error("accepted invalid settings")
		}
	}
	if _, e := Parse(append(slices.Clone(Template), []byte("unknown_field: true\n")...)); e == nil {
		t.Fatal("unknown key")
	}
	for _, addr := range []string{"http://example.org", "https://127.0.0.1", "https://10.1.1.1", "https://[::1]", "https://user@example.com", "https://169.254.169.254"} {
		if _, e := endpoint(addr, false, false); e == nil {
			t.Error(addr)
		}
	}
	if decision(`{"questions":[{"id":"q","options":[{"id":"x"}]}]}`, `{"q":"y"}`).Error == "" {
		t.Error("unknown decision")
	}
}
func testHandler(t *testing.T, c Config, p *wbapp.Package) (*Handler, string) {
	t.Helper()
	srv := httptest.NewUnstartedServer(nil)
	c.Server.Listen = srv.Listener.Addr().String()
	c.Server.Origin = "http://" + c.Server.Listen
	h, e := New(c, p, filepath.Join(t.TempDir(), "state"))
	if e != nil {
		t.Fatal(e)
	}
	srv.Config.Handler = h
	srv.Start()
	t.Cleanup(func() { srv.Close(); h.Close() })
	return h, srv.URL
}
func loginClient(t *testing.T, h *Handler, base, name string) (*http.Client, string) {
	t.Helper()
	password := wbapp.Key()
	if e := User(h.dir, "add", name, []byte(password)); e != nil {
		t.Fatal(e)
	}
	jar, _ := cookiejar.New(nil)
	client := &http.Client{Jar: jar, Timeout: 6 * time.Second}
	req, _ := http.NewRequest("POST", base+"/wb/login", strings.NewReader(url.Values{"name": {name}, "password": {password}}.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Origin", base)
	resp, e := client.Do(req)
	if e != nil {
		t.Fatal(e)
	}
	resp.Body.Close()
	resp, e = client.Get(base + "/wb/info")
	if e != nil {
		t.Fatal(e)
	}
	defer resp.Body.Close()
	var info struct{ Token string }
	if json.NewDecoder(resp.Body).Decode(&info) != nil || info.Token == "" {
		t.Fatal(resp.Status)
	}
	return client, info.Token
}
func TestAuthenticationStorageAndQuota(t *testing.T) {
	c, p := testPackage(t)
	c.Files.Read = true
	c.Files.Write = true
	h, base := testHandler(t, c, p)
	alice, token := loginClient(t, h, base, "Alice")
	bob, other := loginClient(t, h, base, "Bob")
	call := func(client *http.Client, csr, origin, op string, args ...string) (int, wbapp.Reply) {
		data, _ := json.Marshal(wbapp.Request{Op: op, Args: args})
		req, _ := http.NewRequest("POST", base+"/wb/call", bytes.NewReader(data))
		req.Header.Set("Origin", origin)
		req.Header.Set("X-WasBas-CSRF", csr)
		resp, e := client.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer resp.Body.Close()
		var result wbapp.Reply
		if resp.StatusCode == 200 {
			if e = json.NewDecoder(resp.Body).Decode(&result); e != nil {
				t.Fatal(e)
			}
		}
		return resp.StatusCode, result
	}
	if code, r := call(alice, token, base, "file_write", "private", "message"); code != 200 || r.Error != "" {
		t.Fatal(code, r)
	}
	if _, r := call(bob, other, base, "file_read", "private"); r.Error == "" {
		t.Error("cross-account read")
	}
	if code, _ := call(alice, other, base, "file_read", "private"); code != 403 {
		t.Error("csrf")
	}
	if code, _ := call(alice, token, "https://other.invalid", "file_read", "private"); code != 403 {
		t.Error("origin")
	}
	if _, r := call(alice, token, base, "file_delete", "private"); r.Error != "denied" {
		t.Error("delete")
	}
	if _, r := call(alice, token, base, "server_call", "any", "{}"); r.Error != "denied" {
		t.Error("action")
	}
	if _, r := call(alice, token, base, "agent_ask", "question"); r.Error != "denied" {
		t.Error("model")
	}
	if _, r := call(alice, token, base, "file_read", "private"); r.Value != "message" {
		t.Fatal(r)
	}
	m := Model{Total: 2, PerUser: 1, PerIP: 1, PerAction: 1}
	if !h.reserve(t.Context(), m, "ask", "Alice", "ip", "a") || h.reserve(t.Context(), m, "ask", "Alice", "ip2", "b") || h.reserve(t.Context(), m, "ask", "Bob", "ip", "b") || h.reserve(t.Context(), m, "ask", "Bob", "ip2", "a") || !h.reserve(t.Context(), m, "ask", "Bob", "ip2", "b") || h.reserve(t.Context(), m, "ask", "Eve", "ip3", "c") {
		t.Fatal("quota")
	}
	if e := User(h.dir, "remove", "Alice", nil); e != nil {
		t.Fatal(e)
	}
	if code, _ := call(alice, token, base, "file_read", "private"); code != 401 {
		t.Fatal("revocation")
	}
	fresh, next := loginClient(t, h, base, "Alice")
	if _, r := call(fresh, next, base, "file_read", "private"); r.Error == "" {
		t.Error("account name reuse revealed private data")
	}
}
func TestPrivateInferences(t *testing.T) {
	c, p := testPackage(t)
	model := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/chat/completions" || r.Method != "POST" {
			w.WriteHeader(404)
			return
		}
		var in struct {
			Model string
			Limit int `json:"max_tokens"`
		}
		if json.NewDecoder(r.Body).Decode(&in) != nil || in.Limit != 36 {
			w.WriteHeader(400)
			return
		}
		switch in.Model {
		case "text":
			io.WriteString(w, `{"choices":[{"finish_reason":"stop","message":{"content":"sample"}}]}`)
		case "choice":
			io.WriteString(w, `{"choices":[{"finish_reason":"stop","message":{"content":"{\"q\":\"yes\"}"}}]}`)
		default:
			w.WriteHeader(502)
		}
	}))
	defer model.Close()
	c.LLM = Model{Local: true, URL: model.URL + "/v1", Model: "text", Total: 2, PerUser: 2, PerIP: 2, PerAction: 2, Tokens: 36, Enabled: true}
	c.Decisions = c.LLM
	c.Decisions.Model = "choice"
	h, _ := testHandler(t, c, p)
	user := &session{name: "sample", role: "user"}
	ask := func(q wbapp.Request) wbapp.Reply { return h.call(t.Context(), user, "127.0.0.1", "", q) }
	text := wbapp.Request{Op: "agent_ask", Args: []string{"test"}}
	if got := ask(text); got.Value != "sample" {
		t.Fatal(got)
	}
	if got := ask(wbapp.Request{Op: "decide", Args: []string{`{"questions":[{"id":"q","type":"noul"}]}`}}); !strings.Contains(got.Value, `"decision":"yes"`) {
		t.Fatal(got)
	}
	h.cfg.LLM.Model = "broken"
	if got := ask(text); got.Error != "model_failed" {
		t.Fatal(got)
	}
	if got := ask(text); got.Error != "quota" {
		t.Fatal(got)
	}
}

func TestEventsWithoutBrowser(t *testing.T) {
	c, p := testPackage(t)
	d, e := wbapp.Compile(t.Context(), []service.File{
		{Path: "wasbas.json", Text: `{"entry":"main.bas","backend":{"actions":{"say":{"function":"Chat","fields":{"text":"string"},"grants":["channels.broadcast"]}}}}`},
		{Path: "main.bas", Text: "Print 1"},
		{Path: "server/api.bas", Text: `Function Chat(payload As String) As String
 Dim j As Integer
 j = ChannelBroadcast("lobby", payload)
 Return "{""ok"":true}"
End Function
`}})
	if e != nil {
		t.Fatal(e)
	}
	p.Definition = d
	key := wbapp.Key()
	t.Setenv("WB_TEST_KEY", key)
	c.Services.Functions = true
	c.Services.Webhooks = true
	c.Services.Websockets = true
	c.Services.Secrets = map[string]string{"say": "WB_TEST_KEY"}
	c.Services.Rooms = map[string]string{"lobby": "say"}
	h, base := testHandler(t, c, p)
	client, _ := loginClient(t, h, base, "Bob")
	head := http.Header{"Origin": {base}}
	u, _ := url.Parse(base)
	for _, cookie := range client.Jar.Cookies(u) {
		head.Add("Cookie", cookie.String())
	}
	conn, _, e := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(base, "http")+"/rooms/lobby", head)
	if e != nil {
		t.Fatal(e)
	}
	defer conn.Close()
	payload := `{"text":"hello"}`
	conn.SetReadDeadline(time.Now().Add(10 * time.Second))
	if e = conn.WriteMessage(websocket.TextMessage, []byte(payload)); e != nil {
		t.Fatal(e)
	}
	read := func() {
		_, msg, e := conn.ReadMessage()
		if e != nil || string(msg) != payload {
			t.Fatal(e, string(msg))
		}
	}
	read()
	stamp := strconv.FormatInt(time.Now().Unix(), 10)
	mac := hmac.New(sha256.New, []byte(key))
	io.WriteString(mac, "say."+stamp+"."+payload)
	hook := func(signature string) int {
		req, _ := http.NewRequestWithContext(context.Background(), "POST", base+"/hooks/say", strings.NewReader(payload))
		req.Header.Set("X-WasBas-Time", stamp)
		req.Header.Set("X-WasBas-Signature", signature)
		resp, e := client.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer resp.Body.Close()
		return resp.StatusCode
	}
	sig := fmt.Sprintf("%x", mac.Sum(nil))
	if hook("invalid") != 403 || hook(sig) != 200 || hook(sig) != 409 {
		t.Fatal("webhook signature or replay")
	}
	read()
}
