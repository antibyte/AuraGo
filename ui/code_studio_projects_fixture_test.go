package ui

import (
	"cmp"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"net/url"
	"path"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Ports, tools, new projects, publishing and clones for the browser tests. The answers and errors are those of
// internal/server/code_studio_{ports,tools,projects,clone}*.go; the projects themselves are only as large as a test needs.

// csProjects is what these routes know beside the runs. Guarded by the mu of the runs.
type csProjects struct {
	mode, modeReason string
	tools            map[string]bool
	imageOutdated    bool
	debuggers        map[string]any // what an SSH server says about its debuggers
	noContainer      bool           // the tools cannot be asked for
	noNetwork        bool
	networkWaits     bool                // the settings allow it by now, and the container that runs does not have it yet
	onlyTexts        bool                // what is cloned holds nothing that could be started
	agreed           map[string][]string // app and the permissions it has
	busy             map[string]bool     // folders that a clone is filling
	pages            map[string]int      // token and port
}

func newCsProjects() *csProjects {
	tools := map[string]bool{}
	for _, name := range strings.Fields("go node npm pnpm yarn bun python3 pytest uv poetry cargo make git bash dlv debugpy js_debug wasbas_dev docker") {
		tools[name] = !slices.Contains([]string{"bun", "uv", "poetry", "cargo", "docker", "pytest"}, name)
	}
	return &csProjects{mode: "path", modeReason: "preview_domain_missing", tools: tools, agreed: map[string][]string{}, busy: map[string]bool{}, pages: map[string]int{}}
}

type csTemplate struct {
	open      []string
	run, test string
	tools     []string
	files     map[string]string
}

var csTemplates = map[string]csTemplate{
	"go-service": {[]string{"cmd/{{name}}/main.go"}, "go run ./cmd/{{name}}", "go test ./...", []string{"go"},
		map[string]string{"go.mod": "module example.com/{{name}}\n\ngo 1.27\n", "cmd/{{name}}/main.go": "package main\n\nfunc main() {}\n"}},
	"web-app": {[]string{"src/main.js", "index.html"}, "npm run dev", "npm run test", []string{"node", "npm"},
		map[string]string{"package.json": "{\n  \"name\": \"{{name}}\",\n  \"scripts\": { \"dev\": \"node dev/server.mjs\", \"test\": \"node --test\" }\n}\n", "src/main.js": "export {};\n", "index.html": "<!doctype html>\n<title>{{name}}</title>\n"}},
	"python": {[]string{"app/main.py"}, "python3 app/main.py", "python3 -m unittest", []string{"python3"},
		map[string]string{"pyproject.toml": "[project]\nname = \"{{name}}\"\nversion = \"0.1.0\"\n", "app/main.py": "print('{{name}}')\n"}},
	"desktop-app": {[]string{"app.js"}, "", "npm run test", []string{"node", "npm"},
		map[string]string{"manifest.json": "{\n  \"id\": \"{{name}}\",\n  \"name\": \"{{name}}\",\n  \"version\": \"1.0.0\",\n  \"entry\": \"index.html\",\n  \"permissions\": []\n}\n", "app.js": "// {{name}}\n", "index.html": "<!doctype html>\n<script src=\"app.js\"></script>\n"}},
	"wasbas": {[]string{"main.bas"}, "wasbas-dev run .", "wasbas-dev check .", []string{"wasbas_dev"}, map[string]string{"main.bas": "PRINT \"{{name}}\"\n"}},
}

var (
	csProjectName = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,47}[a-z0-9])?$`)
	csCloneURL    = regexp.MustCompile(`^(https?|ssh)://[^/]+/.+|^[\w.-]+@[\w.-]+:.+`)
	csBadBranch   = regexp.MustCompile(`[\s~^:?*\[]|\.\.|^[-/]|[/.]$`)
)

// newFolder finds the folder of a project or a clone, relative to the workspace. b.mu and the mu of the runs are held.
func (b *codeStudioFixtureBackend) newFolder(raw string) (string, error) {
	dir := strings.Trim(strings.TrimPrefix(raw, "/workspace/"), "/")
	if dir == "" || path.Clean(dir) != dir || strings.HasPrefix(dir, "..") || strings.HasPrefix(raw, "/") && !strings.HasPrefix(raw, "/workspace/") {
		return "", csRefuse(400, "invalid_path", "Choose a folder inside the workspace. Links to other places are not followed.")
	}
	if b.projects.busy[dir] {
		return "", csRefuse(409, "target_busy", "Something else is being created in this folder. Wait until it is done.")
	}
	for file := range b.files {
		if file == "/workspace/"+dir || strings.HasPrefix(file, "/workspace/"+dir+"/") {
			return "", csRefuse(409, "target_not_empty", "There is already something in this folder. Choose another one.")
		}
	}
	return dir, nil
}

