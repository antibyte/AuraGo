package server

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"aurago/internal/agent"
	"aurago/internal/embeddings"
	"aurago/internal/memory"
)

// handleDashboardMemory returns memory statistics (core memory, messages, vectordb, graph, milestones).
func handleDashboardMemory(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		if s.ShortTermMem == nil {
			jsonError(w, "Memory subsystem not available", http.StatusServiceUnavailable)
			return
		}

		coreCount, _ := s.ShortTermMem.GetCoreMemoryCount()
		msgCount, _ := s.ShortTermMem.GetMessageCount()

		vectorCount := 0
		vectorDisabled := false
		longTermMem := s.currentLongTermMem()
		if longTermMem != nil {
			vectorCount = longTermMem.Count()
			vectorDisabled = longTermMem.IsDisabled()
		}

		kgPayload := knowledgeGraphDashboardPayload(s.KG)

		milestones, _ := s.ShortTermMem.GetMilestoneEntries(10)
		if milestones == nil {
			milestones = []memory.MilestoneEntry{}
		}

		// Extended memory stats: journal, notes, error patterns
		journalCount := 0
		if stats, err := s.ShortTermMem.GetJournalStats("", ""); err == nil {
			for _, c := range stats {
				journalCount += c
			}
		}
		notesCount, _ := s.ShortTermMem.GetNotesCount()
		errorPatternsCount, _ := s.ShortTermMem.GetErrorPatternsCount()
		episodicStats, _ := s.ShortTermMem.GetEpisodicMemoryStats(72, 4)
		usageStats, _ := s.ShortTermMem.GetMemoryUsageStats(14, 5)
		pendingActions, _ := s.ShortTermMem.GetPendingEpisodicActionsForQuery("", 5)
		memoryConflicts, _ := s.ShortTermMem.GetOpenMemoryConflicts(5)
		reflectionActionableCount := countOpenReflectionOperationalIssues(s.PlannerDB)
		latestReflection := latestReflectionDashboardPayload(s.ShortTermMem, reflectionActionableCount)
		memoryHealth := memory.MemoryHealthReport{
			Usage: usageStats,
		}
		if metas, err := s.ShortTermMem.GetAllMemoryMeta(1000, 0); err == nil {
			memoryHealth = memory.BuildMemoryHealthReport(metas, usageStats)
		}
		memoryStrategy := agent.BuildMemoryAnalysisDashboardState(s.Cfg, s.ShortTermMem)
		pendingWriteCount, _ := s.ShortTermMem.CountPendingMemoryWrites()
		var terminalFailures, exhaustedWrites *int
		if count, err := s.ShortTermMem.CountTerminalConsolidationFailures(r.Context(), 3); err == nil {
			terminalFailures = &count
		}
		if count, err := s.ShortTermMem.CountExhaustedMemoryWritesContext(r.Context()); err == nil {
			exhaustedWrites = &count
		}
		var corpus *embeddings.CorpusStatus
		if source, ok := longTermMem.(interface {
			CorpusStatus(context.Context) embeddings.CorpusStatus
		}); ok {
			status := source.CorpusStatus(r.Context())
			corpus = &status
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"core_memory_facts":               coreCount,
			"chat_messages":                   msgCount,
			"vectordb_entries":                vectorCount,
			"vectordb_disabled":               vectorDisabled,
			"knowledge_graph":                 kgPayload,
			"journal_entries":                 journalCount,
			"notes_count":                     notesCount,
			"error_patterns":                  errorPatternsCount,
			"milestones":                      milestones,
			"episodic":                        episodicStats,
			"pending_actions":                 pendingActions,
			"memory_conflicts":                memoryConflicts,
			"latest_reflection":               latestReflection,
			"reflection_actionable_count":     reflectionActionableCount,
			"pending_memory_writes":           pendingWriteCount,
			"exhausted_memory_writes":         exhaustedWrites,
			"terminal_consolidation_failures": terminalFailures,
			"memory_health": map[string]interface{}{
				"usage":         memoryHealth.Usage,
				"confidence":    memoryHealth.Confidence,
				"effectiveness": memoryHealth.Effectiveness,
				"curator":       memoryHealth.Curator,
				"strategy":      memoryStrategy,
				"corpus":        corpus,
			},
		})
	}
}

