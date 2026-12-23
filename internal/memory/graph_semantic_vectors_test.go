package memory

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/config"

	chromem "github.com/philippgille/chromem-go"
)

const kgValidationText = "knowledge graph semantic validation"

// enableSemanticSearchWithCollection enables semantic search without the durable
// vector cache, for tests that only care about the index.
func (kg *KnowledgeGraph) enableSemanticSearchWithCollection(db *chromem.DB, embeddingFunc chromem.EmbeddingFunc, logger *slog.Logger) error {
	return kg.enableSemanticSearch(db, embeddingFunc, nil, nil, logger)
}

// kgVectorProvider records what it was asked to embed and can fail on a text.
type kgVectorProvider struct {
	mu        sync.Mutex
	texts     []string
	dimension int
	failing   string
}

func (p *kgVectorProvider) embed(_ context.Context, text string) ([]float32, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.texts = append(p.texts, text)
	if p.failing != "" && strings.Contains(text, p.failing) {
		return nil, errors.New("synthetic poisoned document")
	}
	vector := make([]float32, p.dimension)
	vector[0] = 1
	return vector, nil
}

func (p *kgVectorProvider) seen() []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return slices.Clone(p.texts)
}

func fixedFingerprint(name string) func() string { return func() string { return name } }

func openPlainKG(t *testing.T, path string) *KnowledgeGraph {
	t.Helper()
	kg, err := NewKnowledgeGraph(path, "", slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = kg.Close() })
	return kg
}

// startVectorKG opens the graph file like a fresh process: a new in-memory
// vector database, then the startup pass is awaited.
func startVectorKG(t *testing.T, path string, provider *kgVectorProvider, fingerprint func() string) *KnowledgeGraph {
	t.Helper()
	kg := openPlainKG(t, path)
	if err := kg.enableSemanticSearch(chromem.NewDB(), provider.embed, nil, fingerprint, kg.logger); err != nil {
		t.Fatal(err)
	}
	deadline := time.Now().Add(30 * time.Second)
	for {
		kg.semanticMu.Lock()
		running := kg.semanticDrainRunning
		kg.semanticMu.Unlock()
		if !running {
			return kg
		}
		if time.Now().After(deadline) {
			t.Fatal("semantic startup drain did not finish")
		}
		time.Sleep(5 * time.Millisecond)
	}
}

// seedVectorKG indexes the nodes a and b and the edge between them, then closes.
func seedVectorKG(t *testing.T) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "kg.db")
	kg := startVectorKG(t, path, &kgVectorProvider{dimension: 2}, fixedFingerprint("model-a"))
	insertDirtyNode(t, kg, "a", "Node a")
	insertDirtyNode(t, kg, "b", "Node b")
	insertDirtyEdge(t, kg, "a", "b", "link")
	if err := kg.RunSemanticReindex(); err != nil {
		t.Fatal(err)
	}
	if err := kg.Close(); err != nil {
		t.Fatal(err)
	}
	return path
}

func vectorCounts(t *testing.T, db *sql.DB) (nodes, edges int) {
	t.Helper()
	if err := db.QueryRow(`SELECT (SELECT COUNT(*) FROM kg_node_vectors), (SELECT COUNT(*) FROM kg_edge_vectors)`).Scan(&nodes, &edges); err != nil {
		t.Fatal(err)
	}
	return nodes, edges
}

func TestKGSemanticVectorsSurviveRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "kg.db")
	first := startVectorKG(t, path, &kgVectorProvider{dimension: 2}, fixedFingerprint("model-a"))
	var ids []string
	for i := 0; i < 30; i++ {
		id := fmt.Sprintf("n%02d", i)
		insertDirtyNode(t, first, id, "Node "+id)
		ids = append(ids, id)
	}
	for i := 1; i < 30; i++ {
		target := fmt.Sprintf("n%02d", i)
		insertDirtyEdge(t, first, "n00", target, "link to "+target)
		ids = append(ids, "edge://n00\x00"+target+"\x00uses")
	}
	if err := first.RunSemanticReindex(); err != nil {
		t.Fatal(err)
	}
	contents := make(map[string]string, len(ids))
	for _, id := range ids {
		doc, err := first.semanticIndex().Collection.GetByID(t.Context(), id)
		if err != nil {
			t.Fatalf("document %q not indexed: %v", id, err)
		}
		contents[id] = doc.Content
	}
	if err := first.Close(); err != nil {
		t.Fatal(err)
	}

	provider := &kgVectorProvider{dimension: 2}
	second := startVectorKG(t, path, provider, fixedFingerprint("model-a"))
	if got := provider.seen(); !slices.Equal(got, []string{kgValidationText}) {
		t.Fatalf("provider saw %d texts after the restart, want only the validation text", len(got))
	}
	collection := second.semanticIndex().Collection
	if collection.Count() != len(ids) {
		t.Fatalf("documents after restart = %d, want %d", collection.Count(), len(ids))
	}
	for id, content := range contents {
		doc, err := collection.GetByID(t.Context(), id)
		if err != nil || doc.Content != content {
			t.Fatalf("document %q after restart = %q, %v", id, doc.Content, err)
		}
	}
	if nodes, edges := dirtyCounts(t, second); nodes != 0 || edges != 0 {
		t.Fatalf("dirty = %d nodes, %d edges after the restart", nodes, edges)
	}
}

func TestKGSemanticVectorsRecomputedWhenUnusable(t *testing.T) {
	damage := func(blob string) func(*testing.T, *KnowledgeGraph) {
		return func(t *testing.T, kg *KnowledgeGraph) {
			t.Helper()
			if _, err := kg.db.Exec(`UPDATE kg_node_vectors SET vector=` + blob + ` WHERE node_rowid=(SELECT rowid FROM kg_nodes WHERE id='a')`); err != nil {
				t.Fatal(err)
			}
		}
	}
	for _, tc := range []struct {
		name        string
		damage      func(*testing.T, *KnowledgeGraph)
		fingerprint string
		dimension   int
		embedded    int
	}{
		{name: "other fingerprint", fingerprint: "model-b", dimension: 2, embedded: 3},
		{name: "other dimension", fingerprint: "model-a", dimension: 3, embedded: 3},
		{name: "short blob", damage: damage(`x'0000'`), fingerprint: "model-a", dimension: 2, embedded: 1},
		{name: "non-finite blob", damage: damage(`x'0000c07f0000803f'`), fingerprint: "model-a", dimension: 2, embedded: 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			path := seedVectorKG(t)
			if tc.damage != nil {
				plain := openPlainKG(t, path)
				tc.damage(t, plain)
				if err := plain.Close(); err != nil {
					t.Fatal(err)
				}
			}
			provider := &kgVectorProvider{dimension: tc.dimension}
			kg := startVectorKG(t, path, provider, fixedFingerprint(tc.fingerprint))
			if got := len(provider.seen()) - 1; got != tc.embedded {
				t.Fatalf("embedded texts = %d, want %d", got, tc.embedded)
			}
			var length int
			var fingerprint string
			if err := kg.db.QueryRow(`SELECT length(v.vector), v.fingerprint FROM kg_node_vectors v
				JOIN kg_nodes n ON n.rowid=v.node_rowid WHERE n.id='a'`).Scan(&length, &fingerprint); err != nil {
				t.Fatal(err)
			}
			if length != 4*tc.dimension || fingerprint != tc.fingerprint {
				t.Fatalf("stored vector = %d bytes of %q, want it replaced", length, fingerprint)
			}
		})
	}
}

func TestKGSemanticVectorsStopAfterBackendSwitch(t *testing.T) {
	var fingerprint atomic.Value
	fingerprint.Store("model-a")
	kg := startVectorKG(t, filepath.Join(t.TempDir(), "kg.db"), &kgVectorProvider{dimension: 2},
		func() string { return fingerprint.Load().(string) })
	for _, step := range []struct{ id, fingerprint string }{{"a", "model-b"}, {"b", "model-a"}} {
		fingerprint.Store(step.fingerprint)
		insertDirtyNode(t, kg, step.id, "Node "+step.id)
		if err := kg.RunSemanticReindex(); err != nil {
			t.Fatal(err)
		}
	}
	if nodes, _ := vectorCounts(t, kg.db); nodes != 0 {
		t.Fatalf("stored vectors after a backend switch = %d, want none", nodes)
	}
}

