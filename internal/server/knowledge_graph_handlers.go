package server

import (
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"aurago/internal/memory"
)

func handleKnowledgeGraphNodes(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.KG == nil {
			writeJSON(w, []interface{}{})
			return
		}

		limit := parseKnowledgeGraphLimit(r, 200)
		nodes, err := s.KG.GetAllNodes(limit)
		if err != nil {
			http.Error(w, "Failed to load knowledge graph nodes", http.StatusInternalServerError)
			return
		}
		writeJSON(w, nodes)
	}
}

func handleKnowledgeGraphImportant(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.KG == nil {
			writeJSON(w, []interface{}{})
			return
		}

		limit := parseKnowledgeGraphLimit(r, 30)
		minScore := 15
		if raw := strings.TrimSpace(r.URL.Query().Get("min_score")); raw != "" {
			if parsed, err := strconv.Atoi(raw); err == nil {
				minScore = parsed
			}
		}

		nodes, err := s.KG.GetImportantNodes(limit, minScore)
		if err != nil {
			http.Error(w, "Failed to load important knowledge graph nodes", http.StatusInternalServerError)
			return
		}
		writeJSON(w, nodes)
	}
}

func handleKnowledgeGraphStats(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.KG == nil {
			writeJSON(w, map[string]interface{}{
				"total_nodes": 0, "total_edges": 0,
				"meaningful_edges": 0, "co_mention_edges": 0,
				"by_type": map[string]int{}, "by_source": map[string]int{},
			})
			return
		}

		stats, err := s.KG.GetStats()
		if err != nil {
			http.Error(w, "Failed to load knowledge graph stats", http.StatusInternalServerError)
			return
		}
		writeJSON(w, stats)
	}
}

func handleKnowledgeGraphEdges(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.KG == nil {
			writeJSON(w, []interface{}{})
			return
		}

		limit := parseKnowledgeGraphLimit(r, 200)
		edges, err := s.KG.GetAllEdges(limit)
		if err != nil {
			http.Error(w, "Failed to load knowledge graph edges", http.StatusInternalServerError)
			return
		}
		writeJSON(w, edges)
	}
}

func handleKnowledgeGraphSearch(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.KG == nil {
			writeJSON(w, map[string]interface{}{"query": "", "nodes": []interface{}{}, "edges": []interface{}{}})
			return
		}

		query := strings.TrimSpace(r.URL.Query().Get("q"))
		if query == "" {
			writeJSON(w, map[string]interface{}{"query": "", "nodes": []interface{}{}, "edges": []interface{}{}})
			return
		}

		result, searchErr := s.KG.SearchResultWithOptions(query, memory.KnowledgeGraphQueryOptions{IncludeLowConfidence: parseKnowledgeGraphBool(r, "include_low_confidence")})
		if searchErr != nil && s.Logger != nil {
			s.Logger.Warn("Knowledge graph search failed", "error", searchErr)
		}
		if searchErr != nil && result.Empty() {
			jsonError(w, "Knowledge graph search is unavailable", http.StatusServiceUnavailable)
			return
		}
		nodes := result.Nodes
		if nodes == nil {
			nodes = []memory.Node{}
		}
		edges := result.Edges
		if edges == nil {
			edges = []memory.Edge{}
		}
		payload := map[string]interface{}{"query": query, "nodes": nodes, "edges": edges}
		if searchErr != nil {
			payload["incomplete"] = true
			payload["error"] = "Knowledge graph search was incomplete"
		}
		writeJSON(w, payload)
	}
}

func handleKnowledgeGraphHealth(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.KG == nil {
			jsonError(w, "Knowledge graph is unavailable", http.StatusServiceUnavailable)
			return
		}

		report, err := s.KG.HealthReport()
		if err != nil {
			http.Error(w, "Failed to build knowledge graph health report", http.StatusInternalServerError)
			return
		}
		writeJSON(w, report)
	}
}

