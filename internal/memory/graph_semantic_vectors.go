package memory

import (
	"context"
	"database/sql"
	"encoding/binary"
	"fmt"
	"math"
	"strings"

	"aurago/internal/memory/kgsemantic"
)

// The graph database keeps the vectors of the in-memory semantic index as a
// derived cache, so a restart does not call the provider for unchanged texts.

type semanticVectorOrigin int

const (
	semanticVectorMissing semanticVectorOrigin = iota
	semanticVectorFromProvider
	semanticVectorFromStore
	semanticVectorFromIndex
)

type semanticStoredVector struct {
	hash   string
	vector []float32
}

// semanticRowVector is what a pass indexed for one row. The zero value stands
// for a row without a vector.
type semanticRowVector struct {
	content string
	vector  []float32
	origin  semanticVectorOrigin
}

func finiteSemanticVector(vector []float32) bool {
	for _, value := range vector {
		if math.IsNaN(float64(value)) || math.IsInf(float64(value), 0) {
			return false
		}
	}
	return true
}

func encodeSemanticVector(vector []float32) []byte {
	blob := make([]byte, 4*len(vector))
	for i, value := range vector {
		binary.LittleEndian.PutUint32(blob[4*i:], math.Float32bits(value))
	}
	return blob
}

func decodeSemanticVector(blob []byte, dimension int) ([]float32, bool) {
	if len(blob) != 4*dimension {
		return nil, false
	}
	vector := make([]float32, dimension)
	for i := range vector {
		vector[i] = math.Float32frombits(binary.LittleEndian.Uint32(blob[4*i:]))
	}
	return vector, finiteSemanticVector(vector)
}

// loadSemanticNodeVectors returns the stored vectors of a chunk by document ID.
// No lock is needed: an outdated entry fails the content hash comparison.
func (kg *KnowledgeGraph) loadSemanticNodeVectors(ctx context.Context, idx *kgsemantic.Index, chunk []semanticDirtyNode) map[string]semanticStoredVector {
	if len(chunk) == 0 || !idx.VectorCacheEnabled() {
		return nil
	}
	args := []any{idx.EnabledFingerprint}
	for _, d := range chunk {
		args = append(args, d.node.ID)
	}
	query := `SELECT n.id, v.content_hash, v.vector
		FROM kg_node_vectors v JOIN kg_nodes n ON n.rowid = v.node_rowid
		WHERE v.fingerprint = ? AND n.id IN (?` + strings.Repeat(",?", len(chunk)-1) + `)`
	return kg.querySemanticVectors(ctx, idx, query, args, func(rows *sql.Rows, hash *string, blob *[]byte) (string, error) {
		var id string
		err := rows.Scan(&id, hash, blob)
		return id, err
	})
}

func (kg *KnowledgeGraph) loadSemanticEdgeVectors(ctx context.Context, idx *kgsemantic.Index, chunk []semanticDirtyEdge) map[string]semanticStoredVector {
	if len(chunk) == 0 || !idx.VectorCacheEnabled() {
		return nil
	}
	args := []any{idx.EnabledFingerprint}
	conditions := make([]string, 0, len(chunk))
	for _, d := range chunk {
		conditions = append(conditions, "(e.source = ? AND e.target = ? AND e.relation = ?)")
		args = append(args, d.edge.Source, d.edge.Target, d.edge.Relation)
	}
	query := `SELECT e.source, e.target, e.relation, v.content_hash, v.vector
		FROM kg_edge_vectors v JOIN kg_edges e ON e.id = v.edge_id
		WHERE v.fingerprint = ? AND (` + strings.Join(conditions, " OR ") + `)`
	return kg.querySemanticVectors(ctx, idx, query, args, func(rows *sql.Rows, hash *string, blob *[]byte) (string, error) {
		var edge Edge
		err := rows.Scan(&edge.Source, &edge.Target, &edge.Relation, hash, blob)
		return semanticEdgeDocID(edge), err
	})
}

