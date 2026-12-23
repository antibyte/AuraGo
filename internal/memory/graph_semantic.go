package memory

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/memory/kgsemantic"

	chromem "github.com/philippgille/chromem-go"
)

func semanticNodeContent(node Node) kgsemantic.NodeContent {
	return kgsemantic.NodeContent{
		ID:         node.ID,
		Label:      node.Label,
		Properties: semanticSafeProperties(node.Properties),
	}
}

func semanticEdgeContent(edge Edge) kgsemantic.EdgeContent {
	return kgsemantic.EdgeContent{
		Source:     edge.Source,
		Target:     edge.Target,
		Relation:   edge.Relation,
		Properties: semanticSafeProperties(edge.Properties),
	}
}

func (kg *KnowledgeGraph) EnableSemanticSearch(cfg *config.Config) error {
	if cfg == nil {
		return fmt.Errorf("config is required")
	}

	embeddingFunc, _, disabled := buildEmbeddingFuncFromConfig(cfg, kg.logger)
	if disabled {
		if kg.logger != nil {
			kg.logger.Info("KG semantic search disabled because embeddings are disabled")
		}
		return nil
	}

	_ = embeddingFunc
	if kg.logger != nil {
		kg.logger.Warn("EnableSemanticSearch: non-shared path is deprecated, use EnableSemanticSearchShared instead")
	}
	return fmt.Errorf("EnableSemanticSearch is deprecated: use EnableSemanticSearchShared")
}

// EnableSemanticSearchShared reuses an already-open chromem.DB and its embedding
// function from the long-term memory subsystem, avoiding a second database
// handle for the same on-disk VectorDB directory.
//
// fingerprint names the embedding backend of embeddingFunc; vectors are only
// kept across restarts when it is given.
//
// Use this instead of EnableSemanticSearch when longTermMem.IsDisabled() == false.
func (kg *KnowledgeGraph) EnableSemanticSearchShared(db *chromem.DB, embeddingFunc chromem.EmbeddingFunc, fingerprint func() string) error {
	return kg.EnableSemanticSearchSharedWithQueries(db, embeddingFunc, nil, fingerprint)
}

// EnableSemanticSearchSharedWithQueries is EnableSemanticSearchShared with a
// separate function for search queries. Indexing keeps using embeddingFunc; a
// nil queryFunc uses it for queries too.
func (kg *KnowledgeGraph) EnableSemanticSearchSharedWithQueries(db *chromem.DB, embeddingFunc, queryFunc chromem.EmbeddingFunc, fingerprint func() string) error {
	if db == nil {
		return fmt.Errorf("shared db is required")
	}
	if embeddingFunc == nil {
		return fmt.Errorf("embedding func is required")
	}
	// Validate that the LTM ChromemVectorDB is initialized before sharing.
	if cols := db.ListCollections(); cols == nil {
		return fmt.Errorf("shared db is not initialized")
	}
	if kg.logger != nil {
		kg.logger.Info("KG semantic search shared DB initialized")
	}
	return kg.enableSemanticSearch(db, embeddingFunc, queryFunc, fingerprint, kg.logger)
}

func (kg *KnowledgeGraph) enableSemanticSearch(db *chromem.DB, embeddingFunc, queryFunc chromem.EmbeddingFunc, fingerprint func() string, logger *slog.Logger) error {
	if db == nil {
		return fmt.Errorf("semantic db is required")
	}
	if embeddingFunc == nil {
		return fmt.Errorf("embedding func is required")
	}
	kg.semanticMu.Lock()
	if err := kg.workerCtx.Err(); err != nil {
		kg.semanticMu.Unlock()
		return err
	}
	kg.wg.Add(1)
	kg.semanticMu.Unlock()
	defer kg.wg.Done()

	collection, err := db.GetOrCreateCollection(kgsemantic.CollectionName, nil, embeddingFunc)
	if err != nil {
		return fmt.Errorf("get/create semantic collection: %w", err)
	}
	if collection.Count() == 0 {
		// The shared index is now in memory; SQL facts remain authoritative.
		if err := kg.markAllSemanticRowsDirty(); err != nil {
			return err
		}
	}

	index := &kgsemantic.Index{
		Collection:         collection,
		EmbeddingFunc:      embeddingFunc,
		QueryEmbeddingFunc: queryFunc,
		Logger:             logger,
		QueryCache:         make(map[string]kgsemantic.QueryCacheEntry),
		QueryCacheTTL:      kgsemantic.QueryCacheTTL,
		ContentCache:       make(map[string]string),
		ContentKeys:        make([]string, 0),
	}

	dimension, err := kg.validateSemanticIndex(index)
	if err != nil {
		return err
	}
	if fingerprint != nil {
		// Read after the validation call: a local backend settles on first use.
		index.Fingerprint = fingerprint
		index.EnabledFingerprint = fingerprint()
		index.Dimension = dimension
	}
	kg.semanticMu.Lock()
	if err := kg.workerCtx.Err(); err != nil {
		kg.semanticMu.Unlock()
		index.Close()
		return err
	}
	oldIndex := kg.semantic
	kg.semantic = index
	kg.semanticMu.Unlock()
	if oldIndex != nil && oldIndex != index {
		oldIndex.Close()
	}
	kg.scheduleSemanticDrain()
	return nil
}

