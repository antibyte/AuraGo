package agent

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/memory"
	"aurago/internal/prompts"
)

func newLearningSafetyStore(t *testing.T) (*memory.SQLiteMemory, *slog.Logger) {
	t.Helper()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = stm.Close() })
	if err := stm.InitJournalTables(); err != nil {
		t.Fatal(err)
	}
	return stm, logger
}

func TestMailEventRunsAreNotHumanTurns(t *testing.T) {
	for source, human := range map[string]bool{"email": false, "web_chat": true, "sms": true} {
		if got := shouldRunTurnSideEffects(RunConfig{MessageSource: source}, "event-1", prompts.ContextFlags{}); got != human {
			t.Errorf("%s: turn side effects = %v, want %v", source, got, human)
		}
		want := "interactive"
		if !human {
			want = "background"
		}
		if got := DescribeAction(ToolCall{Action: "send_notification"}, &DispatchContext{MessageSource: source}).RunType; got != want {
			t.Errorf("%s: run type = %q, want %q", source, got, want)
		}
	}
}

func TestMemoryAnalysisDropsMalformedItemsOnAllPaths(t *testing.T) {
	// One good fact, three unusable ones, no "preferences" list and a bad learning.
	const mixed = `{"learnings":[7,{"statement":"Prefer ZFS","quote":"ZFS"}],
		"facts":[{"content":"User runs ZFS","category":"infra","confidence":0.9},{"content":"x","category":"infra","confidence":"high"},{"content":"","category":"infra","confidence":0.9},{"content":"y","category":"infra","confidence":7}],
		"corrections":[],"pending_actions":[]}`
	batch := `{"memory_analysis":` + mixed + `}`
	selective := helperTurnPlan{Selective: true, Memory: true, Learnings: true}
	paths := map[string]func() (memoryAnalysisResult, error){
		"single": func() (memoryAnalysisResult, error) { return parseMemoryAnalysisResult(mixed) },
		"batch": func() (memoryAnalysisResult, error) {
			got, err := parseHelperTurnBatchResult(batch)
			return got.MemoryAnalysis, err
		},
		"selective": func() (memoryAnalysisResult, error) {
			got, err := selective.parse(batch, nil)
			return got.MemoryAnalysis, err
		},
	}
	for name, parse := range paths {
		got, err := parse()
		if err != nil || len(got.Facts) != 1 || got.Facts[0].Content != "User runs ZFS" || len(got.Learnings) != 1 || got.dropped != 4 {
			t.Errorf("%s: facts=%+v learnings=%d dropped=%d err=%v", name, got.Facts, len(got.Learnings), got.dropped, err)
		}
	}

	for name, raw := range map[string]string{
		"unparseable":     `{"facts":[`,
		"not an object":   `[]`,
		"null":            `null`,
		"no expected key": `{"learnings":[]}`,
		"nothing usable":  `{"facts":[{"content":""}],"preferences":[]}`,
		"only wrong type": `{"facts":"none"}`,
	} {
		if _, err := parseMemoryAnalysisResult(raw); err == nil {
			t.Errorf("%s: accepted %s", name, raw)
		}
	}
	for _, raw := range []string{`{"memory_analysis":{"facts":[]}}`, `{"memory_analysis":{"facts":[],"learnings":"none"}}`} {
		if _, err := selective.parse(raw, nil); err == nil {
			t.Errorf("selective: accepted requested learnings without an array: %s", raw)
		}
	}
}

type unreadableVectorDB struct {
	hierarchyVectorDB
	failures map[string]error
}

func (v *unreadableVectorDB) GetByID(id string) (string, error) { return "", v.failures[id] }

func TestConflictScanClearsOrphanedDocument(t *testing.T) {
	stm, logger := newLearningSafetyStore(t)
	ctx := context.Background()
	const gone, broken = "cs_gone_chunk_1", "mem_broken"
	vdb := &unreadableVectorDB{failures: map[string]error{
		gone:   fmt.Errorf("document not found: %w", sql.ErrNoRows),
		broken: errors.New("vector store read failed"),
	}}
	for _, id := range []string{gone, broken} {
		if err := stm.UpsertMemoryMeta(id); err != nil {
			t.Fatal(err)
		}
		if err := stm.RecordMemoryMaintenanceFailureContext(ctx, "memory_conflict_scan", id, errors.New("earlier failure")); err != nil {
			t.Fatal(err)
		}
	}
	err := detectMemoryConflictsAcrossLTMWithContext(ctx, logger, stm, vdb, nil)
	if err == nil || strings.Contains(err.Error(), "document not found") {
		t.Fatalf("scan error = %v, want only the unrelated read failure", err)
	}
	for id, want := range map[string]bool{gone: false, broken: true} {
		count, err := stm.MemoryMaintenanceFailureCountContext(ctx, "memory_conflict_scan", id)
		if err != nil || (count > 0) != want {
			t.Errorf("%s: failure count = %d (%v), want recorded = %v", id, count, err, want)
		}
		if _, err := stm.GetMemoryMeta(id); (err == nil) != want {
			t.Errorf("%s: metadata error = %v, want kept = %v", id, err, want)
		}
	}
}