func handleKnowledgeGraphQuality(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		offset, err := parseKnowledgeGraphOffset(r)
		if err != nil {
			http.Error(w, "Invalid offset", http.StatusBadRequest)
			return
		}
		if s.KG == nil {
			writeJSON(w, &memory.KnowledgeGraphQualityReport{
				IsolatedSample:        []memory.Node{},
				UntypedSample:         []memory.Node{},
				GenericSample:         []memory.Node{},
				EdgeBySource:          map[string]int{},
				DuplicateCandidates:   []memory.KnowledgeGraphDuplicateCandidate{},
				IDDuplicateCandidates: []memory.KnowledgeGraphDuplicateCandidate{},
			})
			return
		}

		report, err := s.KG.QualityReportPage(parseKnowledgeGraphLimit(r, 5), offset)
		if err != nil {
			http.Error(w, "Failed to build knowledge graph quality report", http.StatusInternalServerError)
			return
		}
		writeJSON(w, report)
	}
}

func handleKnowledgeGraphNodeDetail(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			if s.KG == nil {
				writeJSON(w, map[string]interface{}{"node": nil, "neighbors": []interface{}{}, "edges": []interface{}{}})
				return
			}

			nodeID := strings.TrimSpace(r.URL.Query().Get("id"))
			if nodeID == "" {
				http.Error(w, "Missing node id", http.StatusBadRequest)
				return
			}

			node, err := s.KG.GetNode(nodeID)
			if err != nil {
				http.Error(w, "Failed to load knowledge graph node", http.StatusInternalServerError)
				return
			}
			if node == nil {
				http.Error(w, "Knowledge graph node not found", http.StatusNotFound)
				return
			}

			limit := parseKnowledgeGraphLimit(r, 25)
			neighbors, edges := s.KG.GetNeighborsWithOptions(nodeID, limit, memory.KnowledgeGraphQueryOptions{IncludeLowConfidence: parseKnowledgeGraphBool(r, "include_low_confidence")})
			writeJSON(w, map[string]interface{}{
				"node":      node,
				"neighbors": neighbors,
				"edges":     edges,
			})

		case http.MethodPut:
			if s.KG == nil {
				jsonError(w, "Knowledge graph is unavailable", http.StatusServiceUnavailable)
				return
			}

			var req struct {
				ID         string            `json:"id"`
				Label      string            `json:"label"`
				Properties map[string]string `json:"properties"`
			}
			if err := decodeJSONRequest(w, r, &req, s); err != nil || strings.TrimSpace(req.ID) == "" {
				jsonError(w, "id is required", jsonDecodeStatus(err))
				return
			}

			node, err := s.KG.UpdateNode(req.ID, req.Label, req.Properties)
			if err != nil {
				jsonError(w, "Failed to update knowledge graph node", http.StatusInternalServerError)
				return
			}
			if node == nil {
				jsonError(w, "Knowledge graph node not found", http.StatusNotFound)
				return
			}

			writeJSON(w, map[string]interface{}{"status": "ok", "node": node})

		case http.MethodDelete:
			if s.KG == nil {
				jsonError(w, "Knowledge graph is unavailable", http.StatusServiceUnavailable)
				return
			}

			nodeID := strings.TrimSpace(r.URL.Query().Get("id"))
			if nodeID == "" {
				jsonError(w, "Missing node id", http.StatusBadRequest)
				return
			}

			if err := s.KG.DeleteNode(nodeID); err != nil {
				if errors.Is(err, memory.ErrKnowledgeGraphProtectedNode) {
					jsonError(w, "Protected nodes cannot be deleted", http.StatusConflict)
					return
				}
				jsonError(w, "Failed to delete knowledge graph node", http.StatusInternalServerError)
				return
			}

			writeJSON(w, map[string]interface{}{"status": "ok", "id": nodeID})

		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	}
}

func handleKnowledgeGraphNodeProtect(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.KG == nil {
			jsonError(w, "Knowledge graph is unavailable", http.StatusServiceUnavailable)
			return
		}

		var req struct {
			ID        string `json:"id"`
			Protected bool   `json:"protected"`
		}
		if err := decodeJSONRequest(w, r, &req, s); err != nil || strings.TrimSpace(req.ID) == "" {
			jsonError(w, "id is required", jsonDecodeStatus(err))
			return
		}

		node, err := s.KG.SetNodeProtected(req.ID, req.Protected)
		if err != nil {
			jsonError(w, "Failed to update node protection", http.StatusInternalServerError)
			return
		}
		if node == nil {
			jsonError(w, "Knowledge graph node not found", http.StatusNotFound)
			return
		}

		writeJSON(w, map[string]interface{}{"status": "ok", "node": node})
	}
}

