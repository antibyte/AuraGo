package tools

import (
	"archive/zip"
	"context"
	"go/ast"
	"go/parser"
	"go/printer"
	"go/token"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strings"
	"testing"

	"aurago/internal/config"
)

const closedSecret = "closed-folder-secret"

// closedFolderBench has a desktop next to the workdir, as in an installation.
func closedFolderBench(t *testing.T) (ctx context.Context, cfg *config.Config, desktop string) {
	t.Helper()
	root := filepath.Join(t.TempDir(), "agent_workspace")
	cfg = &config.Config{}
	cfg.Directories.WorkspaceDir = filepath.Join(root, "workdir")
	cfg.Directories.DataDir = filepath.Join(filepath.Dir(root), "data")
	desktop = filepath.Join(root, "virtual_desktop")
	for name, content := range map[string]string{
		"virtual_desktop/project/.env":     "KEY=" + closedSecret,
		"virtual_desktop/project/main.go":  "package main\n\nfunc hidden() {} // " + closedSecret,
		"virtual_desktop/project/note.txt": closedSecret,
		"workdir/attachments/photo.txt":    "a photo",
		"workdir/own.go":                   "package own\n\nfunc shown() {}",
		"shared/readme.txt":                "shared",
	} {
		file := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	SetRuntimePermissionResolver(func() RuntimePermissions { return RuntimePermissions{AllowFilesystemWrite: true} })
	t.Cleanup(func() { SetRuntimePermissionResolver(nil) })
	return closedContext(desktop), cfg, desktop
}

func closedContext(folder string) context.Context {
	return WithClosedFolder(context.Background(), ClosedFolder{Path: folder, Answer: func(named, file string) string {
		return "closed: " + named + " -> " + file
	}})
}

// linkFolder makes a link, or a junction where Windows allows no links.
func linkFolder(t *testing.T, target, link string) {
	t.Helper()
	if err := os.Symlink(target, link); err == nil {
		return
	} else if runtime.GOOS != "windows" {
		t.Skipf("no links here: %v", err)
	}
	if out, err := exec.Command("cmd", "/c", "mklink", "/J", link, target).CombinedOutput(); err != nil {
		t.Skipf("no junctions here: %v %s", err, out)
	}
}

func TestClosedFolderKnowsEveryNameOfAPath(t *testing.T) {
	ctx, cfg, desktop := closedFolderBench(t)
	workdir := cfg.Directories.WorkspaceDir
	linkFolder(t, desktop, filepath.Join(workdir, "shortcut"))
	linkFolder(t, filepath.Join(desktop, "project"), filepath.Join(workdir, "deep"))
	env := filepath.Join(desktop, "project", ".env")
	slashed := filepath.ToSlash(env)
	held := map[string]string{
		"../virtual_desktop/project/.env": "project/.env",
		env:                               "project/.env",
		slashed:                           "project/.env",
		"attachments/../../virtual_desktop/project/new.txt": "project/new.txt",
		"../virtual_desktop":                                                             ".",
		"shortcut/project/.env":                                                          "project/.env",
		"shortcut/not/there/yet":                                                         "not/there/yet",
		"deep/../project/.env":                                                           "project/.env",
		"workdir/../../virtual_desktop/project/.env":                                     "project/.env",
		"/workdir/shortcut/project/.env":                                                 "project/.env",
		"../agent_workspace/virtual_desktop":                                             ".", // from the data folder
		"agent_workspace/virtual_desktop/project/note.txt":                               "project/note.txt",
		"virtual_desktop/project/.env":                                                   "project/.env", // from agent_workspace, and it is there
		"file://" + "/" + strings.TrimLeft(slashed, "/"):                                 "project/.env",
		"file:" + strings.ReplaceAll(slashed, "project", "%70roject"):                    "project/.env",
		`..\virtual_desktop\project\.env`:                                                "project/.env",
		"../virtual_desktop/" + strings.Repeat("a/../", 3000) + "project/.env":           "project/.env",
		filepath.Join(cfg.Directories.DataDir, "../agent_workspace/virtual_desktop/new"): "new",
	}
	if runtime.GOOS == "windows" {
		held[strings.ToUpper(env)] = ""
		held[`\\?\`+env] = "project/.env"
		held[env[len(filepath.VolumeName(env)):]] = "" // if the drive is the current one
		if filepath.VolumeName(env) != filepath.VolumeName(absolutePath(".")) {
			delete(held, env[len(filepath.VolumeName(env)):])
		}
	}
	check := ClosedFolderFrom(ctx)
	for path, want := range held {
		file, found := check.Find(cfg, path, false)
		if len(path) > 100 {
			path = path[:100]
		}
		if !found || want != "" && file != want {
			t.Errorf("Find(%q) = %q, %v, want %q", path, file, found, want)
		}
	}
	for _, path := range []string{"", ".", "..", "/", "attachments/photo.txt", "own.go", "../shared/readme.txt", "virtual_desktop/x.go", "project/.env",
		"../virtual_desktop2/x", "https://example.org/virtual_desktop/x", "main", `\\files.example\share\x`, "C:", "~",
		filepath.Join(filepath.Dir(desktop), "virtual_desktop_backup")} {
		if file, found := check.Find(cfg, path, false); found {
			t.Errorf("Find(%q) = %q, although it is another place", path, file)
		}
	}
	// In a text only what is there counts.
	if _, found := check.Find(cfg, "../virtual_desktop/project/.env", true); !found {
		t.Error("an existing path in a text field is not found")
	}
	if _, found := check.Find(cfg, "../virtual_desktop/project/ has the code", true); found {
		t.Error("a sentence counts as a path")
	}
	for path, want := range map[string]bool{"..": true, "../..": true, filepath.Dir(desktop): true, "...": false, "../...": true, ".": false, "../shared": false, "attachments": false} {
		if got := check.Encloses(cfg, path); got != want {
			t.Errorf("Encloses(%q) = %v", path, got)
		}
	}
}

func TestNoClosedFolderChangesNothing(t *testing.T) {
	_, cfg, desktop := closedFolderBench(t)
	check := ClosedFolderFrom(context.Background())
	if _, found := check.Find(cfg, desktop, false); found || check.Holds(desktop) || check.Skips(desktop, fs.ModeDir) || check.Below(filepath.Dir(desktop)) || check.Encloses(cfg, "..") {
		t.Fatal("a folder is closed without one in the context")
	}
	if _, inside := check.Inside(desktop); inside || check.InHomepages(cfg) {
		t.Fatal("a folder is closed without one in the context")
	}
}

// The arguments of these calls are checked by the agent. Here a search or a pattern starts
// outside and comes upon the folder by itself.
func TestToolsLeaveTheClosedFolderOut(t *testing.T) {
	ctx, cfg, desktop := closedFolderBench(t)
	workdir := cfg.Directories.WorkspaceDir
	before := folderContent(t, desktop)
	symbols := func(ctx context.Context, name string) string {
		places, err := NewCodeAnalyzer().SymbolSearchInWorkspace(ctx, workdir, "..", name)
		if err != nil {
			t.Fatal(err)
		}
		return strings.Join(places, "\n")
	}
	archived := func(ctx context.Context, name, folder, files string) (string, string) {
		answer := ExecuteArchive(ctx, workdir, "create", name, folder, files, "zip")
		var content strings.Builder
		if archive, err := zip.OpenReader(filepath.Join(workdir, name)); err == nil {
			for _, file := range archive.File {
				content.WriteString(file.Name + "\n")
			}
			archive.Close()
		}
		return answer, content.String()
	}

	open := context.Background()
	if found := symbols(open, "hidden"); !strings.Contains(found, "main.go") {
		t.Fatalf("without a closed folder: %q", found)
	}
	if answer, content := archived(open, "all.zip", "..", ""); !strings.Contains(content, "virtual_desktop/project/.env") {
		t.Fatalf("without a closed folder: %s\n%s", answer, content)
	}
	if err := os.Remove(filepath.Join(workdir, "all.zip")); err != nil {
		t.Fatal(err)
	}
	// An archive with a link in it fails, unless the link is left out.
	linkFolder(t, desktop, filepath.Join(workdir, "shortcut"))
	if os.Symlink(filepath.Join(desktop, "project", "note.txt"), filepath.Join(workdir, "note.txt")) != nil {
		t.Log("no links to files here")
	}
	if found := symbols(ctx, "hidden"); found != "" {
		t.Errorf("symbol_search found %q", found)
	}
	if found := symbols(ctx, "shown"); !strings.Contains(found, "own.go") {
		t.Errorf("symbol_search lost the other files: %q", found)
	}
	if got := DetectFileTypeInWorkspace(ctx, "..", true, cfg); strings.Contains(got, "main.go") || strings.Contains(got, "note.txt") || !strings.Contains(got, "own.go") {
		t.Errorf("detect_file_type: %s", got)
	}
	answer, content := archived(ctx, "rest.zip", "..", "")
	if strings.Contains(content, "virtual_desktop") || strings.Contains(content, "note.txt") || !strings.Contains(content, "shared/readme.txt") || !strings.Contains(answer, "left out") {
		t.Errorf("archive of the folder above: %s\n%s", answer, content)
	}
	if answer, content := archived(ctx, "one.zip", "..", `["virtual_desktop/project/.env"]`); content != "" || !strings.Contains(answer, "closed: ") {
		t.Errorf("archive with a file by name: %s\n%s", answer, content)
	}
	for _, mode := range []string{"match", "count"} {
		if got := ExecuteFileSearch(ctx, "grep_recursive", closedSecret, "", "*", mode, workdir); strings.Contains(got, "note.txt") {
			t.Errorf("file_search: %s", got)
		}
	}
	if got := ExecuteFileSearch(ctx, "find", "", "", "*", "", workdir); strings.Contains(got, "note.txt") || !strings.Contains(got, "own.go") {
		t.Errorf("file_search find: %s", got)
	}

	// An archive with an entry that would lie in the folder.
	packed, err := os.Create(filepath.Join(workdir, "in.zip"))
	if err != nil {
		t.Fatal(err)
	}
	writer := zip.NewWriter(packed)
	if entry, err := writer.Create("virtual_desktop/project/note.txt"); err == nil {
		_, err = entry.Write([]byte("changed"))
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	packed.Close()
	if got := ExecuteArchive(ctx, workdir, "extract", "in.zip", "..", "", ""); !strings.Contains(got, "closed: ") {
		t.Errorf("extract above the folder: %s", got)
	}
	if got := ExecuteArchive(ctx, workdir, "extract", "in.zip", "unpacked", "", ""); !strings.Contains(got, `"success"`) {
		t.Errorf("extract elsewhere: %s", got)
	}
	got := ExecuteFileEditorContext(ctx, "str_replace_glob", "short*/project/*.txt", closedSecret, "changed", "", "", 0, 0, 0, workdir)
	if !strings.Contains(got, "not available to this tool") {
		t.Errorf("str_replace_glob: %s", got)
	}
	if after := folderContent(t, desktop); after != before {
		t.Errorf("the folder changed:\n%s\nbefore:\n%s", after, before)
	}
}

func folderContent(t *testing.T, folder string) string {
	t.Helper()
	var all strings.Builder
	err := filepath.WalkDir(folder, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		content, err := os.ReadFile(path)
		all.WriteString(path + ": " + string(content) + "\n")
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return all.String()
}

func TestComposeRefusesTheClosedFolder(t *testing.T) {
	ctx, cfg, desktop := closedFolderBench(t)
	for source, refused := range map[string]bool{desktop: true, filepath.Join(desktop, "project"): true, filepath.Dir(desktop): true, cfg.Directories.WorkspaceDir: false} {
		model := DockerComposeModel{Services: map[string]DockerComposeService{"web": {Image: "nginx", Volumes: []DockerComposeMount{{Type: "bind", Source: source, Target: "/data"}}}}}
		policy := DockerComposeHostPolicy{WorkspaceDir: cfg.Directories.WorkspaceDir, AllowHostAccess: true, Closed: ClosedFolderFrom(ctx)}
		found := slices.ContainsFunc(EvaluateDockerComposeHostAccess(model, nil, DockerComposeScopeRun, policy), func(v DockerComposeViolation) bool { return v.Closed && v.Always })
		if found != refused {
			t.Errorf("mount of %s: refused %v, want %v", source, found, refused)
		}
	}
}

// foldersWalked are the functions that go through a folder without asking for a closed one,
// with the reason why they cannot come upon it.
var foldersWalked = map[string]string{
	"agent_skills.go:enumerateAgentSkillFiles":                       "folder of the skills",
	"agent_skills.go:copyAgentSkillDirectory":                        "folder of the skills",
	"agent_skills.go:SyncFromDiskWithOrigins":                        "folder of the skills",
	"agent_skills_bundled.go:RegisterBundledAgentSkillFor":           "folder of the skills",
	"agent_skills_embedded.go:installEmbeddedAgentSkill":             "folder of the skills",
	"agent_skills_embedded.go:embeddedAgentSkillHash":                "files in the binary",
	"skills.go:ListSkills":                                           "folder of the skills",
	"daemon_supervisor.go:startDaemonOnDemand":                       "folder of the skills",
	"ansible.go:AnsibleLocalListPlaybooks":                           "folder of the playbooks",
	"ansible_inputs.go:copyAnsibleTree":                              "folder of the playbooks",
	"chromecast_control.go:PruneExpiredCastMedia":                    "own files in the data folder",
	"go2rtc.go:pruneStoredSnapshots":                                 "own files in the data folder",
	"tts.go:cleanupTTSCache":                                         "own files in the data folder",
	"video_subtitles.go:listSubtitleFiles":                           "own temporary folder",
	"pdf_operations_rooted.go:executePDFOperationsRooted":            "own temporary folder",
	"ollama_embeddings.go:driDeviceNodes":                            "devices",
	"ollama_embeddings.go:detectIntel":                               "devices",
	"filesystem.go:executeFilesystemResultWithOptions":               "lists the names in one folder; the agent checks its path",
	"rooted_file.go:rootedToolWalkDir":                               "its callers ask",
	"here_now_snapshot.go:buildHomepageSnapshotIn":                   "websites, by os.Root: no link leads out",
	"homepage_deploy.go:copyHomepageBuildAssets":                     "websites, by os.Root: no link leads out",
	"homepage_revisions.go:enumerateHomepageRootFiles":               "websites, by os.Root: no link leads out",
	"homepage_tailwind.go:stageHomepageTailwindSources":              "websites, by os.Root: no link leads out",
	"homepage_studio_page.go:LoadHomepageStudioPage":                 "websites, by os.Root: no link leads out",
	"homepage_studio_publish.go:stageStudioPages":                    "websites, by os.Root: no link leads out",
	"homepage_deploy_netlify.go:buildNetlifyZip":                     "websites, leaves links out",
	"homepage_deploy.go:findServableProject":                         "websites, names only",
	"homepage_deploy.go:findNextJsProjectWithoutExport":              "websites, names only",
	"homepage_files.go:homepageListFilesLocal":                       "websites, names only",
	"homepage_guards.go:HomepageInitTargetCheck":                     "websites, names only",
	"homepage_inventory.go:DiscoverHomepageWorkspace":                "websites, names only",
	"../services/indexer.go:countIndexableFiles":                     "runs in the background with folders of its own",
	"../services/indexer.go:scanDirectory":                           "runs in the background with folders of its own",
	"../services/workspace_search.go:scanWorkspace":                  "builds the index; every answer goes through snapshot, which asks",
	"../agent/native_tools.go:nativeSkillsFingerprint":               "folder of the skills",
	"../agent/self_test_fixture.go:close":                            "own temporary folder",
	"../agent/system_prompt_cache.go:computePromptSourceFingerprint": "folder of the prompts",
	"../agent/system_prompt_cache.go:embeddedPromptSourceDigests":    "files in the binary",
	"../agent/system_prompt_cache.go:diskPromptSourceRevision":       "folder of the prompts",
	"../agent/tool_search_terms.go:parseToolSearchTermFiles":         "files in the binary",
}

// A new tool that searches a folder has to ask for the closed one.
func TestEveryWalkAsksForTheClosedFolder(t *testing.T) {
	walks := regexp.MustCompile(`^(filepath|fs|os|ioutil)\.(Walk|WalkDir|Glob|ReadDir|CopyFS|DirFS)$|^rootedTool(WalkDir|ReadDir)$|\.(ReadDir|Readdir|Readdirnames)$`)
	asks := regexp.MustCompile(`\.(Skips|Holds|Locate|Inside)$`)
	seen := map[string]bool{}
	for name, fn := range declaredFunctions(t, ".", "../services", "../agent") {
		var walk, ask bool
		for _, used := range usedNames(fn) {
			walk = walk || walks.MatchString(used)
			ask = ask || asks.MatchString(used)
		}
		if !walk || ask {
			continue
		}
		seen[name] = true
		if foldersWalked[name] == "" {
			t.Errorf("%s goes through a folder. Leave out what ClosedFolderFrom(ctx).Skips reports, or add it to foldersWalked with the reason why it cannot come upon a closed folder.", name)
		}
	}
	for name := range foldersWalked {
		if !seen[name] {
			t.Errorf("%s no longer goes through a folder or asks now; remove it from foldersWalked", name)
		}
	}
}

// ClosedFolderCheck.Find has to know every folder at which the paths of tools start.
func TestPathsOfToolsStartAtTheWorkdir(t *testing.T) {
	known := []string{"workspaceDir", "absWorkDir", "cfg.Directories.WorkspaceDir", "cfg.WorkspaceDir", "c.WorkspaceDir"}
	calls := 0
	for name, fn := range declaredFunctions(t, ".") {
		ast.Inspect(fn, func(node ast.Node) bool {
			call, ok := node.(*ast.CallExpr)
			if !ok || len(call.Args) == 0 || expression(call.Fun) != "secureResolve" {
				return true
			}
			calls++
			if start := expression(call.Args[0]); !slices.Contains(known, start) {
				t.Errorf("%s resolves paths from %s. If this is not the workdir, add the folder to ClosedFolderCheck.pathStarts.", name, start)
			}
			return true
		})
	}
	if calls < 20 {
		t.Fatalf("only %d calls of secureResolve found", calls)
	}
}

// declaredFunctions returns the functions of packages without their tests, by file and name.
func declaredFunctions(t *testing.T, folders ...string) map[string]*ast.FuncDecl {
	t.Helper()
	found := map[string]*ast.FuncDecl{}
	for _, folder := range folders {
		files, err := filepath.Glob(filepath.Join(folder, "*.go"))
		if err != nil || len(files) == 0 {
			t.Fatalf("no files in %s: %v", folder, err)
		}
		for _, file := range files {
			if strings.HasSuffix(file, "_test.go") {
				continue
			}
			parsed, err := parser.ParseFile(token.NewFileSet(), file, nil, 0)
			if err != nil {
				t.Fatal(err)
			}
			for _, declared := range parsed.Decls {
				if fn, ok := declared.(*ast.FuncDecl); ok && fn.Body != nil {
					found[filepath.ToSlash(file)+":"+fn.Name.Name] = fn
				}
			}
		}
	}
	return found
}

func usedNames(fn *ast.FuncDecl) (names []string) {
	ast.Inspect(fn.Body, func(node ast.Node) bool {
		switch node := node.(type) {
		case *ast.SelectorExpr:
			if left, ok := node.X.(*ast.Ident); ok {
				names = append(names, left.Name+"."+node.Sel.Name)
			} else {
				names = append(names, "."+node.Sel.Name)
			}
		case *ast.Ident:
			names = append(names, node.Name)
		}
		return true
	})
	return names
}

func expression(node ast.Node) string {
	var text strings.Builder
	_ = printer.Fprint(&text, token.NewFileSet(), node)
	return text.String()
}
