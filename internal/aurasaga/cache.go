package aurasaga

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"aurago/internal/fileutil"
)

// cacheMaxEntryBytes is the largest clip the narration cache stores.
const cacheMaxEntryBytes = 8 << 20

// cacheEntry is one file of the narration cache.
type cacheEntry struct {
	ext  string
	size int64
	seq  uint64 // use order: a larger number was used more recently
}

// Cache is the disk cache of narration clips: files <dir>/<64 hex>.<ext>, least recently used out
// first once the total passes the cap.
type Cache struct {
	dir string
	cap int64

	mu     sync.Mutex
	loaded bool
	index  map[string]*cacheEntry
	total  int64
	seq    uint64
}

// NewCache makes a cache over dir with a byte cap. Nothing touches the disk until first use. A cap
// of 0 or less stores nothing.
func NewCache(dir string, capBytes int64) *Cache {
	return &Cache{dir: dir, cap: capBytes, index: map[string]*cacheEntry{}}
}

// CacheKey hashes every part with its length in front, so no two different lists give one key.
func CacheKey(parts ...string) string {
	h := sha256.New()
	for _, p := range parts {
		h.Write([]byte(strconv.Itoa(len(p))))
		h.Write([]byte{':'})
		h.Write([]byte(p))
	}
	return hex.EncodeToString(h.Sum(nil))
}

func cacheValidKey(key string) bool {
	if len(key) != 64 {
		return false
	}
	for _, r := range key {
		if (r < '0' || r > '9') && (r < 'a' || r > 'f') {
			return false
		}
	}
	return true
}

func cacheValidExt(ext string) bool {
	switch ext {
	case "mp3", "wav", "ogg", "flac":
		return true
	}
	return false
}

func (c *Cache) path(key, ext string) string { return filepath.Join(c.dir, key+"."+ext) }

// loadLocked creates the directory and builds the index once.
func (c *Cache) loadLocked() error {
	if c.loaded {
		return nil
	}
	if err := os.MkdirAll(c.dir, 0o700); err != nil {
		return fmt.Errorf("aurasaga cache: create directory: %w", err)
	}
	items, err := os.ReadDir(c.dir)
	if err != nil {
		return fmt.Errorf("aurasaga cache: read directory: %w", err)
	}
	type found struct {
		key, ext string
		size     int64
		mod      int64
	}
	var files []found
	for _, it := range items {
		name := it.Name()
		if it.IsDir() {
			continue
		}
		if strings.HasSuffix(name, ".tmp") {
			_ = os.Remove(filepath.Join(c.dir, name))
			continue
		}
		key, ext, ok := strings.Cut(name, ".")
		if !ok || !cacheValidKey(key) || !cacheValidExt(ext) {
			continue
		}
		info, err := it.Info()
		if err != nil {
			continue
		}
		files = append(files, found{key, ext, info.Size(), info.ModTime().UnixNano()})
	}
	sort.Slice(files, func(i, j int) bool {
		if files[i].mod != files[j].mod {
			return files[i].mod < files[j].mod
		}
		return files[i].key+files[i].ext < files[j].key+files[j].ext
	})
	for _, f := range files {
		if old, dup := c.index[f.key]; dup {
			_ = os.Remove(c.path(f.key, old.ext))
			c.total -= old.size
		}
		c.seq++
		c.index[f.key] = &cacheEntry{ext: f.ext, size: f.size, seq: c.seq}
		c.total += f.size
	}
	c.loaded = true
	c.evictLocked()
	return nil
}

func (c *Cache) dropLocked(key string) {
	if e, ok := c.index[key]; ok {
		c.total -= e.size
		delete(c.index, key)
	}
}

// evictLocked removes least recently used entries until the total is within the cap.
func (c *Cache) evictLocked() {
	if c.total <= c.cap {
		return
	}
	keys := make([]string, 0, len(c.index))
	for k := range c.index {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool { return c.index[keys[i]].seq < c.index[keys[j]].seq })
	for _, k := range keys {
		if c.total <= c.cap {
			return
		}
		e := c.index[k]
		_ = os.Remove(c.path(k, e.ext))
		c.dropLocked(k)
	}
}

// Get returns the bytes and the extension of an entry and marks it as just used. A file that is gone
// or unreadable is a miss.
func (c *Cache) Get(key string) ([]byte, string, bool) {
	if !cacheValidKey(key) {
		return nil, "", false
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.loadLocked() != nil {
		return nil, "", false
	}
	e, ok := c.index[key]
	if !ok {
		return nil, "", false
	}
	p := c.path(key, e.ext)
	data, err := os.ReadFile(p)
	if err != nil {
		c.dropLocked(key)
		return nil, "", false
	}
	c.seq++
	e.seq = c.seq
	e.size = int64(len(data))
	now := time.Now()
	_ = os.Chtimes(p, now, now)
	return data, e.ext, true
}

// Put stores a clip and evicts the least recently used entries down to the cap. A clip over 8 MiB or
// over the cap, and any clip when the cap is 0, is not stored and is not an error.
func (c *Cache) Put(key, ext string, data []byte) error {
	if !cacheValidKey(key) {
		return errors.New("aurasaga cache: invalid key")
	}
	if !cacheValidExt(ext) {
		return errors.New("aurasaga cache: invalid extension")
	}
	size := int64(len(data))
	if c.cap <= 0 || size > cacheMaxEntryBytes || size > c.cap {
		return nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := c.loadLocked(); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(c.dir, "put-*.tmp")
	if err != nil {
		return fmt.Errorf("aurasaga cache: create temp file: %w", err)
	}
	tmpName := tmp.Name()
	_, werr := tmp.Write(data)
	cerr := tmp.Close()
	if werr != nil || cerr != nil {
		_ = os.Remove(tmpName)
		return fmt.Errorf("aurasaga cache: write temp file: %w", errors.Join(werr, cerr))
	}
	if err := os.Chmod(tmpName, 0o600); err != nil {
		_ = os.Remove(tmpName)
		return fmt.Errorf("aurasaga cache: chmod temp file: %w", err)
	}
	if old, ok := c.index[key]; ok && old.ext != ext {
		_ = os.Remove(c.path(key, old.ext))
		c.dropLocked(key)
	}
	if err := fileutil.Rename(tmpName, c.path(key, ext)); err != nil {
		_ = os.Remove(tmpName)
		return fmt.Errorf("aurasaga cache: publish file: %w", err)
	}
	if old, ok := c.index[key]; ok {
		c.total -= old.size
	}
	c.seq++
	c.index[key] = &cacheEntry{ext: ext, size: size, seq: c.seq}
	c.total += size
	c.evictLocked()
	return nil
}
