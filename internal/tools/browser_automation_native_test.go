package tools

import (
	"aurago/internal/dockerutil"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
)

type browserAutomationRecordingLogger struct {
	mu   sync.Mutex
	logs []string
}

func (l *browserAutomationRecordingLogger) add(level, msg string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.logs = append(l.logs, level+": "+msg)
}
func (l *browserAutomationRecordingLogger) Info(msg string, _ ...any)  { l.add("info", msg) }
func (l *browserAutomationRecordingLogger) Warn(msg string, _ ...any)  { l.add("warn", msg) }
func (l *browserAutomationRecordingLogger) Error(msg string, _ ...any) { l.add("error", msg) }
func (l *browserAutomationRecordingLogger) has(part string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	for _, entry := range l.logs {
		if strings.Contains(entry, part) {
			return true
		}
	}
	return false
}

func browserAutomationNativeCfg(host string) BrowserAutomationSidecarConfig {
	return BrowserAutomationSidecarConfig{
		URL:             "http://127.0.0.1:7331",
		AuthToken:       "token",
		EgressNetwork:   "aurago-app",
		OutboundNetwork: "bridge",
		Image:           "aurago-browser-automation:latest",
		DockerHost:      host,
	}
}

func TestBrowserAutomationNetworkCreatedWhenMissingNative(t *testing.T) {
	forceBrowserAutomationNativeLocalDocker(t)
	if browserAutomationRunsInDocker() {
		t.Skip("running inside Docker")
	}
	var created bool
	var createBody string
	host := fakeDockerHost(t, func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, "/"+dockerAPIVersion)
		switch {
		case r.Method == http.MethodGet && path == "/networks/aurago-app":
			if !created {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			_, _ = w.Write([]byte(`{"Internal":true}`))
		case r.Method == http.MethodPost && path == "/networks/create":
			raw, _ := io.ReadAll(r.Body)
			createBody = string(raw)
			created = true
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"Id":"x"}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	})
	logger := &browserAutomationRecordingLogger{}
	if !browserAutomationEnsureInternalNetwork(DockerConfig{Host: host}, browserAutomationNativeCfg(host), logger) {
		t.Fatal("network should be created and verified")
	}
	for _, want := range []string{`"Name":"aurago-app"`, `"Driver":"bridge"`, `"Internal":true`, `"aurago.managed":"browser-automation"`} {
		if !strings.Contains(createBody, want) {
			t.Fatalf("create body %s lacks %s", createBody, want)
		}
	}
	if !logger.has("Created the internal egress network") {
		t.Fatalf("missing info log: %v", logger.logs)
	}
}

func TestBrowserAutomationNetworkNotCreatedInDockerMode(t *testing.T) {
	forceBrowserAutomationNativeLocalDocker(t)
	var creates int
	host := fakeDockerHost(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			creates++
		}
		w.WriteHeader(http.StatusNotFound)
	})
	cfg := browserAutomationNativeCfg(host)
	cfg.RuntimeIsDocker = true
	if browserAutomationEnsureInternalNetwork(DockerConfig{Host: host}, cfg, &browserAutomationRecordingLogger{}) || creates != 0 {
		t.Fatalf("docker mode must not create the network (creates=%d)", creates)
	}
}

func TestBrowserAutomationExistingNonInternalNetworkUntouched(t *testing.T) {
	forceBrowserAutomationNativeLocalDocker(t)
	var mutations int
	host := fakeDockerHost(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			mutations++
		}
		_, _ = w.Write([]byte(`{"Internal":false}`))
	})
	if browserAutomationEnsureInternalNetwork(DockerConfig{Host: host}, browserAutomationNativeCfg(host), &browserAutomationRecordingLogger{}) || mutations != 0 {
		t.Fatalf("non-internal network must be refused untouched (mutations=%d)", mutations)
	}
}

// forceBrowserAutomationNativeLocalDocker makes the native-local-Docker gate
// pass so the fake TCP Docker host used by tests counts as a local engine.
func forceBrowserAutomationNativeLocalDocker(t *testing.T) {
	t.Helper()
	old := browserAutomationNativeLocalDocker
	browserAutomationNativeLocalDocker = func(string) bool { return true }
	t.Cleanup(func() { browserAutomationNativeLocalDocker = old })
}

