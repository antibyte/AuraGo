package tools

import (
	"archive/tar"
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"aurago/internal/dockerutil"
	"aurago/internal/fileutil"
	"aurago/internal/remote"

	"github.com/pkg/sftp"
)

// webserverStateFile stores the last-used project/build directory so that
// auto-start on boot can restore the previous Caddy configuration instead of
// always falling back to the workspace root.
const webserverStateFile = ".aurago-webserver-state.json"

// webserverState holds the persisted Caddy web server configuration.
type webserverState struct {
	ProjectDir  string `json:"project_dir,omitempty"`
	BuildDir    string `json:"build_dir,omitempty"`
	SnapshotDir string `json:"snapshot_dir,omitempty"`
	IndexSHA256 string `json:"index_sha256,omitempty"`
}

// saveWebserverState persists the project/build configuration so it survives
// container restarts and server reboots.
func saveWebserverState(workspacePath, projectDir, buildDir string, publication ...string) error {
	if workspacePath == "" {
		return nil
	}
	state := webserverState{ProjectDir: projectDir, BuildDir: buildDir}
	if len(publication) == 2 {
		state.SnapshotDir, state.IndexSHA256 = publication[0], publication[1]
	}
	dir, err := ensureHomepagePublicationDir(workspacePath)
	if err != nil {
		return err
	}
	data, err := json.MarshalIndent(state, "", "  ")
	if err != nil {
		return fmt.Errorf("failed to marshal webserver state: %w", err)
	}
	if err := fileutil.WriteFileContext(context.Background(), filepath.Join(dir, webserverStateFile), data, 0600); err != nil {
		return fmt.Errorf("failed to write webserver state: %w", err)
	}
	return nil
}

// loadWebserverState reads the previously saved project/build configuration.
// Returns ("", "") when no state file exists or it is invalid.
func loadWebserverState(workspacePath string) (projectDir, buildDir string) {
	dir, err := homepagePublicationDir(workspacePath)
	if err != nil {
		return "", ""
	}
	data, err := os.ReadFile(filepath.Join(dir, webserverStateFile))
	if err != nil {
		return "", ""
	}
	var state webserverState
	if err := json.Unmarshal(data, &state); err != nil {
		return "", ""
	}
	return state.ProjectDir, state.BuildDir
}

// findServableProject scans the workspace for a project directory that already
// has a servable static output (out/, dist/, build/) or a plain index.html at
// the project root. Returns (projectDir, buildDir) for the best candidate.
// Returns ("", "") when no suitable project is found or when multiple candidates
// exist (ambiguous — the user must choose via publish_local).
//
// It also checks the workspace root itself for a build output.
func findServableProject(workspacePath string) (projectDir, buildDir string) {
	if workspacePath == "" {
		return "", ""
	}

	type candidate struct {
		projectDir string
		buildDir   string
	}
	var candidates []candidate

	addCandidate := func(projectDir, buildDir string) {
		candidates = append(candidates, candidate{projectDir, buildDir})
	}

	hasIndexHTML := func(dir string) bool {
		s, err := os.Stat(filepath.Join(dir, "index.html"))
		return err == nil && !s.IsDir()
	}

	// Check workspace root itself first.
	for _, dir := range []string{"out", "dist", "build"} {
		p := filepath.Join(workspacePath, dir)
		if s, err := os.Stat(p); err == nil && s.IsDir() {
			addCandidate("", dir)
			break
		}
	}
	if len(candidates) == 0 && hasIndexHTML(workspacePath) {
		addCandidate("", ".")
	}

	// Check immediate subdirectories.
	entries, err := os.ReadDir(workspacePath)
	if err != nil {
		return "", ""
	}
	skipRootDirs := map[string]bool{
		"out":          true,
		"dist":         true,
		"build":        true,
		"public":       true,
		"node_modules": true,
	}
	for _, entry := range entries {
		if !entry.IsDir() || strings.HasPrefix(entry.Name(), ".") || skipRootDirs[entry.Name()] {
			continue
		}
		subDir := filepath.Join(workspacePath, entry.Name())
		foundBuildOutput := false
		for _, dir := range []string{"out", "dist", "build"} {
			p := filepath.Join(subDir, dir)
			if s, err := os.Stat(p); err == nil && s.IsDir() {
				addCandidate(entry.Name(), dir)
				foundBuildOutput = true
				break
			}
		}
		if !foundBuildOutput && hasIndexHTML(subDir) {
			addCandidate(entry.Name(), ".")
		}
	}

	if len(candidates) == 1 {
		return candidates[0].projectDir, candidates[0].buildDir
	}

	return "", ""
}

// autoExportNextJsProject attempts to automatically configure and build a
// Next.js project for static export during auto-start. Returns true if an
// out/ directory was successfully produced. This is a best-effort operation.
func autoExportNextJsProject(cfg HomepageConfig, projectDir string, logger *slog.Logger) bool {
	if cfg.WorkspacePath == "" || projectDir == "" {
		return false
	}
	projectRoot := filepath.Join(cfg.WorkspacePath, projectDir)
	if !isNextJsProject(projectRoot) {
		return false
	}

	// Already has static export
	outDir := filepath.Join(projectRoot, "out")
	if s, err := os.Stat(outDir); err == nil && s.IsDir() {
		return true
	}

	// Patch Next.js config for static export
	if patched := ensureNextJsStaticExport(projectRoot, logger); patched {
		if logger != nil {
			logger.Info("[Homepage] auto-export: Patched Next.js config for static export", "project", projectDir)
		}
	}

	// Build the project inside the dev container
	buildResult := HomepageBuild(cfg, projectDir, logger)
	var br map[string]interface{}
	if json.Unmarshal([]byte(buildResult), &br) == nil {
		if s, _ := br["status"].(string); s == "ok" {
			// Check if out/ was produced
			if s, err := os.Stat(outDir); err == nil && s.IsDir() {
				if logger != nil {
					logger.Info("[Homepage] auto-export: Static export produced successfully", "project", projectDir)
				}
				return true
			}
		}
	}

	if logger != nil {
		logger.Warn("[Homepage] auto-export: Could not produce static export — use 'homepage dev' or 'homepage publish_local'", "project", projectDir)
	}
	return false
}

// findNextJsProjectWithoutExport scans the workspace for a single Next.js
// subdirectory that does NOT have an out/ directory. Used during auto-start
// to trigger automatic static export. Returns "" when zero or multiple
// candidates are found.
func findNextJsProjectWithoutExport(workspacePath string) string {
	if workspacePath == "" {
		return ""
	}
	entries, err := os.ReadDir(workspacePath)
	if err != nil {
		return ""
	}
	var candidates []string
	for _, entry := range entries {
		if !entry.IsDir() || strings.HasPrefix(entry.Name(), ".") {
			continue
		}
		subDir := filepath.Join(workspacePath, entry.Name())
		if isNextJsProject(subDir) {
			outDir := filepath.Join(subDir, "out")
			if _, err := os.Stat(outDir); err != nil {
				candidates = append(candidates, entry.Name())
			}
		}
	}
	if len(candidates) == 1 {
		return candidates[0]
	}
	return ""
}

func decorateHomepageBuildFailure(raw string, projectDir string) string {
	trimmed := strings.TrimSpace(extractOutput(raw))
	if trimmed == "" {
		return raw
	}

	lower := strings.ToLower(trimmed)
	switch {
	case strings.Contains(lower, `missing script: "build"`):
		return errJSON("Build failed because package.json in project_dir %q has no 'build' script. If this is a static HTML project, remove the unused package.json or deploy the project directory directly. Otherwise add a build script and retry. Original build output: %s", projectDir, truncateStr(trimmed, 500))
	case strings.Contains(lower, "enoent") && strings.Contains(lower, "package.json"):
		return errJSON("Build failed because package.json could not be found for project_dir %q. Verify that project_dir is relative to the homepage workspace and that the project files were created with homepage write_file, not filesystem. Original build output: %s", projectDir, truncateStr(trimmed, 500))
	default:
		return raw
	}
}

