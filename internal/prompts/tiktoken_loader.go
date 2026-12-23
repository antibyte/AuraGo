package prompts

import (
	"bytes"
	"context"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"aurago/internal/fileutil"

	tiktoken "github.com/pkoukk/tiktoken-go"
)

func init() {
	tiktoken.SetBpeLoader(newTimeoutBpeLoader(30 * time.Second))
}

// maxTiktokenBpeBytes bounds a vocabulary before it is held in memory. The
// largest published one is below 4 MiB.
const maxTiktokenBpeBytes = 16 << 20

// tokenizerCacheDir holds the folder set by SetTokenizerCacheDir.
var tokenizerCacheDir atomic.Pointer[string]

// SetTokenizerCacheDir sets the default folder for downloaded BPE vocabularies,
// so that they can outlive a temporary directory that is emptied on restart.
// TIKTOKEN_CACHE_DIR and DATA_GYM_CACHE_DIR keep priority; an empty dir restores
// the temporary-directory default. Call it before the encoder is first loaded.
func SetTokenizerCacheDir(dir string) {
	dir = strings.TrimSpace(dir)
	tokenizerCacheDir.Store(&dir)
}

// timeoutBpeLoader wraps tiktoken BPE file loading with an HTTP timeout
// to prevent indefinite hangs when the server cannot reach the download URL.
type timeoutBpeLoader struct {
	client *http.Client
	// sha256ByURL pins the content of known vocabularies. Other URLs can only
	// be checked for a complete, well-formed rank list.
	sha256ByURL map[string]string
}

func newTimeoutBpeLoader(timeout time.Duration) *timeoutBpeLoader {
	return &timeoutBpeLoader{
		client: &http.Client{Timeout: timeout},
		sha256ByURL: map[string]string{
			// Same pin as the vocabulary step in .github/workflows/security-gates.yml.
			"https://openaipublic.blob.core.windows.net/encodings/cl100k_base.tiktoken": "223921b76ee99bde995b7ff738513eef100fb51d18c93597a113bcffe865b2a7",
		},
	}
}

func (l *timeoutBpeLoader) LoadTiktokenBpe(tiktokenBpeFile string) (map[string]int, error) {
	if tiktokenBpeFile == "" {
		return nil, fmt.Errorf("blobpath cannot be empty")
	}

	// Local file: read directly
	if !strings.HasPrefix(tiktokenBpeFile, "http://") && !strings.HasPrefix(tiktokenBpeFile, "https://") {
		contents, err := os.ReadFile(tiktokenBpeFile)
		if err != nil {
			return nil, err
		}
		return parseTiktokenBpe(contents)
	}

	cachePath := filepath.Join(resolveTokenizerCacheDir(), fmt.Sprintf("%x", sha1.Sum([]byte(tiktokenBpeFile))))

	// A damaged cached file is replaced by a new download instead of being
	// used with wrong token counts or failing on every start.
	if cached, err := readCachedBpe(cachePath); err == nil {
		ranks, err := l.verifiedRanks(tiktokenBpeFile, cached)
		if err == nil {
			return ranks, nil
		}
		slog.Warn("[Tiktoken] cached BPE vocabulary is damaged, downloading again", "path", cachePath, "error", err)
	} else if !errors.Is(err, fs.ErrNotExist) {
		slog.Warn("[Tiktoken] cached BPE vocabulary is unreadable, downloading again", "path", cachePath, "error", err)
	}

	contents, err := l.download(tiktokenBpeFile)
	if err != nil {
		return nil, err
	}
	ranks, err := l.verifiedRanks(tiktokenBpeFile, contents)
	if err != nil {
		return nil, fmt.Errorf("verify downloaded tiktoken BPE: %w", err)
	}

	// Caching is best-effort: the verified content is usable without it.
	if err := writeCachedBpe(cachePath, contents); err != nil {
		slog.Warn("[Tiktoken] could not cache BPE vocabulary", "path", cachePath, "error", err)
	} else {
		slog.Info("[Tiktoken] BPE vocabulary cached", "path", cachePath, "bytes", len(contents))
	}
	return ranks, nil
}

