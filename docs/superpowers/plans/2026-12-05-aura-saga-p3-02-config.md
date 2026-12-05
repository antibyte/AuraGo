### Task 2: Config: the section `aura_saga`

The section has two halves. `aura_saga.ai` switches the AI storyteller, names its provider and model (empty means AuraGo's main model) and bounds the model calls per day. `aura_saga.narrator` switches the narrator, bounds the disk cache of spoken clips and the characters per day that may go to a cloud voice. Both halves are on by default; the counters bound the cost. A zero is a valid value and switches the feature off, so the loader must not turn an explicit zero into the default.

`NormalizeAuraSagaConfig` trims and checks the values and is called in three places: when the file is loaded, and in the two handlers that write the config. `SaveAuraSagaAIModel` writes only the two keys of the model choice and keeps the rest of the file as it is; the model page of the game uses it (Task 6). Contract: section 1.

**Files:**
- Test: `internal/config/aura_saga_test.go`
- Create: `internal/config/aura_saga.go`
- Modify: `internal/config/config_types.go` (one field of `Config`)
- Modify: `internal/config/config.go` (`load`: defaults and the normalise call)
- Modify: `internal/config/provider_references.go` (one line)
- Modify: `internal/config/decisions.go` (one row)
- Modify: `config_template.yaml` (the section with its comments)
- Test: `internal/server/aura_saga_config_test.go`
- Modify: `internal/server/config_handlers_main.go` (one normalise call)
- Modify: `internal/server/config_patch.go` (one normalise call)

- [ ] **Step 1: Write the failing config tests**

Five tests: the defaults and an explicit zero, the ranges, the template against the defaults of the loader, the save of the model choice, the provider reference.

File: `internal/config/aura_saga_test.go`

```go
package config

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

func loadAuraSagaYAML(t *testing.T, content string) (*Config, error) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "config.yaml")
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}
	return Load(path)
}

func TestAuraSagaDefaultsAndExplicitZero(t *testing.T) {
	want := AuraSagaConfig{
		AI:       AuraSagaAIConfig{Enabled: true, MaxCallsPerDay: 400},
		Narrator: AuraSagaNarratorConfig{Enabled: true, CacheMB: 200, MaxDailyCloudChars: 60000},
	}
	for name, content := range map[string]string{
		"empty file":   "{}\n",
		"null section": "aura_saga:\n",
		"null ai":      "aura_saga:\n  ai:\n",
	} {
		cfg, err := loadAuraSagaYAML(t, content)
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if cfg.AuraSaga != want {
			t.Fatalf("%s: aura_saga = %+v, want %+v", name, cfg.AuraSaga, want)
		}
	}
	cfg, err := loadAuraSagaYAML(t, "aura_saga:\n  ai:\n    enabled: false\n    max_calls_per_day: 0\n  narrator:\n    cache_mb: 0\n    max_daily_cloud_chars: 0\n")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.AuraSaga.AI.Enabled || cfg.AuraSaga.AI.MaxCallsPerDay != 0 || cfg.AuraSaga.Narrator.CacheMB != 0 || cfg.AuraSaga.Narrator.MaxDailyCloudChars != 0 {
		t.Fatalf("an explicit 0 or false was replaced: %+v", cfg.AuraSaga)
	}
}

func TestNormalizeAuraSagaConfigRefusesBadValues(t *testing.T) {
	trim := AuraSagaConfig{AI: AuraSagaAIConfig{Provider: "  p1 ", Model: " m "}}
	if err := NormalizeAuraSagaConfig(&trim); err != nil || trim.AI.Provider != "p1" || trim.AI.Model != "m" {
		t.Errorf("trim: %+v (%v)", trim.AI, err)
	}
	edge := AuraSagaConfig{
		AI:       AuraSagaAIConfig{Provider: strings.Repeat("ä", 200), MaxCallsPerDay: 100000},
		Narrator: AuraSagaNarratorConfig{CacheMB: 5000, MaxDailyCloudChars: 5000000},
	}
	if err := NormalizeAuraSagaConfig(&edge); err != nil {
		t.Errorf("upper edge refused: %v", err)
	}
	bad := map[string]struct {
		c   AuraSagaConfig
		key string
	}{
		"calls high":  {AuraSagaConfig{AI: AuraSagaAIConfig{MaxCallsPerDay: 100001}}, "ai.max_calls_per_day"},
		"calls low":   {AuraSagaConfig{AI: AuraSagaAIConfig{MaxCallsPerDay: -1}}, "ai.max_calls_per_day"},
		"cache high":  {AuraSagaConfig{Narrator: AuraSagaNarratorConfig{CacheMB: 5001}}, "narrator.cache_mb"},
		"chars high":  {AuraSagaConfig{Narrator: AuraSagaNarratorConfig{MaxDailyCloudChars: 5000001}}, "narrator.max_daily_cloud_chars"},
		"long name":   {AuraSagaConfig{AI: AuraSagaAIConfig{Model: strings.Repeat("a", 201)}}, "ai.model"},
		"control":     {AuraSagaConfig{AI: AuraSagaAIConfig{Provider: "p\x07x"}}, "ai.provider"},
		"inner break": {AuraSagaConfig{AI: AuraSagaAIConfig{Model: "a\nb"}}, "ai.model"},
	}
	for name, tc := range bad {
		c := tc.c
		err := NormalizeAuraSagaConfig(&c)
		if err == nil || !strings.Contains(err.Error(), tc.key) {
			t.Errorf("%s: error %v does not name %q", name, err, tc.key)
		}
	}
	if _, err := loadAuraSagaYAML(t, "aura_saga:\n  narrator:\n    cache_mb: 6000\n"); err == nil {
		t.Error("Load accepted narrator.cache_mb 6000")
	}
}

// The shipped template must describe the same defaults the loader applies.
func TestAuraSagaTemplateMatchesLoadDefaults(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "..", "config_template.yaml"))
	if err != nil {
		t.Fatalf("read config_template.yaml: %v", err)
	}
	var doc map[string]yaml.Node
	if err := yaml.Unmarshal(data, &doc); err != nil {
		t.Fatalf("parse template: %v", err)
	}
	node, ok := doc["aura_saga"]
	if !ok {
		t.Fatal("config_template.yaml has no aura_saga: block")
	}
	raw, err := yaml.Marshal(&node)
	if err != nil {
		t.Fatal(err)
	}
	var tpl AuraSagaConfig
	dec := yaml.NewDecoder(bytes.NewReader(raw))
	dec.KnownFields(true)
	if err := dec.Decode(&tpl); err != nil {
		t.Fatalf("template block does not decode into AuraSagaConfig: %v", err)
	}
	if err := NormalizeAuraSagaConfig(&tpl); err != nil {
		t.Fatalf("template values rejected: %v", err)
	}
	cfg, err := loadAuraSagaYAML(t, "{}\n")
	if err != nil {
		t.Fatal(err)
	}
	if tpl != cfg.AuraSaga {
		t.Fatalf("template %+v differs from loader defaults %+v", tpl, cfg.AuraSaga)
	}
}

func TestSaveAuraSagaAIModelKeepsTheRestOfTheFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.yaml")
	original := "# top comment\nserver:\n  host: 127.0.0.1 # keep me\naura_saga:\n  ai:\n    max_calls_per_day: 7\n    provider: old\n"
	if err := os.WriteFile(path, []byte(original), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := SaveAuraSagaAIModel(path, "p1", "model-x"); err != nil {
		t.Fatal(err)
	}
	stored, _ := os.ReadFile(path)
	for _, want := range []string{"# top comment", "# keep me", "host: 127.0.0.1", "max_calls_per_day: 7"} {
		if !strings.Contains(string(stored), want) {
			t.Errorf("file lost %q:\n%s", want, stored)
		}
	}
	cfg, err := Load(path)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.AuraSaga.AI.Provider != "p1" || cfg.AuraSaga.AI.Model != "model-x" || cfg.AuraSaga.AI.MaxCallsPerDay != 7 {
		t.Fatalf("after save: %+v", cfg.AuraSaga.AI)
	}
	// A file without the section gets it.
	bare := filepath.Join(t.TempDir(), "bare.yaml")
	if err := os.WriteFile(bare, []byte("server:\n  host: 127.0.0.1\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := SaveAuraSagaAIModel(bare, "", "m2"); err != nil {
		t.Fatal(err)
	}
	cfg, err = Load(bare)
	if err != nil || cfg.AuraSaga.AI.Model != "m2" || cfg.AuraSaga.AI.Provider != "" || !cfg.AuraSaga.AI.Enabled {
		t.Fatalf("bare file after save: %+v (%v)", cfg.AuraSaga.AI, err)
	}
}

func TestAuraSagaAIProviderReference(t *testing.T) {
	var c Config
	c.AuraSaga.AI.Provider = "p1"
	for _, ref := range c.ProviderReferences() {
		if ref.Path == "aura_saga.ai.provider" && ref.Role == "aura_saga_ai" && ref.ProviderID == "p1" {
			return
		}
	}
	t.Fatal("ProviderReferences lacks aura_saga.ai.provider")
}
```

- [ ] **Step 2: Run them and see the package fail to compile**

The type `AuraSagaConfig` does not exist yet.

Run: `go test ./internal/config -run "(?i)(AuraSaga)" -count=1`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL	aurago/internal/config [build failed]`

- [ ] **Step 3: Check the blast radius of the functions you are about to edit**

The root `CLAUDE.md` asks for a GitNexus impact check before an existing function is edited. Results measured for this task (`direction: "upstream"`; the index was 26 commits behind `HEAD`, so every count is a lower bound):

| Symbol | File | Risk | What this task does to it |
|---|---|---|---|
| `load` | `internal/config/config.go` | **CRITICAL**: every start of the server and every config test runs through it | Adds five default assignments and one call of `NormalizeAuraSagaConfig`, next to the same lines of the neighbour sections. It changes no existing line. |
| `validateDecisionsOnlyProviderReferences` | `internal/config/decisions.go` | **HIGH** | Adds one row to its table of provider references. |
| `Config.ProviderReferences` | `internal/config/provider_references.go` | LOW | Adds one `add(...)` line. |
| `handleUpdateConfig` | `internal/server/config_handlers_main.go` | LOW | Adds one normalise call before the write. |
| `applyConfigPatch` | `internal/server/config_patch.go` | LOW | Adds one normalise call. |

**Warning (CRITICAL and HIGH).** A mistake in `load` stops AuraGo from starting, and a wrong row in the decisions table refuses a valid config. The edits are safe only because each is an added line that follows the neighbour section line for line. Add exactly the lines of the diffs. If a diff does not apply, do not rearrange the function: find the neighbour lines (`ChibiSensei`, `Storymaker`) and add yours next to them. After the edits the whole package `internal/config` must pass, not only the new tests.

Run the check again before you edit (`impact` with `target` set to the symbol and `direction: "upstream"`). If a result is now higher than the table says, stop and report it before you change anything. An UNKNOWN result is not an all-clear: repeat the text search.


- [ ] **Step 4: Write the section**

File: `internal/config/aura_saga.go`

```go
package config

import (
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"
)

// AuraSagaConfig configures the AI storyteller and the narrator of the AuraSaga desktop app.
// The loader sets the defaults before the YAML is read, so an explicit 0 is a real 0.
type AuraSagaConfig struct {
	AI       AuraSagaAIConfig       `yaml:"ai" json:"ai"`
	Narrator AuraSagaNarratorConfig `yaml:"narrator" json:"narrator"`
}

// AuraSagaAIConfig is the model slot of the three AI endpoints. An empty Provider means AuraGo's
// main model; MaxCallsPerDay 0 switches the AI off.
type AuraSagaAIConfig struct {
	Enabled        bool   `yaml:"enabled" json:"enabled"`
	Provider       string `yaml:"provider" json:"provider"`
	Model          string `yaml:"model" json:"model"`
	MaxCallsPerDay int    `yaml:"max_calls_per_day" json:"max_calls_per_day"`
}

// AuraSagaNarratorConfig bounds the narration: the disk cache and the characters sent to cloud voices.
type AuraSagaNarratorConfig struct {
	Enabled            bool `yaml:"enabled" json:"enabled"`
	CacheMB            int  `yaml:"cache_mb" json:"cache_mb"`
	MaxDailyCloudChars int  `yaml:"max_daily_cloud_chars" json:"max_daily_cloud_chars"`
}

const (
	auraSagaDefaultMaxCallsPerDay     = 400
	auraSagaDefaultCacheMB            = 200
	auraSagaDefaultMaxDailyCloudChars = 60000

	auraSagaMaxCallsPerDay     = 100000
	auraSagaMaxCacheMB         = 5000
	auraSagaMaxDailyCloudChars = 5000000
	auraSagaMaxNameRunes       = 200
)

// NormalizeAuraSagaConfig trims provider and model and rejects an over-long name (more than 200
// runes), a control character, and a number outside its range: ai.max_calls_per_day 0 to 100000,
// narrator.cache_mb 0 to 5000, narrator.max_daily_cloud_chars 0 to 5000000. Nothing is clamped
// and no zero is replaced by a default.
func NormalizeAuraSagaConfig(c *AuraSagaConfig) error {
	c.AI.Provider = strings.TrimSpace(c.AI.Provider)
	c.AI.Model = strings.TrimSpace(c.AI.Model)
	if err := checkAuraSagaName("ai.provider", c.AI.Provider); err != nil {
		return err
	}
	if err := checkAuraSagaName("ai.model", c.AI.Model); err != nil {
		return err
	}
	if c.AI.MaxCallsPerDay < 0 || c.AI.MaxCallsPerDay > auraSagaMaxCallsPerDay {
		return fmt.Errorf("aura_saga: ai.max_calls_per_day must be 0–%d", auraSagaMaxCallsPerDay)
	}
	if c.Narrator.CacheMB < 0 || c.Narrator.CacheMB > auraSagaMaxCacheMB {
		return fmt.Errorf("aura_saga: narrator.cache_mb must be 0–%d", auraSagaMaxCacheMB)
	}
	if c.Narrator.MaxDailyCloudChars < 0 || c.Narrator.MaxDailyCloudChars > auraSagaMaxDailyCloudChars {
		return fmt.Errorf("aura_saga: narrator.max_daily_cloud_chars must be 0–%d", auraSagaMaxDailyCloudChars)
	}
	return nil
}

func checkAuraSagaName(key, v string) error {
	if utf8.RuneCountInString(v) > auraSagaMaxNameRunes {
		return fmt.Errorf("aura_saga: %s must be at most %d characters", key, auraSagaMaxNameRunes)
	}
	if strings.IndexFunc(v, unicode.IsControl) >= 0 {
		return fmt.Errorf("aura_saga: %s must not contain control characters", key)
	}
	return nil
}

// SaveAuraSagaAIModel changes only aura_saga.ai.provider and aura_saga.ai.model in the existing YAML
// file, in one write. Empty values select the main route.
func SaveAuraSagaAIModel(path, provider, model string) error {
	return saveConfigScalars(path, []configScalar{
		{field: []string{"aura_saga", "ai", "provider"}, value: provider},
		{field: []string{"aura_saga", "ai", "model"}, value: model},
	})
}
```

- [ ] **Step 5: Register the section: the field, the defaults, the normalise call, the provider reference, the template**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/internal/config/config_types.go b/internal/config/config_types.go
--- a/internal/config/config_types.go
+++ b/internal/config/config_types.go
@@ -2214,6 +2214,7 @@ type Config struct {
 	Storymaker        StorymakerConfig        `yaml:"storymaker" json:"storymaker"`
 	SVGGenerator      SVGGeneratorConfig      `yaml:"svg_generator" json:"svg_generator"`
 	ChibiSensei       ChibiSenseiConfig       `yaml:"chibi_sensei" json:"chibi_sensei"`
+	AuraSaga          AuraSagaConfig          `yaml:"aura_saga" json:"aura_saga"`
 	HomeDash          HomeDashConfig          `yaml:"homedash" json:"homedash"`
 	VirtualComputers  VirtualComputersConfig  `yaml:"virtual_computers"`
 	SecurityProxy     struct {
```

```diff
diff --git a/internal/config/config.go b/internal/config/config.go
--- a/internal/config/config.go
+++ b/internal/config/config.go
@@ -617,6 +617,13 @@ func load(path string, diagnosticBackup bool) (*Config, error) {
 	// The local chat runtime is on, but downloads nothing until an administrator confirms.
 	cfg.ChibiSensei.Runtime.Enabled = true
 
+	// AuraSaga: AI storyteller and narrator are on; the daily counters bound the cost.
+	cfg.AuraSaga.AI.Enabled = true
+	cfg.AuraSaga.AI.MaxCallsPerDay = auraSagaDefaultMaxCallsPerDay
+	cfg.AuraSaga.Narrator.Enabled = true
+	cfg.AuraSaga.Narrator.CacheMB = auraSagaDefaultCacheMB
+	cfg.AuraSaga.Narrator.MaxDailyCloudChars = auraSagaDefaultMaxDailyCloudChars
+
 	// HomeDash is on by default: nothing connects until a dashboard is open; the kiosk stays off.
 	cfg.HomeDash.Enabled = true
 	cfg.HomeDash.Kiosk.AllowControl = true
@@ -1162,6 +1169,9 @@ func load(path string, diagnosticBackup bool) (*Config, error) {
 	if err := NormalizeChibiSenseiConfig(&cfg.ChibiSensei); err != nil {
 		return nil, err
 	}
+	if err := NormalizeAuraSagaConfig(&cfg.AuraSaga); err != nil {
+		return nil, err
+	}
 	if err := NormalizeHomeDashConfig(&cfg.HomeDash); err != nil {
 		return nil, err
 	}
```

```diff
diff --git a/internal/config/provider_references.go b/internal/config/provider_references.go
--- a/internal/config/provider_references.go
+++ b/internal/config/provider_references.go
@@ -73,6 +73,7 @@ func (c *Config) ProviderReferences() []ProviderReference {
 	add("flows.ai_provider", "flows", strings.TrimSpace(c.Flows.AIProvider))
 	add("cyd_creator.model", "cyd_creator", c.CYDCreator.Model)
 	add("storymaker.agent.provider", "storymaker_agent", c.Storymaker.Agent.Provider)
+	add("aura_saga.ai.provider", "aura_saga_ai", c.AuraSaga.AI.Provider)
 	add("video_studio.plan.agent_provider", "video_studio_plan_agent", c.VideoStudio.Plan.AgentProvider)
 	add("chibi_sensei.generator.provider", "chibi_sensei_generator", c.ChibiSensei.Generator.Provider)
 	add("image_generation.provider", "image_generation", c.ImageGeneration.Provider)
```

```diff
diff --git a/internal/config/decisions.go b/internal/config/decisions.go
--- a/internal/config/decisions.go
+++ b/internal/config/decisions.go
@@ -157,6 +157,7 @@ func validateDecisionsOnlyProviderReferences(cfg *Config) error {
 		{"flows.ai_provider", cfg.Flows.AIProvider},
 		{"cyd_creator.model", cfg.CYDCreator.Model},
 		{"storymaker.agent.provider", cfg.Storymaker.Agent.Provider},
+		{"aura_saga.ai.provider", cfg.AuraSaga.AI.Provider},
 		{"video_studio.plan.agent_provider", cfg.VideoStudio.Plan.AgentProvider},
 		{"chibi_sensei.generator.provider", cfg.ChibiSensei.Generator.Provider},
 		{"image_generation.provider", cfg.ImageGeneration.Provider},
```

```diff
diff --git a/config_template.yaml b/config_template.yaml
--- a/config_template.yaml
+++ b/config_template.yaml
@@ -2465,6 +2465,18 @@ chibi_sensei:
         idle_minutes: 10            # a test model nobody used for this long is stopped (1-120)
         context_size: 4096          # tokens one test chat can hold (1024-32768)
 
+# AuraSaga: illustrated text adventures on the virtual desktop. The AI storyteller writes interludes, answers free speech and maps unknown sentences to commands; the narrator reads story text aloud with the TTS configured under tts.
+aura_saga:
+    ai:
+        enabled: true               # false switches every AI endpoint off; the game still plays with its written text
+        provider: ""                # provider id for the storyteller; empty = AuraGo's main model
+        model: ""                   # model override; empty = the provider's model
+        max_calls_per_day: 400      # model calls per local day over all AI endpoints (0-100000); 0 switches the AI off
+    narrator:
+        enabled: true               # false switches narration off
+        cache_mb: 200               # disk cache for spoken clips (0-5000); 0 keeps nothing
+        max_daily_cloud_chars: 60000  # characters per local day sent to a cloud voice (0-5000000); 0 forbids cloud voices
+
 # HomeDash: dashboards for lights, switches, sensors and cameras from every connected source (desktop app and wall displays).
 homedash:
     enabled: true                   # nothing connects to a device until a dashboard is open
```

- [ ] **Step 6: Run the new tests, then the whole config package**

Run: `go test ./internal/config -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0.

Run: `go test ./internal/config -count=1`

Expected: exit code 0. The whole package, because `load` is on the path of every test in it.

- [ ] **Step 7: Write the failing handler tests**

They send the body the config page sends (Task 3) and one bad value.

File: `internal/server/aura_saga_config_test.go`

```go
package server

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
)

