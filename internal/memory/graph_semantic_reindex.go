package memory

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"strings"
	"time"

	"aurago/internal/memory/kgsemantic"

	chromem "github.com/philippgille/chromem-go"
)

// After this many documents failed in a row the provider counts as down. The pass
// then only takes vectors it already has instead of spending its retries on
// every remaining row.
const semanticReindexMaxConsecutiveFailures = 3

// MergeNodes runs while the calling agent tool holds the session write lock, so
// it only indexes what fits into this budget and leaves the rest to the drain.
const semanticMergeIndexBudget = 30 * time.Second

var errSemanticIndexClosed = errors.New("knowledge graph semantic index is closed")

type semanticNodeSnapshot struct {
	label      string
	properties string
	protected  int
	updatedAt  string
}

type semanticEdgeSnapshot struct {
	updatedAt           string
	properties          string
	status              string
	statusReason        string
	supersededByClaimID string
	retractedAt         string
}

type semanticDirtyNode struct {
	node Node
	// snapshot is the row as loaded; nil when only the Node value is known.
	snapshot *semanticNodeSnapshot
	indexed  semanticRowVector
}

type semanticDirtyEdge struct {
	edge     Edge
	snapshot semanticEdgeSnapshot
	indexed  semanticRowVector
}

// semanticReindexPass collects the outcome of one run over dirty rows.
type semanticReindexPass struct {
	failed      int
	consecutive int
	firstErr    error
	failedNodes map[string]bool
	nodesMarked int
	edgesMarked int
	// embedded came from the provider, reused from the index or the stored
	// vectors, skipped had no vector while the provider counted as down.
	embedded int
	reused   int
	skipped  int
	// truncated reports that a load hit its row limit, so more rows may wait.
	truncated bool
}

func (p *semanticReindexPass) providerDown() bool {
	return p.consecutive >= semanticReindexMaxConsecutiveFailures
}

func (p *semanticReindexPass) err() error {
	if p.failed == 0 {
		return nil
	}
	return fmt.Errorf("semantic reindex: %d documents failed: %w", p.failed, p.firstErr)
}

// scheduleSemanticDrain asks the single background drain to index dirty rows.
// Requests made while it is running are coalesced into one further pass.
func (kg *KnowledgeGraph) scheduleSemanticDrain() {
	kg.semanticMu.Lock()
	idx := kg.semantic
	if idx == nil || kg.workerCtx.Err() != nil {
		kg.semanticMu.Unlock()
		return
	}
	if kg.semanticDrainRunning {
		kg.semanticDrainRequested = true
		kg.semanticMu.Unlock()
		return
	}
	kg.semanticDrainRunning = true
	kg.wg.Add(1)
	kg.semanticMu.Unlock()
	if idx.Logger != nil {
		idx.Logger.Debug("KG semantic reindex backlog drain scheduled")
	}
	go kg.runSemanticDrain()
}

func (kg *KnowledgeGraph) runSemanticDrain() {
	defer kg.wg.Done()
	for {
		pass, err := kg.runSemanticDrainPass()
		if idx := kg.semanticIndex(); idx != nil && idx.Logger != nil && kg.workerCtx.Err() == nil {
			if err != nil {
				idx.Logger.Warn("KG semantic reindex backlog drain failed", "error", err)
			} else if pass.nodesMarked+pass.edgesMarked > 0 {
				idx.Logger.Info("KG semantic reindex backlog drain completed")
			}
		}
		// A failed pass is only repeated for a new request, never on its own.
		more := err == nil && pass.truncated && pass.nodesMarked+pass.edgesMarked > 0

		// Deciding to exit and accepting a request share one mutex, so no
		// request can fall between them.
		kg.semanticMu.Lock()
		again := kg.workerCtx.Err() == nil && (more || kg.semanticDrainRequested)
		kg.semanticDrainRequested = false
		if !again {
			kg.semanticDrainRunning = false
			kg.semanticMu.Unlock()
			return
		}
		kg.semanticMu.Unlock()
	}
}

// runSemanticDrainPass waits for a pass that is already running instead of
// skipping, because that pass may have loaded its rows before the request.
func (kg *KnowledgeGraph) runSemanticDrainPass() (semanticReindexPass, error) {
	if err := lockMemoryMutex(kg.workerCtx, &kg.semanticPassMu); err != nil {
		return semanticReindexPass{}, err
	}
	defer kg.semanticPassMu.Unlock()
	kg.reindexInProgress.Store(true)
	defer kg.reindexInProgress.Store(false)
	return kg.runSemanticReindexPass(kg.workerCtx)
}

