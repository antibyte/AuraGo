### Task 4: Package `internal/aurasaga`: speech chunks, clip cache, daily counters, text store

The new package holds everything of this phase that needs no HTTP, and it has no package-level state: a handler owns the values it makes. This task writes the four small stores.

- `SpeechChunks` cuts a text into pieces a voice can take, at sentence ends, and never inside a word.
- `Cache` keeps spoken clips on disk under a 64-character hex key, with a byte cap; when the cap is reached the oldest clips go.
- `Usage` counts model calls and cloud voice characters per local day in one small JSON file. A file it cannot read blocks the day instead of resetting the counter: a broken file must not open the budget.
- `TextStore` keeps generated paragraphs for two hours under a random id, so that the narrator can read a generated text without the client ever sending text to the narrator endpoint.

Contract: sections 2.6 to 2.9 and 5.

**Files:**
- Test: `internal/aurasaga/speech_test.go`
- Test: `internal/aurasaga/cache_test.go`
- Test: `internal/aurasaga/usage_test.go`
- Test: `internal/aurasaga/aitext_test.go`
- Create: `internal/aurasaga/speech.go`
- Create: `internal/aurasaga/cache.go`
- Create: `internal/aurasaga/usage.go`
- Create: `internal/aurasaga/aitext.go`

- [ ] **Step 1: Write the failing tests**

File: `internal/aurasaga/speech_test.go`

```go
package aurasaga

import (
	"reflect"
	"strings"
	"testing"
)

func TestSpeechChunks(t *testing.T) {
	tests := []struct {
		name  string
		text  string
		limit int
		want  []string
	}{
		{"empty", "", 50, nil},
		{"blank", " \n\t ", 50, nil},
		{"joins short sentences", "Eins. Zwei! Drei?", 50, []string{"Eins. Zwei! Drei?"}},
		{"splits at the limit", "Eins. Zwei! Drei?", 11, []string{"Eins. Zwei!", "Drei?"}},
		{"ellipsis and abbreviation dots", "Er wartete... dann ging er. Ende", 20, []string{"Er wartete...", "dann ging er. Ende"}},
		{"long sentence at the last space", "aaa bbb ccc ddd", 8, []string{"aaa bbb", "ccc ddd"}},
		{"no space cuts hard", "abcdefghij", 4, []string{"abcd", "efgh", "ij"}},
		{"cjk ends need no space", "你好。再见！好", 4, []string{"你好。", "再见！", "好"}},
		{"cjk joined", "你好。再见！", 20, []string{"你好。 再见！"}},
		{"counts runes", "ääää ööö", 4, []string{"ääää", "ööö"}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := SpeechChunks(tc.text, tc.limit)
			if !reflect.DeepEqual(got, tc.want) {
				t.Fatalf("SpeechChunks(%q, %d) = %q, want %q", tc.text, tc.limit, got, tc.want)
			}
			if !reflect.DeepEqual(got, SpeechChunks(tc.text, tc.limit)) {
				t.Fatal("not deterministic")
			}
			for _, c := range got {
				if n := len([]rune(c)); n > tc.limit && !strings.Contains(c, " ") {
					t.Fatalf("chunk %q longer than the limit", c)
				}
			}
		})
	}
}
```

File: `internal/aurasaga/cache_test.go`