func TestBrowserAutomationNativeLocalDockerGate(t *testing.T) {
	oldOS := browserAutomationGOOS
	t.Cleanup(func() { browserAutomationGOOS = oldOS })
	browserAutomationGOOS = "linux"
	for host, want := range map[string]bool{
		"":                            true,
		"unix:///var/run/docker.sock": true,
		"tcp://127.0.0.1:2375":        false,
		"tcp://10.0.0.5:2375":         false,
	} {
		if got := browserAutomationNativeLocalDocker(host); got != want {
			t.Fatalf("linux host %q = %v, want %v", host, got, want)
		}
	}
	browserAutomationGOOS = "windows"
	if browserAutomationNativeLocalDocker("") {
		t.Fatal("non-linux must not count as native-local")
	}
	browserAutomationGOOS = "darwin"
	if browserAutomationNativeLocalDocker("unix:///var/run/docker.sock") {
		t.Fatal("macOS must not count as native-local")
	}
}

func TestBrowserAutomationNetworkNotCreatedOnRemoteOrDesktopDocker(t *testing.T) {
	var creates int
	host := fakeDockerHost(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			creates++
		}
		w.WriteHeader(http.StatusNotFound)
	})
	oldOS := browserAutomationGOOS
	t.Cleanup(func() { browserAutomationGOOS = oldOS })
	for _, goos := range []string{"linux", "windows"} {
		browserAutomationGOOS = goos
		// the fake host is tcp://, so it is remote even on linux
		if browserAutomationEnsureInternalNetwork(DockerConfig{Host: host}, browserAutomationNativeCfg(host), &browserAutomationRecordingLogger{}) || creates != 0 {
			t.Fatalf("goos %s: network must not be created (creates=%d)", goos, creates)
		}
	}
}

type browserAutomationFakeContainer struct {
	networkMode string
	image       string
	ip          string
	labels      string
	internal    bool
	netStatus   int
}

func browserAutomationBaseURLHost(t *testing.T, c *browserAutomationFakeContainer) string {
	return fakeDockerHost(t, func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, "/"+dockerAPIVersion)
		switch {
		case r.Method == http.MethodGet && strings.HasPrefix(path, "/containers/"):
			_, _ = w.Write([]byte(`{"Config":{"Image":"` + c.image + `","Labels":` + c.labels + `},"HostConfig":{"NetworkMode":"` + c.networkMode + `"},"NetworkSettings":{"Networks":{"aurago-app":{"IPAddress":"` + c.ip + `"}}}}`))
		case r.Method == http.MethodGet && path == "/networks/aurago-app":
			if c.netStatus != 0 {
				w.WriteHeader(c.netStatus)
				return
			}
			if c.internal {
				_, _ = w.Write([]byte(`{"Internal":true}`))
			} else {
				_, _ = w.Write([]byte(`{"Internal":false}`))
			}
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	})
}

