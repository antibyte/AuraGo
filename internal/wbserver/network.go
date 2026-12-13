package wbserver

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
	"unicode/utf8"

	"aurago/internal/security"
	"aurago/internal/wbapp"
	"github.com/gorilla/websocket"
)

var errEndpoint = errors.New("invalid or restricted service endpoint")

func endpoint(raw string, local, ws bool) (*url.URL, error) {
	u, e := url.Parse(raw)
	if e != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || strings.Contains(u.Host, "%") {
		return nil, errEndpoint
	}
	ip := net.ParseIP(u.Hostname())
	if local {
		if !ip.IsLoopback() || ws || u.Scheme != "http" && u.Scheme != "https" {
			return nil, errEndpoint
		}
	} else if ws && u.Scheme != "wss" || !ws && u.Scheme != "https" || ip != nil && security.IsRestrictedNetworkIP(ip) {
		return nil, errEndpoint
	}
	return u, nil
}

// Resolve once, reject mixed public/private answers and dial the approved IP.
// TLS continues to verify the configured hostname. No proxy or redirects.
func pinned(u *url.URL, local bool) func(context.Context, string, string) (net.Conn, error) {
	return func(ctx context.Context, network, addr string) (net.Conn, error) {
		h, p, e := net.SplitHostPort(addr)
		if e != nil || !strings.EqualFold(h, u.Hostname()) {
			return nil, errEndpoint
		}
		addrs, e := net.DefaultResolver.LookupIPAddr(ctx, h)
		if e != nil || len(addrs) == 0 {
			return nil, errEndpoint
		}
		for _, a := range addrs {
			if a.Zone != "" || local && !a.IP.IsLoopback() || !local && security.IsRestrictedNetworkIP(a.IP) {
				return nil, errEndpoint
			}
		}
		return (&net.Dialer{Timeout: 6 * time.Second}).DialContext(ctx, "tcp", net.JoinHostPort(addrs[0].IP.String(), p))
	}
}
func headers(key string) http.Header {
	h := http.Header{}
	if key != "" {
		v := os.Getenv(key)
		security.RegisterSensitive(v)
		h.Set("Authorization", "Bearer "+v)
	}
	return h
}
func fetch(ctx context.Context, t Target, local bool, body string) (string, error) {
	u, e := endpoint(t.URL, local, false)
	if e != nil {
		return "", e
	}
	if len(body) > 128<<10 {
		return "", errEndpoint
	}
	if t.Method == "GET" {
		body = ""
	}
	req, e := http.NewRequestWithContext(ctx, t.Method, u.String(), strings.NewReader(body))
	if e != nil {
		return "", errEndpoint
	}
	req.Header = headers(t.Secret)
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	tr := &http.Transport{DialContext: pinned(u, local), TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12}, DisableKeepAlives: true, MaxResponseHeaderBytes: 32768}
	client := http.Client{Transport: tr, Timeout: 40 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, e := client.Do(req)
	if e != nil {
		return "", errEndpoint
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return "", errEndpoint
	}
	data, e := io.ReadAll(io.LimitReader(res.Body, 1<<20+1))
	if e != nil || len(data) > 1<<20 || !utf8.Valid(data) {
		return "", errEndpoint
	}
	if t.Secret != "" && bytes.Contains(data, []byte(os.Getenv(t.Secret))) {
		return "", errEndpoint
	}
	return string(data), nil
}
func connect(ctx context.Context, t Target) (*websocket.Conn, error) {
	u, e := endpoint(t.URL, false, true)
	if e != nil {
		return nil, e
	}
	d := websocket.Dialer{NetDialContext: pinned(u, false), HandshakeTimeout: 6 * time.Second, TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12}}
	c, resp, e := d.DialContext(ctx, u.String(), headers(t.Secret))
	if resp != nil {
		resp.Body.Close()
	}
	if e != nil {
		return nil, errEndpoint
	}
	c.SetReadLimit(65536)
	return c, nil
}

type choice struct {
	ID, Label string
	Value     *float64
}
type evaluation struct {
	Questions []struct {
		ID, Type string
		Options  []choice
	}
}

func decision(raw string, output string) wbapp.Reply {
	var req evaluation
	var picks map[string]string
	if json.Unmarshal([]byte(raw), &req) != nil || len(req.Questions) == 0 || len(req.Questions) > 16 || json.Unmarshal([]byte(output), &picks) != nil || len(picks) != len(req.Questions) {
		return wbapp.Fail("invalid_decision")
	}
	answers := map[string]any{}
	for _, q := range req.Questions {
		pick := picks[q.ID]
		if pick == "" || q.ID == "" || answers[q.ID] != nil {
			return wbapp.Fail("invalid_decision")
		}
		opts := q.Options
		if q.Type == "noul" && len(opts) == 0 {
			opts = []choice{{ID: "yes", Label: "Yes"}, {ID: "no", Label: "No"}}
		}
		for _, opt := range opts {
			if opt.ID != pick {
				continue
			}
			if answers[q.ID] != nil {
				return wbapp.Fail("invalid_decision")
			}
			answer := map[string]any{"type": q.Type, "decision": pick, "choice": opt.Label}
			if opt.Value != nil {
				answer["score"] = *opt.Value
			}
			answers[q.ID] = answer
		}
		if answers[q.ID] == nil {
			return wbapp.Fail("invalid_decision")
		}
	}
	return wbapp.JSON(map[string]any{"answers": answers, "calibration": "unavailable"})
}
func (m Model) ask(ctx context.Context, q wbapp.Request) wbapp.Reply {
	input := q.Args[0]
	if len(input) > 32768 || strings.TrimSpace(input) == "" {
		return wbapp.Fail("invalid_input")
	}
	system := "Answer the user's question in plain text."
	if q.Op == "decide" {
		var spec evaluation
		if json.Unmarshal([]byte(input), &spec) != nil || len(spec.Questions) == 0 || len(spec.Questions) > 16 {
			return wbapp.Fail("invalid_input")
		}
		system = "Return only a JSON object mapping every question ID to one of its option IDs as a string. For noul without options use yes or no."
	}
	b, _ := json.Marshal(map[string]any{"model": m.Model, "max_tokens": m.Tokens, "messages": []map[string]string{{"role": "system", "content": system}, {"role": "user", "content": input}}})
	v, e := fetch(ctx, Target{strings.TrimRight(m.URL, "/") + "/chat/completions", "POST", m.Secret}, m.Local, string(b))
	var out struct {
		Choices []struct {
			Message struct{ Content string }
			Finish  string `json:"finish_reason"`
		}
	}
	if e != nil || json.Unmarshal([]byte(v), &out) != nil || len(out.Choices) != 1 || out.Choices[0].Finish != "stop" || out.Choices[0].Message.Content == "" {
		return wbapp.Fail("model_failed")
	}
	answer := out.Choices[0].Message.Content
	if q.Op == "decide" {
		return decision(input, answer)
	}
	return wbapp.Reply{Value: answer}
}
