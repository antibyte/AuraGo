package memory

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/memory/kgsemantic"

	chromem "github.com/philippgille/chromem-go"
)

// enableIdleSemanticKG enables semantic search on an empty graph and waits for
// the startup pass, so that rows inserted afterwards are only touched by the test.
func enableIdleSemanticKG(t *testing.T, embed chromem.EmbeddingFunc) *KnowledgeGraph {
	t.Helper()
	kg := newTestKG(t)
	if err := kg.enableSemanticSearchWithCollection(chromem.NewDB(), embed, nil); err != nil {
		t.Fatal(err)
	}
	waitForSemanticReindexIdle(t, kg)
	return kg
}

// insertDirtyNode writes a pending row directly, without any inline indexing.
func insertDirtyNode(t *testing.T, kg *KnowledgeGraph, id, label string) {
	t.Helper()
	if _, err := kg.db.Exec(`INSERT INTO kg_nodes (id, label, properties, updated_at) VALUES (?, ?, '{}', '2026-01-01 00:00:00')`, id, label); err != nil {
		t.Fatal(err)
	}
}

func insertDirtyEdge(t *testing.T, kg *KnowledgeGraph, source, target, notes string) {
	t.Helper()
	if _, err := kg.db.Exec(`INSERT INTO kg_edges (source, target, relation, properties, updated_at) VALUES (?, ?, 'uses', ?, '2026-01-01 00:00:00')`,
		source, target, fmt.Sprintf(`{"notes":%q}`, notes)); err != nil {
		t.Fatal(err)
	}
}

func dirtyCounts(t *testing.T, kg *KnowledgeGraph) (int, int) {
	t.Helper()
	nodes, edges, err := kg.DirtySemanticCounts()
	if err != nil {
		t.Fatal(err)
	}
	return nodes, edges
}

func TestKGReindexKeepsProgressWhenProviderStaysDown(t *testing.T) {
	boom := errors.New("synthetic provider outage")
	var calls atomic.Int32
	var limit atomic.Int32
	limit.Store(1 << 20)
	kg := enableIdleSemanticKG(t, func(context.Context, string) ([]float32, error) {
		if calls.Add(1) > limit.Load() {
			return nil, boom
		}
		return []float32{1, 0}, nil
	})
	total := 2*kgsemantic.ReindexDocumentBatchSize + 10
	for i := 0; i < total; i++ {
		insertDirtyNode(t, kg, fmt.Sprintf("n%02d", i), fmt.Sprintf("Node %02d", i))
	}

	const succeeding = 30
	calls.Store(0)
	limit.Store(succeeding)
	if err := kg.RunSemanticReindex(); !errors.Is(err, boom) {
		t.Fatalf("RunSemanticReindex error = %v, want the provider error", err)
	}
	if got := calls.Load(); got != succeeding+3 {
		t.Fatalf("provider calls = %d, want %d (stop after 3 failures in a row)", got, succeeding+3)
	}
	if nodes, _ := dirtyCounts(t, kg); nodes != total-succeeding {
		t.Fatalf("dirty nodes = %d, want %d", nodes, total-succeeding)
	}

	calls.Store(0)
	limit.Store(1 << 20)
	if err := kg.RunSemanticReindex(); err != nil {
		t.Fatal(err)
	}
	if got := calls.Load(); got != int32(total-succeeding) {
		t.Fatalf("second pass provider calls = %d, want only the remaining %d", got, total-succeeding)
	}
	if nodes, _ := dirtyCounts(t, kg); nodes != 0 {
		t.Fatalf("dirty nodes = %d after recovery", nodes)
	}
}

func TestKGReindexPoisonedDocumentLeavesOnlyItsRowsDirty(t *testing.T) {
	poisoned := errors.New("synthetic poisoned document")
	var mu sync.Mutex
	var contents []string
	kg := enableIdleSemanticKG(t, func(_ context.Context, text string) ([]float32, error) {
		mu.Lock()
		contents = append(contents, text)
		mu.Unlock()
		if strings.Contains(text, "poisoned") {
			return nil, poisoned
		}
		return []float32{1, 0}, nil
	})
	for i := 0; i < 30; i++ {
		label := fmt.Sprintf("Node %02d", i)
		if i == 12 {
			label = "poisoned"
		}
		insertDirtyNode(t, kg, fmt.Sprintf("n%02d", i), label)
	}
	insertDirtyEdge(t, kg, "n01", "n02", "healthy")
	insertDirtyEdge(t, kg, "n11", "n12", "into")
	insertDirtyEdge(t, kg, "n12", "n13", "out of")

	if err := kg.RunSemanticReindex(); !errors.Is(err, poisoned) {
		t.Fatalf("RunSemanticReindex error = %v, want the document error", err)
	}
	nodes, edges := dirtyCounts(t, kg)
	if nodes != 1 || edges != 2 {
		t.Fatalf("dirty = %d nodes, %d edges; want the poisoned node and its 2 edges", nodes, edges)
	}
	if _, err := kg.semanticIndex().Collection.GetByID(t.Context(), "n29"); err != nil {
		t.Fatalf("node behind the poisoned one not indexed: %v", err)
	}
	if _, err := kg.semanticIndex().Collection.GetByID(t.Context(), "edge://n01\x00n02\x00uses"); err != nil {
		t.Fatalf("unrelated edge not indexed: %v", err)
	}
	mu.Lock()
	defer mu.Unlock()
	for _, content := range contents {
		if strings.Contains(content, "n12") {
			t.Fatalf("edge of a failed node was embedded: %q", content)
		}
	}
}

