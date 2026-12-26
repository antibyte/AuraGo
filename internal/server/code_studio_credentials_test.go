package server

import (
	"errors"
	"slices"
	"strings"
	"testing"
)

// The auth.json of Composer has an ordinary name, so its content tells. Whatever way the
// page or Git sends it, the answer has to be the same as for the tools of the agent.
func TestCodeStudioComposerLoginReachesNoModel(t *testing.T) {
	const login = "{\n    \"http-basic\": {\n        \"repo.example.org\": {\n            \"username\": \"me\",\n            \"password\": \"hunter2\"\n        }\n    }\n}\n"
	const words = "{\n    \"login\": {\n        \"title\": \"Sign in\",\n        \"username\": \"User name\",\n        \"password\": \"Password\",\n        \"token\": \"Token\"\n    },\n    \"login.help\": \"Forgotten?\"\n}\n"
	for _, tc := range []struct {
		name, path, text string
		withheld         bool
	}{
		{"the whole file", "web/auth.json", login, true},
		{"written in capitals", "web/Auth.JSON", login, true},
		{"the entry of a host", "web/auth.json", "        \"repo.example.org\": {\n            \"username\": \"me\",", true},
		{"a password", "web/auth.json", "            \"password\": \"hunter2\"\n        }", true},
		{"a token, cut off", "web/auth.json", "\"github.com\": \"ghx_abcdefghijklmnopqrstuvwxyz", true},
		{"a pair of keys", "web/auth.json", "\"consumer-key\": \"abc123\",", true},
		{"translations", "web/auth.json", words, false},
		{"a part of translations", "web/auth.json", "        \"password\": \"Password\",\n        \"token\": \"Token\"", false},
		{"the same words elsewhere", "web/login.go", login, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			got := map[string]bool{}
			chat := desktopChatContext{CurrentFile: "/workspace/" + tc.path, CurrentContent: tc.text,
				Attachments: []desktopChatAttachment{{Kind: "range", Path: "/workspace/" + tc.path, Text: tc.text}}}.withoutSecrets()
			got["the open file"], got["an attachment"] = chat.CurrentContent == "", chat.Attachments[0].Text == ""
			chat = desktopChatContext{CurrentFile: "/workspace/" + tc.path, SelectedText: tc.text}.withoutSecrets()
			got["the selection"] = chat.SelectedText == ""

			hunk := "@@ -1,1 +1,9 @@\n+" + strings.ReplaceAll(strings.TrimSuffix(tc.text, "\n"), "\n", "\n+") + "\n"
			patch := "diff --git a/" + tc.path + " b/" + tc.path + "\n--- a/" + tc.path + "\n+++ b/" + tc.path + "\n" + hunk
			chat = desktopChatContext{Attachments: []desktopChatAttachment{{Kind: "diff", Text: patch}, {Kind: "diff", Path: "/workspace/" + tc.path, Text: hunk}}}.withoutSecrets()
			got["a diff"], got["a diff without names"] = chat.Attachments[0].Text == "", chat.Attachments[1].Text == ""
			file := codeStudioAIFile{Path: "web/new.json", Old: tc.path, Hunks: parseCodeStudioAIPatch(patch, false)[tc.path]}
			file.skipByContent()
			got["a file that was renamed"] = file.Skip == codeStudioSkipSecret

			half := len(tc.text) / 2
			complete := &codeStudioAICompleteRequest{Path: tc.path, Prefix: tc.text[:half], Suffix: tc.text[half:]}
			got["ghost text"] = errors.Is(complete.check(), errCodeStudioAISecret)
			related := &codeStudioAICompleteRequest{Path: "web/a.go", Prefix: "package web\n", Related: []codeStudioAIExcerpt{{Path: tc.path, Text: tc.text}}}
			got["a related file"] = related.check() == nil && slices.Equal(related.skipped, []codeStudioAISkipped{{Path: tc.path, Reason: codeStudioSkipSecret}})
			edit := &codeStudioAIEditRequest{Path: tc.path, Before: tc.text[:half], Selection: tc.text[half:], Instruction: "Sort this."}
			got["an edit"] = errors.Is(edit.check(), errCodeStudioAISecret)

			for way, withheld := range got {
				if withheld != tc.withheld {
					t.Errorf("%s: withheld = %v", way, withheld)
				}
			}
		})
	}
}

// What a program has printed goes to the model without the values that a name gives away. The
// rest stays: the reason of the failure stands there.
func TestDesktopChatCoversPrintedCredentials(t *testing.T) {
	const printed = "cannot connect\nDB_PASSWORD=sunflower-field\nclient_secret: 'violet-7-meadow'\n[hidden]\n"
	chat := desktopChatContext{Attachments: []desktopChatAttachment{{Kind: "output", Text: printed}, {Kind: "problem", Text: printed}, {Kind: "range", Path: "/workspace/a.sh", Text: printed}}}
	sent := chat.withoutSecrets().Attachments
	for i, a := range sent[:2] {
		if a.Text != "cannot connect\nDB_PASSWORD=[hidden]\nclient_secret: '[hidden]'\n[hidden]\n" || !a.covered || a.withheld {
			t.Errorf("attachment %d: %+v", i, a)
		}
	}
	if sent[2].Text != printed || chat.Attachments[0].Text != printed {
		t.Error("the lines of a file, which the agent is to change, or the message itself were changed")
	}
	if prompt := desktopAttachmentsPrompt(sent[:1]); strings.Contains(prompt, "sunflower") || !strings.Contains(prompt, "[hidden] stands for a value") {
		t.Errorf("prompt = %s", prompt)
	}
	if text, covered := codeStudioCoverCredentials("exit status 1"); covered || text != "exit status 1" {
		t.Errorf("%q, %t", text, covered)
	}
}
