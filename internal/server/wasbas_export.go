package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/phonon"
	"aurago/internal/security"
	"aurago/internal/wasbas/service"
	"aurago/internal/wbapp"
)

// Linked into signed release builds by scripts/make_release.ps1.
var wasbasRuntimePins string
var wbTarget = regexp.MustCompile("^(windows|darwin|linux)_(amd64|arm64)$")
var wbVersion = regexp.MustCompile("^v?[a-zA-Z0-9][a-zA-Z0-9_.-]{0,80}$")
var wbExportSlot = make(chan struct{}, 1)

// wasbasExportReadTimeout bounds the whole request body read while the export slot is held (a variable for tests).
var wasbasExportReadTimeout = 10 * time.Minute

// wasbasExportArchiveLimit is the size of app.wbpack that an export may hand out (a variable for tests).
var wasbasExportArchiveLimit = wbapp.MaxArchive
var errWBRuntime = errors.New("runtime_unavailable")

func wasbasRuntime(ctx context.Context, dir, target string, network bool) ([]byte, error) {
	pins := wasbasRuntimePins
	// Local development may supply independently pinned prebuilt files only.
	if pins == "" {
		pins = os.Getenv("WASBAS_RUNTIME_PINS")
		network = false
	}
	list := strings.Split(pins, ",")
	if !wbTarget.MatchString(target) || !wbVersion.MatchString(list[0]) {
		return nil, errWBRuntime
	}
	want := ""
	for _, pair := range list[1:] {
		k, v, _ := strings.Cut(pair, "=")
		if k == target {
			want = v
		}
	}
	if len(want) != 64 {
		return nil, errWBRuntime
	}
	name := "wasbas-server_" + target
	if strings.HasPrefix(target, "windows") {
		name += ".exe"
	}
	cache := filepath.Join(dir, "wasbas-runtimes", list[0])
	if os.MkdirAll(cache, 0700) != nil {
		return nil, errWBRuntime
	}
	root, e := wbapp.OpenDir(cache)
	if e != nil {
		return nil, errWBRuntime
	}
	defer root.Close()
	const limit = 96 << 20
	if stat, e := root.Lstat(name); e == nil {
		if !stat.Mode().IsRegular() || stat.Size() > limit {
			return nil, errWBRuntime
		}
		data, e := root.ReadFile(name)
		if e != nil || len(data) == 0 || wbapp.Digest(data) != want {
			return nil, errWBRuntime
		}
		return data, nil
	}
	if !network {
		return nil, errWBRuntime
	}
	url := "https://github.com/antibyte/AuraGo/releases/download/" + list[0] + "/" + name
	req, e := http.NewRequestWithContext(ctx, "GET", url, nil)
	if e != nil {
		return nil, errWBRuntime
	}
	resp, e := security.NewPublicHTTPClient(2 * time.Minute).Do(req)
	if e != nil {
		return nil, errWBRuntime
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return nil, errWBRuntime
	}
	data, e := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if e != nil || len(data) == 0 || len(data) > limit || wbapp.Digest(data) != want {
		return nil, errWBRuntime
	}
	tmp := ".runtime-" + wbapp.Key()
	defer root.Remove(tmp)
	if e = root.WriteFile(tmp, data, 0600); e != nil || root.Rename(tmp, name) != nil {
		return nil, errWBRuntime
	}
	return data, nil
}

const wasbasExportModelsLimit = 256

// wasbasExportSpeechLimit bounds the "speech" part: a JSON array of up to wbapp.MaxSpeechVoices catalogue voice IDs.
const wasbasExportSpeechLimit = 2048

var errWasBasModelMissing = errors.New("model_missing")

// validWasBasExportModels parses the "models" part: a JSON array of 1 to 3 unique
// catalogue names. Nothing is opened here; a name never becomes a path by itself.
func validWasBasExportModels(raw []byte, out *[]string) bool {
	var list []string
	if json.Unmarshal(raw, &list) != nil || len(list) < 1 || len(list) > 3 {
		return false
	}
	seen := map[string]bool{}
	for _, name := range list {
		if _, ok := wbapp.ModelLookup(name); !ok || seen[name] {
			return false
		}
		seen[name] = true
	}
	*out = list
	return true
}

