package agent

import (
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/sashabaranov/go-openai"
	"golang.org/x/text/unicode/norm"

	"aurago/internal/security"
)

func applyPromptSecToLatestUserMessage(messages []openai.ChatCompletionMessage, guardian *security.Guardian) ([]openai.ChatCompletionMessage, bool) {
	if guardian == nil {
		return messages, false
	}
	for i := len(messages) - 1; i >= 0; i-- {
		msg := messages[i]
		if msg.Role != openai.ChatMessageRoleUser {
			continue
		}
		if len(msg.MultiContent) > 0 {
			updatedParts := append([]openai.ChatMessagePart(nil), msg.MultiContent...)
			applied := false
			for partIdx, part := range updatedParts {
				if part.Type != openai.ChatMessagePartTypeText {
					continue
				}
				content := strings.TrimSpace(part.Text)
				if content == "" {
					continue
				}
				scan := guardian.SanitizeForLLM(part.Text, "user")
				replacement, ok := promptSecUserReplacement(part.Text, scan)
				if !ok {
					continue
				}
				updatedParts[partIdx].Text = replacement
				applied = true
			}
			if !applied {
				return messages, false
			}
			updated := append([]openai.ChatCompletionMessage(nil), messages...)
			updated[i].MultiContent = updatedParts
			return updated, true
		}
		content := strings.TrimSpace(msg.Content)
		if content == "" {
			return messages, false
		}
		scan := guardian.SanitizeForLLM(msg.Content, "user")
		replacement, ok := promptSecUserReplacement(msg.Content, scan)
		if !ok {
			return messages, false
		}

		updated := append([]openai.ChatCompletionMessage(nil), messages...)
		updated[i].Content = replacement
		return updated, true
	}
	return messages, false
}

func promptSecUserReplacement(original string, scan security.ScanResult) (string, bool) {
	if scan.StructuredPrompt || scan.Sanitized == "" || scan.Sanitized == original {
		return original, false
	}
	// PromptSec folds accents, curly quotes and ellipses for comparison. Preserve user
	// data only when that is the entire change and the scan was clean.
	if !scan.Incomplete && scan.Level == security.ThreatNone && onlyTypographyFolded(original, scan.Sanitized) {
		return original, false
	}
	return scan.Sanitized, true
}

func onlyTypographyFolded(original, sanitized string) bool {
	for _, r := range original {
		if len(sanitized) == 0 {
			return false
		}
		other, n := utf8.DecodeRuneInString(sanitized)
		sanitized = sanitized[n:]
		if r == other || (r == '…' && other == '.') ||
			(other == '"' && strings.ContainsRune("„“”", r)) || (other == '\'' && strings.ContainsRune("‚‘’", r)) {
			continue
		}
		if r < utf8.RuneSelf || other >= utf8.RuneSelf || !unicode.Is(unicode.Latin, r) {
			return false
		}
		parts := norm.NFD.String(string(r))
		if parts[0] != byte(other) || len(parts) == 1 {
			return false
		}
		for _, mark := range parts[1:] {
			if !unicode.Is(unicode.Mn, mark) {
				return false
			}
		}
	}
	return len(sanitized) == 0
}
