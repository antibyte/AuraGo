// Package wbapp implements bounded, portable services for WasBas players.
// It deliberately has no dependency on the AuraGo server or its credentials.
package wbapp

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"unicode/utf8"

	"aurago/internal/fileutil"
	"aurago/internal/wasbas/host"
)

type Request struct {
	Op   string   `json:"op"`
	Args []string `json:"args"`
}
type Reply struct {
	Value string `json:"value,omitempty"`
	Error string `json:"error,omitempty"`
}
type Info struct {
	Mode         string   `json:"mode"`
	User         string   `json:"user"`
	Role         string   `json:"role"`
	Capabilities []string `json:"capabilities"`
	Voice        string   `json:"voice,omitempty"`
}

func (r Request) Capability() string {
	for _, s := range host.Services {
		if s.Job && r.Op == s.Name && len(r.Args) == len(s.Args) {
			for _, a := range r.Args {
				if len(a) > 1500000 {
					return ""
				}
			}
			return s.Capability
		}
	}
	return ""
}
func Fail(code string) Reply { return Reply{Error: code} }
func JSON(v any) Reply {
	b, err := json.Marshal(v)
	if err != nil || len(b) > 1500000 {
		return Fail("too_large")
	}
	return Reply{Value: string(b)}
}
func Key() string {
	var b [24]byte
	if _, err := rand.Read(b[:]); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b[:])
}

// Store names are derived by the parent from the authenticated identity.
// No path supplied by BASIC is ever joined directly to an OS filename.
type Store struct {
	Dir                      string
	Assets                   map[string][]byte
	Schema                   Schema
	Allow                    func(string) bool
	MaxFile, MaxDB, MaxTotal int64
}

func (s Store) limits() Store {
	if s.MaxFile <= 0 || s.MaxFile > 1<<20 {
		s.MaxFile = 1 << 20
	}
	if s.MaxDB <= 0 || s.MaxDB > 32<<20 {
		s.MaxDB = 16 << 20
	}
	if s.MaxTotal <= 0 || s.MaxTotal > 1<<30 {
		s.MaxTotal = 64 << 20
	}
	return s
}
func (s Store) Can(c string) bool { return s.Allow != nil && s.Allow(c) }

var locks [64]sync.Mutex

func (s Store) lock() func() {
	var n uint32
	for _, c := range strings.ToLower(filepath.Clean(s.Dir)) {
		n = n*31 + uint32(c)
	}
	m := &locks[n%64]
	m.Lock()
	return m.Unlock
}

func local(p string) bool {
	if len(p) > 240 || !fs.ValidPath(p) || strings.ContainsAny(p, "\\:\x00") || !filepath.IsLocal(p) {
		return false
	}
	for _, part := range strings.Split(p, "/") {
		if strings.HasPrefix(part, ".") || strings.HasSuffix(part, ".") || strings.TrimSpace(part) != part || len(part) > 128 {
			return false
		}
		for _, c := range part {
			if c < 32 || strings.ContainsRune("<>\"|?*", c) {
				return false
			}
		}
		base, _, _ := strings.Cut(strings.ToUpper(part), ".")
		base = strings.TrimSpace(base)
		switch base {
		case "NUL", "AUX", "PRN", "CON", "CONIN$", "CONOUT$":
			return false
		}
		if (strings.HasPrefix(base, "COM") || strings.HasPrefix(base, "LPT")) && utf8.RuneCountInString(base) == 4 && strings.Contains("0123456789¹²³", base[3:]) {
			return false
		}
	}
	return true
}

var denied = errors.New("access denied")

func projectPath(name string, write bool) (string, error) {
	if name == "" {
		name = "data"
	}
	if !local(name) {
		return "", denied
	}
	if name == "assets" || strings.HasPrefix(name, "assets/") {
		if write {
			return "", denied
		}
	} else if name != "data" && !strings.HasPrefix(name, "data/") {
		name = "data/" + name
	}
	switch strings.ToLower(path.Ext(name)) {
	case ".bas", ".sqlite", ".db", ".sqlite3":
		return "", denied
	}
	if strings.EqualFold(path.Base(name), "wasbas.json") {
		return "", denied
	}
	return name, nil
}

