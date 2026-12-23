package agent

import (
	"aurago/internal/config"
	"aurago/internal/memory"
	"aurago/internal/security"
)

// runtimeMemoryWriteAllowed is shared by model-authored memory writers; administrator APIs stay explicit.
func runtimeMemoryWriteAllowed(cfg *config.Config, target, sessionID string) bool {
	if cfg == nil || isCoAgentSession(sessionID) {
		return false
	}
	effective, authorized := dispatchAuthorization(cfg)
	if !authorized || effective == nil {
		return false
	}
	switch target {
	case "memory", "fact", "preference", "core":
		return effective.Tools.Memory.Enabled && !effective.Tools.Memory.ReadOnly
	case "graph", "relationship", "entity":
		return effective.Tools.KnowledgeGraph.Enabled && !effective.Tools.KnowledgeGraph.ReadOnly
	case "journal", "event", "milestone":
		return effective.Tools.Journal.Enabled && !effective.Tools.Journal.ReadOnly
	case "note", "task", "todo":
		return effective.Tools.Notes.Enabled && !effective.Tools.Notes.ReadOnly
	}
	return false
}

// journalReadOnly blocks the automatic journal writers. It does not look at
// Enabled or the session: each writer keeps its own rule for those.
func journalReadOnly(cfg *config.Config) bool {
	effective, authorized := dispatchAuthorization(cfg)
	return !authorized || effective == nil || effective.Tools.Journal.ReadOnly
}

// redactAutomaticUserText cleans the user's words before they are persisted
// without anyone asking for it.
func redactAutomaticUserText(text string) string {
	return security.RedactSpokenCredentials(security.RedactSensitiveInfo(security.Scrub(text)))
}

// redactActivityDigest works field by field, so the digest cannot be lost or
// left unredacted by a pattern that breaks its JSON form.
func redactActivityDigest(digest memory.ActivityDigest) memory.ActivityDigest {
	list := func(items []string) []string {
		out := make([]string, len(items))
		for i, item := range items {
			out[i] = redactAutomaticUserText(item)
		}
		return out
	}
	digest.Intent = redactAutomaticUserText(digest.Intent)
	digest.UserGoal = redactAutomaticUserText(digest.UserGoal)
	digest.ActionsTaken = list(digest.ActionsTaken)
	digest.Outcomes = list(digest.Outcomes)
	digest.ImportantPoints = list(digest.ImportantPoints)
	digest.PendingItems = list(digest.PendingItems)
	digest.Entities = list(digest.Entities)
	return digest
}

func memorySourceSessionActive(stm *memory.SQLiteMemory, sessionID string) bool {
	if stm == nil {
		return false
	}
	deleted, err := stm.IsSessionDeleted(sessionID)
	return err == nil && !deleted
}
