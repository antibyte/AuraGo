package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/desktop"
)

func TestGameMakerStudioDesktopRegistrationAndIsolation(t *testing.T) {
	var found bool
	for _, app := range desktop.BuiltinApps() {
		if app.ID != "game-maker-studio" {
			continue
		}
		found = true
		if app.Entry != "builtin://game-maker-studio" || app.Metadata["open_maximized"] != "true" {
			t.Fatalf("unexpected Game Maker manifest: %+v", app)
		}
		if app.Metadata["logo_path"] != "/img/desktop-icons/game-maker-studio.svg" {
			t.Fatalf("unexpected Game Maker icon: %+v", app.Metadata)
		}
	}
	if !found {
		t.Fatal("game-maker-studio is not registered as a built-in desktop app")
	}

	loader := readGameMakerAsset(t, "js", "desktop", "core", "module-loader.js")
	for _, marker := range []string{
		"'game-maker-studio'",
		"/css/desktop-app-game-maker-studio.css",
		"/js/desktop/apps/game-maker-studio-api.js",
		"/js/desktop/apps/game-maker-studio-activity.js",
		"/js/desktop/apps/game-maker-studio-forma.js",
		"/js/desktop/apps/game-maker-studio.js",
		"'game-maker-studio': ['game_maker', 'learnings', 'forma']",
	} {
		if !strings.Contains(loader, marker) {
			t.Errorf("desktop lazy loader missing %q", marker)
		}
	}

	app := readGameMakerAsset(t, "js", "desktop", "apps", "game-maker-studio.js")
	modals := readGameMakerAsset(t, "js", "desktop", "apps", "game-maker-studio-modals.js")
	preview := readGameMakerAsset(t, "js", "desktop", "apps", "game-maker-studio-preview.js")
	for _, marker := range []string{
		`frame.setAttribute('sandbox', 'allow-scripts allow-pointer-lock')`,
		`event.source !== state.frame.contentWindow`,
		`data.channel !== state.channelID`,
		`state.eventSource.close()`,
		`window.removeEventListener('message'`,
		`confirmDialog`,
		`preview_reload`,
		`state.previewGrant === grant`,
		`'polishing', 'cancelling'`,
		`const modal = layer.querySelector('.gm-modal');`,
		`const editable = Boolean(state.project && !active`,
		`data-gm-capability-notice`,
		`if (cap.readonly)`,
		`game_maker.create_disabled_notice`,
		`capabilityState(cap).status !== 'ready'`,
		// Load listeners must arm before src assignment so cached previews
		// cannot settle before the loading overlay is attached.
		`window.GameMakerStudioPreview.showLoading(state, shell, frame)`,
		`frame.src = grant.url + '#gm-channel=' + encodeURIComponent(channelID)`,
		// Model choice and retry remain available.
		`api.modelLimits(providerID, modelID)`,
		`limitsState.limits`,
		`data-gm-retry-model`,
		`showAgentCapture`,
		`game_maker.agent_view`,
		`data-gm-fix-diagnostics`,
		`game_maker.fix_diagnostics`,
		`game_maker.fix_diagnostics_prompt`,
	} {
		if !strings.Contains(app+modals+preview, marker) {
			t.Errorf("Game Maker UI missing lifecycle/security marker %q", marker)
		}
	}
	showIdx := strings.Index(app, `window.GameMakerStudioPreview.showLoading(state, shell, frame)`)
	srcIdx := strings.Index(app, `frame.src = grant.url + '#gm-channel=' + encodeURIComponent(channelID)`)
	if showIdx < 0 || srcIdx < 0 || showIdx > srcIdx {
		t.Fatal("Game Maker preview must call showLoading before assigning iframe src")
	}
	for _, marker := range []string{
		`data-gm-preview-loading`,
		`frame.addEventListener('load'`,
		`game_maker.preview_timeout`,
	} {
		if !strings.Contains(preview, marker) {
			t.Errorf("Game Maker preview helper missing marker %q", marker)
		}
	}
	if strings.Contains(app, "allow-same-origin") ||
		strings.Contains(app, "window.confirm(") ||
		strings.Contains(app, "window.prompt(") ||
		strings.Contains(app, "alert(") {
		t.Fatal("Game Maker UI contains a forbidden iframe or native dialog capability")
	}
}