// RunSemanticReindex triggers a reindex of dirty KG nodes and edges into the
// semantic vector index. It is safe to call concurrently with searches.
func (kg *KnowledgeGraph) RunSemanticReindex() error {
	return kg.RunSemanticReindexContext(context.Background())
}

// RunSemanticReindexContext preserves dirty rows when the caller stops.
func (kg *KnowledgeGraph) RunSemanticReindexContext(ctx context.Context) error {
	if err := lockMemoryMutex(ctx, &kg.semanticPassMu); err != nil {
		return err
	}
	defer kg.semanticPassMu.Unlock()
	kg.reindexInProgress.Store(true)
	defer kg.reindexInProgress.Store(false)
	_, err := kg.runSemanticReindexPass(ctx)
	return err
}

// DrainSemanticReindexBacklog runs RunSemanticReindex up to maxPasses times while
// dirty semantic rows remain. It is intended for maintenance follow-up passes.
func (kg *KnowledgeGraph) DrainSemanticReindexBacklog(maxPasses int) (int, error) {
	return kg.DrainSemanticReindexBacklogContext(context.Background(), maxPasses)
}

func (kg *KnowledgeGraph) DrainSemanticReindexBacklogContext(ctx context.Context, maxPasses int) (int, error) {
	if kg == nil || kg.semanticIndex() == nil || maxPasses <= 0 {
		return 0, nil
	}

	passes := 0
	for pass := 0; pass < maxPasses; pass++ {
		if err := ctx.Err(); err != nil {
			return passes, err
		}
		backlog, _, _, err := kg.HasSemanticReindexBacklog()
		if err != nil {
			return passes, err
		}
		if !backlog {
			break
		}
		if err := kg.RunSemanticReindexContext(ctx); err != nil {
			return passes, err
		}
		passes++
	}
	return passes, nil
}

// RunSemanticReindexIfDue runs RunSemanticReindex only when the configured
// semantic_reindex_interval has elapsed since the last successful reindex.
// It returns whether a reindex was attempted.
func (kg *KnowledgeGraph) RunSemanticReindexIfDue() (bool, error) {
	return kg.RunSemanticReindexIfDueContext(context.Background())
}

func (kg *KnowledgeGraph) RunSemanticReindexIfDueContext(ctx context.Context) (bool, error) {
	if err := ctx.Err(); err != nil {
		return false, err
	}
	if kg.semanticIndex() == nil {
		return false, nil
	}
	if !kg.semanticPassMu.TryLock() {
		return false, nil
	}
	defer kg.semanticPassMu.Unlock()

	kg.lastSemanticReindexMu.Lock()
	interval := kg.semanticReindexInterval
	if interval <= 0 {
		interval = 5 * time.Minute
	}
	due := kg.lastSemanticReindex.IsZero() || time.Since(kg.lastSemanticReindex) >= interval
	kg.lastSemanticReindexMu.Unlock()
	if !due {
		return false, nil
	}

	kg.reindexInProgress.Store(true)
	defer kg.reindexInProgress.Store(false)
	_, err := kg.runSemanticReindexPass(ctx)
	return true, err
}

// runSemanticReindexPass indexes dirty nodes, then dirty edges. The caller
// holds semanticPassMu.
func (kg *KnowledgeGraph) runSemanticReindexPass(ctx context.Context) (semanticReindexPass, error) {
	pass := semanticReindexPass{failedNodes: make(map[string]bool)}
	if err := ctx.Err(); err != nil {
		return pass, err
	}
	idx := kg.semanticIndex()
	if idx == nil {
		kg.markSemanticReindexComplete()
		return pass, nil
	}
	err := kg.reindexDirtyRows(ctx, idx, &pass)
	if idx.Logger != nil {
		if pass.nodesMarked > 0 {
			idx.Logger.Info("KG semantic reindex: nodes indexed", "count", pass.nodesMarked, "pass_embedded", pass.embedded, "pass_reused", pass.reused)
		}
		if pass.edgesMarked > 0 {
			idx.Logger.Info("KG semantic reindex: edges indexed", "count", pass.edgesMarked, "pass_embedded", pass.embedded, "pass_reused", pass.reused)
		}
		if pass.failed > 0 {
			idx.Logger.Warn("KG semantic reindex: documents failed and stay pending", "count", pass.failed, "skipped", pass.skipped, "error", pass.firstErr)
		}
	}
	if err == nil {
		err = pass.err()
	}
	if err == nil {
		kg.markSemanticReindexComplete()
	}
	return pass, err
}