func (b *codeStudioFixtureBackend) put(file, text string) {
	b.files[file] = text
	for dir := path.Dir(file); len(dir) > len("/workspace"); dir = path.Dir(dir) {
		b.dirs[dir] = true
	}
}

func (b *codeStudioFixtureBackend) createProject(workspace, id, name, dir string, git bool) (map[string]any, error) {
	template, known := csTemplates[id]
	switch app := id == "desktop-app"; {
	case !known:
		return nil, csRefuse(400, "template_unknown", "This project template does not exist.")
	case !csProjectName.MatchString(name):
		return nil, csRefuse(400, "project_name_invalid", "Use up to 49 lowercase letters, digits and hyphens for the name, for example my-app. A few names are reserved.")
	case app && workspace != "local":
		return nil, csRefuse(409, "local_only", "Desktop apps live in the local workspace.")
	case app:
		dir = "Apps/" + name
	}
	folder, err := b.newFolder(cmp.Or(dir, name))
	if err != nil {
		if id == "desktop-app" && err.(*csRefusal).code == "target_not_empty" {
			err = csRefuse(409, "app_exists", "The desktop already has an app or a folder with this name. Choose another one.")
		}
		return nil, err
	}
	fill := func(text string) string { return strings.ReplaceAll(text, "{{name}}", name) }
	at := "/workspace/" + folder
	for file, text := range template.files {
		b.put(at+"/"+fill(file), fill(text))
	}
	open, missing := []string{}, []string{}
	for _, file := range template.open {
		open = append(open, at+"/"+fill(file))
	}
	for _, tool := range template.tools {
		if !b.projects.tools[tool] {
			missing = append(missing, tool)
		}
	}
	run := map[string]any{"name": name, "kind": "run", "command": fill(template.run), "cwd": at}
	if id == "desktop-app" {
		run = map[string]any{"name": name, "kind": "app", "app_id": name}
		b.projects.agreed[name] = []string{}
	}
	return map[string]any{"status": "ok", "template": id, "name": name, "dir": at, "open": open, "run": run, "test": map[string]any{"name": name + " tests", "kind": "test", "command": fill(template.test), "cwd": at}, "git": git, "missing_tools": missing}, nil
}

// publish says what the app asks for. With agree it is published, unless it asks for more than the user has agreed to, or
// revision is another state of the manifest.
func (b *codeStudioFixtureBackend) publish(workspace, dir string, agree bool, permissions []string, revision string) (map[string]any, error) {
	if workspace != "local" {
		return nil, csRefuse(409, "local_only", "Desktop apps live in the local workspace.")
	}
	id, inApps := strings.CutPrefix(strings.Trim(strings.TrimPrefix(dir, "/workspace/"), "/"), "Apps/")
	if !inApps || id == "" || strings.Contains(id, "/") {
		return nil, csRefuse(400, "invalid_path", "The folder of a desktop app is Apps/<id> in the workspace.")
	}
	var manifest struct {
		ID, Name    string
		Permissions []string
	}
	if json.Unmarshal([]byte(b.files["/workspace/Apps/"+id+"/manifest.json"]), &manifest) != nil || manifest.ID != id {
		return nil, csRefuse(422, "app_invalid", "manifest.json is missing or cannot be read.")
	}
	asks, state := append([]string{}, manifest.Permissions...), fmt.Sprintf("%x", sha256.Sum256(fmt.Append(nil, manifest)))
	before, published := b.projects.agreed[id]
	fresh := []string{}
	for _, permission := range asks {
		if !slices.Contains(before, permission) {
			fresh = append(fresh, permission)
		}
	}
	if agree {
		for _, permission := range fresh {
			if !slices.Contains(permissions, permission) {
				return nil, csRefuse(409, "app_permissions_new", "The app asks for new permissions. Check them before you publish it.")
			}
		}
		if revision != "" && revision != state {
			return nil, csRefuse(409, "app_manifest_changed", "manifest.json has changed since you have seen it. Look at it again.")
		}
		b.projects.agreed[id] = asks
	}
	answer := map[string]any{"status": "ok", "app_id": id, "name": manifest.Name, "revision": state, "permissions": asks, "previous_permissions": nil, "new_permissions": fresh}
	if published {
		answer["previous_permissions"] = before
	}
	return answer, nil
}

