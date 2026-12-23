package prompts

import (
	"aurago/internal/promptsource"
	"context"
	"crypto/sha256"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"aurago/internal/memory"
	"aurago/internal/security"
	promptsembed "aurago/prompts"

	"gopkg.in/yaml.v3"
)

// PromptSourceStatus distinguishes compatible plain Markdown from valid and
// malformed frontmatter-bearing prompt sources.
type PromptSourceStatus uint8

const (
	PromptSourcePlain PromptSourceStatus = iota + 1
	PromptSourceValidFrontmatter
	PromptSourceMalformedFrontmatter
)

type loadedPromptSource struct {
	module   PromptModule
	source   promptSourceOrigin
	revision promptFileRevision
}

func promptFileRevisionFor(data []byte, info fs.FileInfo) promptFileRevision {
	revision := promptFileRevision{size: int64(len(data)), digest: sha256.Sum256(data)}
	if info != nil {
		revision.modTime = info.ModTime()
		revision.size = info.Size()
	}
	return revision
}

func samePromptFileRevision(left, right promptFileRevision) bool {
	return left.modTime.Equal(right.modTime) && left.size == right.size && left.digest == right.digest
}

func loadPromptSourceWithEmbeddedFallback(diskPath, embeddedPath string, logger *slog.Logger) (loadedPromptSource, bool) {
	logger = normalizePromptLogger(logger)
	var fallbackRevision promptFileRevision
	fallbackFromDisk := false
	if strings.TrimSpace(diskPath) != "" {
		if data, err := os.ReadFile(diskPath); err == nil {
			info, _ := os.Stat(diskPath)
			module, status, parseErr := ParsePromptSource(diskPath, string(data), logger)
			if parseErr == nil && status != PromptSourceMalformedFrontmatter {
				return loadedPromptSource{
					module: module, source: promptSourceDisk, revision: promptFileRevisionFor(data, info),
				}, true
			}
			fallbackRevision = promptFileRevisionFor(data, info)
			fallbackFromDisk = true
		} else if !os.IsNotExist(err) {
			logger.Warn("Skipping unreadable prompt source",
				"file", filepath.Base(diskPath), "error_class", "read_error")
		}
	}

	embeddedPath = strings.TrimPrefix(filepath.ToSlash(filepath.Clean(embeddedPath)), "./")
	if embeddedPath == "" || embeddedPath == "." {
		return loadedPromptSource{}, false
	}
	data, err := fs.ReadFile(promptsembed.FS, embeddedPath)
	if err != nil {
		return loadedPromptSource{}, false
	}
	module, status, parseErr := ParsePromptSource(embeddedPath, string(data), logger)
	if parseErr != nil || status == PromptSourceMalformedFrontmatter {
		return loadedPromptSource{}, false
	}
	loaded := loadedPromptSource{
		module: module, source: promptSourceEmbed, revision: promptFileRevisionFor(data, nil),
	}
	if fallbackFromDisk {
		loaded.source = promptSourceDiskFallbackEmbed
		loaded.revision = fallbackRevision
	}
	return loaded, true
}

// ParsePromptSource parses one prompt source without allowing malformed
// frontmatter to degrade into unconditional core instructions.
func ParsePromptSource(filename, content string, logger *slog.Logger) (PromptModule, PromptSourceStatus, error) {
	mod, err := parsePromptModule(content)
	if err == nil && (strings.Contains(filepath.ToSlash(filename), "/personalities/") || strings.HasPrefix(filepath.ToSlash(filename), "personalities/")) {
		err = ValidatePersonalitySource(content)
	}
	if err == nil {
		return *mod, PromptSourceValidFrontmatter, nil
	}
	if !promptSourceStartsWithFrontmatter(content) {
		return PromptModule{
			Metadata: PromptMetadata{
				ID:       strings.TrimSuffix(filepath.Base(filename), ".md"),
				Priority: 100,
				Tags:     []string{"core"},
				Meta:     memory.DefaultPersonalityMeta(),
			},
			Content: content,
		}, PromptSourcePlain, nil
	}
	if logger != nil {
		logger.Warn("Skipping prompt source with malformed frontmatter",
			"file", filepath.Base(filename), "error_class", "malformed_frontmatter")
	}
	return PromptModule{}, PromptSourceMalformedFrontmatter, err
}

// ReadEmbeddedPromptSource returns one validated immutable prompt source.
func ReadEmbeddedPromptSource(path string, logger *slog.Logger) (PromptModule, bool) {
	path = strings.TrimPrefix(filepath.ToSlash(filepath.Clean(path)), "./")
	data, err := fs.ReadFile(promptsembed.FS, path)
	if err != nil {
		return PromptModule{}, false
	}
	module, status, err := ParsePromptSource(path, string(data), logger)
	if err != nil || status == PromptSourceMalformedFrontmatter {
		return PromptModule{}, false
	}
	return module, true
}

func promptSourceStartsWithFrontmatter(content string) bool {
	content = strings.TrimPrefix(content, "\xEF\xBB\xBF")
	content = strings.ReplaceAll(content, "\r\n", "\n")
	content = strings.TrimLeft(content, "\r\n ")
	return strings.HasPrefix(content, "---")
}

func parseOrFallback(filename, content string, logger *slog.Logger) (PromptModule, PromptSourceStatus, error) {
	return ParsePromptSource(filename, content, logger)
}

func addPromptModule(moduleMap map[string]PromptModule, key, filename, content string, logger *slog.Logger) bool {
	mod, status, err := parseOrFallback(filename, content, logger)
	if err != nil || status == PromptSourceMalformedFrontmatter {
		return false
	}
	moduleMap[key] = mod
	return true
}