// HomepageDetectWorkspacePath inspects the running homepage dev container and
// returns the host path that is bind-mounted as the workspace (/workspace inside
// the container).  This lets the Config UI auto-fill the workspace_path field
// without the user having to look up the path manually.
func HomepageDetectWorkspacePath(cfg HomepageConfig, logger *slog.Logger) string {
	dockerCfg := DockerConfig{Context: cfg.Context, Host: cfg.DockerHost}
	if !checkDockerAvailable(cfg.DockerHost, cfg.Context) {
		if err := nativeHTTPContext(cfg.Context).Err(); err != nil {
			return errJSON("Homepage request canceled: %v", err)
		}
		return errJSON("Docker not available — cannot auto-detect workspace_path. Enter the absolute host workspace manually. %s", homepageWorkspacePathGuidance())
	}

	data, code, err := dockerRequest(dockerCfg, "GET", "/containers/"+homepageContainerName+"/json", "")
	if err != nil {
		return errJSON("Failed to inspect the homepage dev container: %v. If auto-detect keeps failing, enter workspace_path manually. %s", err, homepageWorkspacePathGuidance())
	}
	if code == 404 {
		return errJSON("Homepage dev container (%s) is not running. Start or initialize homepage first, or enter workspace_path manually. %s", homepageContainerName, homepageWorkspacePathGuidance())
	}
	if code != 200 {
		return errJSON("Unexpected Docker response (code %d) while inspecting the homepage container. %s", code, homepageWorkspacePathGuidance())
	}

	var inspect struct {
		Mounts []struct {
			Type        string `json:"Type"`
			Source      string `json:"Source"`
			Destination string `json:"Destination"`
		} `json:"Mounts"`
	}
	if err := json.Unmarshal(data, &inspect); err != nil {
		return errJSON("Failed to parse container inspect data: %v", err)
	}

	// The homepage container mounts the workspace at homepageWorkspaceMount ("/workspace").
	for _, m := range inspect.Mounts {
		if m.Type == "bind" && (m.Destination == homepageWorkspaceMount ||
			strings.HasSuffix(m.Destination, "/workspace")) {
			logger.Info("[Homepage] Auto-detected workspace path", "host_path", m.Source)
			return okJSON(
				"Workspace path auto-detected from the homepage container mount. In homepage tool calls, keep project_dir and path relative to the workspace.",
				"path", m.Source,
				"mount_path", homepageWorkspaceMount,
				"project_dir_example", "my-site",
			)
		}
	}

	return errJSON("No workspace bind-mount found in container '%s'. The container may not have been created by AuraGo, or the workspace mount is missing. %s", homepageContainerName, homepageWorkspacePathGuidance())
}

// HomepageOptimizeImages optimizes SVG files in the project using SVGO.
// Note: only SVG files are processed; PNG/JPEG optimization is not supported.
func HomepageOptimizeImages(cfg HomepageConfig, projectDir string, logger *slog.Logger) string {
	if projectDir == "" {
		projectDir = "."
	}
	if projectDir != "." {
		if err := sanitizeProjectDir(projectDir); err != nil {
			return errJSON("%v", err)
		}
	}
	logger.Info("[Homepage] OptimizeImages", "dir", projectDir)
	dockerCfg := DockerConfig{Context: cfg.Context, Host: cfg.DockerHost}
	cmd := fmt.Sprintf(`cd /workspace/%s && echo '{"svgs":' && svgo -f . -r --multipass -q 2>/dev/null && echo ',"summary":"SVG optimization complete"}'`, projectDir)
	return DockerExec(dockerCfg, homepageContainerName, cmd, "")
}

// HomepageDev starts the dev server in the container and registers a reverse
// proxy route in the Caddy web container so the app is accessible at
// http://<host>:<port>/<projectDir>/.  If the Caddy web container is running
// its config is reloaded automatically.
func HomepageDev(cfg HomepageConfig, projectDir string, port int, logger *slog.Logger) string {
	if projectDir == "" {
		projectDir = "."
	}
	if projectDir != "." {
		if err := sanitizeProjectDir(projectDir); err != nil {
			return errJSON("%v", err)
		}
	}
	if port == 0 {
		port = 3000
	}
	route := ProxyRoute{Path: "/" + projectDir, Port: port}
	if projectDir != "." {
		if err := validateHomepageProxyRoute(route); err != nil {
			return ErrorJSON(err.Error())
		}
	}
	logger.Info("[Homepage] Dev server start", "dir", projectDir, "port", port)
	dockerCfg := DockerConfig{Context: cfg.Context, Host: cfg.DockerHost}
	if err := homepageEnsureWorkspaceWritable(dockerCfg, logger); err != nil {
		return errJSON("Homepage dev container /workspace is not writable and automatic permission repair failed: %v", err)
	}
	if err := homepageEnsureProjectNodeArtifactsWritable(dockerCfg, projectDir, logger); err != nil {
		return errJSON("Homepage project %q has Node/Vite artifacts that are not writable and automatic permission repair failed: %v", projectDir, err)
	}

	ensureHomepageNetwork(dockerCfg, logger)
	connectContainerToNetwork(dockerCfg, homepageContainerName, logger)

	cmd := fmt.Sprintf("cd /workspace/%s && nohup npm run dev -- --port %d > /tmp/dev-server.log 2>&1 &", projectDir, port)
	startResult := DockerExec(dockerCfg, homepageContainerName, cmd, "")

	if cfg.WorkspacePath != "" && projectDir != "." {
		if err := RegisterProxyRoute(cfg.WorkspacePath, route); err != nil {
			logger.Warn("[Homepage] Failed to persist proxy route", "error", err)
		} else {
			logger.Info("[Homepage] Registered proxy route", "path", route.Path, "port", port)
		}

		webInspect, webCode, _ := dockerRequest(dockerCfg, "GET", "/containers/"+homepageWebContainer+"/json", "")
		if webCode == 200 {
			var web homepageWebContainerInfo
			dir, err := homepagePublicationDir(cfg.WorkspacePath)
			if err != nil || json.Unmarshal(webInspect, &web) != nil || web.Config.Labels[homepagePublicationLabel] != homepageDocumentHash([]byte(dir)) {
				logger.Warn("[Homepage] Publish explicitly to enable proxy reloads for this workspace")
				return startResult
			}
			routes, routeErr := homepageReadProxyRoutes(cfg.WorkspacePath)
			if routeErr != nil {
				logger.Warn("[Homepage] Failed to read proxy routes", "error", routeErr)
			} else if err := rewriteCaddyfileWithProxyRoutes(cfg, dockerCfg, routes, logger); err != nil {
				logger.Warn("[Homepage] Failed to update Caddy proxy routes", "error", err)
			}
		}
	}

	return startResult
}

// ─── Deployment via SFTP/SCP ──────────────────────────────────────────────

