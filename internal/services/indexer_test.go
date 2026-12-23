package services

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/memory"
)

func TestCleanupDeletedTrackedFilesKeepsUnseenExistingFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "kept.txt")
	if err := os.WriteFile(path, []byte("kept"), 0o644); err != nil {
		t.Fatal(err)
	}
	indexer := &FileIndexer{}
	if errs := indexer.cleanupDeletedTrackedFiles(dir, "file_index", []string{path}, map[string]struct{}{}, true); len(errs) != 0 {
		t.Fatalf("existing unseen file cleanup errors = %v", errs)
	}
}

type fakeIndexerVectorDB struct {
	mu           sync.Mutex
	storeOnce    sync.Once
	nextID       int
	deleted      []string
	stored       []string
	concepts     []string
	disabled     bool
	fingerprint  string
	storeErr     error
	storeStarted chan struct{}
	releaseStore chan struct{}
}

func (f *fakeIndexerVectorDB) StoreDocument(concept, content string) ([]string, error) {
	f.mu.Lock()
	f.nextID++
	docID := fmt.Sprintf("doc-%d", f.nextID)
	if f.storeStarted != nil {
		f.storeOnce.Do(func() { close(f.storeStarted) })
	}
	f.mu.Unlock()
	if f.releaseStore != nil {
		<-f.releaseStore
	}
	if f.storeErr != nil {
		return nil, f.storeErr
	}
	f.mu.Lock()
	f.stored = append(f.stored, content)
	f.concepts = append(f.concepts, concept)
	f.mu.Unlock()
	return []string{docID}, nil
}

func (f *fakeIndexerVectorDB) StoreDocumentInCollection(concept, content, collection string) ([]string, error) {
	return f.StoreDocument(concept, content)
}

func (f *fakeIndexerVectorDB) StoreDocumentWithEmbedding(concept, content string, embedding []float32) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.nextID++
	return fmt.Sprintf("doc-%d", f.nextID), nil
}

func (f *fakeIndexerVectorDB) StoreDocumentWithEmbeddingInCollection(concept, content string, embedding []float32, collection string) (string, error) {
	return f.StoreDocumentWithEmbedding(concept, content, embedding)
}

func (f *fakeIndexerVectorDB) StoreBatch(items []memory.ArchiveItem) ([]string, error) {
	return nil, nil
}

func (f *fakeIndexerVectorDB) SearchSimilar(query string, topK int, excludeCollections ...string) ([]string, []string, error) {
	return nil, nil, nil
}

func (f *fakeIndexerVectorDB) SearchMemoriesOnly(query string, topK int) ([]string, []string, error) {
	return nil, nil, nil
}

func (f *fakeIndexerVectorDB) GetByID(id string) (string, error) { return "", nil }
func (f *fakeIndexerVectorDB) GetByIDFromCollection(id, collection string) (string, error) {
	return "", nil
}

func (f *fakeIndexerVectorDB) DeleteDocument(id string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.deleted = append(f.deleted, id)
	return nil
}

func (f *fakeIndexerVectorDB) DeleteDocumentFromCollection(id, collection string) error {
	return f.DeleteDocument(id)
}

func (f *fakeIndexerVectorDB) Count() int       { return 0 }
func (f *fakeIndexerVectorDB) IsDisabled() bool { return f.disabled }
func (f *fakeIndexerVectorDB) IsReady() bool    { return true }
func (f *fakeIndexerVectorDB) Close() error     { return nil }
func (f *fakeIndexerVectorDB) EmbeddingFingerprint() string {
	return f.fingerprint
}

func (f *fakeIndexerVectorDB) StoreCheatsheet(id, name, content string, attachments ...string) error {
	return nil
}

func (f *fakeIndexerVectorDB) DeleteCheatsheet(id string) error {
	return nil
}

func (f *fakeIndexerVectorDB) RegisterCollections(collections []string) {}

func TestFileIndexerIndexFileUsesPersistedArchiveMetadata(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()
	dir := t.TempDir()
	path := filepath.Join(dir, "manual.txt")
	if err := os.WriteFile(path, []byte("GPU setup uses Vulkan for local inference."), 0o640); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	vdb := &fakeIndexerVectorDB{}
	indexer := NewFileIndexer(cfg, &sync.RWMutex{}, vdb, stm, logger)

	result, err := indexer.IndexFile(context.Background(), cfg.Indexing.Directories[0], path, map[string]string{
		"archive_document_id": "kdoc-index",
		"archive_title":       "Vulkan Manual",
		"archive_tags":        "gpu, docs",
	})
	if err != nil {
		t.Fatalf("IndexFile: %v", err)
	}
	if !result.Indexed || result.ChunkCount != 1 || len(result.DocumentIDs) != 1 {
		t.Fatalf("IndexFile result = %+v", result)
	}
	vdb.mu.Lock()
	if len(vdb.concepts) != 1 || !strings.Contains(vdb.concepts[0], "Vulkan Manual") || !strings.Contains(vdb.concepts[0], "gpu, docs") {
		t.Fatalf("stored concepts = %+v", vdb.concepts)
	}
	vdb.mu.Unlock()

	metadata, err := stm.GetFileIndexMetadata(path, IndexerCollection)
	if err != nil {
		t.Fatalf("GetFileIndexMetadata: %v", err)
	}
	if metadata["archive_document_id"] != "kdoc-index" || metadata["archive_title"] != "Vulkan Manual" {
		t.Fatalf("file metadata = %+v", metadata)
	}

	repeated, err := indexer.IndexFile(context.Background(), cfg.Indexing.Directories[0], path, nil)
	if err != nil {
		t.Fatalf("idempotent IndexFile: %v", err)
	}
	if !repeated.Indexed || repeated.ChunkCount != 1 || len(repeated.DocumentIDs) != 1 {
		t.Fatalf("idempotent IndexFile result = %+v", repeated)
	}
	vdb.mu.Lock()
	defer vdb.mu.Unlock()
	if len(vdb.stored) != 1 {
		t.Fatalf("idempotent IndexFile stored %d copies, want 1", len(vdb.stored))
	}
}

