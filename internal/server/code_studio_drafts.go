package server

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"net/http"

	"aurago/internal/security"
)

// codeStudioDraftsLabel belongs to this key alone. Another label gives another key: every draft
// of every browser would be lost.
const codeStudioDraftsLabel = "aurago code studio drafts v1"

type codeStudioDraftsKey struct {
	Key string `json:"key"` // 32 bytes in Base64
	ID  string `json:"id"`  // a print of the key, for the page to recognise drafts of an older one
}

// handleDraftsKey is GET /api/code-studio/drafts/key. A page keeps unsent messages and unsaved
// files in the browser, where they stay after signing out. It encrypts them with this key, which
// it never stores: whoever comes next can read them only with a login. The key is derived from
// the master key of the Vault, so nothing is stored here either.
// A read-only desktop gives it as well: a page has its tabs locked with it too.
func (h codeStudioHandlers) handleDraftsKey(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodGet, desktopScopeWrite, desktopRead) {
		return
	}
	codeStudioRequestOf(r.Context()).changesNothing()
	w.Header().Set("Cache-Control", "no-store")
	if h.server.Vault == nil {
		refuseCodeStudio(w, http.StatusServiceUnavailable, "drafts_key_unavailable", "The vault is not set up.")
		return
	}
	key, err := h.server.Vault.DeriveKey(codeStudioDraftsLabel)
	if err != nil {
		h.codeStudioLogger().Warn("Code Studio has no key for the drafts of a page", "error", err)
		refuseCodeStudio(w, http.StatusServiceUnavailable, "drafts_key_unavailable", "The vault gave no key.")
		return
	}
	defer clear(key)
	text := base64.StdEncoding.EncodeToString(key)
	security.RegisterSensitive(text)
	mark := sha256.Sum256(append([]byte(codeStudioDraftsLabel+" id\x00"), key...))
	writeJSON(w, codeStudioDraftsKey{Key: text, ID: hex.EncodeToString(mark[:8])})
}