func handleDashboardMemoryReflectionRun(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s == nil || s.ShortTermMem == nil {
			jsonError(w, "Memory subsystem not available", http.StatusServiceUnavailable)
			return
		}
		if s.Cfg == nil {
			jsonError(w, "Configuration not available", http.StatusServiceUnavailable)
			return
		}
		if s.LLMClient == nil {
			jsonError(w, "Reflection LLM client not available", http.StatusServiceUnavailable)
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 150*time.Second)
		defer cancel()

		result, err := agent.GenerateManualMemoryReflection(
			ctx,
			s.Cfg,
			s.Logger,
			s.ShortTermMem,
			s.KG,
			s.currentLongTermMem(),
			s.LLMClient,
			s.PlannerDB,
			"week",
			"all",
			"summary",
		)
		if err != nil {
			if s.Logger != nil {
				s.Logger.Warn("Dashboard memory reflection run failed", "error", err)
			}
			jsonError(w, "Reflection failed: "+err.Error(), http.StatusInternalServerError)
			return
		}

		reflectionActionableCount := countOpenReflectionOperationalIssues(s.PlannerDB)
		latestReflection := latestReflectionDashboardPayload(s.ShortTermMem, reflectionActionableCount)

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":                      "ok",
			"result":                      result,
			"latest_reflection":           latestReflection,
			"reflection_actionable_count": reflectionActionableCount,
		})
	}
}

func latestReflectionDashboardPayload(stm *memory.SQLiteMemory, actionableCount int) map[string]interface{} {
	if stm == nil {
		return nil
	}
	entries, err := stm.GetJournalEntries("", "", []string{"reflection"}, 1)
	if err != nil || len(entries) == 0 {
		return nil
	}
	entry := entries[0]
	return map[string]interface{}{
		"id":               entry.ID,
		"title":            entry.Title,
		"summary":          firstReflectionParagraph(entry.Content),
		"date":             entry.Date,
		"created_at":       entry.CreatedAt,
		"tags":             entry.Tags,
		"actionable_count": actionableCount,
	}
}

func countOpenReflectionOperationalIssues(db *sql.DB) int {
	if db == nil {
		return 0
	}
	var count int
	err := db.QueryRow(`
		SELECT COUNT(*)
		FROM operational_issues
		WHERE source = ?
		  AND status IN ('open', 'in_progress')`, "memory_reflect").Scan(&count)
	if err != nil {
		return 0
	}
	return count
}

func firstReflectionParagraph(content string) string {
	content = strings.TrimSpace(content)
	if content == "" {
		return ""
	}
	parts := strings.Split(content, "\n\n")
	return strings.TrimSpace(parts[0])
}

func countReflectionActionItems(content string) int {
	lines := strings.Split(content, "\n")
	inActions := false
	count := 0
	for _, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.HasSuffix(trimmed, ":") {
			inActions = strings.EqualFold(strings.TrimSuffix(trimmed, ":"), "Action Items")
			continue
		}
		if inActions && strings.HasPrefix(trimmed, "- ") {
			count++
		}
	}
	return count
}

// handleDashboardCoreMemory returns all core memory facts as a JSON array.
func handleDashboardCoreMemory(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s == nil || s.ShortTermMem == nil {
			jsonError(w, "Memory subsystem not available", http.StatusServiceUnavailable)
			return
		}

		rows, err := s.ShortTermMem.GetCoreMemoryFacts()
		if err != nil {
			s.Logger.Error("Failed to get core memory facts", "error", err)
			jsonError(w, "Internal server error", http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"facts": rows,
			"count": len(rows),
		})
	}
}

