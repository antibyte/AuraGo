package agent

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"sync"

	"aurago/internal/memory"
	"aurago/internal/prompts"

	openai "github.com/sashabaranov/go-openai"
)

// Each run owns its cache. All routes use the same base tokenizer, but
// projection happens before counting and margins apply per item, per model.
type tokenCountCache struct {
	session    *memory.SessionTokenCounts
	maxEntries int
	order      [][16]byte
	counts     map[[16]byte]int
}

func newTokenCountCache(maxEntries int) *tokenCountCache {
	if maxEntries <= 0 {
		maxEntries = 2048
	}
	return &tokenCountCache{
		maxEntries: maxEntries,
		counts:     make(map[[16]byte]int, min(maxEntries, 128)),
	}
}

func cacheHashKey(text string) [16]byte {
	sum := sha256.Sum256([]byte(text))
	return [16]byte(sum[:16])
}

func (c *tokenCountCache) Count(text, model string) int {
	return c.count(text, model, prompts.CountBaseTokens)
}

func (c *tokenCountCache) count(text, model string, countBase func(context.Context, string) (int, bool)) int {
	if text == "" {
		return 0
	}
	key := cacheHashKey(text)
	if v, ok := c.counts[key]; ok {
		return prompts.ModelTokenCount(v, model)
	}
	v, hit := c.session.Lookup(key)
	if !hit {
		var exact bool
		v, exact = countBase(context.Background(), text)
		if !exact {
			// The encoder can recover before the next route or budget check.
			return prompts.ModelTokenCount(v, model)
		}
		c.session.StoreExact(key, v)
	}
	c.counts[key] = v
	c.order = append(c.order, key)

	// Coarse eviction: when the cache grows too large, drop the oldest half.
	if len(c.counts) > c.maxEntries {
		drop := len(c.order) / 2
		for i := 0; i < drop; i++ {
			delete(c.counts, c.order[i])
		}
		c.order = c.order[drop:]
	}
	return prompts.ModelTokenCount(v, model)
}

// Retain only digests and exact counts, never schemas, descriptions, grants
// or user messages. Re-encode the current view so any mutation is observed.
type schemaCountSlot struct {
	digest [32]byte
	tokens int
}

var schemaCounts struct {
	sync.Mutex
	slots [256]schemaCountSlot
}

func schemaBaseTokens(tools []openai.Tool) int {
	if len(tools) == 0 {
		return 0
	}
	data, err := json.Marshal(tools)
	if err != nil {
		// A malformed schema must never pass a budget check as an empty list.
		return 1 << 29
	}
	n, _ := serializedSchemaTokens(data)
	return n
}

func serializedSchemaTokens(data []byte) (int, bool) {
	key := sha256.Sum256(data)
	schemaCounts.Lock()
	slot := schemaCounts.slots[key[0]]
	schemaCounts.Unlock()
	if slot.digest == key {
		return slot.tokens, true
	}
	n, exact := prompts.CountBaseTokens(context.Background(), string(data))
	if exact {
		schemaCounts.Lock()
		schemaCounts.slots[key[0]] = schemaCountSlot{key, n}
		schemaCounts.Unlock()
	}
	return n, exact
}