func TestKGSemanticVectorsLeaveWithTheirFact(t *testing.T) {
	kg := startVectorKG(t, filepath.Join(t.TempDir(), "kg.db"), &kgVectorProvider{dimension: 2}, fixedFingerprint("model-a"))
	for _, id := range []string{"a", "b", "c", "d"} {
		insertDirtyNode(t, kg, id, "Node "+id)
	}
	insertDirtyEdge(t, kg, "a", "b", "first")
	insertDirtyEdge(t, kg, "c", "d", "second")
	if err := kg.RunSemanticReindex(); err != nil {
		t.Fatal(err)
	}
	expect := func(step string, wantNodes, wantEdges int) {
		t.Helper()
		if nodes, edges := vectorCounts(t, kg.db); nodes != wantNodes || edges != wantEdges {
			t.Fatalf("%s: vectors = %d nodes, %d edges; want %d, %d", step, nodes, edges, wantNodes, wantEdges)
		}
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := kg.db.Exec(query, args...); err != nil {
			t.Fatal(err)
		}
	}
	expect("indexed", 4, 2)
	exec(`UPDATE kg_nodes SET label='Renamed' WHERE id='a'`)
	expect("node text changed", 3, 2)
	exec(`UPDATE kg_edges SET properties='{"notes":"edited"}' WHERE source='c'`)
	expect("edge text changed", 3, 1)
	if err := kg.DeleteNode("b"); err != nil {
		t.Fatal(err)
	}
	expect("node deleted with its edge", 2, 0)

	// A credential in the label withholds the node; in a property it is only redacted.
	exec(`UPDATE kg_nodes SET label=? WHERE id='c'`, "login "+precheckCredential)
	expect("credential written", 1, 0)
	// A vector that survived, for example from before the policy knew the
	// pattern, is removed by the pass that withholds the node.
	exec(`INSERT INTO kg_node_vectors (node_rowid, content_hash, fingerprint, vector)
		SELECT rowid, 'old', 'model-a', x'0000803f00000000' FROM kg_nodes WHERE id='c'`)
	if err := kg.RunSemanticReindex(); err != nil {
		t.Fatal(err)
	}
	var withheld int
	if err := kg.db.QueryRow(`SELECT COUNT(*) FROM kg_node_vectors v JOIN kg_nodes n ON n.rowid=v.node_rowid WHERE n.id='c'`).Scan(&withheld); err != nil {
		t.Fatal(err)
	}
	if withheld != 0 {
		t.Fatal("withheld node kept a stored vector")
	}
}

func TestKGSemanticVectorsResetVersusStart(t *testing.T) {
	path := seedVectorKG(t)
	kg := startVectorKG(t, path, &kgVectorProvider{dimension: 2}, fixedFingerprint("model-a"))
	if nodes, edges := vectorCounts(t, kg.db); nodes != 2 || edges != 1 {
		t.Fatalf("vectors after a start = %d nodes, %d edges; want them kept", nodes, edges)
	}
	if err := kg.ResetSemanticIndex(); err != nil {
		t.Fatal(err)
	}
	if nodes, edges := vectorCounts(t, kg.db); nodes != 0 || edges != 0 {
		t.Fatalf("vectors after a reset = %d nodes, %d edges", nodes, edges)
	}
}

