package tools

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"path"
	"sort"
	"strings"
	"sync"
	"unicode/utf8"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/service"
)

// The desktop side of the wasbas tool. Agent paths are workspace paths below WasBas/ (Part 0 P2-23). Reads need the
// virtual desktop; save and open also need agent control, the desktop tools and a writable desktop. A project folder
// is WasBas/<name> (P2-13); a .bas file below WasBas/ is a one-file project whose folder is not read (P2-14).

// Workspace limits. The project limits mirror internal/wasbas/project (a test keeps them equal), because the tools
// package may only import service, reference and host of WasBas (Part 0 section 3; host since P3).
const (
	wasbasRoot             = "WasBas"
	wasbasManifestName     = "wasbas.json"
	wasbasMaxFiles         = 200
	wasbasMaxSourceBytes   = 2 << 20
	wasbasMaxManifestBytes = 64 << 10
	wasbasMaxPathBytes     = 240
)

// errWasbasManifestExists stops the conditional manifest write when the project already has one.
var errWasbasManifestExists = errors.New("wasbas: the project already has a manifest")

// wasbasWorkspacePath checks an agent path and returns it canonical (forward slashes, no leading or trailing slash,
// the first segment spelled WasBas, which matches case-insensitively) together with its segments. The segment rules
// follow project.ValidatePath (Part 0 section 4.1); the second segment is a project folder name (P2-13).
func wasbasWorkspacePath(raw string) (string, []string, error) {
	p := strings.ReplaceAll(strings.TrimSpace(raw), "\x5c", "/")
	p = strings.TrimSuffix(strings.TrimPrefix(p, "/"), "/")
	bad := wasbasErr("error", "bad_path", "path must be a workspace path below WasBas/, for example WasBas/hello or WasBas/hello/src/main.bas.")
	if p == "" || len(p) > wasbasMaxPathBytes || !utf8.ValidString(p) || strings.ContainsRune(p, ':') {
		return "", nil, bad
	}
	segs := strings.Split(p, "/")
	if len(segs) < 2 || !strings.EqualFold(segs[0], wasbasRoot) {
		return "", nil, bad
	}
	segs[0] = wasbasRoot
	for _, seg := range segs {
		if seg == "" || seg == "." || seg == ".." || strings.HasSuffix(seg, ".") || strings.HasSuffix(seg, " ") {
			return "", nil, bad
		}
		for _, r := range seg {
			if r < 0x20 || r == 0x7f {
				return "", nil, bad
			}
		}
	}
	if !wasbasNamePattern.MatchString(segs[1]) {
		return "", nil, wasbasErr("error", "bad_path", "The project folder name must start with a letter or digit and use only letters, digits, spaces, '_', '.' and '-' (at most 64 characters).")
	}
	return strings.Join(segs, "/"), segs, nil
}

// wasbasLoad reads the files of a check or run from the workspace: one .bas file as a one-file project, or the .bas
// files of a project folder WasBas/<name> plus its wasbas.json.
func wasbasLoad(ctx context.Context, cfg *config.Config, raw string) (wasbasSource, error) {
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		return wasbasSource{}, wasbasErr("policy_denied", "desktop_unavailable", "Reading path needs the virtual desktop (virtual_desktop.enabled); pass the source as code instead.")
	}
	rel, segs, err := wasbasWorkspacePath(raw)
	if err != nil {
		return wasbasSource{}, err
	}
	if !wasbasIsBas(rel) && len(segs) != 2 {
		return wasbasSource{}, wasbasErr("error", "bad_path", "path must name a .bas file or a project folder WasBas/<name>.")
	}
	svc, release, err := getToolDesktopService(ctx, cfg)
	if err != nil {
		return wasbasSource{}, wasbasErr("error", "workspace_unavailable", "The desktop workspace is not available.")
	}
	defer release()
	if wasbasIsBas(rel) {
		text, err := wasbasReadText(ctx, svc, rel, wasbasMaxSourceBytes)
		if err != nil {
			return wasbasSource{}, err
		}
		// A file inside a project folder keeps its folder below it (src/util.bas), so a module opened on its own
		// still resolves its imports against the folder it lives in.
		name := path.Base(rel)
		if len(segs) >= 3 {
			name = strings.Join(segs[2:], "/")
		}
		return wasbasSource{files: []service.File{{Path: name, Text: text}}, path: rel}, nil
	}
	return wasbasLoadFolder(ctx, svc, rel)
}