func loadPromptModules(dir string, logger *slog.Logger) []PromptModule {
	logger = normalizePromptLogger(logger)
	now := time.Now()
	// --- Fast path: check cache validity (TTL + disk files) ---
	promptCacheMu.RLock()
	cached, ok := promptCacheByDir[dir]
	promptCacheMu.RUnlock()

	if ok {
		if !promptCacheStale(dir, cached.revisions) {
			promptCacheMu.Lock()
			c := promptCacheByDir[dir]
			c.checked = now
			c.lastUsed = now
			promptCacheByDir[dir] = c
			promptCacheMu.Unlock()
			return cached.modules
		}
	}

	// --- Slow path: embedded FS is the immutable system base; disk overlays user customizations ---
	//
	// System prompts (identity.md, rules.md, etc.) live only in the binary embed.
	// Root-level tools_*.md files are legacy/manual material and are intentionally
	// kept out of the global prompt; detailed manuals are loaded via discover_tools
	// or targeted dynamic guide injection.
	// Users may add or override any prompt by placing a same-named .md file in
	// the on-disk promptsDir.  The disk copy always wins over the embedded copy.
	moduleMap := make(map[string]PromptModule)

	// 1. Seed from embedded FS (system prompts — tamper-proof in the binary)
	_ = fs.WalkDir(promptsembed.FS, ".", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		// Only root-level .md files belong to the module system; sub-directories
		// (personalities/, templates/, tools_manuals/) are handled separately.
		if strings.Contains(path, "/") || !strings.HasSuffix(path, ".md") {
			return nil
		}
		if isExcludedRootPromptModule(path) {
			return nil
		}
		data, err := fs.ReadFile(promptsembed.FS, path)
		if err != nil {
			return nil
		}
		addPromptModule(moduleMap, strings.ToLower(path), path, string(data), logger)
		return nil
	})

	// 2. Overlay with on-disk files (user identity.md or custom prompts override the embedded versions)
	revisions := make(map[string]promptFileRevision)
	if files, err := os.ReadDir(dir); err == nil {
		for _, file := range files {
			if file.IsDir() || !strings.HasSuffix(file.Name(), ".md") {
				continue
			}
			if isExcludedRootPromptModule(file.Name()) {
				continue
			}
			path := filepath.Join(dir, file.Name())
			data, err := os.ReadFile(path)
			if err != nil {
				logger.Warn("Failed to read prompt file",
					"file", filepath.Base(path), "error_class", "read_error")
				continue
			}
			info, _ := file.Info()
			revisions[path] = promptFileRevisionFor(data, info)
			key := strings.ToLower(file.Name())
			addPromptModule(moduleMap, key, file.Name(), string(data), logger)
		}
	} else if len(moduleMap) == 0 {
		logger.Error("Failed to read prompts directory and no embedded modules loaded",
			"directory", filepath.Base(filepath.Clean(dir)), "error_class", "read_directory_error")
	}

	// Convert map to slice
	modules := make([]PromptModule, 0, len(moduleMap))
	for _, m := range moduleMap {
		modules = append(modules, m)
	}

	// Sort modules by ID to ensure deterministic output
	sort.SliceStable(modules, func(i, j int) bool {
		return modules[i].Metadata.ID < modules[j].Metadata.ID
	})

	// Update cache
	promptCacheMu.Lock()
	if _, exists := promptCacheByDir[dir]; !exists && len(promptCacheByDir) >= staticPromptCacheLimit {
		evictOldestPromptModuleCacheEntryLocked()
	}
	promptCacheByDir[dir] = promptDirCache{modules: modules, revisions: revisions, checked: now, lastUsed: now}
	promptCacheMu.Unlock()

	if ok {
		logger.Debug("[PromptCache] Reloaded (files changed)", "dir", dir, "count", len(modules))
	} else {
		logger.Debug("[PromptCache] Populated", "dir", dir, "count", len(modules))
	}

	return modules
}

func touchPromptModuleCacheEntry(dir string, now time.Time) {
	promptCacheMu.Lock()
	entry, ok := promptCacheByDir[dir]
	if ok {
		entry.lastUsed = now
		promptCacheByDir[dir] = entry
	}
	promptCacheMu.Unlock()
}

func evictOldestPromptModuleCacheEntryLocked() {
	oldestKey := ""
	var oldest time.Time
	for key, entry := range promptCacheByDir {
		if oldestKey == "" || entry.lastUsed.Before(oldest) {
			oldestKey = key
			oldest = entry.lastUsed
		}
	}
	if oldestKey != "" {
		delete(promptCacheByDir, oldestKey)
	}
}

func isRootToolPromptModule(name string) bool {
	base := strings.ToLower(filepath.Base(name))
	return strings.HasPrefix(base, "tools_") && strings.HasSuffix(base, ".md")
}

func isExcludedRootPromptModule(name string) bool {
	base := strings.ToLower(filepath.Base(name))
	return base == "mission_preparation.md" || isRootToolPromptModule(base)
}

// promptCacheStale returns true if any tracked file has a different content
// revision, or if the directory now has different files than when the cache
// was built. The digest catches atomic rewrites that preserve metadata.
func promptCacheStale(dir string, revisions map[string]promptFileRevision) bool {
	files, err := os.ReadDir(dir)
	if err != nil {
		return true
	}
	newCount := 0
	for _, file := range files {
		if file.IsDir() || !strings.HasSuffix(file.Name(), ".md") {
			continue
		}
		if isExcludedRootPromptModule(file.Name()) {
			continue
		}
		newCount++
		path := filepath.Join(dir, file.Name())
		info, err := file.Info()
		if err != nil {
			return true
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return true
		}
		if cached, ok := revisions[path]; !ok || !samePromptFileRevision(cached, promptFileRevisionFor(data, info)) {
			return true
		}
	}
	return newCount != len(revisions)
}

// ClearPromptCache invalidates every prompt-derived cache and advances the
// process generation used by agent-local base-prompt caches.
func ClearPromptCache() {
	promptCacheMu.Lock()
	promptCacheByDir = make(map[string]promptDirCache)
	promptCacheMu.Unlock()

	guideCacheMu.Lock()
	guideCache = make(map[string]guideCacheEntry)
	guideCacheMu.Unlock()

	personalityCacheMu.Lock()
	personalityCache = make(map[string]personalityCacheEntry)
	personalityCacheMu.Unlock()

	metaCacheMu.Lock()
	metaCache = make(map[string]metaCacheEntry)
	metaCacheMu.Unlock()

	promptCacheGeneration.Add(1)
}

func parsePromptModule(raw string) (*PromptModule, error) {
	frontmatter, body, present, err := promptsource.Split(raw)
	if err != nil {
		return nil, err
	}
	if !present {
		return nil, fmt.Errorf("no frontmatter found")
	}

	meta := PromptMetadata{Meta: memory.DefaultPersonalityMeta()}
	err = yaml.Unmarshal([]byte(frontmatter), &meta)
	if err != nil {
		return nil, err
	}

	return &PromptModule{
		Metadata: meta,
		Content:  strings.TrimSpace(body),
	}, nil
}

