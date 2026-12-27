package server

import (
	"net/http"
	"strings"
	"testing"

	"aurago/internal/chibisensei"

	"github.com/google/uuid"
)

func TestChibiSenseiRound4APIFixes(t *testing.T) {
	s, _, token := chibiAPIFixture(t)
	chibiUseStubKaggle(t, s)

	// 1. Nonexistent project returns 404 on history and jobs.
	missing := uuid.NewString()
	chibiWant(t, chibiDo(t, s, token, http.MethodGet, "/projects/"+missing+"/history", nil), http.StatusNotFound, "not_found")
	chibiWant(t, chibiDo(t, s, token, http.MethodGet, "/projects/"+missing+"/jobs", nil), http.StatusNotFound, "not_found")

	// 2. Archived project refuses imports, exports, generate, clean, prepare and start with 409 conflict.
	pid := chibiNewProject(t, s, token, map[string]any{"name": "Bot", "recipe": "assistant", "profile_id": "qwen35-0p8b", "goal_text": "Be helpful."})
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/rows", map[string]any{"rows": chibiPairs(1, false)}), http.StatusCreated, "")
	chibiWriteFile(t, s, "Imports/a.jsonl", `{"prompt":"hi","completion":"hello"}`+"\n")
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/archive", map[string]any{"archived": true}), http.StatusOK, "")

	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/imports", map[string]any{
		"workspace_path": "Imports/a.jsonl", "format": "jsonl", "mapping": map[string]any{"shape": "prompt_completion"},
	}), http.StatusConflict, "project_archived")
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/exports", map[string]any{
		"workspace_path": "Exports/out.jsonl", "which": "all", "overwrite": true,
	}), http.StatusConflict, "project_archived")
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/generate", map[string]any{"count": 1}), http.StatusConflict, "project_archived")
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/clean", map[string]any{"select": map[string]any{"ids": []int{1}}}), http.StatusConflict, "project_archived")
	adminToken := chibiAdminToken(t, s)
	chibiWant(t, chibiDo(t, s, adminToken, http.MethodPost, "/projects/"+pid+"/runs/prepare", map[string]any{"preset": "quick"}), http.StatusConflict, "project_archived")

	// Unarchive: exports succeed even when storage cap is full.
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/archive", map[string]any{"archived": false}), http.StatusOK, "")
	oldSize := chibiStoreSize
	chibiStoreSize = func(*chibisensei.Store) int64 { return 1 << 40 }
	w := chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/exports", map[string]any{
		"workspace_path": "Exports/atcap.jsonl", "which": "all", "overwrite": true,
	})
	chibiStoreSize = oldSize
	chibiWant(t, w, http.StatusAccepted, "")
	jobID, _ := chibiBody(t, w)["job"].(map[string]any)["id"].(string)
	_ = waitChibiJob(t, s, token, jobID)

	// 3. PATCH with profile_id == "" revalidates overrides when recipe changes (e.g. specialist -> gemma3-270m cap 2048 to free -> qwen35-0p8b cap 1024).
	pid2 := chibiNewProject(t, s, token, map[string]any{
		"name": "Auto", "recipe": "specialist", "task_kind": "extract", "goal_text": "Extract date.",
	})
	chibiWant(t, chibiDo(t, s, token, http.MethodPatch, "/projects/"+pid2, map[string]any{
		"overrides": map[string]any{"max_seq_len": 2048},
	}, "If-Match", "1"), http.StatusOK, "")
	// Switch to free (suggests qwen35-0p8b with max_seq_cap=1024): override max_seq_len=2048 must be rejected!
	chibiWant(t, chibiDo(t, s, token, http.MethodPatch, "/projects/"+pid2, map[string]any{
		"recipe": "free", "goal_text": strings.Repeat("word ", 20),
	}, "If-Match", "2"), http.StatusUnprocessableEntity, "validation_failed")
}
