package agent

import (
	"aurago/internal/tools"
	"encoding/json"
)

// These are hard in-process dependencies already required by the handlers.
// This check performs no network probe and does not infer remote health.
func toolRuntimeUnavailable(dc *DispatchContext, name string) string {
	if dc == nil {
		return ""
	}
	switch name {
	case "network_shares":
		if dc.Cfg != nil && dc.Cfg.NetworkShares.Enabled && !dc.Cfg.Runtime.NetworkShares.Usable {
			return "Network shares are enabled, but no configured SMB or NFS backend is usable."
		}
	case "s3_storage", "s3":
		if state := tools.S3RuntimeAvailability(dc.Cfg); !state.Available {
			return state.Reason
		}
	case "manage_notes", "notes", "todo", "manage_journal", "journal", "manage_plan":
		if dc.ShortTermMem == nil {
			return "Memory storage not available."
		}
	case "address_book":
		if dc.ContactsDB == nil {
			return "Contacts database not available."
		}
	case "findit":
		if !tools.FindItAvailableFor(dc.Cfg) {
			return "FindIt storage is not enabled or available for agent access."
		}
	case "browser_linux":
		// An open page is not required here: the tool itself answers that, in words the user can act on.
		if !tools.BrowserLinuxAvailable() {
			return "The browser Linux is not available on this server."
		}
	case "send_whatsapp":
		// Enabled in the configuration but without a linked, running device: the call is
		// refused as needing setup, not as disabled by an administrator.
		if !tools.WhatsAppAvailable() {
			return "WhatsApp is not linked or not running."
		}
	case "manage_todos", "manage_appointments":
		if dc.PlannerDB == nil {
			return "Planner database not available."
		}
	case "cheatsheet":
		if dc.CheatsheetDB == nil {
			return "Cheat sheet database is not available."
		}
	case "media_registry":
		if dc.MediaRegistryDB == nil {
			return "Media registry is not enabled or DB not initialized."
		}
	case "homepage_registry":
		if dc.HomepageRegistryDB == nil {
			return "Homepage registry is not enabled or DB not initialized."
		}
	case "sql_query", "manage_sql_connections":
		if dc.SQLConnectionsDB == nil || !dc.SQLConnectionPool.Available() {
			return "SQL Connections database not available."
		}
	case "manage_missions":
		if dc.MissionManagerV2 == nil {
			return "Mission control storage not available."
		}
	case "manage_daemon":
		if dc.DaemonSupervisor == nil {
			return "Daemon supervisor not initialized."
		}
	}
	return ""
}

func toolSetupRequiredOutput(reason string) string {
	data, _ := json.Marshal(map[string]string{"status": "needs_setup", "code": "runtime_dependency_unavailable", "message": reason})
	return "Tool Output: " + string(data)
}
