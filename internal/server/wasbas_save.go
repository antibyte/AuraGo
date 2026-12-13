package server

// GET and PUT /api/wasbas/save?root=WasBas/<project> (P4c Part 0 section 8.6, Part K) keep a program's store,
// {"version":1,"data":{...},"files":{...}} (host.Store, P4b-29), in <project>/.wasbas/save/store.json below the
// desktop workspace. The IDE loads it before a run and saves each wb:store that the runner posts. GET is a read
// like every other WasBas route. PUT is a desktop write like the desktop file routes: a session or a
// desktop:write token, refused on a read-only desktop, behind the global CSRF origin check, and published
// through the publication gate of the request's desktop run.
//
// Security (P4c section 2 exit 6):
//   - root is exactly WasBas/<name> by the asset route's rule (validWasBasAssetPath) plus filepath.Localize;
//     the rest of the path is fixed, so no part of a body ever becomes a path;
//   - GET opens the file with openRegularFileInRoot (no link anywhere on the path, regular files only); PUT
//     checks every folder on the way with Lstat through an os.Root of the workspace and accepts only real
//     directories (no symlink, no junction, no file); os.Root keeps every access inside the workspace;
//   - a PUT body is capped at 8 MiB before decoding and decoded strictly (one object, no unknown field, string
//     values only); then version 1 and host.Store.Check (data keys, file names, quota) must pass;
//   - the file is written to a fresh temporary file in the save folder (O_EXCL, mode 0o600), synced and renamed
//     over store.json; created folders get mode 0o700;
//   - no answer and no log line carries store content.

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"aurago/internal/desktop"
	"aurago/internal/fileutil"
	"aurago/internal/wasbas/host"
)

const (
	wasbasSavePath = "/api/wasbas/save"

	// wasbasSaveLimit bounds a PUT body and the stored file (section 8.6): a full store of 1 Mi UTF-16 units
	// plus JSON escapes and structure.
	wasbasSaveLimit = 8 << 20

	// wasbasSaveDir is the store's folder below the project folder, wasbasSaveFile its file name (J.11).
	wasbasSaveDir  = ".wasbas/save"
	wasbasSaveFile = "store.json"
)

// errWasBasSaveFolder: the project folder is missing, or a folder on the way is a link, a junction or a file,
// or cannot be created; the handler answers 404 not_found. The other errors mark a saved file that GET
// refuses; errWasBasStoreVer is also the message of a PUT with another version.
var (
	errWasBasSaveFolder = errors.New("wasbas save: no real folder for the store")
	errWasBasStoreSize  = errors.New("wasbas save: the saved file is larger than 8 MiB")
	errWasBasStoreExtra = errors.New("wasbas save: data after the store")
	errWasBasStoreVer   = errors.New("the store version must be 1")
)

// wasbasStoreBody is the JSON form of a store (J.11). host.Store is embedded, so "data" and "files" sit next
// to "version".
type wasbasStoreBody struct {
	Version int `json:"version"`
	host.Store
}

// handleWasBasSave serves GET and PUT /api/wasbas/save?root=WasBas/<name>. GET answers 200 with the store, the
// empty store when none is saved yet. PUT takes the store as its body and answers 204. Errors are
// {"error":code}: 400 bad_path, invalid_json or invalid_store; 403 from the desktop gate; 404 not_found
// (desktop off, or no real project folder for a PUT); 405 (Allow: GET, PUT); 409 invalid_store when the saved
// file is damaged; 413 too_large; 500 internal.
func handleWasBasSave(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasSaveAllow(s, w, r) {
			return
		}
		root := r.URL.Query().Get("root")
		if !validWasBasSaveRoot(root) && !desktop.IsWasBasDataRoot(root) {
			writeWasBasError(w, http.StatusBadRequest, "bad_path", "")
			return
		}
		dir, ok := wasbasDesktopDir(s)
		if !ok {
			writeWasBasError(w, http.StatusNotFound, "not_found", "")
			return
		}
		if r.Method == http.MethodGet {
			getWasBasStore(w, dir, root)
			return
		}
		putWasBasStore(s, w, r, dir, root)
	}
}

// wasbasSaveAllow gates the route like the desktop file routes (desktopMethodScope, desktopMethodOperation):
// GET needs a session or desktop:read and the read operation; PUT a session or desktop:write and the write
// operation, which refuses a read-only desktop and gives the request context the run's publication gate. Any
// other method is authenticated like the WasBas reads, then answered 405 with Allow: GET, PUT.
func wasbasSaveAllow(s *Server, w http.ResponseWriter, r *http.Request) bool {
	if r.Method != http.MethodGet && r.Method != http.MethodPut {
		wasbasAllow(s, w, r, http.MethodGet, http.MethodPut)
		return false
	}
	return requireDesktopOperation(s, w, r, desktopMethodScope(r.Method), desktopMethodOperation(r.Method))
}

// validWasBasSaveRoot accepts exactly a project folder WasBas/<name>: the part of a path that
// validWasBasAssetPath accepts in front of "/assets/...", so both routes share one rule. The store path below
// it must also pass filepath.Localize (on Windows that refuses reserved names such as CON).
func validWasBasSaveRoot(root string) bool {
	if strings.Count(root, "/") != 1 || !validWasBasAssetPath(root+"/assets/x") {
		return false
	}
	_, err := filepath.Localize(wasbasStoreRel(root))
	return err == nil
}