// After a restart nearly every row is a hit, so texts that always fail must not
// keep the rest of the graph out of the index.
func TestKGReindexAfterRestartPassesProviderOutage(t *testing.T) {
	path := filepath.Join(t.TempDir(), "kg.db")
	first := startVectorKG(t, path, &kgVectorProvider{dimension: 2}, fixedFingerprint("model-a"))
	var stored []string
	for i := 0; i < 60; i++ {
		id := fmt.Sprintf("n%02d", i)
		insertDirtyNode(t, first, id, "Node "+id)
		stored = append(stored, id)
	}
	for _, pair := range [][2]string{{"n00", "n01"}, {"n30", "n31"}, {"n58", "n59"}} {
		insertDirtyEdge(t, first, pair[0], pair[1], "stored")
		stored = append(stored, "edge://"+pair[0]+"\x00"+pair[1]+"\x00uses")
	}
	if err := first.RunSemanticReindex(); err != nil {
		t.Fatal(err)
	}
	if err := first.Close(); err != nil {
		t.Fatal(err)
	}
	// New rows without a stored vector: three that fail and sort first, and one
	// that is only skipped because the provider then counts as down.
	plain := openPlainKG(t, path)
	for _, id := range []string{"a0", "a1", "a2"} {
		insertDirtyNode(t, plain, id, "poisoned "+id)
	}
	insertDirtyNode(t, plain, "z", "Node z")
	insertDirtyEdge(t, plain, "a0", "n10", "into a failed node")
	insertDirtyEdge(t, plain, "z", "n10", "into a skipped node")
	if err := plain.Close(); err != nil {
		t.Fatal(err)
	}

	provider := &kgVectorProvider{dimension: 2, failing: "poisoned"}
	kg := startVectorKG(t, path, provider, fixedFingerprint("model-a"))
	for _, id := range stored {
		if _, err := kg.semanticIndex().Collection.GetByID(t.Context(), id); err != nil {
			t.Fatalf("stored document %q not indexed: %v", id, err)
		}
	}
	if nodes, edges := dirtyCounts(t, kg); nodes != 4 || edges != 2 {
		t.Fatalf("dirty = %d nodes, %d edges; want the 4 new nodes and their 2 edges", nodes, edges)
	}
	if got := len(provider.seen()); got != 4 {
		t.Fatalf("provider calls = %d, want validation and 3 failures", got)
	}
}

func TestKGSemanticVectorsStayOutOfSnapshots(t *testing.T) {
	root := t.TempDir()
	cfg := &config.Config{}
	cfg.Directories.DataDir = root
	cfg.Directories.VectorDBDir = filepath.Join(root, "vectors")
	cfg.SQLite.ShortTermPath = filepath.Join(root, "stm.db")
	cfg.SQLite.KnowledgeGraphPath = seedVectorKG(t)
	if err := os.MkdirAll(cfg.Directories.VectorDBDir, 0700); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{cfg.SQLite.ShortTermPath, config.DocumentCorpusPath(cfg)} {
		db, err := sql.Open("sqlite", path)
		if err != nil {
			t.Fatal(err)
		}
		_, err = db.Exec(`CREATE TABLE fixture(value TEXT)`)
		db.Close()
		if err != nil {
			t.Fatal(err)
		}
	}
	out := t.TempDir()
	destinations := map[string]string{}
	for _, name := range []string{"short_term.sqlite", "knowledge_graph.sqlite", "documents.sqlite"} {
		destinations[name] = filepath.Join(out, name)
	}
	if err := CaptureMemorySnapshots(t.Context(), cfg, destinations); err != nil {
		t.Fatal(err)
	}

	entries, err := os.ReadDir(out)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != len(destinations) {
		t.Fatalf("snapshot directory holds %v, want no side files", entries)
	}
	check := func(path string, wantNodeVectors, wantEdgeVectors int) {
		t.Helper()
		db, err := sql.Open("sqlite", snapshotSQLiteURI(path, "mode=ro"))
		if err != nil {
			t.Fatal(err)
		}
		defer db.Close()
		var nodes, edges int
		if err := db.QueryRow(`SELECT (SELECT COUNT(*) FROM kg_nodes), (SELECT COUNT(*) FROM kg_edges)`).Scan(&nodes, &edges); err != nil {
			t.Fatal(err)
		}
		if nodes != 2 || edges != 1 {
			t.Fatalf("%s holds %d nodes, %d edges; want 2, 1", path, nodes, edges)
		}
		if nodes, edges := vectorCounts(t, db); nodes != wantNodeVectors || edges != wantEdgeVectors {
			t.Fatalf("%s holds %d node and %d edge vectors; want %d, %d", path, nodes, edges, wantNodeVectors, wantEdgeVectors)
		}
	}
	check(cfg.SQLite.KnowledgeGraphPath, 2, 1)
	// Last, because opening the WAL copy creates its side files.
	check(destinations["knowledge_graph.sqlite"], 0, 0)
}
