package memory

import (
	"aurago/internal/dbutil"
	"aurago/internal/kgquality"
	"aurago/internal/memory/kgquery"
	"aurago/internal/security"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"aurago/internal/memory/kgsemantic"
)

type semanticEdgeIdentity struct {
	source   string
	target   string
	relation string
}

type knowledgeGraphQueryer interface {
	Query(query string, args ...interface{}) (*sql.Rows, error)
}

type knowledgeGraphContextQueryer interface {
	QueryContext(context.Context, string, ...interface{}) (*sql.Rows, error)
}

func queryKnowledgeGraphContext(ctx context.Context, q knowledgeGraphQueryer, query string, args ...interface{}) (*sql.Rows, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if contextQueryer, ok := q.(knowledgeGraphContextQueryer); ok {
		return contextQueryer.QueryContext(ctx, query, args...)
	}
	return q.Query(query, args...)
}

type KnowledgeGraphQueryOptions struct {
	IncludeLowConfidence bool
}

type KnowledgeGraphContextResult struct {
	Nodes         []Node
	EdgesByNodeID map[string][]Edge
	nodeByID      map[string]Node
	nodeOrder     []string
	nodeScores    map[string]float32
	accessHits    []knowledgeGraphAccessHit
}

func (r KnowledgeGraphContextResult) FormatContext(maxChars int) string {
	if maxChars <= 0 {
		maxChars = 2000
	}
	if len(r.Nodes) == 0 {
		return ""
	}
	nodeByID := r.nodeByID
	if nodeByID == nil {
		nodeByID = make(map[string]Node, len(r.Nodes))
		for _, node := range r.Nodes {
			nodeByID[node.ID] = node
		}
	}
	order := r.nodeOrder
	if len(order) == 0 {
		order = make([]string, 0, len(r.Nodes))
		for _, node := range r.Nodes {
			order = append(order, node.ID)
		}
	}

	entries := make([]string, 0, len(order))
	for _, nodeID := range order {
		node, ok := nodeByID[nodeID]
		if !ok {
			continue
		}
		var sb strings.Builder
		sb.WriteString(fmt.Sprintf("- [%s] %s", node.ID, node.Label))
		kgquery.AppendContextProperties(&sb, node.Properties, isSensitiveKnowledgeGraphPropertyKey)
		sb.WriteString("\n")
		for _, edge := range r.EdgesByNodeID[node.ID] {
			if edge.Relation == "co_mentioned_with" && edge.Properties["source"] != "activity_turn" {
				continue
			}
			sb.WriteString("  - " + formatReadableContextEdge(edge, nodeByID) + "\n")
		}
		entries = append(entries, security.Scrub(sb.String()))
	}
	return kgquery.FitEntries(entries, "\n", maxChars)
}

func (r KnowledgeGraphContextResult) AvailableIndex(maxChars int) string {
	lines := make([]string, 0, len(r.Nodes))
	for _, node := range r.Nodes {
		nodeType := strings.TrimSpace(node.Properties["type"])
		if nodeType == "" {
			nodeType = "entity"
		}
		lines = append(lines, security.Scrub(fmt.Sprintf("- [kg:%s] type=%s score=%.2f - %s", node.ID, nodeType, r.nodeScores[node.ID], node.Label)))
	}
	return kgquery.FitEntries(lines, "\n", maxChars)
}

func (r KnowledgeGraphContextResult) LimitNodes(offset int, limit int) KnowledgeGraphContextResult {
	if offset < 0 {
		offset = 0
	}
	if limit <= 0 || offset >= len(r.Nodes) {
		return KnowledgeGraphContextResult{}
	}
	end := offset + limit
	if end > len(r.Nodes) {
		end = len(r.Nodes)
	}
	nodes := append([]Node(nil), r.Nodes[offset:end]...)
	order := make([]string, 0, len(nodes))
	for _, node := range nodes {
		order = append(order, node.ID)
	}
	return KnowledgeGraphContextResult{
		Nodes:         nodes,
		EdgesByNodeID: r.EdgesByNodeID,
		nodeByID:      r.nodeByID,
		nodeOrder:     order,
		nodeScores:    r.nodeScores,
		accessHits:    r.accessHits,
	}
}

func (kg *KnowledgeGraph) RecordContextAccess(result KnowledgeGraphContextResult) {
	for _, hit := range result.accessHits {
		kg.enqueueAccessHit(hit)
	}
}

func formatReadableContextEdge(edge Edge, nodeByID map[string]Node) string {
	sourceLabel := edge.Source
	if node, ok := nodeByID[edge.Source]; ok && strings.TrimSpace(node.Label) != "" {
		sourceLabel = node.Label
	}
	targetLabel := edge.Target
	if node, ok := nodeByID[edge.Target]; ok && strings.TrimSpace(node.Label) != "" {
		targetLabel = node.Label
	}
	return fmt.Sprintf("[%s] %s -[%s]-> [%s] %s", edge.Source, sourceLabel, edge.Relation, edge.Target, targetLabel)
}

type KnowledgeGraphCleanupOptions struct {
	PendingCoMentionDays int
	StaleNodeDays        int
	PlaceholderDays      int
}

func (kg *KnowledgeGraph) beginReadTx(operation string) (*sql.Tx, error) {
	return kg.beginReadTxContext(context.Background(), operation)
}

func (kg *KnowledgeGraph) beginReadTxContext(ctx context.Context, operation string) (*sql.Tx, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	tx, err := kg.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		if kg.logger != nil {
			kg.logger.Warn(operation+": begin read transaction failed", "error", err)
		}
		return nil, err
	}
	return tx, nil
}

// KnowledgeGraphSearchResult holds the nodes and edges an explicit keyword search found.
type KnowledgeGraphSearchResult struct {
	Nodes []Node `json:"nodes"`
	Edges []Edge `json:"edges"`
}

// Empty reports whether the search found neither nodes nor edges.
func (r KnowledgeGraphSearchResult) Empty() bool {
	return len(r.Nodes) == 0 && len(r.Edges) == 0
}

// knowledgeGraphSearchLimit caps nodes and edges per explicit search.
const knowledgeGraphSearchLimit = 50
const knowledgeGraphContextTimeout = kgsemantic.QueryTimeout + 5*time.Second

func (kg *KnowledgeGraph) Search(query string) string {
	return kg.SearchWithOptions(query, KnowledgeGraphQueryOptions{})
}

// SearchWithOptions renders SearchResultWithOptions in the legacy JSON format:
// "[]" for a healthy miss, {"nodes","edges"} for hits (plus "errors" when part of
// the search failed), and {"error": ...} when nothing could be searched.
func (kg *KnowledgeGraph) SearchWithOptions(query string, options KnowledgeGraphQueryOptions) string {
	result, err := kg.SearchResultWithOptions(query, options)
	if err != nil && result.Empty() {
		return kg.jsonError("Search", err)
	}
	return FormatKnowledgeGraphSearchResult(result, err)
}

// FormatKnowledgeGraphSearchResult renders a search result for tool output. A
// healthy miss stays "[]"; a partial result carries the named errors in "errors".
func FormatKnowledgeGraphSearchResult(result KnowledgeGraphSearchResult, searchErr error) string {
	if result.Empty() && searchErr == nil {
		return "[]"
	}
	payload := map[string]interface{}{
		"nodes": result.Nodes,
		"edges": result.Edges,
	}
	if searchErr != nil {
		payload["errors"] = searchErr.Error()
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return `{"error":"json response failed"}`
	}
	return string(data)
}

// SearchResultWithOptions runs an explicit keyword search over nodes and edges. Like
// the collection search it returns every healthy result together with named errors:
// a failed FTS query no longer hides the LIKE fallback, and a database failure is
// never reported as "nothing found". Automatic context retrieval keeps using
// SearchForContextStructured, which stays best effort.
func (kg *KnowledgeGraph) SearchResultWithOptions(query string, options KnowledgeGraphQueryOptions) (KnowledgeGraphSearchResult, error) {
	var result KnowledgeGraphSearchResult
	if query == "" {
		return result, nil
	}
	tx, err := kg.beginReadTx("Search")
	if err != nil {
		return result, fmt.Errorf("kg search: begin read transaction: %w", err)
	}
	defer tx.Rollback()

	var searchErr error
	var ftsQueryErr error
	seenNodes := make(map[string]struct{})
	addNodes := func(nodes []Node) {
		for _, node := range nodes {
			if len(result.Nodes) >= knowledgeGraphSearchLimit {
				return
			}
			if _, exists := seenNodes[node.ID]; exists {
				continue
			}
			seenNodes[node.ID] = struct{}{}
			result.Nodes = append(result.Nodes, node)
		}
	}
	ftsNodes, err := kg.searchNodesFTS(tx, query)
	if err != nil {
		ftsQueryErr = errors.Join(ftsQueryErr, err)
		searchErr = errors.Join(searchErr, fmt.Errorf("kg search nodes via kg_nodes_fts: %w", err))
	}
	addNodes(ftsNodes)
	likeNodes, err := kg.searchNodesLike(tx, query)
	if err != nil {
		searchErr = errors.Join(searchErr, fmt.Errorf("kg search nodes via LIKE: %w", err))
	}
	addNodes(likeNodes)

	seenEdges := make(map[string]struct{})
	addEdges := func(edges []Edge) {
		for _, edge := range edges {
			if len(result.Edges) >= knowledgeGraphSearchLimit {
				return
			}
			key := knowledgeGraphEdgeKey(edge.Source, edge.Target, edge.Relation)
			if _, exists := seenEdges[key]; exists {
				continue
			}
			seenEdges[key] = struct{}{}
			if kg.hideLowConfidenceEdge(edge, options) {
				continue
			}
			result.Edges = append(result.Edges, edge)
		}
	}
	ftsEdges, err := kg.searchEdgesFTS(tx, query)
	if err != nil {
		ftsQueryErr = errors.Join(ftsQueryErr, err)
		searchErr = errors.Join(searchErr, fmt.Errorf("kg search edges via kg_edges_fts: %w", err))
	}
	addEdges(ftsEdges)
	likeEdges, err := kg.searchEdgesLike(tx, query)
	if err != nil {
		searchErr = errors.Join(searchErr, fmt.Errorf("kg search edges via LIKE: %w", err))
	}
	addEdges(likeEdges)

	if err := tx.Commit(); err != nil {
		searchErr = errors.Join(searchErr, fmt.Errorf("kg search: commit read transaction: %w", err))
	}
	kg.repairKGFTSAfterQueryFailure(ftsQueryErr)
	if searchErr != nil && kg.logger != nil {
		kg.logger.Warn("Search: knowledge graph search incomplete", "error", searchErr)
	}
	for _, node := range result.Nodes {
		kg.enqueueAccessHit(knowledgeGraphAccessHit{nodeID: node.ID})
	}
	for _, edge := range result.Edges {
		kg.enqueueAccessHit(knowledgeGraphAccessHit{source: edge.Source, target: edge.Target, relation: edge.Relation})
	}
	return result, searchErr
}