func (kg *KnowledgeGraph) reindexDirtyRows(ctx context.Context, idx *kgsemantic.Index, pass *semanticReindexPass) error {
	nodes, err := kg.loadDirtySemanticNodes(ctx, idx, `semantic_indexed_at IS NULL OR semantic_indexed_at < updated_at`)
	if err != nil {
		return err
	}
	pass.truncated = len(nodes) == knowledgeGraphSemanticReindexBacklogLimit
	if err := kg.reindexSemanticNodes(ctx, idx, nodes, pass); err != nil {
		return err
	}
	edges, err := kg.loadDirtySemanticEdges(ctx, idx, kgsemantic.EdgeDirtyCondition("e"))
	if err != nil {
		return err
	}
	pass.truncated = pass.truncated || len(edges) == knowledgeGraphSemanticReindexBacklogLimit
	return kg.reindexSemanticEdges(ctx, idx, edges, pass)
}

// loadDirtySemanticNodes reads under ReindexMu and releases it before any
// embedding call.
func (kg *KnowledgeGraph) loadDirtySemanticNodes(ctx context.Context, idx *kgsemantic.Index, where string, args ...any) ([]semanticDirtyNode, error) {
	idx.ReindexMu.Lock()
	defer idx.ReindexMu.Unlock()
	rows, err := kg.db.QueryContext(ctx, `
		SELECT id, label, properties, protected, COALESCE(updated_at, '')
		FROM kg_nodes
		WHERE `+where+`
		ORDER BY updated_at ASC, id ASC
		LIMIT ?
	`, append(args, knowledgeGraphSemanticReindexBacklogLimit)...)
	if err != nil {
		return nil, fmt.Errorf("load dirty nodes for semantic reindex: %w", err)
	}
	defer rows.Close()
	var nodes []semanticDirtyNode
	for rows.Next() {
		var n Node
		snapshot := &semanticNodeSnapshot{}
		if err := rows.Scan(&n.ID, &snapshot.label, &snapshot.properties, &snapshot.protected, &snapshot.updatedAt); err != nil {
			return nil, fmt.Errorf("scan dirty node for semantic reindex: %w", err)
		}
		n.Label = snapshot.label
		n.Properties = decodeKnowledgeGraphNodeProperties(idx.Logger, "reindex", n.ID, snapshot.properties, snapshot.protected)
		n.Protected = snapshot.protected != 0
		nodes = append(nodes, semanticDirtyNode{node: n, snapshot: snapshot})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate dirty nodes for semantic reindex: %w", err)
	}
	return nodes, nil
}

