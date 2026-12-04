package security

import (
	"strings"
	"sync/atomic"
	"time"
)

// GuardianEvent is a final, enforced decision. It carries no message content,
// tool arguments, user identifiers, destinations or judge-written prose.
type GuardianEvent struct {
	Source    string    `json:"source"`
	Stage     string    `json:"stage"`
	Tool      string    `json:"tool,omitempty"`
	Operation string    `json:"operation,omitempty"`
	Decision  Decision  `json:"decision"`
	Reason    string    `json:"reason"`
	Rule      string    `json:"rule,omitempty"`
	Occurred  time.Time `json:"-"`
}

type guardianEventSink struct{ accept func(GuardianEvent) }

var activeGuardianEventSink atomic.Pointer[guardianEventSink]

// ObserveGuardianEvents installs the running server's bounded, nonblocking sink.
func ObserveGuardianEvents(accept func(GuardianEvent)) func() {
	sink := &guardianEventSink{accept: accept}
	activeGuardianEventSink.Store(sink)
	return func() { activeGuardianEventSink.CompareAndSwap(sink, nil) }
}

func GuardianEventsObserved() bool { return activeGuardianEventSink.Load() != nil }

// GuardianEventSource normalizes trusted adapter names. Arbitrary names never
// become searchable audit fields.
func GuardianEventSource(source string) string {
	source = strings.ReplaceAll(strings.ToLower(strings.TrimSpace(source)), "-", "_")
	switch source {
	case "a2a", "agent", "agentmail", "agentmail_tool", "desktop", "discord", "email",
		"email_fetch", "email_watcher", "flow", "heartbeat", "meshcore",
		"mission", "mqtt", "rocketchat", "sip", "speech", "telegram", "telnyx_sms",
		"web", "web_chat", "webhook", "whatsapp":
		return source
	case "desktop_chat":
		return "desktop"
	case "sms", "telnyx":
		return "telnyx_sms"
	case "meshcore_reply":
		return "meshcore"
	default:
		return "agent"
	}
}

// ReportGuardianDecision is called by the enforcement boundary, after the final
// outcome is known. Tool and operation must come from a trusted catalog.
func ReportGuardianDecision(source, stage, tool, operation string, result GuardianResult) {
	reportGuardianDecision(source, stage, tool, operation, "", result)
}

func reportGuardianDecision(source, stage, tool, operation, rule string, result GuardianResult) {
	sink := activeGuardianEventSink.Load()
	if sink == nil || sink.accept == nil || result.Decision != DecisionBlock && result.Decision != DecisionQuarantine {
		return
	}
	switch stage {
	case "incoming", "tool_call", "tool_output", "content", "clarification":
	default:
		return
	}
	sink.accept(GuardianEvent{
		Source: GuardianEventSource(source), Stage: stage, Decision: result.Decision,
		Tool: guardianEventIdentifier(tool), Operation: guardianEventIdentifier(operation),
		Reason: guardianEventReason(result), Rule: rule, Occurred: time.Now().UTC(),
	})
}

func guardianEventIdentifier(value string) string {
	if len(value) > 80 || Scrub(value) != value {
		return ""
	}
	for _, c := range value {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '_' || c == '-') {
			return ""
		}
	}
	return value
}

func guardianEventReason(result GuardianResult) string {
	switch result.QuarantineReason {
	case QuarantineIncomplete:
		return "incomplete"
	case QuarantineUnavailable:
		return "unavailable"
	case QuarantineSuspicious:
		return "suspicious"
	}
	reason := strings.ToLower(result.Reason)
	switch {
	case strings.HasPrefix(reason, "fail-safe:"):
		switch {
		case strings.Contains(reason, "spending policy"):
			return "budget"
		case strings.Contains(reason, "timeout"), strings.Contains(reason, "deadline exceeded"), strings.Contains(reason, "timed out"):
			return "timeout"
		case strings.Contains(reason, "truncated"):
			return "incomplete"
		default:
			return "unavailable"
		}
	case strings.Contains(reason, "credential"), strings.Contains(reason, "token"), strings.Contains(reason, "secret"):
		return "credentials"
	case strings.Contains(reason, "remote code execution"), strings.Contains(reason, "pipe sh"):
		return "execution_pattern"
	case result.Decision == DecisionQuarantine:
		return "suspicious"
	default:
		return "policy"
	}
}

func ReportGuardianIngressBlock(source string, scan ScanResult) {
	reason := QuarantineSuspicious
	if scan.Incomplete {
		reason = QuarantineIncomplete
	}
	reportGuardianDecision(source, "incoming", "", "", guardianEventRule(scan), GuardianResult{Decision: DecisionBlock, QuarantineReason: reason})
}

func guardianEventRule(scan ScanResult) string {
	if scan.Incomplete {
		return ""
	}
	for _, rule := range scan.Patterns {
		switch rule {
		case "instruction_override", "role_manipulation", "delimiter_injection", "system_prompt_leak",
			"encoding_attack", "canary_leak", "structure_violation", "output_violation", "custom":
			return rule
		}
	}
	return ""
}

// ReportedQuarantineNotice is for a notice that replaces an item at delivery.
// The reference stays on the original authorized route.
func ReportedQuarantineNotice(source, stage, reference string, result GuardianResult) string {
	ReportGuardianDecision(source, stage, "", "", result)
	return QuarantineNotice(source, reference, result)
}

func reportGuardianToolOutput(tool string, scan ScanResult, reason QuarantineReason) {
	// Prefix-based integration names may contain arbitrary text. Prefer the
	// static tool names already recognized by the external-source policy.
	if strings.HasPrefix(strings.ToLower(tool), "gog_") || !UntrustedContentTool(tool, "") {
		tool = ""
	}
	reportGuardianDecision("agent", "tool_output", tool, "", guardianEventRule(scan), ContentScanQuarantine(reason))
}