func filterModules(modules []PromptModule, flags *ContextFlags) []PromptModule {
	// Pre-allocate with estimated capacity (typically 50-70% of modules match)
	filtered := make([]PromptModule, 0, len(modules))
	for _, mod := range modules {
		if mod.ShouldInclude(flags) {
			filtered = append(filtered, mod)
		}
	}
	return filtered
}

func normalizePromptCondition(cond string) string {
	cond = strings.TrimSpace(strings.ToLower(cond))
	if strings.HasPrefix(cond, "tools.") && strings.HasSuffix(cond, ".enabled") {
		name := strings.TrimSuffix(strings.TrimPrefix(cond, "tools."), ".enabled")
		name = strings.NewReplacer("-", "_", ".", "_").Replace(name)
		return name + "_enabled"
	}
	return cond
}

func matchPromptCondition(cond string, flags *ContextFlags) bool {
	if flags == nil {
		return false
	}
	switch normalizePromptCondition(cond) {
	case "is_error":
		return flags.IsErrorState
	case "requires_coding":
		return flags.RequiresCoding
	case "capability_creation_intent":
		return flags.CapabilityCreationIntent
	case "daemon_skills_intent":
		return flags.DaemonSkillsIntent
	case "maintenance":
		return flags.IsMaintenanceMode
	case "coagent":
		return flags.IsCoAgent
	case "egg":
		return flags.IsEgg
	case "main_agent":
		return !flags.IsCoAgent && !flags.IsEgg
	case "discord_enabled":
		return flags.DiscordEnabled
	case "telegram_enabled":
		return flags.TelegramEnabled
	case "whatsapp_enabled":
		return flags.WhatsAppEnabled
	case "email_enabled":
		return flags.EmailEnabled
	case "docker_enabled":
		return flags.DockerEnabled
	case "home_assistant_enabled":
		return flags.HomeAssistantEnabled
	case "webdav_enabled":
		return flags.WebDAVEnabled
	case "koofr_enabled":
		return flags.KoofrEnabled
	case "paperless_ngx_enabled":
		return flags.PaperlessNGXEnabled
	case "chromecast_enabled":
		return flags.ChromecastEnabled
	case "bluetooth_enabled":
		return flags.BluetoothEnabled
	case "network_shares_enabled":
		return flags.NetworkSharesEnabled
	case "coagent_enabled":
		return flags.CoAgentEnabled
	case "gog_enabled":
		return flags.GogEnabled
	case "google_workspace_enabled":
		return flags.GoogleWorkspaceEnabled
	case "onedrive_enabled":
		return flags.OneDriveEnabled
	case "proxmox_enabled":
		return flags.ProxmoxEnabled
	case "frigate_enabled":
		return flags.FrigateEnabled
	case "three_d_printer_enabled":
		return flags.ThreeDPrinterEnabled
	case "ollama_enabled":
		return flags.OllamaEnabled
	case "tailscale_enabled":
		return flags.TailscaleEnabled
	case "cloudflare_tunnel_enabled":
		return flags.CloudflareTunnelEnabled
	case "ansible_enabled":
		return flags.AnsibleEnabled
	case "invasion_control_enabled":
		return flags.InvasionControlEnabled
	case "github_enabled":
		return flags.GitHubEnabled
	case "mqtt_enabled":
		return flags.MQTTEnabled
	case "mcp_enabled":
		return flags.MCPEnabled
	case "meshcentral_enabled":
		return flags.MeshCentralEnabled
	case "sandbox_enabled":
		return flags.SandboxEnabled
	case "memory_enabled":
		return flags.MemoryEnabled
	case "knowledge_graph_enabled":
		return flags.KnowledgeGraphEnabled
	case "secrets_vault_enabled":
		return flags.SecretsVaultEnabled
	case "scheduler_enabled":
		return flags.SchedulerEnabled
	case "notes_enabled":
		return flags.NotesEnabled
	case "missions_enabled":
		return flags.MissionsEnabled
	case "allow_shell":
		return flags.AllowShell
	case "allow_python":
		return flags.AllowPython
	case "allow_filesystem_write":
		return flags.AllowFilesystemWrite
	case "allow_network_requests":
		return flags.AllowNetworkRequests
	case "allow_remote_shell":
		return flags.AllowRemoteShell
	case "allow_self_update":
		return flags.AllowSelfUpdate
	case "sudo_enabled":
		return flags.SudoEnabled
	case "allow_package_manager":
		return flags.PackageManagerEnabled
	case "video_download_enabled":
		return flags.VideoDownloadEnabled
	case "wol_enabled":
		return flags.WOLEnabled
	case "virustotal_enabled":
		return flags.VirusTotalEnabled
	case "golangci_lint_enabled":
		return flags.GolangciLintEnabled
	case "brave_search_enabled":
		return flags.BraveSearchEnabled
	case "space_agent_enabled":
		return flags.SpaceAgentEnabled
	case "homepage_enabled":
		return flags.HomepageEnabled
	case "homepage_allow_local_server":
		return flags.HomepageAllowLocalServer
	case "netlify_enabled":
		return flags.NetlifyEnabled
	case "here_now_enabled":
		return flags.HereNowEnabled
	case "treg_enabled":
		return flags.TregEnabled
	case "vercel_enabled":
		return flags.VercelEnabled
	case "image_generation_enabled":
		return flags.ImageGenerationEnabled
	case "music_generation_enabled":
		return flags.MusicGenerationEnabled
	case "video_generation_enabled":
		return flags.VideoGenerationEnabled
	case "remote_control_enabled":
		return flags.RemoteControlEnabled
	case "is_docker":
		return flags.IsDocker
	case "media_registry_enabled":
		return flags.MediaRegistryEnabled
	case "homepage_registry_enabled":
		return flags.HomepageRegistryEnabled
	case "document_creator_enabled":
		return flags.DocumentCreatorEnabled
	case "media_conversion_enabled":
		return flags.MediaConversionEnabled
	case "browser_automation_enabled":
		return flags.BrowserAutomationEnabled
	case "network_ping_enabled":
		return flags.NetworkPingEnabled
	case "s3_enabled":
		return flags.S3Enabled
	case "network_scan_enabled":
		return flags.NetworkScanEnabled
	case "upnp_scan_enabled":
		return flags.UPnPScanEnabled
	case "web_scraper_enabled":
		return flags.WebScraperEnabled
	case "form_automation_enabled":
		return flags.FormAutomationEnabled
	case "a2a_enabled":
		return flags.A2AEnabled
	case "fritzbox_system_enabled":
		return flags.FritzBoxSystemEnabled
	case "fritzbox_network_enabled":
		return flags.FritzBoxNetworkEnabled
	case "fritzbox_telephony_enabled":
		return flags.FritzBoxTelephonyEnabled
	case "fritzbox_smarthome_enabled":
		return flags.FritzBoxSmartHomeEnabled
	case "fritzbox_storage_enabled":
		return flags.FritzBoxStorageEnabled
	case "fritzbox_tv_enabled":
		return flags.FritzBoxTVEnabled
	case "node_red_enabled":
		return flags.NodeREDEnabled
	case "olivetin_enabled":
		return flags.OliveTinEnabled
	case "beszel_enabled":
		return flags.BeszelEnabled
	case "filebrowser_enabled":
		return flags.FileBrowserEnabled
	case "stirling_pdf_enabled":
		return flags.StirlingPDFEnabled
	case "ziro_export_enabled":
		return flags.ZiroExportEnabled

	case "adguard_enabled":
		return flags.AdGuardEnabled
	case "uptime_kuma_enabled":
		return flags.UptimeKumaEnabled
	case "grafana_enabled":
		return flags.GrafanaEnabled
	case "jellyfin_enabled":
		return flags.JellyfinEnabled
	case "truenas_enabled":
		return flags.TrueNASEnabled
	case "telnyx_enabled":
		return flags.TelnyxEnabled
	case "journal_enabled":
		return flags.JournalEnabled
	case "specialists_available":
		return flags.SpecialistsAvailable
	case "minimax_tts_enabled":
		return flags.MiniMaxTTSEnabled
	default:
		return false
	}
}