```go
package aurasaga

import (
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

func cacheTestKey(s string) string { return CacheKey("v1", s) }

func TestCachePutGetAndTouch(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "narration")
	c := NewCache(dir, 100)
	a, b, d := cacheTestKey("a"), cacheTestKey("b"), cacheTestKey("d")
	data := bytes.Repeat([]byte{1}, 40)
	for _, k := range []string{a, b} {
		if err := c.Put(k, "mp3", data); err != nil {
			t.Fatal(err)
		}
	}
	got, ext, ok := c.Get(a) // a is now the most recently used
	if !ok || ext != "mp3" || !bytes.Equal(got, data) {
		t.Fatalf("hit failed: ok=%v ext=%q", ok, ext)
	}
	if err := c.Put(d, "wav", data); err != nil { // 120 > 100: b goes, not a
		t.Fatal(err)
	}
	if _, _, ok := c.Get(b); ok {
		t.Fatal("least recently used entry survived")
	}
	for _, k := range []string{a, d} {
		if _, _, ok := c.Get(k); !ok {
			t.Fatalf("entry %s evicted", k[:6])
		}
	}
	if _, err := os.Stat(filepath.Join(dir, b+".mp3")); !os.IsNotExist(err) {
		t.Fatalf("evicted file still on disk: %v", err)
	}
	if fi, err := os.Stat(filepath.Join(dir, a+".mp3")); err != nil || (fi.Mode().Perm()&0o077 != 0 && os.PathSeparator == '/') {
		t.Fatalf("file mode: %v %v", fi, err)
	}
}

func TestCacheLimits(t *testing.T) {
	k := cacheTestKey("x")
	zero := NewCache(t.TempDir(), 0)
	if err := zero.Put(k, "mp3", []byte("abc")); err != nil {
		t.Fatal(err)
	}
	if _, _, ok := zero.Get(k); ok {
		t.Fatal("cap 0 stored an entry")
	}
	small := NewCache(t.TempDir(), 10)
	if err := small.Put(k, "mp3", make([]byte, 11)); err != nil {
		t.Fatal(err)
	}
	if _, _, ok := small.Get(k); ok {
		t.Fatal("entry over the cap was stored")
	}
	big := NewCache(t.TempDir(), 64<<20)
	if err := big.Put(k, "mp3", make([]byte, 8<<20+1)); err != nil {
		t.Fatal(err)
	}
	if _, _, ok := big.Get(k); ok {
		t.Fatal("entry over 8 MiB was stored")
	}
	if err := big.Put(k, "exe", []byte("x")); err == nil {
		t.Fatal("bad extension accepted")
	}
	if err := big.Put("../evil", "mp3", []byte("x")); err == nil {
		t.Fatal("bad key accepted")
	}
}

func TestCacheVanishedFileAndRestart(t *testing.T) {
	dir := t.TempDir()
	c := NewCache(dir, 1000)
	k, k2 := cacheTestKey("1"), cacheTestKey("2")
	if err := c.Put(k, "ogg", []byte("one")); err != nil {
		t.Fatal(err)
	}
	if err := c.Put(k2, "flac", []byte("two")); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(filepath.Join(dir, k+".ogg")); err != nil {
		t.Fatal(err)
	}
	if _, _, ok := c.Get(k); ok {
		t.Fatal("vanished file was a hit")
	}
	if err := os.WriteFile(filepath.Join(dir, "stale.tmp"), []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	again := NewCache(dir, 1000) // index is rebuilt from the directory
	if data, ext, ok := again.Get(k2); !ok || ext != "flac" || string(data) != "two" {
		t.Fatalf("restart lost the entry: %v %q", ok, ext)
	}
	if _, err := os.Stat(filepath.Join(dir, "stale.tmp")); !os.IsNotExist(err) {
		t.Fatalf("leftover tmp file not removed: %v", err)
	}
}

func TestCacheKeyLengthPrefix(t *testing.T) {
	if CacheKey("ab", "c") == CacheKey("a", "bc") {
		t.Fatal("different part lists collide")
	}
	if CacheKey("a", "") == CacheKey("a") {
		t.Fatal("an empty part is ignored")
	}
	if CacheKey("x", "y") != CacheKey("x", "y") || len(CacheKey("x")) != 64 {
		t.Fatal("key not stable or not 64 hex characters")
	}
}
```

File: `internal/aurasaga/usage_test.go`