// HomepageDeploy uploads the build output to a remote server via SFTP.
func HomepageDeploy(cfg HomepageConfig, deployCfg HomepageDeployConfig, projectDir, buildDir string, logger *slog.Logger) string {
	if projectDir != "" && projectDir != "." {
		if err := sanitizeProjectDir(projectDir); err != nil {
			return errJSON("%v", err)
		}
	}
	if buildDir != "" && buildDir != "." {
		if err := sanitizeProjectDir(buildDir); err != nil {
			return errJSON("%v", err)
		}
	}
	if deployCfg.Host == "" || deployCfg.User == "" || deployCfg.Path == "" {
		return errJSON("Deploy requires host, user, and path to be configured")
	}
	if deployCfg.Port == 0 {
		deployCfg.Port = 22
	}

	// Determine authentication secret
	secret := []byte(deployCfg.Password)
	if deployCfg.Key != "" {
		secret = []byte(deployCfg.Key)
	}
	if len(secret) == 0 {
		return errJSON("Deploy requires either a password or SSH key in the vault (homepage_deploy_password or homepage_deploy_key)")
	}

	// First, build the project
	if buildDir == "" {
		logger.Info("[Homepage] Building before deploy")
		buildResult := HomepageBuild(cfg, projectDir, logger)
		var br map[string]interface{}
		if json.Unmarshal([]byte(buildResult), &br) == nil {
			if s, _ := br["status"].(string); s == "error" {
				return errJSON("Build failed before deploy for project_dir %q. Review the build output and project structure, then try a different approach instead of repeating the same deploy call. Details: %s", projectDir, decorateHomepageBuildFailure(buildResult, projectDir))
			}
		}
	}

	// Detect build output directory
	if buildDir == "" {
		buildDir = detectBuildDir(cfg, projectDir)
	}
	snapshot, _, snapshotErr := homepageStaticSnapshot(cfg, projectDir, buildDir, os.TempDir(), ".")
	if snapshotErr != nil {
		return errJSON("SFTP publication failed integrity checks: %v", snapshotErr)
	}
	defer snapshot.Close()
	if manifest, manifestErr := BuildHomepageArtifactManifest(cfg, 0, projectDir, 0, "", buildDir); manifestErr == nil {
		if writeErr := WriteHomepageArtifactManifest(cfg, manifest); writeErr != nil {
			logger.Warn("[Homepage] Failed to write deployment manifest", "project_dir", projectDir, "build_dir", buildDir, "error", writeErr)
		}
	} else {
		logger.Warn("[Homepage] Failed to build deployment manifest", "project_dir", projectDir, "build_dir", buildDir, "error", manifestErr)
	}

	// Get file list from build directory inside the container
	dockerCfg := DockerConfig{Context: cfg.Context, Host: cfg.DockerHost}
	hostBuildPath := snapshot.root

	// Walk the local build directory and upload via SFTP
	ctx, cancel := context.WithTimeout(nativeHTTPContext(cfg.Context), 5*time.Minute)
	defer cancel()

	logger.Info("[Homepage] Deploying", "host", deployCfg.Host, "remote_path", deployCfg.Path, "local_build", hostBuildPath)

	// Upload directory recursively using SFTP
	result := sftpUploadDir(ctx, deployCfg, hostBuildPath, deployCfg.Path, secret, logger)
	if result != "" {
		return result
	}

	// Also run any post-deploy command inside the container (optional clean step)
	_ = DockerExec(dockerCfg, homepageContainerName, "echo 'Deploy complete'", "")

	return okJSON("Deployment complete", "host", deployCfg.Host, "path", deployCfg.Path, "build_dir", buildDir)
}

// HomepageTestConnection tests the SFTP/SCP connection.
func HomepageTestConnection(deployCfg HomepageDeployConfig, logger *slog.Logger, contexts ...context.Context) string {
	if deployCfg.Host == "" || deployCfg.User == "" {
		return errJSON("host and user are required for connection test")
	}
	if deployCfg.Port == 0 {
		deployCfg.Port = 22
	}

	secret := []byte(deployCfg.Password)
	if deployCfg.Key != "" {
		secret = []byte(deployCfg.Key)
	}
	if len(secret) == 0 {
		return errJSON("No password or SSH key configured. Store credentials in the vault first.")
	}

	ctx, cancel := context.WithTimeout(nativeHTTPContext(contexts...), 15*time.Second)
	defer cancel()

	logger.Info("[Homepage] Testing connection", "host", deployCfg.Host, "port", deployCfg.Port, "user", deployCfg.User)

	// Test SSH connection by running a simple command
	output, err := remote.ExecuteRemoteCommand(ctx, deployCfg.Host, deployCfg.Port, deployCfg.User, secret, "echo ok && ls -la -- "+shellSingleQuote(deployCfg.Path)+" 2>&1 | head -5")
	if err != nil {
		return errJSON("Connection failed: %v", err)
	}

	return okJSON("Connection successful", "output", strings.TrimSpace(output))
}

func shellSingleQuote(value string) string {
	return "'" + strings.ReplaceAll(value, "'", `'"'"'`) + "'"
}

// ─── Caddy Web Server ─────────────────────────────────────────────────────

// HomepageWebServerStart starts the Caddy container serving the build output.
func HomepageWebServerStart(cfg HomepageConfig, projectDir, buildDir string, logger *slog.Logger) string {
	return homepageWebServerStart(cfg, projectDir, buildDir, "", logger)
}