func (kg *KnowledgeGraph) searchNodesFTS(tx *sql.Tx, query string) ([]Node, error) {
	rows, err := tx.Query(`SELECT n.id, n.label, n.properties, n.protected FROM kg_nodes_fts f
 JOIN kg_nodes n ON n.rowid=f.rowid WHERE kg_nodes_fts MATCH ? ORDER BY rank LIMIT ?`, kgquery.EscapeFTS5(query), knowledgeGraphSearchLimit)
	if err != nil {
		return nil, err
	}
	return kg.scanSearchNodes(rows)
}

func lexicalLikeScore(query string, columns ...string) (string, []interface{}) {
	terms := strings.Fields(strings.ToLower(query))
	if strings.HasPrefix(query, `"`) && strings.HasSuffix(query, `"`) {
		terms = []string{strings.ToLower(strings.Trim(query, `"`))}
	}
	scores := make([]string, 0, len(terms))
	var args []interface{}
	seen := make(map[string]bool)
	for _, term := range terms {
		term = strings.TrimSpace(term)
		if term == "" {
			continue
		}
		if seen[term] {
			continue
		}
		seen[term] = true
		matches := make([]string, 0, len(columns))
		for _, column := range columns {
			matches = append(matches, kgLowerFunc+"("+column+`) LIKE ? ESCAPE '\'`)
			args = append(args, "%"+dbutil.EscapeLike(term)+"%")
		}
		scores = append(scores, "CASE WHEN ("+strings.Join(matches, " OR ")+") THEN 1 ELSE 0 END")
	}
	if len(scores) == 0 {
		return "0", nil
	}
	return "(" + strings.Join(scores, " + ") + ")", args
}

func (kg *KnowledgeGraph) searchNodesLike(tx *sql.Tx, query string) ([]Node, error) {
	score, args := lexicalLikeScore(query, "id", "label", "properties")
	args = append(args, knowledgeGraphSearchLimit)
	rows, err := tx.Query(`SELECT id,label,properties,protected FROM (SELECT *, `+score+` AS match_score FROM kg_nodes) WHERE match_score>0 ORDER BY match_score DESC, id LIMIT ?`, args...)
	if err != nil {
		return nil, err
	}
	return kg.scanSearchNodes(rows)
}

func (kg *KnowledgeGraph) scanSearchNodes(rows *sql.Rows) ([]Node, error) {
	defer rows.Close()
	var nodes []Node
	var scanErr error
	for rows.Next() {
		var n Node
		var propsJSON string
		var protected int
		if err := rows.Scan(&n.ID, &n.Label, &propsJSON, &protected); err != nil {
			scanErr = errors.Join(scanErr, fmt.Errorf("scan node: %w", err))
			continue
		}
		n.Properties = decodeKnowledgeGraphNodeProperties(kg.logger, "Search", n.ID, propsJSON, protected)
		n.Protected = protected != 0
		nodes = append(nodes, n)
	}
	if err := rows.Err(); err != nil {
		scanErr = errors.Join(scanErr, fmt.Errorf("iterate nodes: %w", err))
	}
	return nodes, scanErr
}

func (kg *KnowledgeGraph) searchEdgesFTS(tx *sql.Tx, query string) ([]Edge, error) {
	rows, err := tx.Query(`
		SELECT source, target, relation, properties FROM kg_edges
		WHERE `+activeKGEdgePredicate("")+`
		  AND id IN (SELECT rowid FROM kg_edges_fts WHERE kg_edges_fts MATCH ?)
		LIMIT ?
	`, kgquery.EscapeFTS5(query), knowledgeGraphSearchLimit)
	if err != nil {
		return nil, err
	}
	return kg.scanSearchEdges(rows)
}

func (kg *KnowledgeGraph) searchEdgesLike(tx *sql.Tx, query string) ([]Edge, error) {
	score, args := lexicalLikeScore(query, "source", "target", "relation", "properties")
	args = append(args, knowledgeGraphSearchLimit)
	rows, err := tx.Query(`SELECT source,target,relation,properties FROM (SELECT *, `+score+` AS match_score FROM kg_edges) WHERE `+activeKGEdgePredicate("")+` AND match_score>0 ORDER BY match_score DESC,id LIMIT ?`, args...)
	if err != nil {
		return nil, err
	}
	return kg.scanSearchEdges(rows)
}

func (kg *KnowledgeGraph) scanSearchEdges(rows *sql.Rows) ([]Edge, error) {
	defer rows.Close()
	var edges []Edge
	var scanErr error
	for rows.Next() {
		var e Edge
		var propsJSON string
		if err := rows.Scan(&e.Source, &e.Target, &e.Relation, &propsJSON); err != nil {
			scanErr = errors.Join(scanErr, fmt.Errorf("scan edge: %w", err))
			continue
		}
		// Corrupt properties are a data issue, not a failed search: keep the edge.
		if err := json.Unmarshal([]byte(propsJSON), &e.Properties); err != nil {
			kg.logger.Warn("Search: corrupt edge properties JSON", "source", e.Source, "target", e.Target, "error", err)
		}
		if e.Properties == nil {
			e.Properties = make(map[string]string)
		}
		edges = append(edges, e)
	}
	if err := rows.Err(); err != nil {
		scanErr = errors.Join(scanErr, fmt.Errorf("iterate edges: %w", err))
	}
	return edges, scanErr
}

func (kg *KnowledgeGraph) GetNeighbors(nodeID string, limit int) ([]Node, []Edge) {
	return kg.GetNeighborsWithOptions(nodeID, limit, KnowledgeGraphQueryOptions{})
}

func (kg *KnowledgeGraph) GetNeighborsWithOptions(nodeID string, limit int, options KnowledgeGraphQueryOptions) ([]Node, []Edge) {
	if limit <= 0 {
		limit = 20
	}

	tx, err := kg.beginReadTx("GetNeighbors")
	if err != nil {
		return nil, nil
	}
	defer tx.Rollback()

	nodes, edges, accessHits, err := kg.getNeighborsWithQueryer(tx, nodeID, limit, options)
	if err != nil {
		kg.logger.Warn("GetNeighbors: read failed", "node_id", nodeID, "error", err)
		return nil, nil
	}
	if err := tx.Commit(); err != nil {
		kg.logger.Warn("GetNeighbors: commit read transaction failed", "node_id", nodeID, "error", err)
		return nil, nil
	}
	for _, hit := range accessHits {
		kg.enqueueAccessHit(hit)
	}

	return nodes, edges
}

func (kg *KnowledgeGraph) getNeighborsWithQueryer(q knowledgeGraphQueryer, nodeID string, limit int, options KnowledgeGraphQueryOptions) ([]Node, []Edge, []knowledgeGraphAccessHit, error) {
	if limit <= 0 {
		limit = 20
	}
	visibleFilter := ""
	policy := kg.qualityPolicy()
	hideLowConfidence := !options.IncludeLowConfidence && policy.HideLowConfidenceByDefault
	if hideLowConfidence {
		visibleFilter = ` AND NOT (
			` + sqliteTrimSpace(`e.relation`) + `='co_mentioned_with'
			AND COALESCE(CASE WHEN json_valid(e.properties) THEN ` + sqliteTrimSpace(`CAST(json_extract(e.properties,'$.source') AS TEXT)`) + ` ELSE '' END,'') != 'manual'
			AND (
				COALESCE(CASE WHEN json_valid(e.properties) THEN ` + sqliteTrimSpace(`CAST(json_extract(e.properties,'$.source') AS TEXT)`) + ` ELSE '' END,'') IN ('pending','')
				OR ` + sqliteAtoiOrZero(`CASE WHEN json_valid(e.properties) THEN CASE WHEN json_type(e.properties,'$.weight')='text' THEN json_extract(e.properties,'$.weight') ELSE '' END ELSE '' END`) + ` < ?
			)
		)`
	}
	visibleEdges := `
		SELECT e.source,e.target,e.relation,e.properties,e.updated_at,e.id,
			CASE WHEN e.source=? THEN e.target ELSE e.source END AS neighbor_id
		FROM kg_edges e
		WHERE ` + activeKGEdgePredicate("e") + ` AND (e.source=? OR e.target=?)` + visibleFilter
	baseArgs := []interface{}{nodeID, nodeID, nodeID}
	if hideLowConfidence {
		baseArgs = append(baseArgs, policy.LowConfidenceCoMentionMinWeight)
	}
	neighborCTE := `WITH visible_edges AS (` + visibleEdges + `), selected_neighbors AS (
		SELECT neighbor_id,MAX(COALESCE(updated_at,'')) AS latest
		FROM visible_edges
		GROUP BY neighbor_id
		ORDER BY latest DESC,neighbor_id ASC
		LIMIT ?
	)`
	neighborArgs := append(append([]interface{}{}, baseArgs...), limit)
	rows, err := q.Query(neighborCTE+`
		SELECT n.id,n.label,n.properties,n.protected
		FROM selected_neighbors s JOIN kg_nodes n ON n.id=s.neighbor_id
		ORDER BY s.latest DESC,s.neighbor_id ASC
	`, neighborArgs...)
	if err != nil {
		return nil, nil, nil, fmt.Errorf("query selected KG neighbors: %w", err)
	}
	var nodes []Node
	for rows.Next() {
		var n Node
		var propsJSON string
		var protected int
		if err := rows.Scan(&n.ID, &n.Label, &propsJSON, &protected); err != nil {
			rows.Close()
			return nil, nil, nil, fmt.Errorf("scan neighbor node: %w", err)
		}
		n.Properties = decodeKnowledgeGraphNodeProperties(kg.logger, "GetNeighbors", n.ID, propsJSON, protected)
		n.Protected = protected != 0
		nodes = append(nodes, n)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, nil, nil, fmt.Errorf("iterate neighbor nodes: %w", err)
	}
	if err := rows.Close(); err != nil {
		return nil, nil, nil, fmt.Errorf("close neighbor nodes: %w", err)
	}
	if len(nodes) == 0 {
		return nil, nil, []knowledgeGraphAccessHit{{nodeID: nodeID}}, nil
	}

	edgeArgs := append(append([]interface{}{}, baseArgs...), limit)
	edgeRows, err := q.Query(neighborCTE+`
		SELECT v.source,v.target,v.relation,v.properties
		FROM visible_edges v JOIN selected_neighbors s ON s.neighbor_id=v.neighbor_id
		ORDER BY v.updated_at DESC,v.id DESC,v.source,v.target,v.relation
	`, edgeArgs...)
	if err != nil {
		return nil, nil, nil, fmt.Errorf("query selected KG neighbor edges: %w", err)
	}
	defer edgeRows.Close()
	var edges []Edge
	accessHits := []knowledgeGraphAccessHit{{nodeID: nodeID}}
	for edgeRows.Next() {
		var e Edge
		var propsJSON string
		if err := edgeRows.Scan(&e.Source, &e.Target, &e.Relation, &propsJSON); err != nil {
			return nil, nil, nil, fmt.Errorf("scan neighbor edge: %w", err)
		}
		if err := json.Unmarshal([]byte(propsJSON), &e.Properties); err != nil && kg.logger != nil {
			kg.logger.Warn("GetNeighbors: corrupt edge properties JSON", "source", e.Source, "target", e.Target, "error", err)
		}
		if e.Properties == nil {
			e.Properties = make(map[string]string)
		}
		edges = append(edges, e)
		accessHits = append(accessHits, knowledgeGraphAccessHit{source: e.Source, target: e.Target, relation: e.Relation})
	}
	if err := edgeRows.Err(); err != nil {
		return nil, nil, nil, fmt.Errorf("iterate neighbor edges: %w", err)
	}
	return nodes, edges, accessHits, nil
}