// download fetches a vocabulary with a timeout (prevents an indefinite hang on
// network issues).
func (l *timeoutBpeLoader) download(url string) ([]byte, error) {
	slog.Info("[Tiktoken] downloading BPE vocabulary", "url", url, "timeout", l.client.Timeout)
	resp, err := l.client.Get(url)
	if err != nil {
		return nil, fmt.Errorf("download tiktoken BPE (timeout %v): %w", l.client.Timeout, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("download tiktoken BPE: HTTP %d", resp.StatusCode)
	}

	contents, err := readBoundedBpe(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("read tiktoken BPE response: %w", err)
	}
	return contents, nil
}

func (l *timeoutBpeLoader) verifiedRanks(url string, contents []byte) (map[string]int, error) {
	if want := l.sha256ByURL[url]; want != "" {
		if got := fmt.Sprintf("%x", sha256.Sum256(contents)); got != want {
			return nil, fmt.Errorf("SHA-256 mismatch: got %s, want %s", got, want)
		}
	}
	return parseTiktokenBpe(contents)
}

// parseTiktokenBpe rejects anything but "base64token rank" lines, because a
// skipped line would silently change token counts.
func parseTiktokenBpe(contents []byte) (map[string]int, error) {
	bpeRanks := make(map[string]int)
	for number, line := range bytes.Split(contents, []byte("\n")) {
		if len(line) == 0 {
			continue
		}
		encoded, rankText, found := strings.Cut(string(line), " ")
		if !found || encoded == "" {
			return nil, fmt.Errorf("tiktoken BPE line %d: want token and rank", number+1)
		}
		token, err := base64.StdEncoding.DecodeString(encoded)
		if err != nil {
			return nil, fmt.Errorf("tiktoken BPE line %d: decode token: %w", number+1, err)
		}
		rank, err := strconv.Atoi(rankText)
		if err != nil {
			return nil, fmt.Errorf("tiktoken BPE line %d: parse rank: %w", number+1, err)
		}
		bpeRanks[string(token)] = rank
	}
	if len(bpeRanks) == 0 {
		return nil, fmt.Errorf("tiktoken BPE contains no ranks")
	}
	return bpeRanks, nil
}

func resolveTokenizerCacheDir() string {
	for _, name := range []string{"TIKTOKEN_CACHE_DIR", "DATA_GYM_CACHE_DIR"} {
		if dir := strings.TrimSpace(os.Getenv(name)); dir != "" {
			return dir
		}
	}
	if dir := tokenizerCacheDir.Load(); dir != nil && *dir != "" {
		return *dir
	}
	return filepath.Join(os.TempDir(), "data-gym-cache")
}

func readBoundedBpe(r io.Reader) ([]byte, error) {
	contents, err := io.ReadAll(io.LimitReader(r, maxTiktokenBpeBytes+1))
	if err != nil {
		return nil, err
	}
	if len(contents) > maxTiktokenBpeBytes {
		return nil, fmt.Errorf("vocabulary exceeds %d bytes", maxTiktokenBpeBytes)
	}
	return contents, nil
}

func readCachedBpe(path string) ([]byte, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	return readBoundedBpe(file)
}

// writeCachedBpe publishes atomically, so an interrupted write never leaves a
// partial vocabulary under the cache name. The content is public and the
// temporary-directory fallback is shared with other tiktoken programs, so it
// stays readable for other users.
func writeCachedBpe(path string, contents []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return fmt.Errorf("create tokenizer cache folder: %w", err)
	}
	if err := fileutil.WriteFileContext(context.Background(), path, contents, 0o644); err != nil {
		return fmt.Errorf("write tokenizer cache file: %w", err)
	}
	return nil
}