func TestGameMakerStudioTranslationsCoverEveryDesktopLocale(t *testing.T) {
	files, err := filepath.Glob(filepath.Join("lang", "desktop", "*.json"))
	if err != nil {
		t.Fatal(err)
	}
	if len(files) != 16 {
		t.Fatalf("desktop locales = %d, want 16", len(files))
	}
	required := []string{
		"game_maker.agent_view", "game_maker.draft_retained", "game_maker.framework_optional", "game_maker.terminal_preview",
		"game_maker.voxel", "game_maker.voxel_description", "game_maker.example_idea_14", "game_maker.example_idea_15",
		"game_maker.save_failed_title", "game_maker.leave_unsaved",
		"game_maker.terminal_queued", "game_maker.terminal_planning", "game_maker.terminal_building",
		"game_maker.terminal_validating", "game_maker.terminal_polishing", "game_maker.terminal_cancelling",
		"game_maker.terminal_files", "game_maker.terminal_assets", "game_maker.terminal_skills",
		"game_maker.terminal_tool", "game_maker.terminal_waiting", "game_maker.terminal_find_assets",
		"desktop.app_game_maker_studio",
		"game_maker.title",
		"game_maker.new_game",
		"game_maker.dimension",
		"game_maker.image_assets",
		"game_maker.music_assets",
		"game_maker.phase_validating",
		"game_maker.status_interrupted",
		"game_maker.status_readonly",
		"game_maker.status_create_disabled",
		"game_maker.status_skills_blocked",
		"game_maker.creation_unavailable",
		"game_maker.readonly_notice",
		"game_maker.create_disabled_notice",
		"game_maker.restore_confirm",
		"game_maker.delete_confirm",
		"game_maker.delete_notice",
		"game_maker.deleted_notice",
		"game_maker.gameplay_checks",
		"game_maker.visual_checks",
		"game_maker.visual_review",
		"game_maker.visual_capturing",
		"game_maker.visual_analyzing",
		"game_maker.visual_repairing",
		"game_maker.visual_capture_unavailable",
		"game_maker.visual_no_vision_route",
		"game_maker.visual_public_url_required",
		"game_maker.visual_analysis_failed",
		"game_maker.visual_invalid_response",

		"game_maker.visual_advisory",
		"game_maker.check_passed",
		"game_maker.check_failed",
		"game_maker.check_unavailable",
		"game_maker.check_skipped",
		"game_maker.check_reviewed",
		"game_maker.gameplay_unverified",
		"game_maker.workspace_drift", "game_maker.adopt_changes", "game_maker.adopt_title", "game_maker.adopt_confirm",
		"game_maker.drift_inherits", "game_maker.plan_summary_title", "game_maker.plan_template", "game_maker.plan_objective",
		"game_maker.plan_controls", "game_maker.plan_assets", "game_maker.checks_summary", "game_maker.repair_passes",
		"game_maker.usage_line", "game_maker.usage_tokens", "game_maker.usage_tokens_unknown",
		"game_maker.usage_cost", "game_maker.usage_cost_unknown",
		"game_maker.validating_preview_hint", "game_maker.leave_validating_title", "game_maker.leave_validating",
		"game_maker.sources", "game_maker.sources_builtin",
		"game_maker.failure_hint_internal", "game_maker.failure_hint_cancelled",
		"game_maker.failure_hint_stream_idle_timeout",
		"game_maker.failure_hint_preview", "game_maker.failure_hint_planning", "game_maker.failure_hint_planning_protocol",
		// Model limits, retry with another model and the repair extension.
		"game_maker.model_limits_line", "game_maker.model_limits_warning",
		"game_maker.retry_model", "game_maker.retry_model_title", "game_maker.retry_model_note",
		"game_maker.retry_model_start", "game_maker.extend_repairs", "game_maker.extend_repairs_note",
		"game_maker.open_checks_title", "game_maker.open_check_next",
		"game_maker.job_feed_title", "game_maker.job_feed_empty",
		// Studio polish: honest edit status, calm failure card, revisions and create dialog.
		"game_maker.job_failed_edit_title", "game_maker.failure_hint_tool_limit", "game_maker.failure_hint_unfinished",
		"game_maker.failure_live_unchanged", "game_maker.continued_job", "game_maker.job_feed_last_title", "game_maker.job_feed_dismiss",
		"game_maker.status_edit_failed", "game_maker.status_edit_cancelled", "game_maker.revision_current", "game_maker.revision_adopted",
		"game_maker.dimension_2d_hint", "game_maker.dimension_3d_hint", "game_maker.preview_version", "game_maker.preview_no_version",
		"game_maker.check_help_required_controls", "game_maker.check_help_required_stages", "game_maker.check_help_generic",
		"game_maker.check_help_outcome_goal", "game_maker.check_help_outcome_lives", "game_maker.check_help_effect_pickup", "game_maker.check_help_role",
		"game_maker.check_prompt_required_controls", "game_maker.check_prompt_required_stages", "game_maker.check_prompt_generic",
		"game_maker.check_prompt_outcome_goal", "game_maker.check_prompt_outcome_lives", "game_maker.check_prompt_effect_pickup", "game_maker.check_prompt_role",
		"game_maker.check_apply", "game_maker.model_instruction",
		"game_maker.use_guided_base", "game_maker.guided_base_change",
		"game_maker.assets_browser_only", "game_maker.retry_keeps_bindings", "game_maker.retry_keeps_pending_selection",
		"game_maker.compact_opt_in",
		"game_maker.compact_mode_title", "game_maker.compact_mode_body",
		"game_maker.revision_paths_truncated",
		"game_maker.fix_diagnostics", "game_maker.fix_diagnostics_prompt",
	}
	for _, file := range files {
		data, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		var values map[string]string
		if err := json.Unmarshal(data, &values); err != nil {
			t.Fatalf("%s: %v", file, err)
		}
		for _, key := range required {
			if strings.TrimSpace(values[key]) == "" {
				t.Errorf("%s missing %s", file, key)
			}
		}
		for _, key := range []string{"game_maker.workspace_drift", "game_maker.drift_inherits", "game_maker.repair_passes"} {
			if !strings.Contains(values[key], "{{count}}") {
				t.Errorf("%s %s missing {{count}}", file, key)
			}
		}
		if summary := values["game_maker.checks_summary"]; !strings.Contains(summary, "{{passed}}") || !strings.Contains(summary, "{{failed}}") {
			t.Errorf("%s game_maker.checks_summary missing count placeholders", file)
		}
		if line := values["game_maker.usage_line"]; !strings.Contains(line, "{{calls}}") || !strings.Contains(line, "{{tokens}}") || !strings.Contains(line, "{{cost}}") {
			t.Errorf("%s game_maker.usage_line missing placeholders", file)
		}
		if !strings.Contains(values["game_maker.usage_tokens"], "{{count}}") {
			t.Errorf("%s game_maker.usage_tokens missing {{count}}", file)
		}
		if !strings.Contains(values["game_maker.usage_cost"], "{{cost}}") {
			t.Errorf("%s game_maker.usage_cost missing {{cost}}", file)
		}
		for key, placeholders := range map[string][]string{
			"game_maker.model_limits_line":        {"{{context}}", "{{output}}"},
			"game_maker.model_limits_warning":     {"{{minimum}}"},
			"game_maker.extend_repairs":           {"{{extra}}"},
			"game_maker.extend_repairs_note":      {"{{model}}", "{{passes}}"},
			"game_maker.check_help_generic":       {"{{id}}"},
			"game_maker.check_prompt_generic":     {"{{id}}"},
			"game_maker.check_help_role":          {"{{id}}"},
			"game_maker.check_prompt_role":        {"{{id}}"},
			"game_maker.revision_paths_truncated": {"{{count}}"},
			"game_maker.deleted_notice":           {"{{name}}"},
		} {
			for _, placeholder := range placeholders {
				if !strings.Contains(values[key], placeholder) {
					t.Errorf("%s %s missing %s", file, key, placeholder)
				}
			}
		}
		if strings.Contains(values["game_maker.fix_diagnostics_prompt"], "{") {
			t.Errorf("%s game_maker.fix_diagnostics_prompt must be fixed text", file)
		}
	}
}

func readGameMakerAsset(t *testing.T, parts ...string) string {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(parts...))
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}
