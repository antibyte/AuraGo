package memory

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

// IsVectorDocumentMissing reports that err proves the store holds no document
// with this ID. The SQLite corpus answers sql.ErrNoRows, an index without a
// corpus answers with chromem's text; every other read failure stays unknown.
func IsVectorDocumentMissing(err error, id string) bool {
	return err != nil && (errors.Is(err, sql.ErrNoRows) || strings.Contains(err.Error(), "document with ID '"+id+"' not found"))
}

// canDeleteMemoryDocuments reports whether stored documents can be read and
// deleted. A store with a corpus can do both while embeddings are off.
func canDeleteMemoryDocuments(ltm VectorDB) bool {
	if ltm == nil {
		return false
	}
	if durable, ok := ltm.(interface{ CanDeleteWithoutEmbeddings() bool }); ok && durable.CanDeleteWithoutEmbeddings() {
		return true
	}
	return !ltm.IsDisabled()
}

// absentCorpusMemories returns the IDs the corpus holds no memory document for,
// with a few queries instead of one GetByID per ID. File document IDs are left
// out because GetByID looks for them in further collections.
func (cv *ChromemVectorDB) absentCorpusMemories(ctx context.Context, ids []string) (map[string]bool, error) {
	absent := make(map[string]bool)
	done, err := cv.beginTrackedOperation(&cv.searchWg)
	if err != nil {
		return nil, err
	}
	defer done()
	if cv.corpus == nil {
		return absent, nil
	}
	for start := 0; start < len(ids); start += corpusSQLChunkSize {
		chunk := ids[start:min(start+corpusSQLChunkSize, len(ids))]
		for _, id := range chunk {
			if !strings.HasPrefix(id, "file_") && !strings.HasPrefix(id, "mm_") {
				absent[id] = true
			}
		}
		rows, err := cv.corpus.db.QueryContext(ctx, `SELECT id FROM documents WHERE collection='aurago_memories' AND id IN (`+corpusPlaceholders(len(chunk))+`)`, stringsToAny(chunk)...)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var id string
			if err := rows.Scan(&id); err != nil {
				rows.Close()
				return nil, err
			}
			delete(absent, id)
		}
		if err := errors.Join(rows.Err(), rows.Close()); err != nil {
			return nil, err
		}
	}
	return absent, nil
}

// humanCurationEventSQL matches a curation event, aliased c, that records a
// decision by a person. Automatic writers must not turn a memory into a curated
// one. The actor list follows humanEvent in cmd/memory-repair/plan.go, plus
// "agent" for automatic compression; an unknown actor counts as human.
const humanCurationEventSQL = `c.dry_run=0 AND COALESCE(c.actor,'') NOT IN ('system','auto_curation','nightly_memory_budget','maintenance','memory_analysis','operator_repair','agent')`

// deleteMemoryRecordsTx removes a deleted memory's metadata together with every
// row that identifies or quotes it. A left-over archive identity would silently
// block learning the same statement again.
func deleteMemoryRecordsTx(ctx context.Context, tx *sql.Tx, docID string) error {
	for _, statement := range []string{
		`DELETE FROM memory_meta WHERE doc_id=?`,
		`DELETE FROM memory_extraction_sources WHERE doc_id=?`,
		`DELETE FROM memory_usage_log WHERE memory_id=?`,
		`DELETE FROM memory_archive_identities WHERE doc_id=?`,
		`DELETE FROM memory_document_identities WHERE doc_id=?`,
		`DELETE FROM memory_archive_cleanup WHERE doc_id=?`,
		`DELETE FROM memory_expiry WHERE doc_id=?`,
		`DELETE FROM memory_curation_events WHERE doc_id=?`,
		`DELETE FROM memory_maintenance_failures WHERE target_id=? AND action IN ('memory_conflict_scan','canonical_repair')`,
	} {
		if _, err := tx.ExecContext(ctx, statement, docID); err != nil {
			return fmt.Errorf("delete memory records: %w", err)
		}
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM memory_conflicts WHERE doc_id_left=? OR doc_id_right=?`, docID, docID); err != nil {
		return fmt.Errorf("delete memory conflicts: %w", err)
	}
	return nil
}

// DeleteOrphanedMemoryMetaContext removes the metadata of a document the caller
// has proven missing, but only when the row is pure access tracking. It reports
// false and changes nothing for any row that carries provenance or a decision.
func (s *SQLiteMemory) DeleteOrphanedMemoryMetaContext(ctx context.Context, docID string) (bool, error) {
	if s == nil || s.db == nil || strings.TrimSpace(docID) == "" {
		return false, fmt.Errorf("memory store or document ID is unavailable")
	}
	if err := lockMemoryMutex(ctx, &s.automaticMemoryMu); err != nil {
		return false, err
	}
	defer s.automaticMemoryMu.Unlock()
	ctx, release, err := s.BeginMemoryPublication(ctx)
	if err != nil {
		return false, err
	}
	defer release()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, fmt.Errorf("begin orphaned metadata cleanup: %w", err)
	}
	defer tx.Rollback()
	var orphaned bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM memory_meta m WHERE m.doc_id=?
		AND COALESCE(m.protected,0)=0 AND COALESCE(m.keep_forever,0)=0
		AND COALESCE(m.verification_status,'')<>'archived' AND COALESCE(m.archived_at,'')=''
		AND NOT EXISTS(SELECT 1 FROM memory_extraction_sources x WHERE x.doc_id=m.doc_id)
		AND NOT EXISTS(SELECT 1 FROM file_embedding_docs f WHERE f.doc_id=m.doc_id)
		AND NOT EXISTS(SELECT 1 FROM memory_curation_events c WHERE c.doc_id=m.doc_id AND c.dry_run=0))`, docID).Scan(&orphaned); err != nil {
		return false, fmt.Errorf("check orphaned memory metadata: %w", err)
	}
	if !orphaned {
		return false, nil
	}
	if err := deleteMemoryRecordsTx(ctx, tx, docID); err != nil {
		return false, err
	}
	if err := tx.Commit(); err != nil {
		return false, fmt.Errorf("commit orphaned metadata cleanup: %w", err)
	}
	return true, nil
}