func TestFileIndexerIndexFileDoesNotTraverseSiblingFiles(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	target := filepath.Join(dir, "target.txt")
	sibling := filepath.Join(dir, "sibling.txt")
	if err := os.WriteFile(target, []byte("target-only content"), 0o640); err != nil {
		t.Fatalf("WriteFile target: %v", err)
	}
	if err := os.WriteFile(sibling, []byte("sibling content must remain untouched"), 0o640); err != nil {
		t.Fatalf("WriteFile sibling: %v", err)
	}
	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	vdb := &fakeIndexerVectorDB{}
	indexer := NewFileIndexer(cfg, &sync.RWMutex{}, vdb, stm, logger)

	result, err := indexer.IndexFile(context.Background(), cfg.Indexing.Directories[0], target, nil)
	if err != nil {
		t.Fatalf("IndexFile: %v", err)
	}
	if !result.Indexed {
		t.Fatalf("IndexFile result = %+v", result)
	}
	vdb.mu.Lock()
	if !reflect.DeepEqual(vdb.stored, []string{"target-only content"}) {
		t.Fatalf("stored content = %+v, want only target", vdb.stored)
	}
	vdb.mu.Unlock()
	siblingIDs, err := stm.GetFileEmbeddingDocIDs(sibling, IndexerCollection)
	if err != nil {
		t.Fatalf("GetFileEmbeddingDocIDs sibling: %v", err)
	}
	if len(siblingIDs) != 0 {
		t.Fatalf("sibling document IDs = %v, want none", siblingIDs)
	}
}

func TestFileIndexerIndexFileRejectsWhitespaceOnlyContent(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "empty.txt")
	if err := os.WriteFile(path, []byte(" \r\n\t "), 0o640); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	vdb := &fakeIndexerVectorDB{}
	indexer := NewFileIndexer(cfg, &sync.RWMutex{}, vdb, stm, logger)

	result, err := indexer.IndexFile(context.Background(), cfg.Indexing.Directories[0], path, nil)
	if !errors.Is(err, ErrNoIndexableContent) {
		t.Fatalf("IndexFile error = %v, want ErrNoIndexableContent", err)
	}
	if result.Indexed || result.ChunkCount != 0 || len(result.DocumentIDs) != 0 {
		t.Fatalf("IndexFile result = %+v, want no indexed documents", result)
	}
	vdb.mu.Lock()
	defer vdb.mu.Unlock()
	if len(vdb.stored) != 0 {
		t.Fatalf("whitespace content reached vector store: %+v", vdb.stored)
	}
}

func TestFileIndexerIndexFileRemovesStaleVectorsWhenContentBecomesEmpty(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "emptied.txt")
	if err := os.WriteFile(path, []byte("previously indexable content"), 0o640); err != nil {
		t.Fatalf("WriteFile initial: %v", err)
	}
	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	vdb := &fakeIndexerVectorDB{}
	indexer := NewFileIndexer(cfg, &sync.RWMutex{}, vdb, stm, logger)
	if _, err := indexer.IndexFile(context.Background(), cfg.Indexing.Directories[0], path, nil); err != nil {
		t.Fatalf("initial IndexFile: %v", err)
	}
	if err := os.WriteFile(path, []byte(" \r\n\t "), 0o640); err != nil {
		t.Fatalf("WriteFile empty replacement: %v", err)
	}

	if _, err := indexer.IndexFile(context.Background(), cfg.Indexing.Directories[0], path, nil); !errors.Is(err, ErrNoIndexableContent) {
		t.Fatalf("empty replacement error = %v, want ErrNoIndexableContent", err)
	}
	vdb.mu.Lock()
	if !reflect.DeepEqual(vdb.deleted, []string{"doc-1"}) {
		t.Fatalf("deleted vector IDs = %v, want [doc-1]", vdb.deleted)
	}
	vdb.mu.Unlock()
	docIDs, err := stm.GetFileEmbeddingDocIDs(path, IndexerCollection)
	if err != nil {
		t.Fatalf("GetFileEmbeddingDocIDs: %v", err)
	}
	if len(docIDs) != 0 {
		t.Fatalf("stale document IDs remain: %v", docIDs)
	}
}

func TestFileIndexerIndexFileGateWaitHonorsContext(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "waiting.txt")
	if err := os.WriteFile(path, []byte("indexable content"), 0o640); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	indexer := NewFileIndexer(cfg, &sync.RWMutex{}, &fakeIndexerVectorDB{}, stm, logger)
	if err := indexer.acquireScanGate(context.Background()); err != nil {
		t.Fatalf("acquireScanGate: %v", err)
	}
	defer indexer.releaseScanGate()

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() {
		_, indexErr := indexer.IndexFile(ctx, cfg.Indexing.Directories[0], path, nil)
		done <- indexErr
	}()
	cancel()

	select {
	case indexErr := <-done:
		if !errors.Is(indexErr, context.Canceled) {
			t.Fatalf("IndexFile error = %v, want context.Canceled", indexErr)
		}
	case <-time.After(time.Second):
		t.Fatal("IndexFile did not stop waiting after context cancellation")
	}
}

