package tools

import (
	"encoding/json"
	"fmt"

	"aurago/internal/i18n"
	"aurago/internal/memory"
)

// ManageCoreMemory handles all CRUD operations on the SQLite-backed core memory.
//
// Supported operations:
//
//	add     – insert a new fact (returns assigned id).
//	update  – overwrite an existing entry by id.
//	delete  – remove an entry by id.
//	remove  – backward-compat: find entry by exact text and delete it.
//	list    – return all entries as a JSON array string.
//
// maxEntries / capMode:
//
//	capMode = "hard"  → reject add when COUNT(*) >= maxEntries.
//	capMode = "soft"  → allow add but include a warning in the response.
//
// The lang parameter is used for i18n of user-facing messages. If empty, English is used.
//
// add goes through memory.AddModelCoreFact with sessionID, so the model-written
// entry gets a provenance row and ReadCoreMemory tags it [trust:agent-recorded],
// as for remember. An already stored fact keeps its original provenance.
func ManageCoreMemory(operation, fact string, id int64, stm *memory.SQLiteMemory, maxEntries int, capMode string, lang string, sessionID string) (string, error) {
	switch operation {

	case "add", "save", "store", "set":
		if err := memory.ValidateCoreMemoryFact(fact); err != nil {
			msg := "Core memory rejected fact: " + err.Error()
			return coreMemoryAnswer("error", msg, 0), nil
		}
		if stm.CoreMemoryFactExists(fact) {
			return coreMemoryAnswer("success", i18n.T(lang, "tools.core_memory_fact_exists"), 0), nil
		}

		count, err := stm.GetCoreMemoryCount()
		if err != nil {
			return "", fmt.Errorf("core memory count check: %w", err)
		}
		if maxEntries > 0 && count >= maxEntries {
			if capMode == "hard" {
				return coreMemoryAnswer("error", i18n.T(lang, "tools.core_memory_full", count, maxEntries), 0), nil
			}
			// soft cap: proceed but warn
			newID, err := stm.AddModelCoreFact(fact, sessionID, maxEntries, false)
			if err != nil {
				return "", fmt.Errorf("core memory add: %w", err)
			}
			return coreMemoryAnswer("success", i18n.T(lang, "tools.core_memory_soft_cap_warning", count+1, maxEntries), newID), nil
		}

		newID, err := stm.AddModelCoreFact(fact, sessionID, maxEntries, capMode == "hard")
		if err != nil {
			return "", fmt.Errorf("core memory add: %w", err)
		}
		return coreMemoryAnswer("success", i18n.T(lang, "tools.core_memory_fact_added"), newID), nil

	case "update":
		if id <= 0 {
			return coreMemoryAnswer("error", i18n.T(lang, "tools.core_memory_update_id_required"), 0), nil
		}
		if fact == "" {
			return coreMemoryAnswer("error", i18n.T(lang, "tools.core_memory_update_fact_required"), 0), nil
		}
		if err := memory.ValidateCoreMemoryFact(fact); err != nil {
			msg := "Core memory rejected fact: " + err.Error()
			return coreMemoryAnswer("error", msg, 0), nil
		}
		if err := stm.UpdateModelCoreFact(id, fact, sessionID); err != nil {
			return coreMemoryAnswer("error", err.Error(), 0), nil
		}
		return coreMemoryAnswer("success", i18n.T(lang, "tools.core_memory_entry_updated"), id), nil

	case "delete":
		if id <= 0 {
			return coreMemoryAnswer("error", i18n.T(lang, "tools.core_memory_delete_id_required"), 0), nil
		}
		if err := stm.DeleteCoreMemoryFact(id); err != nil {
			return coreMemoryAnswer("error", err.Error(), 0), nil
		}
		return coreMemoryAnswer("success", i18n.T(lang, "tools.core_memory_entry_deleted"), id), nil

	case "remove":
		// Backward-compatible text-based deletion.
		if fact == "" {
			return coreMemoryAnswer("error", i18n.T(lang, "tools.core_memory_remove_fact_required"), 0), nil
		}
		foundID, err := stm.FindCoreMemoryIDByFact(fact)
		if err != nil {
			return coreMemoryAnswer("warning", i18n.T(lang, "tools.core_memory_fact_not_found"), 0), nil
		}
		if delErr := stm.DeleteCoreMemoryFact(foundID); delErr != nil {
			return coreMemoryAnswer("error", delErr.Error(), 0), nil
		}
		return coreMemoryAnswer("success", i18n.T(lang, "tools.core_memory_fact_removed"), foundID), nil

	case "list":
		text := stm.ReadCoreMemory()
		entriesJSON, err := json.Marshal(text)
		if err != nil {
			return coreMemoryAnswer("error", i18n.T(lang, "tools.core_memory_serialize_failed"), 0), nil
		}
		return fmt.Sprintf(`{"status":"success","entries":%s}`, string(entriesJSON)), nil

	default:
		return "", fmt.Errorf("unsupported operation '%s'. Supported: 'add' (or 'store'), 'update', 'delete', 'remove', 'list'", operation)
	}
}

// coreMemoryAnswer builds a core memory tool answer with proper JSON escaping of
// the message. A non-zero id is included as a number.
func coreMemoryAnswer(status, message string, id int64) string {
	out := map[string]any{"status": status, "message": message}
	if id != 0 {
		out["id"] = id
	}
	b, _ := json.Marshal(out)
	return string(b)
}
