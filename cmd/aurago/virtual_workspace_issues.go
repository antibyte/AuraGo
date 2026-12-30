package main

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"log/slog"
	"strings"
	"time"

	"aurago/internal/planner"
	"aurago/internal/virtualcomputers"
)

func virtualWorkspaceIssueReporter(db *sql.DB, logger *slog.Logger) func(virtualcomputers.WorkspaceOperationalIssue) {
	return func(issue virtualcomputers.WorkspaceOperationalIssue) {
		if db == nil {
			return
		}
		contextID := strings.TrimSpace(issue.WorkspaceID)
		if contextID == "" {
			if machineID := strings.TrimSpace(issue.MachineID); machineID != "" {
				digest := sha256.Sum256([]byte(machineID))
				contextID = "machine:" + hex.EncodeToString(digest[:])
			}
		}
		kind := strings.TrimSpace(issue.Kind)
		fingerprint := "virtual_workspace|" + kind
		if contextID != "" {
			fingerprint += "|" + contextID
		}
		title := "Virtual workspace " + strings.ReplaceAll(kind, "_", " ")
		switch kind {
		case "control_plane_probe_unverified":
			title = "Virtual workspace control plane status"
		case "guest_handshake_unverified":
			title = "Virtual workspace guest handshake"
		}
		var err error
		if issue.Resolved {
			_, err = planner.ResolveOperationalIssue(db, fingerprint, issue.Detail, time.Now())
		} else {
			_, err = planner.RecordOperationalIssue(db, planner.OperationalIssue{
				Source: "virtual_workspace", Context: contextID,
				Title:  title,
				Detail: issue.Detail, Severity: issue.Severity, Kind: planner.OperationalIssueKindRuntimeFailure,
				Reference: kind, Fingerprint: fingerprint, OccurredAt: time.Now(),
			})
		}
		if err != nil && logger != nil {
			logger.Warn("Failed to persist virtual workspace operational issue", "error", err)
		}
	}
}