```go
package aurasaga

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

type usageTestClock struct{ t time.Time }

func (c *usageTestClock) now() time.Time { return c.t }

func TestUsageReserveReleaseAndDayChange(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sub", "usage.json")
	clk := &usageTestClock{time.Date(2026, 12, 5, 10, 0, 0, 0, time.Local)}
	u := NewUsage(path, clk.now)
	if got := u.Left(UsageCalls, 3); got != 3 {
		t.Fatalf("missing file: left %d", got)
	}
	if !u.Reserve(UsageCalls, 2, 3) || u.Reserve(UsageCalls, 2, 3) || !u.Reserve(UsageCalls, 1, 3) {
		t.Fatal("reserve against the limit misbehaves")
	}
	if u.Reserve(UsageCalls, 1, 0) || u.Reserve("other", 1, 5) {
		t.Fatal("max 0 or an unknown kind reserved")
	}
	if !u.Reserve(UsageChars, 100, 1000) {
		t.Fatal("chars not reserved")
	}
	u.Release(UsageCalls, 1)
	if got := u.Left(UsageCalls, 3); got != 1 {
		t.Fatalf("left after release: %d", got)
	}
	u.Release(UsageChars, 5000)
	if got := u.Left(UsageChars, 1000); got != 1000 {
		t.Fatalf("release went below zero: left %d", got)
	}
	// A new instance reads the same file; a new date starts at zero.
	u2 := NewUsage(path, clk.now)
	if got := u2.Left(UsageCalls, 3); got != 1 {
		t.Fatalf("persisted left: %d", got)
	}
	clk.t = clk.t.AddDate(0, 0, 1)
	if got := u2.Left(UsageCalls, 3); got != 3 {
		t.Fatalf("new day left: %d", got)
	}
}

func TestUsageBrokenFileBlocksTheDay(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "usage.json")
	if err := os.WriteFile(path, []byte("{not json"), 0o600); err != nil {
		t.Fatal(err)
	}
	clk := &usageTestClock{time.Date(2026, 12, 5, 10, 0, 0, 0, time.Local)}
	u := NewUsage(path, clk.now)
	if u.Reserve(UsageCalls, 1, 100) || u.Reserve(UsageChars, 1, 100) {
		t.Fatal("a broken file allowed spending")
	}
	if got := u.Left(UsageCalls, 100); got != 0 {
		t.Fatalf("left %d on a blocked day", got)
	}
	if b, err := os.ReadFile(filepath.Join(dir, "usage.bad.json")); err != nil || string(b) != "{not json" {
		t.Fatalf("bad file not kept: %v", err)
	}
	u.Release(UsageCalls, 1) // must not unblock
	if NewUsage(path, clk.now).Reserve(UsageCalls, 1, 100) {
		t.Fatal("the block did not survive a restart")
	}
	clk.t = clk.t.AddDate(0, 0, 1)
	if !u.Reserve(UsageCalls, 1, 100) {
		t.Fatal("the next day stayed blocked")
	}
}

func TestUsageReadErrorAndWriteFailure(t *testing.T) {
	dir := t.TempDir()
	clk := &usageTestClock{time.Date(2026, 12, 5, 10, 0, 0, 0, time.Local)}
	// The path is a directory: a read error other than "not found".
	if err := os.Mkdir(filepath.Join(dir, "usage.json"), 0o700); err != nil {
		t.Fatal(err)
	}
	if NewUsage(filepath.Join(dir, "usage.json"), clk.now).Reserve(UsageCalls, 1, 10) {
		t.Fatal("a read error reserved")
	}
	// The parent is a file: the write fails, so Reserve answers false.
	blocker := filepath.Join(dir, "file")
	if err := os.WriteFile(blocker, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if NewUsage(filepath.Join(blocker, "usage.json"), clk.now).Reserve(UsageCalls, 1, 10) {
		t.Fatal("a failed write reserved")
	}
}
```

File: `internal/aurasaga/aitext_test.go`