// handleDashboardProfile returns all user profile entries grouped by category.
func handleDashboardProfile(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s == nil || s.ShortTermMem == nil {
			jsonError(w, "Memory subsystem not available", http.StatusServiceUnavailable)
			return
		}

		entries, err := s.ShortTermMem.GetProfileEntries("")
		if err != nil {
			s.Logger.Error("Failed to get profile entries", "error", err)
			jsonError(w, "Internal server error", http.StatusInternalServerError)
			return
		}

		categories := make(map[string][]map[string]interface{})
		for _, e := range entries {
			categories[e.Category] = append(categories[e.Category], map[string]interface{}{
				"key":        e.Key,
				"value":      e.Value,
				"confidence": e.Confidence,
				"source":     e.Source,
				"updated_at": e.UpdatedAt,
				"first_seen": e.FirstSeen,
			})
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"categories":    categories,
			"total_entries": len(entries),
		})
	}
}

// handleDashboardProfileEntry handles DELETE and PUT operations on individual
// user profile entries.
//
//	DELETE /api/dashboard/profile/entry?category=X&key=Y  – removes the entry
//	PUT    /api/dashboard/profile/entry  { category, key, value }  – updates the value
func handleDashboardProfileEntry(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s == nil || s.ShortTermMem == nil {
			jsonError(w, "Memory subsystem not available", http.StatusServiceUnavailable)
			return
		}
		switch r.Method {
		case http.MethodDelete:
			category := r.URL.Query().Get("category")
			key := r.URL.Query().Get("key")
			if category == "" || key == "" {
				jsonError(w, "category and key are required", http.StatusBadRequest)
				return
			}
			if err := s.ShortTermMem.DeleteProfileEntry(category, key); err != nil {
				s.Logger.Error("Failed to delete profile entry", "error", err)
				jsonError(w, "Not found", http.StatusNotFound)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]string{"status": "ok"})

		case http.MethodPut:
			var body struct {
				Category string `json:"category"`
				Key      string `json:"key"`
				Value    string `json:"value"`
			}
			if err := decodeJSONRequest(w, r, &body, s); err != nil || body.Category == "" || body.Key == "" || body.Value == "" {
				jsonError(w, "category, key, and value are required", jsonDecodeStatus(err))
				return
			}
			if err := s.ShortTermMem.UpsertProfileEntry(body.Category, body.Key, body.Value, "manual"); err != nil {
				s.Logger.Error("Failed to update profile entry", "error", err)
				jsonError(w, "Internal server error", http.StatusInternalServerError)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]string{"status": "ok"})

		default:
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	}
}

// handleDashboardCoreMemoryMutate handles POST (add), PUT (update), and DELETE (remove) for core memory facts.
func handleDashboardCoreMemoryMutate(s *Server, sse *SSEBroadcaster) http.HandlerFunc {
	// pushMemoryStats collects current memory stats and broadcasts them to all SSE clients.
	pushMemoryStats := func() {
		coreCount, _ := s.ShortTermMem.GetCoreMemoryCount()
		msgCount, _ := s.ShortTermMem.GetMessageCount()
		vectorCount, vectorDisabled := 0, false
		if longTermMem := s.currentLongTermMem(); longTermMem != nil {
			vectorCount = longTermMem.Count()
			vectorDisabled = longTermMem.IsDisabled()
		}
		sse.BroadcastType(EventMemoryUpdate, map[string]interface{}{
			"core_memory_facts": coreCount,
			"chat_messages":     msgCount,
			"vectordb_entries":  vectorCount,
			"vectordb_disabled": vectorDisabled,
			"knowledge_graph":   knowledgeGraphDashboardPayload(s.KG),
		})
	}

	return func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodPost:
			jsonError(w, "Core memory writes are agent-only. Use the agent's manage_memory/remember tools.", http.StatusForbidden)
			return

		case http.MethodPut:
			jsonError(w, "Core memory writes are agent-only. Use the agent's manage_memory/remember tools.", http.StatusForbidden)
			return

		case http.MethodDelete:
			var req struct {
				ID      int64  `json:"id"`
				All     bool   `json:"all"`
				Confirm string `json:"confirm"`
			}
			if err := decodeJSONRequest(w, r, &req, s); err != nil {
				jsonError(w, "invalid request", jsonDecodeStatus(err))
				return
			}
			if req.All {
				if req.Confirm != "DELETE_ALL_CORE_MEMORY" {
					jsonError(w, "confirmation token is required", http.StatusBadRequest)
					return
				}
				deleted, err := s.ShortTermMem.DeleteAllCoreMemoryFacts()
				if err != nil {
					jsonError(w, "Failed to delete all core memory facts", http.StatusInternalServerError)
					return
				}
				go pushMemoryStats()
				w.Header().Set("Content-Type", "application/json")
				json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok", "deleted": deleted})
				return
			}
			if req.ID == 0 {
				jsonError(w, "id is required", http.StatusBadRequest)
				return
			}
			if err := s.ShortTermMem.DeleteCoreMemoryFact(req.ID); err != nil {
				jsonError(w, "Failed to delete core memory fact", http.StatusInternalServerError)
				return
			}
			go pushMemoryStats()
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]string{"status": "ok"})

		default:
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	}
}