// validateSemanticIndex returns the dimension of the provider's vectors.
func (kg *KnowledgeGraph) validateSemanticIndex(index *kgsemantic.Index) (int, error) {
	dimension := 0
	err := kg.retrySemanticEmbeddingContext(kg.workerCtx, "validate", func(ctx context.Context) error {
		vector, err := index.EmbeddingFunc(ctx, "knowledge graph semantic validation")
		dimension = len(vector)
		return err
	})
	if err != nil {
		return 0, fmt.Errorf("validate semantic embeddings: %w", err)
	}
	return dimension, nil
}

func (kg *KnowledgeGraph) upsertSemanticNodeIndex(node Node) bool {
	return kg.upsertSemanticNodeIndexContext(context.Background(), node) == nil
}

func (kg *KnowledgeGraph) upsertSemanticNodeIndexContext(ctx context.Context, node Node) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	idx := kg.semanticIndex()
	if idx == nil || !kgsemantic.ShouldIndexNode(semanticNodeContent(node)) {
		return nil
	}

	content := kgsemantic.BuildNodeContent(semanticNodeContent(node))
	if content == "" {
		return nil
	}

	doc := chromem.Document{
		ID:      node.ID,
		Content: content,
		Metadata: map[string]string{
			"node_id": node.ID,
			"label":   node.Label,
		},
	}
	allowed := semanticDocumentAllowed(doc)

	if err := lockMemoryMutex(ctx, &idx.MutationMu); err != nil {
		return err
	}
	defer idx.MutationMu.Unlock()

	if !allowed {
		// The credential policy withholds the node from the provider. This is not
		// an error: the caller must not retry or mark the node dirty. An earlier
		// clean version is dropped so search cannot return it.
		if err := removeSemanticDocumentsLocked(ctx, idx, []string{node.ID}); err != nil {
			if idx.Logger != nil {
				idx.Logger.Warn("KG semantic node index could not drop withheld vector", "node_id", node.ID, "error", err)
			}
			return err
		}
		if idx.Logger != nil {
			idx.Logger.Info("KG semantic node withheld from embedding by the credential policy", "node_id", node.ID)
		}
		return nil
	}

	err := kg.retrySemanticEmbeddingContext(ctx, "node_upsert", func(ctx context.Context) error {
		return idx.Collection.AddDocument(ctx, doc)
	})
	if err != nil {
		if idx.Logger != nil {
			idx.Logger.Warn("KG semantic node index update failed", "node_id", node.ID, "error", err)
		}
		return err
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	idx.Mu.Lock()
	idx.SetContentCacheEntry(node.ID, content)
	idx.Mu.Unlock()
	return nil
}

func (kg *KnowledgeGraph) upsertSemanticEdgeIndex(edge Edge) bool {
	return kg.upsertSemanticEdgeIndexContext(context.Background(), edge) == nil
}

func (kg *KnowledgeGraph) upsertSemanticEdgeIndexContext(ctx context.Context, edge Edge) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	idx := kg.semanticIndex()
	if idx == nil {
		return nil
	}
	content := kgsemantic.BuildEdgeContent(semanticEdgeContent(edge))
	if content == "" {
		return nil
	}

	edgeDocID := "edge://" + edge.Source + "\x00" + edge.Target + "\x00" + edge.Relation
	doc := chromem.Document{
		ID:      edgeDocID,
		Content: content,
		Metadata: map[string]string{
			"source":   edge.Source,
			"target":   edge.Target,
			"relation": edge.Relation,
		},
	}
	allowed := semanticDocumentAllowed(doc)

	if err := lockMemoryMutex(ctx, &idx.MutationMu); err != nil {
		return err
	}
	defer idx.MutationMu.Unlock()

	if !allowed {
		// See upsertSemanticNodeIndexContext: withheld is handled, not an error.
		if err := removeSemanticDocumentsLocked(ctx, idx, []string{edgeDocID}); err != nil {
			if idx.Logger != nil {
				idx.Logger.Warn("KG semantic edge index could not drop withheld vector", "source", edge.Source, "target", edge.Target, "error", err)
			}
			return err
		}
		if idx.Logger != nil {
			idx.Logger.Info("KG semantic edge withheld from embedding by the credential policy", "source", edge.Source, "target", edge.Target)
		}
		return nil
	}

	err := kg.retrySemanticEmbeddingContext(ctx, "edge_upsert", func(ctx context.Context) error {
		return idx.Collection.AddDocument(ctx, doc)
	})
	if err != nil {
		if idx.Logger != nil {
			idx.Logger.Warn("KG semantic edge index update failed", "source", edge.Source, "target", edge.Target, "error", err)
		}
		return err
	}
	return nil
}

func (kg *KnowledgeGraph) markSemanticNodeDirty(nodeID string) {
	nodeID = strings.TrimSpace(nodeID)
	if kg == nil || kg.db == nil || nodeID == "" {
		return
	}
	if _, err := kg.db.Exec(`UPDATE kg_nodes SET semantic_indexed_at = NULL WHERE id = ?`, nodeID); err != nil && kg.logger != nil {
		kg.logger.Warn("markSemanticNodeDirty failed", "node_id", nodeID, "error", err)
	}
}