func (kg *KnowledgeGraph) loadDirtySemanticEdges(ctx context.Context, idx *kgsemantic.Index, where string, args ...any) ([]semanticDirtyEdge, error) {
	idx.ReindexMu.Lock()
	defer idx.ReindexMu.Unlock()
	rows, err := kg.db.QueryContext(ctx, `
		SELECT e.source, e.target, e.relation, e.properties, COALESCE(e.updated_at, ''),
			COALESCE(e.status, ''), COALESCE(e.status_reason, ''),
			COALESCE(e.superseded_by_claim_id, ''), COALESCE(e.retracted_at, '')
		FROM kg_edges e
		WHERE `+where+`
		ORDER BY e.updated_at ASC,e.source ASC,e.target ASC,e.relation ASC
		LIMIT ?
	`, append(args, knowledgeGraphSemanticReindexBacklogLimit)...)
	if err != nil {
		return nil, fmt.Errorf("load dirty edges for semantic reindex: %w", err)
	}
	defer rows.Close()
	var edges []semanticDirtyEdge
	for rows.Next() {
		d, err := scanSemanticDirtyEdge(rows)
		if err != nil {
			return nil, err
		}
		if strings.TrimSpace(d.snapshot.properties) != "" {
			if err := json.Unmarshal([]byte(d.snapshot.properties), &d.edge.Properties); err != nil {
				return nil, fmt.Errorf("decode dirty edge properties for semantic reindex %s -> %s (%s): %w", d.edge.Source, d.edge.Target, d.edge.Relation, err)
			}
		}
		if d.edge.Properties == nil {
			d.edge.Properties = make(map[string]string)
		}
		edges = append(edges, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate dirty edges for semantic reindex: %w", err)
	}
	return edges, nil
}

func scanSemanticDirtyEdge(rows *sql.Rows) (semanticDirtyEdge, error) {
	var d semanticDirtyEdge
	if err := rows.Scan(&d.edge.Source, &d.edge.Target, &d.edge.Relation, &d.snapshot.properties,
		&d.snapshot.updatedAt, &d.snapshot.status, &d.snapshot.statusReason,
		&d.snapshot.supersededByClaimID, &d.snapshot.retractedAt); err != nil {
		return d, fmt.Errorf("scan edge for semantic reindex: %w", err)
	}
	return d, nil
}

// reindexSemanticNodes works through nodes chunk by chunk and stores the
// progress of each chunk at once, so a later failure loses nothing.
func (kg *KnowledgeGraph) reindexSemanticNodes(ctx context.Context, idx *kgsemantic.Index, nodes []semanticDirtyNode, pass *semanticReindexPass) error {
	for start := 0; start < len(nodes); start += kgsemantic.ReindexDocumentBatchSize {
		chunk := nodes[start:min(start+kgsemantic.ReindexDocumentBatchSize, len(nodes))]
		done, indexedAt, err := kg.indexSemanticNodeChunk(ctx, idx, chunk, pass)
		if err != nil {
			return err
		}
		if err := kg.markSemanticNodesIndexedAt(ctx, idx, done, indexedAt); err != nil {
			return err
		}
		pass.nodesMarked += len(done)
	}
	return nil
}

func (kg *KnowledgeGraph) reindexSemanticEdges(ctx context.Context, idx *kgsemantic.Index, edges []semanticDirtyEdge, pass *semanticReindexPass) error {
	// An edge of a failed node stays dirty whatever happens to the edge itself.
	ready := edges[:0]
	for _, d := range edges {
		if !pass.failedNodes[d.edge.Source] && !pass.failedNodes[d.edge.Target] {
			ready = append(ready, d)
		}
	}
	for start := 0; start < len(ready); start += kgsemantic.ReindexDocumentBatchSize {
		chunk := ready[start:min(start+kgsemantic.ReindexDocumentBatchSize, len(ready))]
		done, indexedAt, err := kg.indexSemanticEdgeChunk(ctx, idx, chunk, pass)
		if err != nil {
			return err
		}
		if err := kg.markSemanticEdgesIndexedAt(ctx, idx, done, indexedAt); err != nil {
			return err
		}
		pass.edgesMarked += len(done)
	}
	return nil
}

// embedSemanticDocument fills in the vector of one document, with its own
// timeout and retries. No lock may be held here.
func (kg *KnowledgeGraph) embedSemanticDocument(ctx context.Context, idx *kgsemantic.Index, op string, doc *chromem.Document) error {
	return kg.retrySemanticEmbeddingContext(ctx, op, func(callCtx context.Context) error {
		embedding, err := idx.EmbeddingFunc(callCtx, doc.Content)
		if err != nil {
			return err
		}
		if len(embedding) == 0 {
			return errors.New("embedding provider returned an empty vector")
		}
		doc.Embedding = embedding
		return nil
	})
}

// reuseSemanticVector takes over the indexed vector when the text is the same.
// One updated node makes all its edges dirty, and most of them did not change.
func reuseSemanticVector(ctx context.Context, idx *kgsemantic.Index, doc *chromem.Document) bool {
	collection := semanticCollection(idx)
	if collection == nil {
		return false
	}
	stored, err := collection.GetByID(ctx, doc.ID)
	if err != nil || stored.Content != doc.Content || len(stored.Embedding) == 0 {
		return false
	}
	doc.Embedding = stored.Embedding
	return true
}

// reuseStoredSemanticVector takes over the vector an earlier run stored for the
// same text.
func reuseStoredSemanticVector(doc *chromem.Document, stored semanticStoredVector) bool {
	if stored.hash != contentSHA256(doc.Content) {
		return false
	}
	doc.Embedding = stored.vector
	return true
}

// tryEmbed records the outcome in pass and returns where the vector came from.
// It returns an error only when the caller's context ended.
func (kg *KnowledgeGraph) tryEmbed(ctx context.Context, idx *kgsemantic.Index, op string, doc *chromem.Document, stored semanticStoredVector, pass *semanticReindexPass) (semanticVectorOrigin, error) {
	if err := ctx.Err(); err != nil {
		return semanticVectorMissing, err
	}
	if reuseSemanticVector(ctx, idx, doc) {
		pass.reused++
		return semanticVectorFromIndex, nil
	}
	if reuseStoredSemanticVector(doc, stored) {
		pass.reused++
		return semanticVectorFromStore, nil
	}
	if pass.providerDown() {
		pass.skipped++
		return semanticVectorMissing, nil
	}
	err := kg.embedSemanticDocument(ctx, idx, op, doc)
	if ctxErr := ctx.Err(); ctxErr != nil {
		return semanticVectorMissing, ctxErr
	}
	if err != nil {
		if pass.firstErr == nil {
			pass.firstErr = err
		}
		pass.failed++
		pass.consecutive++
		return semanticVectorMissing, nil
	}
	pass.consecutive = 0
	pass.embedded++
	return semanticVectorFromProvider, nil
}

// indexSemanticNodeChunk embeds without a lock, then writes under MutationMu
// only what still matches SQLite. It returns the rows that may be marked and
// the timestamp to mark them with.
func (kg *KnowledgeGraph) indexSemanticNodeChunk(ctx context.Context, idx *kgsemantic.Index, chunk []semanticDirtyNode, pass *semanticReindexPass) ([]semanticDirtyNode, string, error) {
	ready := make([]semanticDirtyNode, 0, len(chunk))
	docs := make(map[string]chromem.Document, len(chunk))
	withheld := make(map[string]bool)
	stored := kg.loadSemanticNodeVectors(ctx, idx, chunk)
	for _, d := range chunk {
		content := ""
		if kgsemantic.ShouldIndexNode(semanticNodeContent(d.node)) {
			content = kgsemantic.BuildNodeContent(semanticNodeContent(d.node))
		}
		if content != "" {
			doc := chromem.Document{
				ID:      d.node.ID,
				Content: content,
				Metadata: map[string]string{
					"node_id": d.node.ID,
					"label":   d.node.Label,
				},
			}
			// A rejected node counts as handled, so its dirty flag clears and the
			// next pass does not pick it up again; its SQLite row stays untouched.
			if !semanticDocumentAllowed(doc) {
				withheld[d.node.ID] = true
			} else {
				origin, err := kg.tryEmbed(ctx, idx, "node_reindex", &doc, stored[doc.ID], pass)
				if err != nil {
					return nil, "", err
				}
				if origin == semanticVectorMissing {
					pass.failedNodes[d.node.ID] = true
					continue
				}
				d.indexed = semanticRowVector{content: doc.Content, vector: doc.Embedding, origin: origin}
				docs[d.node.ID] = doc
			}
		}
		ready = append(ready, d)
	}
	if len(ready) == 0 {
		return nil, "", nil
	}

	if err := lockMemoryMutex(ctx, &idx.MutationMu); err != nil {
		return nil, "", err
	}
	defer idx.MutationMu.Unlock()
	if idx.Collection == nil {
		return nil, "", errSemanticIndexClosed
	}
	// Taken before the recheck: a later write is newer than this mark.
	indexedAt := formatKGTimestamp(time.Now())
	currentByID, err := kg.loadSemanticNodeSnapshots(ctx, ready)
	if err != nil {
		return nil, "", err
	}
	done := ready[:0]
	var add []chromem.Document
	var remove []string
	for _, d := range ready {
		current, exists := currentByID[d.node.ID]
		if !exists || !semanticNodeUnchanged(idx, d, current) {
			continue
		}
		if withheld[d.node.ID] {
			remove = append(remove, d.node.ID)
		} else if doc, ok := docs[d.node.ID]; ok {
			add = append(add, doc)
		}
		done = append(done, d)
	}
	if len(remove) > 0 {
		if err := removeSemanticDocumentsLocked(ctx, idx, remove); err != nil {
			return nil, "", fmt.Errorf("drop withheld semantic nodes: %w", err)
		}
		if idx.Logger != nil {
			idx.Logger.Info("KG semantic reindex: nodes withheld from embedding by the credential policy", "count", len(remove))
		}
	}
	if len(add) > 0 {
		if err := idx.Collection.AddDocuments(ctx, add, 1); err != nil {
			return nil, "", fmt.Errorf("store semantic node vectors: %w", err)
		}
		idx.Mu.Lock()
		for _, doc := range add {
			idx.SetContentCacheEntry(doc.ID, doc.Content)
		}
		idx.Mu.Unlock()
	}
	return done, indexedAt, nil
}

func semanticNodeUnchanged(idx *kgsemantic.Index, d semanticDirtyNode, current semanticNodeSnapshot) bool {
	if d.snapshot != nil {
		return current == *d.snapshot
	}
	if current.label != d.node.Label || current.protected != boolToInt(d.node.Protected) {
		return false
	}
	properties := decodeKnowledgeGraphNodeProperties(idx.Logger, "reindex-recheck", d.node.ID, current.properties, current.protected)
	return maps.Equal(properties, d.node.Properties)
}

func (kg *KnowledgeGraph) indexSemanticEdgeChunk(ctx context.Context, idx *kgsemantic.Index, chunk []semanticDirtyEdge, pass *semanticReindexPass) ([]semanticDirtyEdge, string, error) {
	ready := make([]semanticDirtyEdge, 0, len(chunk))
	docs := make(map[string]chromem.Document, len(chunk))
	withheld := make(map[string]bool)
	stored := kg.loadSemanticEdgeVectors(ctx, idx, chunk)
	for _, d := range chunk {
		content := kgsemantic.BuildEdgeContent(semanticEdgeContent(d.edge))
		if content != "" {
			doc := chromem.Document{
				ID:      semanticEdgeDocID(d.edge),
				Content: content,
				Metadata: map[string]string{
					"source":   d.edge.Source,
					"target":   d.edge.Target,
					"relation": d.edge.Relation,
				},
			}
			// A rejected edge counts as handled, so its dirty flag clears; its
			// SQLite row stays untouched.
			if !semanticDocumentAllowed(doc) {
				withheld[doc.ID] = true
			} else {
				origin, err := kg.tryEmbed(ctx, idx, "edge_reindex", &doc, stored[doc.ID], pass)
				if err != nil {
					return nil, "", err
				}
				if origin == semanticVectorMissing {
					continue
				}
				d.indexed = semanticRowVector{content: doc.Content, vector: doc.Embedding, origin: origin}
				docs[doc.ID] = doc
			}
		}
		ready = append(ready, d)
	}
	if len(ready) == 0 {
		return nil, "", nil
	}

	if err := lockMemoryMutex(ctx, &idx.MutationMu); err != nil {
		return nil, "", err
	}
	defer idx.MutationMu.Unlock()
	if idx.Collection == nil {
		return nil, "", errSemanticIndexClosed
	}
	indexedAt := formatKGTimestamp(time.Now())
	currentByID, err := kg.loadSemanticEdgeSnapshots(ctx, ready)
	if err != nil {
		return nil, "", err
	}
	done := ready[:0]
	var add []chromem.Document
	var remove []string
	for _, d := range ready {
		id := semanticEdgeDocID(d.edge)
		if current, exists := currentByID[id]; !exists || current != d.snapshot {
			continue
		}
		if withheld[id] {
			remove = append(remove, id)
		} else if doc, ok := docs[id]; ok {
			add = append(add, doc)
		}
		done = append(done, d)
	}
	if len(remove) > 0 {
		if err := removeSemanticDocumentsLocked(ctx, idx, remove); err != nil {
			return nil, "", fmt.Errorf("drop withheld semantic edges: %w", err)
		}
		if idx.Logger != nil {
			idx.Logger.Info("KG semantic reindex: edges withheld from embedding by the credential policy", "count", len(remove))
		}
	}
	if len(add) > 0 {
		if err := idx.Collection.AddDocuments(ctx, add, 1); err != nil {
			return nil, "", fmt.Errorf("store semantic edge vectors: %w", err)
		}
	}
	return done, indexedAt, nil
}

func semanticEdgeDocID(edge Edge) string {
	return "edge://" + edge.Source + "\x00" + edge.Target + "\x00" + edge.Relation
}

// upsertSemanticNodeReindexBatch indexes nodes a caller loaded earlier and
// returns the IDs that are still current.
func (kg *KnowledgeGraph) upsertSemanticNodeReindexBatch(ctx context.Context, idx *kgsemantic.Index, nodes []Node) ([]string, error) {
	if idx == nil || len(nodes) == 0 {
		return nil, nil
	}
	dirty := make([]semanticDirtyNode, len(nodes))
	for i, node := range nodes {
		dirty[i] = semanticDirtyNode{node: node}
	}
	pass := semanticReindexPass{failedNodes: make(map[string]bool)}
	done, _, err := kg.indexSemanticNodeChunk(ctx, idx, dirty, &pass)
	if err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(done))
	for _, d := range done {
		ids = append(ids, d.node.ID)
	}
	return ids, pass.err()
}