// sqliteAtoiOrZero mirrors the strconv.Atoi behavior used by kgquality for
// persisted string weights. SQLite's CAST accepts numeric prefixes such as
// "2x" and saturates overflow, so validate the entire trimmed integer first.
func sqliteAtoiOrZero(valueExpr string) string {
	trimmed := sqliteTrimSpace(`CAST(` + valueExpr + ` AS TEXT)`)
	sign := `substr(` + trimmed + `,1,1)`
	digits := `(CASE WHEN ` + sign + ` IN ('+','-') THEN substr(` + trimmed + `,2) ELSE ` + trimmed + ` END)`
	magnitude := `(ltrim(` + digits + `,'0'))`
	valid := digits + `<>'' AND ` + digits + ` NOT GLOB '*[^0-9]*' AND (
		length(` + magnitude + `)<19 OR length(` + magnitude + `)=0 OR
		(length(` + magnitude + `)=19 AND ` + magnitude + ` COLLATE BINARY <=
			CASE WHEN ` + sign + `='-' THEN '9223372036854775808' ELSE '9223372036854775807' END COLLATE BINARY))`
	return `(CASE WHEN ` + valid + ` THEN CAST(` + trimmed + ` AS INTEGER) ELSE 0 END)`
}

// sqliteTrimSpace mirrors strings.TrimSpace for the Unicode White Space set.
// SQLite's default trim set is ASCII space only, so pass the exact rune set
// explicitly anywhere SQL must agree with the Go KG quality policy.
func sqliteTrimSpace(valueExpr string) string {
	return `trim(` + valueExpr + `,char(9,10,11,12,13,32,133,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288))`
}

func (kg *KnowledgeGraph) hideLowConfidenceEdge(edge Edge, options KnowledgeGraphQueryOptions) bool {
	if options.IncludeLowConfidence {
		return false
	}
	policy := kg.qualityPolicy()
	if !policy.HideLowConfidenceByDefault {
		return false
	}
	return kgquality.LowConfidenceCoMention(edge.Relation, edge.Properties, policy)
}

func (kg *KnowledgeGraph) SearchForContext(query string, maxNodes int, maxChars int) string {
	ctx, cancel := context.WithTimeout(context.Background(), knowledgeGraphContextTimeout)
	defer cancel()
	result, _ := kg.SearchForContextContext(ctx, query, maxNodes, maxChars)
	return result
}

func (kg *KnowledgeGraph) SearchForContextContext(ctx context.Context, query string, maxNodes int, maxChars int) (string, error) {
	result, err := kg.SearchForContextStructuredContext(ctx, query, maxNodes, maxChars)
	if err != nil {
		return "", err
	}
	if len(result.Nodes) == 0 {
		return "", nil
	}
	kg.RecordContextAccess(result)
	return result.FormatContext(maxChars), nil
}

// Apply exclusions in SQL before a lexical candidate can consume the limit.
func (kg *KnowledgeGraph) contextNodeTypeFilter(alias string) (string, []interface{}) {
	kg.excludedNodeTypesMu.RLock()
	types := make([]string, 0, len(kg.excludedNodeTypes))
	for value, excluded := range kg.excludedNodeTypes {
		if excluded {
			types = append(types, value)
		}
	}
	kg.excludedNodeTypesMu.RUnlock()
	if len(types) == 0 {
		return "1=1", nil
	}
	sort.Strings(types)
	encoded, _ := json.Marshal(types)
	return "LOWER(TRIM(COALESCE(json_extract(CASE WHEN json_valid(" + alias + ".properties) THEN " + alias + ".properties ELSE '{}' END, '$.type'), ''))) NOT IN (SELECT value FROM json_each(?))", []interface{}{string(encoded)}
}

func (kg *KnowledgeGraph) SearchForContextStructured(query string, maxNodes int, maxChars int) KnowledgeGraphContextResult {
	ctx, cancel := context.WithTimeout(context.Background(), knowledgeGraphContextTimeout)
	defer cancel()
	result, _ := kg.SearchForContextStructuredContext(ctx, query, maxNodes, maxChars)
	return result
}

func (kg *KnowledgeGraph) SearchForContextStructuredContext(ctx context.Context, query string, maxNodes int, maxChars int) (KnowledgeGraphContextResult, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ctx.Err(); err != nil {
		return KnowledgeGraphContextResult{}, err
	}
	if query == "" || maxNodes <= 0 {
		return KnowledgeGraphContextResult{}, nil
	}
	if maxChars <= 0 {
		maxChars = 2000
	}

	// Wildcard fallback: return important nodes instead of trying to FTS-match "*".
	if strings.TrimSpace(query) == "*" {
		return kg.searchForContextImportantNodesStructuredContext(ctx, maxNodes, maxChars)
	}

	var nodeIDs []string
	type searchHit struct {
		score float32
		id    string
	}
	hits := make(map[string]float32)

	semScores, semErr := kg.semanticSearchNodeScoresContext(ctx, query, maxNodes*2)
	if semErr != nil {
		if ctx.Err() != nil {
			return KnowledgeGraphContextResult{}, ctx.Err()
		}
		if kg.logger != nil {
			kg.logger.Debug("SearchForContext: semantic search failed", "error", semErr)
		}
	}

	tx, err := kg.beginReadTxContext(ctx, "SearchForContext")
	if err != nil {
		if ctx.Err() != nil {
			return KnowledgeGraphContextResult{}, ctx.Err()
		}
		return KnowledgeGraphContextResult{}, nil
	}
	defer tx.Rollback()

	if len(semScores) > 0 {
		semIDs := make([]string, 0, len(semScores))
		for id := range semScores {
			semIDs = append(semIDs, id)
		}
		semNodes, loadErr := loadNodesByIDsContext(ctx, tx, semIDs, kg.logger, "SearchForContext")
		if loadErr != nil {
			if ctx.Err() != nil {
				return KnowledgeGraphContextResult{}, ctx.Err()
			}
			kg.logger.Warn("SearchForContext: filter semantic hits failed", "error", loadErr)
		} else {
			allowed := make(map[string]struct{}, len(semNodes))
			for _, n := range semNodes {
				if !kg.isExcludedNodeType(n.Properties["type"]) {
					allowed[n.ID] = struct{}{}
				}
			}
			for id, score := range semScores {
				if _, ok := allowed[id]; ok {
					hits[id] += score * 0.5
				}
			}
		}
	}

	ftsQuery := kgquery.EscapeFTS5(query)
	typeFilter, typeArgs := kg.contextNodeTypeFilter("n")
	ftsArgs := append([]interface{}{ftsQuery}, typeArgs...)
	ftsArgs = append(ftsArgs, maxNodes)
	rows, err := tx.QueryContext(ctx, `
		SELECT n.id, n.access_count FROM kg_nodes_fts f
		JOIN kg_nodes n ON n.rowid = f.rowid
		WHERE kg_nodes_fts MATCH ? AND `+typeFilter+`
		ORDER BY rank
		LIMIT ?
	`, ftsArgs...)

	count := 0
	if err != nil {
		if ctx.Err() != nil {
			return KnowledgeGraphContextResult{}, ctx.Err()
		}
		kg.logger.Warn("SearchForContext: FTS5 query failed", "error", err)
	} else {
		for rows.Next() {
			var id string
			var ac sql.NullInt64
			if err := rows.Scan(&id, &ac); err != nil {
				kg.logger.Warn("SearchForContext: scan FTS hit failed", "error", err)
				continue
			}
			ftsScore := float32(0.4) - (float32(count) * 0.05)
			if ftsScore < 0.1 {
				ftsScore = 0.1
			}
			accessBoost := float32(0)
			if ac.Valid && ac.Int64 > 0 {
				accessBoost = float32(ac.Int64) / 100.0
				if accessBoost > 0.1 {
					accessBoost = 0.1
				}
			}
			hits[id] += ftsScore + accessBoost
			count++
		}
		if err := rows.Err(); err != nil {
			if ctx.Err() != nil {
				rows.Close()
				return KnowledgeGraphContextResult{}, ctx.Err()
			}
			kg.logger.Warn("SearchForContext: iterate FTS hits failed", "error", err)
		}
		rows.Close()
	}

	if count == 0 {
		score, likeArgs := lexicalLikeScore(query, "id", "label", "properties")
		likeArgs = append(likeArgs, typeArgs...)
		likeArgs = append(likeArgs, maxNodes)
		likeRows, err := tx.QueryContext(ctx, `SELECT id,access_count FROM (SELECT *, `+score+` AS match_score FROM kg_nodes) n WHERE match_score>0 AND `+typeFilter+` ORDER BY match_score DESC, updated_at DESC, access_count DESC LIMIT ?`, likeArgs...)
		if err != nil {
			if ctx.Err() != nil {
				return KnowledgeGraphContextResult{}, ctx.Err()
			}
			kg.logger.Warn("SearchForContext: LIKE fallback query failed", "error", err)
		} else {
			for likeRows.Next() {
				var id string
				var ac sql.NullInt64
				if err := likeRows.Scan(&id, &ac); err != nil {
					kg.logger.Warn("SearchForContext: scan LIKE hit failed", "error", err)
					continue
				}
				likeScore := float32(0.3) - (float32(count) * 0.05)
				if likeScore < 0.1 {
					likeScore = 0.1
				}
				hits[id] += likeScore
				count++
			}
			if err := likeRows.Err(); err != nil {
				if ctx.Err() != nil {
					likeRows.Close()
					return KnowledgeGraphContextResult{}, ctx.Err()
				}
				kg.logger.Warn("SearchForContext: iterate LIKE hits failed", "error", err)
			}
			likeRows.Close()
		}
	}

	var rankedHits []searchHit
	for id, score := range hits {
		rankedHits = append(rankedHits, searchHit{score: score, id: id})
	}

	sort.Slice(rankedHits, func(i, j int) bool {
		return rankedHits[i].score > rankedHits[j].score
	})

	for i, hit := range rankedHits {
		if i >= maxNodes {
			break
		}
		nodeIDs = append(nodeIDs, hit.id)
	}

	if len(nodeIDs) == 0 {
		if err := ctx.Err(); err != nil {
			return KnowledgeGraphContextResult{}, err
		}
		return KnowledgeGraphContextResult{}, nil
	}

	nodesByID, edgesByNodeID, accessHits, err := kg.loadSearchContextDataContext(ctx, tx, nodeIDs)
	if err != nil {
		if ctx.Err() != nil {
			return KnowledgeGraphContextResult{}, ctx.Err()
		}
		kg.logger.Warn("SearchForContext: load context data failed", "error", err)
		return KnowledgeGraphContextResult{}, nil
	}
	if err := ctx.Err(); err != nil {
		return KnowledgeGraphContextResult{}, err
	}
	if err := tx.Commit(); err != nil {
		if ctx.Err() != nil {
			return KnowledgeGraphContextResult{}, ctx.Err()
		}
		kg.logger.Warn("SearchForContext: commit read transaction failed", "error", err)
		return KnowledgeGraphContextResult{}, nil
	}

	nodes := make([]Node, 0, len(nodeIDs))
	filteredOrder := make([]string, 0, len(nodeIDs))
	nodeScores := make(map[string]float32, len(rankedHits))
	for _, hit := range rankedHits {
		nodeScores[hit.id] = hit.score
	}
	for _, nodeID := range nodeIDs {
		node, ok := nodesByID[nodeID]
		if !ok {
			continue
		}
		if kg.isExcludedNodeType(node.Properties["type"]) {
			continue
		}
		nodes = append(nodes, node)
		filteredOrder = append(filteredOrder, node.ID)
	}
	return KnowledgeGraphContextResult{
		Nodes:         nodes,
		EdgesByNodeID: edgesByNodeID,
		nodeByID:      nodesByID,
		nodeOrder:     filteredOrder,
		nodeScores:    nodeScores,
		accessHits:    accessHits,
	}, nil
}

