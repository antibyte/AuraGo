package tools

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/pdftext"
	"aurago/internal/pdftext/pdftest"

	"github.com/phpdave11/gofpdf"
)

// --- PDF Extractor tests ---

func TestExecutePDFExtractPageNumbers(t *testing.T) {
	dir := t.TempDir()
	for _, tc := range []struct {
		name  string
		pages []string
	}{
		{"single", []string{"First"}},
		{"middle blank", []string{"First", "", "Third"}},
		{"no text", []string{"", ""}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			doc := gofpdf.New("P", "mm", "A4", "")
			doc.SetFont("Helvetica", "", 12)
			for _, text := range tc.pages {
				doc.AddPage()
				if text != "" {
					doc.Text(20, 20, text)
				}
			}
			var data bytes.Buffer
			if err := doc.Output(&data); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, "pages.pdf"), data.Bytes(), 0600); err != nil {
				t.Fatal(err)
			}
			var result struct{ Status, Content, Message string }
			if err := json.Unmarshal([]byte(ExecutePDFExtract(dir, "pages.pdf")), &result); err != nil {
				t.Fatal(err)
			}
			if tc.name == "no text" {
				if result.Status != "error" || result.Content != "" || !strings.Contains(result.Message, pdftext.ErrNoText.Error()) {
					t.Fatalf("blank pages produced content: %+v", result)
				}
				return
			}
			plain, err := pdftext.Extract(context.Background(), bytes.NewReader(data.Bytes()), int64(data.Len()))
			if err != nil || strings.Contains(plain, "[Page ") || !strings.Contains(plain, "First") {
				t.Fatalf("plain extraction changed: %q, %v", plain, err)
			}
			if result.Status != "success" || !strings.Contains(result.Content, "<external_data>") {
				t.Fatalf("unisolated or missing content: %+v", result)
			}
			if len(tc.pages) == 1 {
				if !strings.Contains(result.Content, "First") || strings.Contains(result.Content, "[Page ") {
					t.Fatalf("single-page output changed: %q", result.Content)
				}
				return
			}
			want := "[Page 1 of 3] First [Page 3 of 3] Third"
			if !strings.Contains(strings.Join(strings.Fields(result.Content), " "), want) {
				t.Fatalf("page boundaries lost: %q", result.Content)
			}
		})
	}
}