// guideConditionsAllow decides whether a tool manual may be injected dynamically.
// Nil flags skips enforcement (explicit discover_tools lookups).
func guideConditionsAllow(conditions []string, flags *ContextFlags) bool {
	if len(conditions) == 0 || flags == nil {
		return true
	}
	return anyPromptConditionMatches(conditions, flags)
}

// moduleConditionsAllow decides whether a static prompt module should load.
// Nil flags always denies conditioned modules.
func moduleConditionsAllow(conditions []string, flags *ContextFlags) bool {
	if flags == nil {
		return false
	}
	return anyPromptConditionMatches(conditions, flags)
}

func anyPromptConditionMatches(conditions []string, flags *ContextFlags) bool {
	for _, cond := range conditions {
		if matchPromptCondition(cond, flags) {
			return true
		}
	}
	return false
}

func (m *PromptModule) ShouldInclude(flags *ContextFlags) bool {
	// Mandatory tag always wins
	for _, tag := range m.Metadata.Tags {
		if tag == "mandatory" {
			return true
		}
	}

	// If no conditions, check if it's "core"
	if len(m.Metadata.Conditions) == 0 {
		for _, tag := range m.Metadata.Tags {
			if tag == "core" {
				return true
			}
		}
		return false
	}

	return moduleConditionsAllow(m.Metadata.Conditions, flags)
}

func evictGuideCacheLocked() {
	if len(guideCache) < guideCacheLimit {
		return
	}
	oldestKey := ""
	var oldest time.Time
	for key, entry := range guideCache {
		if oldestKey == "" || entry.lastUsed.Before(oldest) {
			oldestKey = key
			oldest = entry.lastUsed
		}
	}
	if oldestKey != "" {
		delete(guideCache, oldestKey)
	}
}

func touchGuideCacheEntry(path string, now time.Time) {
	guideCacheMu.Lock()
	entry, ok := guideCache[path]
	if ok {
		entry.lastUsed = now
		guideCache[path] = entry
	}
	guideCacheMu.Unlock()
}

func parseToolGuideRaw(filename, raw string, logger *slog.Logger) (content string, conditions []string, status PromptSourceStatus, err error) {
	mod, status, err := ParsePromptSource(filename, raw, logger)
	if err != nil || status == PromptSourceMalformedFrontmatter {
		return "", nil, status, err
	}
	return mod.Content, mod.Metadata.Conditions, status, nil
}

// Each canonical source revision owns two bounded slots. Cache entries are
// copied by value, so readers share these slots without holding guideCacheMu
// while the tokenizer runs. Semantic matches can vary within one revision.
type guideExcerpts struct {
	mu          sync.Mutex
	manual      string
	chunkDigest [32]byte
	chunk       string
}

func (entry guideCacheEntry) excerpt(chunk string) string {
	raw, limit := entry.content, 2048
	if chunk != "" {
		raw, limit = chunk, 512
	}
	if strings.TrimSpace(raw) == "" {
		return ""
	}
	// A temporary character-count fallback must not outlive encoder recovery.
	if ensureTokenEncoder() == nil {
		return truncateGuide(raw, limit)
	}
	cache := entry.excerpts
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if chunk == "" {
		if cache.manual == "" {
			cache.manual = truncateGuide(raw, limit)
		}
		return cache.manual
	}
	digest := sha256.Sum256([]byte(chunk))
	if cache.chunk == "" || cache.chunkDigest != digest {
		cache.chunk = strings.Clone(truncateGuide(raw, limit))
		cache.chunkDigest = digest
	}
	return cache.chunk
}

// readToolGuide reads a tool guide file with caching.
// Guides exceeding the token limit are truncated to prevent prompt bloat.
// It first tries the on-disk path (allowing user overrides), then falls back
// to the embedded FS baked into the binary. When flags is nil, frontmatter
// conditions are not enforced (used by explicit discover_tools lookups).
func readToolGuide(path string, flags *ContextFlags) (string, bool) {
	return readToolGuideMatch(path, flags, "", "")
}

func readToolGuideMatch(path string, flags *ContextFlags, revision, chunk string) (string, bool) {
	entry, ok := canonicalToolGuide(path)
	if !ok || !guideConditionsAllow(entry.conditions, flags) {
		return "", false
	}
	if chunk != "" && revision != PromptRevision(entry.content) {
		chunk = ""
	}
	return entry.excerpt(chunk), true
}