// A Studio publication has a private input directory. Keep Caddy's identity,
// protected snapshots, rollback and restart state in the original workspace.
func homepageWebServerStart(cfg HomepageConfig, projectDir, buildDir, studioInput string, logger *slog.Logger) string {
	publicationDir, err := homepagePublicationDir(cfg.WorkspacePath)
	if err != nil {
		return ErrorJSON(err.Error())
	}
	var publishedPath, indexHash string
	if projectDir == "" && buildDir == "" {
		data, err := os.ReadFile(filepath.Join(publicationDir, webserverStateFile))
		var saved webserverState
		if err != nil && !os.IsNotExist(err) {
			return errJSON("Cannot read the last publication state: %v", err)
		}
		if err == nil {
			if err := json.Unmarshal(data, &saved); err != nil {
				return errJSON("Invalid publication state; publish the project explicitly: %v", err)
			}
		} else if _, legacyErr := os.Lstat(filepath.Join(cfg.WorkspacePath, webserverStateFile)); !os.IsNotExist(legacyErr) {
			return ErrorJSON("Legacy publication state requires an explicit publish from the project source")
		}
		projectDir, buildDir = saved.ProjectDir, saved.BuildDir
		if saved.SnapshotDir != "" {
			publishedPath, err = homepageSavedSnapshot(publicationDir, saved)
			if err != nil {
				return errJSON("Cannot restore the last published snapshot: %v", err)
			}
			indexHash = saved.IndexSHA256
		}
	}
	if projectDir != "" && projectDir != "." {
		if err := sanitizeProjectDir(projectDir); err != nil {
			return errJSON("%v", err)
		}
	}
	if buildDir != "" && buildDir != "." {
		if err := sanitizeProjectDir(buildDir); err != nil {
			return errJSON("%v", err)
		}
	}
	// If still no projectDir after state restoration, scan the workspace for
	// projects with servable static build outputs (out/, dist/, build/).
	if projectDir == "" && buildDir == "" && cfg.WorkspacePath != "" {
		if foundProject, foundBuild := findServableProject(cfg.WorkspacePath); foundProject != "" {
			if logger != nil {
				logger.Info("[Homepage] Auto-detected project with servable build output",
					"project_dir", foundProject, "build_dir", foundBuild)
			}
			projectDir = foundProject
			buildDir = foundBuild
		}
	}

	// If still nothing, look for a single Next.js project without static export
	// and attempt automatic export (best-effort — requires Docker/dev container).
	if projectDir == "" && buildDir == "" && cfg.WorkspacePath != "" {
		if nextProject := findNextJsProjectWithoutExport(cfg.WorkspacePath); nextProject != "" {
			if logger != nil {
				logger.Info("[Homepage] Found Next.js project without static export, attempting auto-export",
					"project_dir", nextProject)
			}
			if autoExportNextJsProject(cfg, nextProject, logger) {
				projectDir = nextProject
				buildDir = "out"
			} else if logger != nil {
				logger.Warn("[Homepage] Auto-export failed — use 'homepage publish_local' or 'homepage dev' to serve this project",
					"project", nextProject)
			}
		}
	}

	if buildDir == "" {
		canonical, err := NormalizeHomepageProjectIdentity(firstNonEmpty(projectDir, "."), true)
		if err != nil {
			return ErrorJSON(err.Error())
		}
		project, err := openHomepageBuildRoot(cfg, canonical, ".")
		if err != nil {
			return errJSON("Local publish source is unavailable: %v", err)
		}
		project.Close()
		buildDir = detectBuildDir(cfg, projectDir)
	}

	port := cfg.WebServerPort
	if port == 0 {
		port = 8080
	}

	// Check if Docker is available
	dockerCfg := DockerConfig{Context: cfg.Context, Host: cfg.DockerHost, WorkspaceDir: publicationDir}

	// The separate web server needs local copies of referenced generated assets.
	// Bundle them only after the source has been copied to the protected snapshot.
	var snapshot *hereNowPublishSnapshot
	if publishedPath == "" {
		if studioInput == "" {
			snapshot, indexHash, err = homepageLocalSnapshot(cfg, projectDir, buildDir)
		} else {
			source := HomepageConfig{WorkspacePath: studioInput}
			snapshot, indexHash, err = homepageStaticSnapshot(source, "site", ".", publicationDir, homepagePublicationsFolder)
		}
		if err != nil {
			return errJSON("Local publication failed integrity checks: %v. Homepage editors work in the dev workspace. Use homepage build/publish_local/webserver_start to serve a snapshot at /srv in %q instead of copying files to /var/www/html.", err, homepageWebContainer)
		}
		defer snapshot.Close()
		copyAssetsToBuildDir(snapshot.root, cfg.DataDir, logger)
		publishedPath = snapshot.root
	}
	hostBuildPath := publishedPath
	snapshotRelative, err := filepath.Rel(publicationDir, publishedPath)
	if err != nil {
		return errJSON("Cannot retain publication snapshot: %v", err)
	}
	snapshotRelative = filepath.ToSlash(snapshotRelative)

	if !checkDockerAvailable(cfg.DockerHost, cfg.Context) {
		if err := nativeHTTPContext(cfg.Context).Err(); err != nil {
			return errJSON("Homepage request canceled: %v", err)
		}
		// Check if local Python server is allowed (Danger Zone)
		if !cfg.AllowLocalServer {
			return errJSON("Docker not available and local Python server is disabled for security. " +
				"Please ensure Docker is running (systemctl start docker) or enable homepage.allow_local_server in config.yaml.")
		}

		logger.Info("[Homepage] Docker not available, using Python fallback for web server")

		// Check if already running
		if c, dialErr := net.DialTimeout("tcp", fmt.Sprintf("localhost:%d", port), time.Second); dialErr == nil {
			c.Close()
			return errJSON("Port %d is already in use; the existing Python server was preserved. Stop it explicitly before publishing a new snapshot.", port)
		}

		// Use Python HTTP server as fallback
		url, pid, err := startPythonServer(port, hostBuildPath, true)
		if err != nil {
			return errJSON("Failed to start web server (Docker not available, Python fallback failed): %v", err)
		}

		logger.Info("[Homepage] Web server started (Python fallback)", "url", url, "pid", pid)
		if snapshot != nil {
			snapshot.root = ""
		}
		if err := homepageVerifyLocalDocument(nativeHTTPContext(cfg.Context), port, indexHash); err != nil {
			data, _ := json.Marshal(map[string]interface{}{
				"status": "partial_success", "error": err.Error(), "url": url,
				"pid": pid, "mode": "python", "verified": false, "retry_safe": false,
				"expected_content_sha256": indexHash,
			})
			return string(data)
		}
		if saveErr := saveWebserverState(cfg.WorkspacePath, projectDir, buildDir, snapshotRelative, indexHash); saveErr != nil {
			return errJSON("Python server started but publication state could not be saved: %v", saveErr)
		}
		data, _ := json.Marshal(map[string]interface{}{
			"status": "ok", "message": "Web server started (Python fallback)",
			"verified": true, "content_sha256": indexHash, "url": url, "served_url": url,
			"port": strconv.Itoa(port), "pid": strconv.Itoa(pid), "mode": "python",
			"deploy_target": "python_fallback", "source_path": hostBuildPath,
			"project_dir": projectDir, "build_dir": buildDir,
			"note": "Limited functionality. Full features require Docker.",
		})
		return string(data)
	}

	// Docker is available - use Caddy
	// Pull image first so we never fail with "image not found" on first run.
	// Use a 5-minute context because first-time pulls can be slow.
	pullCtx, pullCancel := context.WithTimeout(nativeHTTPContext(cfg.Context), 5*time.Minute)
	defer pullCancel()
	if err := PullImageWait(pullCtx, dockerCfg, homepageWebImage, logger); err != nil {
		return errJSON("Failed to pull Caddy image: %v", err)
	}

	// Generate Caddyfile (with proxy routes if any)
	routes, routeErr := homepageReadProxyRoutes(cfg.WorkspacePath)
	if routeErr != nil {
		return errJSON("Cannot prepare publication proxy routes: %v", routeErr)
	}
	routes = filterProxyRoutesForStaticProject(routes, projectDir)
	caddyfile, err := buildCaddyfileWithProxies(cfg.WebServerDomain, port, routes)
	if err != nil {
		return ErrorJSON(err.Error())
	}

	// The private Caddyfile is bind-mounted into the Caddy
	// container, so it is written through a synced temporary copy in the same
	// directory instead of being replaced by a rename.
	caddyfilePath := filepath.Join(publicationDir, homepageCaddyfileName)
	previousCaddyfile, readErr := os.ReadFile(caddyfilePath)
	if readErr != nil && !os.IsNotExist(readErr) {
		return errJSON("Cannot preserve the previous Caddyfile: %v", readErr)
	}
	if err := writeHomepageBindMountedFile(caddyfilePath, []byte(caddyfile)); err != nil {
		return errJSON("Failed to write Caddyfile: %v", err)
	}
	previousContainer := ""
	restorePrevious := false
	created, committed := false, false
	defer func() {
		if committed {
			return
		}
		cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(nativeHTTPContext(cfg.Context)), 30*time.Second)
		defer cancel()
		cleanupCfg := dockerCfg
		cleanupCfg.Context = cleanupCtx
		if created {
			DockerContainerAction(cleanupCfg, homepageWebContainer, "stop", false)
			DockerContainerAction(cleanupCfg, homepageWebContainer, "remove", true)
		}
		if readErr == nil {
			if err := writeHomepageBindMountedFile(caddyfilePath, previousCaddyfile); err != nil {
				logger.Error("[Homepage] Could not restore previous Caddyfile", "error", err)
			}
		}
		if previousContainer != "" {
			_, code, err := dockerRequest(cleanupCfg, "POST", "/containers/"+previousContainer+"/rename?name="+homepageWebContainer, "")
			if err == nil && code == http.StatusNoContent {
				if restorePrevious {
					DockerContainerAction(cleanupCfg, homepageWebContainer, "start", false)
				}
			} else {
				logger.Error("[Homepage] Previous web container retained for recovery", "container", previousContainer, "code", code, "error", err)
			}
		}
	}()
	existing, existingCode, inspectErr := dockerRequest(dockerCfg, "GET", "/containers/"+homepageWebContainer+"/json", "")
	if inspectErr != nil || (existingCode != 200 && existingCode != 404) {
		return errJSON("Cannot inspect the existing web server: code=%d err=%v", existingCode, inspectErr)
	}
	if existingCode == 200 {
		var previous homepageWebContainerInfo
		if err := json.Unmarshal(existing, &previous); err != nil {
			return ErrorJSON("Cannot identify the existing Homepage web server")
		}
		restorePrevious = previous.protectedPublication()
		backupName := homepageWebContainer + "-previous-" + strconv.FormatInt(time.Now().UnixNano(), 10)
		_, code, err := dockerRequest(dockerCfg, "POST", "/containers/"+homepageWebContainer+"/rename?name="+backupName, "")
		if err != nil || code != http.StatusNoContent {
			return errJSON("Cannot preserve the existing web server: code=%d err=%v", code, err)
		}
		previousContainer = backupName
		_, code, err = dockerRequest(dockerCfg, "POST", "/containers/"+previousContainer+"/stop?t=10", "")
		if err != nil || (code != 204 && code != 304) {
			return errJSON("Cannot stop the preserved web server: code=%d err=%v", code, err)
		}
	}

	// Determine bind address: internal-only (127.0.0.1) or all interfaces (0.0.0.0).
	hostIP := "0.0.0.0"
	if cfg.WebServerInternalOnly {
		hostIP = "127.0.0.1"
	}

	// Create Caddy container
	labels := dockerutil.ManagedLabels(dockerutil.HomepageOwner, "homepage", "web", "")
	labels[homepagePublicationLabel] = homepageDocumentHash([]byte(publicationDir))
	payload := map[string]interface{}{
		"Image":  homepageWebImage,
		"Labels": labels,
		"ExposedPorts": map[string]interface{}{
			fmt.Sprintf("%d/tcp", port): map[string]interface{}{},
		},
		"HostConfig": map[string]interface{}{
			"Binds": []string{
				hostBuildPath + ":/srv:ro",
				caddyfilePath + ":/etc/caddy/Caddyfile:ro",
			},
			"PortBindings": map[string]interface{}{
				fmt.Sprintf("%d/tcp", port): []map[string]interface{}{
					{"HostIp": hostIP, "HostPort": fmt.Sprintf("%d", port)},
				},
			},
			"RestartPolicy": map[string]string{"Name": "unless-stopped"},
		},
	}
	if cfg.WebServerDomain != "" {
		// If domain is set, also bind 443
		payload["HostConfig"].(map[string]interface{})["PortBindings"].(map[string]interface{})["443/tcp"] = []map[string]interface{}{
			{"HostIp": hostIP, "HostPort": "443"},
		}
	}

	body, _ := json.Marshal(payload)
	createData, createCode, createErr := dockerRequest(dockerCfg, "POST", "/containers/create?name="+homepageWebContainer, string(body))
	if createErr != nil {
		return errJSON("Failed to create web server container %q on port %d using host Caddyfile %s mounted as /etc/caddy/Caddyfile: %v",
			homepageWebContainer, port, caddyfilePath, createErr)
	}
	if createCode != 201 {
		out, _ := json.Marshal(map[string]interface{}{
			"status":                "error",
			"http_code":             createCode,
			"message":               string(createData),
			"host_caddyfile_path":   caddyfilePath,
			"container_config_path": "/etc/caddy/Caddyfile",
			"webserver_container":   homepageWebContainer,
			"port":                  port,
		})
		return string(out)
	}
	created = true

	_, startCode, startErr := dockerRequest(dockerCfg, "POST", "/containers/"+homepageWebContainer+"/start", "")
	if startErr != nil || (startCode != 204 && startCode != 304) {
		return errJSON("Failed to start web server container %q on port %d using host Caddyfile %s mounted as /etc/caddy/Caddyfile: code=%d err=%v",
			homepageWebContainer, port, caddyfilePath, startCode, startErr)
	}

	ensureHomepageNetwork(dockerCfg, logger)
	connectContainerToNetwork(dockerCfg, homepageWebContainer, logger)

	// Health-check: wait for Caddy to be ready using a plain TCP dial.
	// We avoid the SSRF-protected HTTP client here because localhost/127.0.0.1 is
	// intentionally blocked by SSRF protection — the container binds to the host
	// loopback, which is only reachable from the server process itself.
	healthAddr := fmt.Sprintf("127.0.0.1:%d", port)
	healthOK := false
	for i := 0; i < 20; i++ {
		if err := nativeHTTPContext(cfg.Context).Err(); err != nil {
			return errJSON("Homepage request canceled: %v", err)
		}
		conn, err := net.DialTimeout("tcp", healthAddr, 500*time.Millisecond)
		if err == nil {
			conn.Close()
			healthOK = true
			break
		}
		time.Sleep(500 * time.Millisecond)
	}
	if !healthOK {
		return errJSON("Web server readiness timed out; previous publication is being restored")
	}
	if cfg.WebServerDomain == "" {
		if err := homepageVerifyLocalDocument(nativeHTTPContext(cfg.Context), port, indexHash); err != nil {
			return errJSON("%v; previous publication is being restored", err)
		}
	} else if verify := homepageVerifyDeploymentExpected("https://"+cfg.WebServerDomain, indexHash, cfg.Context); verify.Status != "ok" {
		return errJSON("Local publication verification failed: %s; previous publication is being restored", verify.Message)
	}

	logger.Info("[Homepage] Web server started", "port", port, "domain", cfg.WebServerDomain)
	url := fmt.Sprintf("http://localhost:%d", port)
	if cfg.WebServerDomain != "" {
		url = "https://" + cfg.WebServerDomain
	}
	lanIP := getLocalLANIP()
	args := []string{
		"url", url,
		"served_url", url,
		"port", fmt.Sprintf("%d", port),
		"mode", "docker",
		"deploy_target", "caddy_web_root",
		"container_name", homepageWebContainer,
		"webserver_container", homepageWebContainer,
		"document_root", "/srv",
		"config_path", "/etc/caddy/Caddyfile",
		"container_config_path", "/etc/caddy/Caddyfile",
		"host_caddyfile_path", caddyfilePath,
		"source_path", hostBuildPath,
		"project_dir", projectDir,
		"build_dir", buildDir,
		"content_sha256", indexHash,
	}
	if lanIP != "" && !cfg.WebServerInternalOnly {
		args = append(args, "lan_url", fmt.Sprintf("http://%s:%d", lanIP, port))
	}
	if saveErr := saveWebserverState(cfg.WorkspacePath, projectDir, buildDir, snapshotRelative, indexHash); saveErr != nil {
		return errJSON("Cannot persist publication state: %v; previous publication is being restored", saveErr)
	}
	committed = true
	if snapshot != nil {
		snapshot.root = ""
	}
	if previousContainer != "" {
		DockerContainerAction(dockerCfg, previousContainer, "remove", true)
	}
	if _, err := homepageMutateProxyRoutes(cfg.WorkspacePath, func(routes []ProxyRoute) []ProxyRoute { return filterProxyRoutesForStaticProject(routes, projectDir) }); err != nil {
		logger.Warn("[Homepage] Could not persist published proxy routes", "error", err)
	}
	result := parseToolJSON(okJSON("Web server started", args...))
	result["verified"], result["verified_url"], result["expected_content_sha256"] = true, url, indexHash
	out, _ := json.Marshal(result)
	return string(out)
}

