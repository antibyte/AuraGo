package tools

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/url"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"aurago/internal/security"
)

// HomepageStudioPublisher is built from trusted server settings only.
type HomepageStudioPublisher struct {
	Netlify NetlifyConfig        `json:"-"`
	Vercel  VercelConfig         `json:"-"`
	HereNow HereNowConfig        `json:"-"`
	Remote  HomepageDeployConfig `json:"-"`
	Local   bool
}

type HomepageStudioSiteChoice struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

var studioHostName = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$`)
var studioSiteSlug = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$`)

// Accepts binds new and existing sites to distinct operations. A name conflict
// must never turn a request to create a site into an update of another site.
func (p HomepageStudioPublisher) Accepts(r HomepageStudioPublishRequest) bool {
	switch r.Provider {
	case "netlify":
		n := p.Netlify
		return n.Token != "" && n.AllowDeploy && !n.ReadOnly &&
			((!r.Create && looksLikeUUID(r.Target)) || (r.Create && n.AllowSiteManagement && studioHostName.MatchString(r.Target)))
	case "vercel":
		v := p.Vercel
		if v.Token == "" || !v.AllowDeploy || v.ReadOnly || (v.TeamSlug != "" && v.TeamID == "") {
			return false
		}
		if r.Create {
			return v.DefaultProjectID == "" && v.AllowProjectManagement && studioHostName.MatchString(r.Target)
		}
		return r.Target == v.DefaultProjectID && strings.HasPrefix(r.Target, "prj_")
	case "here_now":
		h := p.HereNow
		return h.APIKey != "" && h.AllowPublish && !h.ReadOnly && !r.Preview &&
			((r.Create && studioHostName.MatchString(r.Target)) || (!r.Create && studioSiteSlug.MatchString(r.Target)))
	case "local", "remote":
		if r.Create || r.Preview || r.Target != "" {
			return false
		}
		if r.Provider == "local" {
			return p.Local
		}
		d := p.Remote
		return d.Host != "" && d.User != "" && d.Path != "" && (d.Key != "" || d.Password != "")
	}
	return false
}

// Sites deliberately exposes only selection labels and provider identifiers.
func (p HomepageStudioPublisher) Sites(ctx context.Context, provider string) ([]HomepageStudioSiteChoice, error) {
	var payload struct {
		Status string `json:"status"`
		Sites  []struct {
			ID          string `json:"id"`
			Name        string `json:"name"`
			Slug        string `json:"slug"`
			DisplayName string `json:"displayName"`
		} `json:"sites"`
	}
	unavailable := errors.New("site list unavailable")
	switch provider {
	case "netlify":
		p.Netlify.Context = ctx
		if json.Unmarshal([]byte(NetlifyListSites(p.Netlify)), &payload) != nil || payload.Status != "ok" {
			return nil, unavailable
		}
	case "here_now":
		c, err := NewHereNowClient(p.HereNow.APIKey, p.HereNow.DefaultAccount)
		if err != nil {
			return nil, unavailable
		}
		raw, err := c.ListSites(ctx, "", "", 0, false)
		if err != nil || json.Unmarshal(raw, &payload) != nil || payload.Sites == nil {
			return nil, unavailable
		}
	default:
		return nil, unavailable
	}
	sites := []HomepageStudioSiteChoice{}
	for _, s := range payload.Sites {
		id, name := s.ID, s.Name
		if provider == "here_now" {
			id, name = s.Slug, s.DisplayName
		}
		if !p.Accepts(HomepageStudioPublishRequest{Provider: provider, Target: id}) || security.Scrub(id) != id {
			continue
		}
		if name == "" || len(name) > 200 {
			name = id
		}
		sites = append(sites, HomepageStudioSiteChoice{ID: id, Name: security.Scrub(name)})
	}
	return sites, nil
}

type studioUpload struct {
	result HomepageStudioPublishResult
	record HomepageDeploymentRecord
}