// searchForContextImportantNodes returns a formatted context string built from
// the most important nodes. It is used as a fallback for wildcard queries.
func (kg *KnowledgeGraph) searchForContextImportantNodes(maxNodes int, maxChars int) string {
	result := kg.searchForContextImportantNodesStructured(maxNodes, maxChars)
	if len(result.Nodes) == 0 {
		return ""
	}
	kg.RecordContextAccess(result)
	return result.FormatContext(maxChars)
}

func (kg *KnowledgeGraph) searchForContextImportantNodesStructured(maxNodes int, maxChars int) KnowledgeGraphContextResult {
	ctx, cancel := context.WithTimeout(context.Background(), knowledgeGraphContextTimeout)
	defer cancel()
	result, _ := kg.searchForContextImportantNodesStructuredContext(ctx, maxNodes, maxChars)
	return result
}

func (kg *KnowledgeGraph) searchForContextImportantNodesStructuredContext(ctx context.Context, maxNodes int, maxChars int) (KnowledgeGraphContextResult, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	if err := ctx.Err(); err != nil {
		return KnowledgeGraphContextResult{}, err
	}
	if maxNodes <= 0 {
		maxNodes = 20
	}
	if maxChars <= 0 {
		maxChars = 2000
	}

	nodes, err := kg.GetImportantNodesContext(ctx, maxNodes, 15)
	if err != nil {
		if ctx.Err() != nil {
			return KnowledgeGraphContextResult{}, ctx.Err()
		}
		return KnowledgeGraphContextResult{}, nil
	}
	if len(nodes) == 0 {
		return KnowledgeGraphContextResult{}, nil
	}

	nodeIDs := make([]string, len(nodes))
	nodeScores := make(map[string]float32, len(nodes))
	for i, n := range nodes {
		nodeIDs[i] = n.ID
		nodeScores[n.ID] = 1
	}

	tx, err := kg.beginReadTxContext(ctx, "SearchForContextImportantNodes")
	if err != nil {
		if ctx.Err() != nil {
			return KnowledgeGraphContextResult{}, ctx.Err()
		}
		return KnowledgeGraphContextResult{}, nil
	}
	defer tx.Rollback()

	nodesByID, edgesByNodeID, accessHits, err := kg.loadSearchContextDataContext(ctx, tx, nodeIDs)
	if err != nil {
		if ctx.Err() != nil {
			return KnowledgeGraphContextResult{}, ctx.Err()
		}
		kg.logger.Warn("SearchForContext: load important nodes context data failed", "error", err)
		return KnowledgeGraphContextResult{}, nil
	}
	if err := ctx.Err(); err != nil {
		return KnowledgeGraphContextResult{}, err
	}
	if err := tx.Commit(); err != nil {
		if ctx.Err() != nil {
			return KnowledgeGraphContextResult{}, ctx.Err()
		}
		kg.logger.Warn("SearchForContext: commit important nodes read transaction failed", "error", err)
		return KnowledgeGraphContextResult{}, nil
	}

	formattedNodes := make([]Node, 0, len(nodes))
	filteredOrder := make([]string, 0, len(nodes))
	for _, n := range nodes {
		node, ok := nodesByID[n.ID]
		if !ok {
			continue
		}
		if kg.isExcludedNodeType(node.Properties["type"]) {
			continue
		}
		formattedNodes = append(formattedNodes, node)
		filteredOrder = append(filteredOrder, node.ID)
	}
	return KnowledgeGraphContextResult{
		Nodes:         formattedNodes,
		EdgesByNodeID: edgesByNodeID,
		nodeByID:      nodesByID,
		nodeOrder:     filteredOrder,
		nodeScores:    nodeScores,
		accessHits:    accessHits,
	}, nil
}

func (kg *KnowledgeGraph) loadSearchContextData(q knowledgeGraphQueryer, nodeIDs []string) (map[string]Node, map[string][]Edge, []knowledgeGraphAccessHit, error) {
	return kg.loadSearchContextDataContext(context.Background(), q, nodeIDs)
}