// OpenDir verifies the operator-selected path before granting a rooted handle.
// Subsequent paths are walked one component at a time beneath it.
func OpenDir(dir string) (*os.Root, error) {
	full, err := filepath.Abs(dir)
	if err != nil {
		return nil, err
	}
	// The absolute project directory is chosen by the trusted parent.
	// Windows restricts reopening a volume root through an at-handle.
	var target os.FileInfo
	for cur := full; ; cur = filepath.Dir(cur) {
		st, e := os.Lstat(cur)
		if e != nil {
			return nil, e
		}
		if !st.IsDir() || st.Mode()&os.ModeSymlink != 0 {
			return nil, denied
		}
		if cur == full {
			target = st
		}
		if cur == filepath.Dir(cur) {
			break
		}
	}
	r, e := os.OpenRoot(full)
	if e != nil {
		return nil, e
	}
	after, e := r.Stat(".")
	if e != nil || !os.SameFile(target, after) {
		r.Close()
		return nil, denied
	}
	return r, nil
}
func descend(root *os.Root, sub string, create bool) (*os.Root, error) {
	r, err := root.OpenRoot(".")
	if err != nil {
		return nil, err
	}
	if sub == "." || sub == "" {
		return r, nil
	}
	for _, name := range strings.Split(sub, "/") {
		if name == "." || name == ".." || name == "" {
			r.Close()
			return nil, denied
		}
		st, e := r.Lstat(name)
		if create && errors.Is(e, fs.ErrNotExist) {
			if e = r.Mkdir(name, 0700); e == nil {
				st, e = r.Lstat(name)
			}
		}
		if e != nil {
			r.Close()
			return nil, e
		}
		if !st.IsDir() || st.Mode()&os.ModeSymlink != 0 {
			r.Close()
			return nil, denied
		}
		next, e := r.OpenRoot(name)
		r.Close()
		if e != nil {
			return nil, e
		}
		after, e := next.Stat(".")
		if e != nil || !os.SameFile(st, after) {
			next.Close()
			return nil, denied
		}
		r = next
	}
	return r, nil
}

func read(r *os.Root, name string, limit int64) ([]byte, error) {
	before, err := r.Lstat(name)
	if err != nil {
		return nil, err
	}
	if !before.Mode().IsRegular() || before.Size() > limit {
		return nil, denied
	}
	f, err := r.Open(name)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || !os.SameFile(before, st) || !singleLink(f, st) {
		return nil, denied
	}
	b, err := io.ReadAll(io.LimitReader(f, limit+1))
	if int64(len(b)) > limit {
		return nil, denied
	}
	return b, err
}

func usage(root *os.Root) (int64, int, error) {
	var bytes int64
	var count int
	var scan func(*os.Root, int) error
	scan = func(r *os.Root, depth int) error {
		if depth > 64 {
			return denied
		}
		f, err := r.Open(".")
		if err != nil {
			return err
		}
		defer f.Close()
		entries, err := f.ReadDir(4097 - count)
		if err != nil && err != io.EOF {
			return err
		}
		count += len(entries)
		if count > 4096 {
			return denied
		}
		for _, e := range entries {
			st, err := r.Lstat(e.Name())
			if err != nil {
				return err
			}
			if st.IsDir() {
				child, err := descend(r, e.Name(), false)
				if err != nil {
					return err
				}
				err = scan(child, depth+1)
				child.Close()
				if err != nil {
					return err
				}
			} else if st.Mode().IsRegular() {
				bytes += st.Size()
			} else {
				return denied
			}
		}
		return nil
	}
	for _, sub := range []string{"data", ".wasbas/db"} {
		dir, err := descend(root, sub, false)
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return 0, 0, err
		}
		err = scan(dir, 0)
		dir.Close()
		if err != nil {
			return 0, 0, err
		}
	}
	return bytes, count, nil
}