func (kg *KnowledgeGraph) markSemanticEdgeDirty(source, target, relation string) {
	if kg == nil || kg.db == nil {
		return
	}
	source = strings.TrimSpace(source)
	target = strings.TrimSpace(target)
	relation = strings.TrimSpace(relation)
	if source == "" || target == "" || relation == "" {
		return
	}
	if _, err := kg.db.Exec(`
		UPDATE kg_edges SET semantic_indexed_at = NULL
		WHERE source = ? AND target = ? AND relation = ?
	`, source, target, relation); err != nil && kg.logger != nil {
		kg.logger.Warn("markSemanticEdgeDirty failed", "source", source, "target", target, "relation", relation, "error", err)
	}
}

func (kg *KnowledgeGraph) indexSemanticNodeAfterWrite(node Node) {
	if kg.upsertSemanticNodeIndex(node) {
		return
	}
	kg.markSemanticNodeDirty(node.ID)
}

func (kg *KnowledgeGraph) hydrateSemanticEdgeForIndex(edge Edge) (Edge, bool) {
	if edge.Properties != nil && len(edge.Properties) > 0 {
		return edge, true
	}
	if kg == nil || kg.db == nil {
		return edge, false
	}

	var propsJSON string
	err := kg.db.QueryRow(`
		SELECT properties FROM kg_edges
		WHERE source = ? AND target = ? AND relation = ?
	`, edge.Source, edge.Target, edge.Relation).Scan(&propsJSON)
	if err == sql.ErrNoRows {
		return edge, false
	}
	if err != nil {
		if kg.logger != nil {
			kg.logger.Warn("indexSemanticEdgeAfterWrite: failed to reload edge properties",
				"source", edge.Source, "target", edge.Target, "relation", edge.Relation, "error", err)
		}
		return edge, false
	}

	props := make(map[string]string)
	if strings.TrimSpace(propsJSON) != "" {
		if err := json.Unmarshal([]byte(propsJSON), &props); err != nil {
			if kg.logger != nil {
				kg.logger.Warn("indexSemanticEdgeAfterWrite: corrupt edge properties JSON",
					"source", edge.Source, "target", edge.Target, "relation", edge.Relation, "error", err)
			}
			return edge, false
		}
	}
	edge.Properties = props
	return edge, true
}

func (kg *KnowledgeGraph) indexSemanticEdgeAfterWrite(edge Edge) {
	edge.Source = strings.TrimSpace(edge.Source)
	edge.Target = strings.TrimSpace(edge.Target)
	edge.Relation = strings.TrimSpace(edge.Relation)
	if edge.Source == "" || edge.Target == "" || edge.Relation == "" {
		return
	}
	var ok bool
	edge, ok = kg.hydrateSemanticEdgeForIndex(edge)
	if !ok {
		kg.markSemanticEdgeDirty(edge.Source, edge.Target, edge.Relation)
		return
	}
	if kg.upsertSemanticEdgeIndex(edge) {
		return
	}
	kg.markSemanticEdgeDirty(edge.Source, edge.Target, edge.Relation)
}

// semanticDocumentAllowed checks the complete projected document before embedding.
func semanticDocumentAllowed(doc chromem.Document) bool {
	return kgSemanticDocumentAllowed(doc) == nil
}

// removeSemanticDocumentsLocked drops the vectors and content-cache entries of
// documents the credential policy withheld, so search cannot return an earlier
// version. The caller must hold idx.MutationMu.
func removeSemanticDocumentsLocked(ctx context.Context, idx *kgsemantic.Index, ids []string) error {
	if len(ids) == 0 {
		return nil
	}
	idx.Mu.Lock()
	for _, id := range ids {
		idx.RemoveContentCacheEntry(id)
	}
	idx.Mu.Unlock()
	return idx.Collection.Delete(ctx, nil, nil, ids...)
}

// removeSemanticNodeIndex removes a node's entry from the semantic index.
func (kg *KnowledgeGraph) removeSemanticNodeIndex(nodeID string) error {
	idx := kg.semanticIndex()
	if idx == nil {
		return nil
	}
	idx.MutationMu.Lock()
	defer idx.MutationMu.Unlock()
	idx.Mu.Lock()
	idx.RemoveContentCacheEntry(nodeID)
	idx.Mu.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return idx.Collection.Delete(ctx, nil, nil, nodeID)
}

// removeSemanticEdgeIndex removes an edge's entry from the semantic index.
func (kg *KnowledgeGraph) removeSemanticEdgeIndex(source, target, relation string) error {
	idx := kg.semanticIndex()
	if idx == nil {
		return nil
	}
	idx.MutationMu.Lock()
	defer idx.MutationMu.Unlock()

	edgeDocID := "edge://" + source + "\x00" + target + "\x00" + relation
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	return idx.Collection.Delete(ctx, nil, nil, edgeDocID)
}

func (kg *KnowledgeGraph) removeSemanticEdgeIndexBatch(source string, targets []string, relation string) error {
	return kg.removeSemanticEdgeIndexBatchContext(context.Background(), source, targets, relation)
}