func (kg *KnowledgeGraph) loadSearchContextDataContext(ctx context.Context, q knowledgeGraphQueryer, nodeIDs []string) (map[string]Node, map[string][]Edge, []knowledgeGraphAccessHit, error) {
	if ctx == nil {
		ctx = context.Background()
	}
	nodesByID := make(map[string]Node, len(nodeIDs))
	edgesByNodeID := make(map[string][]Edge, len(nodeIDs))
	accessHits := make([]knowledgeGraphAccessHit, 0, len(nodeIDs)*6)
	if len(nodeIDs) == 0 {
		return nodesByID, edgesByNodeID, accessHits, nil
	}

	placeholders := make([]string, len(nodeIDs))
	nodeArgs := make([]interface{}, len(nodeIDs))
	nodeIDSet := make(map[string]struct{}, len(nodeIDs))
	for i, nodeID := range nodeIDs {
		placeholders[i] = "?"
		nodeArgs[i] = nodeID
		nodeIDSet[nodeID] = struct{}{}
	}

	nodeRows, err := queryKnowledgeGraphContext(ctx, q,
		fmt.Sprintf("SELECT id, label, properties, protected FROM kg_nodes WHERE id IN (%s)", strings.Join(placeholders, ",")),
		nodeArgs...,
	)
	if err != nil {
		return nodesByID, edgesByNodeID, accessHits, fmt.Errorf("batch node query: %w", err)
	} else {
		defer nodeRows.Close()
		for nodeRows.Next() {
			var node Node
			var propsJSON string
			var protected int
			if err := nodeRows.Scan(&node.ID, &node.Label, &propsJSON, &protected); err != nil {
				return nodesByID, edgesByNodeID, accessHits, fmt.Errorf("scan context node: %w", err)
			}
			node.Properties = decodeKnowledgeGraphNodeProperties(kg.logger, "SearchForContext", node.ID, propsJSON, protected)
			node.Protected = protected != 0
			nodesByID[node.ID] = node
			accessHits = append(accessHits, knowledgeGraphAccessHit{nodeID: node.ID})
		}
		if err := nodeRows.Err(); err != nil {
			return nodesByID, edgesByNodeID, accessHits, fmt.Errorf("iterate context nodes: %w", err)
		}
	}

	edgeArgs := make([]interface{}, 0, len(nodeIDs)*2)
	edgeArgs = append(edgeArgs, nodeArgs...)
	edgeArgs = append(edgeArgs, nodeArgs...)
	edgeRows, err := queryKnowledgeGraphContext(ctx, q,
		fmt.Sprintf(`
			SELECT source, target, relation, properties
			FROM kg_edges
			WHERE `+activeKGEdgePredicate("")+`
			  AND (source IN (%[1]s) OR target IN (%[1]s))
			ORDER BY access_count DESC
		`, strings.Join(placeholders, ",")),
		edgeArgs...,
	)
	if err != nil {
		return nodesByID, edgesByNodeID, accessHits, fmt.Errorf("batch edge query: %w", err)
	}
	defer edgeRows.Close()

	edgeCounts := make(map[string]int, len(nodeIDs))
	missingEndpointIDs := make(map[string]struct{})
	for edgeRows.Next() {
		var edge Edge
		var propsJSON string
		if err := edgeRows.Scan(&edge.Source, &edge.Target, &edge.Relation, &propsJSON); err != nil {
			return nodesByID, edgesByNodeID, accessHits, fmt.Errorf("scan context edge: %w", err)
		}
		if err := json.Unmarshal([]byte(propsJSON), &edge.Properties); err != nil {
			kg.logger.Warn("SearchForContext: corrupt edge properties JSON", "source", edge.Source, "target", edge.Target, "error", err)
		}
		if edge.Properties == nil {
			edge.Properties = make(map[string]string)
		}
		for _, endpoint := range []string{edge.Source, edge.Target} {
			if _, ok := nodesByID[endpoint]; !ok {
				missingEndpointIDs[endpoint] = struct{}{}
			}
		}
		recorded := false
		for _, nodeID := range []string{edge.Source, edge.Target} {
			if _, ok := nodeIDSet[nodeID]; !ok || edgeCounts[nodeID] >= 5 {
				continue
			}
			edgesByNodeID[nodeID] = append(edgesByNodeID[nodeID], edge)
			edgeCounts[nodeID]++
			recorded = true
		}
		if recorded {
			accessHits = append(accessHits, knowledgeGraphAccessHit{
				source: edge.Source, target: edge.Target, relation: edge.Relation,
			})
		}
	}
	if err := edgeRows.Err(); err != nil {
		return nodesByID, edgesByNodeID, accessHits, fmt.Errorf("iterate context edges: %w", err)
	}

	if len(missingEndpointIDs) > 0 {
		missing := make([]string, 0, len(missingEndpointIDs))
		for nodeID := range missingEndpointIDs {
			missing = append(missing, nodeID)
		}
		endpointNodes, err := loadNodesByIDsContext(ctx, q, missing, kg.logger, "SearchForContextEndpoints")
		if err != nil {
			return nodesByID, edgesByNodeID, accessHits, fmt.Errorf("batch edge endpoint node query: %w", err)
		}
		for _, node := range endpointNodes {
			nodesByID[node.ID] = node
		}
	}

	return nodesByID, edgesByNodeID, accessHits, nil
}

func (kg *KnowledgeGraph) GetSubgraph(centerNodeID string, maxDepth int) ([]Node, []Edge) {
	if kg == nil || maxDepth <= 0 || strings.TrimSpace(centerNodeID) == "" {
		return nil, nil
	}
	if maxDepth > 3 {
		maxDepth = 3
	}

	tx, err := kg.beginReadTx("GetSubgraph")
	if err != nil {
		return nil, nil
	}
	defer tx.Rollback()

	centerNodes, err := loadNodesByIDs(tx, []string{centerNodeID}, kg.logger, "GetSubgraph")
	if err != nil || len(centerNodes) == 0 {
		return nil, nil
	}
	center := centerNodes[0]

	visited := make(map[string]bool)
	allNodes := make(map[string]Node)
	allEdges := make(map[string]Edge)
	allNodes[centerNodeID] = center
	visited[centerNodeID] = true

	currentLevel := []string{centerNodeID}
	for depth := 0; depth < maxDepth && len(currentLevel) > 0; depth++ {
		levelNodeIDs := make([]string, 0, len(currentLevel))
		for _, nodeID := range currentLevel {
			if strings.TrimSpace(nodeID) != "" {
				levelNodeIDs = append(levelNodeIDs, nodeID)
			}
		}
		if len(levelNodeIDs) == 0 {
			break
		}

		var neighborIDs []string
		placeholders := make([]string, len(levelNodeIDs))
		batchArgs := make([]interface{}, len(levelNodeIDs)*2)
		for i, nid := range levelNodeIDs {
			placeholders[i] = "?"
			batchArgs[i] = nid
			batchArgs[len(levelNodeIDs)+i] = nid
		}
		batchEdgeQuery := fmt.Sprintf(
			`SELECT source, target, relation, properties FROM kg_edges WHERE `+activeKGEdgePredicate("")+` AND (source IN (%s) OR target IN (%s))`,
			strings.Join(placeholders, ","),
			strings.Join(placeholders, ","),
		)
		batchRows, batchErr := tx.Query(batchEdgeQuery, batchArgs...)
		if batchErr != nil {
			kg.logger.Warn("GetSubgraph: batch edge query failed", "error", batchErr)
		} else {
			for batchRows.Next() {
				var e Edge
				var propsJSON string
				if err := batchRows.Scan(&e.Source, &e.Target, &e.Relation, &propsJSON); err != nil {
					batchRows.Close()
					kg.logger.Warn("GetSubgraph: scan edge failed", "error", err)
					return nil, nil
				}
				if strings.TrimSpace(propsJSON) != "" {
					if err := json.Unmarshal([]byte(propsJSON), &e.Properties); err != nil {
						kg.logger.Warn("GetSubgraph: corrupt edge properties JSON", "source", e.Source, "target", e.Target, "relation", e.Relation, "error", err)
						continue
					}
				}
				if e.Properties == nil {
					e.Properties = make(map[string]string)
				}
				edgeKey := knowledgeGraphEdgeKey(e.Source, e.Target, e.Relation)
				if _, exists := allEdges[edgeKey]; !exists {
					allEdges[edgeKey] = e
				}
				if !visited[e.Source] {
					neighborIDs = append(neighborIDs, e.Source)
				}
				if !visited[e.Target] {
					neighborIDs = append(neighborIDs, e.Target)
				}
			}
			if err := batchRows.Err(); err != nil {
				batchRows.Close()
				kg.logger.Warn("GetSubgraph: iterate edge rows failed", "error", err)
				return nil, nil
			}
			batchRows.Close()
		}

		if len(neighborIDs) == 0 {
			break
		}

		uniqueNeighborIDs := make([]string, 0, len(neighborIDs))
		seen := make(map[string]bool, len(neighborIDs))
		for _, id := range neighborIDs {
			if !seen[id] && !visited[id] {
				seen[id] = true
				visited[id] = true
				uniqueNeighborIDs = append(uniqueNeighborIDs, id)
			}
		}

		batchNodes, batchErr := loadNodesByIDs(tx, uniqueNeighborIDs, kg.logger, "GetSubgraph")
		if batchErr != nil {
			kg.logger.Warn("GetSubgraph: batch node query failed", "error", batchErr)
		} else {
			for _, n := range batchNodes {
				allNodes[n.ID] = n
				visited[n.ID] = true
			}
		}

		nextLevel := make([]string, 0, len(uniqueNeighborIDs))
		for _, id := range uniqueNeighborIDs {
			if visited[id] {
				nextLevel = append(nextLevel, id)
			}
		}
		currentLevel = nextLevel
	}

	if err := tx.Commit(); err != nil && kg.logger != nil {
		kg.logger.Warn("GetSubgraph: commit read transaction failed", "error", err)
	}

	nodes := make([]Node, 0, len(allNodes))
	for _, n := range allNodes {
		nodes = append(nodes, n)
	}
	edgeList := make([]Edge, 0, len(allEdges))
	for _, e := range allEdges {
		edgeList = append(edgeList, e)
	}
	return nodes, edgeList
}

func (kg *KnowledgeGraph) QualityReport(sampleLimit int) (*KnowledgeGraphQualityReport, error) {
	return kg.QualityReportPage(sampleLimit, 0)
}

