// Package wbserver is the standalone WasBas HTTP runtime. It does not expose
// the AuraGo desktop, configuration service, agent or authentication tokens.
package wbserver

import (
	"bytes"
	_ "embed"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"os"
	"slices"
	"strconv"
	"strings"
	"time"

	"aurago/internal/wbapp"
	"gopkg.in/yaml.v3"
)

//go:embed wasbas.yaml
var Template []byte

type Config struct {
	Setup  bool   `yaml:"setup_complete"`
	Hash   string `yaml:"package_sha256"`
	Server struct {
		Listen string
		Origin string
		Public bool   `yaml:"public_access"`
		Guests bool   `yaml:"anonymous_access"`
		Cert   string `yaml:"tls_cert"`
		Key    string `yaml:"tls_key"`
		Proxy  string `yaml:"trusted_tls_proxy"`
	}
	Files struct {
		Read, Write, Delete bool
		MaxFile             int64 `yaml:"max_file_bytes"`
		MaxTotal            int64 `yaml:"max_storage_bytes"`
	}
	Database struct {
		Create, Read, Insert, Update, Delete bool
		Named                                bool  `yaml:"named_queries"`
		MaxDB                                int64 `yaml:"max_database_bytes"`
	}
	LLM, Decisions Model
	Network        struct {
		HTTPS   bool              `yaml:"outbound_https"`
		WSS     bool              `yaml:"outbound_websockets"`
		Targets map[string]Target `yaml:"allowed_services"`
	}
	Services struct {
		Functions  bool `yaml:"server_functions"`
		Webhooks   bool
		Websockets bool
		Actions    []string          `yaml:"allowed_actions"`
		Public     []string          `yaml:"public_actions"`
		Secrets    map[string]string `yaml:"webhook_keys"`
		Rooms      map[string]string
	}
}
type Target struct {
	URL    string
	Method string
	Secret string `yaml:"key_env"`
}
type Model struct {
	Enabled   bool
	URL       string `yaml:"base_url"`
	Model     string
	Secret    string `yaml:"api_key_env"`
	Local     bool   `yaml:"allow_loopback"`
	Total     int    `yaml:"max_requests_per_day"`
	PerUser   int    `yaml:"per_user"`
	PerIP     int    `yaml:"per_ip"`
	PerAction int    `yaml:"per_action"`
	Tokens    int    `yaml:"max_tokens"`
}

