package server

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"mime"
	"net/http"
	"strconv"
	"strings"

	"aurago/internal/security"
	"aurago/internal/tools"
)

type studioDestination struct {
	Provider string `json:"provider"`
	Account  string `json:"account,omitempty"`
	Target   string `json:"target,omitempty"`
	Create   bool   `json:"create"`
	Existing bool   `json:"existing"`
	Reason   string `json:"reason,omitempty"`
	Binding  string `json:"binding,omitempty"`
}

type studioPublication struct {
	dest      studioDestination
	cfg       tools.HomepageConfig
	publisher tools.HomepageStudioPublisher
}

// Bind the reviewed destination to this server's saved account, credentials,
// workspace and grants. Recheck on POST and once more under the workspace lock.
func studioDestinationFor(s *Server, key []byte, provider string) studioPublication {
	s.CfgMu.RLock()
	defer s.CfgMu.RUnlock()
	c := s.Cfg
	h := c.Homepage
	item := studioPublication{dest: studioDestination{Provider: provider}}
	d, p := &item.dest, &item.publisher
	item.cfg = tools.HomepageConfig{WorkspacePath: h.WorkspacePath, DockerHost: c.Docker.Host, WebServerPort: h.WebServerPort, WebServerDomain: h.WebServerDomain, WebServerInternalOnly: h.WebServerInternalOnly}
	if !c.VirtualDesktop.Enabled || c.VirtualDesktop.ReadOnly || !h.Enabled || h.WorkspacePath == "" || s.HomepageRegistryDB == nil {
		d.Reason = "workspace"
		return item
	}
	mac := hmac.New(sha256.New, key)
	enc := json.NewEncoder(mac)
	secret := func(name string) string {
		if s.Vault == nil {
			return ""
		}
		value, err := s.Vault.ReadSecret(name)
		if err != nil || strings.TrimSpace(value) == "" {
			return ""
		}
		security.RegisterSensitive(value)
		_ = enc.Encode(value)
		return value
	}
	docker := h.AllowContainerManagement && c.Docker.Enabled && !c.Docker.ReadOnly
	switch provider {
	case "netlify":
		n := c.Netlify
		d.Account, d.Target, d.Create, d.Existing = n.TeamSlug, n.DefaultSiteID, n.AllowSiteManagement, true
		switch {
		case !n.Enabled:
			d.Reason = "off"
		case n.ReadOnly || !n.AllowDeploy:
			d.Reason = "denied"
		default:
			if token := secret("netlify_token"); token != "" {
				p.Netlify = netlifyServerConfig(s, token)
			} else {
				d.Reason = "setup"
			}
		}
	case "vercel":
		v := c.Vercel
		d.Account = v.TeamID
		if v.TeamSlug != "" {
			d.Account = v.TeamSlug
		}
		_ = enc.Encode(v.TeamID)
		d.Target = v.DefaultProjectID
		d.Existing = strings.HasPrefix(v.DefaultProjectID, "prj_")
		d.Create = v.DefaultProjectID == "" && v.AllowProjectManagement
		switch {
		case !v.Enabled:
			d.Reason = "off"
		case v.ReadOnly || !v.AllowDeploy:
			d.Reason = "denied"
		case !docker:
			d.Reason = "docker"
		case (!d.Existing && !d.Create) || (v.TeamSlug != "" && v.TeamID == ""):
			d.Reason = "setup"
		default:
			if token := secret("vercel_token"); token != "" {
				p.Vercel = vercelServerConfig(s, token)
			} else {
				d.Reason = "setup"
			}
		}
	case "here_now":
		a := c.HereNow
		d.Account, d.Create, d.Existing = a.DefaultAccount, true, true
		switch {
		case !a.Enabled:
			d.Reason = "off"
		case a.ReadOnly || !a.AllowPublish:
			d.Reason = "denied"
		default:
			if token := secret("here_now_api_key"); token != "" {
				p.HereNow = tools.HereNowConfig{DefaultAccount: a.DefaultAccount, APIKey: token, AllowPublish: true}
			} else {
				d.Reason = "setup"
			}
		}
	case "remote":
		switch {
		case !h.AllowDeploy:
			d.Reason = "denied"
		case h.DeployHost == "" || h.DeployUser == "" || h.DeployPath == "" || h.DeployPort < 0 || h.DeployPort > 65535:
			d.Reason = "setup"
		default:
			remote := tools.HomepageDeployConfig{Host: h.DeployHost, Port: h.DeployPort, User: h.DeployUser, Path: h.DeployPath, Method: h.DeployMethod, Key: secret("homepage_deploy_key")}
			if remote.Key == "" {
				remote.Password = secret("homepage_deploy_password")
			}
			if remote.Port == 0 {
				remote.Port = 22
			}
			if remote.Key == "" && remote.Password == "" {
				d.Reason = "setup"
				break
			}
			p.Remote = remote
			_ = enc.Encode(remote.User)
			d.Account = remote.Host + ":" + strconv.Itoa(remote.Port)
			d.Target = remote.Path
		}
	case "local":
		switch {
		case !h.WebServerEnabled:
			d.Reason = "off"
		case !docker:
			d.Reason = "docker"
		default:
			p.Local = true
			if item.cfg.WebServerPort == 0 {
				item.cfg.WebServerPort = 8080
			}
			d.Account = "Caddy"
			d.Target = h.WebServerDomain
			if d.Target == "" {
				d.Target = ":" + strconv.Itoa(item.cfg.WebServerPort)
			}
		}
	default:
		d.Reason = "off"
	}
	if d.Reason == "" {
		_ = enc.Encode(d)
		_ = enc.Encode(item.cfg)
		d.Binding = hex.EncodeToString(mac.Sum(nil))
	}
	return item
}