func (kg *KnowledgeGraph) QualityReportPage(sampleLimit, sampleOffset int) (*KnowledgeGraphQualityReport, error) {
	if sampleOffset < 0 {
		return nil, fmt.Errorf("invalid quality report offset: %d", sampleOffset)
	}
	if sampleLimit <= 0 {
		sampleLimit = 5
	}
	if sampleLimit > 50 {
		sampleLimit = 50
	}

	report := &KnowledgeGraphQualityReport{
		EdgeBySource:          make(map[string]int),
		IsolatedSample:        make([]Node, 0, sampleLimit),
		UntypedSample:         make([]Node, 0, sampleLimit),
		GenericSample:         make([]Node, 0, sampleLimit),
		DuplicateCandidates:   make([]KnowledgeGraphDuplicateCandidate, 0, sampleLimit),
		IDDuplicateCandidates: make([]KnowledgeGraphDuplicateCandidate, 0, sampleLimit),
	}

	tx, err := kg.db.BeginTx(context.Background(), &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return nil, fmt.Errorf("begin quality report transaction: %w", err)
	}
	defer tx.Rollback()

	if err := tx.QueryRow("SELECT COUNT(*) FROM kg_nodes").Scan(&report.Nodes); err != nil {
		return nil, fmt.Errorf("count knowledge graph nodes: %w", err)
	}
	if err := tx.QueryRow("SELECT COUNT(*) FROM kg_edges WHERE " + activeKGEdgePredicate("")).Scan(&report.Edges); err != nil {
		return nil, fmt.Errorf("count knowledge graph edges: %w", err)
	}
	edgeCounts, err := kg.edgeQualityCounts(tx)
	if err != nil {
		return nil, err
	}
	report.PendingEdges = edgeCounts.pending
	report.LowConfidenceEdges = edgeCounts.lowConfidence
	report.CoMentionEdges = edgeCounts.coMention
	report.PendingCoMentionEdges = edgeCounts.pendingCoMention
	report.EdgeBySource = edgeCounts.bySource
	report.SemanticEdges = report.Edges - report.CoMentionEdges
	if err := tx.QueryRow("SELECT COUNT(*) FROM kg_nodes WHERE protected != 0").Scan(&report.ProtectedNodes); err != nil {
		return nil, fmt.Errorf("count protected knowledge graph nodes: %w", err)
	}
	genericNodes, genericSample, err := kg.genericNodeSummary(tx, sampleLimit, sampleOffset)
	if err != nil {
		return nil, err
	}
	report.GenericNodes = genericNodes
	report.GenericSample = genericSample

	if err := tx.QueryRow(`SELECT COUNT(*) FROM kg_nodes n WHERE NOT EXISTS (SELECT 1 FROM kg_edges e WHERE ` + activeKGEdgePredicate("e") + ` AND (e.source = n.id OR e.target = n.id))`).Scan(&report.IsolatedNodes); err != nil {
		return nil, fmt.Errorf("count isolated knowledge graph nodes: %w", err)
	}

	isolatedRows, err := tx.Query(`
		SELECT id, label, properties, protected FROM kg_nodes n 
		WHERE NOT EXISTS (SELECT 1 FROM kg_edges e WHERE `+activeKGEdgePredicate("e")+` AND (e.source = n.id OR e.target = n.id))
		ORDER BY n.id
		LIMIT ? OFFSET ?`, sampleLimit, sampleOffset)
	if err != nil {
		return nil, fmt.Errorf("query isolated knowledge graph sample: %w", err)
	}
	defer isolatedRows.Close()
	for isolatedRows.Next() {
		var n Node
		var propsJSON string
		var protected int
		if err := isolatedRows.Scan(&n.ID, &n.Label, &propsJSON, &protected); err != nil {
			return nil, fmt.Errorf("scan isolated knowledge graph sample: %w", err)
		}
		n.Properties = decodeKnowledgeGraphNodeProperties(kg.logger, "QualityReport", n.ID, propsJSON, protected)
		n.Protected = protected != 0
		report.IsolatedSample = append(report.IsolatedSample, n)
	}
	if err := isolatedRows.Err(); err != nil {
		return nil, fmt.Errorf("iterate isolated knowledge graph sample: %w", err)
	}

	if err := tx.QueryRow(`
		SELECT COUNT(*) FROM kg_nodes n 
		WHERE json_extract(properties, '$.type') IS NULL OR json_extract(properties, '$.type') = ''
	`).Scan(&report.UntypedNodes); err != nil {
		return nil, fmt.Errorf("count untyped knowledge graph nodes: %w", err)
	}

	untypedRows, err := tx.Query(`
		SELECT id, label, properties, protected FROM kg_nodes n 
		WHERE json_extract(properties, '$.type') IS NULL OR json_extract(properties, '$.type') = ''
		ORDER BY n.id
		LIMIT ? OFFSET ?`, sampleLimit, sampleOffset)
	if err != nil {
		return nil, fmt.Errorf("query untyped knowledge graph sample: %w", err)
	}
	defer untypedRows.Close()
	for untypedRows.Next() {
		var n Node
		var propsJSON string
		var protected int
		if err := untypedRows.Scan(&n.ID, &n.Label, &propsJSON, &protected); err != nil {
			return nil, fmt.Errorf("scan untyped knowledge graph sample: %w", err)
		}
		n.Properties = decodeKnowledgeGraphNodeProperties(kg.logger, "QualityReport", n.ID, propsJSON, protected)
		n.Protected = protected != 0
		report.UntypedSample = append(report.UntypedSample, n)
	}
	if err := untypedRows.Err(); err != nil {
		return nil, fmt.Errorf("iterate untyped knowledge graph sample: %w", err)
	}

	dupGroupRows, err := tx.Query(`
		SELECT LOWER(TRIM(label)), COUNT(*) 
		FROM kg_nodes 
		WHERE label != ''
		GROUP BY LOWER(TRIM(label)) 
		HAVING COUNT(*) > 1
		ORDER BY LOWER(TRIM(label))
	`)
	if err != nil {
		return nil, fmt.Errorf("query duplicate knowledge graph groups: %w", err)
	}
	defer dupGroupRows.Close()
	var labels []string
	for dupGroupRows.Next() {
		var label string
		var count int
		if err := dupGroupRows.Scan(&label, &count); err != nil {
			return nil, fmt.Errorf("scan duplicate knowledge graph group: %w", err)
		}
		report.DuplicateGroups++
		report.DuplicateNodes += count
		if report.DuplicateGroups > sampleOffset && len(labels) < sampleLimit {
			labels = append(labels, label)
		}
	}
	if err := dupGroupRows.Err(); err != nil {
		return nil, fmt.Errorf("iterate duplicate knowledge graph groups: %w", err)
	}

	if len(labels) > 0 {
		labelPlaceholders := knowledgeGraphSQLInPlaceholders(len(labels))
		labelArgs := make([]interface{}, len(labels))
		for i, l := range labels {
			labelArgs[i] = l
		}
		nodesRows, err := tx.Query(fmt.Sprintf(`
			SELECT id, label, properties, protected, access_count, LOWER(TRIM(label))
			FROM kg_nodes
			WHERE label != '' AND LOWER(TRIM(label)) IN (%s)
			ORDER BY LOWER(TRIM(label)), id
		`, labelPlaceholders), labelArgs...)
		if err != nil {
			return nil, fmt.Errorf("query duplicate knowledge graph node batch: %w", err)
		}
		candByLabel := make(map[string]*KnowledgeGraphDuplicateCandidate, len(labels))
		for _, l := range labels {
			candByLabel[l] = &KnowledgeGraphDuplicateCandidate{
				Label:           l,
				NormalizedLabel: kgquery.NormalizeDuplicateLabel(l),
			}
		}
		targetInfoByLabel := make(map[string][]knowledgeGraphDuplicateTargetInfo, len(labels))
		for nodesRows.Next() {
			var n Node
			var propsJSON string
			var protected int
			var normLabel string
			if err := nodesRows.Scan(&n.ID, &n.Label, &propsJSON, &protected, &n.AccessCount, &normLabel); err != nil {
				nodesRows.Close()
				return nil, fmt.Errorf("scan duplicate knowledge graph node batch: %w", err)
			}
			cand, ok := candByLabel[normLabel]
			if !ok {
				continue
			}
			n.Properties = decodeKnowledgeGraphNodeProperties(kg.logger, "QualityReportDuplicate", n.ID, propsJSON, protected)
			n.Protected = protected != 0
			cand.IDs = append(cand.IDs, n.ID)
			cand.Count++
			targetInfoByLabel[normLabel] = append(targetInfoByLabel[normLabel], knowledgeGraphDuplicateTargetInfo{
				ID:          n.ID,
				Label:       n.Label,
				Properties:  n.Properties,
				Protected:   n.Protected,
				AccessCount: n.AccessCount,
			})
		}
		if err := nodesRows.Err(); err != nil {
			nodesRows.Close()
			return nil, fmt.Errorf("iterate duplicate knowledge graph node batch: %w", err)
		}
		nodesRows.Close()
		for _, l := range labels {
			if cand := candByLabel[l]; cand != nil && cand.Count > 0 {
				cand.RecommendedTargetID = recommendKnowledgeGraphDuplicateTarget(targetInfoByLabel[l])
				cand.ConflictingProperties = conflictingKnowledgeGraphProperties(targetInfoByLabel[l])
				report.DuplicateCandidates = append(report.DuplicateCandidates, *cand)
			}
		}
	}

	idDuplicateGroups, idDuplicateNodes, idDuplicateCandidates, err := knowledgeGraphIDDuplicateSummary(kg.logger, tx, sampleLimit, sampleOffset)
	if err != nil {
		return nil, err
	}
	report.IDDuplicateGroups = idDuplicateGroups
	report.IDDuplicateNodes = idDuplicateNodes
	report.IDDuplicateCandidates = idDuplicateCandidates

	return report, nil
}

