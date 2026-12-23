package prompts

import (
	"bytes"
	"crypto/sha1"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

const (
	testBpeURL = "https://vocabulary.invalid/test.tiktoken"
	// "a", "b" and "c" with their ranks.
	testBpeContent = "YQ== 0\nYg== 1\nYw== 2\n"
)

type bpeRoundTripper func(*http.Request) (*http.Response, error)

func (f bpeRoundTripper) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// newFakeBpeLoader serves body for every request and pins testBpeURL to
// testBpeContent.
func newFakeBpeLoader(status int, body []byte, downloads *int) *timeoutBpeLoader {
	loader := newTimeoutBpeLoader(time.Second)
	loader.sha256ByURL = map[string]string{testBpeURL: fmt.Sprintf("%x", sha256.Sum256([]byte(testBpeContent)))}
	loader.client.Transport = bpeRoundTripper(func(*http.Request) (*http.Response, error) {
		*downloads++
		return &http.Response{StatusCode: status, Body: io.NopCloser(bytes.NewReader(body))}, nil
	})
	return loader
}

func setTokenizerCacheDirForTest(t *testing.T, dir string) {
	t.Helper()
	previous := tokenizerCacheDir.Load()
	SetTokenizerCacheDir(dir)
	t.Cleanup(func() { tokenizerCacheDir.Store(previous) })
}

func testBpeCacheName(url string) string {
	return fmt.Sprintf("%x", sha1.Sum([]byte(url)))
}

// assertBpeCacheFolder checks the folder holds exactly the cache file with the
// wanted content (nil: nothing at all), so no temporary file is left behind.
func assertBpeCacheFolder(t *testing.T, dir, url string, want []byte) {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil && !os.IsNotExist(err) {
		t.Fatal(err)
	}
	if want == nil {
		if len(entries) != 0 {
			t.Fatalf("cache folder holds %v, want nothing", entries)
		}
		return
	}
	if len(entries) != 1 || entries[0].Name() != testBpeCacheName(url) {
		t.Fatalf("cache folder holds %v, want only %s", entries, testBpeCacheName(url))
	}
	got, err := os.ReadFile(filepath.Join(dir, entries[0].Name()))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, want) {
		t.Fatalf("cached content = %q, want %q", got, want)
	}
}

func TestTiktokenCacheReplacesDamagedFile(t *testing.T) {
	valid := []byte(testBpeContent)
	tests := []struct {
		name          string
		url           string // empty: the pinned test URL
		cached        []byte // nil: no cached file
		status        int
		body          []byte
		wantErr       bool
		wantDownloads int
		wantCached    []byte
	}{
		{name: "missing file", body: valid, wantDownloads: 1, wantCached: valid},
		{name: "valid cached file", cached: valid, wantCached: valid},
		// Still well-formed: only the pinned hash can tell.
		{name: "truncated on a line end", cached: []byte("YQ== 0\n"), body: valid, wantDownloads: 1, wantCached: valid},
		{name: "truncated within a line", cached: []byte("YQ== 0\nYg=="), body: valid, wantDownloads: 1, wantCached: valid},
		{name: "empty", cached: []byte{}, body: valid, wantDownloads: 1, wantCached: valid},
		{name: "bad base64", cached: []byte("!!!! 0\n"), body: valid, wantDownloads: 1, wantCached: valid},
		{name: "oversized cached file", cached: make([]byte, maxTiktokenBpeBytes+1), body: valid, wantDownloads: 1, wantCached: valid},
		{name: "truncated download", body: []byte("YQ== 0\n"), wantErr: true, wantDownloads: 1},
		{name: "empty download", body: []byte{}, wantErr: true, wantDownloads: 1},
		{name: "bad base64 download", body: []byte("!!!! 0\n"), wantErr: true, wantDownloads: 1},
		{name: "oversized download", body: make([]byte, maxTiktokenBpeBytes+1), wantErr: true, wantDownloads: 1},
		{name: "HTTP error", status: http.StatusBadGateway, body: valid, wantErr: true, wantDownloads: 1},
		{name: "damaged download keeps the damaged file unused", cached: []byte{}, body: []byte("junk"), wantErr: true, wantDownloads: 1, wantCached: []byte{}},
		{name: "unpinned valid cached file", url: "https://vocabulary.invalid/other", cached: valid, wantCached: valid},
		{name: "unpinned empty file", url: "https://vocabulary.invalid/other", cached: []byte{}, body: valid, wantDownloads: 1, wantCached: valid},
		{name: "unpinned line without rank", url: "https://vocabulary.invalid/other", cached: []byte("YQ== 0\nYg==\n"), body: valid, wantDownloads: 1, wantCached: valid},
		{name: "unpinned bad rank download", url: "https://vocabulary.invalid/other", body: []byte("YQ== x\n"), wantErr: true, wantDownloads: 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Setenv("TIKTOKEN_CACHE_DIR", "")
			t.Setenv("DATA_GYM_CACHE_DIR", "")
			dir := filepath.Join(t.TempDir(), "tokenizer")
			setTokenizerCacheDirForTest(t, dir)
			url := tt.url
			if url == "" {
				url = testBpeURL
			}
			if tt.cached != nil {
				if err := os.MkdirAll(dir, 0o750); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(filepath.Join(dir, testBpeCacheName(url)), tt.cached, 0o640); err != nil {
					t.Fatal(err)
				}
			}
			status := tt.status
			if status == 0 {
				status = http.StatusOK
			}
			downloads := 0
			ranks, err := newFakeBpeLoader(status, tt.body, &downloads).LoadTiktokenBpe(url)
			if (err != nil) != tt.wantErr {
				t.Fatalf("error = %v, wantErr %v", err, tt.wantErr)
			}
			if !tt.wantErr && (len(ranks) != 3 || ranks["c"] != 2) {
				t.Fatalf("ranks = %v", ranks)
			}
			if downloads != tt.wantDownloads {
				t.Fatalf("downloads = %d, want %d", downloads, tt.wantDownloads)
			}
			assertBpeCacheFolder(t, dir, url, tt.wantCached)
		})
	}
}