func TestNightlyCompressionRunsWithoutNewFactsAndOnlyOnce(t *testing.T) {
	stm, logger := newLearningSafetyStore(t)
	if err := stm.UpsertMemoryMeta("original"); err != nil {
		t.Fatal(err)
	}
	meta, err := stm.GetMemoryMeta("original")
	if err != nil {
		t.Fatal(err)
	}
	kg, err := memory.NewKnowledgeGraph(filepath.Join(t.TempDir(), "graph.db"), "", logger)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = kg.Close() })
	if err := kg.AddNode("lonely", "Lonely node", nil); err != nil {
		t.Fatal(err)
	}
	cfg := &config.Config{}
	cfg.Tools.Memory.Enabled = true
	cfg.Tools.KnowledgeGraph.Enabled = true
	cfg.LLM.Model = "test-model"
	cfg.Consolidation.AutoOptimize = true
	cfg.Consolidation.OptimizeThreshold = adjustedMemoryPriority(meta, time.Now()) - 1
	vdb := &maintenanceOwnedVector{hierarchyVectorDB: hierarchyVectorDB{stored: map[string]string{"original": "original\n\n" + strings.Repeat("Long original memory. ", 30)}}}
	client := &countingMaintenanceLLMClient{}
	for run := 1; run <= 2; run++ {
		result := runPostConsolidationMemoryOptimizationWithContext(context.Background(), cfg, logger, client, stm, vdb, kg, 0)
		if len(result.Errors) != 0 || result.KGOptimizeErr != nil {
			t.Fatalf("run %d: errors=%v graph=%v", run, result.Errors, result.KGOptimizeErr)
		}
		if client.calls != 1 || vdb.forceCreated != 1 {
			t.Fatalf("run %d: llm calls=%d replacements=%d, want 1 and 1", run, client.calls, vdb.forceCreated)
		}
	}
	if node, err := kg.GetNode("lonely"); err != nil || node == nil {
		t.Fatalf("graph was pruned without new facts: node=%v err=%v", node, err)
	}
}

func TestReadOnlyJournalBlocksAutomaticEntries(t *testing.T) {
	for _, readOnly := range []bool{true, false} {
		stm, logger := newLearningSafetyStore(t)
		cfg := &config.Config{}
		cfg.Tools.Journal.Enabled = true
		cfg.Tools.Journal.ReadOnly = readOnly
		cfg.Journal.AutoEntries = true
		JournalAutoTrigger(cfg, stm, logger, "default", nil, "Please check the backup job")
		finalizeToolExecution(context.Background(), ToolCall{Action: "execute_shell", DispatchStatus: ToolResultDenied}, "[TOOL BLOCKED] not allowed", false,
			cfg, stm, "default", nil, nil, logger, AgentTelemetryScope{}, "", 0, RunConfig{}, inlineBudgetBasis{})
		today := time.Now().Format("2006-01-02")
		entries, err := stm.GetJournalEntries(today, today, nil, 20)
		if err != nil {
			t.Fatal(err)
		}
		kinds := map[string]bool{}
		for _, entry := range entries {
			kinds[entry.EntryType] = true
		}
		if readOnly && len(entries) != 0 {
			t.Fatalf("read-only journal received %d entries: %v", len(entries), kinds)
		}
		if !readOnly && (!kinds["activity"] || !kinds["security_event"]) {
			t.Fatalf("writable journal entries = %v", kinds)
		}
	}
}

func TestSpokenPasswordNotPersisted(t *testing.T) {
	stm, logger := newLearningSafetyStore(t)
	cfg := &config.Config{}
	cfg.Tools.Journal.Enabled = true
	cfg.Journal.AutoEntries = true
	const turn = "Mein Passwort für die Fritzbox ist Hunter2!"
	JournalAutoTrigger(cfg, stm, logger, "default", nil, turn)
	digest := buildActivityDigest(turn, "Verstanden. "+turn, nil, nil, stm)
	persistActivityTurn(stm, nil, logger, "default", "web_chat", turn, nil, false, true, digest, "runtime")
	if err := insertLocalAgentActivityTurn(stm, nil, logger, "default", turn, "failed", time.Now().UTC(), nil, digest); err != nil {
		t.Fatal(err)
	}
	insertLocalAgentStatusJournal(cfg, stm, logger, "default", "failed", turn, nil)

	today := time.Now().Format("2006-01-02")
	entries, err := stm.GetJournalEntries(today, today, nil, 20)
	if err != nil || len(entries) < 2 {
		t.Fatalf("journal entries = %d, %v", len(entries), err)
	}
	turns, err := stm.GetActivityTurnsForDate(time.Now().Format("2006-01-02"), 20)
	if err != nil || len(turns) == 0 {
		t.Fatalf("activity turns = %d, %v", len(turns), err)
	}
	if stored := fmt.Sprintf("%+v %+v", entries, turns); strings.Contains(stored, "Hunter2") {
		t.Fatalf("spoken password was persisted: %s", stored)
	}
}
