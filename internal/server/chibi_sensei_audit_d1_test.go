package server

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/sashabaranov/go-openai"

	"aurago/internal/chibisensei"
)

func chibiTenRows(call int) string {
	rows := make([][2]string, 0, 10)
	for i := 0; i < 10; i++ {
		rows = append(rows, [2]string{fmt.Sprintf("question %d-%d", call, i), fmt.Sprintf("answer %d-%d long enough", call, i)})
	}
	return chibiRowsAnswer(rows...)
}

// One cut answer is a failed call; the job goes on and succeeds with the rows of the other calls.
func TestChibiSenseiGenerateSurvivesOneCutAnswer(t *testing.T) {
	s, _, token := chibiAPIFixture(t)
	pid := chibiNewProject(t, s, token, map[string]any{"name": "Bot", "recipe": "assistant"})
	fake := &chibiFakeLLM{cut: func(call int) bool { return call == 2 }}
	chibiUseFake(s, fake)
	fake.respond = func(call int, _ openai.ChatCompletionRequest) string { return chibiTenRows(call) }
	w := chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/generate", map[string]any{"count": 30})
	chibiWant(t, w, http.StatusAccepted, "")
	job := waitChibiJob(t, s, token, chibiBody(t, w)["job"].(map[string]any)["id"].(string))
	if job.State != "succeeded" || job.Result.RowsAdded != 30 || job.Result.CallsFailed != 1 {
		t.Fatalf("job = %+v", job)
	}
}

func TestChibiSenseiGenerateEndsAfterThreeCutAnswers(t *testing.T) {
	s, _, token := chibiAPIFixture(t)
	pid := chibiNewProject(t, s, token, map[string]any{"name": "Bot", "recipe": "assistant"})
	fake := &chibiFakeLLM{cut: func(int) bool { return true }}
	chibiUseFake(s, fake)
	fake.respond = func(call int, _ openai.ChatCompletionRequest) string { return chibiTenRows(call) }
	w := chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/generate", map[string]any{"count": 30})
	chibiWant(t, w, http.StatusAccepted, "")
	job := waitChibiJob(t, s, token, chibiBody(t, w)["job"].(map[string]any)["id"].(string))
	if job.State != "failed" || job.ErrorCode != "output_cut" || job.Result.CallsFailed != 3 || len(fake.seen()) != 3 {
		t.Fatalf("job = %+v, calls %d", job, len(fake.seen()))
	}
}

func TestChibiSenseiApplyNeedsAnExplicitChoice(t *testing.T) {
	s, _, token := chibiAPIFixture(t)
	id := "/jobs/" + chibiFakeID + "/apply"
	for _, body := range []any{map[string]any{}, map[string]any{"accept": nil}, map[string]any{"accept": []int64{}}} {
		chibiWant(t, chibiDo(t, s, token, http.MethodPost, id, body), http.StatusBadRequest, "invalid_request")
	}
}

func TestChibiSenseiDocumentsRefusedAtStorageCap(t *testing.T) {
	s, _, token := chibiAPIFixture(t)
	pid := chibiNewProject(t, s, token, map[string]any{"name": "Bot", "recipe": "assistant"})
	chibiWriteFile(t, s, "Documents/cap.md", "# Cap\n\nSome text for the document.\n")
	old := chibiStoreSize
	chibiStoreSize = func(*chibisensei.Store) int64 { return 1 << 40 }
	defer func() { chibiStoreSize = old }()
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/documents", map[string]any{"workspace_path": "Documents/cap.md"}),
		http.StatusConflict, "storage_full")
}

func TestChibiSenseiProjectLimit(t *testing.T) {
	s, _, token := chibiAPIFixture(t)
	for i := 0; i < 200; i++ {
		chibiNewProject(t, s, token, map[string]any{"name": fmt.Sprintf("P%d", i), "recipe": "assistant"})
	}
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/projects", map[string]any{"name": "P201", "recipe": "assistant"}),
		http.StatusConflict, "too_many_projects")
}

// TestChibiSenseiRowsRefusedWhenFilesFillTheCap covers audit L1: the files count against the cap, not just the database.
func TestChibiSenseiRowsRefusedWhenFilesFillTheCap(t *testing.T) {
	s, _, token := chibiAPIFixture(t)
	pid := chibiNewProject(t, s, token, map[string]any{"name": "Bot", "recipe": "assistant"})
	old := chibiFilesSize
	chibiFilesSize = func(string) int64 { return int64(s.ConfigSnapshot().ChibiSensei.Storage.MaxGB) << 30 }
	defer func() { chibiFilesSize = old }()
	chibiWant(t, chibiDo(t, s, token, http.MethodPost, "/projects/"+pid+"/rows", map[string]any{"rows": chibiPairs(1, false)}),
		http.StatusConflict, "storage_full")
}
