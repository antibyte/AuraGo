package agent

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"sync"
	"time"
)

// A file the agent writes with filesystem write_file holds the model's own
// words. Reading it back used to go through the same gate as a web page: on
// 2026-12-04 the Looper agent could not read the fairy tale it had written one
// round earlier, because the LLM judge rated the characters' dialogue an
// injection and the read was withheld.
//
// selfAuthoredFiles remembers the SHA-256 of every text written that way from a
// session without third-party contact (taintedForQueuedRun). A later full
// filesystem read_file whose bytes hash to one of them returns the agent's own
// text, whatever the path: the Guardian scans it like the output of AuraGo's
// stores and adds a warning line, but never withholds it. Everything else stays
// external at full strength: a file changed after the write, a truncated or
// hashline read, files written by shell, python, downloads, uploads or editors,
// and anything written while the session had read third-party content. The
// registry lives in memory only; after a restart reads are external again.
type selfAuthoredRegistry struct {
	mu      sync.Mutex
	entries map[[sha256.Size]byte]time.Time
	now     func() time.Time
}

const (
	// selfAuthoredTTL is how long a written text counts as the agent's own.
	selfAuthoredTTL = untrustedTaintTTL
	// selfAuthoredMaxEntries bounds the registry; the oldest entries go first.
	selfAuthoredMaxEntries = 4096
)

var selfAuthoredFiles = newSelfAuthoredRegistry()

func newSelfAuthoredRegistry() *selfAuthoredRegistry {
	return &selfAuthoredRegistry{entries: make(map[[sha256.Size]byte]time.Time), now: time.Now}
}

func (r *selfAuthoredRegistry) remember(content string) {
	if content == "" {
		return
	}
	sum := sha256.Sum256([]byte(content))
	r.mu.Lock()
	defer r.mu.Unlock()
	now := r.now()
	r.entries[sum] = now
	if len(r.entries) <= selfAuthoredMaxEntries {
		return
	}
	for key, at := range r.entries {
		if now.Sub(at) >= selfAuthoredTTL {
			delete(r.entries, key)
		}
	}
	for len(r.entries) > selfAuthoredMaxEntries {
		var oldest [sha256.Size]byte
		var oldestAt time.Time
		first := true
		for key, at := range r.entries {
			if first || at.Before(oldestAt) {
				oldest, oldestAt, first = key, at, false
			}
		}
		delete(r.entries, oldest)
	}
}

func (r *selfAuthoredRegistry) matches(content string) bool {
	if content == "" {
		return false
	}
	sum := sha256.Sum256([]byte(content))
	r.mu.Lock()
	defer r.mu.Unlock()
	at, ok := r.entries[sum]
	if !ok {
		return false
	}
	if r.now().Sub(at) >= selfAuthoredTTL {
		delete(r.entries, sum)
		return false
	}
	return true
}

// noteSelfAuthoredFilesystem records a successful write_file from an untainted
// session, and marks the dispatch's output origin as self-authored when a full
// read_file returns text recorded that way. op is the lower-cased operation;
// result is the raw FSResult JSON the filesystem tool returned.
func noteSelfAuthoredFilesystem(ctx context.Context, dc *DispatchContext, op, content string, includeHashes bool, result string) {
	switch op {
	case "write_file", "write":
		if _, ok := filesystemSuccessData(result); ok && !taintedForQueuedRun(dc) {
			selfAuthoredFiles.remember(content)
		}
	case "read_file", "read":
		if includeHashes {
			return
		}
		text, ok := filesystemSuccessData(result)
		if !ok || !selfAuthoredFiles.matches(text) {
			return
		}
		if origin, ok := ctx.Value(archivedOutputOriginKey{}).(*archivedOutputOrigin); ok {
			origin.SelfAuthored = true
		}
	}
}

// filesystemSuccessData returns the string data of a successful filesystem
// result ("" for one without data).
func filesystemSuccessData(result string) (string, bool) {
	var res struct {
		Status string          `json:"status"`
		Data   json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal([]byte(result), &res); err != nil || res.Status != "success" {
		return "", false
	}
	if len(res.Data) == 0 {
		return "", true
	}
	var text string
	if err := json.Unmarshal(res.Data, &text); err != nil {
		return "", false
	}
	return text, true
}