// wasbasLoadFolder lists a project folder and reads its .bas files and wasbas.json. Hidden files and folders (a
// segment that starts with '.') are skipped; counts and sizes are checked before anything is read.
func wasbasLoadFolder(ctx context.Context, svc *desktop.Service, rel string) (wasbasSource, error) {
	entries, _, err := svc.ListFilesRecursive(ctx, rel, 0, 0)
	if err != nil {
		return wasbasSource{}, wasbasErr("error", "not_found", "The project folder "+rel+" does not exist.")
	}
	prefix := rel + "/"
	var names []string
	manifest := false
	total := int64(0)
	for _, entry := range entries {
		if entry.Type != "file" || len(entry.Path) <= len(prefix) || !strings.EqualFold(entry.Path[:len(prefix)], prefix) {
			continue
		}
		inProject := entry.Path[len(prefix):]
		if wasbasHidden(inProject) {
			continue
		}
		switch {
		case inProject == wasbasManifestName:
			if entry.Size > wasbasMaxManifestBytes {
				return wasbasSource{}, wasbasErr("error", "too_large", fmt.Sprintf("%s is larger than %d bytes.", wasbasManifestName, wasbasMaxManifestBytes))
			}
			manifest = true
		case wasbasIsBas(inProject):
			names = append(names, inProject)
			total += entry.Size
			if len(names) > wasbasMaxFiles {
				return wasbasSource{}, wasbasErr("error", "too_many_files", fmt.Sprintf("The project has more than %d .bas files.", wasbasMaxFiles))
			}
			if total > wasbasMaxSourceBytes {
				return wasbasSource{}, wasbasErr("error", "too_large", fmt.Sprintf("The .bas files of the project are larger than %d bytes together.", wasbasMaxSourceBytes))
			}
		}
	}
	if len(names) == 0 {
		return wasbasSource{}, wasbasErr("error", "no_entry", "The project folder "+rel+" has no .bas file.")
	}
	sort.Strings(names)
	files := make([]service.File, 0, len(names)+1)
	if manifest {
		text, err := wasbasReadText(ctx, svc, prefix+wasbasManifestName, wasbasMaxManifestBytes)
		if err != nil {
			return wasbasSource{}, err
		}
		files = append(files, service.File{Path: wasbasManifestName, Text: text})
	}
	read := 0
	for _, name := range names {
		text, err := wasbasReadText(ctx, svc, prefix+name, wasbasMaxSourceBytes-read)
		if err != nil {
			return wasbasSource{}, err
		}
		read += len(text)
		files = append(files, service.File{Path: name, Text: text})
	}
	return wasbasSource{files: files, path: rel}, nil
}

// wasbasReadText reads one workspace file as UTF-8 text of at most limit bytes; a UTF-8 byte order mark is dropped.
// Errors name the workspace path only, never a host path.
func wasbasReadText(ctx context.Context, svc *desktop.Service, rel string, limit int) (string, error) {
	data, _, err := svc.ReadFileBytes(ctx, rel)
	if err != nil {
		return "", wasbasErr("error", "not_found", rel+" could not be read: it is missing, a folder or not a regular file.")
	}
	if len(data) > limit {
		return "", wasbasErr("error", "too_large", fmt.Sprintf("%s is too large (limit %d bytes).", rel, max(limit, 0)))
	}
	if !utf8.Valid(data) {
		return "", wasbasErr("error", "bad_encoding", rel+" is not UTF-8 text.")
	}
	return strings.TrimPrefix(string(data), "\xef\xbb\xbf"), nil
}

// wasbasHidden reports a project-relative path with a segment that starts with a dot.
func wasbasHidden(p string) bool {
	for _, seg := range strings.Split(p, "/") {
		if strings.HasPrefix(seg, ".") {
			return true
		}
	}
	return false
}

// wasbasWriteGate is the gate of save and open (Part 0 P2-23): the desktop, agent control, the desktop tools and a
// desktop that is not read-only.
func wasbasWriteGate(cfg *config.Config) error {
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		return wasbasErr("policy_denied", "desktop_unavailable", "save and open need the virtual desktop (virtual_desktop.enabled).")
	}
	if !cfg.VirtualDesktop.AllowAgentControl || !cfg.Tools.VirtualDesktop.Enabled {
		return wasbasErr("policy_denied", "desktop_agent_control_disabled", "save and open need agent control of the desktop (virtual_desktop.allow_agent_control and tools.virtual_desktop.enabled).")
	}
	if cfg.VirtualDesktop.ReadOnly {
		return wasbasErr("policy_denied", "desktop_readonly", "The virtual desktop is read-only (virtual_desktop.readonly).")
	}
	return nil
}