func (kg *KnowledgeGraph) loadSemanticNodeSnapshots(ctx context.Context, nodes []semanticDirtyNode) (map[string]semanticNodeSnapshot, error) {
	const chunkSize = 400
	snapshots := make(map[string]semanticNodeSnapshot, len(nodes))
	for start := 0; start < len(nodes); start += chunkSize {
		chunk := nodes[start:min(start+chunkSize, len(nodes))]
		placeholders := make([]string, 0, len(chunk))
		args := make([]any, 0, len(chunk))
		for _, d := range chunk {
			placeholders = append(placeholders, "?")
			args = append(args, d.node.ID)
		}
		rows, err := kg.db.QueryContext(ctx, `SELECT id,label,properties,protected,COALESCE(updated_at,'') FROM kg_nodes WHERE id IN (`+strings.Join(placeholders, ",")+")", args...)
		if err != nil {
			return nil, fmt.Errorf("batch recheck dirty semantic nodes: %w", err)
		}
		for rows.Next() {
			var id string
			var snapshot semanticNodeSnapshot
			if err := rows.Scan(&id, &snapshot.label, &snapshot.properties, &snapshot.protected, &snapshot.updatedAt); err != nil {
				rows.Close()
				return nil, fmt.Errorf("scan current semantic node snapshot: %w", err)
			}
			snapshots[id] = snapshot
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return nil, fmt.Errorf("iterate current semantic node snapshots: %w", err)
		}
		if err := rows.Close(); err != nil {
			return nil, fmt.Errorf("close current semantic node snapshots: %w", err)
		}
	}
	return snapshots, nil
}

