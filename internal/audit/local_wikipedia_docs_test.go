package audit

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func requireAll(t *testing.T, name, doc string, wants []string) {
	t.Helper()
	for _, want := range wants {
		if !strings.Contains(doc, want) {
			t.Errorf("%s is missing %q", name, want)
		}
	}
}

func TestLocalWikipediaGuideCoversOperatorTopics(t *testing.T) {
	t.Parallel()
	doc := readRepoFile(t, "documentation/local-wikipedia.md")
	requireAll(t, "documentation/local-wikipedia.md", doc, []string{
		"# Local Wikipedia",
		"## Sizes",
		"## Install, update and disk space",
		"## Where the files live",
		"## The agent tool",
		"## The desktop app",
		"## Dashboard",
		"## Permissions and API",
		"## Troubleshooting",
		"## Privacy and network",
		"## Licenses",
		"## Limits",
		"## Acceptance (October 2026)",
		"`insufficient_disk_space`", "`free_space_unknown`", "`checksum_mismatch`", "`download_failed`",
		"`catalog_unreachable`", "`zim_unreadable`", "`state_unreadable`", "`fulltext_unsupported`", "`busy`", "`disabled`",
		"`data_dir_invalid`", "`already_installed`",
		"opds.library.kiwix.org", "download.kiwix.org", "HTTPS",
		"CC BY-SA 4.0", "Wikimedia Foundation",
		"ReadWritePaths", "/app/data/wikipedia", "aurago_data",
		"max(1 GiB, 1 % of the edition size)",
		"`local_wikipedia`", "ui/js/desktop/apps/local-wikipedia/AGENTS.md",
		"/api/local-wikipedia/install", "/api/desktop/local-wikipedia/content/",
		"`readable`", "`loading`",
	})
}

func TestLocalWikipediaManualIntegrationSections(t *testing.T) {
	t.Parallel()
	en := readRepoFile(t, "documentation/manuals/en/08-integrations.md")
	requireAll(t, "manual/en/08-integrations.md", en, []string{
		"[Data, Documents & Knowledge](#data-documents--knowledge)",
		"[Local Wikipedia](#local-wikipedia)",
		"### Local Wikipedia",
		"#### Web UI Setup",
		"local_wikipedia:",
		"(../../local-wikipedia.md)",
		"(07-configuration.md#local-wikipedia)",
	})
	de := readRepoFile(t, "documentation/manuals/de/08-integrations.md")
	requireAll(t, "manual/de/08-integrations.md", de, []string{
		"[Daten, Dokumente & Wissen](#daten-dokumente--wissen)",
		"[Lokale Wikipedia](#lokale-wikipedia)",
		"### Lokale Wikipedia",
		"#### Einrichtung in der Web-UI",
		"local_wikipedia:",
		"(../../local-wikipedia.md)",
		"(07-configuration.md#lokale-wikipedia)",
	})
	if strings.Index(en, "### Local Wikipedia") > strings.Index(en, "## Testing Integrations") {
		t.Error("English Local Wikipedia section must come before Testing Integrations")
	}
	if strings.Index(de, "### Lokale Wikipedia") > strings.Index(de, "## Integrationen testen") {
		t.Error("German Lokale Wikipedia section must come before Integrationen testen")
	}
}

func TestLocalWikipediaManualConfigurationReference(t *testing.T) {
	t.Parallel()
	en := readRepoFile(t, "documentation/manuals/en/07-configuration.md")
	requireAll(t, "manual/en/07-configuration.md", en, []string{
		"### Local Wikipedia",
		"| `local_wikipedia` | Offline Wikipedia edition (Kiwix ZIM), agent tool and desktop app. |",
		"update_check: true        # daily catalog check; updates still need a click",
	})
	de := readRepoFile(t, "documentation/manuals/de/07-configuration.md")
	requireAll(t, "manual/de/07-configuration.md", de, []string{
		"### Lokale Wikipedia",
		"| `local_wikipedia` | Offline-Wikipedia (Kiwix-ZIM), Agenten-Tool und Desktop-App |",
		"update_check: true        # tägliche Katalogprüfung; Updates nur per Klick",
	})
	if got := strings.Count(de, "| `local_wikipedia` |"); got != 2 {
		t.Errorf("German chapter 7 must list local_wikipedia in both block tables, found %d rows", got)
	}
	if !strings.Contains(readRepoFile(t, "config_template.yaml"), "\nlocal_wikipedia:\n") {
		t.Error("config_template.yaml must contain the local_wikipedia block (slice 3)")
	}
}

