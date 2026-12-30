package memory

import (
	"aurago/internal/dbutil"
	"aurago/internal/kgquality"
	"aurago/internal/memory/kgsemantic"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

var validIdentifierRE = regexp.MustCompile(`^[a-zA-Z_][a-zA-Z0-9_]*$`)

func validIdentifier(name string) bool {
	return name != "" && validIdentifierRE.MatchString(name)
}

func quoteIdentifier(name string) string {
	return `"` + strings.ReplaceAll(name, `"`, `""`) + `"`
}

type Node struct {
	ID          string            `json:"id"`
	Label       string            `json:"label"`
	Properties  map[string]string `json:"properties"`
	Protected   bool              `json:"protected,omitempty"`
	AccessCount int               `json:"access_count,omitempty"`
}

type Edge struct {
	Source     string            `json:"source"`
	Target     string            `json:"target"`
	Relation   string            `json:"relation"`
	Properties map[string]string `json:"properties"`
}

type KnowledgeGraphDuplicateCandidate struct {
	Label                 string   `json:"label"`
	NormalizedLabel       string   `json:"normalized_label"`
	Count                 int      `json:"count"`
	IDs                   []string `json:"ids"`
	RecommendedTargetID   string   `json:"recommended_target_id,omitempty"`
	ConflictingProperties int      `json:"conflicting_properties,omitempty"`
}

type KnowledgeGraphQualityReport struct {
	Nodes                 int                                `json:"nodes"`
	Edges                 int                                `json:"edges"`
	PendingEdges          int                                `json:"pending_edges"`
	LowConfidenceEdges    int                                `json:"low_confidence_edges"`
	CoMentionEdges        int                                `json:"co_mention_edges"`
	PendingCoMentionEdges int                                `json:"pending_co_mention_edges"`
	SemanticEdges         int                                `json:"semantic_edges"`
	EdgeBySource          map[string]int                     `json:"edge_by_source"`
	GenericNodes          int                                `json:"generic_nodes"`
	ProtectedNodes        int                                `json:"protected_nodes"`
	IsolatedNodes         int                                `json:"isolated_nodes"`
	UntypedNodes          int                                `json:"untyped_nodes"`
	DuplicateGroups       int                                `json:"duplicate_groups"`
	DuplicateNodes        int                                `json:"duplicate_nodes"`
	IDDuplicateGroups     int                                `json:"id_duplicate_groups"`
	IDDuplicateNodes      int                                `json:"id_duplicate_nodes"`
	IsolatedSample        []Node                             `json:"isolated_sample"`
	UntypedSample         []Node                             `json:"untyped_sample"`
	GenericSample         []Node                             `json:"generic_sample"`
	DuplicateCandidates   []KnowledgeGraphDuplicateCandidate `json:"duplicate_candidates"`
	IDDuplicateCandidates []KnowledgeGraphDuplicateCandidate `json:"id_duplicate_candidates"`
}

type KnowledgeGraph struct {
	db                       *sql.DB
	logger                   *slog.Logger
	accessQueue              chan knowledgeGraphAccessHit
	flushAccessHits          chan chan struct{}
	workerCtx                context.Context
	cancelWorkers            context.CancelFunc
	closeOnce                sync.Once
	wg                       sync.WaitGroup
	ftsMu                    sync.Mutex
	semantic                 *kgsemantic.Index
	semanticMu               sync.RWMutex
	droppedHits              atomic.Int64
	accessWriteFailed        atomic.Bool
	minSemanticSimilarity    atomic.Uint32
	excludedNodeTypes        map[string]bool
	excludedNodeTypesMu      sync.RWMutex
	protectOptimizeSources   map[string]bool
	protectOptimizeSourcesMu sync.RWMutex
	protectIDPrefixes        []string
	protectIDPrefixesMu      sync.RWMutex
	qualityPolicyValue       kgquality.Policy
	qualityPolicyMu          sync.RWMutex
	semanticReindexInterval  time.Duration
	lastSemanticReindex      time.Time
	lastSemanticReindexMu    sync.Mutex
	reindexInProgress        atomic.Bool
	// semanticPassMu keeps reindex passes from overlapping.
	semanticPassMu sync.Mutex
	// The drain flags are guarded by semanticMu.
	semanticDrainRunning   bool
	semanticDrainRequested bool
}

const knowledgeGraphWriteTimeout = 5 * time.Second
const knowledgeGraphPropertyValueLimit = 500
const knowledgeGraphAccessQueueSize = 2500
const knowledgeGraphDroppedAccessHitsThreshold = 100
const coOccurrenceThreshold = 15

var ErrKnowledgeGraphProtectedNode = errors.New("knowledge graph node is protected")

type knowledgeGraphAccessHit struct {
	nodeID   string
	source   string
	target   string
	relation string
}

type ImportantNode struct {
	Node
	ImportanceScore int `json:"importance_score"`
}

type KnowledgeGraphStats struct {
	TotalNodes            int            `json:"total_nodes"`
	TotalEdges            int            `json:"total_edges"`
	MeaningfulEdges       int            `json:"meaningful_edges"`
	PendingEdges          int            `json:"pending_edges"`
	LowConfidenceEdges    int            `json:"low_confidence_edges"`
	CoMentionEdges        int            `json:"co_mention_edges"`
	PendingCoMentionEdges int            `json:"pending_co_mention_edges"`
	GenericNodes          int            `json:"generic_nodes"`
	ByType                map[string]int `json:"by_type"`
	BySource              map[string]int `json:"by_source"`
	EdgeBySource          map[string]int `json:"edge_by_source"`
}

type FileSyncStats struct {
	NodeCount    int            `json:"node_count"`
	EdgeCount    int            `json:"edge_count"`
	ByEntityType map[string]int `json:"by_entity_type"`
	ByCollection map[string]int `json:"by_collection"`
}

type KGCollectionStats struct {
	NodeCount  int        `json:"node_count"`
	EdgeCount  int        `json:"edge_count"`
	FileCount  int        `json:"file_count"`
	LastSyncAt *time.Time `json:"last_sync_at,omitempty"`
}

func NewKnowledgeGraph(dbPath string, jsonMigratePath string, logger *slog.Logger) (*KnowledgeGraph, error) {
	maxOpenConns := 2
	// SQLite in-memory databases are scoped to a single connection unless callers
	// explicitly opt into a shared-cache DSN. The KG uses an async worker that may
	// read/write on a different pooled connection, so plain ":memory:" must stay on
	// one connection or tests and access counters observe different databases.
	if strings.TrimSpace(dbPath) == ":memory:" {
		maxOpenConns = 1
	}
	db, err := dbutil.Open(dbPath, dbutil.WithMaxOpenConns(maxOpenConns), dbutil.WithImmediateTransactions())
	if err != nil {
		return nil, fmt.Errorf("open knowledge graph db: %w", err)
	}
	if err := protectMemoryDatabase(db); err != nil {
		db.Close()
		return nil, err
	}

	kg := &KnowledgeGraph{
		db:                      db,
		logger:                  logger,
		accessQueue:             make(chan knowledgeGraphAccessHit, knowledgeGraphAccessQueueSize),
		flushAccessHits:         make(chan chan struct{}),
		excludedNodeTypes:       map[string]bool{"activity_entity": true, "unknown": true},
		qualityPolicyValue:      kgquality.DefaultPolicy(),
		semanticReindexInterval: 5 * time.Minute,
	}
	kg.minSemanticSimilarity.Store(math.Float32bits(0.60))
	if err := kg.checkKGSchemaVersion(); err != nil {
		if closeErr := db.Close(); closeErr != nil && logger != nil {
			logger.Warn("KG db close failed after version guard error", "error", closeErr)
		}
		return nil, fmt.Errorf("check knowledge graph schema version: %w", err)
	}
	if err := kg.backupBeforeKGMigration(); err != nil {
		if closeErr := db.Close(); closeErr != nil && logger != nil {
			logger.Warn("KG db close failed after migration backup error", "error", closeErr)
		}
		return nil, fmt.Errorf("back up knowledge graph before migration: %w", err)
	}
	if err := kg.initTables(); err != nil {
		if closeErr := db.Close(); closeErr != nil && logger != nil {
			logger.Warn("KG db close failed after init error", "error", closeErr)
		}
		return nil, fmt.Errorf("init knowledge graph tables: %w", err)
	}

	if err := kg.initCorrectionHistory(); err != nil {
		if closeErr := db.Close(); closeErr != nil && logger != nil {
			logger.Warn("KG db close failed after correction history init error", "error", closeErr)
		}
		return nil, fmt.Errorf("initialize graph correction history: %w", err)
	}
	if err := kg.migrateKGTimestamps(); err != nil {
		if closeErr := db.Close(); closeErr != nil && logger != nil {
			logger.Warn("KG db close failed after timestamp migration error", "error", closeErr)
		}
		return nil, fmt.Errorf("normalize knowledge graph timestamps: %w", err)
	}
	if jsonMigratePath != "" {
		if err := kg.migrateFromJSON(jsonMigratePath); err != nil {
			log := logger
			if log == nil {
				log = slog.Default()
			}
			log.Warn("[KG] Legacy graph import failed; continuing with SQLite graph and retaining source", "error", err)
		}
	}
	kg.workerCtx, kg.cancelWorkers = context.WithCancel(context.Background())
	kg.wg.Add(1)
	go kg.accessCountWorker()

	return kg, nil
}

func (kg *KnowledgeGraph) SetQualityPolicy(policy kgquality.Policy) {
	if kg == nil {
		return
	}
	kg.qualityPolicyMu.Lock()
	kg.qualityPolicyValue = kgquality.NormalizePolicy(policy)
	kg.qualityPolicyMu.Unlock()
}

func (kg *KnowledgeGraph) qualityPolicy() kgquality.Policy {
	if kg == nil {
		return kgquality.DefaultPolicy()
	}
	kg.qualityPolicyMu.RLock()
	policy := kg.qualityPolicyValue
	kg.qualityPolicyMu.RUnlock()
	return kgquality.NormalizePolicy(policy)
}

func (kg *KnowledgeGraph) Close() error {
	var err error
	kg.closeOnce.Do(func() {
		// Serialize cancellation with semantic startup admission before waiting.
		kg.semanticMu.Lock()
		kg.cancelWorkers()
		kg.semanticMu.Unlock()
		kg.wg.Wait()
		kg.drainAccessQueue()
		kg.semanticMu.Lock()
		idx := kg.semantic
		kg.semantic = nil
		kg.semanticMu.Unlock()
		if idx != nil {
			idx.Close()
		}
		err = kg.db.Close()
	})
	return err
}

func (kg *KnowledgeGraph) drainAccessQueue() {
	for {
		select {
		case hit := <-kg.accessQueue:
			ctx, cancel := context.WithTimeout(context.Background(), knowledgeGraphWriteTimeout)
			var execErr error
			switch {
			case hit.nodeID != "":
				_, execErr = kg.db.ExecContext(ctx, "UPDATE kg_nodes SET access_count = access_count + 1 WHERE id = ?", hit.nodeID)
			case hit.source != "" && hit.target != "" && hit.relation != "":
				_, execErr = kg.db.ExecContext(ctx, "UPDATE kg_edges SET access_count = access_count + 1 WHERE source = ? AND target = ? AND relation = ?", hit.source, hit.target, hit.relation)
			}
			cancel()
			if execErr != nil {
				kg.droppedHits.Add(1)
				kg.accessWriteFailed.Store(true)
				kg.logger.Warn("KG access count update failed during drain", "hit", hit, "error", execErr)
			}
		default:
			return
		}
	}
}

func (kg *KnowledgeGraph) accessCountWorker() {
	defer kg.wg.Done()

	nodeHits := make(map[string]int)
	type edgeKey struct{ source, target, relation string }
	edgeHits := make(map[edgeKey]int)

	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()

	flush := func() {
		if len(nodeHits) == 0 && len(edgeHits) == 0 {
			return
		}
		pendingHitCount := func() int64 {
			var total int64
			for _, count := range nodeHits {
				total += int64(count)
			}
			for _, count := range edgeHits {
				total += int64(count)
			}
			return total
		}
		dropPendingHits := func(count int64) {
			if count > 0 {
				kg.droppedHits.Add(count)
				kg.accessWriteFailed.Store(true)
			}
		}
		ctx, cancel := context.WithTimeout(context.Background(), knowledgeGraphWriteTimeout)
		defer cancel()

		tx, err := kg.db.BeginTx(ctx, nil)
		if err != nil {
			kg.logger.Warn("KG access count batch begin failed", "error", err)
			dropPendingHits(pendingHitCount())
			nodeHits = make(map[string]int)
			edgeHits = make(map[edgeKey]int)
			return
		}
		committed := false
		defer func() {
			if !committed {
				_ = tx.Rollback()
			}
		}()

		var failedHits int64
		if len(nodeHits) > 0 {
			stmt, err := tx.PrepareContext(ctx, "UPDATE kg_nodes SET access_count = access_count + ? WHERE id = ?")
			if err == nil {
				for id, count := range nodeHits {
					if _, execErr := stmt.ExecContext(ctx, count, id); execErr != nil {
						failedHits += int64(count)
						kg.logger.Warn("KG access count update failed for node", "id", id, "count", count, "error", execErr)
					}
				}
				stmt.Close()
			} else {
				for _, count := range nodeHits {
					failedHits += int64(count)
				}
				kg.logger.Warn("KG access count node statement prepare failed", "error", err)
			}
		}

		if len(edgeHits) > 0 {
			stmt, err := tx.PrepareContext(ctx, "UPDATE kg_edges SET access_count = access_count + ? WHERE source = ? AND target = ? AND relation = ?")
			if err == nil {
				for e, count := range edgeHits {
					if _, execErr := stmt.ExecContext(ctx, count, e.source, e.target, e.relation); execErr != nil {
						failedHits += int64(count)
						kg.logger.Warn("KG access count update failed for edge", "source", e.source, "target", e.target, "relation", e.relation, "error", execErr)
					}
				}
				stmt.Close()
			} else {
				for _, count := range edgeHits {
					failedHits += int64(count)
				}
				kg.logger.Warn("KG access count edge statement prepare failed", "error", err)
			}
		}

		if err := tx.Commit(); err != nil {
			kg.logger.Warn("KG access count batch commit failed", "error", err)
			dropPendingHits(pendingHitCount())
			nodeHits = make(map[string]int)
			edgeHits = make(map[edgeKey]int)
			return
		}
		committed = true
		dropPendingHits(failedHits)

		nodeHits = make(map[string]int)
		edgeHits = make(map[edgeKey]int)
	}

	for {
		select {
		case <-kg.workerCtx.Done():
			flush()
			return
		case hit, ok := <-kg.accessQueue:
			if !ok {
				flush()
				return
			}
			if hit.nodeID != "" {
				nodeHits[hit.nodeID]++
			} else if hit.source != "" && hit.target != "" && hit.relation != "" {
				edgeHits[edgeKey{hit.source, hit.target, hit.relation}]++
			}

			if len(nodeHits)+len(edgeHits) > 200 {
				flush()
			}
		case <-ticker.C:
			flush()
		case ack, ok := <-kg.flushAccessHits:
			if !ok {
				continue
			}
			flush()
			if ack != nil {
				close(ack)
			}
		}
	}
}

func (kg *KnowledgeGraph) accessCountReliable() bool {
	return kg != nil && !kg.accessWriteFailed.Load() && kg.DroppedAccessHits() < knowledgeGraphDroppedAccessHitsThreshold
}

// FlushAccessHits drains the async access queue and waits for the worker batch flush.
func (kg *KnowledgeGraph) FlushAccessHits() error {
	if kg == nil {
		return nil
	}
	kg.drainAccessQueue()
	ack := make(chan struct{})
	select {
	case kg.flushAccessHits <- ack:
		select {
		case <-ack:
			if !kg.accessCountReliable() {
				return fmt.Errorf("knowledge graph access counts are incomplete (%d dropped hits)", kg.DroppedAccessHits())
			}
			return nil
		case <-time.After(knowledgeGraphWriteTimeout):
			return fmt.Errorf("flush access hits ack timed out")
		}
	case <-time.After(knowledgeGraphWriteTimeout):
		return fmt.Errorf("flush access hits request timed out")
	}
}

func (kg *KnowledgeGraph) Stats() (nodes int, edges int, err error) {
	tx, txErr := kg.beginReadTx("KG Stats")
	if txErr != nil {
		return 0, 0, txErr
	}
	defer tx.Rollback()

	var nodeErr, edgeErr error
	if nodeErr = tx.QueryRow("SELECT COUNT(*) FROM kg_nodes").Scan(&nodes); nodeErr != nil {
		kg.logger.Warn("KG Stats: failed to count nodes", "error", nodeErr)
	}
	if edgeErr = tx.QueryRow("SELECT COUNT(*) FROM kg_edges").Scan(&edges); edgeErr != nil {
		kg.logger.Warn("KG Stats: failed to count edges", "error", edgeErr)
	}
	if err := errors.Join(nodeErr, edgeErr); err != nil {
		return nodes, edges, err
	}
	if commitErr := tx.Commit(); commitErr != nil {
		kg.logger.Warn("KG Stats: failed to commit read transaction", "error", commitErr)
		return nodes, edges, commitErr
	}
	return nodes, edges, nil
}

func (kg *KnowledgeGraph) ResetSemanticIndex() error {
	// A reset means "compute again", so the stored vectors go too.
	return kg.markSemanticRowsDirty("KG semantic index reset — will be rebuilt with new model",
		`DELETE FROM kg_node_vectors`, `DELETE FROM kg_edge_vectors`)
}

// markAllSemanticRowsDirty rebuilds an empty index and keeps the stored vectors.
func (kg *KnowledgeGraph) markAllSemanticRowsDirty() error {
	return kg.markSemanticRowsDirty("KG semantic index is empty — rows marked for rebuild")
}

func (kg *KnowledgeGraph) markSemanticRowsDirty(message string, alsoRun ...string) error {
	if kg == nil || kg.db == nil {
		return fmt.Errorf("knowledge graph not initialized")
	}

	tx, err := kg.db.Begin()
	if err != nil {
		return fmt.Errorf("begin semantic index reset: %w", err)
	}
	defer tx.Rollback()

	nodeResult, err := tx.Exec("UPDATE kg_nodes SET semantic_indexed_at = NULL WHERE semantic_indexed_at IS NOT NULL")
	if err != nil {
		return fmt.Errorf("reset kg node semantic_indexed_at: %w", err)
	}
	nodesReset, err := nodeResult.RowsAffected()
	if err != nil {
		return fmt.Errorf("count reset kg nodes: %w", err)
	}

	edgeResult, err := tx.Exec("UPDATE kg_edges SET semantic_indexed_at = NULL WHERE semantic_indexed_at IS NOT NULL")
	if err != nil {
		return fmt.Errorf("reset kg edge semantic_indexed_at: %w", err)
	}
	edgesReset, err := edgeResult.RowsAffected()
	if err != nil {
		return fmt.Errorf("count reset kg edges: %w", err)
	}
	for _, stmt := range alsoRun {
		if _, err := tx.Exec(stmt); err != nil {
			return fmt.Errorf("reset kg semantic vectors: %w", err)
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit semantic index reset: %w", err)
	}

	if kg.logger != nil && (nodesReset > 0 || edgesReset > 0) {
		kg.logger.Info(message,
			"nodes_reset", nodesReset, "edges_reset", edgesReset)
	}

	return nil
}

func (kg *KnowledgeGraph) enqueueAccessHit(hit knowledgeGraphAccessHit) {
	select {
	case kg.accessQueue <- hit:
	default:
		kg.droppedHits.Add(1)
		kg.logger.Debug("KG access queue full, dropping update", "hit", hit)
	}
}

// DroppedAccessHits returns the total number of access-counter updates that were
// discarded because the async queue was full or persistence failed. Useful for diagnostics and health checks.
func (kg *KnowledgeGraph) DroppedAccessHits() int64 {
	return kg.droppedHits.Load()
}

func normalizeKnowledgeGraphProperties(properties map[string]string) map[string]string {
	if properties == nil {
		return make(map[string]string)
	}

	safe := make(map[string]string, len(properties))
	for k, v := range properties {
		runes := []rune(v)
		if len(runes) > knowledgeGraphPropertyValueLimit {
			safe[k] = string(runes[:knowledgeGraphPropertyValueLimit-3]) + "..."
			continue
		}
		safe[k] = v
	}
	return safe
}

func ensureKnowledgeGraphEdgeQualityProperties(properties map[string]string, defaultSource string, now time.Time) map[string]string {
	properties = normalizeKnowledgeGraphProperties(properties)
	defaultSource = strings.TrimSpace(defaultSource)
	if defaultSource == "" {
		defaultSource = "auto_extraction"
	}
	if strings.TrimSpace(properties["source"]) == "" {
		properties["source"] = defaultSource
	}
	if strings.TrimSpace(properties["confidence"]) == "" {
		if strings.TrimSpace(properties["source"]) == "manual" {
			properties["confidence"] = "1.00"
		} else {
			properties["confidence"] = "0.50"
		}
	}
	if strings.TrimSpace(properties["extracted_at"]) == "" {
		properties["extracted_at"] = now.Format("2006-01-02")
	}
	return properties
}

func sanitizeKnowledgeGraphNodeProperties(properties map[string]string, protected bool) map[string]string {
	safe := normalizeKnowledgeGraphProperties(properties)
	delete(safe, "access_count")
	delete(safe, "protected")
	if protected {
		safe["protected"] = "true"
	}
	return safe
}

func decodeKnowledgeGraphNodeProperties(logger *slog.Logger, scope, nodeID, propsJSON string, protected int) map[string]string {
	properties := make(map[string]string)
	if propsJSON != "" {
		if err := json.Unmarshal([]byte(propsJSON), &properties); err != nil {
			logger.Warn(scope+": corrupt node properties JSON", "id", nodeID, "error", err)
			properties = make(map[string]string)
		}
	}
	return sanitizeKnowledgeGraphNodeProperties(properties, protected != 0)
}

func mergeKnowledgeGraphProperties(existing, incoming map[string]string) map[string]string {
	out := normalizeKnowledgeGraphProperties(existing)
	for key, value := range normalizeKnowledgeGraphProperties(incoming) {
		if strings.TrimSpace(out[key]) == "" && strings.TrimSpace(value) != "" {
			out[key] = value
		}
	}
	return out
}

func mergeKnowledgeGraphPropertiesForExtraction(existing, incoming map[string]string) map[string]string {
	out := mergeKnowledgeGraphProperties(existing, incoming)
	existingNorm := normalizeKnowledgeGraphProperties(existing)
	incomingNorm := normalizeKnowledgeGraphProperties(incoming)
	// A file reference is ownership metadata, not a general descriptive property.
	// A non-file edge must never inherit it from a file extraction merge.
	if strings.EqualFold(strings.TrimSpace(existingNorm["source"]), "file_sync") &&
		strings.TrimSpace(incomingNorm["source"]) != "" &&
		!strings.EqualFold(strings.TrimSpace(incomingNorm["source"]), "file_sync") {
		out["source"] = incomingNorm["source"]
	}
	if !strings.EqualFold(strings.TrimSpace(out["source"]), "file_sync") {
		delete(out, "source_file")
	}
	if strings.EqualFold(strings.TrimSpace(existingNorm["source"]), "manual") {
		return out
	}
	existingConfidence := parseKnowledgeGraphConfidence(existingNorm["confidence"])
	incomingConfidence := parseKnowledgeGraphConfidence(incomingNorm["confidence"])
	if incomingConfidence <= existingConfidence {
		return out
	}
	for key, value := range incomingNorm {
		if strings.TrimSpace(value) == "" {
			continue
		}
		switch key {
		case "source", "source_file", "protected":
			continue
		default:
			out[key] = value
		}
	}
	return out
}

func parseKnowledgeGraphConfidence(value string) float64 {
	value = strings.TrimSpace(value)
	if value == "" {
		return 0
	}
	parsed, err := strconv.ParseFloat(value, 64)
	if err != nil {
		return 0
	}
	if parsed < 0 {
		return 0
	}
	if parsed > 1 {
		return 1
	}
	return parsed
}

func mergeKnowledgeGraphPropertiesOverwrite(existing, incoming map[string]string) map[string]string {
	out := normalizeKnowledgeGraphProperties(existing)
	for key, value := range normalizeKnowledgeGraphProperties(incoming) {
		if strings.TrimSpace(value) != "" {
			out[key] = value
		}
	}
	return out
}

func mergeAutoExtractedProperties(existing, incoming map[string]string) map[string]string {
	out := normalizeKnowledgeGraphProperties(existing)
	for key, value := range normalizeKnowledgeGraphProperties(incoming) {
		current := strings.TrimSpace(out[key])
		next := strings.TrimSpace(value)
		switch {
		case current == "":
			out[key] = value
		case next == "":
			continue
		case current == next:
			continue
		case len([]rune(next)) > len([]rune(current)):
			out[key] = value
		}
	}
	return out
}

func mergeKnowledgeGraphLabel(existing, incoming string) string {
	return mergeKnowledgeGraphLabels(existing, incoming, false)
}

func mergeKnowledgeGraphLabels(existing, incoming string, preferLonger bool) string {
	existing = strings.TrimSpace(existing)
	incoming = strings.TrimSpace(incoming)
	switch {
	case existing == "" || strings.EqualFold(existing, "unknown"):
		return incoming
	case incoming == "" || strings.EqualFold(incoming, "unknown"):
		return existing
	}
	if preferLonger && len([]rune(incoming)) > len([]rune(existing)) {
		return incoming
	}
	if existing == "" {
		return incoming
	}
	return existing
}

func isSensitiveKnowledgeGraphPropertyKey(key string) bool {
	key = strings.ToLower(strings.TrimSpace(key))
	if key == "" {
		return false
	}
	switch key {
	case "password", "passwd", "secret", "token", "api_key", "apikey",
		"access_token", "refresh_token", "private_key", "master_key",
		"credential", "credentials", "auth", "authorization":
		return true
	}
	for _, suffix := range []string{"_password", "_passwd", "_secret", "_token", "_api_key", "_credential"} {
		if strings.HasSuffix(key, suffix) {
			return true
		}
	}
	return false
}

func knowledgeGraphEdgeKey(source, target, relation string) string {
	return source + "\x00" + target + "\x00" + relation
}

func boolToInt(v bool) int {
	if v {
		return 1
	}
	return 0
}

func (kg *KnowledgeGraph) getMinSemanticSimilarity() float32 {
	if kg == nil {
		return 0
	}
	return math.Float32frombits(kg.minSemanticSimilarity.Load())
}

func (kg *KnowledgeGraph) semanticIndex() *kgsemantic.Index {
	if kg == nil {
		return nil
	}
	kg.semanticMu.RLock()
	idx := kg.semantic
	kg.semanticMu.RUnlock()
	return idx
}

// SetMinSemanticSimilarity configures the minimum similarity threshold for KG
// semantic search. Values outside [0,1] are clamped.
func (kg *KnowledgeGraph) SetMinSemanticSimilarity(v float64) {
	if v < 0 {
		v = 0
	}
	if v > 1 {
		v = 1
	}
	kg.minSemanticSimilarity.Store(math.Float32bits(float32(v)))
}

// SetExcludedNodeTypes configures which node types are filtered out of semantic
// search and prompt context. Pass an empty slice to allow all node types.
func (kg *KnowledgeGraph) SetExcludedNodeTypes(types []string) {
	kg.excludedNodeTypesMu.Lock()
	defer kg.excludedNodeTypesMu.Unlock()
	kg.excludedNodeTypes = make(map[string]bool, len(types))
	for _, t := range types {
		t = strings.ToLower(strings.TrimSpace(t))
		if t != "" {
			kg.excludedNodeTypes[t] = true
		}
	}
}

func (kg *KnowledgeGraph) isExcludedNodeType(nodeType string) bool {
	kg.excludedNodeTypesMu.RLock()
	defer kg.excludedNodeTypesMu.RUnlock()
	return kg.excludedNodeTypes[strings.ToLower(strings.TrimSpace(nodeType))]
}

// SetProtectOptimizeSources configures node property sources that OptimizeGraph must
// not delete. An empty configured list falls back to built-in defaults.
func (kg *KnowledgeGraph) SetProtectOptimizeSources(sources []string) {
	kg.protectOptimizeSourcesMu.Lock()
	defer kg.protectOptimizeSourcesMu.Unlock()
	kg.protectOptimizeSources = make(map[string]bool, len(sources))
	for _, source := range sources {
		source = strings.ToLower(strings.TrimSpace(source))
		if source != "" {
			kg.protectOptimizeSources[source] = true
		}
	}
}

// SetProtectIDPrefixes configures node ID prefixes that OptimizeGraph must not delete.
func (kg *KnowledgeGraph) SetProtectIDPrefixes(prefixes []string) {
	kg.protectIDPrefixesMu.Lock()
	defer kg.protectIDPrefixesMu.Unlock()
	kg.protectIDPrefixes = make([]string, 0, len(prefixes))
	for _, prefix := range prefixes {
		prefix = strings.TrimSpace(prefix)
		if prefix != "" {
			kg.protectIDPrefixes = append(kg.protectIDPrefixes, prefix)
		}
	}
}

func defaultKnowledgeGraphProtectOptimizeSources() []string {
	return []string{"planner", "inventory_sync", "manual", "file_sync", "core_memory"}
}

func defaultKnowledgeGraphProtectIDPrefixes() []string {
	return []string{"core_fact_", "dev_", "contact_"}
}

func (kg *KnowledgeGraph) listProtectOptimizeSources() []string {
	defaults := defaultKnowledgeGraphProtectOptimizeSources()
	if kg == nil {
		return defaults
	}
	kg.protectOptimizeSourcesMu.RLock()
	defer kg.protectOptimizeSourcesMu.RUnlock()
	if len(kg.protectOptimizeSources) == 0 {
		return defaults
	}
	sources := make([]string, 0, len(kg.protectOptimizeSources))
	for source := range kg.protectOptimizeSources {
		sources = append(sources, source)
	}
	sort.Strings(sources)
	return sources
}

func (kg *KnowledgeGraph) listProtectIDPrefixes() []string {
	defaults := defaultKnowledgeGraphProtectIDPrefixes()
	if kg == nil {
		return defaults
	}
	kg.protectIDPrefixesMu.RLock()
	defer kg.protectIDPrefixesMu.RUnlock()
	if len(kg.protectIDPrefixes) == 0 {
		return defaults
	}
	return append([]string(nil), kg.protectIDPrefixes...)
}

func knowledgeGraphSQLInPlaceholders(count int) string {
	if count <= 0 {
		return ""
	}
	return strings.TrimSuffix(strings.Repeat("?,", count), ",")
}

func (kg *KnowledgeGraph) isKnowledgeGraphOptimizeProtected(nodeID, source string) bool {
	if kg == nil {
		return false
	}
	nodeID = strings.TrimSpace(nodeID)
	source = strings.ToLower(strings.TrimSpace(source))

	for _, prefix := range kg.listProtectIDPrefixes() {
		if strings.HasPrefix(nodeID, prefix) {
			return true
		}
	}

	kg.protectOptimizeSourcesMu.RLock()
	sources := kg.protectOptimizeSources
	if len(sources) == 0 {
		kg.protectOptimizeSourcesMu.RUnlock()
		for _, defaultSource := range defaultKnowledgeGraphProtectOptimizeSources() {
			if source == defaultSource {
				return true
			}
		}
		return false
	}
	protected := sources[source]
	kg.protectOptimizeSourcesMu.RUnlock()
	return protected
}

// SetSemanticReindexInterval configures how often RunSemanticReindexIfDue may
// trigger a dirty-node reindex. Empty or invalid values keep the current default.
func (kg *KnowledgeGraph) SetSemanticReindexInterval(raw string) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return
	}
	parsed, err := time.ParseDuration(raw)
	if err != nil || parsed <= 0 {
		if kg.logger != nil {
			kg.logger.Warn("Invalid knowledge graph semantic_reindex_interval, keeping default", "value", raw, "error", err)
		}
		return
	}
	kg.lastSemanticReindexMu.Lock()
	kg.semanticReindexInterval = parsed
	kg.lastSemanticReindexMu.Unlock()
}

func (kg *KnowledgeGraph) markSemanticReindexComplete() {
	kg.lastSemanticReindexMu.Lock()
	kg.lastSemanticReindex = time.Now()
	kg.lastSemanticReindexMu.Unlock()
}