// loadSemanticEdgeSnapshots returns the current rows keyed by document ID.
func (kg *KnowledgeGraph) loadSemanticEdgeSnapshots(ctx context.Context, edges []semanticDirtyEdge) (map[string]semanticEdgeSnapshot, error) {
	conditions := make([]string, 0, len(edges))
	args := make([]any, 0, 3*len(edges))
	for _, d := range edges {
		conditions = append(conditions, "(source = ? AND target = ? AND relation = ?)")
		args = append(args, d.edge.Source, d.edge.Target, d.edge.Relation)
	}
	rows, err := kg.db.QueryContext(ctx, `
		SELECT source, target, relation, properties, COALESCE(updated_at, ''),
			COALESCE(status, ''), COALESCE(status_reason, ''),
			COALESCE(superseded_by_claim_id, ''), COALESCE(retracted_at, '')
		FROM kg_edges WHERE `+strings.Join(conditions, " OR "), args...)
	if err != nil {
		return nil, fmt.Errorf("batch recheck dirty semantic edges: %w", err)
	}
	defer rows.Close()
	snapshots := make(map[string]semanticEdgeSnapshot, len(edges))
	for rows.Next() {
		d, err := scanSemanticDirtyEdge(rows)
		if err != nil {
			return nil, err
		}
		snapshots[semanticEdgeDocID(d.edge)] = d.snapshot
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate current semantic edge snapshots: %w", err)
	}
	return snapshots, nil
}

