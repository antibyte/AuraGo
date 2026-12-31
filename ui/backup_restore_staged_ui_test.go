package ui

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

// Contract test (string level, no browser) for the staged-restore UI of the
// backup page: result rendering, restart gating, status polling, i18n.
func TestBackupRestoreStagedUIContract(t *testing.T) {
	src := string(mustReadUIFile(t, "cfg/backup.js"))
	for _, want := range []string{
		"/api/backup/restore-status",
		"data.restart_required === true",
		"outcome.state",
		"data.warnings",
		"li.textContent = String(w)",
		"msg.textContent = String(data.message)",
		"config.backup.error_http",
		"config.backup.flow_key_pairing_required",
		"config.backup.flow_keys_skipped",
		"data.warning_codes",
		"config.backup.restore_pending_since",
		"config.backup.last_restore_",
		"method: 'DELETE'",
		"config.backup.discard_unsupported",
		"data.awaiting_confirmation === true",
		"action: 'confirm'",
		"backupSecurityChangesList(",
		"include_desktop:",
		"/api/backup/estimate",
		"/api/backup/report?id=",
		"X-AuraGo-Backup-Skipped",
		"config.backup.desktop_files_missing",
	} {
		if !strings.Contains(src, want) {
			t.Errorf("backup.js misses %q", want)
		}
	}
	if strings.Contains(src, "innerHTML = `<div class=\"backup-import-success-box\"") || strings.Contains(src, "result.innerHTML") {
		t.Error("backup import result must not be built with innerHTML")
	}
	// Discarding asks first, then calls DELETE.
	if d := strings.Index(src, "async function backupDiscardPending"); d < 0 ||
		strings.Index(src[d:], "showConfirm(") < 0 || strings.Index(src[d:], "showConfirm(") > strings.Index(src[d:], "method: 'DELETE'") {
		t.Error("discard must confirm before the DELETE call")
	}
	// Confirming asks first, then POSTs; the status area shows restart only without a pending confirmation.
	if c := strings.Index(src, "async function backupConfirmPending"); c < 0 ||
		strings.Index(src[c:], "showConfirm(") < 0 || strings.Index(src[c:], "showConfirm(") > strings.Index(src[c:], "method: 'POST'") {
		t.Error("confirm must ask before the POST call")
	}
	if !strings.Contains(src, "awaiting ? 'confirm' : true") {
		t.Error("restart button must be replaced by confirm while a confirmation is pending")
	}
	// The restart button belongs only to the restart_required branch.
	idx := strings.Index(src, "function backupRenderImportResult")
	if idx < 0 || strings.Index(src[idx:], "backupRestartButton()") < strings.Index(src[idx:], "restart_required") {
		t.Error("restart button is not gated by restart_required")
	}
}

func TestBackupRestoreStagedLocales(t *testing.T) {
	keys := []string{"import_staged", "import_partial", "restore_pending_note", "error_http", "restore_pending_since",
		"last_restore_applied", "last_restore_rolled_back", "last_restore_failed",
		"discard_pending", "discarding", "discard_confirm_title", "discard_confirm_message", "discard_done", "discard_nothing", "discard_unsupported",
		"security_changes_title", "security_changes_intro", "sc_auth_disabled", "sc_host_changed", "sc_password_hash", "sc_tokens",
		"sc_files_prompts", "sc_files_skills", "sc_files_agent_skills", "sc_files_tools",
		"sc_totp_disabled", "sc_totp_secret", "sc_webauthn", "sc_require_origin", "sc_files_crontab", "sc_files_databases",
		"confirm_restore", "confirming", "confirm_done", "confirm_dialog_title", "confirm_dialog_message",
		"flow_key_pairing_required", "flow_keys_skipped",
		"include_desktop", "include_desktop_help", "desktop_size", "desktop_size_partial", "desktop_size_over", "created_partial",
		"left_out_title", "and_more", "omitted_note", "desktop_summary", "desktop_projects", "desktop_projects_replaced",
		"desktop_keep_note", "desktop_moved_aside", "desktop_skipped", "desktop_unknown_projects", "desktop_kept", "desktop_files_missing",
		"sc_files_desktop_apps", "error_busy", "error_no_space", "error_no_space_unknown", "error_desktop_index",
		"error_desktop_format", "error_import_network", "left_out_other"}
	for _, reason := range []string{"too_large", "total_limit", "too_many_files", "no_space", "secret_no_password", "unreadable",
		"changed_while_reading", "link", "mount", "name_not_supported", "project_unavailable", "type_conflict", "collision", "database_unreadable"} {
		keys = append(keys, "left_out_"+reason)
	}
	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	en := map[string]string{}
	for _, loc := range locales {
		var m map[string]string
		if err := json.Unmarshal(mustReadUIFile(t, fmt.Sprintf("lang/config/backup/%s.json", loc)), &m); err != nil {
			t.Fatalf("%s: %v", loc, err)
		}
		for _, k := range keys {
			v := m["config.backup."+k]
			if v == "" {
				t.Errorf("%s misses config.backup.%s", loc, k)
			}
			if loc == "en" {
				en[k] = v
			} else if v == en[k] && k != "import_staged" {
				t.Errorf("%s: config.backup.%s is an English copy", loc, k)
			}
		}
		if !strings.Contains(m["config.backup.error_http"], "{status}") || !strings.Contains(m["config.backup.restore_pending_since"], "{time}") {
			t.Errorf("%s: placeholder missing", loc)
		}
	}
}