func (kg *KnowledgeGraph) OptimizeGraph(threshold int) (int, error) {
	if err := kg.FlushAccessHits(); err != nil {
		return 0, fmt.Errorf("flush access hits before graph optimization: %w", err)
	}

	tx, err := kg.db.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	rows, err := tx.Query(`
		SELECT n.id, n.access_count, COALESCE(n.source_type, ''),
			(SELECT COUNT(*) FROM kg_edges e WHERE ` + activeKGEdgePredicate("e") + ` AND (e.source = n.id OR e.target = n.id)) as degree
		FROM kg_nodes n
		WHERE n.protected = 0
	`)
	if err != nil {
		return 0, fmt.Errorf("query for optimization: %w", err)
	}

	var toRemove []string
	for rows.Next() {
		var id, source string
		var accessCount, degree int
		if err := rows.Scan(&id, &accessCount, &source, &degree); err != nil {
			rows.Close()
			return 0, fmt.Errorf("scan optimization node: %w", err)
		} else {
			if kg.isKnowledgeGraphOptimizeProtected(id, source) {
				continue
			}
			priority := degree*2 + accessCount
			if priority < threshold {
				toRemove = append(toRemove, id)
			}
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return 0, fmt.Errorf("iterate optimization nodes: %w", err)
	}
	if err := rows.Close(); err != nil {
		return 0, fmt.Errorf("close optimization rows: %w", err)
	}

	if len(toRemove) == 0 {
		return 0, nil
	}

	var removedEdges []semanticEdgeIdentity
	var nodesDeleted int
	for start := 0; start < len(toRemove); start += defaultInClauseChunkSize {
		end := min(start+defaultInClauseChunkSize, len(toRemove))
		chunk := toRemove[start:end]
		placeholders := knowledgeGraphSQLInPlaceholders(len(chunk))
		args := make([]interface{}, 0, len(chunk)*2)
		for _, id := range chunk {
			args = append(args, id)
		}
		args = append(args, args...)
		edges, err := kg.collectSemanticEdgeIdentities(tx,
			fmt.Sprintf("SELECT source, target, relation FROM kg_edges WHERE source IN (%s) OR target IN (%s)", placeholders, placeholders), args...)
		if err != nil {
			return 0, err
		}
		removedEdges = append(removedEdges, edges...)
		for _, id := range chunk {
			if err := cleanupKGClaimsForDeletedNodeTx(tx, id); err != nil {
				return 0, fmt.Errorf("cleanup optimized node provenance %s: %w", id, err)
			}
		}
		res, err := tx.Exec(fmt.Sprintf("DELETE FROM kg_nodes WHERE id IN (%s)", placeholders), args[:len(chunk)]...)
		if err != nil {
			return 0, fmt.Errorf("batch delete optimized nodes: %w", err)
		}
		count, err := res.RowsAffected()
		if err != nil {
			return 0, fmt.Errorf("count optimized node deletes: %w", err)
		}
		nodesDeleted += int(count)
	}
	if err := cleanupKGClaimsAndOrphanEvidenceTx(tx); err != nil {
		return 0, fmt.Errorf("cleanup orphan KG evidence after optimization: %w", err)
	}
	if !kg.accessCountReliable() {
		return 0, fmt.Errorf("access counts became unreliable during graph optimization")
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	kg.removeSemanticIndexesForDeletedGraphData(toRemove, removedEdges)
	return nodesDeleted, nil
}

type knowledgeGraphEdgeQualityCounts struct {
	pending          int
	lowConfidence    int
	coMention        int
	pendingCoMention int
	bySource         map[string]int
}

func (kg *KnowledgeGraph) edgeQualityCounts(tx *sql.Tx) (knowledgeGraphEdgeQualityCounts, error) {
	counts := knowledgeGraphEdgeQualityCounts{bySource: make(map[string]int)}
	if err := tx.QueryRow(`
		SELECT COUNT(*) FROM kg_edges
		WHERE ` + activeKGEdgePredicate("") + `
		  AND json_extract(properties, '$.source') = 'pending'
	`).Scan(&counts.pending); err != nil {
		return counts, fmt.Errorf("count pending knowledge graph edges: %w", err)
	}
	if err := tx.QueryRow(`
		SELECT COUNT(*) FROM kg_edges
		WHERE ` + activeKGEdgePredicate("") + `
		  AND relation = 'co_mentioned_with'
	`).Scan(&counts.coMention); err != nil {
		return counts, fmt.Errorf("count co-mentioned knowledge graph edges: %w", err)
	}
	if err := tx.QueryRow(`
		SELECT COUNT(*) FROM kg_edges
		WHERE ` + activeKGEdgePredicate("") + `
		  AND relation = 'co_mentioned_with'
		  AND json_extract(properties, '$.source') = 'pending'
	`).Scan(&counts.pendingCoMention); err != nil {
		return counts, fmt.Errorf("count pending co-mentioned knowledge graph edges: %w", err)
	}
	policy := kg.qualityPolicy()
	if err := tx.QueryRow(`
		SELECT COUNT(*) FROM kg_edges
		WHERE `+activeKGEdgePredicate("")+`
		  AND relation = 'co_mentioned_with'
		  AND (
			COALESCE(json_extract(properties, '$.source'), '') IN ('', 'pending')
			OR CAST(COALESCE(NULLIF(json_extract(properties, '$.weight'), ''), '0') AS INTEGER) < ?
		  )
	`, policy.LowConfidenceCoMentionMinWeight).Scan(&counts.lowConfidence); err != nil {
		return counts, fmt.Errorf("count low-confidence knowledge graph edges: %w", err)
	}

	sourceRows, err := tx.Query(`
		SELECT COALESCE(NULLIF(json_extract(properties, '$.source'), ''), 'unknown') AS s, COUNT(*)
		FROM kg_edges WHERE ` + activeKGEdgePredicate("") + ` GROUP BY s ORDER BY COUNT(*) DESC
	`)
	if err != nil {
		return counts, fmt.Errorf("query knowledge graph edge source counts: %w", err)
	}
	defer sourceRows.Close()
	for sourceRows.Next() {
		var source string
		var count int
		if err := sourceRows.Scan(&source, &count); err != nil {
			return counts, fmt.Errorf("scan knowledge graph edge source count: %w", err)
		}
		counts.bySource[source] = count
	}
	if err := sourceRows.Err(); err != nil {
		return counts, fmt.Errorf("iterate knowledge graph edge source counts: %w", err)
	}
	return counts, nil
}

func (kg *KnowledgeGraph) genericNodeSummary(tx *sql.Tx, sampleLimit, sampleOffset int) (int, []Node, error) {
	sample := make([]Node, 0, max(sampleLimit, 0))
	rows, err := tx.Query(`
		SELECT id, label, properties, protected FROM kg_nodes
		ORDER BY id
	`)
	if err != nil {
		return 0, nil, fmt.Errorf("query generic knowledge graph nodes: %w", err)
	}
	defer rows.Close()

	var count int
	for rows.Next() {
		var n Node
		var propsJSON string
		var protected int
		if err := rows.Scan(&n.ID, &n.Label, &propsJSON, &protected); err != nil {
			return 0, nil, fmt.Errorf("scan generic knowledge graph node: %w", err)
		}
		if !kgquality.IsGenericEntity(n.ID) && !kgquality.IsGenericEntity(n.Label) {
			continue
		}
		count++
		if count > sampleOffset && len(sample) < sampleLimit {
			n.Properties = decodeKnowledgeGraphNodeProperties(kg.logger, "GenericNodeSummary", n.ID, propsJSON, protected)
			n.Protected = protected != 0
			sample = append(sample, n)
		}
	}
	if err := rows.Err(); err != nil {
		return 0, nil, fmt.Errorf("iterate generic knowledge graph nodes: %w", err)
	}
	return count, sample, nil
}

func (kg *KnowledgeGraph) CleanupStaleGraph(thresholdDays int) (int, int, error) {
	if thresholdDays <= 0 {
		return 0, 0, fmt.Errorf("invalid thresholdDays: %d", thresholdDays)
	}

	return kg.CleanupStaleGraphWithOptions(KnowledgeGraphCleanupOptions{
		PendingCoMentionDays: thresholdDays,
		StaleNodeDays:        thresholdDays,
	})
}

func (kg *KnowledgeGraph) CleanupStaleGraphWithOptions(options KnowledgeGraphCleanupOptions) (int, int, error) {
	options = kg.normalizeCleanupOptions(options)
	policy := kg.qualityPolicy()

	if err := kg.FlushAccessHits(); err != nil {
		return 0, 0, fmt.Errorf("flush access hits before graph cleanup: %w", err)
	}

	tx, err := kg.db.Begin()
	if err != nil {
		return 0, 0, fmt.Errorf("begin cleanup graph: %w", err)
	}
	defer tx.Rollback()

	staleEdges, err := kg.collectSemanticEdgeIdentities(tx, `
		SELECT e.source, e.target, e.relation FROM kg_edges e
		LEFT JOIN kg_nodes ns ON ns.id = e.source
		LEFT JOIN kg_nodes nt ON nt.id = e.target
		WHERE `+activeKGEdgePredicate("e")+`
		  AND e.relation = 'co_mentioned_with'
		  AND COALESCE(NULLIF(TRIM(json_extract(e.properties, '$.source')), ''), 'pending') = 'pending'
		  AND CAST(COALESCE(NULLIF(json_extract(e.properties, '$.weight'), ''), '0') AS INTEGER) < ?
		  AND COALESCE(ns.protected, 0) = 0
		  AND COALESCE(nt.protected, 0) = 0
		  AND e.updated_at <= datetime('now', '-' || ? || ' days')
	`, policy.LowConfidenceCoMentionMinWeight, options.PendingCoMentionDays)
	if err != nil {
		return 0, 0, err
	}

	if err := cleanupKGClaimsForDeletedSemanticEdgesTx(tx, staleEdges); err != nil {
		return 0, 0, fmt.Errorf("cleanup stale pending edge provenance: %w", err)
	}
	edgeRes, err := tx.Exec(`
		DELETE FROM kg_edges
		WHERE rowid IN (
			SELECT e.rowid FROM kg_edges e
			LEFT JOIN kg_nodes ns ON ns.id = e.source
			LEFT JOIN kg_nodes nt ON nt.id = e.target
			WHERE `+activeKGEdgePredicate("e")+`
			  AND e.relation = 'co_mentioned_with'
			  AND COALESCE(NULLIF(TRIM(json_extract(e.properties, '$.source')), ''), 'pending') = 'pending'
			  AND CAST(COALESCE(NULLIF(json_extract(e.properties, '$.weight'), ''), '0') AS INTEGER) < ?
			  AND COALESCE(ns.protected, 0) = 0
			  AND COALESCE(nt.protected, 0) = 0
			  AND e.updated_at <= datetime('now', '-' || ? || ' days')
		)
	`, policy.LowConfidenceCoMentionMinWeight, options.PendingCoMentionDays)
	if err != nil {
		return 0, 0, fmt.Errorf("delete stale pending edges: %w", err)
	}
	edgesDeleted, _ := edgeRes.RowsAffected()

	var toRemove []string

	placeholderGrace := options.PlaceholderDays

	placeholderRows, err := tx.Query(`
		SELECT id FROM kg_nodes n
		WHERE json_extract(n.properties, '$.source') = ?
		  AND LOWER(TRIM(n.label)) = 'unknown'
		  AND n.protected = 0
		  AND n.updated_at <= datetime('now', '-' || ? || ' days')
		  AND NOT EXISTS (
			SELECT 1 FROM kg_edges e WHERE `+activeKGEdgePredicate("e")+` AND (e.source = n.id OR e.target = n.id)
		  )
	`, knowledgeGraphPlaceholderSource, placeholderGrace)
	if err != nil {
		return 0, 0, fmt.Errorf("query stale placeholder nodes: %w", err)
	}
	for placeholderRows.Next() {
		var id string
		if err := placeholderRows.Scan(&id); err != nil {
			placeholderRows.Close()
			return 0, 0, fmt.Errorf("scan stale placeholder: %w", err)
		} else {
			toRemove = append(toRemove, id)
		}
	}
	if err := placeholderRows.Err(); err != nil {
		placeholderRows.Close()
		return 0, 0, fmt.Errorf("iterate stale placeholders: %w", err)
	}
	if err := placeholderRows.Close(); err != nil {
		return 0, 0, fmt.Errorf("close stale placeholder rows: %w", err)
	}

	if kg.accessCountReliable() {
		rows, err := tx.Query(`
			SELECT id, COALESCE(source_type, '') FROM kg_nodes
			WHERE access_count = 0
			  AND protected = 0
			  AND updated_at <= datetime('now', '-' || ? || ' days')
		`, options.StaleNodeDays)
		if err != nil {
			return 0, 0, fmt.Errorf("query unaccessed nodes: %w", err)
		}

		for rows.Next() {
			var id, source string
			if err := rows.Scan(&id, &source); err != nil {
				rows.Close()
				return 0, 0, fmt.Errorf("scan stale node: %w", err)
			} else {
				if kg.isKnowledgeGraphOptimizeProtected(id, source) {
					continue
				}
				toRemove = append(toRemove, id)
			}
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return 0, 0, fmt.Errorf("iterate stale nodes: %w", err)
		}
		if err := rows.Close(); err != nil {
			return 0, 0, fmt.Errorf("close stale node rows: %w", err)
		}
	} else if kg.logger != nil {
		kg.logger.Warn("CleanupStaleGraph: skipping access_count stale removal because access hits were dropped",
			"dropped_hits", kg.DroppedAccessHits())
	}

	seenRemove := make(map[string]struct{}, len(toRemove))
	uniqueRemove := make([]string, 0, len(toRemove))
	for _, id := range toRemove {
		if _, ok := seenRemove[id]; ok {
			continue
		}
		seenRemove[id] = struct{}{}
		uniqueRemove = append(uniqueRemove, id)
	}
	toRemove = uniqueRemove

	removedEdges := append([]semanticEdgeIdentity(nil), staleEdges...)
	for _, id := range toRemove {
		edges, err := kg.collectSemanticEdgeIdentities(tx, "SELECT source, target, relation FROM kg_edges WHERE (source = ? OR target = ?)", id, id)
		if err != nil {
			return 0, 0, err
		}
		removedEdges = append(removedEdges, edges...)
		if err := cleanupKGClaimsForDeletedNodeTx(tx, id); err != nil {
			return 0, 0, fmt.Errorf("cleanup stale node provenance %s: %w", id, err)
		}
		if _, execErr := tx.Exec("DELETE FROM kg_edges WHERE source = ? OR target = ?", id, id); execErr != nil {
			return 0, 0, fmt.Errorf("delete stale edges for node %s: %w", id, execErr)
		}
		if _, execErr := tx.Exec("DELETE FROM kg_nodes WHERE id = ?", id); execErr != nil {
			return 0, 0, fmt.Errorf("delete stale node %s: %w", id, execErr)
		}
	}
	if len(staleEdges) > 0 || len(toRemove) > 0 {
		if err := cleanupKGClaimsAndOrphanEvidenceTx(tx); err != nil {
			return 0, 0, fmt.Errorf("cleanup orphan KG evidence after stale graph cleanup: %w", err)
		}
	}

	if !kg.accessCountReliable() {
		return 0, 0, fmt.Errorf("access counts became unreliable during graph cleanup")
	}
	if err := tx.Commit(); err != nil {
		return 0, 0, fmt.Errorf("commit cleanup graph: %w", err)
	}

	kg.removeSemanticIndexesForDeletedGraphData(toRemove, removedEdges)
	return int(edgesDeleted), len(toRemove), nil
}

func (kg *KnowledgeGraph) normalizeCleanupOptions(options KnowledgeGraphCleanupOptions) KnowledgeGraphCleanupOptions {
	policy := kg.qualityPolicy()
	if options.PendingCoMentionDays <= 0 {
		options.PendingCoMentionDays = policy.PendingCoMentionTTLDays
	}
	if options.StaleNodeDays <= 0 {
		options.StaleNodeDays = 30
	}
	if options.PlaceholderDays <= 0 {
		options.PlaceholderDays = knowledgeGraphPlaceholderGraceDays
	}
	return options
}

func (kg *KnowledgeGraph) collectSemanticEdgeIdentities(tx *sql.Tx, query string, args ...interface{}) ([]semanticEdgeIdentity, error) {
	rows, err := tx.Query(query, args...)
	if err != nil {
		return nil, fmt.Errorf("collect semantic edge identities: %w", err)
	}
	defer rows.Close()

	var edges []semanticEdgeIdentity
	for rows.Next() {
		var edge semanticEdgeIdentity
		if err := rows.Scan(&edge.source, &edge.target, &edge.relation); err != nil {
			return nil, fmt.Errorf("scan semantic edge identity: %w", err)
		}
		edges = append(edges, edge)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate semantic edge identities: %w", err)
	}
	if err := rows.Close(); err != nil {
		return nil, fmt.Errorf("close semantic edge identities: %w", err)
	}
	return edges, nil
}

func (kg *KnowledgeGraph) removeSemanticIndexesForDeletedGraphData(nodeIDs []string, edges []semanticEdgeIdentity) {
	if kg.semanticIndex() == nil {
		return
	}
	seenEdges := make(map[semanticEdgeIdentity]struct{}, len(edges))
	for _, edge := range edges {
		if _, ok := seenEdges[edge]; ok {
			continue
		}
		seenEdges[edge] = struct{}{}
		if err := kg.removeSemanticEdgeIndex(edge.source, edge.target, edge.relation); err != nil && kg.logger != nil {
			kg.logger.Warn("KnowledgeGraph: failed to remove stale semantic edge index", "source", edge.source, "target", edge.target, "relation", edge.relation, "error", err)
		}
	}
	seenNodes := make(map[string]struct{}, len(nodeIDs))
	for _, nodeID := range nodeIDs {
		if _, ok := seenNodes[nodeID]; ok {
			continue
		}
		seenNodes[nodeID] = struct{}{}
		if err := kg.removeSemanticNodeIndex(nodeID); err != nil && kg.logger != nil {
			kg.logger.Warn("KnowledgeGraph: failed to remove stale semantic node index", "id", nodeID, "error", err)
		}
	}
}

func (kg *KnowledgeGraph) GetStats() (*KnowledgeGraphStats, error) {
	stats := &KnowledgeGraphStats{
		ByType:       make(map[string]int),
		BySource:     make(map[string]int),
		EdgeBySource: make(map[string]int),
	}

	tx, err := kg.beginReadTx("GetStats")
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	if err := tx.QueryRow("SELECT COUNT(*) FROM kg_nodes").Scan(&stats.TotalNodes); err != nil {
		return nil, fmt.Errorf("count knowledge graph nodes: %w", err)
	}
	if err := tx.QueryRow("SELECT COUNT(*) FROM kg_edges WHERE " + activeKGEdgePredicate("")).Scan(&stats.TotalEdges); err != nil {
		return nil, fmt.Errorf("count knowledge graph edges: %w", err)
	}
	if err := tx.QueryRow("SELECT COUNT(*) FROM kg_edges WHERE " + activeKGEdgePredicate("") + " AND relation = 'co_mentioned_with'").Scan(&stats.CoMentionEdges); err != nil {
		return nil, fmt.Errorf("count co-mention edges: %w", err)
	}
	stats.MeaningfulEdges = stats.TotalEdges - stats.CoMentionEdges
	edgeCounts, err := kg.edgeQualityCounts(tx)
	if err != nil {
		return nil, err
	}
	stats.PendingEdges = edgeCounts.pending
	stats.LowConfidenceEdges = edgeCounts.lowConfidence
	stats.PendingCoMentionEdges = edgeCounts.pendingCoMention
	stats.EdgeBySource = edgeCounts.bySource
	genericNodes, _, err := kg.genericNodeSummary(tx, 0, 0)
	if err != nil {
		return nil, err
	}
	stats.GenericNodes = genericNodes

	typeRows, err := tx.Query(`
		SELECT COALESCE(NULLIF(json_extract(properties, '$.type'), ''), 'untyped') AS t, COUNT(*)
		FROM kg_nodes GROUP BY t ORDER BY COUNT(*) DESC
	`)
	if err != nil {
		return nil, fmt.Errorf("query knowledge graph node types: %w", err)
	}
	for typeRows.Next() {
		var t string
		var c int
		if err := typeRows.Scan(&t, &c); err != nil {
			typeRows.Close()
			return nil, fmt.Errorf("scan knowledge graph node type count: %w", err)
		}
		stats.ByType[t] = c
	}
	if err := typeRows.Err(); err != nil {
		typeRows.Close()
		return nil, fmt.Errorf("iterate knowledge graph node type counts: %w", err)
	}
	if err := typeRows.Close(); err != nil {
		return nil, fmt.Errorf("close knowledge graph node type counts: %w", err)
	}

	sourceRows, err := tx.Query(`
		SELECT COALESCE(NULLIF(json_extract(properties, '$.source'), ''), 'unknown') AS s, COUNT(*)
		FROM kg_nodes GROUP BY s ORDER BY COUNT(*) DESC
	`)
	if err != nil {
		return nil, fmt.Errorf("query knowledge graph node sources: %w", err)
	}
	for sourceRows.Next() {
		var s string
		var c int
		if err := sourceRows.Scan(&s, &c); err != nil {
			sourceRows.Close()
			return nil, fmt.Errorf("scan knowledge graph node source count: %w", err)
		}
		stats.BySource[s] = c
	}
	if err := sourceRows.Err(); err != nil {
		sourceRows.Close()
		return nil, fmt.Errorf("iterate knowledge graph node source counts: %w", err)
	}
	if err := sourceRows.Close(); err != nil {
		return nil, fmt.Errorf("close knowledge graph node source counts: %w", err)
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit knowledge graph stats transaction: %w", err)
	}
	return stats, nil
}

// CountNodesAndActiveEdges returns the node count and the active edge count,
// the two totals of GetStats, without its per-type, per-source and quality
// passes. The dashboard summary reads it on every request.
func (kg *KnowledgeGraph) CountNodesAndActiveEdges() (nodes, edges int, err error) {
	tx, err := kg.beginReadTx("CountNodesAndActiveEdges")
	if err != nil {
		return 0, 0, err
	}
	defer tx.Rollback()

	if err := tx.QueryRow("SELECT COUNT(*) FROM kg_nodes").Scan(&nodes); err != nil {
		return 0, 0, fmt.Errorf("count knowledge graph nodes: %w", err)
	}
	if err := tx.QueryRow("SELECT COUNT(*) FROM kg_edges WHERE " + activeKGEdgePredicate("")).Scan(&edges); err != nil {
		return 0, 0, fmt.Errorf("count knowledge graph edges: %w", err)
	}
	return nodes, edges, nil
}
