package server

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net/http"
	"net/netip"
	"slices"
	"strings"
	"sync"
	"time"

	"aurago/internal/dyndns"
	"aurago/internal/security"
)

const dynVaultKey = "desktop_dyndns_updates"

type dynBinding struct {
	Key    string `json:"key"`
	KeyID  string `json:"key_id"`
	Family string `json:"family"`
}

type dynStatus struct {
	Name    string `json:"name"`
	KeyID   string `json:"key_id"`
	Family  string `json:"family"`
	Checked int64  `json:"checked,omitempty"`
	IPv4    string `json:"ipv4,omitempty"`
	IPv6    string `json:"ipv6,omitempty"`
	Revoked bool   `json:"revoked,omitempty"`
}

type desktopDynDNS struct {
	s      *Server
	fetch  func(*http.Request) (*http.Response, error)
	wake   chan struct{}
	change sync.Mutex
	cancel context.CancelFunc
	mu     sync.Mutex
	status map[string]dynStatus
}

func dynRequest(req *http.Request) (*http.Response, error) {
	c, err := security.NewStrictPublicHTTPClientForURLContext(req.Context(), req.URL.String(), 12*time.Second)
	if err != nil {
		return nil, err
	}
	defer c.CloseIdleConnections()
	c.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return c.Do(req)
}

func (d *desktopDynDNS) api(ctx context.Context, in dyndns.Request, id string) dyndns.Reply {
	failure := dyndns.Reply{Error: "unavailable"}
	b, err := json.Marshal(in)
	if err != nil {
		return failure
	}
	req, err := http.NewRequestWithContext(ctx, "POST", "https://"+dyndns.Zone+"/api", bytes.NewReader(b))
	if err != nil {
		return failure
	}
	req.Header.Set("Content-Type", "application/json")
	// The mail code works once. Registered for good, every code would stay hidden in all later output of the process.
	defer security.RegisterScopedSensitiveExact(in.Code)()
	if id != "" {
		security.RegisterSensitive(id)
		req.Header.Set("Authorization", "Bearer "+id)
	}
	resp, err := d.fetch(req)
	if err != nil {
		return failure
	}
	defer resp.Body.Close()
	if resp.StatusCode == 429 {
		return dyndns.Reply{Error: "rate_limit"}
	}
	if resp.StatusCode != 200 {
		return failure
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 8193))
	var out dyndns.Reply
	if err != nil || len(data) > 8192 || json.Unmarshal(data, &out) != nil || len(out.Names) > dyndns.Limit {
		return failure
	}
	for _, record := range out.Names {
		if !dyndns.ValidName(record.Name) {
			return failure
		}
	}
	security.RegisterSensitive(out.Token)
	security.RegisterSensitive(out.Key)
	return out
}

func (d *desktopDynDNS) load() (map[string]dynBinding, error) {
	if d.s.Vault == nil {
		return nil, errors.New("vault unavailable")
	}
	raw, err := d.s.Vault.ReadSecret(dynVaultKey)
	data := make(map[string]dynBinding)
	if errors.Is(err, security.ErrSecretNotFound) {
		return data, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(raw), &data); err != nil || data == nil {
		return nil, errors.New("invalid DynDNS settings")
	}
	for name, b := range data {
		if !dyndns.ValidName(name) || !validDynSecret(b.Key) || len(b.KeyID) != 16 || !dyndns.ValidFamily(b.Family) {
			return nil, errors.New("invalid DynDNS binding")
		}
	}
	return data, nil
}

func validDynSecret(secret string) bool {
	b, err := base64.RawURLEncoding.Strict().DecodeString(secret)
	return err == nil && len(secret) == 43 && len(b) == 32
}

// The updater survives closing a Desktop window, but not a policy revocation.
func (d *desktopDynDNS) run(ctx context.Context) {
	ticker := time.NewTicker(5 * time.Minute)
	defer ticker.Stop()
	for {
		d.sync(ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		case <-d.wake:
		}
	}
}

func (d *desktopDynDNS) sync(parent context.Context) {
	cfg := d.s.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled || cfg.VirtualDesktop.ReadOnly || d.s.Vault == nil {
		return
	}
	ctx, done, err := d.s.beginDesktopRun(parent)
	if err != nil {
		return
	}
	defer done()
	d.change.Lock()
	data, err := d.load()
	ctx, cancel := context.WithCancel(ctx)
	d.cancel = cancel
	d.change.Unlock()
	defer cancel()
	if err != nil {
		return
	}
	for name, b := range data {
		if ctx.Err() != nil {
			return
		}
		d.mu.Lock()
		prev := d.status[name]
		d.mu.Unlock()
		if prev.KeyID == b.KeyID && prev.Revoked {
			continue
		}
		result := dynStatus{Name: name, KeyID: b.KeyID, Family: b.Family}
		if b.Family != "ipv6" {
			result.IPv4, result.Revoked = d.push(ctx, name, b.Key, "v4")
		}
		if ctx.Err() == nil && b.Family != "ipv4" && !result.Revoked {
			result.IPv6, result.Revoked = d.push(ctx, name, b.Key, "v6")
		}
		result.Checked = time.Now().Unix()
		d.mu.Lock()
		if ctx.Err() == nil {
			d.status[name] = result
		}
		d.mu.Unlock()
	}
}

func (d *desktopDynDNS) push(ctx context.Context, name, key, family string) (string, bool) {
	req, err := http.NewRequestWithContext(ctx, "GET", "https://"+family+"."+dyndns.Zone+"/nic/update", nil)
	if err != nil {
		return "", false
	}
	security.RegisterSensitive(key)
	req.SetBasicAuth(name, key)
	security.RegisterSensitive(req.Header.Get("Authorization"))
	resp, err := d.fetch(req)
	if err != nil {
		return "", false
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 128))
	if err != nil {
		return "", false
	}
	if resp.StatusCode == 401 && strings.TrimSpace(string(body)) == "badauth" {
		return "", true
	}
	code, raw, _ := strings.Cut(strings.TrimSpace(string(body)), " ")
	ip, err := netip.ParseAddr(raw)
	if resp.StatusCode != 200 || code != "good" && code != "nochg" || err != nil || ip.Is4() != (family == "v4") {
		return "", false
	}
	return ip.String(), false
}

func (d *desktopDynDNS) state(bindings map[string]dynBinding) []dynStatus {
	var local []dynStatus
	d.mu.Lock()
	defer d.mu.Unlock()
	for _, name := range slices.Sorted(maps.Keys(bindings)) {
		b := bindings[name]
		result := d.status[name]
		if result.KeyID != b.KeyID {
			result = dynStatus{Name: name, KeyID: b.KeyID, Family: b.Family}
		}
		local = append(local, result)
	}
	return local
}