func canonicalToolGuide(path string) (guideCacheEntry, bool) {
	data, diskErr := os.ReadFile(path)
	diskInfo, _ := os.Stat(path)
	diskRevision := promptFileRevisionFor(data, diskInfo)

	guideCacheMu.RLock()
	cached, ok := guideCache[path]
	guideCacheMu.RUnlock()

	if ok {
		now := time.Now()
		cachedRevision := promptFileRevision{modTime: cached.mtime, size: cached.size, digest: cached.digest}
		if diskErr == nil && (cached.source == guideSourceDisk || cached.source == guideSourceDiskFallbackEmbed) && samePromptFileRevision(cachedRevision, diskRevision) {
			touchGuideCacheEntry(path, now)
			return cached, true
		}
		// Embedded entries remain valid only while no disk override exists.
		if os.IsNotExist(diskErr) && cached.source == guideSourceEmbed {
			touchGuideCacheEntry(path, now)
			return cached, true
		}
	}

	// 1. Try on-disk file first (user overrides)
	fromEmbed := false
	fallbackFromMalformedDisk := false
	if diskErr != nil {
		// 2. Fallback: extract relative embed path (e.g. "tools_manuals/docker.md")
		data, ok = readToolGuideEmbed(path)
		if !ok {
			return guideCacheEntry{}, false
		}
		fromEmbed = true
	}

	body, conditions, status, parseErr := parseToolGuideRaw(path, string(data), slog.Default())
	if parseErr != nil || status == PromptSourceMalformedFrontmatter {
		if fromEmbed {
			return guideCacheEntry{}, false
		}
		embedded, embeddedOK := readToolGuideEmbed(path)
		if !embeddedOK {
			return guideCacheEntry{}, false
		}
		body, conditions, status, parseErr = parseToolGuideRaw(path, string(embedded), slog.Default())
		if parseErr != nil || status == PromptSourceMalformedFrontmatter {
			return guideCacheEntry{}, false
		}
		fromEmbed = true
		fallbackFromMalformedDisk = true
	}
	content := body
	now := time.Now()
	entry := guideCacheEntry{content: content, conditions: conditions, excerpts: &guideExcerpts{}, source: guideSourceEmbed, lastUsed: now}
	if fallbackFromMalformedDisk {
		entry.source = guideSourceDiskFallbackEmbed
		entry.mtime = diskRevision.modTime
		entry.size = diskRevision.size
		entry.digest = diskRevision.digest
	} else if !fromEmbed {
		entry.source = guideSourceDisk
		entry.mtime = diskRevision.modTime
		entry.size = diskRevision.size
		entry.digest = diskRevision.digest
	}
	guideCacheMu.Lock()
	evictGuideCacheLocked()
	guideCache[path] = entry
	guideCacheMu.Unlock()

	return entry, true
}

func loadToolGuideConditions(path string) (conditions []string, found bool) {
	if entry, ok := canonicalToolGuide(path); ok {
		return append([]string(nil), entry.conditions...), true
	}
	return nil, false
}

func toolGuideNameFromPath(path string) string {
	base := filepath.Base(filepath.Clean(path))
	ext := filepath.Ext(base)
	if ext != "" {
		base = strings.TrimSuffix(base, ext)
	}
	return normalizeToolGuideOverrideName(base)
}

func normalizeToolGuideOverrideName(name string) string {
	name = filepath.Base(filepath.ToSlash(strings.TrimSpace(name)))
	name = strings.TrimSuffix(name, filepath.Ext(name))
	return strings.ToLower(name)
}

// SanitizeToolGuideOverride removes optimizer reasoning traces and rejects
// prompt echoes before an optimized manual can enter the runtime prompt.
func SanitizeToolGuideOverride(raw string) (string, bool) {
	content := strings.TrimSpace(security.StripThinkingTags(raw))
	content = stripSingleMarkdownFence(content)
	if content == "" {
		return "", false
	}

	lower := strings.ToLower(content)
	rejectMarkers := []string{
		"<think",
		"<thinking",
		"</think",
		"</thinking",
		"<current_manual",
		"</current_manual>",
		"recent execution errors:",
		"reply only with the new markdown manual",
	}
	for _, marker := range rejectMarkers {
		if strings.Contains(lower, marker) {
			return "", false
		}
	}

	return content, true
}

func stripSingleMarkdownFence(content string) string {
	content = strings.TrimSpace(content)
	if !strings.HasPrefix(content, "```") {
		return content
	}

	lines := strings.Split(content, "\n")
	if len(lines) < 2 || !strings.HasPrefix(strings.TrimSpace(lines[len(lines)-1]), "```") {
		return content
	}

	return strings.TrimSpace(strings.Join(lines[1:len(lines)-1], "\n"))
}

// ReadToolGuide is the exported variant of readToolGuide.
// It reads and caches a tool guide by its filesystem path without enforcing
// frontmatter conditions so explicit discover_tools lookups still work.
func ReadToolGuide(path string) (string, bool) {
	return readToolGuide(path, nil)
}

// readToolGuideEmbed tries to load a tool guide from the embedded FS.
// It derives the embed-relative path by finding the "tools_manuals" segment.
func readToolGuideEmbed(osPath string) ([]byte, bool) {
	// Normalise to forward slashes so the split works on Windows too.
	norm := filepath.ToSlash(osPath)
	const marker = "tools_manuals/"
	idx := strings.LastIndex(norm, marker)
	if idx < 0 {
		return nil, false
	}
	embedPath := norm[idx:] // e.g. "tools_manuals/docker.md"
	data, err := fs.ReadFile(promptsembed.FS, embedPath)
	if err != nil {
		return nil, false
	}
	return data, true
}