// HomepageWebServerStop stops the Caddy container.
func HomepageWebServerStop(cfg HomepageConfig, logger *slog.Logger) string {
	dockerCfg := DockerConfig{Context: cfg.Context, Host: cfg.DockerHost}
	logger.Info("[Homepage] Stopping web server")
	DockerContainerAction(dockerCfg, homepageWebContainer, "stop", false)
	return DockerContainerAction(dockerCfg, homepageWebContainer, "remove", true)
}

func homepageNetlifyStaticFallbackCandidate(cfg HomepageConfig, projectDir string, logger *slog.Logger) (string, homepageDeployCandidate, bool) {
	projectDir = strings.TrimSpace(projectDir)
	if projectDir == "" {
		projectDir = "."
	}
	originalHasPackage := fileExists(filepath.Join(cfg.WorkspacePath, filepath.FromSlash(projectDir), "package.json"))
	if candidate, err := homepageDetectDeployCandidate(cfg, projectDir, "", "static"); err == nil {
		if candidate.BuildDir != "." || !originalHasPackage {
			return projectDir, candidate, true
		}
		if logger != nil {
			logger.Warn("[Homepage] Netlify: static fallback skipped project root for package project",
				"project_dir", projectDir,
				"reason", "root index.html may be an app shell, not deploy output")
		}
	}
	if projectDir == "." {
		return "", homepageDeployCandidate{}, false
	}
	clean := filepath.ToSlash(filepath.Clean(projectDir))
	parent := filepath.ToSlash(filepath.Dir(clean))
	base := filepath.Base(clean)
	staticNames := []string{
		base + "-static",
		base + "_static",
		base + "-html",
		base + "-site",
	}
	for _, name := range staticNames {
		candidateDir := name
		if parent != "." {
			candidateDir = filepath.ToSlash(filepath.Join(parent, name))
		}
		info, err := homepageResolveProject(cfg, candidateDir)
		if err != nil || info.HasPackageJSON {
			continue
		}
		candidate, err := homepageDetectDeployCandidate(cfg, candidateDir, ".", "static")
		if err == nil {
			return candidateDir, candidate, true
		}
	}
	return "", homepageDeployCandidate{}, false
}