// markSemanticNodesIndexedAt clears the dirty mark of rows that are unchanged
// and stores their vectors in the same transaction.
func (kg *KnowledgeGraph) markSemanticNodesIndexedAt(ctx context.Context, idx *kgsemantic.Index, nodes []semanticDirtyNode, indexedAt string) error {
	if len(nodes) == 0 {
		return nil
	}
	// Asked before the lock: it may wait for the embedding backend.
	mayStore := idx.CheckVectorCache()
	idx.ReindexMu.Lock()
	defer idx.ReindexMu.Unlock()
	tx, err := kg.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin semantic node timestamp update: %w", err)
	}
	defer tx.Rollback()
	for _, d := range nodes {
		result, err := tx.ExecContext(ctx, `UPDATE kg_nodes SET semantic_indexed_at = ?
			WHERE id = ? AND updated_at = ? AND label = ? AND properties = ? AND protected = ?`,
			indexedAt, d.node.ID, d.snapshot.updatedAt, d.snapshot.label, d.snapshot.properties, d.snapshot.protected)
		if err != nil {
			return fmt.Errorf("complete reindexed node %s: %w", d.node.ID, err)
		}
		marked, err := result.RowsAffected()
		if err != nil {
			return fmt.Errorf("count reindexed node %s: %w", d.node.ID, err)
		}
		if marked != 1 {
			continue
		}
		if err := writeSemanticNodeVector(ctx, tx, idx, d.node.ID, d.indexed, mayStore); err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit semantic node timestamps: %w", err)
	}
	return nil
}