// wasbasExportModelBytes returns the exact pinned bytes of one model: the test seam, else the
// verified store file. A wrong size or digest counts as missing.
func (s *Server) wasbasExportModelBytes(cfg *config.Config, name string) ([]byte, error) {
	pin, ok := wbapp.ModelLookup(name)
	if !ok {
		return nil, errWasBasModelMissing
	}
	var data []byte
	if s.wasbasExportModel != nil {
		var e error
		if data, e = s.wasbasExportModel(name); e != nil {
			return nil, errWasBasModelMissing
		}
	} else {
		store := s.wasbasModelStore(cfg.Directories.DataDir)
		if store == nil {
			return nil, errWasBasModelMissing
		}
		f, e := store.Open(name)
		if e != nil {
			return nil, errWasBasModelMissing
		}
		defer f.Close()
		if data, e = io.ReadAll(io.LimitReader(f, pin.Size+1)); e != nil {
			return nil, errWasBasModelMissing
		}
	}
	if int64(len(data)) != pin.Size || wbapp.Digest(data) != pin.SHA256 {
		return nil, errWasBasModelMissing
	}
	return data, nil
}

// validWasBasExportVoices parses the "speech" part (speech P3): a JSON array of 1 to wbapp.MaxSpeechVoices unique
// catalogue voice IDs. Nothing is opened here; an ID never becomes a path by itself.
func validWasBasExportVoices(raw []byte, out *[]string) bool {
	var list []string
	if json.Unmarshal(raw, &list) != nil || len(list) < 1 || len(list) > wbapp.MaxSpeechVoices {
		return false
	}
	seen := map[string]bool{}
	for _, id := range list {
		if _, ok := wbapp.SpeechVoiceLookup(id); !ok || seen[id] {
			return false
		}
		seen[id] = true
	}
	*out = list
	return true
}

// wasbasExportSpeechFiles reads the Phonon model files and the listed voices from phonon.Root() and the data
// directory. Every file must have its pinned size and SHA-256; anything else counts as missing.
func wasbasExportSpeechFiles(dataDir string, voices []string) ([]wbapp.SpeechFile, error) {
	root := phonon.Root()
	var out []wbapp.SpeechFile
	readPinned := func(name, path string) error {
		pin, ok := wbapp.SpeechPin(name)
		if !ok {
			return errWasBasModelMissing
		}
		f, e := os.Open(path)
		if e != nil {
			return errWasBasModelMissing
		}
		defer f.Close()
		data, e := io.ReadAll(io.LimitReader(f, pin.Size+1))
		if e != nil || int64(len(data)) != pin.Size || wbapp.Digest(data) != pin.SHA256 {
			return errWasBasModelMissing
		}
		out = append(out, wbapp.SpeechFile{Name: name, Data: data})
		return nil
	}
	for _, f := range wbapp.SpeechModelFiles() {
		path, _, e := phonon.ModelPath(root, f.Name)
		if e != nil || readPinned(f.Name, path) != nil {
			return nil, errWasBasModelMissing
		}
	}
	for _, id := range voices {
		path, e := phonon.VoicePath(root, dataDir, id)
		if e != nil || readPinned("voices/"+id+".safetensors", path) != nil {
			return nil, errWasBasModelMissing
		}
	}
	return out, nil
}

// writeWasBasModelMissing answers 409 {"error":"model_missing","name":name}: a model the export needs (or phonon,
// the speech files) is not on this server.
func writeWasBasModelMissing(w http.ResponseWriter, name string) {
	body, _ := json.Marshal(map[string]string{"error": "model_missing", "name": name})
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(409)
	_, _ = w.Write(body)
}

