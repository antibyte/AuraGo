package ui

import (
	"regexp"
	"strings"
	"testing"
)

// The loader, the shell routing, the window sizing and the generated main bundle know the Docker Manager app, and its
// twenty-four modules load in the order they depend on each other, after the two xterm files the terminal panel needs (no WebGL
// renderer). Behaviour is covered by scripts/test-docker-manager-ui.mjs and TestDesktopDockerManagerBrowser.
func TestDockerManagerWiring(t *testing.T) {
	t.Parallel()

	loader := readDesktopAssetText(t, "js/desktop/core/module-loader.js")
	entry := regexp.MustCompile(`'docker-manager': \{ styles: appStyles\(([^)]*)\), scripts: \[([^\]]*)\] \}`).FindStringSubmatch(loader)
	if entry == nil {
		t.Fatal("module-loader.js must register the docker-manager assets")
	}
	var scripts []string
	for _, match := range regexp.MustCompile(`'/js/desktop/apps/([a-z-]+\.js)'`).FindAllStringSubmatch(entry[2], -1) {
		scripts = append(scripts, match[1])
	}
	want := []string{
		"docker-manager-model.js", "docker-manager-stack-model.js", "docker-manager-groups.js", "docker-manager-charts.js", "docker-manager-insight.js", "docker-manager-topology.js",
		"docker-manager-store.js", "docker-manager-live.js", "docker-manager-views.js", "docker-manager-stacks.js", "docker-manager-editor.js", "docker-manager-ops.js", "docker-manager-logs.js",
		"docker-manager-terminal.js", "docker-manager-panes.js", "docker-manager-palette.js", "docker-manager-dialogs.js", "docker-manager-newstack.js", "docker-manager-overview.js",
		"docker-manager-containers.js", "docker-manager-map.js", "docker-manager-resources.js", "docker-manager-shell.js", "docker-manager.js",
	}
	if strings.Join(scripts, ",") != strings.Join(want, ",") {
		t.Fatalf("docker-manager scripts = %v, want %v", scripts, want)
	}
	// The base stylesheet comes first, then one stylesheet per cockpit part.
	var styles []string
	for _, match := range regexp.MustCompile(`'/css/([a-z-]+\.css)'`).FindAllStringSubmatch(entry[1], -1) {
		styles = append(styles, match[1])
	}
	wantStyles := []string{"xterm.css", "desktop-app-docker-manager.css", "desktop-app-docker-manager-overview.css", "desktop-app-docker-manager-containers.css", "desktop-app-docker-manager-map.css", "desktop-app-docker-manager-resources.css"}
	if strings.Join(styles, ",") != strings.Join(wantStyles, ",") {
		t.Fatalf("docker-manager styles = %v, want %v", styles, wantStyles)
	}
	// The terminal panel needs xterm and its fit addon before the app modules; the WebGL renderer stays out.
	if !strings.HasPrefix(strings.TrimSpace(entry[2]), "'/js/vendor/xterm.min.js', '/js/vendor/xterm-addon-fit.min.js', '/js/desktop/apps/docker-manager-model.js'") {
		t.Fatalf("docker-manager must load xterm and the fit addon first: %s", entry[2])
	}
	if strings.Contains(entry[2], "webgl") {
		t.Fatal("docker-manager must not load the xterm WebGL renderer")
	}
	if !strings.Contains(loader, "'docker-manager': ['docker_manager']") {
		t.Fatal("module-loader.js must load the docker_manager translation section for the app")
	}

	for file, markers := range map[string][]string{
		"js/desktop/core/menus-and-routing.js":    {"appId === 'docker-manager' && window.DockerManagerApp", "window.DockerManagerApp.render(contentEl(id), id,"},
		"js/desktop/core/desktop-foundation.js":   {"'docker-manager': 'DockerManagerApp'"},
		"js/desktop/core/window-shell-runtime.js": {"'docker-manager': { width: 1180, height: 760 }", "appId === 'docker-manager') return { width: 440, height: 400 }"},
		"js/desktop/bundles/main.bundle.js":       {"appId === 'docker-manager' && window.DockerManagerApp", "'docker-manager': 'DockerManagerApp'", "'docker-manager': { width: 1180, height: 760 }"},
	} {
		source := readDesktopAssetText(t, file)
		for _, marker := range markers {
			if !strings.Contains(source, marker) {
				t.Errorf("%s is missing %q (run npm run build:ui after editing the core files)", file, marker)
			}
		}
	}
}