func TestExecutePDFExtractBoundsAndCancellation(t *testing.T) {
	dir := t.TempDir()
	data := pdftest.Document("2147483647", nil, "")
	if err := os.WriteFile(filepath.Join(dir, "too-many.pdf"), data, 0600); err != nil {
		t.Fatal(err)
	}
	result := ExecutePDFExtract(dir, "too-many.pdf")
	if !strings.Contains(result, `"status":"error"`) || !strings.Contains(result, "limit exceeded") {
		t.Fatal(result)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if got := ExecutePDFExtractContext(ctx, dir, "too-many.pdf"); !strings.Contains(got, "context canceled") {
		t.Fatal(got)
	}
}

func TestExecutePDFExtract_FileNotFound(t *testing.T) {
	workDir := t.TempDir()
	result := ExecutePDFExtract(workDir, "nonexistent.pdf")

	var resp map[string]interface{}
	if err := json.Unmarshal([]byte(result), &resp); err != nil {
		t.Fatalf("Failed to parse result JSON: %v", err)
	}
	if resp["status"] != "error" {
		t.Errorf("expected status=error, got %v", resp["status"])
	}
	msg, _ := resp["message"].(string)
	if !strings.Contains(msg, "not found") {
		t.Errorf("expected 'not found' in message, got: %s", msg)
	}
}

func TestExecutePDFExtract_EmptyFilepath(t *testing.T) {
	workDir := t.TempDir()
	result := ExecutePDFExtract(workDir, "")

	var resp map[string]interface{}
	json.Unmarshal([]byte(result), &resp)
	if resp["status"] != "error" {
		t.Errorf("expected status=error, got %v", resp["status"])
	}
	msg, _ := resp["message"].(string)
	if !strings.Contains(msg, "filepath is required") {
		t.Errorf("expected 'filepath is required' in message, got: %s", msg)
	}
}

func TestExecutePDFExtract_PathTraversal(t *testing.T) {
	workDir := t.TempDir()

	// Try to escape to root
	result := ExecutePDFExtract(workDir, "../../../etc/passwd")

	var resp map[string]interface{}
	json.Unmarshal([]byte(result), &resp)
	if resp["status"] != "error" {
		t.Errorf("expected status=error for path traversal, got %v", resp["status"])
	}
	msg, _ := resp["message"].(string)
	if !strings.Contains(msg, "traversal") && !strings.Contains(msg, "not found") {
		t.Errorf("expected traversal or not found error, got: %s", msg)
	}
}

func TestExecutePDFExtract_InvalidPDF(t *testing.T) {
	workDir := t.TempDir()

	// Create a fake file that isn't actually a PDF
	fakePDF := filepath.Join(workDir, "fake.pdf")
	os.WriteFile(fakePDF, []byte("this is not a pdf"), 0644)

	result := ExecutePDFExtract(workDir, "fake.pdf")

	var resp map[string]interface{}
	json.Unmarshal([]byte(result), &resp)
	if resp["status"] != "error" {
		t.Errorf("expected status=error for invalid PDF, got %v", resp["status"])
	}
}

func TestExecutePDFExtract_TextPDFSuccess(t *testing.T) {
	workDir := t.TempDir()
	cfg := &config.DocumentCreatorConfig{
		Enabled:   true,
		Backend:   "maroto",
		OutputDir: workDir,
	}
	createResult := ExecuteDocumentCreator(context.Background(), cfg, "create_pdf", "Extractor Smoke Test", "Needle text for PDF extraction", "", "extractable.pdf", "A4", false, "", "")
	if !strings.Contains(createResult, `"status":"success"`) {
		t.Fatalf("failed to create text PDF fixture: %s", createResult)
	}

	result := ExecutePDFExtract(workDir, "extractable.pdf")

	var resp map[string]interface{}
	if err := json.Unmarshal([]byte(result), &resp); err != nil {
		t.Fatalf("Failed to parse result JSON: %v", err)
	}
	if resp["status"] != "success" {
		t.Fatalf("expected status=success, got %v; result=%s", resp["status"], result)
	}
	content, _ := resp["content"].(string)
	if !strings.Contains(content, "Needle text for PDF extraction") {
		t.Fatalf("content = %q, want generated PDF text", content)
	}
}

func TestSecurePDFPath_WithinWorkspace(t *testing.T) {
	workDir := t.TempDir()

	// Create a file inside the workspace
	testFile := filepath.Join(workDir, "test.pdf")
	os.WriteFile(testFile, []byte("%PDF-"), 0644)

	resolved, err := securePDFPath(workDir, "test.pdf")
	if err != nil {
		t.Fatalf("securePDFPath failed: %v", err)
	}
	if resolved != testFile {
		t.Errorf("expected %s, got %s", testFile, resolved)
	}
}

func TestSecurePDFPath_AbsolutePathOutsideProject(t *testing.T) {
	workDir := t.TempDir()

	_, err := securePDFPath(workDir, "/etc/passwd")
	if err == nil {
		t.Error("expected error for absolute path outside project, got nil")
	}
}

// --- SummaryLLMConfig tests ---

func TestSummaryLLMConfig_Fields(t *testing.T) {
	cfg := SummaryLLMConfig{
		APIKey:  "test-key",
		BaseURL: "https://api.test.com",
		Model:   "test-model",
	}
	if cfg.APIKey != "test-key" {
		t.Errorf("APIKey mismatch")
	}
	if cfg.BaseURL != "https://api.test.com" {
		t.Errorf("BaseURL mismatch")
	}
	if cfg.Model != "test-model" {
		t.Errorf("Model mismatch")
	}
}

func TestResolveSummaryLLMConfigPrefersHelperLLM(t *testing.T) {
	cfg := &config.Config{}
	cfg.LLM.HelperEnabled = true
	cfg.LLM.HelperProvider = "helper"
	cfg.LLM.HelperProviderType = "openrouter"
	cfg.LLM.HelperBaseURL = "https://helper.example/v1"
	cfg.LLM.HelperResolvedModel = "helper-model"

	got := ResolveSummaryLLMConfig(cfg, SummaryLLMConfig{
		APIKey:  "fallback-key",
		BaseURL: "https://fallback.example/v1",
		Model:   "fallback-model",
	})

	if got.BaseURL != "https://helper.example/v1" {
		t.Fatalf("BaseURL = %q", got.BaseURL)
	}
	if got.Model != "helper-model" {
		t.Fatalf("Model = %q, want helper-model", got.Model)
	}
}

func TestResolveSummaryLLMConfigFallsBackWhenHelperUnavailable(t *testing.T) {
	got := ResolveSummaryLLMConfig(&config.Config{}, SummaryLLMConfig{
		APIKey:  "fallback-key",
		BaseURL: "https://fallback.example/v1",
		Model:   "fallback-model",
	})

	if got.APIKey != "fallback-key" {
		t.Fatalf("APIKey = %q, want fallback-key", got.APIKey)
	}
	if got.Model != "fallback-model" {
		t.Fatalf("Model = %q, want fallback-model", got.Model)
	}
}

// --- Content summary envelope extraction tests ---

func TestSummariseContent_ErrorEnvelope(t *testing.T) {
	// SummariseContent should return an error when the input carries an error envelope
	errJSON := `{"status":"error","message":"upstream failure"}`
	_, err := SummariseContent(context.TODO(), SummaryLLMConfig{APIKey: "k", Model: "m"}, nil, errJSON, "q", "test")
	if err == nil {
		t.Fatal("expected error for error envelope, got nil")
	}
	if !strings.Contains(err.Error(), "upstream failure") {
		t.Errorf("expected 'upstream failure' in error, got: %v", err)
	}
}

func TestSummariseContent_NoAPIKey(t *testing.T) {
	_, err := SummariseContent(context.TODO(), SummaryLLMConfig{}, nil, "some content", "query", "test")
	if err == nil {
		t.Fatal("expected error for missing API key, got nil")
	}
	if !strings.Contains(err.Error(), "no API key") {
		t.Errorf("expected 'no API key' in error, got: %v", err)
	}
}

func TestExtractSummarySourceContent_UnwrapsEnvelope(t *testing.T) {
	got, err := ExtractSummarySourceContent(`{"status":"success","content":"wrapped content"}`)
	if err != nil {
		t.Fatalf("ExtractSummarySourceContent: %v", err)
	}
	if got != "wrapped content" {
		t.Fatalf("content = %q, want wrapped content", got)
	}
}

func TestExtractSummarySourceContent_ReturnsSourceErrors(t *testing.T) {
	_, err := ExtractSummarySourceContent(`{"status":"error","message":"upstream failed"}`)
	if err == nil || !strings.Contains(err.Error(), "upstream failed") {
		t.Fatalf("expected source error, got %v", err)
	}
}