func (b *codeStudioFixtureBackend) clone(workspace, address, dir, branch string) (map[string]any, error) {
	parsed, _ := url.Parse(address)
	switch {
	case parsed != nil && parsed.Host != "" && parsed.User != nil && strings.Contains(parsed.User.String(), ":"):
		return nil, csRefuse(400, "clone_credentials_in_url", "The address must not contain a password or token. Save the login with Git in the terminal of the workspace, then clone without it.")
	case !csCloneURL.MatchString(address):
		return nil, csRefuse(400, "clone_url_invalid", "Use an https or ssh address, or user@host:path.")
	case parsed != nil && parsed.Scheme == "http" && strings.HasSuffix(parsed.Hostname(), ".com"):
		return nil, csRefuse(400, "clone_http_public", "Use https for this server. Addresses with http work only for servers in your own network.")
	case branch != "" && csBadBranch.MatchString(branch):
		return nil, csRefuse(400, "clone_branch_invalid", "This is not a valid name of a branch or tag.")
	case workspace == "local" && b.projects.networkWaits:
		return nil, csRefuse(409, "network_not_yet", "Network access is allowed now. The container gets it when it is replaced.")
	case workspace == "local" && b.projects.noNetwork:
		return nil, csRefuse(409, "network_disabled", "The local workspace has no network access. Allow it in the settings of Code Studio first.")
	}
	name := strings.TrimSuffix(path.Base(strings.ReplaceAll(strings.TrimRight(address, "/"), ":", "/")), ".git")
	folder, err := b.newFolder(cmp.Or(dir, name))
	if err != nil {
		return nil, err
	}
	b.projects.busy[folder] = true
	run, err := b.runs.start(workspace, csRunSpec{Name: "Clone " + name, Kind: "clone", Argv: []string{"sh", "-c", "git clone", "git clone", address, folder}}, func(run *csRun) {
		run.Dir = folder
		run.settled = func(run *csRun) { // with the mu of the runs
			delete(b.projects.busy, folder)
			if run.ExitCode != nil && *run.ExitCode == 0 && !b.projects.onlyTexts {
				go func() {
					b.mu.Lock()
					defer b.mu.Unlock()
					b.put("/workspace/"+folder+"/go.mod", "module example.com/"+name+"\n\ngo 1.27\n")
					b.put("/workspace/"+folder+"/main.go", "package main\n\nfunc main() {}\n")
				}()
			}
		}
	})
	if err != nil {
		delete(b.projects.busy, folder)
		return nil, err
	}
	text, _ := json.Marshal(run)
	answer := map[string]any{}
	_ = json.Unmarshal(text, &answer)
	answer["dir"] = "/workspace/" + folder
	return answer, nil
}

// listening returns what listens in a workspace. The mu of the runs is held.
func (f *csRunsFixture) listening(workspace string) []map[string]any {
	ports := []map[string]any{}
	for _, run := range f.runs {
		for _, port := range run.ports {
			if run.Workspace == workspace {
				ports = append(ports, map[string]any{"port": port, "addresses": []string{"127.0.0.1"}, "pid": 4000 + len(ports), "process": "node", "run_id": run.ID})
			}
		}
	}
	if at := f.debugged; at != nil {
		ports = append(ports, map[string]any{"port": at.port, "addresses": []string{"127.0.0.1"}, "pid": 3999, "process": "orbit", "debug_session": at.session})
	}
	slices.SortFunc(ports, func(a, b map[string]any) int { return a["port"].(int) - b["port"].(int) })
	return ports
}

func (b *codeStudioFixtureBackend) openPort(workspace, number, start string) (map[string]any, error) {
	port, err := strconv.Atoi(number)
	if err != nil || port < 1 || port > 65535 {
		return nil, csRefuse(400, "invalid_port", "The port must be between 1 and 65535.")
	}
	start = cmp.Or(start, "/")
	if start[0] != '/' || strings.HasPrefix(start, "//") || strings.ContainsAny(start, "\\\r\n\x00") || strings.Contains(start+"/", "/../") {
		return nil, csRefuse(400, "invalid_path", "The path must start with a single slash.")
	}
	if !slices.ContainsFunc(b.runs.listening(workspace), func(entry map[string]any) bool { return entry["port"] == port }) {
		return nil, csRefuse(409, "port_not_listening", "No program listens on this port.")
	}
	token := fmt.Sprintf("%032x", len(b.projects.pages)+1)
	b.projects.pages[token] = port
	limits := []string{"cookies", "storage", "databases", "workers", "client_routing", "script_location"}
	if b.projects.mode != "path" {
		limits = []string{"script_cookies"}
	}
	return map[string]any{"url": "/code-studio-port/" + token + start, "mode": b.projects.mode, "expires_at": time.Now().Add(12 * time.Hour), "limits": limits, "single_use": b.projects.mode == "gateway"}, nil
}

