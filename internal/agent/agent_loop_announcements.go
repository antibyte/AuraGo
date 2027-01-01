package agent

import (
	"regexp"
	"strings"
)

var planLinePattern = regexp.MustCompile(`(?m)^\s*(?:[-*]|\d+[.)])\s+\S`)
var reportItemPattern = regexp.MustCompile(`(?im)^[ \t]*(?:[-*]|\d+[.)])[ \t]+([*_]*(?:` +
	`(?:result|ergebnis|status|title|titel|source|quelle|column(?: name)?|spaltenname|` +
	`(?:(?:used|verwendetes|genutztes)[ \t]+)?(?:tool|werkzeug)(?:[ \t]*/[ \t]*operation)?|problems?|probleme|issues?)\b[*_]*(?:[:=]|[ \t]+\d)|` +
	`[\p{L}\d_.-]+[*_]*[:=][*_ \t]*\d|(?:keine (?:probleme|auffälligkeiten)|no (?:issues|problems))\b))`)
var pathLikePattern = regexp.MustCompile(`(?i)(?:[A-Za-z]:\\|/|\.{1,2}/|[A-Za-z0-9_-]+\.(?:go|ts|tsx|js|jsx|css|html|json|yaml|yml|md|log|txt|png|jpg|jpeg|webp|svg))`)
var urlLikePattern = regexp.MustCompile(`(?i)\bhttps?://`)
var resultMetricPattern = regexp.MustCompile(`(?i)\b\d+\s+(?:bytes?|files?|lines?|matches?|entries?|tests?|warnings?|errors?|items?|records?|results?|seconds?|minutes?|hours?|ms|kb|mb|gb)\b`)
var statusEvidencePattern = regexp.MustCompile(`(?i)\b(?:status|exit code|http)\s*[:=]?\s*(?:ok|success|successful|stabil|erfolgreich|unauff[äa]llig|error|failed|200|201|204|400|401|403|404|409|422|429|500)\b`)
var completionPhrasePattern = regexp.MustCompile(`(?i)\b(?:ist\s+abgeschlossen|wurde\s+abgeschlossen|keine\s+(?:weitere\s+)?aktion\s+erforderlich|keine\s+benachrichtigung\s+n[öo]tig)\b`)
var actionPromisePattern = regexp.MustCompile(`(?i)\b(?:ich\s+(?:werde|pr[üu]fe|schaue|checke|mache|starte|f[üu]hre|erstelle|sende|aktualisiere|behebe|repariere|k[üu]mmere)|i\s+(?:will|am going to)|i'll|i'm going to|let me)\b`)
var actionableUserIntentPattern = regexp.MustCompile(`(?i)\b(?:ja|ok|okay|weiter|mach|go ahead|do it|check|fix|run|repair|pr[üu]f|sende|erstelle|beheb|reparier|starte|f[üu]hre)\b`)
var refusalPattern = regexp.MustCompile(`(?i)\b(?:cannot|can't|can not|unable|nicht|kann\s+nicht|keine\s+berechtigung|not allowed)\b`)
var generatedImageMarkdown = regexp.MustCompile(`!\[[^\]\r\n]*\]\((/files/generated_images/[A-Za-z0-9._-]+)\)`)

// Match the delivered image to the immediately preceding successful result.
// The model can translate the alt text. A path mentioned in a plan is insufficient.
func deliversGeneratedImage(text, webPath string) bool {
	if webPath == "" {
		return false
	}
	for _, match := range generatedImageMarkdown.FindAllStringSubmatch(text, -1) {
		if match[1] == webPath {
			return true
		}
	}
	return false
}

// Only retain visible prose for the ordinary post-tool completion question.
// Isolated jobs have their own completion contracts.
func (s *agentLoopState) postToolAnswerCandidate(content string, tc ToolCall, parsed ParsedToolResponse) string {
	if s.lastTool == "" || s.runCfg.RunComplete != nil || s.runCfg.RecoveryNudge != nil || s.gameMakerRun() ||
		tc.RawCodeDetected || parsed.IncompleteToolCall {
		return ""
	}
	text, err := minimalLoopFinalText(content)
	if err != nil {
		return ""
	}
	text = stripTTSMarkup(text)
	// Ignore report bullets only for confirmation. A remaining planned step still disqualifies the answer.
	prose := reportItemPattern.ReplaceAllString(text, "$1")
	if generatedImageMarkdown.MatchString(text) || actionPromisePattern.MatchString(text) ||
		isAnnouncementOnlyResponse(prose, tc, parsed.UseNativePath, s.lastResponseWasTool, s.lastUserMsg) {
		return ""
	}
	return text
}

func isAnnouncementOnlyResponse(content string, tc ToolCall, useNativePath, lastResponseWasTool bool, lastUserMsg string) bool {
	if tc.IsTool || tc.RawCodeDetected || len(content) > 1000 {
		return false
	}

	trimmedContent := strings.TrimSpace(content)
	if trimmedContent == "" || asksUserForInput(trimmedContent) {
		return false
	}

	leadIn := strings.ToLower(trimmedContent)
	if len(leadIn) > 250 {
		leadIn = leadIn[:250]
	}

	if containsCompletionEvidence(trimmedContent) {
		return false
	}

	return looksLikePlanStructure(trimmedContent, leadIn)
}

func shouldRecoverAnnouncementOnlyResponse(parsedToolResp ParsedToolResponse, tc ToolCall, useNativePath, lastResponseWasTool bool, lastUserMsg string) bool {
	announcementContent := parsedToolResp.SanitizedContent
	if announcementContent == "" || tc.IsTool {
		return false
	}
	if !isAnnouncementOnlyResponse(announcementContent, tc, useNativePath, lastResponseWasTool, lastUserMsg) {
		return false
	}
	return true
}

func shouldRecoverActionPromiseWithoutTool(content string, tc ToolCall, lastUserMsg string) bool {
	if tc.IsTool || tc.RawCodeDetected || len(content) > 600 {
		return false
	}
	trimmedContent := strings.TrimSpace(content)
	if trimmedContent == "" || asksUserForInput(trimmedContent) || containsCompletionEvidence(trimmedContent) {
		return false
	}
	if refusalPattern.MatchString(trimmedContent) {
		return false
	}
	return actionPromisePattern.MatchString(trimmedContent) && actionableUserIntentPattern.MatchString(lastUserMsg)
}

func looksLikePlanStructure(trimmedContent, leadIn string) bool {
	if strings.HasSuffix(strings.TrimSpace(trimmedContent), ":") {
		return true
	}
	if strings.Contains(leadIn, "->") || strings.Contains(leadIn, "=>") {
		return true
	}
	return planLinePattern.MatchString(trimmedContent)
}

func containsStructuralReference(content string) bool {
	return pathLikePattern.MatchString(content) || urlLikePattern.MatchString(content)
}

func containsCompletionEvidence(content string) bool {
	if strings.ContainsAny(content, "✅✓☑✔") {
		return true
	}
	return resultMetricPattern.MatchString(content) ||
		statusEvidencePattern.MatchString(content) ||
		completionPhrasePattern.MatchString(content)
}

func asksUserForInput(content string) bool {
	trimmed := strings.TrimSpace(content)
	if trimmed == "" {
		return false
	}
	return strings.Contains(trimmed, "?")
}
