package agent

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/memory"
	"aurago/internal/security"
)

// The spec asked for this table next to task_rules_test.go; it covers what the
// agent does to a prompt before the rule keywords see it.
func TestTaskRulePromptHandling(t *testing.T) {
	t.Parallel()

	cfg := &config.Config{}
	cfg.Rules.Enabled = true
	cfg.Directories.PromptsDir = t.TempDir()

	// The format of assembleEmailNotificationPrompt in internal/tools/email_watcher.go.
	mail := func(summary string) string {
		return fmt.Sprintf("[EMAIL NOTIFICATION] Account: %s (%s) - %d new email(s) in %s.%s\n\nYou can use fetch_email with account \"%s\" for full content or send_email to reply.",
			"Work", "me@example.com", 1, "INBOX",
			"\n\nEmail summary:\n"+security.IsolateExternalData(summary), "work")
	}
	cases := []struct {
		name   string
		prompt string
		want   string
	}{
		{"A mail", mail("\n1. Ihr Paket liegt im Container-Terminal bereit"), ""},
		{"A mail with tracking url", mail("\n1. Ihr Paket: https://track.example.com/p?vm=1&c=vm"), ""},
		{"A mail asking for a website", mail("\n1. build a website with docker"), ""},
		{"url outside a fence", "Status: https://track.example.com/vm/vm?x=vm und www.example.com/proxmox", ""},
		{"url as model", "bau mir eine Website wie https://example.com/vm", "homepage"},
		{"url then CJK", "见https://example.com/vm的docker", "docker"},
		{"markdown link", "[docker](https://example.com/vm) bitte", "docker"},
		{"url does not decide the workflow", "erstelle ein Bild von https://example.com/seite", ""},
		{"unclosed fence", "Lies das <external_data>\nproxmox website", ""},
		{"text after a fence", security.IsolateExternalData("proxmox") + "\nstarte docker", "docker"},
		{"bare domains stay", "nutze agentskills.io", "skill_creation"},
		{"B", "Führe Docker Cleanup aus: Entferne dangling Images und gestoppte Container", "docker"},
		{"C node", "node.js newsletter", ""},
		{"C snapshot", "Mach einen Snapshot vom Wetter", ""},
		{"C image", "erstelle ein Bild als Image", ""},
		{"C book page", "Seite 3 im Buch", ""},
		{"C deploy", "deploy", ""},
		{"C automation", "automation", ""},
		{"C create page", "erstelle eine Seite", "homepage"},
		{"D pve", "Start the Proxmox VM 100 on node pve", "proxmox"},
		{"D vm", "starte die VM 100", "proxmox"},
		{"D german", "virtuelle Maschine anlegen", "proxmox"},
		{"E cjk", "用docker部署", "docker"},
		{"E kvmx nvme", "kvmx nvme", ""},
		// The heartbeat is always delivered fenced (LoopbackContext); this is its safety sentence.
		{"F heartbeat", security.IsolateExternalData("[SYSTEM HEARTBEAT] This heartbeat is a read-only status check by default. Do not edit homepage or project files, do not build or deploy websites, and do not change external systems unless the additional user instructions explicitly request that action."), ""},
	}
	for _, tc := range cases {
		ids := buildTaskRulePromptContext(cfg, tc.prompt, nil, nil, "", nil).RuleIDs
		slices.Sort(ids)
		if got := strings.Join(ids, ","); got != tc.want {
			t.Errorf("%s: selected %q, want %q", tc.name, got, tc.want)
		}
	}
}

// Telegram, Discord, Rocket.Chat and WhatsApp fence the owner's message too, and
// a voice transcript arrives fenced even in the authenticated human text.
func TestTaskRuleMessageUsesTheOwnersText(t *testing.T) {
	t.Parallel()

	typed := "starte die Proxmox VM"
	fenced := security.IsolateExternalData(typed + " <now>")
	for _, tc := range []struct {
		name string
		run  RunConfig
		want bool
	}{
		{"typed", RunConfig{HumanInput: memory.NewHumanInput(typed, "s")}, true},
		{"voice", RunConfig{HumanInput: memory.NewHumanInput(fenced, "s")}, true},
		{"no human", RunConfig{}, false},
		{"co-agent", RunConfig{HumanInput: memory.NewHumanInput(typed, "s"), DelegatedTask: "x"}, false},
	} {
		got := ruleSearchText(taskRuleMessage(tc.run, fenced))
		if strings.Contains(got, "Proxmox VM") != tc.want {
			t.Errorf("%s: searched text %q, owner words wanted = %v", tc.name, got, tc.want)
		}
	}
}

// Cron, follow-up and planner prompts reach the loop over the internal chat API
// with the source "follow_up" and unfenced, so their words select rules. What
// LoopbackContext delivers is fenced as a whole and selects none.
func TestTaskRuleTextOfScheduledAndRelayedRuns(t *testing.T) {
	t.Parallel()

	cfg := &config.Config{}
	cfg.Rules.Enabled = true
	cfg.Directories.PromptsDir = t.TempDir()

	// The format of the cron callback in cmd/aurago/main.go.
	cron := "[SYSTEM CRON TRIGGER] It is time to execute the following scheduled task: Build a homepage"
	for _, tc := range []struct {
		name, source, message, want string
	}{
		{"cron", "follow_up", cron, "homepage"},
		{"cron with nested fence", "follow_up", cron + "\n" + security.IsolateExternalData("proxmox vm"), "homepage"},
		{"mqtt", "mqtt", security.IsolateExternalData(cron), ""},
	} {
		run := RunConfig{Config: cfg, MessageSource: tc.source}
		got := buildTaskRulePromptContext(cfg, taskRuleMessage(run, tc.message), nil, nil, "", nil).RuleIDs
		if strings.Join(got, ",") != tc.want {
			t.Errorf("%s: selected %v, want %q", tc.name, got, tc.want)
		}
	}

	// A generic file tool names no rule; the cron text has to bring it.
	state := &agentLoopState{runCfg: RunConfig{Config: cfg, MessageSource: "follow_up"}}
	if _, blocked := ensureTaskRulesBeforeToolExecution(state, ToolCall{Action: "filesystem"}, cron); !blocked {
		t.Fatal("cron text did not load the homepage rule before a generic file tool")
	}
	if !strings.Contains(state.flags.TaskRules, "Homepage Workflow") {
		t.Fatalf("missing homepage rule:\n%s", state.flags.TaskRules)
	}
}