func (m Model) validate() error {
	if !m.Enabled {
		return nil
	}
	if m.Model == "" || len(m.Model) > 128 || m.Total < 1 || m.PerUser < 1 || m.PerIP < 1 || m.PerAction < 1 || m.Tokens < 1 || m.Tokens > 8192 {
		return errors.New("set model and all request and token limits")
	}
	if m.Secret != "" && os.Getenv(m.Secret) == "" {
		return errors.New("missing model key environment variable")
	}
	_, err := endpoint(m.URL, m.Local, false)
	return err
}
func Parse(b []byte) (Config, error) {
	var c Config
	d := yaml.NewDecoder(bytes.NewReader(b))
	d.KnownFields(true)
	if len(b) > 128<<10 || d.Decode(&c) != nil || d.Decode(&struct{}{}) != io.EOF {
		return c, errors.New("invalid wasbas.yaml")
	}
	return c, nil
}
func (c Config) Validate(p *wbapp.Package) error {
	if !c.Setup || p == nil || p.Hash != c.Hash || len(c.Hash) != 64 {
		return errors.New("review setup_complete and package_sha256")
	}
	h, port, e := net.SplitHostPort(c.Server.Listen)
	u, err := url.Parse(c.Server.Origin)
	n, pe := strconv.ParseUint(port, 10, 16)
	if u != nil && u.Port() != "" {
		hp := u.Port()
		if _, e := strconv.ParseUint(hp, 10, 16); e != nil || hp == "0" {
			return errors.New("invalid origin port")
		}
	}
	if e != nil || pe != nil || n == 0 || err != nil || u.Hostname() == "" || u.User != nil || u.Scheme+"://"+u.Host != c.Server.Origin {
		return errors.New("invalid listen address or origin")
	}
	proxy := c.Server.Proxy != ""
	tls := c.Server.Cert != "" && c.Server.Key != ""
	if (c.Server.Cert == "") != (c.Server.Key == "") || proxy && tls {
		return errors.New("choose one TLS termination mode")
	}
	if c.Database.Named && !c.Database.Read {
		return errors.New("named_queries requires database.read")
	}
	if c.Files.MaxTotal < c.Files.MaxFile || c.Files.MaxTotal < c.Database.MaxDB {
		return errors.New("storage limit smaller than individual file or database limit")
	}
	if c.Server.Public {
		if u.Scheme != "https" || !tls && !proxy || proxy && (!net.ParseIP(c.Server.Proxy).IsLoopback() || !net.ParseIP(h).IsLoopback()) {
			return errors.New("public mode requires TLS or a named loopback TLS proxy")
		}
	} else if !net.ParseIP(h).IsLoopback() || proxy || !net.ParseIP(u.Hostname()).IsLoopback() || u.Host != c.Server.Listen || u.Scheme != "http" && u.Scheme != "https" || (u.Scheme == "https") != tls {
		return errors.New("local mode requires matching loopback addresses")
	}
	if c.Files.MaxFile < 1 || c.Files.MaxFile > 1<<20 || c.Files.MaxTotal < 4096 || c.Files.MaxTotal > 1<<30 || c.Database.MaxDB < 4096 || c.Database.MaxDB > 32<<20 {
		return errors.New("invalid storage limits")
	}
	if err = c.LLM.validate(); err != nil {
		return fmt.Errorf("llm: %w", err)
	}
	if err = c.Decisions.validate(); err != nil {
		return fmt.Errorf("decisions: %w", err)
	}
	if len(c.Services.Public) > 0 && !c.Server.Guests || len(c.Services.Secrets) > 0 && !c.Services.Webhooks || len(c.Services.Rooms) > 0 && !c.Services.Websockets {
		return errors.New("disabled service has active grants")
	}
	check := func(name string) bool {
		a, ok := p.Actions[name]
		if !c.Services.Functions || !ok || len(a.Image) == 0 || !wbapp.ValidID(name) {
			return false
		}
		for _, grant := range a.Grants {
			if grant == "channels.broadcast" && c.Services.Websockets {
				continue
			}
			if !slices.Contains(c.grants(), grant) {
				return false
			}
		}
		return true
	}
	for _, list := range [][]string{c.Services.Public, c.Services.Actions} {
		for _, name := range list {
			if !check(name) {
				return errors.New("unknown or disabled action")
			}
		}
	}
	for name, env := range c.Services.Secrets {
		if !check(name) || len(os.Getenv(env)) < 32 {
			return errors.New("invalid webhook action or key")
		}
	}
	for room, name := range c.Services.Rooms {
		if !wbapp.ValidID(room) || !check(name) {
			return errors.New("invalid room or room handler")
		}
	}
	for name, t := range c.Network.Targets {
		ws := strings.HasPrefix(t.URL, "wss://")
		if !wbapp.ValidID(name) || ws && !c.Network.WSS || !ws && !c.Network.HTTPS || !ws && t.Method != "GET" && t.Method != "POST" || t.Secret != "" && os.Getenv(t.Secret) == "" {
			return errors.New("invalid service grant")
		}
		if _, e := endpoint(t.URL, false, ws); e != nil {
			return e
		}
	}
	return nil
}
func (c Config) grants() []string {
	var caps []string
	for k, on := range map[string]bool{
		"files.read": c.Files.Read, "files.write": c.Files.Write, "files.delete": c.Files.Delete,
		"database.open":   c.Database.Create || c.Database.Read || c.Database.Insert || c.Database.Update || c.Database.Delete,
		"database.create": c.Database.Create, "database.read": c.Database.Read, "database.insert": c.Database.Insert,
		"database.update": c.Database.Update, "database.delete": c.Database.Delete, "database.named_queries": c.Database.Read && c.Database.Named,
		"agent": c.LLM.Enabled, "decisions": c.Decisions.Enabled, "server": c.Services.Functions,
		"network.https": c.Network.HTTPS, "network.wss": c.Network.WSS, "channels": c.Services.Websockets,
	} {
		if on {
			caps = append(caps, k)
		}
	}
	return caps
}

const sessionTTL = 8 * time.Hour