func (kg *KnowledgeGraph) removeSemanticEdgeIndexBatchContext(parent context.Context, source string, targets []string, relation string) error {
	idx := kg.semanticIndex()
	if idx == nil || len(targets) == 0 {
		return nil
	}
	ctx, cancel := context.WithTimeout(parent, 10*time.Second)
	defer cancel()
	if err := lockMemoryMutex(ctx, &idx.MutationMu); err != nil {
		return err
	}
	defer idx.MutationMu.Unlock()

	ids := make([]string, 0, len(targets))
	for _, target := range targets {
		ids = append(ids, "edge://"+source+"\x00"+target+"\x00"+relation)
	}
	return idx.Collection.Delete(ctx, nil, nil, ids...)
}

// semanticSearchAfterCountHook is a test seam: when set, it runs right after a
// search read the collection count and before it queries, which is where a
// concurrent delete can shrink the collection. Production code leaves it nil.
var semanticSearchAfterCountHook func(col *chromem.Collection)

// queryKGCollection queries the KG collection with n clamped to the live
// document count. A concurrent delete can shrink the collection after a caller
// read Count(), and chromem rejects nResults above the document count.
func queryKGCollection(ctx context.Context, col *chromem.Collection, embedding []float32, n int) ([]chromem.Result, error) {
	var afterCount func()
	if hook := semanticSearchAfterCountHook; hook != nil {
		afterCount = func() { hook(col) }
	}
	return queryCollectionClampedWithHook(ctx, col, embedding, n, afterCount)
}

func (kg *KnowledgeGraph) semanticSearchNodes(query string, minSim float32, maxNodes int) []Node {
	return kg.semanticSearchNodesWithQueryer(kg.db, query, minSim, maxNodes)
}

