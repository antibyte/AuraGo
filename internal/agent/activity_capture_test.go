package agent

import (
	"aurago/internal/llm"
	"context"
	"io"
	"log/slog"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/memory"

	chromem "github.com/philippgille/chromem-go"
	"github.com/sashabaranov/go-openai"
)

type fakeActivityDigestClient struct {
	response string
	err      error
}

func (f fakeActivityDigestClient) CreateChatCompletion(_ context.Context, _ openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	if f.err != nil {
		return openai.ChatCompletionResponse{}, f.err
	}
	return openai.ChatCompletionResponse{
		Choices: []openai.ChatCompletionChoice{
			{Message: openai.ChatCompletionMessage{Content: f.response}},
		},
	}, nil
}

func (f fakeActivityDigestClient) CreateChatCompletionStream(_ context.Context, _ openai.ChatCompletionRequest) (llm.CompletionStream, error) {
	return nil, nil
}

func TestParseActivityDigestResponseStripsCodeFences(t *testing.T) {
	raw := "```json\n{\"intent\":\"Deploy update\",\"user_goal\":\"Deploy update\",\"actions_taken\":[\"Ran docker deploy\"],\"outcomes\":[\"Deployment succeeded\"],\"important_points\":[\"No downtime\"],\"pending_items\":[\"Verify logs\"],\"importance\":3,\"entities\":[\"docker\"]}\n```"
	got, err := parseActivityDigestResponse(raw)
	if err != nil {
		t.Fatalf("parseActivityDigestResponse: %v", err)
	}
	if got.Intent != "Deploy update" {
		t.Fatalf("intent = %q", got.Intent)
	}
	if got.Importance != 3 {
		t.Fatalf("importance = %d", got.Importance)
	}
	if len(got.PendingItems) != 1 || got.PendingItems[0] != "Verify logs" {
		t.Fatalf("pending = %#v", got.PendingItems)
	}
}

func TestBuildActivityDigestWithLLMUsesStructuredResponse(t *testing.T) {
	client := fakeActivityDigestClient{
		response: `{"intent":"Investigate backups","user_goal":"Investigate backups","actions_taken":["Checked notes","Queried recent activity"],"outcomes":["Found the retention issue"],"important_points":["Retention policy was misconfigured"],"pending_items":["Apply the retention fix"],"importance":3,"entities":["backup","notes"]}`,
	}
	got, err := buildActivityDigestWithLLM(context.Background(), client, "test-model", "What happened with backups?", "I found the retention issue.", []string{"query_memory"}, []string{"query_memory: completed - found retention issue"})
	if err != nil {
		t.Fatalf("buildActivityDigestWithLLM: %v", err)
	}
	want := memory.ActivityDigest{
		Intent:          "Investigate backups",
		UserGoal:        "Investigate backups",
		ActionsTaken:    []string{"Checked notes", "Queried recent activity"},
		Outcomes:        []string{"Found the retention issue"},
		ImportantPoints: []string{"Retention policy was misconfigured"},
		PendingItems:    []string{"Apply the retention fix"},
		Importance:      3,
		Entities:        []string{"backup", "notes"},
	}
	if got.Intent != want.Intent || got.UserGoal != want.UserGoal || got.Importance != want.Importance {
		t.Fatalf("got digest = %#v", got)
	}
	if len(got.ActionsTaken) != len(want.ActionsTaken) || got.ActionsTaken[0] != want.ActionsTaken[0] {
		t.Fatalf("actions = %#v", got.ActionsTaken)
	}
	if len(got.PendingItems) != 1 || got.PendingItems[0] != "Apply the retention fix" {
		t.Fatalf("pending = %#v", got.PendingItems)
	}
}

func TestCaptureActivityTurnWithDigestSyncsEntitiesToKnowledgeGraph(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, &slog.HandlerOptions{Level: slog.LevelError}))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	t.Cleanup(func() { _ = stm.Close() })

	kg, err := memory.NewKnowledgeGraph(":memory:", "", logger)
	if err != nil {
		t.Fatalf("NewKnowledgeGraph: %v", err)
	}
	t.Cleanup(func() { _ = kg.Close() })

	captureActivityTurnWithDigest(
		stm,
		kg,
		"session-1",
		"web_chat",
		"Please check the backup host",
		[]string{"query_memory"},
		false,
		true,
		memory.ActivityDigest{
			Intent:   "Check backup host",
			UserGoal: "Verify backup health",
			Entities: []string{"Backup Host", "Proxmox VE"},
		},
		"runtime_helper_batch",
	)

	nodes, err := kg.GetAllNodes(20)
	if err != nil {
		t.Fatalf("GetAllNodes: %v", err)
	}
	edges, err := kg.GetAllEdges(20)
	if err != nil {
		t.Fatalf("GetAllEdges: %v", err)
	}

	foundEntity := false
	for _, node := range nodes {
		if node.ID == "activity_entity:backup_host" || node.ID == "activity_entity:proxmox_ve" {
			foundEntity = true
		}
	}
	if !foundEntity {
		t.Fatal("expected activity entity nodes in knowledge graph")
	}

	foundCoOccurrence := false
	for _, edge := range edges {
		if edge.Relation == "co_mentioned_with" {
			foundCoOccurrence = true
			break
		}
	}
	if !foundCoOccurrence {
		t.Fatal("expected co_mentioned_with edge between entities in knowledge graph")
	}

	forbiddenTurn := false
	for _, node := range nodes {
		if strings.HasPrefix(node.ID, "activity_turn_") {
			forbiddenTurn = true
			break
		}
	}
	if forbiddenTurn {
		t.Fatal("activity_turn_* nodes should no longer be created")
	}
}