// HomepageWebServerStatus returns the status of the Caddy web server.
func HomepageWebServerStatus(cfg HomepageConfig, logger *slog.Logger) string {
	if !checkDockerAvailable(cfg.DockerHost, cfg.Context) {
		if err := nativeHTTPContext(cfg.Context).Err(); err != nil {
			return errJSON("Homepage request canceled: %v", err)
		}
		// Check Python server via TCP probe
		port := cfg.WebServerPort
		if port <= 0 {
			port = 8080
		}
		conn, err := net.DialTimeout("tcp", fmt.Sprintf("localhost:%d", port), 2*time.Second)
		if err == nil {
			conn.Close()
			out, _ := json.Marshal(map[string]interface{}{
				"success": true,
				"running": true,
				"mode":    "python",
				"url":     fmt.Sprintf("http://localhost:%d", port),
			})
			return string(out)
		}
		return `{"success":true,"running":false,"mode":"python","exists":false}`
	}
	dockerCfg := DockerConfig{Context: cfg.Context, Host: cfg.DockerHost}
	return containerStatus(dockerCfg, homepageWebContainer)
}

func waitHomepageRootHTTP(port int, timeout time.Duration, contexts ...context.Context) (int, error) {
	if port <= 0 {
		return 0, fmt.Errorf("invalid port %d", port)
	}
	deadline := time.Now().Add(timeout)
	client := &http.Client{Timeout: 750 * time.Millisecond}
	url := fmt.Sprintf("http://127.0.0.1:%d/", port)
	var lastErr error
	for {
		resp, err := getToolHTTP(nativeHTTPContext(contexts...), client, url)
		if err == nil {
			defer resp.Body.Close()
			return resp.StatusCode, nil
		}
		lastErr = err
		if time.Now().After(deadline) {
			break
		}
		if err := waitToolHTTP(nativeHTTPContext(contexts...), 250*time.Millisecond); err != nil {
			return 0, err
		}
	}
	return 0, lastErr
}

// getLocalLANIP returns the first non-loopback IPv4 address of the host,
// or empty string if none found.
func getLocalLANIP() string {
	addrs, err := net.InterfaceAddrs()
	if err != nil {
		return ""
	}
	for _, addr := range addrs {
		if ipNet, ok := addr.(*net.IPNet); ok && !ipNet.IP.IsLoopback() && ipNet.IP.To4() != nil {
			return ipNet.IP.String()
		}
	}
	return ""
}

// extractTrycloudflareURL scans plain text for a trycloudflare.com URL and returns
// the first match, or empty string if none found.
func extractTrycloudflareURL(text string) string {
	for _, line := range strings.Split(strings.TrimSpace(text), "\n") {
		line = strings.TrimSpace(line)
		if strings.Contains(line, "trycloudflare.com") {
			// Extract just the URL portion — the line may contain surrounding text.
			for _, word := range strings.Fields(line) {
				if strings.HasPrefix(word, "https://") && strings.Contains(word, "trycloudflare.com") {
					return strings.TrimRight(word, ".,;\"')")
				}
			}
			// Fallback: return the whole trimmed line.
			return line
		}
	}
	return ""
}

// HomepageTunnel rejects the legacy arbitrary-port entry point. All callers must
// use CloudflareTunnelQuickTunnel with a registered Homepage project.
func HomepageTunnel(cfg HomepageConfig, port int, logger *slog.Logger) string {
	return errJSON("Select a registered project_dir through the managed Cloudflare quick publication flow; arbitrary ports are disabled")
}

// HomepageDeployNetlify builds the project (if a build script exists) and deploys it to
// Netlify by creating an in-memory ZIP of the build/project directory and calling the
// Netlify Deploy API. The caller supplies a fully-resolved NetlifyConfig.
func HomepagePublishToLocal(cfg HomepageConfig, projectDir string, logger *slog.Logger) string {
	// For Next.js projects ensure the config has output:'export' before building.
	// Without it, `next build` produces a .next/ server bundle that Caddy cannot serve.
	// This mirrors the same logic used by HomepageDeployNetlify.
	if cfg.WorkspacePath != "" {
		projectRoot := filepath.Join(cfg.WorkspacePath, projectDir)
		if isNextJsProject(projectRoot) {
			if patched := ensureNextJsStaticExport(projectRoot, logger); patched {
				logger.Info("[Homepage] publish_local: Next.js config patched for static export")
			}
			// Warn if a stale root index.html exists alongside a Next.js project —
			// Caddy would serve it instead of the proper build output if buildDir ends up as ".".
			rootIndex := filepath.Join(projectRoot, "index.html")
			if _, err := os.Stat(rootIndex); err == nil {
				logger.Warn("[Homepage] publish_local: stale index.html found in project root alongside Next.js project — it will be shadowed by the static export", "path", rootIndex)
			}
		}
	}

	// Try build; ignore failure for plain-HTML projects that have no build script.
	buildResult := HomepageBuild(cfg, projectDir, logger)
	var br map[string]interface{}
	buildSucceeded := false
	if json.Unmarshal([]byte(buildResult), &br) == nil {
		if s, _ := br["status"].(string); s == "ok" {
			buildSucceeded = true
		} else {
			logger.Info("[Homepage] Build failed or not applicable, serving project root directly", "result", buildResult)
		}
	}

	var buildDir string
	if buildSucceeded {
		// Build produced an output directory — auto-detect it.
		buildDir = detectBuildDir(cfg, projectDir)

		// If we still ended up with .next/ (Next.js server build, output:'export' patch
		// may not have taken effect yet), patch and rebuild once more.
		if buildDir == ".next" && cfg.WorkspacePath != "" {
			projectRoot := filepath.Join(cfg.WorkspacePath, projectDir)
			logger.Info("[Homepage] publish_local: .next server build detected — patching Next.js config and rebuilding")
			ensureNextJsStaticExport(projectRoot, logger)
			rebuildResult := HomepageBuild(cfg, projectDir, logger)
			var rb map[string]interface{}
			if json.Unmarshal([]byte(rebuildResult), &rb) == nil {
				if s, _ := rb["status"].(string); s == "ok" {
					buildDir = detectBuildDir(cfg, projectDir)
				}
			}
			// If still .next after second build, fall back to project root so the
			// agent gets a visible error from Caddy rather than a silent wrong serve.
			if buildDir == ".next" {
				logger.Warn("[Homepage] publish_local: still .next after rebuild — falling back to project root")
				buildDir = "."
			}
		}
	} else {
		// A plain-HTML project publishes a separate snapshot of the project root.
		// Skipping detectBuildDir avoids accidentally serving a stale sub-directory
		// (e.g. an old dist/ created by a previous manual copy).
		buildDir = "."

		// Detect framework projects that need a dev server instead of static serving.
		// If this is a React/Next.js/Vite project without a build script, warn the agent.
		if cfg.WorkspacePath != "" {
			projectRoot := filepath.Join(cfg.WorkspacePath, projectDir)
			// Any project with a package.json but no build script is likely a framework
			// project that cannot be served as raw source (TSX/JSX files won't run in a browser).
			pkgJSON := filepath.Join(projectRoot, "package.json")
			if _, err := os.Stat(pkgJSON); err == nil {
				logger.Warn("[Homepage] publish_local: Node.js project has no 'build' script — source files served as-is; for React/Next.js/Vite projects use the 'dev' operation to run the dev server instead",
					"project_dir", projectDir)
			}
		}
	}

	// Start/restart web server with detected (or project root) directory
	return HomepageWebServerStart(cfg, projectDir, buildDir, logger)
}

// ─── Internal Helpers ─────────────────────────────────────────────────────

var generatedImageRefRegex = regexp.MustCompile(`/files/generated_images/([^"' ><\\]+)`)
var legacyRootGeneratedImageRefRegex = regexp.MustCompile(`(?:^|[^A-Za-z0-9_./-])/(img_[A-Za-z0-9_-]+\.(?i:jpe?g|png|webp|gif))`)
var generatedImageAssetRefRegex = regexp.MustCompile(`/assets/(img_[A-Za-z0-9_-]+\.(?i:jpe?g|png|webp|gif|avif))`)
var generatedHomepageImageName = regexp.MustCompile(`^img_[A-Za-z0-9_-]+\.(?i:jpe?g|png|webp|gif|avif)$`)
var generatedVideoRefRegex = regexp.MustCompile(`/files/generated_videos/([^"' ><\\]+)`)
var audioFileRefRegex = regexp.MustCompile(`/files/audio/([^"' ><\\]+)`)
var documentFileRefRegex = regexp.MustCompile(`/files/documents/([^"' ><\\]+)`)