type wasbasSaveOut struct {
	Status          string `json:"status"`
	Operation       string `json:"operation"`
	Path            string `json:"path"`
	Project         string `json:"project"`
	Bytes           int    `json:"bytes"`
	ManifestCreated bool   `json:"manifest_created"`
	Entry           string `json:"entry,omitempty"`
	Message         string `json:"message"`
	Note            string `json:"note,omitempty"`
}

// wasbasSave writes code to a .bas file inside a project folder and, when the folder has no wasbas.json, creates one
// with this file as the entry. An existing manifest is never changed; the answer then names its entry.
func wasbasSave(ctx context.Context, cfg *config.Config, req WasBasRequest) VirtualDesktopExecution {
	if err := wasbasWriteGate(cfg); err != nil {
		return wasbasErrorResult(err)
	}
	if req.Code == "" {
		return wasbasFailure("error", "invalid_request", "save needs code (the source to write) and path (a .bas file inside a project folder, for example WasBas/hello/src/main.bas).")
	}
	rel, segs, err := wasbasWorkspacePath(req.Path)
	if err != nil {
		return wasbasErrorResult(err)
	}
	if len(segs) < 3 || !wasbasIsBas(rel) {
		return wasbasFailure("error", "bad_path", "save needs a .bas file inside a project folder, for example WasBas/hello/src/main.bas.")
	}
	if len(req.Code) > wasbasMaxSourceBytes {
		return wasbasFailure("error", "too_large", fmt.Sprintf("code is larger than %d bytes.", wasbasMaxSourceBytes))
	}
	projectDir, entry := segs[0]+"/"+segs[1], strings.Join(segs[2:], "/")
	if _, err := service.Project([]service.File{{Path: entry, Text: req.Code}}, entry); err != nil {
		return wasbasErrorResult(err)
	}
	svc, release, err := getToolDesktopService(ctx, cfg)
	if err != nil {
		return wasbasFailure("error", "workspace_unavailable", "The desktop workspace is not available.")
	}
	defer release()
	if err := svc.WriteFile(ctx, rel, req.Code, desktop.SourceAgent); err != nil {
		return wasbasFailure("error", "write_failed", rel+" could not be written.")
	}
	manifestPath := projectDir + "/" + wasbasManifestName
	out := wasbasSaveOut{Status: "ok", Operation: "save", Path: rel, Project: projectDir, Bytes: len(req.Code)}
	_, err = svc.WriteFileBytesConditional(ctx, manifestPath, []byte(wasbasManifestText(entry)), desktop.SourceAgent, func(state desktop.FileWriteState) error {
		if state.Exists {
			return errWasbasManifestExists
		}
		return nil
	})
	switch {
	case err == nil:
		out.ManifestCreated, out.Entry = true, entry
		out.Message = "Saved " + rel + " and created " + manifestPath + " with this file as the entry."
	case errors.Is(err, errWasbasManifestExists):
		out.Entry = wasbasManifestEntry(ctx, svc, manifestPath)
		out.Message = "Saved " + rel + "."
		if out.Entry != entry {
			out.Note = wasbasEntryNote(out.Entry)
		}
	default:
		out.Message = "Saved " + rel + ", but " + manifestPath + " could not be created."
	}
	return wasbasResult(out, nil)
}

// wasbasManifestText is the manifest of a new project (the layout of Part 0 section 4.5).
func wasbasManifestText(entry string) string {
	quoted, _ := json.Marshal(entry)
	return "{\n  \"entry\": " + string(quoted) + "\n}\n"
}

// wasbasManifestEntry is the entry an existing manifest names, or "" when it names none or cannot be read.
func wasbasManifestEntry(ctx context.Context, svc *desktop.Service, manifestPath string) string {
	text, err := wasbasReadText(ctx, svc, manifestPath, wasbasMaxManifestBytes)
	if err != nil {
		return ""
	}
	var m struct {
		Entry string `json:"entry"`
	}
	if json.Unmarshal([]byte(text), &m) != nil {
		return ""
	}
	return m.Entry
}

// wasbasEntryNote tells the agent that a saved file is not the entry and so does not compile (P1 one-entry rule).
func wasbasEntryNote(entry string) string {
	if entry == "" {
		return "wasbas.json names no entry, so the entry is src/main.bas, else main.bas, else the only .bas file; only the entry compiles."
	}
	return "Only the entry file compiles: wasbas.json names " + entry + ", so this file does not run unless you make it the entry."
}