// wasbasStoreRel is the slash path of the store file below the workspace.
func wasbasStoreRel(root string) string {
	return root + "/" + wasbasSaveDir + "/" + wasbasSaveFile
}

// getWasBasStore answers GET. A file that is missing, or that openRegularFileInRoot refuses (a link on the
// way, not a regular file), is the empty store. A file over the limit or one that fails the PUT checks
// answers 409 invalid_store without its content.
func getWasBasStore(w http.ResponseWriter, dir, root string) {
	body, err := readWasBasStore(dir, root)
	if errors.Is(err, fs.ErrNotExist) {
		body, err = &wasbasStoreBody{Version: host.StoreVersion}, nil
	}
	if err != nil {
		writeWasBasError(w, http.StatusConflict, "invalid_store", "The saved store is damaged.")
		return
	}
	body.fill()
	writeWasBasJSON(w, http.StatusOK, body)
}

// readWasBasStore reads and checks the saved file. Every failure to open it is fs.ErrNotExist.
func readWasBasStore(dir, root string) (*wasbasStoreBody, error) {
	f, info, err := openRegularFileInRoot(dir, wasbasStoreRel(root))
	if err != nil {
		return nil, err
	}
	defer f.Close()
	if info.Size() > wasbasSaveLimit {
		return nil, errWasBasStoreSize
	}
	data, err := io.ReadAll(io.LimitReader(f, wasbasSaveLimit+1))
	if err != nil {
		return nil, err
	}
	if len(data) > wasbasSaveLimit {
		return nil, errWasBasStoreSize
	}
	var body wasbasStoreBody
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&body); err != nil {
		return nil, err
	}
	if err := dec.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		return nil, errWasBasStoreExtra
	}
	if err := checkWasBasStore(&body); err != nil {
		return nil, err
	}
	return &body, nil
}

// checkWasBasStore is the store rule of J.11: version 1 and host.Store.Check (data keys of 1 to 64 units, file
// names in stored form, the quota). Its errors quote no key, name or value.
func checkWasBasStore(b *wasbasStoreBody) error {
	if b.Version != host.StoreVersion {
		return errWasBasStoreVer
	}
	return b.Store.Check()
}

// fill writes nil maps as {} (J.11).
func (b *wasbasStoreBody) fill() {
	if b.Data == nil {
		b.Data = map[string]string{}
	}
	if b.Files == nil {
		b.Files = map[string]string{}
	}
}

// putWasBasStore answers PUT: decode (8 MiB, strict), check, encode, write. Nothing touches the disk before
// the body has passed every check.
func putWasBasStore(s *Server, w http.ResponseWriter, r *http.Request, dir, root string) {
	var body wasbasStoreBody
	if !decodeWasBasJSON(w, r, &body, wasbasSaveLimit) {
		return
	}
	if err := checkWasBasStore(&body); err != nil {
		writeWasBasError(w, http.StatusBadRequest, "invalid_store", err.Error())
		return
	}
	body.fill()
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(&body); err != nil {
		writeWasBasError(w, http.StatusInternalServerError, "internal", "")
		return
	}
	if buf.Len() > wasbasSaveLimit {
		// GET must be able to read every file PUT writes; Go escapes U+2028 and U+2029, which a browser sends raw.
		writeWasBasError(w, http.StatusRequestEntityTooLarge, "too_large", "")
		return
	}
	err := writeWasBasStore(r.Context(), dir, root, buf.Bytes())
	if errors.Is(err, errWasBasSaveFolder) {
		writeWasBasError(w, http.StatusNotFound, "not_found", "")
		return
	}
	if err != nil {
		if s.Logger != nil {
			s.Logger.Warn("wasbas: saving a program store failed", "root", root, "error", err)
		}
		writeWasBasError(w, http.StatusInternalServerError, "internal", "The store could not be saved.")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusNoContent)
}

// writeWasBasStore writes data to <root>/.wasbas/save/store.json through an os.Root of the workspace dir. The
// project folder must exist; .wasbas and save are created with mode 0o700 when missing. Every folder on the
// way must be a real directory by Lstat (no symlink, no junction, no file); otherwise, or when a folder cannot
// be created, it returns errWasBasSaveFolder. The data goes to a fresh temporary file in the save folder
// (O_EXCL, mode 0o600), is synced, and is renamed over store.json with fileutil.RenameRootContext, which goes
// through the request's publication gate. The temporary file never outlives the call.
func writeWasBasStore(ctx context.Context, dir, root string, data []byte) error {
	rt, err := os.OpenRoot(dir)
	if err != nil {
		return errWasBasSaveFolder
	}
	defer rt.Close()
	folder := root + "/" + wasbasSaveDir
	segs := strings.Split(folder, "/") // WasBas, <name>, .wasbas, save
	for i := range segs {
		p := strings.Join(segs[:i+1], "/")
		if i >= 2 {
			_ = rt.Mkdir(p, 0o700) // an entry that exists already is checked below like any other
		}
		info, err := rt.Lstat(p)
		if err != nil || !info.IsDir() {
			return errWasBasSaveFolder
		}
	}
	temp := folder + "/.store-" + rand.Text() + ".tmp"
	f, err := rt.OpenFile(temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	defer rt.Remove(temp)
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	return fileutil.RenameRootContext(ctx, rt, temp, folder+"/"+wasbasSaveFile)
}
