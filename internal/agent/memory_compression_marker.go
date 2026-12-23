package agent

import (
	"context"
	"strings"

	"aurago/internal/memory"
)

// maxNightlyMemoryCompressions bounds the documents one run sends to the LLM.
const maxNightlyMemoryCompressions = 20

// compressedMemoryMarkerPrefix keys memory_maintenance_meta. It must not match
// any publication or replacement pattern that is selected with LIKE.
const compressedMemoryMarkerPrefix = "memory_compressed."

// memoryCompressionEligible is false for a document that was compressed before,
// because compression is lossy, and for mirrors of cheat sheets and indexed
// files, whose replacement would detach them from their source.
func memoryCompressionEligible(ctx context.Context, stm *memory.SQLiteMemory, docID string) (bool, error) {
	for _, prefix := range []string{"cs_", "file_", "mm_"} {
		if strings.HasPrefix(docID, prefix) {
			return false, nil
		}
	}
	marker, err := stm.GetMemoryMaintenanceStateContext(ctx, compressedMemoryMarkerPrefix+docID)
	return err == nil && marker == "", err
}

func markMemoryCompressed(ctx context.Context, stm *memory.SQLiteMemory, docIDs ...string) error {
	for _, docID := range docIDs {
		if err := stm.SetMemoryMaintenanceStateContext(ctx, compressedMemoryMarkerPrefix+docID, "1"); err != nil {
			return err
		}
	}
	return nil
}