func handleKnowledgeGraphEdgeMutate(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.KG == nil {
			jsonError(w, "Knowledge graph is unavailable", http.StatusServiceUnavailable)
			return
		}

		switch r.Method {
		case http.MethodPut:
			var req struct {
				Source      string            `json:"source"`
				Target      string            `json:"target"`
				Relation    string            `json:"relation"`
				NewRelation string            `json:"new_relation"`
				Properties  map[string]string `json:"properties"`
			}
			if err := decodeJSONRequest(w, r, &req, s); err != nil || strings.TrimSpace(req.Source) == "" || strings.TrimSpace(req.Target) == "" || strings.TrimSpace(req.Relation) == "" {
				jsonError(w, "source, target, and relation are required", jsonDecodeStatus(err))
				return
			}

			edge, err := s.KG.UpdateEdge(req.Source, req.Target, req.Relation, req.NewRelation, req.Properties)
			if err != nil {
				jsonError(w, "Failed to update knowledge graph edge", http.StatusInternalServerError)
				return
			}
			if edge == nil {
				jsonError(w, "Knowledge graph edge not found", http.StatusNotFound)
				return
			}

			writeJSON(w, map[string]interface{}{"status": "ok", "edge": edge})

		case http.MethodDelete:
			source := strings.TrimSpace(r.URL.Query().Get("source"))
			target := strings.TrimSpace(r.URL.Query().Get("target"))
			relation := strings.TrimSpace(r.URL.Query().Get("relation"))
			if source == "" || target == "" || relation == "" {
				jsonError(w, "source, target, and relation are required", http.StatusBadRequest)
				return
			}

			if err := s.KG.DeleteEdge(source, target, relation); err != nil {
				jsonError(w, "Failed to delete knowledge graph edge", http.StatusInternalServerError)
				return
			}

			writeJSON(w, map[string]interface{}{
				"status":   "ok",
				"source":   source,
				"target":   target,
				"relation": relation,
			})

		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	}
}

func handleKnowledgeGraphEdgeClaims(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.KG == nil {
			writeJSON(w, map[string]interface{}{"status": "ok", "claims": []interface{}{}, "count": 0})
			return
		}

		source := strings.TrimSpace(r.URL.Query().Get("source"))
		target := strings.TrimSpace(r.URL.Query().Get("target"))
		relation := strings.TrimSpace(r.URL.Query().Get("relation"))
		if source == "" || target == "" || relation == "" {
			jsonError(w, "source, target, and relation are required", http.StatusBadRequest)
			return
		}

		claims, err := s.KG.GetClaimsForEdge(source, target, relation, parseKnowledgeGraphBool(r, "include_inactive"), parseKnowledgeGraphLimit(r, 50))
		if err != nil {
			jsonError(w, "Failed to load knowledge graph edge claims", http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]interface{}{
			"status":   "ok",
			"source":   source,
			"target":   target,
			"relation": relation,
			"claims":   claims,
			"count":    len(claims),
		})
	}
}

func handleKnowledgeGraphConflicts(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.KG == nil {
			writeJSON(w, map[string]interface{}{"status": "ok", "conflicts": []interface{}{}, "count": 0})
			return
		}

		conflicts, err := s.KG.GetOpenKGConflicts(parseKnowledgeGraphLimit(r, 50))
		if err != nil {
			jsonError(w, "Failed to load knowledge graph conflicts", http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]interface{}{
			"status":    "ok",
			"conflicts": conflicts,
			"count":     len(conflicts),
		})
	}
}