// handleDashboardNotes returns all notes as a JSON array, with optional filtering.
// Query params: ?category=xxx&done=0|1|-1 (default: all)
func handleDashboardNotes(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPatch {
			requireAdmin(s, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if s.ShortTermMem == nil {
					jsonError(w, "Memory subsystem not available", http.StatusServiceUnavailable)
					return
				}
				var request struct {
					ID          int64 `json:"id"`
					Protected   *bool `json:"protected"`
					KeepForever *bool `json:"keep_forever"`
				}
				if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&request); err != nil || request.ID <= 0 || request.Protected == nil || request.KeepForever == nil {
					jsonError(w, "ID, protected and keep_forever are required", http.StatusBadRequest)
					return
				}
				if err := s.ShortTermMem.SetNoteProtection(request.ID, *request.Protected, *request.KeepForever); err != nil {
					jsonError(w, "Note protection could not be changed", http.StatusConflict)
					return
				}
				w.Header().Set("Content-Type", "application/json")
				json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
			})).ServeHTTP(w, r)
			return
		}
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if s == nil || s.ShortTermMem == nil {
			jsonError(w, "Memory subsystem not available", http.StatusServiceUnavailable)
			return
		}

		category := r.URL.Query().Get("category")
		doneFilter := -1
		if d := r.URL.Query().Get("done"); d != "" {
			if parsed, err := strconv.Atoi(d); err == nil {
				doneFilter = parsed
			}
		}

		notes, err := s.ShortTermMem.ListNotes(category, doneFilter)
		if err != nil {
			s.Logger.Error("Failed to list notes", "error", err)
			jsonError(w, "Internal server error", http.StatusInternalServerError)
			return
		}
		if notes == nil {
			notes = []memory.Note{}
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"notes": notes,
			"count": len(notes),
		})
	}
}

func knowledgeGraphDashboardPayload(kg *memory.KnowledgeGraph) map[string]interface{} {
	payload := map[string]interface{}{
		"nodes":            0,
		"edges":            0,
		"dirty_nodes":      0,
		"semantic_enabled": false,
		"accepted_edges":   0,
		"superseded_edges": 0,
		"retracted_edges":  0,
		"open_conflicts":   0,
	}
	if kg == nil {
		return payload
	}
	nodes, edges, err := kg.Stats()
	if err == nil {
		payload["nodes"] = nodes
		payload["edges"] = edges
	}
	payload["semantic_enabled"] = kg.SemanticSearchEnabled()
	if dirtyNodes, _, err := kg.DirtySemanticCounts(); err == nil {
		payload["dirty_nodes"] = dirtyNodes
	}
	if lifecycle, err := kg.GetLifecycleCounts(); err == nil {
		payload["accepted_edges"] = lifecycle.AcceptedEdges
		payload["superseded_edges"] = lifecycle.SupersededEdges
		payload["retracted_edges"] = lifecycle.RetractedEdges
		payload["open_conflicts"] = lifecycle.OpenConflicts
	}
	return payload
}