func handleWasBasExport(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasHostAllowed(s, w, r) || !checkDesktopOperation(s, w, r, desktopWrite) {
			return
		}
		select {
		case wbExportSlot <- struct{}{}:
			defer func() { <-wbExportSlot }()
		default:
			writeWasBasError(w, 429, "busy", "")
			return
		}
		// The slot is held while the body is read: a trickled upload must not hold it for ever.
		if e := http.NewResponseController(w).SetReadDeadline(time.Now().Add(wasbasExportReadTimeout)); e != nil && s.Logger != nil {
			s.Logger.Warn("WasBas export: the read deadline could not be set", "error", e)
		}
		target := r.URL.Query().Get("target")
		if r.URL.Query().Get("format") == "native" {
			serveWasBasNative(w, r, target)
			return
		}
		r.Body = http.MaxBytesReader(w, r.Body, wbapp.MaxPage+wasbasProjectBodyLimit+8192)
		reader, e := r.MultipartReader()
		if !wbTarget.MatchString(target) || e != nil {
			writeWasBasError(w, 400, "invalid_export", "")
			return
		}
		read := func(name string, maxBytes int64) []byte {
			part, e := reader.NextPart()
			if e != nil || part.FormName() != name {
				return nil
			}
			data, e := io.ReadAll(io.LimitReader(part, maxBytes+1))
			if e != nil || int64(len(data)) > maxBytes {
				return nil
			}
			return data
		}
		var files []service.File
		if json.Unmarshal(read("files", wasbasProjectBodyLimit), &files) != nil {
			writeWasBasError(w, 400, "invalid_files", "")
			return
		}
		d, e := wbapp.Compile(r.Context(), files)
		if e != nil {
			writeWasBasError(w, 400, "invalid_backend", e.Error())
			return
		}
		page := read("page", wbapp.MaxPage)
		var names, voices []string
		part, e := reader.NextPart()
		if e == nil && part.FormName() == "models" {
			// The optional part "models" follows the page.
			raw, re := io.ReadAll(io.LimitReader(part, wasbasExportModelsLimit+1))
			if re != nil || len(raw) > wasbasExportModelsLimit || !validWasBasExportModels(raw, &names) {
				writeWasBasError(w, 400, "invalid_models", "")
				return
			}
			part, e = reader.NextPart()
		}
		if e == nil && part.FormName() == "speech" {
			// The optional part "speech" (the voice IDs of an export with speech, speech P3) follows the models.
			raw, re := io.ReadAll(io.LimitReader(part, wasbasExportSpeechLimit+1))
			if re != nil || len(raw) > wasbasExportSpeechLimit || !validWasBasExportVoices(raw, &voices) {
				writeWasBasError(w, 400, "invalid_speech", "")
				return
			}
			_, e = reader.NextPart()
		}
		if e != io.EOF {
			writeWasBasError(w, 400, "invalid_export", "")
			return
		}
		cfg := s.ConfigSnapshot()
		if cfg == nil || !cfg.VirtualDesktop.Enabled {
			w.WriteHeader(403)
			return
		}
		var modelFiles []wbapp.ModelFile
		for _, name := range names {
			data, e := s.wasbasExportModelBytes(cfg, name)
			if e != nil {
				writeWasBasModelMissing(w, name)
				return
			}
			modelFiles = append(modelFiles, wbapp.ModelFile{Name: name, Data: data})
		}
		var speechFiles []wbapp.SpeechFile
		if len(voices) > 0 {
			if speechFiles, e = wasbasExportSpeechFiles(cfg.Directories.DataDir, voices); e != nil {
				writeWasBasModelMissing(w, "phonon")
				return
			}
		}
		pack, e := wbapp.PackApp(page, d, modelFiles, speechFiles)
		if e != nil {
			writeWasBasError(w, 400, "invalid_package", "")
			return
		}
		// The server refuses a larger package at start-up (wbapp.LoadPackage): refuse it here, where the user can act.
		if len(pack) > wasbasExportArchiveLimit {
			writeWasBasError(w, 413, "package_too_large", fmt.Sprintf("package too large: %d bytes, the limit is %d bytes", len(pack), wasbasExportArchiveLimit))
			return
		}
		binary, e := wasbasRuntime(r.Context(), cfg.Directories.DataDir, target, cfg.Agent.AllowNetworkRequests)
		if e != nil {
			writeWasBasError(w, 503, "runtime_unavailable", "")
			return
		}
		grants := map[string]bool{}
		for _, a := range d.Actions {
			for _, c := range a.Grants {
				if len(c) < 48 && regexp.MustCompile("^[a-z_.]+$").MatchString(c) {
					grants[c] = true
				}
			}
		}
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Disposition", "attachment; filename=WasBas.zip")
		w.Header().Set("X-WasBas-SHA256", wbapp.Digest(pack))
		w.Header().Set("X-WasBas-Grants", strings.Join(slices.Sorted(maps.Keys(grants)), ", "))
		if e = wbapp.Download(w, strings.HasPrefix(target, "windows_"), binary, pack); e != nil && s.Logger != nil {
			s.Logger.Warn("WasBas export interrupted")
		}
	}
}