func (kg *KnowledgeGraph) semanticSearchNodesWithQueryer(q knowledgeGraphQueryer, query string, minSim float32, maxNodes int) []Node {
	idx := kg.semanticIndex()
	if idx == nil || maxNodes <= 0 || kgsemantic.ShouldSkipQuery(query) {
		return nil
	}

	queryCtx, queryCancel := context.WithTimeout(context.Background(), kgsemantic.QueryTimeout)
	defer queryCancel()
	embedding, err := getSemanticQueryEmbeddingFromIndexContext(queryCtx, idx, query)
	if err != nil {
		if idx.Logger != nil {
			idx.Logger.Debug("KG semantic query embedding failed", "error", err)
		}
		return nil
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	collection := semanticCollection(idx)
	if collection == nil || collection.Count() == 0 {
		return nil
	}
	results, err := queryKGCollection(ctx, collection, embedding, maxNodes)
	if err != nil {
		if idx.Logger != nil {
			idx.Logger.Debug("KG semantic search failed", "error", err)
		}
		return nil
	}

	candidateIDs := make([]string, 0, len(results))
	for _, result := range results {
		if result.Similarity < minSim {
			continue
		}
		if !strings.HasPrefix(result.ID, "edge://") {
			candidateIDs = append(candidateIDs, result.ID)
		}
	}
	if len(candidateIDs) == 0 {
		return nil
	}

	nodes, err := loadNodesByIDs(q, candidateIDs, kg.logger, "semanticSearchNodes")
	if err != nil {
		if idx.Logger != nil {
			idx.Logger.Warn("semanticSearchNodes: batch load failed", "error", err)
		}
		return nil
	}
	out := make([]Node, 0, len(nodes))
	for _, n := range nodes {
		if kg.isExcludedNodeType(n.Properties["type"]) {
			continue
		}
		out = append(out, n)
	}
	return out
}

func (kg *KnowledgeGraph) semanticSearchNodeIDs(query string, maxNodes int) []string {
	idx := kg.semanticIndex()
	if idx == nil || maxNodes <= 0 || kgsemantic.ShouldSkipQuery(query) {
		return nil
	}

	queryCtx, queryCancel := context.WithTimeout(context.Background(), kgsemantic.QueryTimeout)
	defer queryCancel()
	embedding, err := getSemanticQueryEmbeddingFromIndexContext(queryCtx, idx, query)
	if err != nil {
		if idx.Logger != nil {
			idx.Logger.Debug("KG semantic query embedding failed", "error", err)
		}
		return nil
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	collection := semanticCollection(idx)
	if collection == nil || collection.Count() == 0 {
		return nil
	}
	results, err := queryKGCollection(ctx, collection, embedding, maxNodes)
	if err != nil {
		if idx.Logger != nil {
			idx.Logger.Debug("KG semantic search failed", "error", err)
		}
		return nil
	}

	minSim := kg.getMinSemanticSimilarity()
	candidateIDs := make([]string, 0, len(results))
	for _, result := range results {
		if result.Similarity < minSim {
			continue
		}
		if !strings.HasPrefix(result.ID, "edge://") {
			candidateIDs = append(candidateIDs, result.ID)
		}
	}
	allowed := kg.filterExcludedKnowledgeGraphNodeTypes(candidateIDs)
	out := make([]string, 0, len(allowed))
	for _, id := range candidateIDs {
		if _, ok := allowed[id]; ok {
			out = append(out, id)
		}
	}
	return out
}

func (kg *KnowledgeGraph) semanticSearchNodeScores(query string, maxNodes int) map[string]float32 {
	ctx, cancel := context.WithTimeout(context.Background(), knowledgeGraphContextTimeout)
	defer cancel()
	scores, _ := kg.semanticSearchNodeScoresContext(ctx, query, maxNodes)
	return scores
}

func (kg *KnowledgeGraph) semanticSearchNodeScoresContext(ctx context.Context, query string, maxNodes int) (map[string]float32, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	idx := kg.semanticIndex()
	if idx == nil || maxNodes <= 0 || kgsemantic.ShouldSkipQuery(query) {
		return nil, nil
	}
	embedding, err := getSemanticQueryEmbeddingFromIndexContext(ctx, idx, query)
	if err != nil {
		return nil, err
	}
	searchCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	collection := semanticCollection(idx)
	if collection == nil {
		return nil, context.Canceled
	}
	count := collection.Count()
	if count == 0 {
		return nil, nil
	}
	minSim := kg.getMinSemanticSimilarity()
	// Expand only when excluded nodes or edges consumed the candidate budget.
	for limit := min(maxNodes, count); ; limit = min(count, limit*2) {
		// The helper clamps limit to the live count, so a collection that shrank
		// since count was read returns fewer results instead of failing.
		results, err := queryKGCollection(searchCtx, collection, embedding, limit)
		if err != nil {
			return nil, err
		}
		ids := make([]string, 0, len(results))
		for _, result := range results {
			if result.Similarity >= minSim && !strings.HasPrefix(result.ID, "edge://") {
				ids = append(ids, result.ID)
			}
		}
		allowed, err := kg.filterExcludedKnowledgeGraphNodeTypesContext(ctx, ids)
		if err != nil {
			return nil, err
		}
		out := make(map[string]float32, min(len(allowed), maxNodes))
		for _, result := range results {
			if _, ok := allowed[result.ID]; ok && len(out) < maxNodes {
				out[result.ID] = result.Similarity
			}
		}
		// Fewer results than requested means the collection is exhausted (or
		// shrank below limit); a larger window cannot find more.
		if len(out) >= maxNodes || limit >= count || len(results) < limit || (len(results) > 0 && results[len(results)-1].Similarity < minSim) {
			return out, nil
		}
	}
}

func semanticCollection(idx *kgsemantic.Index) *chromem.Collection {
	idx.Mu.Lock()
	collection := idx.Collection
	idx.Mu.Unlock()
	return collection
}

func (kg *KnowledgeGraph) semanticSearchEdgeIDs(query string, maxEdges int) []string {
	idx := kg.semanticIndex()
	if idx == nil || maxEdges <= 0 || kgsemantic.ShouldSkipQuery(query) {
		return nil
	}
	queryCtx, queryCancel := context.WithTimeout(context.Background(), kgsemantic.QueryTimeout)
	defer queryCancel()
	embedding, err := getSemanticQueryEmbeddingFromIndexContext(queryCtx, idx, query)
	if err != nil {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	collection := semanticCollection(idx)
	if collection == nil || collection.Count() == 0 {
		return nil
	}
	results, err := queryKGCollection(ctx, collection, embedding, maxEdges)
	if err != nil {
		return nil
	}
	out := make([]string, 0, len(results))
	for _, result := range results {
		if result.Similarity < kgsemantic.EdgeMinSimilarity {
			continue
		}
		if strings.HasPrefix(result.ID, "edge://") {
			out = append(out, result.ID)
		}
	}
	return out
}

func (kg *KnowledgeGraph) getSemanticQueryEmbedding(query string) ([]float32, error) {
	ctx, cancel := context.WithTimeout(context.Background(), kgsemantic.QueryTimeout)
	defer cancel()
	return kg.getSemanticQueryEmbeddingContext(ctx, query)
}

func (kg *KnowledgeGraph) getSemanticQueryEmbeddingContext(ctx context.Context, query string) ([]float32, error) {
	idx := kg.semanticIndex()
	if idx == nil {
		return nil, fmt.Errorf("semantic search is disabled")
	}
	return getSemanticQueryEmbeddingFromIndexContext(ctx, idx, query)
}

func getSemanticQueryEmbeddingFromIndexContext(ctx context.Context, idx *kgsemantic.Index, query string) ([]float32, error) {
	if idx == nil {
		return nil, fmt.Errorf("semantic search is disabled")
	}
	if ctx == nil {
		ctx = context.Background()
	}
	embed := idx.QueryEmbeddingFunc
	if embed == nil {
		embed = idx.EmbeddingFunc
	}
	// An optional lookup gives up on its limit; the search then goes on
	// without semantic hits.
	waitCtx, done := limitQueryVectorWait(ctx)
	embedding, err := idx.QueryEmbedding(waitCtx, query, embed)
	return embedding, done(err)
}

// NeedsQueryVector reports whether a context search for query would embed it
// through the shared query cache, so that warming it saves time.
func (kg *KnowledgeGraph) NeedsQueryVector(query string) bool {
	idx := kg.semanticIndex()
	return idx != nil && idx.QueryEmbeddingFunc != nil && !kgsemantic.ShouldSkipQuery(query)
}

// filterExcludedKnowledgeGraphNodeTypes returns the subset of ids whose node_type
// is not considered low-signal noise (e.g. activity_entity, unknown).
func (kg *KnowledgeGraph) filterExcludedKnowledgeGraphNodeTypes(ids []string) map[string]struct{} {
	ctx, cancel := context.WithTimeout(context.Background(), knowledgeGraphContextTimeout)
	defer cancel()
	allowed, _ := kg.filterExcludedKnowledgeGraphNodeTypesContext(ctx, ids)
	return allowed
}

func (kg *KnowledgeGraph) filterExcludedKnowledgeGraphNodeTypesContext(ctx context.Context, ids []string) (map[string]struct{}, error) {
	allowed := make(map[string]struct{}, len(ids))
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	for start := 0; start < len(ids); start += 500 {
		end := min(start+500, len(ids))
		placeholders := make([]string, end-start)
		args := make([]interface{}, end-start)
		for i, id := range ids[start:end] {
			placeholders[i] = "?"
			args[i] = id
		}
		rows, err := kg.db.QueryContext(ctx, "SELECT id, COALESCE(json_extract(properties, '$.type'), '') FROM kg_nodes WHERE id IN ("+strings.Join(placeholders, ",")+")", args...)
		if err != nil {
			if idx := kg.semanticIndex(); idx != nil && idx.Logger != nil {
				idx.Logger.Warn("filterExcludedKnowledgeGraphNodeTypes: query failed", "error", err)
			}
			return nil, err
		}
		for rows.Next() {
			var id, nodeType string
			if err = rows.Scan(&id, &nodeType); err != nil {
				rows.Close()
				return nil, err
			}
			if !kg.isExcludedNodeType(nodeType) {
				allowed[id] = struct{}{}
			}
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return nil, err
		}
	}
	return allowed, nil
}

func (kg *KnowledgeGraph) retrySemanticEmbedding(op string, fn func(ctx context.Context) error) error {
	return kg.retrySemanticEmbeddingContext(context.Background(), op, fn)
}

func (kg *KnowledgeGraph) retrySemanticEmbeddingContext(parent context.Context, op string, fn func(ctx context.Context) error) error {
	var lastErr error
	for attempt := 1; attempt <= kgsemantic.RetryMaxAttempts; attempt++ {
		if err := parent.Err(); err != nil {
			return err
		}
		ctx, cancel := context.WithTimeout(parent, kgsemantic.QueryTimeout)
		err := fn(ctx)
		cancel()
		if err == nil {
			return nil
		}
		lastErr = err

		if attempt == kgsemantic.RetryMaxAttempts || !kgsemantic.ShouldRetryEmbeddingErr(err) {
			return err
		}

		backoff := time.Duration(attempt*attempt) * kgsemantic.RetryBackoffBase
		if idx := kg.semanticIndex(); idx != nil && idx.Logger != nil {
			idx.Logger.Debug("KG semantic embedding op failed; retrying", "op", op, "attempt", attempt, "backoff", backoff, "error", err)
		}
		timer := time.NewTimer(backoff)
		select {
		case <-parent.Done():
			timer.Stop()
			return parent.Err()
		case <-timer.C:
		}
	}
	return lastErr
}

const knowledgeGraphSemanticReindexBacklogLimit = 5000

// ConsistencyCheck verifies that the KG semantic index is in sync with SQLite nodes/edges.
type KGConsistencyReport struct {
	NodesMissingFromIndex int  `json:"nodes_missing_from_index"`
	EdgesMissingFromIndex int  `json:"edges_missing_from_index"`
	DirtyNodes            int  `json:"dirty_nodes"`
	DirtyEdges            int  `json:"dirty_edges"`
	StaleNodes            int  `json:"stale_nodes"`
	IndexOrphans          int  `json:"index_orphans"`
	TotalNodes            int  `json:"total_nodes"`
	TotalEdges            int  `json:"total_edges"`
	TotalIndexed          uint `json:"total_indexed"`
	SemanticEnabled       bool `json:"semantic_enabled"`
	Sampled               bool `json:"sampled"`
	SampleSize            int  `json:"sample_size,omitempty"`
	NeedsReindex          bool `json:"needs_reindex"`
	ReindexBacklog        bool `json:"reindex_backlog"`
}

// KnowledgeGraphHealthReport summarizes KG runtime health for dashboards and operators.
type KnowledgeGraphHealthReport struct {
	SemanticEnabled      bool                 `json:"semantic_enabled"`
	DirtyNodes           int                  `json:"dirty_nodes"`
	DirtyEdges           int                  `json:"dirty_edges"`
	DroppedAccessHits    int64                `json:"dropped_access_hits"`
	NeedsReindex         bool                 `json:"needs_reindex"`
	ReindexBacklog       bool                 `json:"reindex_backlog"`
	TotalNodes           int                  `json:"total_nodes"`
	TotalEdges           int                  `json:"total_edges"`
	IsolatedNodes        int                  `json:"isolated_nodes"`
	DuplicateGroups      int                  `json:"duplicate_groups"`
	LabelDuplicateGroups int                  `json:"label_duplicate_groups"`
	IDDuplicateGroups    int                  `json:"id_duplicate_groups"`
	AcceptedEdges        int                  `json:"accepted_edges"`
	SupersededEdges      int                  `json:"superseded_edges"`
	RetractedEdges       int                  `json:"retracted_edges"`
	OpenConflicts        int                  `json:"open_conflicts"`
	Consistency          *KGConsistencyReport `json:"consistency,omitempty"`
}

// SemanticSearchEnabled reports whether the KG semantic index is active.
func (kg *KnowledgeGraph) SemanticSearchEnabled() bool {
	return kg != nil && kg.semanticIndex() != nil
}

// DirtySemanticCounts returns how many KG nodes and edges still need semantic reindexing.
func (kg *KnowledgeGraph) DirtySemanticCounts() (nodes int, edges int, err error) {
	if kg == nil || kg.db == nil {
		return 0, 0, fmt.Errorf("knowledge graph not initialized")
	}
	nodes, err = kg.countDirtySemanticNodes()
	if err != nil {
		return 0, 0, err
	}
	edges, err = kg.countDirtySemanticEdges()
	return nodes, edges, err
}

// HasSemanticReindexBacklog reports whether dirty semantic rows exceed the nightly reindex batch size.
func (kg *KnowledgeGraph) HasSemanticReindexBacklog() (bool, int, int, error) {
	nodes, edges, err := kg.DirtySemanticCounts()
	if err != nil {
		return false, 0, 0, err
	}
	return nodes > knowledgeGraphSemanticReindexBacklogLimit || edges > knowledgeGraphSemanticReindexBacklogLimit, nodes, edges, nil
}

func (kg *KnowledgeGraph) countDirtySemanticNodes() (int, error) {
	var count int
	err := kg.db.QueryRow(`
		SELECT COUNT(*) FROM kg_nodes
		WHERE semantic_indexed_at IS NULL OR semantic_indexed_at < updated_at
	`).Scan(&count)
	return count, err
}

func (kg *KnowledgeGraph) countDirtySemanticEdges() (int, error) {
	var count int
	err := kg.db.QueryRow(`
		SELECT COUNT(*) FROM kg_edges e
		WHERE ` + kgsemantic.EdgeDirtyCondition("e"),
	).Scan(&count)
	return count, err
}

func (kg *KnowledgeGraph) HealthReport() (*KnowledgeGraphHealthReport, error) {
	if kg == nil || kg.db == nil {
		return nil, fmt.Errorf("knowledge graph not initialized")
	}

	report := &KnowledgeGraphHealthReport{
		SemanticEnabled:   kg.semanticIndex() != nil,
		DroppedAccessHits: kg.DroppedAccessHits(),
	}
	_ = kg.db.QueryRow("SELECT COUNT(*) FROM kg_nodes").Scan(&report.TotalNodes)
	_ = kg.db.QueryRow("SELECT COUNT(*) FROM kg_edges").Scan(&report.TotalEdges)
	lifecycle, err := kg.GetLifecycleCounts()
	if err != nil {
		return nil, fmt.Errorf("count kg lifecycle state: %w", err)
	}
	report.AcceptedEdges = lifecycle.AcceptedEdges
	report.SupersededEdges = lifecycle.SupersededEdges
	report.RetractedEdges = lifecycle.RetractedEdges
	report.OpenConflicts = lifecycle.OpenConflicts

	isolatedNodes, err := countKnowledgeGraphIsolatedNodes(kg.db)
	if err != nil {
		return nil, fmt.Errorf("count isolated knowledge graph nodes: %w", err)
	}
	report.IsolatedNodes = isolatedNodes

	labelDuplicateGroups, err := countKnowledgeGraphLabelDuplicateGroups(kg.db)
	if err != nil {
		return nil, fmt.Errorf("count label duplicate groups: %w", err)
	}
	idDuplicateGroups, err := countKnowledgeGraphIDDuplicateGroups(kg.db, kg.logger)
	if err != nil {
		return nil, fmt.Errorf("count id duplicate groups: %w", err)
	}
	report.LabelDuplicateGroups = labelDuplicateGroups
	report.IDDuplicateGroups = idDuplicateGroups
	report.DuplicateGroups = labelDuplicateGroups + idDuplicateGroups

	dirtyNodes, err := kg.countDirtySemanticNodes()
	if err != nil {
		return nil, fmt.Errorf("count dirty semantic nodes: %w", err)
	}
	report.DirtyNodes = dirtyNodes

	dirtyEdges, err := kg.countDirtySemanticEdges()
	if err != nil {
		return nil, fmt.Errorf("count dirty semantic edges: %w", err)
	}
	report.DirtyEdges = dirtyEdges

	report.ReindexBacklog = dirtyNodes > knowledgeGraphSemanticReindexBacklogLimit || dirtyEdges > knowledgeGraphSemanticReindexBacklogLimit
	report.NeedsReindex = dirtyNodes > 0 || dirtyEdges > 0

	if kg.semanticIndex() != nil {
		consistency, err := kg.ConsistencyCheckSample(kgsemantic.ConsistencyCheckSampleSize)
		if err != nil {
			return nil, err
		}
		report.Consistency = consistency
		report.NeedsReindex = consistency.NeedsReindex || report.NeedsReindex
		report.ReindexBacklog = consistency.ReindexBacklog || report.ReindexBacklog
	}

	return report, nil
}

// ConsistencyCheck performs a full semantic index consistency scan.
func (kg *KnowledgeGraph) ConsistencyCheck() (*KGConsistencyReport, error) {
	return kg.ConsistencyCheckSample(0)
}

// ConsistencyCheckSample verifies semantic index sync. sampleSize <= 0 scans all
// indexed rows; sampleSize > 0 limits expensive vector lookups to a stable subset.
func (kg *KnowledgeGraph) ConsistencyCheckSample(sampleSize int) (*KGConsistencyReport, error) {
	idx := kg.semanticIndex()
	if idx == nil {
		return nil, fmt.Errorf("semantic search is disabled")
	}

	report := &KGConsistencyReport{
		SemanticEnabled: true,
	}
	if sampleSize > 0 {
		report.Sampled = true
		report.SampleSize = sampleSize
	}

	_ = kg.db.QueryRow("SELECT COUNT(*) FROM kg_nodes").Scan(&report.TotalNodes)
	_ = kg.db.QueryRow("SELECT COUNT(*) FROM kg_edges").Scan(&report.TotalEdges)
	report.TotalIndexed = uint(idx.Collection.Count())

	dirtyNodes, err := kg.countDirtySemanticNodes()
	if err != nil {
		return nil, fmt.Errorf("count dirty semantic nodes: %w", err)
	}
	report.DirtyNodes = dirtyNodes
	report.StaleNodes = dirtyNodes

	dirtyEdges, err := kg.countDirtySemanticEdges()
	if err != nil {
		return nil, fmt.Errorf("count dirty semantic edges: %w", err)
	}
	report.DirtyEdges = dirtyEdges

	nodeQuery := `
		SELECT id
		FROM kg_nodes
		WHERE NOT (semantic_indexed_at IS NULL OR semantic_indexed_at < updated_at)
		ORDER BY id`
	nodeArgs := []interface{}(nil)
	if sampleSize > 0 {
		nodeQuery += ` LIMIT ?`
		nodeArgs = append(nodeArgs, sampleSize)
	}
	rows, err := kg.db.Query(nodeQuery, nodeArgs...)
	if err == nil {
		for rows.Next() {
			var id string
			if scanErr := rows.Scan(&id); scanErr != nil {
				rows.Close()
				return nil, fmt.Errorf("scan indexed semantic node: %w", scanErr)
			}
			if _, getErr := idx.Collection.GetByID(context.Background(), id); getErr != nil {
				report.NodesMissingFromIndex++
			}
		}
		if rowErr := rows.Err(); rowErr != nil {
			rows.Close()
			return nil, fmt.Errorf("iterate indexed semantic nodes: %w", rowErr)
		}
		rows.Close()
	}

	edgeQuery := `
		SELECT e.source, e.target, e.relation
		FROM kg_edges e
		WHERE NOT ` + kgsemantic.EdgeDirtyCondition("e") + `
		ORDER BY e.source, e.target, e.relation`
	edgeArgs := []interface{}(nil)
	if sampleSize > 0 {
		edgeQuery += ` LIMIT ?`
		edgeArgs = append(edgeArgs, sampleSize)
	}
	edgeRows, err := kg.db.Query(edgeQuery, edgeArgs...)
	if err == nil {
		for edgeRows.Next() {
			var source, target, relation string
			if scanErr := edgeRows.Scan(&source, &target, &relation); scanErr != nil {
				edgeRows.Close()
				return nil, fmt.Errorf("scan indexed semantic edge: %w", scanErr)
			}
			edgeDocID := "edge://" + source + "\x00" + target + "\x00" + relation
			if _, getErr := idx.Collection.GetByID(context.Background(), edgeDocID); getErr != nil {
				report.EdgesMissingFromIndex++
			}
		}
		if rowErr := edgeRows.Err(); rowErr != nil {
			edgeRows.Close()
			return nil, fmt.Errorf("iterate indexed semantic edges: %w", rowErr)
		}
		edgeRows.Close()
	}

	var cleanNodes int
	if err := kg.db.QueryRow(`
		SELECT COUNT(*) FROM kg_nodes
		WHERE NOT (semantic_indexed_at IS NULL OR semantic_indexed_at < updated_at)
	`).Scan(&cleanNodes); err != nil {
		return nil, fmt.Errorf("count indexed semantic nodes: %w", err)
	}
	var cleanEdges int
	if err := kg.db.QueryRow(`
		SELECT COUNT(*) FROM kg_edges e
		WHERE NOT ` + kgsemantic.EdgeDirtyCondition("e"),
	).Scan(&cleanEdges); err != nil {
		return nil, fmt.Errorf("count indexed semantic edges: %w", err)
	}
	if indexed := int(report.TotalIndexed); indexed > cleanNodes+cleanEdges {
		report.IndexOrphans = indexed - cleanNodes - cleanEdges
	}

	report.ReindexBacklog = report.DirtyNodes > knowledgeGraphSemanticReindexBacklogLimit || report.DirtyEdges > knowledgeGraphSemanticReindexBacklogLimit
	report.NeedsReindex = report.DirtyNodes > 0 || report.DirtyEdges > 0 || report.NodesMissingFromIndex > 50 || report.EdgesMissingFromIndex > 50 || report.IndexOrphans > 0

	return report, nil
}