func TestBrowserAutomationSidecarBaseURL(t *testing.T) {
	if browserAutomationRunsInDocker() {
		t.Skip("running inside Docker")
	}
	forceBrowserAutomationNativeLocalDocker(t)
	ctx := context.Background()
	good := func() *browserAutomationFakeContainer {
		return &browserAutomationFakeContainer{networkMode: "aurago-app", image: browserAutomationImage, ip: "172.30.0.2", labels: `{}`, internal: true}
	}
	run := func(c *browserAutomationFakeContainer, mutate func(*BrowserAutomationSidecarConfig)) (string, string) {
		cfg := browserAutomationNativeCfg(browserAutomationBaseURLHost(t, c))
		if mutate != nil {
			mutate(&cfg)
		}
		return browserAutomationSidecarBaseURL(ctx, cfg), cfg.URL
	}
	if got, _ := run(good(), nil); got != "http://172.30.0.2:7331" {
		t.Fatalf("native loopback = %q", got)
	}
	for name, tc := range map[string]struct {
		mutate func(*browserAutomationFakeContainer)
		cfgFn  func(*BrowserAutomationSidecarConfig)
	}{
		"other network mode": {mutate: func(c *browserAutomationFakeContainer) { c.networkMode = "bridge" }},
		"wrong image":        {mutate: func(c *browserAutomationFakeContainer) { c.image = "evil/image:latest" }},
		"non-internal net":   {mutate: func(c *browserAutomationFakeContainer) { c.internal = false }},
		"network 404":        {mutate: func(c *browserAutomationFakeContainer) { c.netStatus = http.StatusNotFound }},
		"compose owned":      {mutate: func(c *browserAutomationFakeContainer) { c.labels = `{"com.docker.compose.project":"aurago"}` }},
		"no ip":              {mutate: func(c *browserAutomationFakeContainer) { c.ip = "" }},
		"ipv6":               {mutate: func(c *browserAutomationFakeContainer) { c.ip = "fd00::2" }},
		"loopback ip":        {mutate: func(c *browserAutomationFakeContainer) { c.ip = "127.0.0.1" }},
		"unspecified ip":     {mutate: func(c *browserAutomationFakeContainer) { c.ip = "0.0.0.0" }},
		"link-local ip":      {mutate: func(c *browserAutomationFakeContainer) { c.ip = "169.254.1.1" }},
		"multicast ip":       {mutate: func(c *browserAutomationFakeContainer) { c.ip = "224.0.0.1" }},
		"docker mode":        {cfgFn: func(cfg *BrowserAutomationSidecarConfig) { cfg.RuntimeIsDocker = true }},
		"non-loopback url":   {cfgFn: func(cfg *BrowserAutomationSidecarConfig) { cfg.URL = "http://browser-automation:7331" }},
	} {
		c := good()
		if tc.mutate != nil {
			tc.mutate(c)
		}
		if got, want := run(c, tc.cfgFn); got != want {
			t.Fatalf("%s: got %q, want configured %q", name, got, want)
		}
	}
	// a custom configured image is honoured
	c := good()
	c.image = "custom:1"
	if got, _ := run(c, func(cfg *BrowserAutomationSidecarConfig) { cfg.Image = "custom:1" }); got != "http://172.30.0.2:7331" {
		t.Fatalf("custom image = %q", got)
	}

	// inspect 404
	notFound := fakeDockerHost(t, func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNotFound) })
	cfg := browserAutomationNativeCfg(notFound)
	if got := browserAutomationSidecarBaseURL(ctx, cfg); got != cfg.URL {
		t.Fatalf("inspect 404 = %q", got)
	}
}

func TestBrowserAutomationSidecarBaseURLKeepsConfiguredOnDesktopOrRemote(t *testing.T) {
	c := &browserAutomationFakeContainer{networkMode: "aurago-app", image: browserAutomationImage, ip: "172.30.0.2", labels: `{}`, internal: true}
	host := browserAutomationBaseURLHost(t, c)
	cfg := browserAutomationNativeCfg(host)
	oldOS := browserAutomationGOOS
	t.Cleanup(func() { browserAutomationGOOS = oldOS })
	for _, goos := range []string{"windows", "darwin", "linux"} {
		browserAutomationGOOS = goos // linux + tcp:// fake host is a remote engine
		if got := browserAutomationSidecarBaseURL(context.Background(), cfg); got != cfg.URL {
			t.Fatalf("goos %s with remote host = %q", goos, got)
		}
	}
}

const browserAutomationLabelledImage = `{"Config":{"Labels":{"aurago.browser-automation.policy":"egress-v1"}}}`

// browserAutomationStaleImageHost serves a Docker API with no sidecar container
// and a configurable sidecar image inspect body.
func browserAutomationStaleImageHost(t *testing.T, imageJSON string, creates, deletes *int) string {
	return fakeDockerHost(t, func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, "/"+dockerAPIVersion)
		switch {
		case r.Method == http.MethodGet && path == "/networks/aurago-app":
			_, _ = w.Write([]byte(`{"Internal":true}`))
		case r.Method == http.MethodGet && path == "/networks/bridge":
			_, _ = w.Write([]byte(`{"Internal":false}`))
		case r.Method == http.MethodGet && path == "/containers/browser-egress/json":
			_, _ = w.Write([]byte(`{
				"Config":{"Image":"aurago-browser-egress:latest","Env":["PORT=7332","AURAGO_BROWSER_EGRESS_BIND=internal","AURAGO_BROWSER_ALLOWED_PRIVATE_ORIGINS=null"]},
				"State":{"Running":true},
				"HostConfig":{"NetworkMode":"aurago-app"},
				"NetworkSettings":{"Networks":{"aurago-app":{},"bridge":{}}}
			}`))
		case r.Method == http.MethodGet && strings.HasPrefix(path, "/images/aurago-browser-automation"):
			_, _ = w.Write([]byte(imageJSON))
		case r.Method == http.MethodPost && strings.Contains(path, "/containers/create"):
			*creates++
			w.WriteHeader(http.StatusCreated)
		case r.Method == http.MethodDelete && strings.Contains(path, "/containers/"):
			*deletes++
			w.WriteHeader(http.StatusNoContent)
		case r.Method == http.MethodPost && (strings.HasSuffix(path, "/start") || strings.HasSuffix(path, "/stop")):
			w.WriteHeader(http.StatusNoContent)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	})
}