func handleHomepageStudioPublish(s *Server) http.HandlerFunc {
	key := []byte(rand.Text())
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		op := desktopRead
		if r.Method == http.MethodPost {
			op = desktopExecute
		} else if r.Method != http.MethodGet {
			w.Header().Set("Allow", "GET, POST")
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if !requireDesktopOperation(s, w, r, desktopScopeAdmin, op) {
			return
		}
		if r.Method == http.MethodGet {
			provider := r.URL.Query().Get("provider")
			if provider == "" {
				destinations := []studioDestination{}
				for _, name := range []string{"netlify", "vercel", "here_now", "remote", "local"} {
					item := studioDestinationFor(s, key, name)
					if item.dest.Reason == "workspace" {
						jsonError(w, "Homepage workspace unavailable", 503)
						return
					}
					destinations = append(destinations, item.dest)
				}
				_ = json.NewEncoder(w).Encode(map[string]any{"destinations": destinations})
				return
			}
			item := studioDestinationFor(s, key, provider)
			if item.dest.Reason != "" || (provider != "here_now" && provider != "netlify") {
				jsonError(w, "Site selection unavailable", 403)
				return
			}
			choices, err := item.publisher.Sites(r.Context(), provider)
			if err != nil {
				jsonError(w, "Could not load sites", 502)
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"sites": choices, "binding": item.dest.Binding})
			return
		}
		if media, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); media != "application/json" {
			jsonError(w, "Expected application/json", 415)
			return
		}
		var req tools.HomepageStudioPublishRequest
		if decodeDesktopJSON(w, r, &req, 64<<10) != nil || !req.Confirmed || req.SiteID <= 0 || len(req.Versions) > 300 || req.Versions["index.html"] == "" {
			jsonError(w, "Invalid publication request", 400)
			return
		}
		item := studioDestinationFor(s, key, req.Provider)
		if item.dest.Reason != "" {
			jsonError(w, "Publication not allowed", 403)
			return
		}
		if req.Binding != item.dest.Binding {
			jsonError(w, "Destination changed", 409)
			return
		}
		if !item.publisher.Accepts(req) {
			jsonError(w, "Invalid destination", 422)
			return
		}
		item.cfg.Context = r.Context()
		result := tools.PublishHomepageStudioSite(item.cfg, s.HomepageRegistryDB, req, func() (tools.HomepageStudioPublisher, bool) {
			current := studioDestinationFor(s, key, req.Provider)
			return current.publisher, current.dest.Reason == "" && current.dest.Binding == req.Binding
		}, s.Logger)
		_ = json.NewEncoder(w).Encode(result)
	}
}