func (kg *KnowledgeGraph) markSemanticEdgesIndexedAt(ctx context.Context, idx *kgsemantic.Index, edges []semanticDirtyEdge, indexedAt string) error {
	if len(edges) == 0 {
		return nil
	}
	// Asked before the lock: it may wait for the embedding backend.
	mayStore := idx.CheckVectorCache()
	idx.ReindexMu.Lock()
	defer idx.ReindexMu.Unlock()
	tx, err := kg.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin semantic edge timestamp update: %w", err)
	}
	defer tx.Rollback()
	for _, d := range edges {
		result, err := tx.ExecContext(ctx, `
			UPDATE kg_edges
			SET semantic_indexed_at = ?
			WHERE source = ? AND target = ? AND relation = ? AND updated_at = ? AND properties = ?
			  AND COALESCE(status,'') = ? AND COALESCE(status_reason,'') = ?
			  AND COALESCE(superseded_by_claim_id,'') = ? AND COALESCE(retracted_at,'') = ?
		`, indexedAt, d.edge.Source, d.edge.Target, d.edge.Relation, d.snapshot.updatedAt, d.snapshot.properties,
			d.snapshot.status, d.snapshot.statusReason, d.snapshot.supersededByClaimID, d.snapshot.retractedAt)
		if err != nil {
			return fmt.Errorf("update semantic edge timestamp: %w", err)
		}
		marked, err := result.RowsAffected()
		if err != nil {
			return fmt.Errorf("count reindexed edges: %w", err)
		}
		if marked != 1 {
			continue
		}
		if err := writeSemanticEdgeVector(ctx, tx, idx, d.edge, d.indexed, mayStore); err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit semantic edge timestamps: %w", err)
	}
	return nil
}

// indexMergedNode indexes a merge target and its dirty edges without touching
// the rest of the backlog. The merge is committed, so whatever does not work
// now stays marked in SQLite for the background drain.
func (kg *KnowledgeGraph) indexMergedNode(nodeID string) {
	idx := kg.semanticIndex()
	if idx == nil {
		return
	}
	ctx, cancel := context.WithTimeout(kg.workerCtx, semanticMergeIndexBudget)
	defer cancel()
	pass := semanticReindexPass{failedNodes: make(map[string]bool)}
	nodes, err := kg.loadDirtySemanticNodes(ctx, idx, `id = ?`, nodeID)
	if err == nil {
		err = kg.reindexSemanticNodes(ctx, idx, nodes, &pass)
	}
	if err == nil && !pass.providerDown() {
		var edges []semanticDirtyEdge
		edges, err = kg.loadDirtySemanticEdges(ctx, idx,
			`(e.source = ? OR e.target = ?) AND `+kgsemantic.EdgeDirtyCondition("e"), nodeID, nodeID)
		if err == nil {
			err = kg.reindexSemanticEdges(ctx, idx, edges, &pass)
		}
	}
	if err == nil {
		err = pass.err()
	}
	if err != nil {
		if idx.Logger != nil {
			idx.Logger.Warn("KG semantic index of merged node is incomplete, leaving it to the background drain", "node_id", nodeID, "error", err)
		}
		kg.scheduleSemanticDrain()
	}
}
