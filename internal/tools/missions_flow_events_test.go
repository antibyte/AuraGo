package tools

import (
	"log/slog"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/security"
)

func TestFlowEmailAccountAndAttachmentMetadata(t *testing.T) {
	headers := "From: sender@example.test\r\nSubject: Invoice\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=example\r\n\r\n"
	body := "--example\r\nContent-Type: text/plain\r\n\r\nInvoice\r\n--example\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename=hidden-file.pdf\r\n\r\nabc\r\n--example--\r\n"
	messages := fetchLegacyIMAPFixture(t, headers, body, true)
	if len(messages) != 1 || !messages[0].attachmentsKnown || messages[0].attachmentCount != 1 || messages[0].attachmentBytes != 3 {
		t.Fatalf("unexpected metadata: %+v", messages)
	}
	cfg := &config.Config{}
	watcher := NewEmailWatcher(cfg, slog.Default(), security.NewGuardian(nil), nil)
	m, h, _ := newFlowTestManager(t)
	m.SetEmailWatcher(watcher)
	publishTestFlow(t, m, FlowTriggerSpec{NodeID: "n_aaaaaaaa", TriggerType: TriggerEmailReceived, TriggerConfig: &TriggerConfig{EmailAccount: "personal", EmailFolder: "INBOX"}})
	account := config.EmailAccount{ID: "other", WatchFolder: "INBOX"}
	watcher.processMessages(t.Context(), account, messages)
	h.expectNoStart(t)
	account.ID = "personal"
	watcher.processMessages(t.Context(), account, messages)
	got := h.waitStart(t)
	for _, field := range []string{`"account":"personal"`, `"uid":7`, `"attachment_count":1`, `"attachment_bytes":3`, `"attachments_known":true`} {
		if !strings.Contains(got.data, field) {
			t.Fatalf("missing %s: %s", field, got.data)
		}
	}
	if strings.Contains(got.data, "hidden-file") {
		t.Fatal("attachment name leaked")
	}
	cfg.LLMGuardian.ScanEmails = true
	watcher.llmGuardian = &emailWatcherTestEvaluator{result: security.GuardianResult{Decision: security.DecisionQuarantine, QuarantineReason: security.QuarantineIncomplete}}
	watcher.processMessages(t.Context(), account, messages)
	h.expectNoStart(t)
}

func TestFlowApplicationEventsPublishDeduplicateAndDisable(t *testing.T) {
	m, h, _ := newFlowTestManager(t)
	id := publishTestFlow(t, m, FlowTriggerSpec{NodeID: "n_aaaaaaaa", TriggerType: TriggerAppEvent, TriggerConfig: &TriggerConfig{AppEvent: "infra_down", AppResource: "router", AppObservations: 2}})
	if !m.FlowAppWatches()["infra_down"] {
		t.Fatal("missing subscription")
	}
	emit := func(key, seq string, n int) {
		m.NotifyFlowAppEvent("infra_down", key, seq, n, map[string]string{"node_id": key, "secret": "omit"})
	}
	emit("router", "first", 1)
	emit("other", "first", 2)
	emit("router", "first", 2)
	got := h.waitStart(t)
	if got.missionID != id || !strings.Contains(got.data, "router") || strings.Contains(got.data, "omit") {
		t.Fatalf("bad event %+v", got)
	}
	emit("router", "first", 2)
	h.expectNoStart(t)
	if err := m.SetFlowMissionEnabled(id, "flow_aaaaaaaaaa", false); err != nil {
		t.Fatal(err)
	}
	emit("router", "second", 2)
	h.expectNoStart(t)
}

func TestFlowIncidentDoesNotLoop(t *testing.T) {
	m, h, _ := newFlowTestManager(t)
	publishTestFlow(t, m, FlowTriggerSpec{NodeID: "n_aaaaaaaa", TriggerType: TriggerPlannerOperationalIssue, TriggerConfig: &TriggerConfig{PlannerIssueSeverity: "error"}})
	m.NotifyFlowIssue("flow_aaaaaaaaaa", "mine", false)
	m.NotifyPlannerOperationalIssue("ignored", "mission", "warning", "")
	m.NotifyPlannerOperationalIssue("event", "mission", "error", "")
	if got := h.waitStart(t); !strings.Contains(got.data, "event") || !strings.Contains(got.data, "mission") {
		t.Fatalf("wrong event %+v", got)
	}
	m.NotifyPlannerOperationalIssue("event", "mission", "error", "")
	h.expectNoStart(t)
}
