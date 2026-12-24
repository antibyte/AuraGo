package memory

import "context"

// CoversMemorySearch reports whether another automatic search excluding
// manuals and documentation could only return IDs already in the ranked set.
// A short result list alone is not evidence: the similarity cutoff hides
// documents that another query might retrieve.
func (cv *ChromemVectorDB) CoversMemorySearch(ctx context.Context, ids []string) bool {
	if len(ids) == 0 || ctx.Err() != nil {
		return false
	}
	done, err := cv.beginTrackedOperation(&cv.searchWg)
	if err != nil {
		return false
	}
	defer done()
	if cv.requireReadyForSearch() != nil {
		return false
	}
	cv.mu.RLock()
	defer cv.mu.RUnlock()
	if cv.db == nil || cv.collection == nil || cv.collection.Count() != len(ids) {
		return false
	}
	// Match SearchSimilarScoredContext with tool_guides and documentation
	// excluded. Any searchable file index defeats the proof.
	collections := cv.db.ListCollections()
	if collections["aurago_memories"] != cv.collection {
		return false
	}
	if col := collections["file_index"]; col != nil && col.Count() != 0 {
		return false
	}
	cv.fiColMu.RLock()
	defer cv.fiColMu.RUnlock()
	for name := range cv.fileIndexerCollections {
		if col := collections[name]; col != nil && col.Count() != 0 {
			return false
		}
	}
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		if id == "" || seen[id] || ctx.Err() != nil {
			return false
		}
		seen[id] = true
		if _, err := cv.collection.GetByID(ctx, id); err != nil {
			return false
		}
	}
	return true
}