```go
package aurasaga

import (
	"strconv"
	"testing"
	"time"
)

func TestTextStore(t *testing.T) {
	now := time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC)
	s := NewTextStore(func() time.Time { return now })
	src := []string{"eins", "zwei"}
	id := s.Put("probe", "de", src)
	if len(id) != 32 {
		t.Fatalf("id %q", id)
	}
	src[0] = "changed"
	story, locale, paras, ok := s.Get(id)
	if !ok || story != "probe" || locale != "de" || len(paras) != 2 || paras[0] != "eins" {
		t.Fatalf("get: %v %q %q %q", ok, story, locale, paras)
	}
	paras[1] = "changed"
	if _, _, again, _ := s.Get(id); again[1] != "zwei" {
		t.Fatal("Get leaks the stored slice")
	}
	if _, _, _, ok := s.Get("nope"); ok {
		t.Fatal("unknown id found")
	}
	now = now.Add(2*time.Hour - time.Second)
	if _, _, _, ok := s.Get(id); !ok {
		t.Fatal("expired too early")
	}
	now = now.Add(time.Second)
	if _, _, _, ok := s.Get(id); ok {
		t.Fatal("not expired after two hours")
	}
}

func TestTextStoreCap(t *testing.T) {
	s := NewTextStore(func() time.Time { return time.Unix(0, 0) })
	first := s.Put("probe", "en", []string{"first"})
	var last string
	for i := 0; i < 256; i++ {
		last = s.Put("probe", "en", []string{strconv.Itoa(i)})
	}
	if _, _, _, ok := s.Get(first); ok {
		t.Fatal("oldest entry survived the cap")
	}
	if _, _, _, ok := s.Get(last); !ok {
		t.Fatal("newest entry missing")
	}
	if len(s.entries) != 256 {
		t.Fatalf("%d entries", len(s.entries))
	}
}
```

- [ ] **Step 2: Run them and see the package fail to compile**

None of the functions exists yet.

Run: `go test ./internal/aurasaga -count=1`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL	aurago/internal/aurasaga [build failed]`

- [ ] **Step 3: Write `speech.go`: speech chunks**

File: `internal/aurasaga/speech.go`

```go
package aurasaga

import (
	"strings"
	"unicode"
)

// SpeechChunks splits text into pieces of at most limit characters (runes) for speech synthesis.
// It splits at sentence ends, joins short sentences up to limit and cuts a sentence that is longer
// than limit at the last space before limit (hard at limit when it has none). The same input always
// gives the same chunks. Empty or whitespace-only text gives no chunk; a limit below 1 gives the
// trimmed text as one chunk.
func SpeechChunks(text string, limit int) []string {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil
	}
	if limit < 1 {
		return []string{text}
	}
	var units []string
	for _, sentence := range chunkSentences(text) {
		units = append(units, chunkCut(sentence, limit)...)
	}
	var out []string
	cur := ""
	curLen := 0
	for _, u := range units {
		n := len([]rune(u))
		if cur != "" && curLen+1+n <= limit {
			cur += " " + u
			curLen += 1 + n
			continue
		}
		if cur != "" {
			out = append(out, cur)
		}
		cur, curLen = u, n
	}
	if cur != "" {
		out = append(out, cur)
	}
	return out
}

func chunkIsStop(r rune) bool {
	switch r {
	case '.', '!', '?', '…', '。', '！', '？':
		return true
	}
	return false
}

func chunkIsCJKStop(r rune) bool { return r == '。' || r == '！' || r == '？' }

// chunkSentences splits at a sentence end: a run of end marks followed by white space or the end of
// the text. The CJK end marks need no following space, those scripts do not write one.
func chunkSentences(text string) []string {
	runes := []rune(text)
	var out []string
	start := 0
	for i := 0; i < len(runes); i++ {
		if !chunkIsStop(runes[i]) {
			continue
		}
		j := i
		for j+1 < len(runes) && chunkIsStop(runes[j+1]) {
			j++
		}
		if j+1 == len(runes) || unicode.IsSpace(runes[j+1]) || chunkIsCJKStop(runes[j]) {
			if s := strings.TrimSpace(string(runes[start : j+1])); s != "" {
				out = append(out, s)
			}
			start = j + 1
		}
		i = j
	}
	if s := strings.TrimSpace(string(runes[start:])); s != "" {
		out = append(out, s)
	}
	return out
}