func TestLocalWikipediaManualToolDashboardAndAPIEntries(t *testing.T) {
	t.Parallel()
	cases := map[string][]string{
		"documentation/manuals/en/06-tools.md":          {"| **Local Wikipedia** | `local_wikipedia`"},
		"documentation/manuals/de/06-tools.md":          {"| **Lokale Wikipedia** | `local_wikipedia`"},
		"documentation/manuals/en/13-dashboard.md":      {"Local Wikipedia shows **New edition**"},
		"documentation/manuals/de/13-dashboard.md":      {"Lokale Wikipedia zeigt **Neue Ausgabe**"},
		"documentation/manuals/en/22-internal-tools.md": {"### `local_wikipedia`", "| `offset` | integer |"},
		"documentation/manuals/de/22-internal-tools.md": {"### `local_wikipedia`"},
		"documentation/manuals/en/21-api-reference.md": {
			"[Memory & Knowledge APIs](#memory--knowledge-apis)", "[Local Wikipedia](#local-wikipedia-api)",
			"[SSE Events](#sse-events)", "### Local Wikipedia API",
			"POST /api/local-wikipedia/install", "GET  /api/desktop/local-wikipedia/content/{path}",
		},
		"documentation/manuals/de/21-api-reference.md": {
			"[Memory- & Wissens-APIs](#memory---wissens-apis)", "[Lokale Wikipedia](#local-wikipedia-api)",
			"[SSE Events](#sse-events)", "### Local Wikipedia API",
			"POST /api/local-wikipedia/install", "GET  /api/desktop/local-wikipedia/content/{path}",
		},
	}
	for path, wants := range cases {
		requireAll(t, path, readRepoFile(t, path), wants)
	}
}

func TestLocalWikipediaReadmeMention(t *testing.T) {
	t.Parallel()
	readme := readRepoFile(t, "README.md")
	requireAll(t, "README.md", readme, []string{
		"- **Wikipedia in your pocket.**",
		"[Local Wikipedia](documentation/local-wikipedia.md)",
	})
}

func TestLocalWikipediaContractIsRouted(t *testing.T) {
	t.Parallel()
	root := readRepoFile(t, "AGENTS.md")
	if !strings.Contains(root, "`internal/localwiki/AGENTS.md`") {
		t.Error("root AGENTS.md must route Local Wikipedia in the Child DOX Index")
	}
	requireAll(t, "AGENTS.md", root, []string{"| Local Wikipedia Contract |"})
	contract := readRepoFile(t, "internal/localwiki/AGENTS.md")
	requireAll(t, "internal/localwiki/AGENTS.md", contract, []string{
		"## Purpose", "## Ownership", "## Local Contracts", "### Local Wikipedia Contract", "## Verification", "## Child DOX Index",
		"no CGO", "HTTPS only", "max(1 GiB, 1 % of size)", "refcounted", "`interrupted`", "Content-Security-Policy",
		"`security.IsolateExternalData`", "GPL", "internal/zim", "ui/js/desktop/apps/local-wikipedia/AGENTS.md",
	})
	// The app has its own guide, and the index of the desktop apps names it.
	requireAll(t, "ui/js/desktop/apps/AGENTS.md", readRepoFile(t, "ui/js/desktop/apps/AGENTS.md"), []string{
		"`local-wikipedia/AGENTS.md`",
	})
	requireAll(t, "ui/js/desktop/apps/local-wikipedia/AGENTS.md", readRepoFile(t, "ui/js/desktop/apps/local-wikipedia/AGENTS.md"), []string{
		"`local-wikipedia*.js`", "## Local Contracts",
	})
}

func TestLocalWikipediaThirdPartyRecords(t *testing.T) {
	t.Parallel()
	notices := readRepoFile(t, "licences/THIRD_PARTY_NOTICES.md")
	requireAll(t, "THIRD_PARTY_NOTICES.md", notices, []string{
		"| klauspost/compress", "| ulikunitz/xz", "| blevesearch/snowballstem",
		"https://github.com/ulikunitz/xz", "https://github.com/blevesearch/snowballstem", "https://github.com/klauspost/compress",
		"## Local Wikipedia content and formats", "CC BY-SA 4.0", "Wikimedia Foundation",
		"internal/zim/testdata/", "scripts/localwiki/fixtures/", "internal/localwiki/testdata/",
	})
	for _, dir := range []string{"internal/zim/testdata", "scripts/localwiki/fixtures", "internal/localwiki/testdata"} {
		if _, err := os.Stat(repoPath(filepath.FromSlash(dir))); err != nil {
			t.Errorf("THIRD_PARTY_NOTICES.md names %s, which must exist: %v", dir, err)
		}
	}
	libraries := readRepoFile(t, "licences/THIRD_PARTY_LIBRARIES.md")
	requireAll(t, "THIRD_PARTY_LIBRARIES.md", libraries, []string{
		"| `github.com/blevesearch/snowballstem` |", "| `github.com/klauspost/compress` |", "| `github.com/ulikunitz/xz` |",
		"Kiwix Wikipedia ZIM edition",
	})
	section2 := libraries[strings.Index(libraries, "## 2. Go"):strings.Index(libraries, "## 3. Frontend")]
	if strings.Contains(section2, "klauspost/compress") {
		t.Error("klauspost/compress is a direct dependency now and must leave section 2")
	}
	requireAll(t, "documentation/dependencies.md", readRepoFile(t, "documentation/dependencies.md"), []string{
		"| ulikunitz/xz |", "GO-2025-3922",
	})
	gomod := readRepoFile(t, "go.mod")
	for _, module := range []string{"github.com/klauspost/compress ", "github.com/ulikunitz/xz ", "github.com/blevesearch/snowballstem "} {
		found := false
		for _, line := range strings.Split(gomod, "\n") {
			if strings.Contains(line, module) {
				found = true
				if strings.Contains(line, "// indirect") {
					t.Errorf("go.mod lists %s as indirect; Local Wikipedia imports it directly", strings.TrimSpace(module))
				}
			}
		}
		if !found {
			t.Errorf("go.mod does not require %s", strings.TrimSpace(module))
		}
	}
}