func (b *codeStudioFixtureBackend) registerProjects(mux *http.ServeMux) {
	// answer runs with both locks held, b.mu first.
	route := func(pattern string, writes bool, status int, answer func(r *http.Request) (map[string]any, error)) {
		method, address, _ := strings.Cut(pattern, " ")
		mux.HandleFunc(method+" /api/code-studio"+address, func(w http.ResponseWriter, r *http.Request) {
			if !b.runs.admitted(w, method, strings.TrimPrefix(r.URL.Path, "/api/code-studio"), writes) {
				return
			}
			b.mu.Lock()
			defer b.mu.Unlock()
			b.runs.mu.Lock()
			defer b.runs.mu.Unlock()
			value, err := answer(r)
			if err != nil {
				csWriteRefusal(w, err)
				return
			}
			csAnswer(w, status, value)
		})
	}
	read := func(r *http.Request, body any) error {
		if json.NewDecoder(r.Body).Decode(body) != nil {
			return csRefuse(400, "invalid_json", "The request is not valid JSON.")
		}
		return nil
	}
	route("GET /ports", false, 200, func(r *http.Request) (map[string]any, error) {
		return map[string]any{"ports": b.runs.listening(csWorkspaceOf(r)), "mode": b.projects.mode, "mode_reason": b.projects.modeReason}, nil
	})
	route("POST /ports/{port}/open", true, 200, func(r *http.Request) (map[string]any, error) {
		var body struct{ Path string }
		if err := read(r, &body); err != nil {
			return nil, err
		}
		return b.openPort(csWorkspaceOf(r), r.PathValue("port"), body.Path)
	})
	route("GET /tools", false, 200, func(*http.Request) (map[string]any, error) {
		if b.projects.noContainer {
			return nil, csRefuse(409, "container_not_running", "The workspace is not running.")
		}
		answer := map[string]any{"tools": maps.Clone(b.projects.tools), "image_outdated": b.projects.imageOutdated}
		if b.projects.debuggers != nil {
			answer["debuggers"] = maps.Clone(b.projects.debuggers)
		}
		return answer, nil
	})
	route("POST /projects", true, 201, func(r *http.Request) (map[string]any, error) {
		var body struct {
			Template, Name, Dir string
			GitInit             bool `json:"git_init"`
		}
		if err := read(r, &body); err != nil {
			return nil, err
		}
		return b.createProject(csWorkspaceOf(r), body.Template, body.Name, body.Dir, body.GitInit)
	})
	route("GET /projects/publish", false, 200, func(r *http.Request) (map[string]any, error) {
		return b.publish(csWorkspaceOf(r), r.URL.Query().Get("dir"), false, nil, "")
	})
	route("POST /projects/publish", true, 200, func(r *http.Request) (map[string]any, error) {
		var body struct {
			Dir, Revision string
			Permissions   []string
		}
		if err := read(r, &body); err != nil {
			return nil, err
		}
		return b.publish(csWorkspaceOf(r), body.Dir, true, body.Permissions, body.Revision)
	})
	route("POST /clone", true, 201, func(r *http.Request) (map[string]any, error) {
		var body struct{ URL, Dir, Branch string }
		if err := read(r, &body); err != nil {
			return nil, err
		}
		return b.clone(csWorkspaceOf(r), strings.TrimSpace(body.URL), body.Dir, body.Branch)
	})
	// The page behind a port. It says itself when nothing answers any more, as the server does.
	mux.HandleFunc("/code-studio-port/{token}/{rest...}", func(w http.ResponseWriter, r *http.Request) {
		b.runs.mu.Lock()
		defer b.runs.mu.Unlock()
		port, known := b.projects.pages[r.PathValue("token")]
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Security-Policy", "sandbox allow-scripts allow-forms allow-modals allow-popups allow-downloads")
		at := b.runs.debugged
		debugged := at != nil && at.port == port
		if known && (debugged && !at.paused || slices.ContainsFunc(b.runs.runs, func(run *csRun) bool { return slices.Contains(run.ports, port) })) {
			fmt.Fprintf(w, "<!doctype html><title>Port %d</title><h1>Port %d</h1><p id=\"path\">/%s</p>", port, port, r.PathValue("rest"))
			return
		}
		code := "port_refused"
		if !known {
			code = "port_expired"
		} else if debugged {
			code = "port_timeout"
		}
		w.WriteHeader(http.StatusBadGateway)
		fmt.Fprintf(w, `<p>%s</p><script>if(parent!==window)parent.postMessage({type:"aurago:port-error",code:%q},"*")</script>`, code, code)
	})
}