// chunkCut cuts one sentence into pieces of at most limit runes.
func chunkCut(sentence string, limit int) []string {
	runes := []rune(sentence)
	var out []string
	for len(runes) > limit {
		cut := -1
		for i := limit; i >= 1; i-- {
			if unicode.IsSpace(runes[i]) {
				cut = i
				break
			}
		}
		if cut < 0 {
			out = append(out, string(runes[:limit]))
			runes = runes[limit:]
		} else {
			if piece := strings.TrimSpace(string(runes[:cut])); piece != "" {
				out = append(out, piece)
			}
			runes = runes[cut+1:]
		}
		for len(runes) > 0 && unicode.IsSpace(runes[0]) {
			runes = runes[1:]
		}
	}
	if len(runes) > 0 {
		out = append(out, string(runes))
	}
	return out
}
```

- [ ] **Step 4: Write `cache.go`: the clip cache**

File: `internal/aurasaga/cache.go`

```go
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
```

- [ ] **Step 5: Write `usage.go`: the daily counters**

File: `internal/aurasaga/usage.go`

```go
package aurasaga

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"time"

	"aurago/internal/fileutil"
)

// The two counters of Usage.
const (
	UsageCalls = "calls"
	UsageChars = "chars"
)

// usageFile is the content of usage.json.
type usageFile struct {
	Date    string `json:"date"`
	Calls   int    `json:"calls"`
	Chars   int    `json:"chars"`
	Blocked bool   `json:"blocked,omitempty"` // both counters stay shut for the rest of this date
}

// Usage keeps the daily counters of model calls and cloud voice characters in one file. It fails
// closed: a file that cannot be read or understood stops spending.
type Usage struct {
	mu   sync.Mutex
	path string
	now  func() time.Time
}

// NewUsage makes the counters over the file at path. A nil clock means time.Now.
func NewUsage(path string, now func() time.Time) *Usage {
	if now == nil {
		now = time.Now
	}
	return &Usage{path: path, now: now}
}

func (u *Usage) badPath() string { return filepath.Join(filepath.Dir(u.path), "usage.bad.json") }

