package server

import (
	"context"
	"encoding/json"
	"mime"
	"net/http"
	"strings"

	"aurago/internal/security"
	"aurago/internal/tools"
)

// Use the saved image provider directly. Neither a chat turn nor a project
// write is involved. GET is a local capability check and never contacts it.
func handleHomepageStudioImage(s *Server, generate func(context.Context, tools.ImageGenConfig, string, tools.ImageGenOptions) (*tools.ImageGenResult, error)) http.HandlerFunc {
	// Serialize capped requests through the gallery insert across Studio windows.
	monthly := make(chan struct{}, 1)
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		op := desktopRead
		switch r.Method {
		case http.MethodGet:
		case http.MethodPost:
			op = desktopExecute
		default:
			w.Header().Set("Allow", "GET, POST")
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if !requireDesktopOperation(s, w, r, desktopScopeAdmin, op) {
			return
		}
		s.CfgMu.RLock()
		ig := s.Cfg.ImageGeneration
		dir := s.Cfg.Directories.DataDir
		writable := s.Cfg.VirtualDesktop.Enabled && !s.Cfg.VirtualDesktop.ReadOnly
		s.CfgMu.RUnlock()
		ready := writable && ig.Enabled && strings.TrimSpace(ig.APIKey) != "" && s.ImageGalleryDB != nil
		switch strings.ToLower(ig.ProviderType) {
		case "openai", "openrouter":
			ready = ready && strings.TrimSpace(ig.ResolvedModel) != ""
		case "stability", "ideogram", "google", "google-imagen", "minimax", "agnes":
			// These backends have their own default model.
		default:
			ready = false
		}
		if r.Method == http.MethodGet {
			_ = json.NewEncoder(w).Encode(map[string]bool{"ready": ready})
			return
		}
		if !ready {
			jsonError(w, "Image generation unavailable", http.StatusServiceUnavailable)
			return
		}
		if mediaType, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type")); mediaType != "application/json" {
			jsonError(w, "Expected application/json", http.StatusUnsupportedMediaType)
			return
		}
		var input struct {
			Prompt string `json:"prompt"`
		}
		if decodeDesktopJSON(w, r, &input, 16<<10) != nil || strings.TrimSpace(input.Prompt) == "" {
			jsonError(w, "Invalid image prompt", http.StatusBadRequest)
			return
		}
		ctx := r.Context()
		if ig.MaxMonthly > 0 {
			select {
			case monthly <- struct{}{}:
				defer func() { <-monthly }()
			case <-ctx.Done():
				return
			}
			n, err := tools.ImageGalleryMonthlyCount(s.ImageGalleryDB)
			if err != nil {
				jsonError(w, "Image limit unavailable", http.StatusServiceUnavailable)
				return
			}
			if n >= ig.MaxMonthly {
				jsonError(w, "Monthly image limit reached", http.StatusTooManyRequests)
				return
			}
		}
		if ctx.Err() != nil {
			return
		}
		if s.BudgetTracker != nil && s.BudgetTracker.IsBlocked("image_generation") {
			jsonError(w, "Image budget reached", http.StatusTooManyRequests)
			return
		}
		if ig.MaxDaily > 0 {
			if _, allowed := tools.ImageGenCounterIncrement(ig.MaxDaily); !allowed {
				jsonError(w, "Daily image limit reached", http.StatusTooManyRequests)
				return
			}
		}
		security.RegisterSensitive(ig.APIKey)
		img, err := generate(ctx, tools.ImageGenConfig{
			ProviderType: ig.ProviderType, BaseURL: ig.BaseURL, APIKey: ig.APIKey,
			Model: ig.ResolvedModel, DataDir: dir,
		}, strings.TrimSpace(input.Prompt), tools.ImageGenOptions{
			Size: ig.DefaultSize, Quality: ig.DefaultQuality, Style: ig.DefaultStyle,
		})
		if err != nil {
			jsonError(w, "Image generation failed", http.StatusBadGateway)
			return
		}
		if s.BudgetTracker != nil && img.CostEstimate > 0 {
			s.BudgetTracker.RecordCostForCategory("image_generation", img.CostEstimate)
		}
		if err := publishDesktopResult(ctx, func() error {
			_, err := tools.SaveGeneratedImage(s.ImageGalleryDB, img)
			return err
		}); err != nil {
			jsonError(w, "Image save unconfirmed", http.StatusConflict)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"url": img.WebPath})
	}
}