func TestKGReindexDropsEdgesMutatedWhileEmbedding(t *testing.T) {
	var kg *KnowledgeGraph
	var armed atomic.Bool
	mutate := func(query string) error {
		_, err := kg.db.Exec(query)
		return err
	}
	kg = enableIdleSemanticKG(t, func(_ context.Context, text string) ([]float32, error) {
		var err error
		switch {
		case armed.Load() && strings.Contains(text, "victim-delete"):
			err = mutate(`DELETE FROM kg_edges WHERE source='a' AND target='b'`)
		case armed.Load() && strings.Contains(text, "victim-change"):
			// updated_at stays the same, so only a full comparison can notice.
			err = mutate(`UPDATE kg_edges SET properties='{"notes":"replacement"}' WHERE source='c' AND target='d'`)
		}
		return []float32{1, 0}, err
	})
	for _, id := range []string{"a", "b", "c", "d"} {
		insertDirtyNode(t, kg, id, "Node "+id)
	}
	insertDirtyEdge(t, kg, "a", "b", "victim-delete")
	insertDirtyEdge(t, kg, "c", "d", "victim-change")
	armed.Store(true)
	if err := kg.RunSemanticReindex(); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"edge://a\x00b\x00uses", "edge://c\x00d\x00uses"} {
		if doc, err := kg.semanticIndex().Collection.GetByID(t.Context(), id); err == nil {
			t.Fatalf("outdated edge written to the index: %q", doc.Content)
		}
	}
	if _, edges := dirtyCounts(t, kg); edges != 1 {
		t.Fatalf("dirty edges = %d, want the changed edge", edges)
	}
}

func TestKGMergeNodesDoesNotReindexUnrelatedBacklog(t *testing.T) {
	release := make(chan struct{})
	var releaseOnce sync.Once
	var block atomic.Bool
	kg := enableIdleSemanticKG(t, func(ctx context.Context, text string) ([]float32, error) {
		if block.Load() && strings.Contains(text, "unrelated") {
			select {
			case <-release:
			case <-ctx.Done():
				return nil, ctx.Err()
			}
		}
		return []float32{1, 0}, nil
	})
	t.Cleanup(func() { releaseOnce.Do(func() { close(release) }) })
	for _, id := range []string{"target", "source", "peer", "client"} {
		insertDirtyNode(t, kg, id, "Node "+id)
	}
	insertDirtyEdge(t, kg, "source", "peer", "outgoing")
	insertDirtyEdge(t, kg, "client", "source", "incoming")
	insertDirtyNode(t, kg, "other", "unrelated node")
	insertDirtyNode(t, kg, "other2", "unrelated second node")
	insertDirtyEdge(t, kg, "other", "other2", "unrelated edge")

	block.Store(true)
	done := make(chan error, 1)
	go func() { done <- kg.MergeNodes("target", "source") }()
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("MergeNodes: %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("MergeNodes waited for the unrelated reindex backlog")
	}
	for _, id := range []string{"target", "edge://target\x00peer\x00uses", "edge://client\x00target\x00uses"} {
		if _, err := kg.semanticIndex().Collection.GetByID(t.Context(), id); err != nil {
			t.Fatalf("merged document %q not indexed: %v", id, err)
		}
	}
	if nodes, _ := dirtyCounts(t, kg); nodes != 4 {
		t.Fatalf("dirty nodes = %d, want the 4 untouched ones", nodes)
	}
}

func TestKGReindexReusesVectorsOfUnchangedTexts(t *testing.T) {
	var mu sync.Mutex
	var contents []string
	kg := enableIdleSemanticKG(t, func(_ context.Context, text string) ([]float32, error) {
		mu.Lock()
		contents = append(contents, text)
		mu.Unlock()
		return []float32{1, 0}, nil
	})
	for _, id := range []string{"hub", "a", "b", "c"} {
		insertDirtyNode(t, kg, id, "Node "+id)
	}
	for _, id := range []string{"a", "b", "c"} {
		insertDirtyEdge(t, kg, "hub", id, "link to "+id)
	}
	if err := kg.RunSemanticReindex(); err != nil {
		t.Fatal(err)
	}
	mu.Lock()
	contents = nil
	mu.Unlock()

	// Mentioning a node again changes none of its texts, but it makes the node
	// and all its edges dirty. Only the edited edge needs the provider.
	if _, err := kg.db.Exec(`UPDATE kg_nodes SET semantic_indexed_at=NULL WHERE id='hub'`); err != nil {
		t.Fatal(err)
	}
	if _, err := kg.db.Exec(`UPDATE kg_edges SET properties='{"notes":"edited"}' WHERE target='b'`); err != nil {
		t.Fatal(err)
	}
	if nodes, edges := dirtyCounts(t, kg); nodes != 1 || edges != 3 {
		t.Fatalf("dirty = %d nodes, %d edges; want the hub and its 3 edges", nodes, edges)
	}
	if err := kg.RunSemanticReindex(); err != nil {
		t.Fatal(err)
	}
	mu.Lock()
	defer mu.Unlock()
	if len(contents) != 1 || !strings.Contains(contents[0], "edited") {
		t.Fatalf("embedded texts = %q, want only the edited edge", contents)
	}
	if nodes, edges := dirtyCounts(t, kg); nodes != 0 || edges != 0 {
		t.Fatalf("dirty = %d nodes, %d edges after the pass", nodes, edges)
	}
}
