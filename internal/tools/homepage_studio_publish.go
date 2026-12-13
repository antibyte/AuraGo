package tools

import (
	"database/sql"
	"log/slog"
	"os"
	"path/filepath"
)

// HomepageStudioPublishRequest contains the reviewed file versions, never a
// client-supplied path, provider URL, credential, command or build directory.
type HomepageStudioPublishRequest struct {
	SiteID    int64             `json:"site_id"`
	Versions  map[string]string `json:"versions"`
	Provider  string            `json:"provider"`
	Binding   string            `json:"binding"`
	Create    bool              `json:"create"`
	Target    string            `json:"target"`
	Preview   bool              `json:"preview"`
	Confirmed bool              `json:"confirmed"`
}

type HomepageStudioPublishResult struct {
	State  string `json:"state"`
	URL    string `json:"url,omitempty"`
	Target string `json:"target,omitempty"`
}

var studioPublishOperations = map[string]string{
	"netlify": "deploy_netlify", "vercel": "deploy_vercel", "here_now": "deploy_here_now",
	"local": "publish_local", "remote": "deploy",
}

// stageStudioPages copies the exact reviewed HTML, excluding the storage
// checksum and any other project files. All providers share this input.
func stageStudioPages(cfg HomepageConfig, dir, temp string, versions map[string]string) error {
	root, err := openHomepageBuildRoot(cfg, dir, ".")
	if err != nil {
		return ErrStudioPageConflict
	}
	defer root.Close()
	folder, err := root.Open(".")
	if err != nil {
		return ErrStudioPageConflict
	}
	defer folder.Close()
	entries, err := folder.ReadDir(10001)
	if err != nil || len(entries) > 10000 {
		return ErrStudioPageConflict
	}
	output := filepath.Join(temp, "site")
	if err := os.Mkdir(output, 0700); err != nil {
		return err
	}
	dst, err := os.OpenRoot(output)
	if err != nil {
		return err
	}
	defer dst.Close()
	count, size := 0, 0
	for _, entry := range entries {
		name := entry.Name()
		if !validStudioPageName(name) {
			continue
		}
		if err := nativeHTTPContext(cfg.Context).Err(); err != nil {
			return err
		}
		if versions[name] == "" {
			return ErrStudioPageConflict
		}
		source, version, err := readStudioPage(root, name)
		if err != nil || version != versions[name] || !validStudioPage(source) {
			return ErrStudioPageConflict
		}
		size += len(source)
		if size > 64<<20 {
			return ErrStudioPageInvalid
		}
		if err := dst.WriteFile(name, []byte(source), 0600); err != nil {
			return err
		}
		count++
	}
	if count != len(versions) {
		return ErrStudioPageConflict
	}
	_, err = homepageStaticIndexHash(output)
	return err
}

// PublishHomepageStudioSite re-resolves grants after waiting for the workspace
// lock. Provider creation and upload are a single user action, never retried.
func PublishHomepageStudioSite(cfg HomepageConfig, db *sql.DB, req HomepageStudioPublishRequest, resolve func() (HomepageStudioPublisher, bool), logger *slog.Logger) HomepageStudioPublishResult {
	failed := HomepageStudioPublishResult{State: "failed"}
	if !req.Confirmed || req.SiteID <= 0 || studioPublishOperations[req.Provider] == "" || len(req.Versions) > 300 || req.Versions["index.html"] == "" {
		return failed
	}
	dir, err := studioPageProject(cfg, db, req.SiteID)
	if err != nil {
		return HomepageStudioPublishResult{State: "conflict"}
	}
	op := HomepageOperation{ProjectID: req.SiteID, ProjectDir: dir, Name: studioPublishOperations[req.Provider],
		Actor: "user", Source: "homepage_studio", Reason: "Publish reviewed builder pages to " + req.Provider}
	result := failed
	attempted := false
	raw := ExecuteHomepageOperation(cfg, db, op, logger, func(locked HomepageConfig) string {
		current, err := studioPageProject(locked, db, req.SiteID)
		if err != nil || dir != current {
			result.State = "conflict"
			return ErrorJSON("Studio project changed")
		}
		temp, err := os.MkdirTemp("", "aurago-studio-")
		if err != nil {
			return ErrorJSON("Could not prepare Studio output")
		}
		defer os.RemoveAll(temp)
		if err = stageStudioPages(locked, dir, temp, req.Versions); err != nil {
			if err == ErrStudioPageConflict {
				result.State = "conflict"
			}
			return ErrorJSON("Review the current Studio pages before publishing")
		}
		rev, err := GetLatestHomepageRevision(db, dir)
		if err != nil || rev == nil {
			return ErrorJSON("Missing source revision")
		}
		source := HomepageConfig{Context: locked.Context, WorkspacePath: temp, DockerHost: locked.DockerHost}
		manifest, err := BuildHomepageArtifactManifest(source, req.SiteID, "site", rev.ID, "", ".")
		if err != nil || len(manifest.Files) != len(req.Versions) {
			return ErrorJSON("Incomplete publication manifest")
		}
		publisher, ok := resolve()
		if !ok || !publisher.Accepts(req) || nativeHTTPContext(locked.Context).Err() != nil {
			result.State = "changed"
			return ErrorJSON("Publication settings changed")
		}
		if !req.Create && (req.Provider == "here_now" || req.Provider == "netlify") {
			choices, err := publisher.Sites(locked.Context, req.Provider)
			if err != nil {
				result.State = "listFailed"
				return ErrorJSON("Cannot confirm site selection")
			}
			found := false
			for _, c := range choices {
				if c.ID == req.Target {
					found = true
					break
				}
			}
			if !found {
				result.State = "changed"
				return ErrorJSON("Site is not available in the selected account")
			}
			// Account enumeration can outlive a policy change.
			publisher, ok = resolve()
			if !ok || !publisher.Accepts(req) || nativeHTTPContext(locked.Context).Err() != nil {
				result.State = "changed"
				return ErrorJSON("Publication settings changed")
			}
		}
		attempted = true
		outcome := publisher.upload(locked, source, dir, req, logger)
		result = outcome.result
		if outcome.result.State == "unconfirmed" {
			return `{"status":"unknown","retry_safe":false}`
		}
		if outcome.result.State == "failed" {
			return ErrorJSON("Provider rejected Studio publication")
		}
		if req.Preview && req.Provider == "netlify" {
			return `{"status":"ok","published":false}`
		}
		rec := outcome.record
		rec.ProjectID, rec.RevisionID, rec.OperationID, rec.Actor = req.SiteID, rev.ID, homepageCurrentOperation(locked).ID, "user"
		rec.BuildDir, rec.ArtifactHash = ".", manifest.ArtifactHash
		if err := RecordHomepageDeployment(db, rec); err != nil {
			return homepageOperationPersistenceError(map[string]interface{}{}, homepageCurrentOperation(locked), err)
		}
		return `{"status":"ok"}`
	})
	final := parseToolJSON(raw)
	if attempted && (final["ledger_updated"] != true || (final["status"] != "ok" && result.State != "failed")) {
		result.State = "unconfirmed"
		result.URL = ""
	}
	return result
}