func TestTiktokenCacheFolderPriority(t *testing.T) {
	tests := []struct {
		name                         string
		tiktoken, dataGym, configure bool
		want                         string
	}{
		{name: "TIKTOKEN_CACHE_DIR first", tiktoken: true, dataGym: true, configure: true, want: "tiktoken"},
		{name: "DATA_GYM_CACHE_DIR second", dataGym: true, configure: true, want: "datagym"},
		{name: "configured folder third", configure: true, want: "configured"},
		{name: "temporary folder last", want: "temp"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			root := t.TempDir()
			temp := filepath.Join(root, "tmp")
			for _, name := range []string{"TMPDIR", "TMP", "TEMP"} {
				t.Setenv(name, temp)
			}
			dirs := map[string]string{
				"tiktoken":   filepath.Join(root, "tiktoken"),
				"datagym":    filepath.Join(root, "datagym"),
				"configured": filepath.Join(root, "configured"),
				"temp":       filepath.Join(temp, "data-gym-cache"),
			}
			env := func(set bool, key string) string {
				if set {
					return dirs[key]
				}
				return "  "
			}
			t.Setenv("TIKTOKEN_CACHE_DIR", env(tt.tiktoken, "tiktoken"))
			t.Setenv("DATA_GYM_CACHE_DIR", env(tt.dataGym, "datagym"))
			configured := ""
			if tt.configure {
				configured = dirs["configured"]
			}
			setTokenizerCacheDirForTest(t, configured)

			downloads := 0
			if _, err := newFakeBpeLoader(http.StatusOK, []byte(testBpeContent), &downloads).LoadTiktokenBpe(testBpeURL); err != nil {
				t.Fatal(err)
			}
			for key, dir := range dirs {
				var want []byte
				if key == tt.want {
					want = []byte(testBpeContent)
				}
				assertBpeCacheFolder(t, dir, testBpeURL, want)
			}
		})
	}
}

func TestTiktokenCacheWriteFailureStillLoads(t *testing.T) {
	blocker := filepath.Join(t.TempDir(), "not-a-folder")
	if err := os.WriteFile(blocker, nil, 0o640); err != nil {
		t.Fatal(err)
	}
	t.Setenv("TIKTOKEN_CACHE_DIR", blocker)

	downloads := 0
	ranks, err := newFakeBpeLoader(http.StatusOK, []byte(testBpeContent), &downloads).LoadTiktokenBpe(testBpeURL)
	if err != nil || len(ranks) != 3 {
		t.Fatalf("ranks = %v, error = %v", ranks, err)
	}
}

func TestWarmTokenEncoderSharesOneLoadWithTokenCounting(t *testing.T) {
	var loads atomic.Int32
	release := make(chan struct{})
	resetTokenEncoderStateForTest(t, func() (tokenEncoder, error) {
		loads.Add(1)
		<-release
		return runeCountingEncoder{}, nil
	}, 5*time.Second, time.Minute)
	releaseOnce := sync.OnceFunc(func() { close(release) })
	defer releaseOnce()

	// Both calls must return while the loader is still blocked.
	WarmTokenEncoder()
	WarmTokenEncoder()

	counts := make(chan int, 4)
	for range cap(counts) {
		go func() {
			WarmTokenEncoder()
			counts <- CountTokens("abcdefgh")
		}()
	}
	time.Sleep(20 * time.Millisecond)
	releaseOnce()
	for range cap(counts) {
		if got := <-counts; got != 8 {
			t.Fatalf("CountTokens = %d, want 8 from the loaded encoder", got)
		}
	}
	WarmTokenEncoder()
	waitForTokenEncoderInitForTest(t)
	if got := loads.Load(); got != 1 {
		t.Fatalf("loads = %d, want 1", got)
	}
}

func TestWarmTokenEncoderKeepsRetryBackoffAfterFailedLoad(t *testing.T) {
	tests := []struct {
		name string
		fail func() (tokenEncoder, error)
	}{
		{name: "error", fail: func() (tokenEncoder, error) { return nil, io.ErrUnexpectedEOF }},
		{name: "panic", fail: func() (tokenEncoder, error) { panic("broken vocabulary") }},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var loads atomic.Int32
			resetTokenEncoderStateForTest(t, func() (tokenEncoder, error) {
				loads.Add(1)
				return tt.fail()
			}, time.Second, time.Minute)

			WarmTokenEncoder()
			waitForTokenEncoderInitForTest(t)
			WarmTokenEncoder()
			waitForTokenEncoderInitForTest(t)
			if got := CountTokens("abcdefgh"); got != 2 {
				t.Fatalf("CountTokens = %d, want the char/4 fallback", got)
			}
			if got := loads.Load(); got != 1 {
				t.Fatalf("loads = %d, want 1 during the backoff", got)
			}
		})
	}
}