// querySemanticVectors treats a failed lookup as "nothing stored": the pass
// then asks the provider.
func (kg *KnowledgeGraph) querySemanticVectors(ctx context.Context, idx *kgsemantic.Index, query string, args []any,
	scan func(rows *sql.Rows, hash *string, blob *[]byte) (string, error)) map[string]semanticStoredVector {
	vectors := make(map[string]semanticStoredVector)
	rejected := 0
	err := func() error {
		rows, err := kg.db.QueryContext(ctx, query, args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var hash string
			var blob []byte
			id, err := scan(rows, &hash, &blob)
			if err != nil {
				return err
			}
			vector, ok := decodeSemanticVector(blob, idx.Dimension)
			if !ok {
				rejected++
				continue
			}
			vectors[id] = semanticStoredVector{hash: hash, vector: vector}
		}
		return rows.Err()
	}()
	if idx.Logger != nil && ctx.Err() == nil {
		if err != nil {
			idx.Logger.Warn("KG semantic reindex: stored vectors could not be loaded", "error", err)
		}
		if rejected > 0 {
			idx.Logger.Warn("KG semantic reindex: damaged stored vectors are computed again", "count", rejected)
		}
	}
	if err != nil {
		return nil
	}
	return vectors
}

func writeSemanticNodeVector(ctx context.Context, tx *sql.Tx, idx *kgsemantic.Index, id string, row semanticRowVector, mayStore bool) error {
	return writeSemanticVector(ctx, tx, idx, row, mayStore,
		`DELETE FROM kg_node_vectors WHERE node_rowid = (SELECT rowid FROM kg_nodes WHERE id = ?)`,
		`INSERT INTO kg_node_vectors (node_rowid, content_hash, fingerprint, vector)
		SELECT rowid, ?, ?, ? FROM kg_nodes WHERE id = ?
		ON CONFLICT(node_rowid) DO UPDATE SET content_hash=excluded.content_hash, fingerprint=excluded.fingerprint, vector=excluded.vector`,
		id)
}

func writeSemanticEdgeVector(ctx context.Context, tx *sql.Tx, idx *kgsemantic.Index, edge Edge, row semanticRowVector, mayStore bool) error {
	return writeSemanticVector(ctx, tx, idx, row, mayStore,
		`DELETE FROM kg_edge_vectors WHERE edge_id = (SELECT id FROM kg_edges WHERE source = ? AND target = ? AND relation = ?)`,
		`INSERT INTO kg_edge_vectors (edge_id, content_hash, fingerprint, vector)
		SELECT id, ?, ?, ? FROM kg_edges WHERE source = ? AND target = ? AND relation = ?
		ON CONFLICT(edge_id) DO UPDATE SET content_hash=excluded.content_hash, fingerprint=excluded.fingerprint, vector=excluded.vector`,
		edge.Source, edge.Target, edge.Relation)
}

// writeSemanticVector brings the stored vector of one row in line with what was
// indexed. The row key is resolved inside tx, because a row that was deleted
// and created again has a new one.
func writeSemanticVector(ctx context.Context, tx *sql.Tx, idx *kgsemantic.Index, row semanticRowVector, mayStore bool,
	deleteSQL, upsertSQL string, key ...any) error {
	if len(row.vector) == 0 {
		if _, err := tx.ExecContext(ctx, deleteSQL, key...); err != nil {
			return fmt.Errorf("delete stored semantic vector: %w", err)
		}
		return nil
	}
	if !mayStore || row.origin == semanticVectorFromStore || len(row.vector) != idx.Dimension || !finiteSemanticVector(row.vector) {
		return nil
	}
	// A provider vector always replaces the stored one, which may be damaged. A
	// vector taken from the index is only written when the stored one is outdated.
	if row.origin == semanticVectorFromIndex {
		upsertSQL += ` WHERE content_hash IS NOT excluded.content_hash OR fingerprint IS NOT excluded.fingerprint`
	}
	args := append([]any{contentSHA256(row.content), idx.EnabledFingerprint, encodeSemanticVector(row.vector)}, key...)
	if _, err := tx.ExecContext(ctx, upsertSQL, args...); err != nil {
		return fmt.Errorf("store semantic vector: %w", err)
	}
	return nil
}