func (p HomepageStudioPublisher) upload(cfg, source HomepageConfig, dir string, r HomepageStudioPublishRequest, logger *slog.Logger) studioUpload {
	var raw string
	rec := HomepageDeploymentRecord{Provider: r.Provider, Status: "ok", Metadata: map[string]interface{}{}}
	uncertain := studioUpload{result: HomepageStudioPublishResult{State: "unconfirmed"}}
	failed := studioUpload{result: HomepageStudioPublishResult{State: "failed"}}
	environment := "production"
	if r.Preview {
		environment = "preview"
	}
	switch r.Provider {
	case "local":
		rec.Provider = "caddy"
		cfg.DataDir = ""
		if _, err := ensureHomepagePublicationDir(cfg.WorkspacePath); err != nil {
			return failed
		}
		raw = homepageWebServerStart(cfg, dir, ".", source.WorkspacePath, logger)
	case "remote":
		remote := p.Remote
		ctx, cancel := context.WithTimeout(nativeHTTPContext(cfg.Context), 5*time.Minute)
		defer cancel()
		if remote.Port == 0 {
			remote.Port = 22
		}
		secret := firstNonEmpty(remote.Key, remote.Password)
		if sftpUploadDir(ctx, remote, filepath.Join(source.WorkspacePath, "site"), remote.Path, []byte(secret), logger) != "" {
			return uncertain
		}
		rec.Provider, rec.RemotePath = "sftp", remote.Path
		rec.Metadata["host"] = remote.Host
		rec.Metadata["account"] = remote.Host
		return studioUpload{HomepageStudioPublishResult{State: "uploaded"}, rec}
	case "netlify":
		n := p.Netlify
		n.Context = cfg.Context
		id := r.Target
		if r.Create {
			created := parseToolJSON(NetlifyCreateSite(n, r.Target, ""))
			if code, _ := created["http_code"].(float64); code >= 400 && code < 500 && code != 408 {
				return failed
			}
			if created["status"] != "ok" || !looksLikeUUID(strVal(created, "id")) {
				return uncertain
			}
			id = strVal(created, "id")
		}
		// Only UUIDs reach the uploader. Disable all implicit creation paths.
		n.AllowSiteManagement = false
		rec.ProviderTargetID = id
		rec.Metadata["account"] = n.TeamSlug
		raw = HomepageDeployNetlify(source, n, "site", ".", id, "Homepage Studio", r.Preview, logger)
	case "vercel":
		// Never start the Python workspace fallback for a CLI deployment.
		cfg.AllowLocalServer = false
		if _, status := homepageOperationOutcome(HomepageInit(cfg, logger)); status != "succeeded" {
			return failed
		}
		v := p.Vercel
		v.Context = cfg.Context
		rec.Metadata["team_id"], rec.Metadata["target"] = v.TeamID, environment
		raw = homepageDeployVercel(source, v, cfg.WorkspacePath, "site", ".", r.Target, environment, "", "", r.Create, false, logger)
	case "here_now":
		opts := HereNowPublishOptions{}
		if r.Create {
			opts.DisplayName = r.Target
		} else {
			opts.Slug = r.Target
		}
		raw = HomepageDeployHereNow(cfg.Context, source, p.HereNow, "site", ".", opts, logger)
	default:
		return failed
	}
	return studioProviderResult(r, rec, raw)
}

func studioProviderResult(r HomepageStudioPublishRequest, rec HomepageDeploymentRecord, raw string) studioUpload {
	uncertain := studioUpload{result: HomepageStudioPublishResult{State: "unconfirmed", Target: rec.ProviderTargetID}}
	parsed, state := homepageOperationOutcome(raw)
	if state != "succeeded" {
		return uncertain
	}
	if r.Provider == "netlify" {
		if strVal(parsed, "site_id") != rec.ProviderTargetID || parsed["published"] != !r.Preview {
			return uncertain
		}
	} else if r.Provider == "vercel" {
		rec.ProviderTargetID = strVal(parsed, "project_id")
		if !strings.HasPrefix(rec.ProviderTargetID, "prj_") || (!r.Create && rec.ProviderTargetID != r.Target) {
			return uncertain
		}
	} else if r.Provider == "here_now" {
		rec.ProviderTargetID = strVal(parsed, "slug")
		rec.Metadata["account"] = strVal(parsed, "account")
		if !studioSiteSlug.MatchString(rec.ProviderTargetID) || (!r.Create && rec.ProviderTargetID != r.Target) {
			return uncertain
		}
	}
	if security.Scrub(rec.ProviderTargetID) != rec.ProviderTargetID {
		return uncertain
	}
	rec.ProviderDeployID = firstLedgerString(parsed, "current_version_id", "deployment_id", "deploy_id")
	verified := parsed["verified"] == true
	if !verified && !(r.Provider == "netlify" && r.Preview) {
		return uncertain
	}
	link := strVal(parsed, "verified_url")
	if !verified {
		link = strVal(parsed, "deploy_url")
	}
	if r.Provider == "local" && link == "" {
		link = strVal(parsed, "url")
	}
	u, err := url.Parse(link)
	if err != nil || u.Hostname() == "" || u.User != nil || (u.Scheme != "https" && u.Scheme != "http") || u.RawQuery != "" || u.Fragment != "" || security.Scrub(link) != link {
		return uncertain
	}
	rec.URL = link
	verification := map[string]interface{}{"verified": verified}
	for _, key := range []string{"expected_content_sha256", "content_sha256", "publication_hash", "upload_sha256"} {
		if value := strVal(parsed, key); len(value) == 64 {
			verification[key] = value
		}
	}
	data, _ := json.Marshal(verification)
	rec.VerificationJSON = string(data)
	outcome := "published"
	if r.Preview {
		outcome = "preview"
	}
	if !verified {
		outcome = "draft"
	}
	return studioUpload{HomepageStudioPublishResult{State: outcome, URL: link, Target: rec.ProviderTargetID}, rec}
}