// TestAuraSagaConfigPatchOfTheConfigPageIsAcceptedAndRoundTrips sends the PUT the config page produces for the
// AuraSaga block (data-path aura_saga.ai.* and aura_saga.narrator.*), checks the YAML on disk, the running
// configuration and the document GET /api/config hands back.
func TestAuraSagaConfigPatchOfTheConfigPageIsAcceptedAndRoundTrips(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.yaml")
	if err := os.WriteFile(path, []byte("server:\n  host: 127.0.0.1\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	cfg, err := config.Load(path)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConfigPath = path
	if !cfg.AuraSaga.AI.Enabled || cfg.AuraSaga.AI.MaxCallsPerDay != 400 || !cfg.AuraSaga.Narrator.Enabled ||
		cfg.AuraSaga.Narrator.CacheMB != 200 || cfg.AuraSaga.Narrator.MaxDailyCloudChars != 60000 {
		t.Fatalf("defaults of a config without the section: %+v", cfg.AuraSaga)
	}
	s := &Server{Cfg: cfg, Logger: slog.Default()}

	patch := `{"aura_saga":{"ai":{"enabled":false,"provider":"","model":"small-model","max_calls_per_day":0},"narrator":{"enabled":false,"cache_mb":0,"max_daily_cloud_chars":5000}}}`
	rec := httptest.NewRecorder()
	handleUpdateConfig(s).ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/api/config", strings.NewReader(patch)))
	if rec.Code != http.StatusOK {
		t.Fatalf("PUT = %d %s", rec.Code, rec.Body.String())
	}
	stored, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"aura_saga:", "model: small-model", "max_calls_per_day: 0", "cache_mb: 0", "max_daily_cloud_chars: 5000"} {
		if !strings.Contains(string(stored), want) {
			t.Errorf("config.yaml lacks %q:\n%s", want, stored)
		}
	}
	as := s.ConfigSnapshot().AuraSaga
	if as.AI.Enabled || as.AI.Model != "small-model" || as.AI.MaxCallsPerDay != 0 || as.Narrator.Enabled || as.Narrator.CacheMB != 0 || as.Narrator.MaxDailyCloudChars != 5000 {
		t.Errorf("the running configuration = %+v", as)
	}

	rec = httptest.NewRecorder()
	handleGetConfig(s).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/config", nil))
	var got struct {
		AuraSaga config.AuraSagaConfig `json:"aura_saga"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil || rec.Code != http.StatusOK {
		t.Fatalf("GET = %d %v\n%s", rec.Code, err, rec.Body.String())
	}
	if got.AuraSaga != as {
		t.Errorf("GET /api/config aura_saga = %+v, want %+v", got.AuraSaga, as)
	}
}

// One bad value is refused with its key named and the file stays as it was.
func TestAuraSagaConfigRefusesABadValueBeforeTheWrite(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.yaml")
	original := "server:\n  host: 127.0.0.1\n"
	if err := os.WriteFile(path, []byte(original), 0o600); err != nil {
		t.Fatal(err)
	}
	cfg, err := config.Load(path)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConfigPath = path
	s := &Server{Cfg: cfg, Logger: slog.Default()}
	rec := httptest.NewRecorder()
	handleUpdateConfig(s).ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/api/config", strings.NewReader(`{"aura_saga":{"ai":{"max_calls_per_day":100001}}}`)))
	if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), "ai.max_calls_per_day") {
		t.Fatalf("PUT = %d %s", rec.Code, rec.Body.String())
	}
	stored, err := os.ReadFile(path)
	if err != nil || string(stored) != original {
		t.Fatalf("a refused patch changed the config file: %v\n%s", err, stored)
	}
	if s.ConfigSnapshot().AuraSaga.AI.MaxCallsPerDay != 400 {
		t.Errorf("a refused patch changed the running configuration")
	}
}
```

- [ ] **Step 8: Run them and see the bad value accepted**

Without the normalise call the handler writes a value outside its range.

Run: `go test ./internal/server -run "(?i)(AuraSagaConfig)" -count=1`

Expected: FAIL (exit code not 0). The output contains a line like: `--- FAIL: TestAuraSagaConfigRefusesABadValueBeforeTheWrite (0.00s)`

- [ ] **Step 9: Normalise the section in the two handlers that write the config**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/internal/server/config_handlers_main.go b/internal/server/config_handlers_main.go
--- a/internal/server/config_handlers_main.go
+++ b/internal/server/config_handlers_main.go
@@ -711,6 +711,10 @@ func handleUpdateConfig(s *Server) http.HandlerFunc {
 			jsonError(w, err.Error(), http.StatusBadRequest)
 			return
 		}
+		if err := config.NormalizeAuraSagaConfig(&validateCfg.AuraSaga); err != nil {
+			jsonError(w, err.Error(), http.StatusBadRequest)
+			return
+		}
 		if err := config.NormalizeHomeDashConfig(&validateCfg.HomeDash); err != nil {
 			jsonError(w, err.Error(), http.StatusBadRequest)
 			return
```

```diff
diff --git a/internal/server/config_patch.go b/internal/server/config_patch.go
--- a/internal/server/config_patch.go
+++ b/internal/server/config_patch.go
@@ -121,6 +121,9 @@ func applyConfigPatch(s *Server, patch map[string]interface{}) (*config.Config,
 	if err := config.NormalizeChibiSenseiConfig(&validateCfg.ChibiSensei); err != nil {
 		return nil, err
 	}
+	if err := config.NormalizeAuraSagaConfig(&validateCfg.AuraSaga); err != nil {
+		return nil, err
+	}
 	if err := config.NormalizeHomeDashConfig(&validateCfg.HomeDash); err != nil {
 		return nil, err
 	}
```

- [ ] **Step 10: Run the handler tests and build everything**

Run: `go test ./internal/server -run "(?i)(AuraSagaConfig)" -count=1`

Expected: exit code 0.

Run: `test -z "$(gofmt -l internal/config/aura_saga.go internal/config/aura_saga_test.go internal/config/config.go internal/config/config_types.go internal/server/aura_saga_config_test.go)"`

Expected: exit code 0. It prints nothing.

Run: `go build ./...`

Expected: exit code 0.

- [ ] **Step 11: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add internal/config/aura_saga.go internal/config/aura_saga_test.go internal/config/config_types.go internal/config/config.go internal/config/provider_references.go internal/config/decisions.go config_template.yaml internal/server/aura_saga_config_test.go internal/server/config_handlers_main.go internal/server/config_patch.go
git diff --cached --name-only
git commit -m "feat(aura-saga): config section aura_saga" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- internal/config/aura_saga.go internal/config/aura_saga_test.go internal/config/config_types.go internal/config/config.go internal/config/provider_references.go internal/config/decisions.go config_template.yaml internal/server/aura_saga_config_test.go internal/server/config_handlers_main.go internal/server/config_patch.go
```
