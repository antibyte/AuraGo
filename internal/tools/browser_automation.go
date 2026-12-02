package tools

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/dockerutil"
	"aurago/internal/sandbox"
	"aurago/internal/security"
)

const (
	browserAutomationContainerName    = "aurago_browser_automation"
	browserAutomationImage            = "aurago-browser-automation:latest"
	browserAutomationContainerPort    = 7331
	browserAutomationWorkspaceDir     = "/workspace"
	browserAutomationDownloadsDir     = "/downloads"
	browserAutomationLoopbackProxy    = "http://127.0.0.1:7332"
	browserAutomationEgressProxy      = "http://browser-egress:7332"
	browserAutomationEgressContainer  = "browser-egress"
	browserAutomationEgressImage      = "aurago-browser-egress:latest"
	browserAutomationEgressDockerfile = "Dockerfile.browser_egress"

	// browserAutomationPolicyLabel marks sidecar images built with the egress
	// policy; Dockerfile.browser_automation carries the same label.
	browserAutomationPolicyLabel = "aurago.browser-automation.policy"
	browserAutomationPolicyValue = "egress-v1"
	// browserAutomationNetworkOwner labels the egress network a native install creates.
	browserAutomationNetworkOwner = "browser-automation"
)

type BrowserAutomationRequest struct {
	Operation            string
	SessionID            string
	URL                  string
	Selector             string
	Text                 string
	Value                string
	Key                  string
	WaitFor              string
	TimeoutMs            int
	OutputPath           string
	FullPage             bool
	FilePath             string
	DownloadName         string
	DOMSnippet           bool
	MaxElements          int
	CloakHumanize        bool
	CloakProxy           string
	CloakFingerprintSeed string
}

type BrowserAutomationSidecarConfig struct {
	URL                   string
	Image                 string
	ContainerName         string
	AuthToken             string
	HTTPClient            *http.Client
	AutoBuild             bool
	DockerfileDir         string
	SessionTTL            int
	MaxSessions           int
	Headless              bool
	AllowUploads          bool
	AllowDownloads        bool
	ReadOnly              bool
	WorkspaceDir          string
	DownloadDir           string
	ScreenshotsDir        string
	ViewportWidth         int
	ViewportHeight        int
	CloakHumanize         bool
	CloakHumanPreset      string
	CloakProxy            string
	EgressNetwork         string
	OutboundNetwork       string
	AllowedPrivateOrigins []string
	CloakFingerprintSeed  string
	RuntimeIsDocker       bool // cfg.Runtime.IsDocker or /.dockerenv; only words the remote-build warning
	DockerHost            string
}

var browserAutomationDefaultHTTPClient = &http.Client{Timeout: 60 * time.Second}

func browserAutomationHTTPClientFor(cfg BrowserAutomationSidecarConfig) *http.Client {
	base := browserAutomationDefaultHTTPClient
	if cfg.HTTPClient != nil {
		base = cfg.HTTPClient
	}
	client := *base
	client.CheckRedirect = func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse }
	return &client
}

func browserAutomationJSON(result map[string]interface{}) string {
	data, err := json.Marshal(result)
	if err != nil {
		return `{"status":"error","message":"failed to encode browser automation result"}`
	}
	return string(data)
}

func browserAutomationReadOnlyBlocked(op string) bool {
	switch op {
	case "click", "type", "select", "press", "upload_file", "navigate":
		return true
	default:
		return false
	}
}

func browserAutomationNeedsSession(op string) bool {
	return op != "" && op != "create_session"
}

func browserAutomationValidateRequest(req BrowserAutomationRequest) error {
	op := strings.TrimSpace(req.Operation)
	switch op {
	case "create_session", "close_session", "extract", "current_state", "screenshot", "list_downloads", "get_download":
		return nil
	case "navigate":
		if strings.TrimSpace(req.URL) == "" {
			return fmt.Errorf("url is required for navigate")
		}
		return nil
	case "click", "type", "upload_file":
		if strings.TrimSpace(req.Selector) == "" {
			return fmt.Errorf("selector is required for %s", op)
		}
		return nil
	case "select":
		if strings.TrimSpace(req.Selector) == "" {
			return fmt.Errorf("selector is required for select")
		}
		if strings.TrimSpace(req.Value) == "" {
			return fmt.Errorf("value is required for select")
		}
		return nil
	case "press":
		return nil
	case "wait_for":
		waitFor := strings.TrimSpace(req.WaitFor)
		switch waitFor {
		case "visible", "hidden", "attached", "detached":
			if strings.TrimSpace(req.Selector) == "" {
				return fmt.Errorf("selector is required for wait_for state %s", waitFor)
			}
			return nil
		case "load", "networkidle":
			return nil
		case "":
			return fmt.Errorf("wait_for is required for wait_for")
		default:
			return fmt.Errorf("unsupported wait_for state: %s", waitFor)
		}
	default:
		return fmt.Errorf("unsupported operation: %s", op)
	}
}

func browserAutomationResolveWorkspaceRoot(cfg *config.Config) (string, error) {
	return filepath.Abs(cfg.Directories.WorkspaceDir)
}

func browserAutomationDirectoryInsideWorkspace(workspaceRoot, configured, fallback, label string) (string, error) {
	target := strings.TrimSpace(configured)
	if target == "" {
		target = fallback
	}
	if filepath.IsAbs(target) {
		return "", fmt.Errorf("%s must be a workspace-relative directory", label)
	}
	abs, err := filepath.Abs(filepath.Join(workspaceRoot, target))
	if err != nil {
		return "", err
	}
	rel, err := filepath.Rel(workspaceRoot, abs)
	if err != nil {
		return "", err
	}
	rel = filepath.Clean(rel)
	if rel == "." || strings.HasPrefix(rel, "..") {
		return "", fmt.Errorf("%s must stay inside workspace", label)
	}
	return abs, nil
}

func browserAutomationResolveDownloadsRoot(cfg *config.Config, workspaceRoot string) (string, error) {
	return browserAutomationDirectoryInsideWorkspace(workspaceRoot, cfg.BrowserAutomation.AllowedDownloadDir, "browser_downloads", "download directory")
}

func browserAutomationResolveScreenshotsRoot(cfg *config.Config, workspaceRoot string) (string, error) {
	return browserAutomationDirectoryInsideWorkspace(workspaceRoot, cfg.BrowserAutomation.ScreenshotsDir, "browser_screenshots", "screenshots directory")
}

func browserAutomationRejectSymlinks(root, full string) error {
	rel, err := filepath.Rel(root, full)
	if err != nil {
		return err
	}
	if strings.HasPrefix(filepath.Clean(rel), "..") {
		return fmt.Errorf("path escapes allowed root")
	}
	current := root
	for _, part := range strings.Split(rel, string(filepath.Separator)) {
		if part == "" || part == "." {
			continue
		}
		current = filepath.Join(current, part)
		info, err := os.Lstat(current)
		if err != nil {
			if os.IsNotExist(err) {
				return nil
			}
			return err
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("path must not use a symlink")
		}
	}
	return nil
}