// truncateGuide trims whitespace and limits content to maxTokens using the
// shared tiktoken-based CountTokens function.  When truncation is needed the
// content is cut at the last newline boundary before the limit so that
// sentences/sections remain intact.
func truncateGuide(raw string, maxTokens int) string {
	content := strings.TrimSpace(raw)
	if maxTokens <= 0 || content == "" {
		return ""
	}
	if CountTokens(content) <= maxTokens {
		return content
	}

	const suffix = "\n[...truncated]"
	includeSuffix := CountTokens(suffix) <= maxTokens
	countCandidate := func(prefix string) int {
		if includeSuffix {
			return CountTokens(prefix + suffix)
		}
		return CountTokens(prefix)
	}
	// Search rune boundaries so a multibyte character is never split.
	boundaries := make([]int, 0, utf8.RuneCountInString(content)+1)
	for index := range content {
		boundaries = append(boundaries, index)
	}
	boundaries = append(boundaries, len(content))
	lo, hi := 0, len(boundaries)-1
	for lo < hi {
		mid := lo + (hi-lo)/2
		if countCandidate(content[:boundaries[mid]]) <= maxTokens {
			lo = mid + 1
		} else {
			hi = mid
		}
	}
	cutIndex := lo - 1
	cut := boundaries[cutIndex]
	if cut <= 0 && !includeSuffix {
		return ""
	}

	// Try to cut at the last newline before the cut point for cleaner output.
	if idx := strings.LastIndex(content[:cut], "\n"); idx > cut/2 {
		if countCandidate(content[:idx]) <= maxTokens {
			cut = idx
		}
	}
	result := content[:cut]
	if includeSuffix {
		result += suffix
	}
	for CountTokens(result) > maxTokens && cut > 0 {
		for cut > 0 && !utf8.RuneStart(content[cut]) {
			cut--
		}
		if cut > 0 {
			_, size := utf8.DecodeLastRuneInString(content[:cut])
			cut -= size
		}
		result = content[:cut]
		if includeSuffix {
			result += suffix
		}
	}
	if CountTokens(result) > maxTokens {
		return ""
	}
	return result
}

// isRuneBoundary reports whether byte index i is at the start of a UTF-8 rune in s.
func isRuneBoundary(s string, i int) bool {
	if i == 0 || i == len(s) {
		return true
	}
	return (s[i] & 0xC0) != 0x80
}

// isToolPathSafe returns true when path is confirmed to be within baseDir,
// preventing path traversal via crafted tool names or injected index paths.
// path must have already been cleaned with filepath.Clean before calling.
func isToolPathSafe(path, baseDir string) bool {
	if baseDir == "" {
		return false
	}
	cleanPath, err := normalizeToolGuidePathForContainment(path)
	if err != nil {
		return false
	}
	cleanBase, err := normalizeToolGuidePathForContainment(baseDir)
	if err != nil {
		return false
	}
	rel, err := filepath.Rel(cleanBase, cleanPath)
	if err != nil || rel == "." || rel == "" {
		return false
	}
	return !strings.HasPrefix(rel, ".."+string(filepath.Separator)) && rel != ".." && !filepath.IsAbs(rel)
}

func normalizeToolGuidePathForContainment(path string) (string, error) {
	abs, err := filepath.Abs(filepath.Clean(path))
	if err != nil {
		return "", err
	}
	if runtime.GOOS == "windows" {
		abs = strings.ToLower(abs)
	}
	return filepath.Clean(abs), nil
}

// PrepareDynamicGuides orchestrates explicit, semantic, statistical, and recency-based prediction to find relevant tool documents.
// maxTotalGuides caps the number of guides returned (default: 3 if <= 0).
type DynamicGuideStrategy struct {
	PreferSemantics              bool
	DisableRecentHeuristics      bool
	DisableStatisticalHeuristics bool
	DisableFrequencyHeuristics   bool
	// AllowedTools limits guide loading to currently enabled tool names.
	// Empty means "no allowlist" for non-native/text-only sessions.
	AllowedTools []string
	// SkipTools is a list of tool names whose guides should be skipped
	// (typically tools that already have native OpenAI function schemas).
	SkipTools []string
	// Flags supplies runtime feature toggles for tools_manuals frontmatter conditions.
	Flags *ContextFlags
}

var searchDynamicToolGuides = func(ctx context.Context, vdb memory.VectorDB, query string, topK int) ([]memory.ToolGuideMatch, error) {
	chromemDB, ok := vdb.(*memory.ChromemVectorDB)
	if !ok {
		return nil, nil
	}
	return chromemDB.SearchToolGuideMatchesContext(ctx, query, topK)
}

func PrepareDynamicGuides(vdb memory.VectorDB, stm *memory.SQLiteMemory, userQuery, lastTool, toolsDir string, recentTools []string, explicitTools []string, maxTotalGuides int, logger *slog.Logger) []string {
	return PrepareDynamicGuidesWithStrategy(vdb, stm, userQuery, lastTool, toolsDir, recentTools, explicitTools, maxTotalGuides, DynamicGuideStrategy{}, logger)
}

// PrepareDynamicGuidesWithStrategy behaves like PrepareDynamicGuides but allows
// the caller to selectively down-weight heuristic sources for weaker models.
func PrepareDynamicGuidesWithStrategy(vdb memory.VectorDB, stm *memory.SQLiteMemory, userQuery, lastTool, toolsDir string, recentTools []string, explicitTools []string, maxTotalGuides int, strategy DynamicGuideStrategy, logger *slog.Logger) []string {
	return PrepareDynamicGuidesWithStrategyContext(context.Background(), vdb, stm, userQuery, lastTool, toolsDir, recentTools, explicitTools, maxTotalGuides, strategy, logger)
}