func (u *Usage) writeLocked(f usageFile) error {
	data, err := json.Marshal(f)
	if err != nil {
		return fmt.Errorf("aurasaga usage: encode: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(u.path), 0o700); err != nil {
		return fmt.Errorf("aurasaga usage: create directory: %w", err)
	}
	if err := fileutil.WriteFileContext(context.Background(), u.path, data, 0o600); err != nil {
		return fmt.Errorf("aurasaga usage: write: %w", err)
	}
	return nil
}

// loadLocked returns the counters of the current local date. A missing file or an older date starts
// at zero. A file that does not parse is renamed to usage.bad.json and replaced by one that blocks
// the rest of the day. Any other read error is returned.
func (u *Usage) loadLocked() (usageFile, error) {
	today := u.now().Format(time.DateOnly)
	fresh := usageFile{Date: today}
	data, err := os.ReadFile(u.path)
	if errors.Is(err, os.ErrNotExist) {
		return fresh, nil
	}
	if err != nil {
		return usageFile{}, fmt.Errorf("aurasaga usage: read: %w", err)
	}
	var cur usageFile
	if json.Unmarshal(data, &cur) != nil || cur.Calls < 0 || cur.Chars < 0 || !usageValidDate(cur.Date) {
		slog.Warn("aura saga usage file unreadable, blocking the day", "kept_as", filepath.Base(u.badPath()))
		_ = fileutil.Rename(u.path, u.badPath())
		fresh.Blocked = true
		if err := u.writeLocked(fresh); err != nil {
			return usageFile{}, err
		}
		return fresh, nil
	}
	if cur.Date != today {
		return fresh, nil
	}
	return cur, nil
}

func usageValidDate(date string) bool {
	_, err := time.Parse(time.DateOnly, date)
	return err == nil
}

func usageCounter(f *usageFile, kind string) *int {
	switch kind {
	case UsageCalls:
		return &f.Calls
	case UsageChars:
		return &f.Chars
	}
	return nil
}

// Reserve adds n to the counter of kind when the total stays within max, and writes the file. It
// answers false when the limit would be passed, the day is blocked, max is not positive, the file
// cannot be read or the write fails.
func (u *Usage) Reserve(kind string, n, max int) bool {
	if max <= 0 || n < 0 {
		return false
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	cur, err := u.loadLocked()
	if err != nil || cur.Blocked {
		return false
	}
	c := usageCounter(&cur, kind)
	if c == nil || n > max-*c {
		return false
	}
	*c += n
	return u.writeLocked(cur) == nil
}

// Release gives n back to the counter of kind, never below zero. A blocked day stays blocked.
func (u *Usage) Release(kind string, n int) {
	if n <= 0 {
		return
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	cur, err := u.loadLocked()
	if err != nil || cur.Blocked {
		return
	}
	c := usageCounter(&cur, kind)
	if c == nil {
		return
	}
	*c -= n
	if *c < 0 {
		*c = 0
	}
	_ = u.writeLocked(cur)
}

// Left is how much of max remains today for kind: 0 when the day is blocked, the file cannot be read
// or max is not positive.
func (u *Usage) Left(kind string, max int) int {
	if max <= 0 {
		return 0
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	cur, err := u.loadLocked()
	if err != nil || cur.Blocked {
		return 0
	}
	c := usageCounter(&cur, kind)
	if c == nil || *c >= max {
		return 0
	}
	return max - *c
}
```

- [ ] **Step 6: Write `aitext.go`: the store of generated text**

File: `internal/aurasaga/aitext.go`

```go
package aurasaga

import (
	"crypto/rand"
	"encoding/hex"
	"sync"
	"time"
)

const (
	textStoreMaxEntries = 256
	textStoreMaxAge     = 2 * time.Hour
)

// textEntry is one generated text kept for the narrator.
type textEntry struct {
	id         string
	story      string
	locale     string
	paragraphs []string
	at         time.Time
}

// TextStore keeps generated story text in memory for two hours, at most 256 entries, so the narrator
// can speak it by id. The oldest goes first. It is safe for concurrent use.
type TextStore struct {
	mu      sync.Mutex
	now     func() time.Time
	entries []*textEntry // oldest first
}

// NewTextStore makes an empty store. A nil clock means time.Now.
func NewTextStore(now func() time.Time) *TextStore {
	if now == nil {
		now = time.Now
	}
	return &TextStore{now: now}
}

func (s *TextStore) pruneLocked(now time.Time) {
	drop := 0
	for drop < len(s.entries) && now.Sub(s.entries[drop].at) >= textStoreMaxAge {
		drop++
	}
	if over := len(s.entries) - drop - textStoreMaxEntries; over > 0 {
		drop += over
	}
	if drop > 0 {
		s.entries = append([]*textEntry(nil), s.entries[drop:]...)
	}
}

// Put stores a copy of the paragraphs and returns its id: 32 hex characters from crypto/rand. It
// returns an empty id when the system has no randomness.
func (s *TextStore) Put(story, locale string, paragraphs []string) string {
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return ""
	}
	id := hex.EncodeToString(raw[:])
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	s.entries = append(s.entries, &textEntry{id: id, story: story, locale: locale, paragraphs: append([]string(nil), paragraphs...), at: now})
	s.pruneLocked(now)
	return id
}

// Get returns a copy of what Put stored under id, or ok false for an unknown or expired id.
func (s *TextStore) Get(id string) (story, locale string, paragraphs []string, ok bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pruneLocked(s.now())
	for _, e := range s.entries {
		if e.id == id {
			return e.story, e.locale, append([]string(nil), e.paragraphs...), true
		}
	}
	return "", "", nil, false
}
```

- [ ] **Step 7: Format check, vet and tests**

Run: `test -z "$(gofmt -l internal/aurasaga)"`

Expected: exit code 0. It prints nothing.

Run: `go vet ./internal/aurasaga`

Expected: exit code 0.

Run: `go test ./internal/aurasaga -count=1`

Expected: exit code 0.

- [ ] **Step 8: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add internal/aurasaga/speech.go internal/aurasaga/cache.go internal/aurasaga/usage.go internal/aurasaga/aitext.go internal/aurasaga/speech_test.go internal/aurasaga/cache_test.go internal/aurasaga/usage_test.go internal/aurasaga/aitext_test.go
git diff --cached --name-only
git commit -m "feat(aura-saga): speech chunks, clip cache, daily counters and text store" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- internal/aurasaga/speech.go internal/aurasaga/cache.go internal/aurasaga/usage.go internal/aurasaga/aitext.go internal/aurasaga/speech_test.go internal/aurasaga/cache_test.go internal/aurasaga/usage_test.go internal/aurasaga/aitext_test.go
```