type wasbasOpenOut struct {
	Status    string `json:"status"`
	Operation string `json:"operation"`
	Path      string `json:"path,omitempty"`
	Message   string `json:"message"`
}

// wasbasOpen opens the WasBas app on the desktop, with a project folder or a .bas file when path names one (the app
// launch {path} of Part 0). It needs the same gates as save (Part 0 P2-23).
func wasbasOpen(ctx context.Context, cfg *config.Config, req WasBasRequest) VirtualDesktopExecution {
	if err := wasbasWriteGate(cfg); err != nil {
		return wasbasErrorResult(err)
	}
	if strings.TrimSpace(req.Path) == "" {
		event := virtualDesktopEvent("open_app", map[string]interface{}{"app_id": "wasbas"})
		return wasbasResult(wasbasOpenOut{Status: "ok", Operation: "open", Message: "WasBas opens on the desktop."}, event)
	}
	rel, segs, err := wasbasWorkspacePath(req.Path)
	if err != nil {
		return wasbasErrorResult(err)
	}
	isFile := wasbasIsBas(rel)
	if !isFile && len(segs) != 2 {
		return wasbasFailure("error", "bad_path", "open needs a project folder WasBas/<name> or a .bas file below WasBas/.")
	}
	svc, release, err := getToolDesktopService(ctx, cfg)
	if err != nil {
		return wasbasFailure("error", "workspace_unavailable", "The desktop workspace is not available.")
	}
	defer release()
	if isFile {
		_, _, err = svc.ReadFileBytes(ctx, rel)
	} else {
		_, err = svc.ListFiles(ctx, rel)
	}
	if err != nil {
		return wasbasFailure("error", "not_found", rel+" does not exist; save the project first.")
	}
	event := virtualDesktopEvent("open_app", map[string]interface{}{"app_id": "wasbas", "path": rel})
	return wasbasResult(wasbasOpenOut{Status: "ok", Operation: "open", Path: rel, Message: "WasBas opens " + rel + " on the desktop."}, event)
}

func wasbasResult(v any, event *desktop.Event) VirtualDesktopExecution {
	return VirtualDesktopExecution{Output: wasbasEncode(v), Event: event}
}

// Asset limits of a path run (P3 Part 0 section 10): the largest file, the bytes and the loads per run. A file past
// a limit counts as missing.
const (
	wasbasMaxAssetBytes = 16 << 20
	wasbasMaxAssetTotal = 64 << 20
	wasbasMaxAssetLoads = 256
)

// wasbasRunAssets is the asset loader of a path run. It reads <project folder>/<asset path> from the desktop
// workspace, where the project folder is WasBas/<name> of the run path. It returns a nil loader, so every asset is
// missing, when there is no project folder (a .bas file directly in WasBas/) or the workspace is not available.
// release frees the desktop service after the run. OpenPreviewFile refuses symlinks, and the size is checked before
// the bytes are read.
func wasbasRunAssets(ctx context.Context, cfg *config.Config, rel string) (host.AssetLoader, func()) {
	segs := strings.Split(rel, "/")
	if cfg == nil || !cfg.VirtualDesktop.Enabled || len(segs) < 2 || (len(segs) == 2 && wasbasIsBas(rel)) {
		return nil, func() {}
	}
	svc, release, err := getToolDesktopService(ctx, cfg)
	if err != nil {
		return nil, func() {}
	}
	projectDir := segs[0] + "/" + segs[1]
	var mu sync.Mutex
	loads, total := 0, int64(0)
	loader := func(p string) ([]byte, bool) {
		if !host.ValidAssetPath(p) {
			return nil, false
		}
		file, _, err := wasbasWorkspacePath(projectDir + "/" + p)
		if err != nil {
			return nil, false
		}
		mu.Lock()
		defer mu.Unlock()
		if loads >= wasbasMaxAssetLoads {
			return nil, false
		}
		loads++
		f, entry, _, err := svc.OpenPreviewFile(ctx, file)
		if err != nil {
			return nil, false
		}
		defer f.Close()
		if entry.Size > wasbasMaxAssetBytes || total+entry.Size > wasbasMaxAssetTotal {
			return nil, false
		}
		data, err := io.ReadAll(io.LimitReader(f, wasbasMaxAssetBytes+1))
		if err != nil || len(data) > wasbasMaxAssetBytes || total+int64(len(data)) > wasbasMaxAssetTotal {
			return nil, false
		}
		total += int64(len(data))
		return data, true
	}
	return loader, release
}