func TestFileIndexerIndexFileRollsBackVectorsWhenTrackingFails(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	dir := t.TempDir()
	path := filepath.Join(dir, "tracking-failure.txt")
	if err := os.WriteFile(path, []byte("content stored before tracking fails"), 0o640); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	vdb := &fakeIndexerVectorDB{
		storeStarted: make(chan struct{}),
		releaseStore: make(chan struct{}),
	}
	indexer := NewFileIndexer(cfg, &sync.RWMutex{}, vdb, stm, logger)

	done := make(chan error, 1)
	go func() {
		_, indexErr := indexer.IndexFile(context.Background(), cfg.Indexing.Directories[0], path, map[string]string{
			"archive_document_id": "kdoc-tracking-failure",
		})
		done <- indexErr
	}()
	select {
	case <-vdb.storeStarted:
	case <-time.After(time.Second):
		t.Fatal("vector store did not start")
	}
	if err := stm.Close(); err != nil {
		t.Fatalf("Close SQLite memory: %v", err)
	}
	close(vdb.releaseStore)

	select {
	case indexErr := <-done:
		if indexErr == nil {
			t.Fatal("IndexFile succeeded after tracking database was closed")
		}
	case <-time.After(time.Second):
		t.Fatal("IndexFile did not return after tracking failure")
	}
	vdb.mu.Lock()
	defer vdb.mu.Unlock()
	if len(vdb.deleted) != 0 {
		t.Fatalf("unknown-ownership vectors were deleted: %v", vdb.deleted)
	}
}