func handleKnowledgeGraphConflictResolve(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.KG == nil {
			jsonError(w, "Knowledge graph is unavailable", http.StatusServiceUnavailable)
			return
		}

		var req struct {
			ConflictID int64  `json:"conflict_id"`
			ClaimID    string `json:"claim_id"`
			Reason     string `json:"reason"`
		}
		if err := decodeJSONRequest(w, r, &req, s); err != nil {
			jsonError(w, "Invalid request body", jsonDecodeStatus(err))
			return
		}
		req.ClaimID = strings.TrimSpace(req.ClaimID)
		if req.ConflictID <= 0 || req.ClaimID == "" {
			jsonError(w, "conflict_id and claim_id are required", http.StatusBadRequest)
			return
		}

		if err := s.KG.ResolveKGConflict(req.ConflictID, req.ClaimID, req.Reason); err != nil {
			jsonError(w, "Failed to resolve knowledge graph conflict", http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]interface{}{
			"status":           "ok",
			"conflict_id":      req.ConflictID,
			"winning_claim_id": req.ClaimID,
		})
	}
}

func handleKnowledgeGraphMerge(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s.KG == nil {
			jsonError(w, "Knowledge graph is unavailable", http.StatusServiceUnavailable)
			return
		}

		var req struct {
			TargetID string `json:"target_id"`
			SourceID string `json:"source_id"`
		}
		if err := decodeJSONRequest(w, r, &req, s); err != nil {
			jsonError(w, "Invalid request body", jsonDecodeStatus(err))
			return
		}
		targetID := strings.TrimSpace(req.TargetID)
		sourceID := strings.TrimSpace(req.SourceID)
		if targetID == "" || sourceID == "" {
			jsonError(w, "target_id and source_id are required", http.StatusBadRequest)
			return
		}
		if targetID == sourceID {
			jsonError(w, "target_id and source_id must differ", http.StatusBadRequest)
			return
		}

		sourceNode, err := s.KG.GetNode(sourceID)
		if err != nil {
			jsonError(w, "Failed to load source node", http.StatusInternalServerError)
			return
		}
		if sourceNode == nil {
			jsonError(w, "Source node not found", http.StatusNotFound)
			return
		}
		if sourceNode.Protected {
			jsonError(w, "Protected source nodes cannot be merged", http.StatusConflict)
			return
		}
		targetNode, err := s.KG.GetNode(targetID)
		if err != nil {
			jsonError(w, "Failed to load target node", http.StatusInternalServerError)
			return
		}
		if targetNode == nil {
			jsonError(w, "Target node not found", http.StatusNotFound)
			return
		}

		if err := s.KG.MergeNodes(targetID, sourceID); err != nil {
			if errors.Is(err, memory.ErrKnowledgeGraphProtectedNode) {
				jsonError(w, "Protected source nodes cannot be merged", http.StatusConflict)
				return
			}
			jsonError(w, "Failed to merge knowledge graph nodes", http.StatusInternalServerError)
			return
		}

		mergedNode, err := s.KG.GetNode(targetID)
		if err != nil {
			jsonError(w, "Nodes merged but failed to reload target node", http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]interface{}{
			"status":    "ok",
			"target_id": targetID,
			"source_id": sourceID,
			"node":      mergedNode,
		})
	}
}

func parseKnowledgeGraphLimit(r *http.Request, defaultLimit int) int {
	limit := defaultLimit
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil {
			limit = parsed
		}
	}
	if limit <= 0 {
		return defaultLimit
	}
	if limit > 1000 {
		return 1000
	}
	return limit
}

func parseKnowledgeGraphOffset(r *http.Request) (int, error) {
	query, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		return 0, errors.New("invalid offset")
	}
	values, present := query["offset"]
	if !present {
		return 0, nil
	}
	if len(values) != 1 || values[0] == "" {
		return 0, errors.New("invalid offset")
	}
	for _, digit := range values[0] {
		if digit < '0' || digit > '9' {
			return 0, errors.New("invalid offset")
		}
	}
	offset, err := strconv.ParseInt(values[0], 10, strconv.IntSize)
	if err != nil {
		return 0, errors.New("invalid offset")
	}
	return int(offset), nil
}

func parseKnowledgeGraphBool(r *http.Request, key string) bool {
	raw := strings.TrimSpace(r.URL.Query().Get(key))
	return strings.EqualFold(raw, "true") || raw == "1" || strings.EqualFold(raw, "yes")
}