// The Dockerfile directory is an empty temp dir, so a rebuild attempt fails in
// browserAutomationCheckBuildContext (no Dockerfile) before the docker CLI is
// ever invoked; no real `docker build` can start.
func TestEnsureBrowserAutomationSidecarStaleImageRebuilds(t *testing.T) {
	var creates, deletes int
	host := browserAutomationStaleImageHost(t, `{"Config":{"Labels":{}}}`, &creates, &deletes)
	cfg := browserAutomationNativeCfg(host)
	cfg.AutoBuild = true
	cfg.DockerfileDir = t.TempDir()
	cfg.WorkspaceDir = t.TempDir()
	cfg.DownloadDir = t.TempDir()
	logger := &browserAutomationRecordingLogger{}
	EnsureBrowserAutomationSidecarRunning(host, cfg, logger)
	if !logger.has("predates the egress policy; rebuilding") || !logger.has("Auto-build failed") {
		t.Fatalf("expected a rebuild attempt, logs: %v", logger.logs)
	}
	if logger.has("Building image") {
		t.Fatalf("build must fail before reaching the docker CLI, logs: %v", logger.logs)
	}
	if creates != 0 {
		t.Fatalf("creates = %d after failed build", creates)
	}

	cfg.AutoBuild = false
	logger = &browserAutomationRecordingLogger{}
	EnsureBrowserAutomationSidecarRunning(host, cfg, logger)
	if !logger.has("warn: [BrowserAutomation] Image predates the egress policy and must be rebuilt") || creates != 0 {
		t.Fatalf("expected a warning without build, logs: %v creates=%d", logger.logs, creates)
	}
}

func TestEnsureBrowserAutomationSidecarLabelledImageNotRebuilt(t *testing.T) {
	var creates, deletes int
	host := browserAutomationStaleImageHost(t, browserAutomationLabelledImage, &creates, &deletes)
	cfg := browserAutomationNativeCfg(host)
	cfg.AutoBuild = true
	cfg.DockerfileDir = t.TempDir()
	cfg.WorkspaceDir = t.TempDir()
	cfg.DownloadDir = t.TempDir()
	logger := &browserAutomationRecordingLogger{}
	EnsureBrowserAutomationSidecarRunning(host, cfg, logger)
	if logger.has("predates") || logger.has("Auto-build") {
		t.Fatalf("labelled image must not be rebuilt, logs: %v", logger.logs)
	}
	if creates != 1 {
		t.Fatalf("creates = %d, want 1 (logs %v)", creates, logger.logs)
	}
}

// matchingSidecarInfo is an inspect body of a running sidecar that satisfies
// browserAutomationContainerMatches for the config built below.
func matchingSidecarCfgAndInfo(t *testing.T, host string) (BrowserAutomationSidecarConfig, string) {
	cfg := browserAutomationNativeCfg(host)
	cfg.URL = "http://browser-automation:7331"
	cfg.RuntimeIsDocker = true
	cfg.AutoBuild = true
	cfg.DockerfileDir = t.TempDir()
	cfg.WorkspaceDir = t.TempDir()
	cfg.DownloadDir = t.TempDir()
	cfg.ScreenshotsDir = cfg.WorkspaceDir
	cfg.AllowedPrivateOrigins = nil
	cfg.Headless = true
	cfg.ReadOnly = true
	cfg.ViewportWidth = 800
	cfg.ViewportHeight = 600
	cfg.SessionTTL = 15
	env := []interface{}{
		"AURAGO_BROWSER_EGRESS_ISOLATED=true",
		"AURAGO_BROWSER_EGRESS_PROXY=http://browser-egress:7332",
		"AURAGO_BROWSER_ALLOWED_PRIVATE_ORIGINS=" + browserAutomationPrivateOriginsValue(cfg.AllowedPrivateOrigins),
		"AURAGO_BROWSER_AUTOMATION_TOKEN=token",
	}
	for k, v := range browserAutomationRuntimeEnv(cfg) {
		env = append(env, k+"="+v)
	}
	env = append(env, "READ_ONLY=true", "ALLOW_FILE_UPLOADS=false", "ALLOW_FILE_DOWNLOADS=false", "HEADLESS=true")
	info := map[string]interface{}{
		"Image": "sha256:old",
		"Config": map[string]interface{}{
			"Image": cfg.Image,
			"Env":   env,
		},
		"State": map[string]interface{}{"Running": true},
		"HostConfig": map[string]interface{}{
			"NetworkMode": cfg.EgressNetwork,
			"Binds": []interface{}{
				dockerutil.FormatBindMount(cfg.WorkspaceDir, browserAutomationWorkspaceDir),
				dockerutil.FormatBindMount(cfg.DownloadDir, browserAutomationDownloadsDir),
			},
		},
		"NetworkSettings": map[string]interface{}{
			"Networks": map[string]interface{}{cfg.EgressNetwork: map[string]interface{}{}},
		},
	}
	if !browserAutomationContainerMatches(info, cfg) {
		t.Fatal("test fixture must satisfy browserAutomationContainerMatches")
	}
	raw, err := json.Marshal(info)
	if err != nil {
		t.Fatal(err)
	}
	return cfg, string(raw)
}