func (s Store) write(ctx context.Context, root, r *os.Root, name string, b []byte, exclusive bool) Reply {
	n, count, err := usage(root)
	if err != nil {
		return Fail("quota")
	}
	if st, e := r.Lstat(name); e == nil {
		if exclusive || !st.Mode().IsRegular() {
			return Fail("conflict")
		}
		if _, err := read(r, name, max(s.MaxDB, s.MaxFile)); err != nil {
			return Fail("denied")
		}
		n -= st.Size()
	} else if !errors.Is(e, fs.ErrNotExist) || count >= 4096 {
		return Fail("quota")
	}
	if n+int64(len(b)) > s.MaxTotal {
		return Fail("quota")
	}
	tmp := ".write-" + Key()
	f, e := r.OpenFile(tmp, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if e != nil {
		return Fail("write_failed")
	}
	defer r.Remove(tmp)
	if _, e = f.Write(b); e == nil {
		e = f.Sync()
	}
	ce := f.Close()
	if e != nil || ce != nil || ctx.Err() != nil {
		return Fail("write_failed")
	}
	if exclusive {
		e = fileutil.PublishContext(ctx, func() error { return r.Link(tmp, name) })
	} else {
		e = fileutil.RenameRootContext(ctx, r, tmp, name)
	}
	if e != nil {
		return Fail("write_failed")
	}
	return JSON(len(b))
}

func (s Store) Document(ctx context.Context, p string, b []byte) Reply {
	s = s.limits()
	if !s.Can("files.write") || len(b) > 16<<20 {
		return Fail("denied")
	}
	name, e := projectPath(p, true)
	if e != nil || name == "data" {
		return Fail("bad_path")
	}
	defer s.lock()()
	root, e := OpenDir(s.Dir)
	if e != nil {
		return Fail("bad_path")
	}
	defer root.Close()
	r, e := descend(root, path.Dir(name), true)
	if e != nil {
		return Fail("bad_path")
	}
	defer r.Close()
	res := s.write(ctx, root, r, path.Base(name), b, true)
	if res.Error == "" {
		res.Value = name
	}
	return res
}

func (s Store) Do(ctx context.Context, q Request) Reply {
	s = s.limits()
	cap := q.Capability()
	if cap == "" || !s.Can(cap) || ctx.Err() != nil {
		return Fail("denied")
	}
	defer s.lock()()
	root, err := OpenDir(s.Dir)
	if err != nil {
		return Fail("bad_path")
	}
	defer root.Close()
	if strings.HasPrefix(cap, "database.") {
		return s.database(ctx, root, q)
	}
	if !strings.HasPrefix(cap, "files.") {
		return Fail("unavailable")
	}
	writing := cap != "files.read"
	name, e := projectPath(q.Args[0], writing)
	if e != nil {
		return Fail("bad_path")
	}
	if s.Assets != nil && (name == "assets" || strings.HasPrefix(name, "assets/")) {
		return s.asset(q, name)
	}
	if q.Op == "folder_create" || q.Op == "file_list" {
		if writing {
			_, count, e := usage(root)
			if e != nil || count+1+strings.Count(name, "/") > 4096 {
				return Fail("quota")
			}
		}
		dir, e := descend(root, name, writing)
		if errors.Is(e, fs.ErrNotExist) && !writing {
			return Reply{Value: "[]"}
		}
		if e != nil {
			return Fail("bad_path")
		}
		defer dir.Close()
		if writing {
			return Reply{Value: "true"}
		}
		f, e := dir.Open(".")
		if e != nil {
			return Fail("bad_path")
		}
		defer f.Close()
		entries, e := f.ReadDir(4097)
		if e != nil && e != io.EOF || len(entries) > 4096 {
			return Fail("quota")
		}
		names := []string{}
		for _, v := range entries {
			if _, e := projectPath(name+"/"+v.Name(), false); e == nil && v.Type()&os.ModeSymlink == 0 {
				names = append(names, v.Name())
			}
		}
		return JSON(names)
	}
	if name == "data" || name == "assets" {
		return Fail("bad_path")
	}
	folder := path.Dir(name)
	if writing && cap == "files.write" {
		_, count, e := usage(root)
		if e != nil || count+strings.Count(name, "/") > 4096 {
			return Fail("quota")
		}
	}
	r, e := descend(root, folder, cap == "files.write")
	if e != nil {
		if q.Op == "file_exists" && errors.Is(e, fs.ErrNotExist) {
			return JSON(false)
		}
		return Fail("bad_path")
	}
	defer r.Close()
	base := path.Base(name)
	b, e := read(r, base, s.MaxFile)
	if e != nil && !errors.Is(e, fs.ErrNotExist) {
		return Fail("denied")
	}
	if q.Op == "file_exists" {
		return JSON(e == nil)
	}
	if !writing {
		if e != nil {
			return Fail("not_found")
		}
		return fileResult(q.Op, b)
	}
	if q.Op == "file_delete" {
		if e != nil || fileutil.PublishContext(ctx, func() error { return r.Remove(base) }) != nil {
			return Fail("delete_failed")
		}
		return Reply{Value: "true"}
	}
	data := []byte(q.Args[1])
	if q.Op == "file_write_bytes" {
		data, e = base64.StdEncoding.Strict().DecodeString(q.Args[1])
		if e != nil {
			return Fail("bad_base64")
		}
	}
	if q.Op == "file_append" {
		data = append(b, data...)
	}
	if int64(len(data)) > s.MaxFile {
		return Fail("too_large")
	}
	return s.write(ctx, root, r, base, data, false)
}
func fileResult(op string, b []byte) Reply {
	if op == "file_read_bytes" {
		return Reply{Value: base64.StdEncoding.EncodeToString(b)}
	}
	if !utf8.Valid(b) {
		return Fail("not_utf8")
	}
	return Reply{Value: string(b)}
}
func (s Store) asset(q Request, name string) Reply {
	if q.Op == "file_list" {
		names := []string{}
		for k := range s.Assets {
			if path.Dir(k) == name {
				names = append(names, path.Base(k))
			}
		}
		return JSON(names)
	}
	b, ok := s.Assets[name]
	if q.Op == "file_exists" {
		return JSON(ok)
	}
	if !ok {
		return Fail("not_found")
	}
	if int64(len(b)) > s.MaxFile {
		return Fail("too_large")
	}
	return fileResult(q.Op, b)
}