// PrepareDynamicGuidesWithStrategyContext is the cancellation-aware variant
// used by request-scoped prompt construction.
func PrepareDynamicGuidesWithStrategyContext(ctx context.Context, vdb memory.VectorDB, stm *memory.SQLiteMemory, userQuery, lastTool, toolsDir string, recentTools []string, explicitTools []string, maxTotalGuides int, strategy DynamicGuideStrategy, logger *slog.Logger) []string {
	if ctx == nil {
		ctx = context.Background()
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	if ctx.Err() != nil {
		return nil
	}
	if maxTotalGuides <= 0 {
		maxTotalGuides = 3
	}
	bindGuide := func(content, path string) string {
		if strategy.Flags != nil {
			if strategy.Flags.GuideSources == nil {
				strategy.Flags.GuideSources = map[string]string{}
			}
			strategy.Flags.GuideSources[PromptRevision(content)] = path
		}
		return content
	}
	var guides []string
	guideMap := make(map[string]bool)
	guideMapKey := func(path string) string {
		return strings.ToLower(filepath.ToSlash(filepath.Clean(path)))
	}

	// Build sets before any source contributes guides. Native sessions pass an
	// allowlist of enabled tools; this prevents disabled manuals from entering
	// the prompt via stale semantic indexes or explicit guide names.
	skipSet := make(map[string]bool)
	for _, t := range strategy.SkipTools {
		if name := normalizeToolGuideOverrideName(t); name != "" {
			skipSet[name] = true
		}
	}
	allowedSet := make(map[string]bool, len(strategy.AllowedTools))
	for _, t := range strategy.AllowedTools {
		if name := normalizeToolGuideOverrideName(t); name != "" {
			allowedSet[ToolManualID(name)] = true
		}
	}
	if len(allowedSet) > 0 {
		allSkipped := true
		for name := range allowedSet {
			if !skipSet[name] {
				allSkipped = false
				break
			}
		}
		if allSkipped {
			return nil
		}
	}
	isAllowed := func(tool string) bool {
		if len(allowedSet) == 0 {
			return true
		}
		return allowedSet[ToolManualID(normalizeToolGuideOverrideName(tool))]
	}
	isSkipped := func(tool string) bool {
		tool = normalizeToolGuideOverrideName(tool)
		return tool == "" || !isAllowed(tool) || skipSet[tool]
	}

	// Phase Z: EXPLICIT requested tools (highest priority, injected via <workflow_plan> tag)
	for _, tool := range explicitTools {
		if ctx.Err() != nil {
			return guides
		}
		if len(guides) >= maxTotalGuides {
			break
		}
		if isSkipped(tool) {
			continue
		}
		cleanPath := filepath.Clean(filepath.Join(toolsDir, ToolManualID(tool)+".md"))
		if !isToolPathSafe(cleanPath, toolsDir) {
			if logger != nil {
				logger.Warn("[ToolGuides] Rejected unsafe explicit tool path", "tool", tool)
			}
			continue
		}
		guideKey := guideMapKey(cleanPath)
		if !guideMap[guideKey] {
			if content, ok := readToolGuide(cleanPath, strategy.Flags); ok {
				guides = append(guides, bindGuide(content, cleanPath))
				guideMap[guideKey] = true
			}
		}
	}

	// Helper to extract tool name from a guide path (e.g. "tools_manuals/docker.md" → "docker")
	extractToolName := func(path string) string {
		base := filepath.Base(path)
		return normalizeToolGuideOverrideName(strings.TrimSuffix(base, ".md"))
	}

	addRecentGuides := func(limit int) {
		for _, tool := range recentTools {
			if ctx.Err() != nil {
				return
			}
			if len(guides) >= limit {
				break
			}
			if isSkipped(tool) {
				continue
			}
			cleanPath := filepath.Clean(filepath.Join(toolsDir, ToolManualID(tool)+".md"))
			if !isToolPathSafe(cleanPath, toolsDir) {
				continue
			}
			guideKey := guideMapKey(cleanPath)
			if !guideMap[guideKey] {
				if content, ok := readToolGuide(cleanPath, strategy.Flags); ok {
					guides = append(guides, bindGuide(content, cleanPath))
					guideMap[guideKey] = true
				}
			}
		}
	}

	addSemanticGuides := func(limit int) {
		if vdb == nil || len(guides) >= limit {
			return
		}
		const semanticTopK = 2
		// A non-displacing tool's manual that cannot be shown is dropped
		// before the cut to semanticTopK, so it never costs another guide its
		// slot; the extra candidates make up for the dropped ones.
		paths, err := searchDynamicToolGuides(ctx, vdb, userQuery, semanticTopK+len(NonDisplacingTools))
		if err != nil {
			if logger != nil {
				logger.Debug("[DynamicGuides] Semantic tool guide search unavailable", "error", err)
			}
			return
		}
		considered := 0
		for _, match := range paths {
			p := match.Path
			if tool := extractToolName(p); IsNonDisplacingManual(tool) && (isSkipped(tool) || !nonDisplacingToolEnabled(tool, strategy.Flags)) {
				continue
			}
			if considered == semanticTopK {
				break
			}
			considered++
			if len(guides) >= limit {
				break
			}
			if isSkipped(extractToolName(p)) {
				continue
			}
			cleanPath := filepath.Clean(p)
			if !isToolPathSafe(cleanPath, toolsDir) {
				continue
			}
			guideKey := guideMapKey(cleanPath)
			if !guideMap[guideKey] {
				if content, ok := readToolGuideMatch(cleanPath, strategy.Flags, match.Revision, match.Content); ok {
					guides = append(guides, bindGuide(content, cleanPath))
					guideMap[guideKey] = true
				}
			}
		}
	}

	if strategy.PreferSemantics {
		addSemanticGuides(3)
		if !strategy.DisableRecentHeuristics {
			addRecentGuides(3)
		}
	} else {
		if !strategy.DisableRecentHeuristics {
			addRecentGuides(3)
		}
		addSemanticGuides(3)
	}
	if ctx.Err() != nil {
		return guides
	}

	// C. Statistics (Transition Graph)
	if !strategy.DisableStatisticalHeuristics && stm != nil && lastTool != "" && len(guides) < 3 {
		nextTool, err := stm.GetTopTransition(lastTool)
		if err == nil && nextTool != "" && !isSkipped(nextTool) {
			cleanPath := filepath.Clean(filepath.Join(toolsDir, ToolManualID(nextTool)+".md"))
			guideKey := guideMapKey(cleanPath)
			if isToolPathSafe(cleanPath, toolsDir) && !guideMap[guideKey] {
				if content, ok := readToolGuide(cleanPath, strategy.Flags); ok {
					guides = append(guides, bindGuide(content, cleanPath))
					guideMap[guideKey] = true
					if logger != nil {
						logger.Info("Statistically predicted next tool", "from", lastTool, "predicted", nextTool)
					}
				}
			}
		}
	}

	// C2. Global usage frequency: boost tools that are frequently used across all sessions
	if !strategy.DisableFrequencyHeuristics && len(guides) < 3 {
		for _, tool := range GetFrequentTools(3) {
			if ctx.Err() != nil {
				return guides
			}
			if len(guides) >= 3 {
				break
			}
			if isSkipped(tool) {
				continue
			}
			cleanPath := filepath.Clean(filepath.Join(toolsDir, ToolManualID(tool)+".md"))
			guideKey := guideMapKey(cleanPath)
			if !isToolPathSafe(cleanPath, toolsDir) || guideMap[guideKey] {
				continue
			}
			if content, ok := readToolGuide(cleanPath, strategy.Flags); ok {
				guides = append(guides, bindGuide(content, cleanPath))
				guideMap[guideKey] = true
			}
		}
	}

	// D. Limit: explicit requests get boosted allowance, capped at maxTotalGuides.
	maxGuides := maxTotalGuides
	if len(guides) > maxGuides {
		guides = guides[:maxGuides]
	}

	return guides
}

// GetCorePersonalityMeta loads and parses just the metadata for a specific core personality.
// Results are cached against the validated source and its content revision.
func GetCorePersonalityMeta(promptsDir, corePersonality string) memory.PersonalityMeta {
	corePersonality, _ = ResolvePersonalityID(corePersonality)
	defaultMeta := memory.DefaultPersonalityMeta()

	if corePersonality == "" {
		return defaultMeta
	}

	profilePath := filepath.Join(promptsDir, "personalities", corePersonality+".md")
	metaCacheMu.RLock()
	cached, ok := metaCache[profilePath]
	metaCacheMu.RUnlock()
	if ok && cached.source == promptSourceEmbed {
		if _, err := os.Stat(profilePath); os.IsNotExist(err) {
			return cached.meta
		}
	}

	loaded, found := loadPromptSourceWithEmbeddedFallback(
		profilePath, "personalities/"+corePersonality+".md", slog.Default(),
	)
	if !found {
		return defaultMeta
	}
	if ok && cached.source == loaded.source && samePromptFileRevision(cached.revision, loaded.revision) {
		return cached.meta
	}

	m := loaded.module.Metadata.Meta.Normalized()

	if err := loaded.module.Metadata.Meta.Validate(); err != nil {
		slog.Warn("[Personality] Invalid personality metadata detected",
			"profile", corePersonality, "error", err)
	}

	metaCacheMu.Lock()
	metaCache[profilePath] = metaCacheEntry{meta: m, source: loaded.source, revision: loaded.revision}
	metaCacheMu.Unlock()

	return m
}

// GetCorePersonalityPromptSummary returns a short summary of the active persona's
// prompt text (the markdown body without YAML frontmatter), truncated to maxLen runes.
// Used to inject persona context into emotion/inner-voice LLM prompts.
func GetCorePersonalityPromptSummary(promptsDir, corePersonality string, maxLen int) string {
	corePersonality, _ = ResolvePersonalityID(corePersonality)
	if corePersonality == "" || corePersonality == "neutral" {
		return ""
	}
	if maxLen <= 0 {
		maxLen = 300
	}

	loaded, found := loadPromptSourceWithEmbeddedFallback(
		filepath.Join(promptsDir, "personalities", corePersonality+".md"),
		"personalities/"+corePersonality+".md",
		slog.Default(),
	)
	if !found {
		return ""
	}

	body := strings.TrimSpace(loaded.module.Content)
	// Strip leading markdown header (e.g. "# Core Personality: Punk\n\n")
	if idx := strings.Index(body, "\n"); idx > 0 && strings.HasPrefix(body, "#") {
		body = strings.TrimSpace(body[idx+1:])
	}
	runes := []rune(body)
	if len(runes) > maxLen {
		body = string(runes[:maxLen]) + "…"
	}
	return body
}

// bodyCache caches the full personality body text keyed by prompts directory and profile name.
// Every call validates the entry against the source and its content revision, so the cache
// never has to be cleared explicitly.
var (
	bodyCacheMu sync.RWMutex
	bodyCache   = make(map[string]bodyCacheEntry)
)

type bodyCacheEntry struct {
	body     string
	source   promptSourceOrigin
	revision promptFileRevision
	lastUsed time.Time
}

// GetCorePersonalityBody returns the full prompt text of a core personality: the markdown body
// without YAML frontmatter and without its leading heading, never truncated. Unlike
// GetCorePersonalityPromptSummary it also returns the body of "neutral", which Beyond needs in
// order to put every persona on stage with its real character. The text is read from disk first
// and falls back to the embedded profile. An empty or unsafe identifier yields "".
func GetCorePersonalityBody(promptsDir, corePersonality string) string {
	corePersonality, valid := ResolvePersonalityID(corePersonality)
	if !valid || corePersonality == "" {
		return ""
	}
	profilePath := filepath.Join(promptsDir, "personalities", corePersonality+".md")
	cacheKey := filepath.Clean(promptsDir) + "\x00" + corePersonality

	bodyCacheMu.RLock()
	cached, ok := bodyCache[cacheKey]
	bodyCacheMu.RUnlock()
	if ok && cached.source == promptSourceEmbed {
		if _, err := os.Stat(profilePath); os.IsNotExist(err) {
			return cached.body
		}
	}

	loaded, found := loadPromptSourceWithEmbeddedFallback(
		profilePath, "personalities/"+corePersonality+".md", slog.Default(),
	)
	if !found {
		return ""
	}
	if ok && cached.source == loaded.source && samePromptFileRevision(cached.revision, loaded.revision) {
		bodyCacheMu.Lock()
		entry := bodyCache[cacheKey]
		entry.lastUsed = time.Now()
		bodyCache[cacheKey] = entry
		bodyCacheMu.Unlock()
		return cached.body
	}

	body := stripLeadingMarkdownHeading(strings.TrimSpace(loaded.module.Content))

	bodyCacheMu.Lock()
	if _, exists := bodyCache[cacheKey]; !exists && len(bodyCache) >= staticPromptCacheLimit {
		evictOldestBodyCacheEntryLocked()
	}
	bodyCache[cacheKey] = bodyCacheEntry{body: body, source: loaded.source, revision: loaded.revision, lastUsed: time.Now()}
	bodyCacheMu.Unlock()

	return body
}

func evictOldestBodyCacheEntryLocked() {
	oldestKey := ""
	var oldest time.Time
	for key, entry := range bodyCache {
		if oldestKey == "" || entry.lastUsed.Before(oldest) {
			oldestKey = key
			oldest = entry.lastUsed
		}
	}
	if oldestKey != "" {
		delete(bodyCache, oldestKey)
	}
}