type assetRef struct {
	subdir       string
	name         string
	targetPrefix string
}

// copyAssetsToBuildDir scans HTML/CSS/JS files in the build directory for
// generated AuraGo file references and copies the actual files from the AuraGo
// data directory into the build directory so the Caddy/Python web server can
// serve them as static assets.
func copyAssetsToBuildDir(buildPath, dataDir string, logger *slog.Logger) {
	if dataDir == "" {
		return
	}
	root, err := os.OpenRoot(buildPath)
	if err != nil {
		logger.Warn("[Homepage] Could not open publication for asset bundling", "error", err)
		return
	}
	defer root.Close()
	copyHomepageBuildAssets(root, dataDir, logger)
}

func homepageBuildAssetRefs(build *os.Root) map[assetRef]struct{} {
	refs := make(map[assetRef]struct{})
	regexes := []struct {
		re           *regexp.Regexp
		subdir       string
		targetPrefix string
	}{
		{generatedImageRefRegex, "generated_images", "files/generated_images"},
		{generatedImageAssetRefRegex, "generated_images", "assets"},
		{generatedVideoRefRegex, "generated_videos", "files/generated_videos"},
		{audioFileRefRegex, "audio", "files/audio"},
		{documentFileRefRegex, "documents", "files/documents"},
	}

	_ = fs.WalkDir(build.FS(), ".", func(path string, entry fs.DirEntry, err error) error {
		if entry != nil && entry.IsDir() && (entry.Name() == "node_modules" || entry.Name() == ".git") {
			return fs.SkipDir
		}
		if err != nil || !entry.Type().IsRegular() {
			return nil
		}
		lowerName := strings.ToLower(entry.Name())
		if !strings.HasSuffix(lowerName, ".html") && !strings.HasSuffix(lowerName, ".htm") &&
			!strings.HasSuffix(lowerName, ".css") && !strings.HasSuffix(lowerName, ".js") {
			return nil
		}
		data, readErr := build.ReadFile(filepath.FromSlash(path))
		if readErr != nil {
			return nil
		}
		for _, r := range regexes {
			for _, m := range r.re.FindAllSubmatch(data, -1) {
				if len(m) > 1 {
					refs[assetRef{subdir: r.subdir, name: string(m[1]), targetPrefix: r.targetPrefix}] = struct{}{}
				}
			}
		}
		return nil
	})
	return refs
}

// A plain site's build root is also its editable source. Fill missing image
// references only and never replace a file the user has already put there.
func bundlePlainHomepageImages(cfg HomepageConfig, projectDir string) error {
	if strings.TrimSpace(cfg.DataDir) == "" {
		return nil
	}
	build, err := openHomepageBuildRoot(cfg, projectDir, ".")
	if err != nil {
		return err
	}
	defer build.Close()
	for ref := range homepageBuildAssetRefs(build) {
		if ref.subdir != "generated_images" || !generatedHomepageImageName.MatchString(ref.name) {
			continue
		}
		dst := filepath.Join(ref.targetPrefix, ref.name)
		if info, err := build.Lstat(dst); err == nil && info.Mode().IsRegular() {
			continue
		} else if !os.IsNotExist(err) {
			return fmt.Errorf("invalid project image %q", dst)
		}
		img, err := readGeneratedHomepageImage(cfg.DataDir, ref.name)
		if err != nil {
			return fmt.Errorf("cannot bundle image %q: %w", ref.name, err)
		}
		// Link publishes the completed temporary file only if dst is still absent.
		temp := filepath.Join(ref.targetPrefix, ".aurago_image_"+rand.Text())
		if err := writeRootFromReaderAtomic(build, temp, bytes.NewReader(img), 0o644, false); err != nil {
			return err
		}
		err = build.Link(temp, dst)
		removeErr := build.Remove(temp)
		if err != nil {
			return fmt.Errorf("cannot add project image %q: %w", dst, err)
		}
		if removeErr != nil {
			return removeErr
		}
	}
	return nil
}

func readGeneratedHomepageImage(dataDir, name string) ([]byte, error) {
	data, err := os.OpenRoot(dataDir)
	if err != nil {
		return nil, err
	}
	defer data.Close()
	if info, err := data.Lstat("generated_images"); err != nil || !info.IsDir() {
		return nil, fmt.Errorf("missing generated images directory")
	}
	images, err := data.OpenRoot("generated_images")
	if err != nil {
		return nil, err
	}
	defer images.Close()
	return readGeneratedFile(images, name)
}

func copyHomepageBuildAssets(build *os.Root, dataDir string, logger *slog.Logger) {
	refs := homepageBuildAssetRefs(build)
	if len(refs) == 0 {
		return
	}
	data, err := os.OpenRoot(dataDir)
	if err != nil {
		logger.Warn("[Homepage] Could not open generated assets", "error", err)
		return
	}
	defer data.Close()

	copied := 0
	for ref := range refs {
		name := filepath.Base(ref.name)
		srcData, readErr := data.ReadFile(filepath.Join(ref.subdir, name))
		if readErr != nil {
			logger.Warn("[Homepage] Could not copy asset for local serving", "subdir", ref.subdir, "file", ref.name, "error", readErr)
			continue
		}
		dstPath := filepath.Join(filepath.FromSlash(ref.targetPrefix), name)
		if writeErr := writeRootFromReaderAtomic(build, dstPath, bytes.NewReader(srcData), 0644, false); writeErr != nil {
			logger.Warn("[Homepage] Could not write asset to build dir", "file", ref.name, "error", writeErr)
			continue
		}
		copied++
	}
	if copied > 0 {
		logger.Info("[Homepage] Copied referenced assets to build directory for local serving", "count", copied)
	}
}

// homepageBuildRefused is set when the Docker endpoint refused the Homepage
// image build with HTTP 403 (a socket proxy with BUILD=0, or an authorization
// plugin). HomepageStatus reports it until the image exists.
var homepageBuildRefused atomic.Bool

const homepageBuildForbiddenMessage = "Docker refused to build the Homepage dev image " + homepageImageName + " (HTTP 403). " +
	"The default Docker socket proxy in docker-compose.yml blocks image builds (BUILD=0). " +
	"Build the image once on the Docker host: " + homepageHostBuildCommand + " " +
	"(native installs: run the AuraGo binary with --print-homepage-dockerfile instead of docker exec). " +
	"Or set BUILD=1 for the docker-proxy service and run: docker compose up -d docker-proxy. " +
	"Then run homepage init again. Do not run homepage rebuild: it deletes the image before it builds."

func homepageBuildForbiddenResult() string {
	out, _ := json.Marshal(map[string]string{
		"status":        "error",
		"code":          "homepage_image_build_forbidden",
		"message":       homepageBuildForbiddenMessage,
		"build_command": homepageHostBuildCommand,
	})
	return string(out)
}