func TestNormalizeActivityDigestFiltersGenericEntities(t *testing.T) {
	digest := normalizeActivityDigest(memory.ActivityDigest{
		Intent:     "test",
		Importance: 2,
		Entities:   []string{"png", "AgoDesk", "x86_64", "Caddy Server"},
	})
	if got := strings.Join(digest.Entities, ","); got != "AgoDesk,Caddy Server" {
		t.Fatalf("entities = %q", got)
	}
}

func TestCaptureActivityTurnWithDigestSuppressesGenericCoOccurrences(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, &slog.HandlerOptions{Level: slog.LevelError}))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	t.Cleanup(func() { _ = stm.Close() })

	kg, err := memory.NewKnowledgeGraph(":memory:", "", logger)
	if err != nil {
		t.Fatalf("NewKnowledgeGraph: %v", err)
	}
	t.Cleanup(func() { _ = kg.Close() })

	captureActivityTurnWithDigest(
		stm,
		kg,
		"session-2",
		"web_chat",
		"Please compare png and AgoDesk",
		nil,
		false,
		true,
		memory.ActivityDigest{
			Intent:   "Compare entities",
			UserGoal: "Compare entities",
			Entities: []string{"Andi", "png", "AgoDesk"},
		},
		"runtime_helper_batch",
	)

	nodes, err := kg.GetAllNodes(20)
	if err != nil {
		t.Fatalf("GetAllNodes: %v", err)
	}
	for _, node := range nodes {
		if node.ID == "png" {
			t.Fatalf("generic png node should not be synced: %#v", nodes)
		}
	}

	edges, err := kg.GetAllEdges(20)
	if err != nil {
		t.Fatalf("GetAllEdges: %v", err)
	}
	for _, edge := range edges {
		if edge.Source == "png" || edge.Target == "png" {
			t.Fatalf("generic png edge should not be synced: %#v", edges)
		}
	}
}

func TestNormalizeActivityEntityIDPreservesWordBoundaries(t *testing.T) {
	tests := map[string]string{
		"Docker Compose": "docker_compose",
		"Docker-Compose": "docker_compose",
		"Docker_Compose": "docker_compose",
		"Proxmox VE":     "proxmox_ve",
		"  ":             "",
	}

	for input, want := range tests {
		if got := normalizeActivityEntityID(input); got != want {
			t.Fatalf("normalizeActivityEntityID(%q) = %q, want %q", input, got, want)
		}
	}
}

// After a restart the startup drain re-embeds the whole graph. Capturing a
// finished turn and starting the next chat must not wait for the provider.
func TestActivityCaptureDoesNotBlockChatsDuringReindex(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	t.Cleanup(func() { _ = stm.Close() })
	kg, err := memory.NewKnowledgeGraph(":memory:", "", logger)
	if err != nil {
		t.Fatalf("NewKnowledgeGraph: %v", err)
	}
	t.Cleanup(func() { _ = kg.Close() })
	if err := kg.AddNode("preexisting", "Preexisting Marker", nil); err != nil {
		t.Fatalf("AddNode: %v", err)
	}

	blocked, release := make(chan struct{}), make(chan struct{})
	var blockedOnce, releaseOnce sync.Once
	unblock := func() { releaseOnce.Do(func() { close(release) }) }
	embed := func(ctx context.Context, text string) ([]float32, error) {
		if strings.Contains(text, "Preexisting Marker") {
			blockedOnce.Do(func() { close(blocked) })
			select {
			case <-release:
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		}
		return []float32{1, 0}, nil
	}
	db := chromem.NewDB()
	if _, err := db.CreateCollection("long_term_memory", nil, embed); err != nil {
		t.Fatalf("CreateCollection: %v", err)
	}
	if err := kg.EnableSemanticSearchShared(db, embed, nil); err != nil {
		t.Fatalf("EnableSemanticSearchShared: %v", err)
	}
	// Runs before the cleanups above, so a failing test cannot hang in Close.
	t.Cleanup(unblock)
	select {
	case <-blocked:
	case <-time.After(10 * time.Second):
		t.Fatal("startup drain did not reach the provider")
	}

	captured := make(chan struct{})
	go func() {
		defer close(captured)
		captureActivityTurnWithDigest(stm, kg, "default", "web_chat", "Back up the node", nil, false, true,
			memory.ActivityDigest{Intent: "Back up the node", Importance: 2, Entities: []string{"proxmox-node-7", "backup-vault"}}, "test")
	}()
	select {
	case <-captured:
	case <-time.After(5 * time.Second):
		t.Fatal("activity capture waited for the embedding provider")
	}
	for _, sessionID := range []string{"default", "second-chat"} {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		_, releaseTurn, err := stm.BeginSessionTurn(ctx, sessionID)
		cancel()
		if err != nil {
			t.Fatalf("BeginSessionTurn(%s): %v", sessionID, err)
		}
		releaseTurn()
	}

	unblock()
	collection := db.GetCollection("kg_embeddings", embed)
	ids := []string{
		"activity_entity:proxmox_node_7",
		"activity_entity:backup_vault",
		"edge://activity_entity:backup_vault\x00activity_entity:proxmox_node_7\x00co_mentioned_with",
	}
	deadline := time.Now().Add(10 * time.Second)
	for {
		nodes, edges, err := kg.DirtySemanticCounts()
		if err != nil {
			t.Fatalf("DirtySemanticCounts: %v", err)
		}
		missing := ""
		for _, id := range ids {
			if _, err := collection.GetByID(context.Background(), id); err != nil {
				missing = id
			}
		}
		if nodes == 0 && edges == 0 && missing == "" {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("drain incomplete: dirty nodes=%d edges=%d missing=%q", nodes, edges, missing)
		}
		time.Sleep(5 * time.Millisecond)
	}
}
