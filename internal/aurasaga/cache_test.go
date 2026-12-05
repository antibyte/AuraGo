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