// browserAutomationScreenshotIsBareName reports whether candidate is a single
// file name. Nested paths must already resolve inside the screenshots directory.
func browserAutomationScreenshotIsBareName(candidate string) bool {
	if candidate == "" || filepath.IsAbs(candidate) {
		return false
	}
	if strings.ContainsAny(candidate, `/\`) {
		return false
	}
	cleaned := filepath.Clean(candidate)
	return cleaned != "." && cleaned != ".." && !strings.ContainsRune(cleaned, filepath.Separator)
}

func browserAutomationScreenshotTarget(workspace, screenshotsRoot, candidate string) (withinRel, workspaceRel, abs string, err error) {
	candidate = strings.TrimSpace(candidate)
	if candidate == "" {
		return "", "", "", fmt.Errorf("path is required")
	}
	try := func(base, name string) (string, error) {
		if filepath.IsAbs(name) {
			return filepath.Abs(name)
		}
		return filepath.Abs(filepath.Join(base, name))
	}
	abs, err = try(workspace, candidate)
	if err != nil {
		return "", "", "", err
	}
	within, relErr := filepath.Rel(screenshotsRoot, abs)
	if relErr != nil || within == "." || strings.HasPrefix(filepath.Clean(within), "..") {
		// A path that misses the screenshots directory is an error. Only a bare
		// name is tried again relative to that directory.
		if !browserAutomationScreenshotIsBareName(candidate) {
			return "", "", "", fmt.Errorf("screenshot path must stay inside the screenshots directory")
		}
		abs, err = try(screenshotsRoot, candidate)
		if err != nil {
			return "", "", "", err
		}
		within, relErr = filepath.Rel(screenshotsRoot, abs)
		if relErr != nil || within == "." || strings.HasPrefix(filepath.Clean(within), "..") {
			return "", "", "", fmt.Errorf("screenshot path must stay inside the screenshots directory")
		}
	}
	workspaceRel, err = filepath.Rel(workspace, abs)
	if err != nil || strings.HasPrefix(filepath.Clean(workspaceRel), "..") {
		return "", "", "", fmt.Errorf("screenshot path must stay inside workspace")
	}
	if err := browserAutomationRejectSymlinks(workspace, abs); err != nil {
		return "", "", "", err
	}
	return filepath.ToSlash(filepath.Clean(within)), filepath.ToSlash(filepath.Clean(workspaceRel)), abs, nil
}

func browserAutomationRelFromWorkspace(workspaceRoot, candidate string) (string, string, error) {
	if strings.TrimSpace(candidate) == "" {
		return "", "", fmt.Errorf("path is required")
	}
	abs := candidate
	if !filepath.IsAbs(abs) {
		abs = filepath.Join(workspaceRoot, candidate)
	}
	abs, err := filepath.Abs(abs)
	if err != nil {
		return "", "", err
	}
	rel, err := filepath.Rel(workspaceRoot, abs)
	if err != nil {
		return "", "", err
	}
	rel = filepath.Clean(rel)
	if rel == "." || strings.HasPrefix(rel, "..") {
		return "", "", fmt.Errorf("path must stay inside workspace")
	}
	return filepath.ToSlash(rel), abs, nil
}

func browserAutomationRelFromRoot(root, candidate string) (string, string, error) {
	if strings.TrimSpace(candidate) == "" {
		return "", "", fmt.Errorf("path is required")
	}
	abs := candidate
	if !filepath.IsAbs(abs) {
		abs = filepath.Join(root, candidate)
	}
	abs, err := filepath.Abs(abs)
	if err != nil {
		return "", "", err
	}
	rel, err := filepath.Rel(root, abs)
	if err != nil {
		return "", "", err
	}
	rel = filepath.Clean(rel)
	if rel == "." || strings.HasPrefix(rel, "..") {
		return "", "", fmt.Errorf("path must stay inside allowed directory")
	}
	return filepath.ToSlash(rel), abs, nil
}

func browserAutomationWebPath(workspaceRoot, localPath string) string {
	rel, err := filepath.Rel(workspaceRoot, localPath)
	if err != nil {
		return ""
	}
	rel = filepath.Clean(rel)
	if rel == "." || strings.HasPrefix(rel, "..") {
		return ""
	}
	return "/files/" + filepath.ToSlash(rel)
}

func browserAutomationManagedURLHost(raw, containerName string, runningInDocker bool) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	parsed, err := url.Parse(trimmed)
	if err != nil {
		return ""
	}
	host := strings.ToLower(strings.TrimSpace(parsed.Hostname()))
	switch host {
	case "", "localhost", "127.0.0.1", "::1":
		return host
	}
	if !runningInDocker {
		return ""
	}
	if host == "browser-automation" {
		return host
	}
	if name := strings.ToLower(strings.TrimSpace(containerName)); name != "" && host == name {
		return host
	}
	return ""
}

func browserAutomationIsLoopbackHost(host string) bool {
	switch strings.ToLower(strings.TrimSpace(host)) {
	case "", "localhost", "127.0.0.1", "::1":
		return true
	default:
		return false
	}
}

func browserAutomationRunsInDocker() bool {
	_, err := os.Stat("/.dockerenv")
	return err == nil
}

func browserAutomationEffectiveContainerName(sidecarCfg BrowserAutomationSidecarConfig, managedHost string) string {
	name := strings.TrimSpace(sidecarCfg.ContainerName)
	if name == "" {
		name = browserAutomationContainerName
	}
	if browserAutomationIsLoopbackHost(managedHost) {
		return name
	}
	if name == "" || strings.EqualFold(name, browserAutomationContainerName) {
		return managedHost
	}
	return name
}

func browserAutomationCurrentContainerNetwork(dockerCfg DockerConfig) (string, error) {
	if !browserAutomationRunsInDocker() {
		return "", fmt.Errorf("current process is not running inside Docker")
	}
	selfID, err := os.Hostname()
	if err != nil {
		return "", fmt.Errorf("resolve current container hostname: %w", err)
	}
	data, code, err := dockerRequest(dockerCfg, "GET", "/containers/"+url.PathEscape(selfID)+"/json", "")
	if err != nil {
		return "", fmt.Errorf("inspect current container %q: %w", selfID, err)
	}
	if code != 200 {
		return "", fmt.Errorf("inspect current container %q returned status %d", selfID, code)
	}
	var info struct {
		NetworkSettings struct {
			Networks map[string]struct{} `json:"Networks"`
		} `json:"NetworkSettings"`
	}
	if err := json.Unmarshal(data, &info); err != nil {
		return "", fmt.Errorf("decode current container networks: %w", err)
	}
	for networkName := range info.NetworkSettings.Networks {
		if strings.TrimSpace(networkName) != "" {
			return networkName, nil
		}
	}
	return "", fmt.Errorf("current container has no attached Docker network")
}

func browserAutomationDefaultScreenshotRel(screenshotsRel string, req BrowserAutomationRequest) string {
	dir := strings.Trim(filepath.ToSlash(strings.TrimSpace(screenshotsRel)), "/")
	if dir == "" || dir == "." || strings.HasPrefix(dir, "..") {
		dir = "browser_screenshots"
	}
	sessionPart := strings.TrimSpace(req.SessionID)
	if sessionPart == "" {
		sessionPart = "session"
	}
	return filepath.ToSlash(filepath.Join(dir, fmt.Sprintf("%s_%d.png", sessionPart, time.Now().UnixMilli())))
}

func browserAutomationSidecarRequest(ctx context.Context, cfg BrowserAutomationSidecarConfig, payload map[string]interface{}) (map[string]interface{}, error) {
	if strings.TrimSpace(cfg.AuthToken) == "" {
		return nil, fmt.Errorf("browser automation requires a sidecar token")
	}
	baseURL := strings.TrimRight(strings.TrimSpace(browserAutomationSidecarBaseURL(ctx, cfg)), "/")
	if baseURL == "" {
		return nil, fmt.Errorf("browser automation URL is not configured")
	}
	httpClient := browserAutomationHTTPClientFor(cfg)
	data, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("marshal sidecar payload: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, baseURL+"/automation", bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("create sidecar request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	if token := strings.TrimSpace(cfg.AuthToken); token != "" {
		req.Header.Set("X-AuraGo-Sidecar-Token", token)
	}

	clonedReq := req.Clone(ctx)
	clonedReq.Body = io.NopCloser(bytes.NewReader(data))
	resp, reqErr := httpClient.Do(clonedReq)
	if reqErr != nil {
		return nil, fmt.Errorf("browser automation request failed: %w", reqErr)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxHTTPResponseSize))
	if err != nil {
		return nil, fmt.Errorf("read sidecar response: %w", err)
	}
	var result map[string]interface{}
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, fmt.Errorf("decode sidecar response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		if result == nil {
			result = map[string]interface{}{}
		}
		if _, ok := result["status"]; !ok {
			result["status"] = "error"
		}
		if _, ok := result["message"]; !ok {
			result["message"] = fmt.Sprintf("sidecar returned HTTP %d", resp.StatusCode)
		}
		return result, nil
	}
	return result, nil
}

func BrowserAutomationHealth(ctx context.Context, cfg *config.Config) map[string]interface{} {
	sidecarCfg, err := browserAutomationSidecarConfig(cfg)
	if err != nil {
		return map[string]interface{}{"status": "error", "message": err.Error()}
	}
	httpClient := browserAutomationHTTPClientFor(sidecarCfg)
	baseURL := strings.TrimRight(browserAutomationSidecarBaseURL(ctx, sidecarCfg), "/")
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, baseURL+"/health", nil)
	if err != nil {
		return map[string]interface{}{"status": "error", "message": err.Error()}
	}
	if token := strings.TrimSpace(sidecarCfg.AuthToken); token != "" {
		req.Header.Set("X-AuraGo-Sidecar-Token", token)
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		return map[string]interface{}{"status": "error", "message": err.Error()}
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxHTTPResponseSize))
	if err != nil {
		return map[string]interface{}{"status": "error", "message": err.Error()}
	}
	var result map[string]interface{}
	if err := json.Unmarshal(body, &result); err != nil {
		return map[string]interface{}{"status": "error", "message": "invalid sidecar health response"}
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		if result == nil {
			result = map[string]interface{}{}
		}
		if _, ok := result["status"]; !ok {
			result["status"] = "error"
		}
		if _, ok := result["message"]; !ok {
			result["message"] = fmt.Sprintf("sidecar health returned HTTP %d", resp.StatusCode)
		}
	}
	if result["policy_version"] != "egress-v1" || result["egress_isolated"] != true {
		return map[string]interface{}{"status": "error", "message": "sidecar does not attest the required egress policy"}
	}
	if proxyAddr, present := result["proxy_addr"]; present && !browserAutomationKnownProxy(proxyAddr) {
		return map[string]interface{}{"status": "error", "message": "sidecar egress proxy is not the filtering egress proxy"}
	}
	return result
}

func ResolveBrowserAutomationSidecarConfig(cfg *config.Config) (BrowserAutomationSidecarConfig, error) {
	return browserAutomationSidecarConfig(cfg)
}

func browserAutomationAuthToken(cfg *config.Config) string {
	if cfg == nil {
		return ""
	}
	if token := strings.TrimSpace(os.Getenv("AURAGO_BROWSER_AUTOMATION_TOKEN")); token != "" {
		security.RegisterSensitive(token)
		return token
	}
	masterKey := strings.TrimSpace(security.ProcessMasterKey())
	if masterKey == "" {
		// Standalone embedders may not use the private startup handoff.
		masterKey = strings.TrimSpace(cfg.Server.MasterKey)
	}
	if masterKey == "" {
		masterKey = strings.TrimSpace(os.Getenv("AURAGO_MASTER_KEY"))
	}
	if masterKey == "" {
		return ""
	}
	mac := hmac.New(sha256.New, []byte(masterKey))
	_, _ = mac.Write([]byte("aurago/browser-automation-sidecar/v1"))
	token := hex.EncodeToString(mac.Sum(nil))
	security.RegisterSensitive(token)
	return token
}

func browserAutomationSidecarConfig(cfg *config.Config) (BrowserAutomationSidecarConfig, error) {
	workspaceRoot, err := browserAutomationResolveWorkspaceRoot(cfg)
	if err != nil {
		return BrowserAutomationSidecarConfig{}, fmt.Errorf("resolve workspace dir: %w", err)
	}
	downloadsRoot, err := browserAutomationResolveDownloadsRoot(cfg, workspaceRoot)
	if err != nil {
		return BrowserAutomationSidecarConfig{}, fmt.Errorf("resolve download dir: %w", err)
	}
	screenshotsRoot, err := browserAutomationResolveScreenshotsRoot(cfg, workspaceRoot)
	if err != nil {
		return BrowserAutomationSidecarConfig{}, fmt.Errorf("resolve screenshots dir: %w", err)
	}
	runningInDocker := cfg.Runtime.IsDocker || browserAutomationRunsInDocker()
	return BrowserAutomationSidecarConfig{
		URL:                   config.NormalizeLegacySidecarURL(cfg.BrowserAutomation.URL, runningInDocker, "browser-automation", browserAutomationContainerPort),
		Image:                 cfg.BrowserAutomation.Image,
		ContainerName:         cfg.BrowserAutomation.ContainerName,
		AuthToken:             browserAutomationAuthToken(cfg),
		AutoBuild:             cfg.BrowserAutomation.AutoBuild,
		DockerfileDir:         cfg.BrowserAutomation.DockerfileDir,
		SessionTTL:            cfg.BrowserAutomation.SessionTTLMinutes,
		MaxSessions:           cfg.BrowserAutomation.MaxSessions,
		Headless:              cfg.BrowserAutomation.Headless,
		AllowUploads:          cfg.BrowserAutomation.AllowFileUploads,
		AllowDownloads:        cfg.BrowserAutomation.AllowFileDownloads,
		ReadOnly:              cfg.BrowserAutomation.ReadOnly,
		WorkspaceDir:          workspaceRoot,
		DownloadDir:           downloadsRoot,
		ScreenshotsDir:        screenshotsRoot,
		ViewportWidth:         cfg.BrowserAutomation.Viewport.Width,
		ViewportHeight:        cfg.BrowserAutomation.Viewport.Height,
		CloakHumanize:         cfg.BrowserAutomation.CloakHumanize,
		CloakHumanPreset:      cfg.BrowserAutomation.CloakHumanPreset,
		CloakProxy:            cfg.BrowserAutomation.CloakProxy,
		EgressNetwork:         cfg.BrowserAutomation.EgressNetwork,
		OutboundNetwork:       cfg.BrowserAutomation.OutboundNetwork,
		AllowedPrivateOrigins: cfg.BrowserAutomation.AllowedPrivateOrigins,
		CloakFingerprintSeed:  cfg.BrowserAutomation.CloakFingerprintSeed,
		RuntimeIsDocker:       runningInDocker,
		DockerHost:            cfg.Docker.Host,
	}, nil
}

func ExecuteBrowserAutomation(ctx context.Context, cfg *config.Config, req BrowserAutomationRequest, logger *slog.Logger) string {
	if cfg == nil {
		return browserAutomationJSON(map[string]interface{}{"status": "error", "message": "config is required"})
	}
	if !cfg.BrowserAutomation.Enabled || !cfg.Tools.BrowserAutomation.Enabled {
		return browserAutomationJSON(map[string]interface{}{"status": "error", "message": "browser_automation is disabled"})
	}

	op := strings.TrimSpace(req.Operation)
	if op == "" {
		return browserAutomationJSON(map[string]interface{}{"status": "error", "message": "operation is required"})
	}
	if browserAutomationNeedsSession(op) && strings.TrimSpace(req.SessionID) == "" {
		return browserAutomationJSON(map[string]interface{}{"status": "error", "message": "session_id is required"})
	}
	if validationErr := browserAutomationValidateRequest(req); validationErr != nil {
		return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": validationErr.Error()})
	}
	if cfg.BrowserAutomation.ReadOnly && browserAutomationReadOnlyBlocked(op) {
		return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": "browser_automation is in read-only mode"})
	}
	if cfg.BrowserAutomation.ReadOnly && op == "create_session" && strings.TrimSpace(req.URL) != "" {
		return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": "browser_automation is in read-only mode"})
	}
	if op == "upload_file" && !cfg.BrowserAutomation.AllowFileUploads {
		return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": "file uploads are disabled"})
	}
	if (op == "list_downloads" || op == "get_download") && !cfg.BrowserAutomation.AllowFileDownloads {
		return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": "file downloads are disabled"})
	}

	sidecarCfg, err := browserAutomationSidecarConfig(cfg)
	if err != nil {
		return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": err.Error()})
	}
	workspaceRoot := sidecarCfg.WorkspaceDir
	downloadsRoot := sidecarCfg.DownloadDir

	payload := map[string]interface{}{
		"operation":    op,
		"session_id":   req.SessionID,
		"url":          req.URL,
		"selector":     req.Selector,
		"text":         req.Text,
		"value":        req.Value,
		"key":          req.Key,
		"wait_for":     req.WaitFor,
		"timeout_ms":   req.TimeoutMs,
		"full_page":    req.FullPage,
		"dom_snippet":  req.DOMSnippet,
		"max_elements": req.MaxElements,
	}

	var screenshotWorkspaceRel, screenshotAbs string
	if op == "screenshot" {
		screenshotsRoot, screenshotsErr := browserAutomationResolveScreenshotsRoot(cfg, workspaceRoot)
		if screenshotsErr != nil {
			return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": screenshotsErr.Error()})
		}
		outputPath := strings.TrimSpace(req.OutputPath)
		usedDefaultScreenshotPath := outputPath == ""
		if usedDefaultScreenshotPath {
			screenshotsRel, relErr := filepath.Rel(workspaceRoot, screenshotsRoot)
			if relErr != nil {
				screenshotsRel = "browser_screenshots"
			}
			outputPath = browserAutomationDefaultScreenshotRel(filepath.ToSlash(screenshotsRel), req)
		}
		withinRel, workspaceRel, abs, shotErr := browserAutomationScreenshotTarget(workspaceRoot, screenshotsRoot, outputPath)
		if shotErr != nil {
			return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": shotErr.Error()})
		}
		if IsProtectedSystemPath(abs, workspaceRoot, cfg) {
			return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": "path refers to protected AuraGo configuration, credential or database state"})
		}
		screenshotWorkspaceRel = workspaceRel
		screenshotAbs = abs
		payload["output_path"] = withinRel
	}

	if op == "upload_file" {
		relPath, abs, relErr := browserAutomationRelFromWorkspace(workspaceRoot, req.FilePath)
		if relErr != nil {
			return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": relErr.Error()})
		}
		if linkErr := browserAutomationRejectSymlinks(workspaceRoot, abs); linkErr != nil {
			return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": linkErr.Error()})
		}
		if IsProtectedSystemPath(abs, workspaceRoot, cfg) {
			return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": "path refers to protected AuraGo configuration, credential or database state"})
		}
		payload["file_path"] = relPath
	}

	if op == "get_download" {
		payload["download_name"] = req.DownloadName
	}

	if strings.TrimSpace(cfg.BrowserAutomation.CloakProxy) != "" {
		return browserAutomationJSON(map[string]interface{}{
			"status": "error", "operation": op,
			"message": "browser_automation.cloak_proxy must be empty; Chromium uses the egress proxy",
		})
	}

	if health := BrowserAutomationHealth(ctx, cfg); health["status"] != "success" {
		return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": "browser automation egress policy is unavailable"})
	}
	resp, err := browserAutomationSidecarRequest(ctx, sidecarCfg, payload)
	if err != nil {
		return browserAutomationJSON(map[string]interface{}{"status": "error", "operation": op, "message": err.Error()})
	}

	if op == "screenshot" {
		status, _ := resp["status"].(string)
		if status == "" || status == "success" {
			resp["screenshot_rel_path"] = screenshotWorkspaceRel
			resp["screenshot_path"] = screenshotAbs
			if webPath := browserAutomationWebPath(workspaceRoot, screenshotAbs); webPath != "" {
				resp["screenshot_web_path"] = webPath
			} else {
				delete(resp, "screenshot_web_path")
			}
		} else {
			delete(resp, "screenshot_rel_path")
			delete(resp, "screenshot_path")
			delete(resp, "screenshot_web_path")
		}
	} else {
		delete(resp, "screenshot_rel_path")
		delete(resp, "screenshot_path")
		delete(resp, "screenshot_web_path")
	}

	if downloadRel, ok := resp["download_rel_path"].(string); ok && downloadRel != "" {
		if rel, abs, relErr := browserAutomationRelFromRoot(downloadsRoot, downloadRel); relErr == nil {
			resp["download_rel_path"] = rel
			resp["downloaded_file"] = abs
			if webPath := browserAutomationWebPath(workspaceRoot, abs); webPath != "" {
				resp["downloaded_file_web_path"] = webPath
			} else {
				delete(resp, "downloaded_file_web_path")
			}
		} else {
			delete(resp, "download_rel_path")
			delete(resp, "downloaded_file")
			delete(resp, "downloaded_file_web_path")
		}
	}

	if rawDownloads, ok := resp["downloads"].([]interface{}); ok {
		for _, raw := range rawDownloads {
			entry, ok := raw.(map[string]interface{})
			if !ok {
				continue
			}
			relPath, _ := entry["rel_path"].(string)
			if relPath == "" {
				continue
			}
			rel, abs, relErr := browserAutomationRelFromRoot(downloadsRoot, relPath)
			if relErr != nil {
				delete(entry, "rel_path")
				delete(entry, "local_path")
				delete(entry, "web_path")
				delete(entry, "downloaded_file")
				continue
			}
			entry["rel_path"] = rel
			entry["local_path"] = abs
			if webPath := browserAutomationWebPath(workspaceRoot, abs); webPath != "" {
				entry["web_path"] = webPath
			} else {
				delete(entry, "web_path")
			}
		}
	}

	if status, _ := resp["status"].(string); status == "" {
		resp["status"] = "success"
	}
	if _, ok := resp["operation"]; !ok {
		resp["operation"] = op
	}
	return browserAutomationJSON(resp)
}

func browserAutomationScreenshotsContainerPath(sidecarCfg BrowserAutomationSidecarConfig) string {
	rel := "browser_screenshots"
	if shots := strings.TrimSpace(sidecarCfg.ScreenshotsDir); shots != "" {
		if parsed, err := filepath.Rel(sidecarCfg.WorkspaceDir, shots); err == nil {
			parsed = filepath.ToSlash(filepath.Clean(parsed))
			if parsed != "." && parsed != "" && !strings.HasPrefix(parsed, "..") {
				rel = parsed
			}
		}
	}
	return path.Join(browserAutomationWorkspaceDir, rel)
}

func browserAutomationRuntimeEnv(sidecarCfg BrowserAutomationSidecarConfig) map[string]string {
	return map[string]string{
		"SCREENSHOTS_ROOT":    browserAutomationScreenshotsContainerPath(sidecarCfg),
		"VIEWPORT_WIDTH":      strconv.Itoa(max(320, sidecarCfg.ViewportWidth)),
		"VIEWPORT_HEIGHT":     strconv.Itoa(max(240, sidecarCfg.ViewportHeight)),
		"SESSION_TTL_MINUTES": strconv.Itoa(max(1, sidecarCfg.SessionTTL)),
	}
}

func browserAutomationContainerMatches(info map[string]interface{}, sidecarCfg BrowserAutomationSidecarConfig) bool {
	configMap, _ := info["Config"].(map[string]interface{})
	host, _ := info["HostConfig"].(map[string]interface{})
	outbound := strings.TrimSpace(sidecarCfg.OutboundNetwork)
	egress := strings.TrimSpace(sidecarCfg.EgressNetwork)
	if configMap["Image"] != sidecarCfg.Image || host["NetworkMode"] != egress {
		return false
	}
	if !browserAutomationHasNetworks(info, egress) || browserAutomationHasNetworks(info, outbound) {
		return false
	}
	env := map[string]string{}
	if raw, ok := configMap["Env"].([]interface{}); ok {
		for _, item := range raw {
			text, _ := item.(string)
			key, value, found := strings.Cut(text, "=")
			if found {
				env[key] = value
			}
		}
	}
	if env["AURAGO_BROWSER_EGRESS_ISOLATED"] != "true" ||
		env["AURAGO_BROWSER_EGRESS_PROXY"] != browserAutomationEgressProxy ||
		env["AURAGO_BROWSER_ALLOWED_PRIVATE_ORIGINS"] != browserAutomationPrivateOriginsValue(sidecarCfg.AllowedPrivateOrigins) ||
		env["AURAGO_BROWSER_AUTOMATION_TOKEN"] != sidecarCfg.AuthToken ||
		env["READ_ONLY"] != strconv.FormatBool(sidecarCfg.ReadOnly) ||
		env["ALLOW_FILE_UPLOADS"] != strconv.FormatBool(sidecarCfg.AllowUploads) ||
		env["ALLOW_FILE_DOWNLOADS"] != strconv.FormatBool(sidecarCfg.AllowDownloads) ||
		env["HEADLESS"] != strconv.FormatBool(sidecarCfg.Headless) {
		return false
	}
	for key, want := range browserAutomationRuntimeEnv(sidecarCfg) {
		if env[key] != want {
			return false
		}
	}
	binds, _ := host["Binds"].([]interface{})
	needed := map[string]bool{
		dockerutil.FormatBindMount(sidecarCfg.WorkspaceDir, browserAutomationWorkspaceDir): false,
		dockerutil.FormatBindMount(sidecarCfg.DownloadDir, browserAutomationDownloadsDir):  false,
	}
	for _, item := range binds {
		text, _ := item.(string)
		if _, ok := needed[text]; ok {
			needed[text] = true
		}
	}
	for _, present := range needed {
		if !present {
			return false
		}
	}
	return true
}

func browserAutomationComposeOwned(info map[string]interface{}) bool {
	configMap, _ := info["Config"].(map[string]interface{})
	labels, _ := configMap["Labels"].(map[string]interface{})
	project, _ := labels["com.docker.compose.project"].(string)
	return strings.TrimSpace(project) != ""
}

func EnsureBrowserAutomationSidecarRunning(dockerHost string, sidecarCfg BrowserAutomationSidecarConfig, logger interface {
	Info(string, ...any)
	Warn(string, ...any)
	Error(string, ...any)
}) {
	managedHost := browserAutomationManagedURLHost(sidecarCfg.URL, sidecarCfg.ContainerName, sidecarCfg.RuntimeIsDocker || browserAutomationRunsInDocker())
	if managedHost == "" {
		logger.Info("[BrowserAutomation] Skipping auto-start because sidecar URL points to an external/container service", "url", sidecarCfg.URL)
		return
	}
	if strings.TrimSpace(sidecarCfg.CloakProxy) != "" {
		logger.Error("[BrowserAutomation] browser_automation.cloak_proxy must be empty; Chromium uses the egress proxy")
		return
	}
	if sidecarCfg.AuthToken == "" || sidecarCfg.EgressNetwork == "" {
		logger.Error("[BrowserAutomation] Managed sidecar requires a token and an internal egress network")
		return
	}

	dockerCfg := DockerConfig{Host: dockerHost}
	if !browserAutomationEnsureInternalNetwork(dockerCfg, sidecarCfg, logger) {
		logger.Error("[BrowserAutomation] Egress network is missing or is not Docker-internal", "network", sidecarCfg.EgressNetwork)
		return
	}
	outbound := strings.TrimSpace(sidecarCfg.OutboundNetwork)
	if outbound == "" || outbound == strings.TrimSpace(sidecarCfg.EgressNetwork) || !browserAutomationRoutableNetwork(dockerCfg, outbound) {
		logger.Error("[BrowserAutomation] Outbound network must be a different Docker network that is not internal", "network", outbound)
		return
	}
	if !ensureBrowserEgressProxy(dockerCfg, sidecarCfg, logger) {
		return
	}

	image := sidecarCfg.Image
	if image == "" {
		image = browserAutomationImage
	}
	containerName := browserAutomationEffectiveContainerName(sidecarCfg, managedHost)

	data, code, err := dockerRequest(dockerCfg, "GET", "/containers/"+containerName+"/json", "")
	if err != nil {
		logger.Warn("[BrowserAutomation] Docker unavailable, skipping auto-start", "error", err)
		return
	}
	if code == 200 {
		var info map[string]interface{}
		if json.Unmarshal(data, &info) == nil && info != nil {
			if browserAutomationComposeOwned(info) {
				logger.Info("[BrowserAutomation] Compose owns this sidecar; leaving its networks and command in place", "container", containerName)
				if state, ok := info["State"].(map[string]interface{}); ok {
					if running, _ := state["Running"].(bool); running {
						return
					}
				}
				_, startCode, startErr := dockerRequest(dockerCfg, "POST", "/containers/"+containerName+"/start", "")
				if startErr != nil || (startCode != 204 && startCode != 304) {
					logger.Error("[BrowserAutomation] Failed to start Compose sidecar container", "code", startCode, "error", startErr)
				}
				return
			}
			if browserAutomationContainerMatches(info, sidecarCfg) && browserAutomationContainerImageHasPolicy(dockerCfg, info) {
				if state, ok := info["State"].(map[string]interface{}); ok {
					if running, _ := state["Running"].(bool); running {
						logger.Info("[BrowserAutomation] Sidecar container already running")
						return
					}
				}
				_, startCode, startErr := dockerRequest(dockerCfg, "POST", "/containers/"+containerName+"/start", "")
				if startErr != nil || (startCode != 204 && startCode != 304) {
					logger.Error("[BrowserAutomation] Failed to start existing sidecar container", "code", startCode, "error", startErr)
					return
				}
				logger.Info("[BrowserAutomation] Sidecar container started")
				return
			}
		}
		logger.Warn("[BrowserAutomation] Managed sidecar spec drifted; recreating",
			"network", sidecarCfg.EgressNetwork,
			"outbound", outbound,
			"image", image,
			"container", containerName)
		StopBrowserAutomationSidecar(dockerHost, sidecarCfg, logger)
	} else if code != 404 {
		logger.Warn("[BrowserAutomation] Unexpected Docker inspect response, skipping auto-start", "code", code)
		return
	}

	imgData, imgCode, imgErr := dockerRequest(dockerCfg, "GET", "/images/"+image+"/json", "")
	imageMissing := imgErr != nil || imgCode != 200
	if !imageMissing && !browserAutomationImageHasPolicy(imgData) {
		if !sidecarCfg.AutoBuild {
			logger.Warn("[BrowserAutomation] Image predates the egress policy and must be rebuilt", "image", image)
			return
		}
		logger.Info("[BrowserAutomation] Image predates the egress policy; rebuilding", "image", image)
		imageMissing = true
	}
	if imageMissing {
		if sidecarCfg.AutoBuild {
			if err := buildBrowserAutomationImage(image, sidecarCfg.DockerfileDir, dockerHost, sidecarCfg.RuntimeIsDocker, logger); err != nil {
				logger.Error("[BrowserAutomation] Auto-build failed", "image", image, "error", err)
				return
			}
		} else {
			logger.Warn("[BrowserAutomation] Image not found locally", "image", image)
			return
		}
	}

	_ = os.MkdirAll(sidecarCfg.WorkspaceDir, 0o750)
	_ = os.MkdirAll(sidecarCfg.DownloadDir, 0o750)
	env := []string{
		"PORT=7331",
		"AURAGO_BROWSER_AUTOMATION_TOKEN=" + sidecarCfg.AuthToken,
		fmt.Sprintf("MAX_SESSIONS=%d", max(1, sidecarCfg.MaxSessions)),
		fmt.Sprintf("HEADLESS=%t", sidecarCfg.Headless),
		fmt.Sprintf("ALLOW_FILE_UPLOADS=%t", sidecarCfg.AllowUploads),
		fmt.Sprintf("ALLOW_FILE_DOWNLOADS=%t", sidecarCfg.AllowDownloads),
		fmt.Sprintf("READ_ONLY=%t", sidecarCfg.ReadOnly),
		"WORKSPACE_ROOT=" + browserAutomationWorkspaceDir,
		"DOWNLOAD_ROOT=" + browserAutomationDownloadsDir,
		fmt.Sprintf("CLOAK_HUMANIZE=%t", sidecarCfg.CloakHumanize),
		fmt.Sprintf("CLOAK_HUMAN_PRESET=%s", sidecarCfg.CloakHumanPreset),
	}
	for key, value := range browserAutomationRuntimeEnv(sidecarCfg) {
		env = append(env, key+"="+value)
	}
	env = append(env,
		"AURAGO_BROWSER_EGRESS_ISOLATED=true",
		"AURAGO_BROWSER_EGRESS_PROXY="+browserAutomationEgressProxy,
		"AURAGO_BROWSER_ALLOWED_PRIVATE_ORIGINS="+browserAutomationPrivateOriginsValue(sidecarCfg.AllowedPrivateOrigins),
	)
	if sidecarCfg.CloakFingerprintSeed != "" {
		env = append(env, "CLOAK_FINGERPRINT_SEED="+sidecarCfg.CloakFingerprintSeed)
	}

	hostConfig := browserAutomationManagedHostConfig(sidecarCfg)
	payload := map[string]interface{}{
		"Image":      image,
		"Env":        env,
		"HostConfig": hostConfig,
		"ExposedPorts": map[string]interface{}{
			fmt.Sprintf("%d/tcp", browserAutomationContainerPort): struct{}{},
		},
	}
	networkMode, endpoints := browserAutomationEndpointConfig(sidecarCfg, managedHost)
	hostConfig["NetworkMode"] = networkMode
	payload["NetworkingConfig"] = map[string]interface{}{"EndpointsConfig": endpoints}
	if browserAutomationIsLoopbackHost(managedHost) {
		hostConfig["PortBindings"] = map[string]interface{}{
			fmt.Sprintf("%d/tcp", browserAutomationContainerPort): []map[string]string{{"HostIp": "127.0.0.1", "HostPort": fmt.Sprintf("%d", browserAutomationContainerPort)}},
		}
	}
	body, _ := json.Marshal(payload)
	_, createCode, createErr := dockerRequest(dockerCfg, "POST", "/containers/create?name="+url.QueryEscape(containerName), string(body))
	if createErr != nil || createCode != 201 {
		logger.Error("[BrowserAutomation] Failed to create sidecar container", "code", createCode, "error", createErr)
		return
	}
	_, startCode, startErr := dockerRequest(dockerCfg, "POST", "/containers/"+containerName+"/start", "")
	if startErr != nil || (startCode != 204 && startCode != 304) {
		logger.Error("[BrowserAutomation] Failed to start new sidecar container", "code", startCode, "error", startErr)
		return
	}
	logger.Info("[BrowserAutomation] Sidecar container created and started", "image", image, "container", containerName)
}

func browserAutomationPrivateOriginsValue(origins []string) string {
	raw, err := json.Marshal(origins)
	if err != nil {
		return ""
	}
	return string(raw)
}

func browserAutomationHasNetworks(info map[string]interface{}, names ...string) bool {
	settings, _ := info["NetworkSettings"].(map[string]interface{})
	networks, _ := settings["Networks"].(map[string]interface{})
	for _, name := range names {
		if strings.TrimSpace(name) == "" {
			return false
		}
		if _, ok := networks[name]; !ok {
			return false
		}
	}
	return true
}

func browserAutomationKnownProxy(proxyAddr interface{}) bool {
	text, _ := proxyAddr.(string)
	switch text {
	case strings.TrimPrefix(browserAutomationLoopbackProxy, "http://"), strings.TrimPrefix(browserAutomationEgressProxy, "http://"):
		return true
	default:
		return false
	}
}

func browserAutomationEndpointConfig(sidecarCfg BrowserAutomationSidecarConfig, managedHost string) (string, map[string]interface{}) {
	egress := strings.TrimSpace(sidecarCfg.EgressNetwork)
	endpoint := map[string]interface{}{}
	if !browserAutomationIsLoopbackHost(managedHost) {
		endpoint["Aliases"] = []string{managedHost}
	}
	return egress, map[string]interface{}{
		egress: endpoint,
	}
}

func ensureBrowserEgressProxy(dockerCfg DockerConfig, sidecarCfg BrowserAutomationSidecarConfig, logger interface {
	Info(string, ...any)
	Warn(string, ...any)
	Error(string, ...any)
}) bool {
	name := browserAutomationEgressContainer
	outbound := strings.TrimSpace(sidecarCfg.OutboundNetwork)
	egress := strings.TrimSpace(sidecarCfg.EgressNetwork)
	data, code, err := dockerRequest(dockerCfg, "GET", "/containers/"+name+"/json", "")
	if err != nil {
		logger.Warn("[BrowserAutomation] Docker unavailable while checking the egress proxy", "error", err)
		return false
	}
	if code == http.StatusOK {
		var info map[string]interface{}
		if json.Unmarshal(data, &info) == nil && browserAutomationEgressMatches(info, sidecarCfg) {
			if state, ok := info["State"].(map[string]interface{}); ok {
				if running, _ := state["Running"].(bool); running {
					return true
				}
			}
			_, startCode, startErr := dockerRequest(dockerCfg, "POST", "/containers/"+name+"/start", "")
			if startErr != nil || (startCode != http.StatusNoContent && startCode != http.StatusNotModified) {
				logger.Error("[BrowserAutomation] Failed to start the egress proxy", "code", startCode, "error", startErr)
				return false
			}
			return true
		}
		_, _, _ = dockerRequest(dockerCfg, "DELETE", "/containers/"+name+"?force=true", "")
	} else if code != http.StatusNotFound {
		logger.Warn("[BrowserAutomation] Unexpected egress inspect response", "code", code)
		return false
	}
	if !ensureBrowserEgressImage(dockerCfg, sidecarCfg, logger) {
		return false
	}
	hostConfig := hardenManagedSidecarHostConfig(map[string]interface{}{
		"RestartPolicy":  map[string]interface{}{"Name": "unless-stopped"},
		"ReadonlyRootfs": true,
		"NetworkMode":    egress,
	})
	payload := map[string]interface{}{
		"Image": browserAutomationEgressImage,
		"Env": []string{
			"PORT=7332",
			"AURAGO_BROWSER_EGRESS_BIND=internal",
			"AURAGO_BROWSER_ALLOWED_PRIVATE_ORIGINS=" + browserAutomationPrivateOriginsValue(sidecarCfg.AllowedPrivateOrigins),
		},
		"HostConfig": hostConfig,
		"NetworkingConfig": map[string]interface{}{
			"EndpointsConfig": map[string]interface{}{egress: map[string]interface{}{}},
		},
	}
	body, _ := json.Marshal(payload)
	_, createCode, createErr := dockerRequest(dockerCfg, "POST", "/containers/create?name="+url.QueryEscape(name), string(body))
	if createErr != nil || createCode != http.StatusCreated {
		logger.Error("[BrowserAutomation] Failed to create the egress proxy", "code", createCode, "error", createErr)
		return false
	}
	if !connectBrowserContainerToNetwork(dockerCfg, outbound, name, logger) {
		_, _, _ = dockerRequest(dockerCfg, "DELETE", "/containers/"+name+"?force=true", "")
		return false
	}
	_, startCode, startErr := dockerRequest(dockerCfg, "POST", "/containers/"+name+"/start", "")
	if startErr != nil || (startCode != http.StatusNoContent && startCode != http.StatusNotModified) {
		logger.Error("[BrowserAutomation] Failed to start the egress proxy", "code", startCode, "error", startErr)
		_, _, _ = dockerRequest(dockerCfg, "DELETE", "/containers/"+name+"?force=true", "")
		return false
	}
	logger.Info("[BrowserAutomation] Egress proxy is running", "container", name, "internal", egress, "outbound", outbound)
	return true
}

func browserAutomationEgressMatches(info map[string]interface{}, sidecarCfg BrowserAutomationSidecarConfig) bool {
	configMap, _ := info["Config"].(map[string]interface{})
	host, _ := info["HostConfig"].(map[string]interface{})
	egress := strings.TrimSpace(sidecarCfg.EgressNetwork)
	outbound := strings.TrimSpace(sidecarCfg.OutboundNetwork)
	if configMap["Image"] != browserAutomationEgressImage || host["NetworkMode"] != egress {
		return false
	}
	if !browserAutomationHasNetworks(info, egress, outbound) {
		return false
	}
	env := map[string]string{}
	if raw, ok := configMap["Env"].([]interface{}); ok {
		for _, item := range raw {
			text, _ := item.(string)
			key, value, found := strings.Cut(text, "=")
			if found {
				env[key] = value
			}
		}
	}
	return env["AURAGO_BROWSER_EGRESS_BIND"] == "internal" &&
		env["PORT"] == "7332" &&
		env["AURAGO_BROWSER_ALLOWED_PRIVATE_ORIGINS"] == browserAutomationPrivateOriginsValue(sidecarCfg.AllowedPrivateOrigins)
}

func connectBrowserContainerToNetwork(dockerCfg DockerConfig, network, container string, logger interface {
	Info(string, ...any)
	Warn(string, ...any)
	Error(string, ...any)
}) bool {
	body, _ := json.Marshal(map[string]string{"Container": container})
	_, code, err := dockerRequest(dockerCfg, "POST", "/networks/"+url.PathEscape(network)+"/connect", string(body))
	if err != nil || (code != http.StatusOK && code != http.StatusNoContent) {
		logger.Error("[BrowserAutomation] Failed to attach the outbound network after create", "network", network, "code", code, "error", err)
		return false
	}
	return true
}

func ensureBrowserEgressImage(dockerCfg DockerConfig, sidecarCfg BrowserAutomationSidecarConfig, logger interface {
	Info(string, ...any)
	Warn(string, ...any)
	Error(string, ...any)
}) bool {
	_, imgCode, imgErr := dockerRequest(dockerCfg, "GET", "/images/"+browserAutomationEgressImage+"/json", "")
	if imgErr == nil && imgCode == http.StatusOK {
		return true
	}
	if !sidecarCfg.AutoBuild {
		logger.Warn("[BrowserAutomation] Egress image not found locally", "image", browserAutomationEgressImage)
		return false
	}
	if err := buildBrowserEgressImage(sidecarCfg.DockerfileDir, dockerCfg.Host, sidecarCfg.RuntimeIsDocker, logger); err != nil {
		logger.Error("[BrowserAutomation] Egress image build failed", "error", err)
		return false
	}
	return true
}

func buildBrowserEgressImage(dockerfileDir, dockerHost string, runtimeIsDocker bool, logger interface {
	Info(string, ...any)
	Warn(string, ...any)
	Error(string, ...any)
}) error {
	return buildManagedBrowserImage(browserAutomationEgressImage, dockerfileDir, dockerHost, runtimeIsDocker, browserAutomationEgressDockerfile, logger)
}

func browserAutomationRoutableNetwork(dockerCfg DockerConfig, name string) bool {
	name = strings.TrimSpace(name)
	if name == "" {
		return false
	}
	data, code, err := dockerRequest(dockerCfg, http.MethodGet, "/networks/"+url.PathEscape(name), "")
	if err != nil || code != http.StatusOK {
		return false
	}
	var info struct {
		Internal bool `json:"Internal"`
	}
	return json.Unmarshal(data, &info) == nil && !info.Internal
}

// browserAutomationImageHasPolicy reports whether an image inspect response
// carries the egress policy label.
func browserAutomationImageHasPolicy(inspect []byte) bool {
	var info struct {
		Config struct {
			Labels map[string]string `json:"Labels"`
		} `json:"Config"`
	}
	return json.Unmarshal(inspect, &info) == nil && info.Config.Labels[browserAutomationPolicyLabel] == browserAutomationPolicyValue
}

// browserAutomationEnsureInternalNetwork verifies the egress network is
// Docker-internal. A native install creates a missing network; in Docker mode
// Compose owns it, and an existing network is never modified.
func browserAutomationEnsureInternalNetwork(dockerCfg DockerConfig, sidecarCfg BrowserAutomationSidecarConfig, logger interface {
	Info(string, ...any)
	Warn(string, ...any)
	Error(string, ...any)
}) bool {
	name := strings.TrimSpace(sidecarCfg.EgressNetwork)
	if name == "" {
		return false
	}
	if browserAutomationInternalNetwork(dockerCfg, name) {
		return true
	}
	if sidecarCfg.RuntimeIsDocker || browserAutomationRunsInDocker() || !browserAutomationNativeLocalDocker(sidecarCfg.DockerHost) {
		return false
	}
	_, code, err := dockerRequest(dockerCfg, http.MethodGet, "/networks/"+url.PathEscape(name), "")
	if err != nil || code != http.StatusNotFound {
		return false
	}
	body, _ := json.Marshal(map[string]interface{}{
		"Name":     name,
		"Driver":   "bridge",
		"Internal": true,
		"Labels":   map[string]string{"aurago.managed": browserAutomationNetworkOwner},
	})
	_, createCode, createErr := dockerRequest(dockerCfg, http.MethodPost, "/networks/create", string(body))
	if createErr != nil || createCode != http.StatusCreated {
		logger.Error("[BrowserAutomation] Failed to create the internal egress network", "network", name, "code", createCode, "error", createErr)
		return false
	}
	logger.Info("[BrowserAutomation] Created the internal egress network", "network", name)
	return browserAutomationInternalNetwork(dockerCfg, name)
}

// browserAutomationSidecarBaseURL returns the URL to reach the sidecar. Docker
// does not forward published ports of an internal network to the host, so a
// native install talks to the container's IP on the egress network instead.
// Anything unexpected falls back to the configured URL.
func browserAutomationSidecarBaseURL(ctx context.Context, cfg BrowserAutomationSidecarConfig) string {
	if cfg.RuntimeIsDocker || strings.TrimSpace(cfg.EgressNetwork) == "" {
		return cfg.URL
	}
	managedHost := browserAutomationManagedURLHost(cfg.URL, cfg.ContainerName, false)
	if managedHost == "" || !browserAutomationIsLoopbackHost(managedHost) {
		return cfg.URL
	}
	if ctx == nil {
		ctx = context.Background()
	}
	if _, ok := ctx.Deadline(); !ok {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, 10*time.Second)
		defer cancel()
	}
	if !browserAutomationNativeLocalDocker(cfg.DockerHost) {
		return cfg.URL
	}
	egress := strings.TrimSpace(cfg.EgressNetwork)
	dockerCfg := DockerConfig{Host: cfg.DockerHost}
	name := browserAutomationEffectiveContainerName(cfg, managedHost)
	data, code, err := DockerRequestContext(ctx, dockerCfg, http.MethodGet, "/containers/"+url.PathEscape(name)+"/json", "")
	if err != nil || code != http.StatusOK {
		return cfg.URL
	}
	var info map[string]interface{}
	if json.Unmarshal(data, &info) != nil || info == nil || browserAutomationComposeOwned(info) {
		return cfg.URL
	}
	hostConfig, _ := info["HostConfig"].(map[string]interface{})
	if mode, _ := hostConfig["NetworkMode"].(string); mode != egress {
		return cfg.URL
	}
	wantImage := strings.TrimSpace(cfg.Image)
	if wantImage == "" {
		wantImage = browserAutomationImage
	}
	configMap, _ := info["Config"].(map[string]interface{})
	if image, _ := configMap["Image"].(string); image != wantImage {
		return cfg.URL
	}
	settings, _ := info["NetworkSettings"].(map[string]interface{})
	networks, _ := settings["Networks"].(map[string]interface{})
	endpoint, _ := networks[egress].(map[string]interface{})
	rawIP, _ := endpoint["IPAddress"].(string)
	addr, parseErr := netip.ParseAddr(strings.TrimSpace(rawIP))
	if parseErr != nil {
		return cfg.URL
	}
	addr = addr.Unmap()
	if !addr.Is4() || addr.IsLoopback() || addr.IsUnspecified() || addr.IsLinkLocalUnicast() || addr.IsLinkLocalMulticast() || addr.IsMulticast() {
		return cfg.URL
	}
	netData, netCode, netErr := DockerRequestContext(ctx, dockerCfg, http.MethodGet, "/networks/"+url.PathEscape(egress), "")
	if netErr != nil || netCode != http.StatusOK {
		return cfg.URL
	}
	var netInfo struct {
		Internal bool `json:"Internal"`
	}
	if json.Unmarshal(netData, &netInfo) != nil || !netInfo.Internal {
		return cfg.URL
	}
	return "http://" + net.JoinHostPort(addr.String(), strconv.Itoa(browserAutomationContainerPort))
}

// browserAutomationGOOS is a variable so tests can run the Linux-only paths.
var browserAutomationGOOS = runtime.GOOS

// browserAutomationNativeLocalDocker reports whether container IPs are
// routable from this process: Linux with a local unix-socket Docker engine.
// Docker Desktop and remote engines keep container IPs out of reach.
var browserAutomationNativeLocalDocker = func(dockerHost string) bool {
	if browserAutomationGOOS != "linux" {
		return false
	}
	host := strings.TrimSpace(dockerHost)
	return host == "" || strings.HasPrefix(host, "unix://")
}

// browserAutomationContainerImageHasPolicy checks the image a container was
// created from (info["Image"] is the image ID) for the egress policy label.
func browserAutomationContainerImageHasPolicy(dockerCfg DockerConfig, info map[string]interface{}) bool {
	id, _ := info["Image"].(string)
	if strings.TrimSpace(id) == "" {
		return false
	}
	data, code, err := dockerRequest(dockerCfg, http.MethodGet, "/images/"+url.PathEscape(id)+"/json", "")
	return err == nil && code == http.StatusOK && browserAutomationImageHasPolicy(data)
}

func browserAutomationInternalNetwork(dockerCfg DockerConfig, name string) bool {
	data, code, err := dockerRequest(dockerCfg, http.MethodGet, "/networks/"+url.PathEscape(name), "")
	if err != nil || code != http.StatusOK {
		return false
	}
	var info struct {
		Internal bool `json:"Internal"`
	}
	return json.Unmarshal(data, &info) == nil && info.Internal
}

func browserAutomationManagedHostConfig(sidecarCfg BrowserAutomationSidecarConfig) map[string]interface{} {
	return hardenManagedSidecarHostConfig(map[string]interface{}{
		"RestartPolicy": map[string]interface{}{"Name": "unless-stopped"},
		"Memory":        int64(1024 * 1024 * 1024),
		"NanoCpus":      int64(1_000_000_000),
		"Binds": []string{
			dockerutil.FormatBindMount(sidecarCfg.WorkspaceDir, browserAutomationWorkspaceDir),
			dockerutil.FormatBindMount(sidecarCfg.DownloadDir, browserAutomationDownloadsDir),
		},
	})
}

// StopBrowserAutomationSidecar stops and removes the managed sidecar container.
// This is used when config changes require a container restart with new environment
// variables (e.g. viewport, session TTL, read-only mode).
func StopBrowserAutomationSidecar(dockerHost string, sidecarCfg BrowserAutomationSidecarConfig, logger interface {
	Info(string, ...any)
	Warn(string, ...any)
	Error(string, ...any)
}) {
	managedHost := browserAutomationManagedURLHost(sidecarCfg.URL, sidecarCfg.ContainerName, browserAutomationRunsInDocker())
	if managedHost == "" {
		return
	}
	containerName := browserAutomationEffectiveContainerName(sidecarCfg, managedHost)
	dockerCfg := DockerConfig{Host: dockerHost}

	// Stop the container (ignore errors if it's not running).
	_, _, _ = dockerRequest(dockerCfg, "POST", "/containers/"+containerName+"/stop?t=5", "")

	// Remove the container so the next EnsureBrowserAutomationSidecarRunning call
	// recreates it with updated env vars and binds.
	_, removeCode, removeErr := dockerRequest(dockerCfg, "DELETE", "/containers/"+containerName+"?force=true", "")
	if removeErr != nil {
		logger.Warn("[BrowserAutomation] Failed to remove old sidecar container", "error", removeErr)
	} else if removeCode == 204 || removeCode == 404 {
		logger.Info("[BrowserAutomation] Old sidecar container removed", "container", containerName)
	}
}

// browserAutomationDockerfileName is the sidecar Dockerfile expected inside
// browser_automation.dockerfile_dir.
const browserAutomationDockerfileName = "Dockerfile.browser_automation"

// browserAutomationBuildInvocation is the docker CLI call that builds the
// managed sidecar image.
type browserAutomationBuildInvocation struct {
	Args       []string
	Env        []string
	ContextDir string
	Dockerfile string
	ConfigDir  string // DOCKER_CONFIG of the child
	DockerHost string // the engine this invocation targets
	// Fallback is the pre-K19 invocation: the inherited environment with only
	// DOCKER_CONFIG overridden. It is set only when that environment names a
	// different engine than DockerHost through DOCKER_HOST or the platform
	// default (a DOCKER_CONTEXT cannot be resolved with the DOCKER_CONFIG
	// override, so it never gets one), and only used when docker.host refuses the
	// build (see browserAutomationBuildFallback).
	Fallback *browserAutomationBuildInvocation
}

// browserAutomationBuildCommand derives the docker CLI arguments and
// environment. DOCKER_HOST is set to the endpoint that the image check and the
// container create use (docker.host, which falls back to the DOCKER_HOST
// environment at config load), so the image is built on the engine that runs
// it; an inherited DOCKER_HOST or DOCKER_CONTEXT is dropped. TLS variables stay
// inherited. Paths are absolute, so a directory name starting with "-" cannot
// be read as a flag. DOCKER_CONFIG stays under <dir>/data/.docker like the
// Ansible and Space Agent builds: systemd's ProtectHome makes the service
// user's home read-only, and AuraGo never logs in to a registry, so no
// credentials are written there.
//
// The returned invocation also carries Fallback, the pre-K19 call, for a socket
// proxy that serves docker.host with BUILD=0 while the CLI's own default engine
// can still build (see browserAutomationBuildFallback).
func browserAutomationBuildCommand(baseEnv []string, image, dockerfileDir, dockerHost string) (browserAutomationBuildInvocation, error) {
	dir := dockerfileDir
	if strings.TrimSpace(dir) == "" {
		dir = "."
	}
	contextDir, err := filepath.Abs(dir)
	if err != nil {
		return browserAutomationBuildInvocation{}, fmt.Errorf("resolve browser_automation.dockerfile_dir %q: %w", dockerfileDir, err)
	}
	host := dockerutil.NormalizeHost(dockerHost)
	configDir := filepath.Join(contextDir, "data", ".docker")
	env := make([]string, 0, len(baseEnv)+2)
	legacyEnv := make([]string, 0, len(baseEnv)+1)
	for _, kv := range baseEnv {
		name, _, _ := strings.Cut(kv, "=")
		switch strings.ToUpper(strings.TrimSpace(name)) {
		case "DOCKER_HOST", "DOCKER_CONTEXT":
			legacyEnv = append(legacyEnv, kv)
			continue
		case "DOCKER_CONFIG":
			continue
		}
		env = append(env, kv)
		legacyEnv = append(legacyEnv, kv)
	}
	env = append(env, "DOCKER_HOST="+host, "DOCKER_CONFIG="+configDir)
	legacyEnv = append(legacyEnv, "DOCKER_CONFIG="+configDir)
	dockerfile := sidecarDockerfilePath(contextDir, browserAutomationDockerfileName)
	args := []string{"build", "-f", dockerfile, "-t", image, contextDir}
	inv := browserAutomationBuildInvocation{
		Args:       args,
		Env:        env,
		ContextDir: contextDir,
		Dockerfile: dockerfile,
		ConfigDir:  configDir,
		DockerHost: host,
	}
	if inherited, ok := browserAutomationInheritedEngine(baseEnv); ok && browserAutomationEngineURL(inherited) != browserAutomationEngineURL(host) {
		inv.Fallback = &browserAutomationBuildInvocation{
			Args:       args,
			Env:        legacyEnv,
			ContextDir: contextDir,
			Dockerfile: dockerfile,
			ConfigDir:  configDir,
			DockerHost: inherited,
		}
	}
	return inv, nil
}

// browserAutomationInheritedEngine returns the engine that the docker CLI
// reaches with the inherited environment: DOCKER_HOST, else the platform
// default socket. ok is false when DOCKER_CONTEXT selects a context other than
// "default" (the CLI lets it override DOCKER_HOST); the context store is looked
// up in DOCKER_CONFIG, which the build overrides, so that engine has no
// endpoint to retry on. Variable names match case-insensitively, as on Windows.
func browserAutomationInheritedEngine(env []string) (engine string, ok bool) {
	var host, contextName string
	for _, kv := range env {
		name, value, found := strings.Cut(kv, "=")
		if !found {
			continue
		}
		switch strings.ToUpper(strings.TrimSpace(name)) {
		case "DOCKER_HOST":
			host = strings.TrimSpace(value)
		case "DOCKER_CONTEXT":
			contextName = strings.TrimSpace(value)
		}
	}
	if contextName != "" && !strings.EqualFold(contextName, "default") {
		return "", false
	}
	return dockerutil.NormalizeHost(host), true
}

// browserAutomationEngineURL normalizes an engine endpoint for comparison and
// parsing: surrounding space is trimmed, an empty value becomes the platform
// default, and a bare host:port gets the tcp:// scheme the docker CLI assumes.
func browserAutomationEngineURL(host string) string {
	host = dockerutil.NormalizeHost(host)
	if !strings.Contains(host, "://") {
		host = "tcp://" + host
	}
	return host
}

// browserAutomationRefusalMarkers are the texts of a refusal by a socket proxy
// that denies the build API (HAProxy in tecnativa/docker-socket-proxy with
// BUILD=0), e.g. `Error response from daemon: <html><body><h1>403
// Forbidden</h1>\nRequest forbidden by administrative rules.\n</body></html>`.
var browserAutomationRefusalMarkers = []string{"403 forbidden", "forbidden by administrative rules"}

// browserAutomationStepFailureMarkers show that the build ran and one of its
// own steps failed (BuildKit and the classic builder), so a 403 in the output
// came from a mirror or registry and not from the engine endpoint.
var browserAutomationStepFailureMarkers = []string{"did not complete successfully", "returned a non-zero code"}

// browserAutomationBuildRefused reports whether a failed build's output is a
// refusal of the build API by the engine endpoint and not the failure of a
// build step.
func browserAutomationBuildRefused(output string) bool {
	lower := strings.ToLower(output)
	for _, marker := range browserAutomationStepFailureMarkers {
		if strings.Contains(lower, marker) {
			return false
		}
	}
	for _, marker := range browserAutomationRefusalMarkers {
		if strings.Contains(lower, marker) {
			return true
		}
	}
	return false
}

// browserAutomationBuildFallback returns the invocation to retry once after a
// failed build, or nil. Before K19 the build ignored docker.host and used the
// CLI's inherited environment. A native install can point docker.host at a
// socket proxy with BUILD=0 (the sidecar is created through it) and still
// build through the default local socket, so a refused build, and only a
// refused build, is retried on that old path when it reaches another engine.
func browserAutomationBuildFallback(inv browserAutomationBuildInvocation, buildErr error, output string) *browserAutomationBuildInvocation {
	if buildErr == nil || inv.Fallback == nil || !browserAutomationBuildRefused(output) {
		return nil
	}
	return inv.Fallback
}

// browserAutomationCheckBuildContext stops before docker runs when the
// Dockerfile is missing, which the docker CLI rejects anyway. Release archives
// ship neither the Dockerfile nor browser_automation_sidecar/, so the error
// names the cause and then the fix instead of the CLI's context error.
func browserAutomationCheckBuildContext(inv browserAutomationBuildInvocation, image string) error {
	info, err := os.Stat(inv.Dockerfile)
	var cause string
	switch {
	case err == nil && info.Mode().IsRegular():
		return nil
	case err == nil:
		cause = fmt.Sprintf("%s is not a regular file", inv.Dockerfile)
	case errors.Is(err, os.ErrNotExist):
		cause = fmt.Sprintf("%s was not found", inv.Dockerfile)
	default:
		cause = fmt.Sprintf("%s cannot be read: %v", inv.Dockerfile, err)
	}
	return fmt.Errorf("browser automation auto-build cannot continue because %s. Release installs do not ship the sidecar sources, so set browser_automation.dockerfile_dir to an AuraGo source checkout or build the image %s manually", cause, image)
}

// browserAutomationRemoteBuildEndpoint reports a native install whose build
// context would cross the network in plain text: a tcp:// engine that is not
// on loopback. Inside Docker, tcp:// normally names the socket proxy of the
// local engine (and the AuraGo image ships no docker CLI), so no warning.
func browserAutomationRemoteBuildEndpoint(dockerHost string, runtimeIsDocker bool) bool {
	if runtimeIsDocker {
		return false
	}
	host := browserAutomationEngineURL(dockerHost)
	if !strings.HasPrefix(host, "tcp://") {
		return false
	}
	parsed, err := url.Parse(host)
	if err != nil {
		return true
	}
	return !isLoopbackHostname(parsed.Hostname())
}

func browserAutomationSelectDockerfile(inv *browserAutomationBuildInvocation, name string) error {
	name = strings.TrimSpace(name)
	if name == "" || name == browserAutomationDockerfileName {
		return nil
	}
	if strings.Contains(name, "..") || strings.ContainsAny(name, `/\`) {
		return fmt.Errorf("browser automation dockerfile %q must be a file name in the build context", name)
	}
	dockerfile := sidecarDockerfilePath(inv.ContextDir, name)
	inv.Dockerfile = dockerfile
	browserAutomationRewriteDockerfileArg(inv.Args, dockerfile)
	if inv.Fallback != nil {
		inv.Fallback.Dockerfile = dockerfile
		sharedArgs := len(inv.Args) > 0 && len(inv.Fallback.Args) > 0 && &inv.Fallback.Args[0] == &inv.Args[0]
		if !sharedArgs {
			browserAutomationRewriteDockerfileArg(inv.Fallback.Args, dockerfile)
		}
	}
	return nil
}

func browserAutomationRewriteDockerfileArg(args []string, dockerfile string) {
	for i, arg := range args {
		if arg == "-f" && i+1 < len(args) {
			args[i+1] = dockerfile
		}
	}
}

func buildBrowserAutomationImage(image, dockerfileDir, dockerHost string, runtimeIsDocker bool, logger interface {
	Info(string, ...any)
	Warn(string, ...any)
	Error(string, ...any)
}) error {
	return buildManagedBrowserImage(image, dockerfileDir, dockerHost, runtimeIsDocker, browserAutomationDockerfileName, logger)
}

func buildManagedBrowserImage(image, dockerfileDir, dockerHost string, runtimeIsDocker bool, dockerfileName string, logger interface {
	Info(string, ...any)
	Warn(string, ...any)
	Error(string, ...any)
}) error {
	if err := requireDockerMutationPermission(); err != nil {
		return err
	}
	inv, err := browserAutomationBuildCommand(sandbox.FilterEnv(os.Environ()), image, dockerfileDir, dockerHost)
	if err != nil {
		return err
	}
	if err := browserAutomationSelectDockerfile(&inv, dockerfileName); err != nil {
		return err
	}
	if err := browserAutomationCheckBuildContext(inv, image); err != nil {
		return err
	}
	if browserAutomationRemoteBuildEndpoint(inv.DockerHost, runtimeIsDocker) {
		logger.Warn("[BrowserAutomation] Building on a remote Docker engine over plain TCP; the build context is sent unencrypted", "docker_host", inv.DockerHost, "context", inv.ContextDir)
	}
	logger.Info("[BrowserAutomation] Building image (this may take a few minutes)…", "image", image, "context", inv.ContextDir, "docker_host", inv.DockerHost)
	ctx, cancel := context.WithTimeout(context.Background(), browserAutomationBuildTimeout)
	defer cancel()

	if err := os.MkdirAll(inv.ConfigDir, 0o700); err != nil {
		logger.Warn("[BrowserAutomation] Could not create the docker CLI config directory; the build may fail on a read-only home", "dir", inv.ConfigDir, "error", err)
	}
	out, err := browserAutomationRunBuild(ctx, inv)
	if err != nil {
		firstOutput := strings.TrimSpace(string(out))
		retry := browserAutomationBuildFallback(inv, err, firstOutput)
		if retry == nil {
			return fmt.Errorf("docker build: %w\n%s", err, firstOutput)
		}
		if left := browserAutomationBuildTimeLeft(ctx); left < browserAutomationRetryMinRemaining {
			return fmt.Errorf("docker build: docker.host %s refused the build, but only %s of the build time is left, too little to retry on %s: %w\n%s", inv.DockerHost, left.Round(time.Second), retry.DockerHost, err, firstOutput)
		}
		if browserAutomationRemoteBuildEndpoint(retry.DockerHost, runtimeIsDocker) {
			logger.Warn("[BrowserAutomation] Retrying on a remote Docker engine over plain TCP; the build context is sent unencrypted", "docker_host", retry.DockerHost, "context", inv.ContextDir)
		}
		retryOut, retryErr := browserAutomationRunBuild(ctx, *retry)
		if retryErr != nil {
			return fmt.Errorf("docker build: docker.host %s refused the build and the retry on %s failed too: %w\n%s\nfirst attempt on docker.host:\n%s", inv.DockerHost, retry.DockerHost, retryErr, strings.TrimSpace(string(retryOut)), firstOutput)
		}
		// The image now exists on the fallback engine. Ensure creates the
		// container through docker.host, so the image has to be visible there.
		// Only a 404 proves it is not: a socket proxy with IMAGES=0, or any other
		// answer or transport error, is "could not verify", and the container
		// create decides (that setup worked before the fallback existed).
		_, code, reqErr := dockerRequest(DockerConfig{Host: dockerHost}, http.MethodGet, "/images/"+image+"/json", "")
		switch {
		case reqErr == nil && code == http.StatusNotFound:
			return fmt.Errorf("the fallback built on %s, but docker.host %s still has no image %s: it is a different engine, so build the image there or point docker.host at the engine that docker uses by default", retry.DockerHost, inv.DockerHost, image)
		case reqErr != nil || code != http.StatusOK:
			logger.Warn("[BrowserAutomation] Fallback build done, but could not verify the image on docker.host, continuing", "docker_host", inv.DockerHost, "image", image, "status", code, "error", reqErr)
		}
		logger.Warn(fmt.Sprintf("[BrowserAutomation] docker.host refused the build with a 403-style response; built through %s instead", retry.DockerHost), "docker_host", inv.DockerHost, "built_on", retry.DockerHost)
	}
	logger.Info("[BrowserAutomation] Image built successfully", "image", image)
	return nil
}

// browserAutomationBuildTimeout bounds one auto-build including its single
// retry. The two variables are package-level so tests can shrink them.
var (
	browserAutomationBuildTimeout = 15 * time.Minute
	// browserAutomationRetryMinRemaining is the build time that must be left for
	// the fallback retry to be worth starting.
	browserAutomationRetryMinRemaining = 2 * time.Minute
)

// browserAutomationBuildTimeLeft is the time until the build context expires,
// never negative.
func browserAutomationBuildTimeLeft(ctx context.Context) time.Duration {
	deadline, ok := ctx.Deadline()
	if !ok {
		return time.Duration(1<<63 - 1)
	}
	return max(time.Until(deadline), 0)
}

// browserAutomationRunBuild runs one docker build invocation and returns its
// combined output.
func browserAutomationRunBuild(ctx context.Context, inv browserAutomationBuildInvocation) ([]byte, error) {
	cmd := exec.CommandContext(ctx, "docker", inv.Args...)
	cmd.Env = inv.Env
	return cmd.CombinedOutput()
}
