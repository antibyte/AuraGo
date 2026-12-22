package rules

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	promptsembed "aurago/prompts"
)

func matchedRuleIDs(c *Catalog, prompt string) []string {
	ids := []string{}
	for _, rule := range c.Match(MatchContext{Prompt: prompt}).Rules {
		ids = append(ids, rule.ID)
	}
	slices.Sort(ids)
	return ids
}

func TestKeywordMatchingWholeWords(t *testing.T) {
	t.Parallel()

	catalog, err := LoadCatalog(LoadOptions{PromptsDir: t.TempDir(), EmbeddedFS: promptsembed.FS})
	if err != nil {
		t.Fatalf("LoadCatalog: %v", err)
	}
	cases := []struct {
		prompt string
		want   string // comma separated rule ids, sorted
	}{
		// B
		{"Führe Docker Cleanup aus: Entferne dangling Images und gestoppte Container", "docker"},
		// C
		{"node.js newsletter", ""},
		{"Mach einen Snapshot vom Wetter", ""},
		{"erstelle ein Bild als Image", ""},
		{"Seite 3 im Buch", ""},
		{"deploy", ""},
		{"automation", ""},
		// D
		{"Start the Proxmox VM 100 on node pve", "proxmox"},
		{"starte die VM 100", "proxmox"},
		{"virtuelle Maschine anlegen", "proxmox"},
		{"in der virtuellen Maschine", "proxmox"},
		{"zwei PDFs zusammenfügen", "pdf"},
		// E
		{"用docker部署", "docker"},
		{"サーバーdockerを再起動", "docker"},
		{"docker컨테이너", "docker"},
		{"kvmx", ""},
		{"nvme", ""},
		{"vm_name vm2 2vm ävm vmä", ""},
		// boundaries, endings, whitespace, punctuation keywords, case
		{"Docker-Container neu starten", "docker"},
		{"das homepage-projekt", "homepage"},
		{"zwei containern", "docker"},
		{"beide Webseiten prüfen", "homepage"},
		{"the container's logs", "docker"},
		{"two virtual \n\t machines", "proxmox"},
		{"LANDING   PAGE", "homepage"},
		{"run it ad-hoc", "ansible"},
		{"lies SKILL.md.", "skill_creation"},
		{"siehe agentskills.io!", "skill_creation"},
		{"edit docker-compose please", "docker"},
		{"fix compose.yml", "docker"},
		{"my Dockerfiles", "docker"},
		{"a dockerized app, containerd, proxmoxer", ""},
	}
	for _, tc := range cases {
		if got := strings.Join(matchedRuleIDs(catalog, tc.prompt), ","); got != tc.want {
			t.Errorf("%q selected %q, want %q", tc.prompt, got, tc.want)
		}
	}
}

// H: a rule from the prompts dir is matched by the same rules with its own keywords.
func TestDiskRuleKeywordsMatchWholeWords(t *testing.T) {
	t.Parallel()

	dir := t.TempDir()
	ruleDir := filepath.Join(dir, "rules", "custom")
	if err := os.MkdirAll(ruleDir, 0o755); err != nil {
		t.Fatal(err)
	}
	body := "---\nid: custom\nkeywords: [blog, cat, \"release  notes\", 虚拟机, C++, .env, Ärger]\n---\n\nbody"
	if err := os.WriteFile(filepath.Join(ruleDir, "rule.md"), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	catalog, err := LoadCatalog(LoadOptions{PromptsDir: dir})
	if err != nil {
		t.Fatalf("LoadCatalog: %v", err)
	}
	for prompt, want := range map[string]bool{
		"zwei Blogs":          true,
		"weblog":              false,
		"blogger":             false,
		"a cat":               true,
		"cats":                false, // under 4 letters: no ending
		"concatenate":         false,
		"the release\nnotes":  true,
		"releasenotes":        false,
		"启动虚拟机吧":              true,
		"learn C++ today":     true,
		"open the .env file":  true,
		"the .environment":    false,
		"viel ÄRGER":          true,
		"Verärgerung":         false,
		"blo":                 false,
		"blog_post":           false,
		"(blog)/blog.example": true,
	} {
		if got := len(matchedRuleIDs(catalog, prompt)) == 1; got != want {
			t.Errorf("%q matched = %v, want %v", prompt, got, want)
		}
	}
}