func TestEnsureBrowserAutomationSidecarRecreatesContainerFromUnlabelledImage(t *testing.T) {
	var creates, deletes int
	var existing string
	var oldImage = `{"Config":{"Labels":{}}}`
	host := fakeDockerHost(t, browserAutomationExistingHandler(&creates, &deletes, &existing, &oldImage, t))
	cfg, info := matchingSidecarCfgAndInfo(t, host)
	existing = info

	// unlabelled container image: treated as drift
	logger := &browserAutomationRecordingLogger{}
	EnsureBrowserAutomationSidecarRunning(host, cfg, logger)
	if !logger.has("spec drifted") {
		t.Fatalf("unlabelled container image must count as drift, logs: %v", logger.logs)
	}

	// labelled container image: left running
	oldImage = browserAutomationLabelledImage
	logger = &browserAutomationRecordingLogger{}
	EnsureBrowserAutomationSidecarRunning(host, cfg, logger)
	if logger.has("spec drifted") || !logger.has("already running") {
		t.Fatalf("labelled container image must stay, logs: %v", logger.logs)
	}
}

func browserAutomationExistingHandler(creates, deletes *int, existing, oldImage *string, t *testing.T) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, "/"+dockerAPIVersion)
		switch {
		case r.Method == http.MethodGet && path == "/networks/aurago-app":
			_, _ = w.Write([]byte(`{"Internal":true}`))
		case r.Method == http.MethodGet && path == "/networks/bridge":
			_, _ = w.Write([]byte(`{"Internal":false}`))
		case r.Method == http.MethodGet && path == "/containers/browser-egress/json":
			_, _ = w.Write([]byte(`{
				"Config":{"Image":"aurago-browser-egress:latest","Env":["PORT=7332","AURAGO_BROWSER_EGRESS_BIND=internal","AURAGO_BROWSER_ALLOWED_PRIVATE_ORIGINS=null"]},
				"State":{"Running":true},
				"HostConfig":{"NetworkMode":"aurago-app"},
				"NetworkSettings":{"Networks":{"aurago-app":{},"bridge":{}}}
			}`))
		case r.Method == http.MethodGet && strings.HasPrefix(path, "/containers/") && strings.HasSuffix(path, "/json") && !strings.Contains(path, "browser-egress"):
			_, _ = w.Write([]byte(*existing))
		case r.Method == http.MethodGet && strings.HasPrefix(path, "/images/sha256"):
			_, _ = w.Write([]byte(*oldImage))
		case r.Method == http.MethodGet && strings.HasPrefix(path, "/images/aurago-browser-automation"):
			_, _ = w.Write([]byte(`{"Config":{"Labels":{"aurago.browser-automation.policy":"egress-v1"}}}`))
		case r.Method == http.MethodPost && strings.Contains(path, "/containers/create"):
			*creates++
			w.WriteHeader(http.StatusCreated)
		case r.Method == http.MethodDelete && strings.Contains(path, "/containers/"):
			*deletes++
			w.WriteHeader(http.StatusNoContent)
		case r.Method == http.MethodPost:
			w.WriteHeader(http.StatusNoContent)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}
}