func homepageBuildImage(dockerCfg DockerConfig) string {
	if err := requireDockerMutationPermission(); err != nil {
		return errJSON("%v", err)
	}
	// Build the image via the Docker Engine HTTP API.
	// POST /build with a tar archive containing the Dockerfile — no docker CLI needed.
	var buf bytes.Buffer
	tw := tar.NewWriter(&buf)
	contents := []byte(homepageDockerfile)
	if err := tw.WriteHeader(&tar.Header{
		Name: "Dockerfile",
		Mode: 0644,
		Size: int64(len(contents)),
	}); err != nil {
		return errJSON("Failed to write tar header: %v", err)
	}
	if _, err := tw.Write(contents); err != nil {
		return errJSON("Failed to write Dockerfile to tar: %v", err)
	}
	_ = tw.Close()

	client := getDockerClient(dockerCfg)
	reqURL := "http://localhost/v1.45/build?t=" + homepageImageName
	req, err := http.NewRequestWithContext(
		nativeHTTPContext(dockerCfg.Context), http.MethodPost, reqURL, &buf)
	if err != nil {
		return errJSON("Failed to create build request: %v", err)
	}
	req.Header.Set("Content-Type", "application/x-tar")

	// Build can take several minutes (pulling base image + npm install)
	buildClient := &http.Client{Transport: client.Transport, Timeout: 15 * time.Minute}
	resp, err := buildClient.Do(req)
	if err != nil {
		return errJSON("Image build request failed: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusForbidden {
		homepageBuildRefused.Store(true)
		return homepageBuildForbiddenResult()
	}

	// Docker streams JSON progress lines; drain and check final line for errors.
	var lastLine string
	scanner := bufio.NewScanner(resp.Body)
	for scanner.Scan() {
		if line := strings.TrimSpace(scanner.Text()); line != "" {
			lastLine = line
		}
	}

	var streamErr struct {
		Error string `json:"error"`
	}
	if json.Unmarshal([]byte(lastLine), &streamErr) == nil && streamErr.Error != "" {
		return errJSON("Image build error: %s", streamErr.Error)
	}
	if resp.StatusCode != http.StatusOK {
		return errJSON("Image build failed with status %d", resp.StatusCode)
	}

	homepageBuildRefused.Store(false)
	res, _ := json.Marshal(map[string]interface{}{"status": "ok", "output": "Image built successfully"})
	return string(res)
}

func containerStatus(dockerCfg DockerConfig, name string) string {
	data, code, err := dockerRequest(dockerCfg, "GET", "/containers/"+name+"/json", "")
	if err != nil {
		return errJSON("Failed to inspect homepage container: %v", err)
	}
	if code == http.StatusNotFound {
		return `{"success":true,"running":false,"exists":false}`
	}
	if code != http.StatusOK {
		return errJSON("Homepage container inspection returned HTTP %d", code)
	}
	var info struct {
		State struct {
			Running *bool
			Status  string
		}
	}
	if json.Unmarshal(data, &info) != nil || info.State.Running == nil {
		return errJSON("Invalid homepage container state")
	}
	result := map[string]interface{}{
		"success": true,
		"exists":  true,
		"running": *info.State.Running,
		"status":  info.State.Status,
	}
	out, _ := json.Marshal(result)
	return string(out)
}

// looksLikeUUID returns true if s matches the standard 8-4-4-4-12 UUID format.
// Used to distinguish Netlify site UUIDs from human-readable site names.
func looksLikeUUID(s string) bool {
	if len(s) != 36 {
		return false
	}
	for i, c := range s {
		switch i {
		case 8, 13, 18, 23:
			if c != '-' {
				return false
			}
		default:
			if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
				return false
			}
		}
	}
	return true
}

func detectBuildDir(cfg HomepageConfig, projectDir string) string {
	candidate, err := homepageDetectDeployCandidate(cfg, projectDir, "", "")
	if err != nil {
		return "."
	}
	return candidate.BuildDir
}

func homepageCaddyfile(domain string, port int) string {
	if domain != "" {
		return fmt.Sprintf(`%s {
    root * /srv
    file_server
    encode gzip
    try_files {path} /index.html
}
`, domain)
	}
	return fmt.Sprintf(`:%d {
    root * /srv
    file_server
    encode gzip
    try_files {path} /index.html
}
`, port)
}

func okJSON(message string, kvPairs ...string) string {
	result := map[string]interface{}{
		"status":  "ok",
		"message": message,
	}
	for i := 0; i+1 < len(kvPairs); i += 2 {
		result[kvPairs[i]] = kvPairs[i+1]
	}
	out, _ := json.Marshal(result)
	return string(out)
}

// sftpUploadDir recursively uploads a local directory to a remote path via SFTP.
func sftpUploadDir(ctx context.Context, deployCfg HomepageDeployConfig, localDir, remoteDir string, secret []byte, logger *slog.Logger) string {
	// Check context before starting
	if ctx.Err() != nil {
		return errJSON("Upload cancelled before start: %v", ctx.Err())
	}

	client, err := remote.DialSSH(ctx, deployCfg.Host, deployCfg.Port, deployCfg.User, secret)
	if err != nil {
		return errJSON("SSH connection failed: %v", err)
	}
	defer client.Close()
	stop := context.AfterFunc(ctx, func() { _ = client.Close() })
	defer stop()

	sftpClient, err := sftp.NewClient(client)
	if err != nil {
		return errJSON("SFTP client failed: %v", err)
	}
	defer sftpClient.Close()

	uploaded, err := uploadHomepageSFTP(ctx, sftpClient, localDir, remoteDir)
	if err != nil {
		return errJSON("Upload failed after %d files: %v", uploaded, err)
	}

	logger.Info("[Homepage] Deploy complete", "files", uploaded, "host", deployCfg.Host)
	return "" // success — caller handles the ok response
}

// isNextJsProject returns true if the directory contains a Next.js config file.
func isNextJsProject(projectRoot string) bool {
	for _, name := range []string{"next.config.js", "next.config.ts", "next.config.mjs", "next.config.cjs"} {
		if _, err := os.Stat(filepath.Join(projectRoot, name)); err == nil {
			return true
		}
	}
	return false
}

// ensureNextJsStaticExport ensures the Next.js project config has output: 'export' so that
// `next build` produces a static site in the `out/` directory (required for Netlify and other
// static hosts). Returns true if the config was created or modified (a rebuild is needed).
func ensureNextJsStaticExport(projectRoot string, logger *slog.Logger) bool {
	// Check each known config filename
	configNames := []string{"next.config.js", "next.config.ts", "next.config.mjs", "next.config.cjs"}
	var configPath string
	for _, name := range configNames {
		p := filepath.Join(projectRoot, name)
		if _, err := os.Stat(p); err == nil {
			configPath = p
			break
		}
	}

	if configPath != "" {
		data, err := os.ReadFile(configPath)
		if err != nil {
			logger.Warn("[Homepage] Could not read Next.js config", "path", configPath, "error", err)
		} else {
			content := string(data)
			// Already has an output setting — don't touch it.
			if strings.Contains(content, "output") {
				return false
			}
			// Try to inject output: 'export' into the existing config object.
			if patched := nextJsInjectOutputExport(content); patched != "" {
				if werr := fileutil.WriteFileContext(context.Background(), configPath, []byte(patched), 0644); werr == nil {
					logger.Info("[Homepage] Injected output: 'export' into Next.js config", "file", configPath)
					return true
				}
			}
		}
		// Fallback: overwrite with a minimal config that preserves the filename.
	}

	// No config found, or injection failed — write a minimal next.config.js.
	if configPath == "" {
		configPath = filepath.Join(projectRoot, "next.config.js")
	}
	minimal := "/** @type {import('next').NextConfig} */\nconst nextConfig = {\n  output: 'export',\n};\n\nmodule.exports = nextConfig;\n"
	if strings.HasSuffix(configPath, ".ts") {
		minimal = "import type { NextConfig } from 'next';\n\nconst nextConfig: NextConfig = {\n  output: 'export',\n};\n\nexport default nextConfig;\n"
	} else if strings.HasSuffix(configPath, ".mjs") {
		minimal = "/** @type {import('next').NextConfig} */\nconst nextConfig = {\n  output: 'export',\n};\n\nexport default nextConfig;\n"
	}
	if werr := fileutil.WriteFileContext(context.Background(), configPath, []byte(minimal), 0644); werr == nil {
		logger.Info("[Homepage] Wrote minimal Next.js config with output: 'export'", "file", configPath)
		return true
	}
	logger.Warn("[Homepage] Could not write Next.js config", "file", configPath)
	return false
}

// nextJsInjectOutputExport tries to inject `output: 'export',` into a Next.js config string
// by finding the opening brace of the config object. Returns the patched string, or "" on failure.
func nextJsInjectOutputExport(content string) string {
	// Patterns that precede the config object opening brace:
	patterns := []string{
		"nextConfig = {",
		"nextConfig: NextConfig = {",
		"module.exports = {",
		"export default {",
		"const config = {",
	}
	for _, p := range patterns {
		if idx := strings.Index(content, p); idx != -1 {
			insertAt := idx + len(p)
			return content[:insertAt] + "\n  output: 'export'," + content[insertAt:]
		}
	}
	return ""
}