func TestFileIndexerReplacesTrackedEmbeddingsOnReindex(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "note.txt")
	if err := os.WriteFile(path, []byte("first version"), 0644); err != nil {
		t.Fatalf("WriteFile first version: %v", err)
	}
	firstMod := time.Now().UTC().Add(-2 * time.Minute).Truncate(time.Second)
	if err := os.Chtimes(path, firstMod, firstMod); err != nil {
		t.Fatalf("Chtimes first version: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfg.Indexing.PollIntervalSeconds = 60

	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	_, indexed, errs := fi.scanDirectory(context.Background(), dir, "file_index")
	if indexed != 1 {
		t.Fatalf("first scan indexed = %d, want 1", indexed)
	}
	if len(errs) != 0 {
		t.Fatalf("first scan errors = %v", errs)
	}

	firstIDs, err := stm.GetFileEmbeddingDocIDs(path, "file_index")
	if err != nil {
		t.Fatalf("GetFileEmbeddingDocIDs first: %v", err)
	}
	if !reflect.DeepEqual(firstIDs, []string{"doc-1"}) {
		t.Fatalf("first tracked IDs = %v, want [doc-1]", firstIDs)
	}

	if err := os.WriteFile(path, []byte("second version"), 0644); err != nil {
		t.Fatalf("WriteFile second version: %v", err)
	}
	secondMod := firstMod.Add(2 * time.Minute)
	if err := os.Chtimes(path, secondMod, secondMod); err != nil {
		t.Fatalf("Chtimes second version: %v", err)
	}

	_, indexed, errs = fi.scanDirectory(context.Background(), dir, "file_index")
	if indexed != 1 {
		t.Fatalf("second scan indexed = %d, want 1", indexed)
	}
	if len(errs) != 0 {
		t.Fatalf("second scan errors = %v", errs)
	}

	if len(vdb.deleted) != 0 {
		t.Fatalf("unknown-ownership vectors were deleted: %v", vdb.deleted)
	}

	secondIDs, err := stm.GetFileEmbeddingDocIDs(path, "file_index")
	if err != nil {
		t.Fatalf("GetFileEmbeddingDocIDs second: %v", err)
	}
	if !reflect.DeepEqual(secondIDs, []string{"doc-2"}) {
		t.Fatalf("second tracked IDs = %v, want [doc-2]", secondIDs)
	}
}

func TestFileIndexerReindexesWhenContentChangesWithSameModTime(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "note.txt")
	modTime := time.Now().UTC().Add(-2 * time.Minute).Truncate(time.Second)
	if err := os.WriteFile(path, []byte("first version"), 0644); err != nil {
		t.Fatalf("WriteFile first version: %v", err)
	}
	if err := os.Chtimes(path, modTime, modTime); err != nil {
		t.Fatalf("Chtimes first version: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}

	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	_, indexed, errs := fi.scanDirectory(context.Background(), dir, "file_index")
	if indexed != 1 {
		t.Fatalf("first scan indexed = %d, want 1", indexed)
	}
	if len(errs) != 0 {
		t.Fatalf("first scan errors = %v", errs)
	}

	if err := os.WriteFile(path, []byte("second version with same timestamp"), 0644); err != nil {
		t.Fatalf("WriteFile second version: %v", err)
	}
	if err := os.Chtimes(path, modTime, modTime); err != nil {
		t.Fatalf("Chtimes second version: %v", err)
	}

	_, indexed, errs = fi.scanDirectory(context.Background(), dir, "file_index")
	if indexed != 1 {
		t.Fatalf("second scan indexed = %d, want 1", indexed)
	}
	if len(errs) != 0 {
		t.Fatalf("second scan errors = %v", errs)
	}
	if len(vdb.deleted) != 0 {
		t.Fatalf("unknown-ownership vectors were deleted: %v", vdb.deleted)
	}
}

func TestFileIndexerReindexesWhenEmbeddingFingerprintChanges(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "note.txt")
	modTime := time.Now().UTC().Add(-2 * time.Minute).Truncate(time.Second)
	if err := os.WriteFile(path, []byte("same content"), 0644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	if err := os.Chtimes(path, modTime, modTime); err != nil {
		t.Fatalf("Chtimes: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}

	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{fingerprint: "provider|old-model"}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	_, indexed, errs := fi.scanDirectory(context.Background(), dir, "file_index")
	if indexed != 1 || len(errs) != 0 {
		t.Fatalf("first scan indexed=%d errors=%v", indexed, errs)
	}

	vdb.fingerprint = "provider|new-model"
	_, indexed, errs = fi.scanDirectory(context.Background(), dir, "file_index")
	if indexed != 1 || len(errs) != 0 {
		t.Fatalf("second scan indexed=%d errors=%v", indexed, errs)
	}
	if len(vdb.deleted) != 0 {
		t.Fatalf("unknown-ownership vectors were deleted: %v", vdb.deleted)
	}
}

func TestFileIndexerMultimodalEmbedderCacheKeyIncludesAPIKey(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	cfg := &config.Config{}
	cfg.Embeddings.BaseURL = "https://example.test/v1"
	cfg.Embeddings.Model = "embed-model"
	cfg.Embeddings.MultimodalFormat = "image"
	cfg.Embeddings.ProviderType = "openai"
	cfg.Embeddings.APIKey = "first-key"
	cfgMu := &sync.RWMutex{}
	fi := NewFileIndexer(cfg, cfgMu, &fakeIndexerVectorDB{}, nil, logger)

	first := fi.getMultimodalEmbedder()
	if first == nil {
		t.Fatal("first embedder is nil")
	}

	cfgMu.Lock()
	cfg.Embeddings.APIKey = "second-key"
	cfgMu.Unlock()

	second := fi.getMultimodalEmbedder()
	if second == nil {
		t.Fatal("second embedder is nil")
	}
	if first == second {
		t.Fatal("expected API key rotation to create a new multimodal embedder")
	}
}

func TestFileIndexerRemovesEmbeddingsForDeletedFiles(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "note.txt")
	if err := os.WriteFile(path, []byte("keep me indexed"), 0644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	modTime := time.Now().UTC().Add(-time.Minute).Truncate(time.Second)
	if err := os.Chtimes(path, modTime, modTime); err != nil {
		t.Fatalf("Chtimes: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfg.Indexing.PollIntervalSeconds = 60

	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	_, indexed, errs := fi.scanDirectory(context.Background(), dir, "file_index")
	if indexed != 1 {
		t.Fatalf("initial scan indexed = %d, want 1", indexed)
	}
	if len(errs) != 0 {
		t.Fatalf("initial scan errors = %v", errs)
	}

	if err := os.Remove(path); err != nil {
		t.Fatalf("Remove indexed file: %v", err)
	}

	total, indexed, errs := fi.scanDirectory(context.Background(), dir, "file_index")
	if total != 0 {
		t.Fatalf("deleted-file scan total = %d, want 0", total)
	}
	if indexed != 0 {
		t.Fatalf("deleted-file scan indexed = %d, want 0", indexed)
	}
	if len(errs) != 0 {
		t.Fatalf("deleted-file scan errors = %v", errs)
	}

	if !reflect.DeepEqual(vdb.deleted, []string{"doc-1"}) {
		t.Fatalf("deleted docs = %v, want [doc-1]", vdb.deleted)
	}

	docIDs, err := stm.GetFileEmbeddingDocIDs(path, "file_index")
	if err != nil {
		t.Fatalf("GetFileEmbeddingDocIDs after delete: %v", err)
	}
	if len(docIDs) != 0 {
		t.Fatalf("expected tracked IDs removed after file delete, got %v", docIDs)
	}

	lastIndexed, err := stm.GetFileIndex(path, "file_index")
	if err != nil {
		t.Fatalf("GetFileIndex after delete: %v", err)
	}
	if !lastIndexed.IsZero() {
		t.Fatalf("expected file index removed after file delete, got %v", lastIndexed)
	}
}

func TestFileIndexerSkipsSymlinkFilesAndCleansTrackedPath(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	outsideDir := t.TempDir()
	target := filepath.Join(outsideDir, "outside.txt")
	if err := os.WriteFile(target, []byte("do not index via symlink"), 0o644); err != nil {
		t.Fatalf("WriteFile target: %v", err)
	}
	linkPath := filepath.Join(dir, "linked.txt")
	if err := os.Symlink(target, linkPath); err != nil {
		t.Skipf("symlink creation unavailable: %v", err)
	}
	if err := stm.UpdateFileIndexWithDocsAndState(linkPath, IndexerCollection, time.Now().UTC(), "old-hash", "old-fingerprint", []string{"old-doc"}); err != nil {
		t.Fatalf("UpdateFileIndexWithDocsAndState: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	counted, countErrs := fi.countIndexableFiles(context.Background(), dir)
	if counted != 0 || len(countErrs) != 0 {
		t.Fatalf("countIndexableFiles counted=%d errors=%v, want counted=0 errors=[]", counted, countErrs)
	}

	total, indexed, errs := fi.scanDirectory(context.Background(), dir, IndexerCollection)
	if total != 0 || indexed != 0 || len(errs) != 0 {
		t.Fatalf("scan total=%d indexed=%d errors=%v, want all zero", total, indexed, errs)
	}
	if !reflect.DeepEqual(vdb.deleted, []string{"old-doc"}) {
		t.Fatalf("deleted docs = %v, want [old-doc]", vdb.deleted)
	}
	paths, err := stm.ListIndexedFiles(IndexerCollection)
	if err != nil {
		t.Fatalf("ListIndexedFiles: %v", err)
	}
	if len(paths) != 0 {
		t.Fatalf("tracked files after symlink cleanup = %v, want none", paths)
	}
}

func TestFileIndexerRecordsDisabledVectorDBScanStatus(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "note.txt"), []byte("index me"), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfgMu := &sync.RWMutex{}
	fi := NewFileIndexer(cfg, cfgMu, &fakeIndexerVectorDB{disabled: true}, stm, logger)

	fi.scan(context.Background())

	status := fi.Status()
	if status.LastScanAt.IsZero() {
		t.Fatal("expected disabled VectorDB scan to update LastScanAt")
	}
	if status.TotalFiles != 1 {
		t.Fatalf("TotalFiles = %d, want 1", status.TotalFiles)
	}
	if status.IndexedFiles != 0 {
		t.Fatalf("IndexedFiles = %d, want 0", status.IndexedFiles)
	}
	if len(status.Errors) == 0 || !strings.Contains(strings.ToLower(status.Errors[0]), "embedding") {
		t.Fatalf("Errors = %v, want embedding pipeline explanation", status.Errors)
	}
}

func tinyIndexerJPEG(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	img.Set(0, 0, color.RGBA{R: 12, G: 34, B: 56, A: 255})
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: 90}); err != nil {
		t.Fatalf("encode jpeg: %v", err)
	}
	return buf.Bytes()
}

func TestFileIndexerSkipsUnchangedImageBeforeVisionCall(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	var calls atomic.Int32
	visionSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"same image description"}}],"usage":{"prompt_tokens":1,"completion_tokens":2}}`))
	}))
	defer visionSrv.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "photo.jpg")
	if err := os.WriteFile(path, tinyIndexerJPEG(t), 0o644); err != nil {
		t.Fatalf("WriteFile image: %v", err)
	}
	modTime := time.Now().UTC().Add(-time.Minute).Truncate(time.Second)
	if err := os.Chtimes(path, modTime, modTime); err != nil {
		t.Fatalf("Chtimes image: %v", err)
	}

	cfg := &config.Config{}
	cfg.Directories.WorkspaceDir = dir
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir, AllowMediaAnalysis: true}}
	cfg.Indexing.Extensions = []string{".jpg"}
	cfg.Indexing.IndexImages = true
	cfg.Vision.BaseURL = visionSrv.URL
	cfg.Vision.APIKey = "vision-key"
	cfg.Vision.Model = "vision-model"
	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	_, indexed, errs := fi.scanDirectory(context.Background(), dir, IndexerCollection)
	if indexed != 1 || len(errs) != 0 {
		t.Fatalf("first scan indexed=%d errors=%v, want indexed=1 errors=[]", indexed, errs)
	}
	if got := calls.Load(); got != 1 {
		t.Fatalf("vision calls after first scan = %d, want 1", got)
	}

	touchedModTime := modTime.Add(time.Minute)
	if err := os.Chtimes(path, touchedModTime, touchedModTime); err != nil {
		t.Fatalf("Chtimes touched image: %v", err)
	}

	_, indexed, errs = fi.scanDirectory(context.Background(), dir, IndexerCollection)
	if indexed != 0 || len(errs) != 0 {
		t.Fatalf("second scan indexed=%d errors=%v, want indexed=0 errors=[]", indexed, errs)
	}
	if got := calls.Load(); got != 1 {
		t.Fatalf("vision calls after unchanged second scan = %d, want 1", got)
	}
}

func TestFileIndexerSkipsLocalImagesForAgnesVision(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "photo.jpg")
	if err := os.WriteFile(path, []byte("local image bytes"), 0o644); err != nil {
		t.Fatal(err)
	}

	cfg := &config.Config{}
	cfg.Directories.WorkspaceDir = dir
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir, AllowMediaAnalysis: true}}
	cfg.Indexing.Extensions = []string{".jpg"}
	cfg.Indexing.IndexImages = true
	cfg.Vision.ProviderType = "agnes"
	cfg.Vision.APIKey = "unused"
	vdb := &fakeIndexerVectorDB{}
	fi := NewFileIndexer(cfg, &sync.RWMutex{}, vdb, stm, logger)

	total, indexed, errs := fi.scanDirectory(context.Background(), dir, IndexerCollection)
	if total != 1 || indexed != 0 || len(errs) != 0 {
		t.Fatalf("scan result total=%d indexed=%d errors=%v", total, indexed, errs)
	}
	vdb.mu.Lock()
	defer vdb.mu.Unlock()
	if len(vdb.stored) != 0 {
		t.Fatalf("Agnes local image was sent to indexing pipeline: %#v", vdb.stored)
	}
}

func TestFileIndexerSkipsOverlappingScans(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "note.txt"), []byte("index me once"), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfg.Indexing.PollIntervalSeconds = 60
	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{storeStarted: make(chan struct{}), releaseStore: make(chan struct{})}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	done := make(chan struct{})
	go func() {
		fi.scan(context.Background())
		close(done)
	}()

	select {
	case <-vdb.storeStarted:
	case <-time.After(time.Second):
		t.Fatal("first scan did not start storing")
	}

	fi.scan(context.Background())
	vdb.mu.Lock()
	storedWhileBlocked := vdb.nextID
	vdb.mu.Unlock()
	if storedWhileBlocked != 1 {
		t.Fatalf("stored docs while first scan blocked = %d, want 1", storedWhileBlocked)
	}

	close(vdb.releaseStore)
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("first scan did not finish")
	}
}

func TestFileIndexerStartReturnsBeforeInitialScanCompletes(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "note.txt"), []byte("index me slowly"), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfg.Indexing.PollIntervalSeconds = 60
	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{storeStarted: make(chan struct{}), releaseStore: make(chan struct{})}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	startReturned := make(chan struct{})
	go func() {
		fi.Start(context.Background())
		close(startReturned)
	}()

	select {
	case <-startReturned:
	case <-time.After(100 * time.Millisecond):
		blocked := true
		close(vdb.releaseStore)
		select {
		case <-startReturned:
		case <-time.After(time.Second):
			t.Fatal("Start did not return after releasing the blocked scan")
		}
		fi.Stop()
		if blocked {
			t.Fatal("Start blocked on the initial scan")
		}
	}

	select {
	case <-vdb.storeStarted:
	case <-time.After(time.Second):
		close(vdb.releaseStore)
		t.Fatal("initial scan did not start asynchronously")
	}
	close(vdb.releaseStore)
	fi.Stop()
}

func TestFileIndexerStopWaitsForInFlightScan(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "note.txt"), []byte("index me slowly"), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfg.Indexing.PollIntervalSeconds = 60
	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{storeStarted: make(chan struct{}), releaseStore: make(chan struct{})}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)
	startReturned := make(chan struct{})
	go func() {
		fi.Start(context.Background())
		close(startReturned)
	}()

	select {
	case <-vdb.storeStarted:
	case <-time.After(time.Second):
		close(vdb.releaseStore)
		t.Fatal("initial scan did not start")
	}

	select {
	case <-startReturned:
	case <-time.After(100 * time.Millisecond):
		close(vdb.releaseStore)
		select {
		case <-startReturned:
		case <-time.After(time.Second):
			t.Fatal("Start did not return after releasing the blocked scan")
		}
		t.Fatal("Start blocked on the initial scan")
	}

	stopReturned := make(chan struct{})
	go func() {
		fi.Stop()
		close(stopReturned)
	}()

	select {
	case <-stopReturned:
		close(vdb.releaseStore)
		t.Fatal("Stop returned before the in-flight scan completed")
	case <-time.After(50 * time.Millisecond):
	}

	close(vdb.releaseStore)
	select {
	case <-stopReturned:
	case <-time.After(time.Second):
		t.Fatal("Stop did not return after the scan was released")
	}
}

func TestFileIndexerStartIsIdempotent(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "note.txt"), []byte("index once"), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfg.Indexing.PollIntervalSeconds = 60
	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{storeStarted: make(chan struct{}), releaseStore: make(chan struct{})}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	fi.Start(ctx)
	fi.Start(ctx)

	select {
	case <-vdb.storeStarted:
	case <-time.After(time.Second):
		close(vdb.releaseStore)
		t.Fatal("initial scan did not start")
	}
	close(vdb.releaseStore)

	if !fi.Stop() {
		t.Fatal("Stop returned false after a single active runner")
	}
	vdb.mu.Lock()
	stored := vdb.nextID
	vdb.mu.Unlock()
	if stored != 1 {
		t.Fatalf("stored docs = %d, want 1 with idempotent Start", stored)
	}
}

func TestFileIndexerStopCancelsRetryBackoff(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "note.txt"), []byte("retry then stop"), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfg.Indexing.PollIntervalSeconds = 60
	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{
		storeStarted: make(chan struct{}),
		storeErr:     fmt.Errorf("rate limit exceeded"),
	}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	fi.Start(context.Background())
	select {
	case <-vdb.storeStarted:
	case <-time.After(time.Second):
		t.Fatal("initial store attempt did not start")
	}

	start := time.Now()
	if !fi.Stop() {
		t.Fatal("Stop returned false, want true after canceling retry backoff")
	}
	if elapsed := time.Since(start); elapsed > 200*time.Millisecond {
		t.Fatalf("Stop took %v, want retry backoff canceled promptly", elapsed)
	}
}

func TestFileIndexerCleanupDirectoryRemovesTrackedFiles(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "note.txt")
	if err := os.WriteFile(path, []byte("remove me from the index"), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	_, indexed, errs := fi.scanDirectory(context.Background(), dir, IndexerCollection)
	if indexed != 1 || len(errs) != 0 {
		t.Fatalf("scan indexed=%d errors=%v, want indexed=1 errors=[]", indexed, errs)
	}

	cleanupErrors := fi.CleanupDirectory(config.IndexingDirectory{Path: dir})
	if len(cleanupErrors) != 0 {
		t.Fatalf("CleanupDirectory errors = %v", cleanupErrors)
	}
	if !reflect.DeepEqual(vdb.deleted, []string{"doc-1"}) {
		t.Fatalf("deleted docs = %v, want [doc-1]", vdb.deleted)
	}
	ids, err := stm.GetFileEmbeddingDocIDs(path, IndexerCollection)
	if err != nil {
		t.Fatalf("GetFileEmbeddingDocIDs: %v", err)
	}
	if len(ids) != 0 {
		t.Fatalf("tracked IDs after cleanup = %v, want none", ids)
	}
}

func TestFileIndexerReindexesWhenFullContentChangesBeyondIndexedLimit(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "large.txt")
	prefix := strings.Repeat("a", maxIndexedContentBytes+1024)
	modTime := time.Now().UTC().Add(-time.Minute).Truncate(time.Second)
	if err := os.WriteFile(path, []byte(prefix+"first-tail"), 0o644); err != nil {
		t.Fatalf("WriteFile first version: %v", err)
	}
	if err := os.Chtimes(path, modTime, modTime); err != nil {
		t.Fatalf("Chtimes first version: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	_, indexed, errs := fi.scanDirectory(context.Background(), dir, IndexerCollection)
	if indexed != 1 || len(errs) != 0 {
		t.Fatalf("first scan indexed=%d errors=%v, want indexed=1 errors=[]", indexed, errs)
	}

	if err := os.WriteFile(path, []byte(prefix+"second-tail"), 0o644); err != nil {
		t.Fatalf("WriteFile second version: %v", err)
	}
	if err := os.Chtimes(path, modTime, modTime); err != nil {
		t.Fatalf("Chtimes second version: %v", err)
	}

	_, indexed, errs = fi.scanDirectory(context.Background(), dir, IndexerCollection)
	if indexed != 1 || len(errs) != 0 {
		t.Fatalf("second scan indexed=%d errors=%v, want indexed=1 errors=[] for full-content hash change", indexed, errs)
	}
}

func TestFileIndexerPassesFullTextContentToVectorDB(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "large.txt")
	tail := "needle-tail-beyond-old-limit"
	content := strings.Repeat("a", maxIndexedContentBytes+1024) + tail
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfg.Indexing.Chunking.Strategy = "recursive"
	cfg.Indexing.Chunking.MaxChars = 3500
	cfg.Indexing.Chunking.OverlapChars = 200
	cfg.Indexing.Chunking.MaxChunksPerFile = 200

	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	_, indexed, errs := fi.scanDirectory(context.Background(), dir, IndexerCollection)
	if indexed != 1 || len(errs) != 0 {
		t.Fatalf("scan indexed=%d errors=%v, want indexed=1 errors=[]", indexed, errs)
	}

	vdb.mu.Lock()
	defer vdb.mu.Unlock()
	if len(vdb.stored) != 1 {
		t.Fatalf("stored contents = %d, want 1", len(vdb.stored))
	}
	if !strings.Contains(vdb.stored[0], tail) {
		t.Fatalf("stored content missing tail beyond old 500KB limit")
	}
}

func TestFileIndexerReindexesWhenChunkingFingerprintChanges(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "note.txt")
	if err := os.WriteFile(path, []byte("same content, different chunking config"), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	modTime := time.Now().UTC().Add(-time.Minute).Truncate(time.Second)
	if err := os.Chtimes(path, modTime, modTime); err != nil {
		t.Fatalf("Chtimes: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfg.Indexing.Chunking.Strategy = "legacy"
	cfg.Indexing.Chunking.MaxChars = 3500
	cfg.Indexing.Chunking.OverlapChars = 200
	cfg.Indexing.Chunking.MaxChunksPerFile = 200

	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	_, indexed, errs := fi.scanDirectory(context.Background(), dir, IndexerCollection)
	if indexed != 1 || len(errs) != 0 {
		t.Fatalf("first scan indexed=%d errors=%v, want indexed=1 errors=[]", indexed, errs)
	}

	cfgMu.Lock()
	cfg.Indexing.Chunking.Strategy = "recursive"
	cfgMu.Unlock()

	_, indexed, errs = fi.scanDirectory(context.Background(), dir, IndexerCollection)
	if indexed != 1 || len(errs) != 0 {
		t.Fatalf("second scan indexed=%d errors=%v, want indexed=1 errors=[] after chunking fingerprint change", indexed, errs)
	}
}

func TestFileIndexerSkipsDocumentWhenExtractionFails(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "broken.pdf")
	if err := os.WriteFile(path, []byte("not a valid PDF but definitely raw bytes"), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".pdf"}
	cfgMu := &sync.RWMutex{}
	vdb := &fakeIndexerVectorDB{}
	fi := NewFileIndexer(cfg, cfgMu, vdb, stm, logger)

	total, indexed, errs := fi.scanDirectory(context.Background(), dir, IndexerCollection)
	if total != 1 {
		t.Fatalf("total = %d, want 1", total)
	}
	if indexed != 0 {
		t.Fatalf("indexed = %d, want 0", indexed)
	}
	if len(errs) == 0 || !strings.Contains(errs[0], "text extraction error") {
		t.Fatalf("errors = %v, want text extraction error", errs)
	}
	vdb.mu.Lock()
	stored := vdb.nextID
	vdb.mu.Unlock()
	if stored != 0 {
		t.Fatalf("stored docs = %d, want 0", stored)
	}
}

func TestFileIndexerTriggersKGSyncForIndexedFiles(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	dir := t.TempDir()
	path := filepath.Join(dir, "note.txt")
	if err := os.WriteFile(path, []byte("Proxmox runs the home lab services."), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}

	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	cfg.Tools.KnowledgeGraph.Enabled = true
	cfg.Tools.KnowledgeGraph.AutoExtraction = true

	cfgMu := &sync.RWMutex{}
	fi := NewFileIndexer(cfg, cfgMu, &fakeIndexerVectorDB{}, stm, logger)

	synced := make(chan string, 1)
	syncer := NewFileKGSyncer(cfg, logger, nil, nil, stm, nil)
	syncer.syncFile = func(path, collection string, opts FileKGSyncOptions) FileKGSyncResult {
		synced <- path + "|" + collection
		return FileKGSyncResult{FilesProcessed: 1}
	}
	fi.SetKGSyncer(syncer)

	_, indexed, errs := fi.scanDirectory(context.Background(), dir, IndexerCollection)
	if indexed != 1 {
		t.Fatalf("scan indexed = %d, want 1", indexed)
	}
	if len(errs) != 0 {
		t.Fatalf("scan errors = %v", errs)
	}

	select {
	case got := <-synced:
		want := path + "|" + IndexerCollection
		if got != want {
			t.Fatalf("synced = %q, want %q", got, want)
		}
	case <-time.After(time.Second):
		t.Fatal("expected file indexer to trigger KG sync for indexed file")
	}
}

func TestShouldRetryIndexingErr(t *testing.T) {
	tests := []struct {
		name string
		err  error
		want bool
	}{
		{"nil error", nil, false},
		{"rate limit error", fmt.Errorf("rate limit exceeded"), true},
		{"too many requests", fmt.Errorf("too many requests"), true},
		{"429 in message", fmt.Errorf("request failed with 429"), true},
		{"5xx http error", fmt.Errorf("http 500 internal server error"), true},
		{"context deadline", context.DeadlineExceeded, true},
		{"permanent error", fmt.Errorf("file not found"), false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := shouldRetryIndexingErr(tt.err)
			if got != tt.want {
				t.Errorf("shouldRetryIndexingErr(%v) = %v, want %v", tt.err, got, tt.want)
			}
		})
	}
}

// Errors of a directory scan are returned to the caller and shown in the UI, so
// they are scrubbed like the log lines of the same failure.
func TestFileIndexerScanDirectoryScrubsCollectedErrors(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()

	const secret = "hunter2hunter2xyz"
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "password="+secret+".png"), []byte("fake"), 0o644); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir, AllowMediaAnalysis: true}}
	cfg.Indexing.PollIntervalSeconds = 60
	cfg.Embeddings.Multimodal = true
	// An endpoint that cannot be used makes the multimodal embedding of the image fail.
	cfg.Embeddings.BaseURL = "http://[::1/v1?key=" + secret
	cfg.Embeddings.Model = "embed-model"
	cfg.Embeddings.ProviderType = "openai"
	fi := NewFileIndexer(cfg, &sync.RWMutex{}, &fakeIndexerVectorDB{}, stm, logger)

	_, indexed, errs := fi.scanDirectory(context.Background(), dir, "file_index")
	if indexed != 0 || len(errs) != 1 {
		t.Fatalf("scan indexed=%d errors=%v, want the image to fail with one error", indexed, errs)
	}
	if strings.Contains(errs[0], secret) || strings.Contains(errs[0], "key=") {
		t.Fatalf("collected error is not scrubbed: %s", errs[0])
	}
}

func TestFileIndexerKeepsIndexOfUnavailableFolder(t *testing.T) {
	var logs bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logs, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", slog.New(slog.NewTextHandler(io.Discard, nil)))
	if err != nil {
		t.Fatalf("NewSQLiteMemory: %v", err)
	}
	defer stm.Close()
	base := t.TempDir()
	dir, away := filepath.Join(base, "docs"), filepath.Join(base, "away")
	if err := os.Mkdir(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	first, second := filepath.Join(dir, "first.txt"), filepath.Join(dir, "second.txt")
	for _, path := range []string{first, second} {
		if err := os.WriteFile(path, []byte("content of "+filepath.Base(path)), 0o644); err != nil {
			t.Fatal(err)
		}
		if err := stm.UpsertFileIndexMetadata(path, IndexerCollection, map[string]string{"archive_title": "kept"}); err != nil {
			t.Fatal(err)
		}
	}
	cfg := &config.Config{}
	cfg.Indexing.Directories = []config.IndexingDirectory{{Path: dir}}
	cfg.Indexing.Extensions = []string{".txt"}
	vdb := &fakeIndexerVectorDB{}
	fi := NewFileIndexer(cfg, &sync.RWMutex{}, vdb, stm, logger)
	tracked := func() int {
		t.Helper()
		paths, err := stm.ListIndexedFiles(IndexerCollection)
		if err != nil {
			t.Fatal(err)
		}
		return len(paths)
	}

	fi.scan(context.Background())
	if len(vdb.stored) != 2 || tracked() != 2 {
		t.Fatalf("first scan stored %d, tracked %d, errors %v", len(vdb.stored), tracked(), fi.Status().Errors)
	}
	if err := os.Rename(dir, away); err != nil {
		t.Fatal(err)
	}
	fi.scan(context.Background())
	fi.ensureDirectories() // a restart must not put an empty folder in its place
	fi.scan(context.Background())
	status := fi.Status()
	if len(vdb.deleted) != 0 || tracked() != 2 {
		t.Fatalf("unavailable folder: deleted %v, tracked %d", vdb.deleted, tracked())
	}
	if metadata, err := stm.GetFileIndexMetadata(first, IndexerCollection); err != nil || metadata["archive_title"] != "kept" {
		t.Fatalf("metadata = %v, %v", metadata, err)
	}
	if status.TotalFiles != 2 || len(status.Errors) != 1 || !strings.Contains(status.Errors[0], dir) || !strings.Contains(status.Errors[0], "index is kept") {
		t.Fatalf("status = %+v", status)
	}
	if got := strings.Count(logs.String(), "Indexing folder is unavailable"); got != 1 {
		t.Fatalf("unavailable logged %d times, want once", got)
	}

	if err := os.Rename(away, dir); err != nil {
		t.Fatal(err)
	}
	fi.scan(context.Background())
	fi.scan(context.Background())
	if len(vdb.stored) != 2 || len(vdb.deleted) != 0 || len(fi.Status().Errors) != 0 {
		t.Fatalf("after return: stored %d, deleted %v, errors %v", len(vdb.stored), vdb.deleted, fi.Status().Errors)
	}
	if got := strings.Count(logs.String(), "Indexing folder is available again"); got != 1 {
		t.Fatalf("return logged %d times, want once", got)
	}

	if err := os.Remove(second); err != nil {
		t.Fatal(err)
	}
	fi.scan(context.Background())
	paths, err := stm.ListIndexedFiles(IndexerCollection)
	if err != nil || len(paths) != 1 || paths[0] != first || len(vdb.deleted) != 1 {
		t.Fatalf("after one delete: tracked %v (%v), deleted %v", paths, err, vdb.deleted)
	}
}
