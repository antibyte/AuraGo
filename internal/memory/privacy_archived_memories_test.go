package memory

import (
	"context"
	"path/filepath"
	"testing"
	"time"
)

// Automatic archiving is no decision by a person: "delete chat with memories"
// must remove those memories, with or without a stored document, also while
// embeddings are off.
func TestChatDeletionRemovesAutomaticallyArchivedMemories(t *testing.T) {
	for _, path := range []string{"durable_job", "embeddings_off", "compatibility_helper"} {
		t.Run(path, func(t *testing.T) {
			ctx := context.Background()
			cfg, _ := recoveryEmbeddingServer(t)
			store := openPrivacyJobsStore(t, filepath.Join(t.TempDir(), "memory.db"))
			kg := openPrivacyJobsGraph(t)
			cv := openRecoveryVectorDB(t, cfg, store)
			waitForRecovery(t, "startup check", cv.IsReady)

			const sessionID = "chat-archived"
			addPrivacyJobTranscript(t, store, sessionID)
			learn := func(content, session string) string {
				t.Helper()
				result, err := StoreAutomaticMemoryDocument(store, cv, "Fact", content, MemoryMetaUpdate{SourceType: "consolidation", SourceSessionID: session})
				if err != nil || len(result.CreatedIDs) != 1 {
					t.Fatalf("learn %q: result=%+v err=%v", content, result, err)
				}
				return result.CreatedIDs[0]
			}
			withDocument := learn("The user waters the roses on Monday.", sessionID)
			withoutDocument := learn("The user parks behind the bakery.", sessionID)
			edited := learn("The user likes green tea.", sessionID)
			active := learn("The user owns a red bicycle.", sessionID)
			if _, err := store.ArchiveMemoryMetaBatchContext(ctx, []string{withDocument, withoutDocument, edited}, "budget", "system"); err != nil {
				t.Fatal(err)
			}
			if err := cv.DeleteDocument(withoutDocument); err != nil {
				t.Fatal(err)
			}
			if _, err := cv.GetByID(withoutDocument); !IsVectorDocumentMissing(err, withoutDocument) {
				t.Fatalf("missing corpus document not recognised: %v", err)
			}
			if err := store.ApplyMemoryCurationActionContext(ctx, MemoryCurationAction{DocID: edited, Action: MemoryCurationActionArchive}, "admin", false); err != nil {
				t.Fatal(err)
			}
			if err := store.RegisterMemoryConflict(withDocument, active, "key", "old", "new", "test"); err != nil {
				t.Fatal(err)
			}
			for _, id := range []string{withDocument, withoutDocument, active} {
				for _, statement := range []string{
					`INSERT OR REPLACE INTO memory_expiry(doc_id,expires_at) VALUES(?,'2099-01-01 00:00:00')`,
					`INSERT OR REPLACE INTO memory_archive_cleanup(doc_id,expected_hash) VALUES(?,'hash')`,
					`INSERT INTO memory_usage_log(memory_id,memory_type) VALUES(?,'ltm')`,
				} {
					if _, err := store.db.Exec(statement, id); err != nil {
						t.Fatal(err)
					}
				}
			}

			cv.disabled.Store(path == "embeddings_off")
			if path != "compatibility_helper" {
				job, err := store.PrepareChatPrivacyDeletion(ctx, sessionID, cv, kg, true)
				if err != nil {
					t.Fatal(err)
				}
				if err := store.ProcessDuePrivacyDeletionJobs(ctx, cv, kg, time.Now().UTC().Add(time.Minute), 10); err != nil {
					t.Fatal(err)
				}
				job, err = store.GetPrivacyDeletionJob(ctx, job.DeletionJobID)
				if err != nil || job.DeletionStatus != PrivacyDeletionRetainedReview || job.DeletedCount != 3 || job.RetainedCount != 1 {
					t.Fatalf("job=%+v err=%v", job, err)
				}
			} else {
				report, err := store.DeleteChatSessionWithMemories(ctx, sessionID, cv, kg, true)
				if err != nil || report.DeletedMemories != 3 || report.RetainedMemories != 1 {
					t.Fatalf("report=%+v err=%v", report, err)
				}
			}

			for _, id := range []string{withDocument, withoutDocument, active} {
				var rows int
				if err := store.db.QueryRow(`SELECT (SELECT COUNT(*) FROM memory_meta WHERE doc_id=?1)
					+(SELECT COUNT(*) FROM memory_extraction_sources WHERE doc_id=?1)
					+(SELECT COUNT(*) FROM memory_usage_log WHERE memory_id=?1)
					+(SELECT COUNT(*) FROM memory_archive_identities WHERE doc_id=?1)
					+(SELECT COUNT(*) FROM memory_document_identities WHERE doc_id=?1)
					+(SELECT COUNT(*) FROM memory_archive_cleanup WHERE doc_id=?1)
					+(SELECT COUNT(*) FROM memory_expiry WHERE doc_id=?1)
					+(SELECT COUNT(*) FROM memory_conflicts WHERE doc_id_left=?1 OR doc_id_right=?1)
					+(SELECT COUNT(*) FROM memory_curation_events WHERE doc_id=?1)`, id).Scan(&rows); err != nil || rows != 0 {
					t.Fatalf("%s: rows left=%d err=%v", id, rows, err)
				}
				if _, err := cv.GetByID(id); !IsVectorDocumentMissing(err, id) {
					t.Fatalf("%s: document left: %v", id, err)
				}
			}
			if _, err := cv.GetByID(edited); err != nil {
				t.Fatalf("admin-edited memory lost its document: %v", err)
			}
			if _, err := store.GetMemoryMeta(edited); err != nil {
				t.Fatalf("admin-edited memory lost its metadata: %v", err)
			}
			cv.disabled.Store(false)
			learn("The user parks behind the bakery.", "later-chat")
		})
	}
}

func TestDeleteOrphanedMemoryMetaOnlyRemovesAccessTracking(t *testing.T) {
	ctx := context.Background()
	store := openPrivacyJobsStore(t, filepath.Join(t.TempDir(), "memory.db"))
	if err := store.UpsertMemoryMeta("tracked-only"); err != nil {
		t.Fatal(err)
	}
	addPrivacyJobOwnedMemory(t, store, "with-source", "chat")
	for id, want := range map[string]bool{"tracked-only": true, "with-source": false} {
		deleted, err := store.DeleteOrphanedMemoryMetaContext(ctx, id)
		if err != nil || deleted != want {
			t.Fatalf("%s: deleted=%v err=%v", id, deleted, err)
		}
	}
	if _, err := store.GetMemoryMeta("with-source"); err != nil {
		t.Fatalf("metadata with provenance was removed: %v", err)
	}
}
