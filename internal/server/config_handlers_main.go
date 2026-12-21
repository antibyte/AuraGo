package server

import (
	"aurago/internal/agent"
	"aurago/internal/config"
	"aurago/internal/discord"
	"aurago/internal/i18n"
	"aurago/internal/llm"
	"aurago/internal/security"
	"aurago/internal/services"
	"aurago/internal/services/optimizer"
	"aurago/internal/sqlconnections"
	"aurago/internal/tools"
	"aurago/internal/virtualcomputers"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"time"

	"gopkg.in/yaml.v3"
)

// handleGetConfig returns the current config as JSON with sensitive fields masked.
func handleGetConfig(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		configPath := s.Cfg.ConfigPath
		if configPath == "" {
			jsonError(w, "Config path not set", http.StatusInternalServerError)
			return
		}

		data, err := os.ReadFile(configPath)
		if err != nil {
			s.Logger.Error("Failed to read config file", "error", err)
			jsonError(w, "Failed to read config", http.StatusInternalServerError)
			return
		}

		migrationNotices := append(config.ToolDisclosureMigrationNotices(data), config.PersonalityMigrationNotices(data)...)
		data, err = config.NormalizeToolDisclosureConfig(data)
		if err != nil {
			jsonError(w, "Invalid configuration migration", http.StatusInternalServerError)
			return
		}

		var rawCfg map[string]interface{}
		if err := yaml.Unmarshal(data, &rawCfg); err != nil {
			s.Logger.Error("Failed to parse config", "error", err)
			jsonError(w, "Failed to parse config", http.StatusInternalServerError)
			return
		}
		removeDeprecatedSpeechLabVoice(rawCfg)
		rawCfg["llm_router"] = s.ConfigSnapshot().LLMRouter
		rawCfg["decisions"] = s.ConfigSnapshot().Decisions
		rawCfg["decision_consumers"] = decisionConsumersView(s.ConfigSnapshot().DecisionConsumers)
		dc := s.ConfigSnapshot().Tools.DocumentCreator
		dcSection := rawCfg
		for _, key := range []string{"tools", "document_creator"} {
			child, ok := dcSection[key].(map[string]interface{})
			if !ok {
				child = make(map[string]interface{})
				dcSection[key] = child
			}
			dcSection = child
		}
		dcSection["allow_remote_resources"] = dc.AllowRemoteResources
		gotenberg, ok := dcSection["gotenberg"].(map[string]interface{})
		if !ok {
			gotenberg = make(map[string]interface{})
			dcSection["gotenberg"] = gotenberg
		}
		gotenberg["url"] = dc.Gotenberg.URL

		// Inject personality section from in-memory config when it is absent
		// from the raw YAML (migration scenario: old config only has agent.personality_*).
		if _, ok := rawCfg["personality"]; !ok {
			p := s.Cfg.Personality
			rawCfg["personality"] = map[string]interface{}{
				"engine":                   p.Engine,
				"engine_v2":                p.EngineV2,
				"core_personality":         p.CorePersonality,
				"user_profiling":           p.UserProfiling,
				"user_profiling_threshold": p.UserProfilingThreshold,
				"emotion_synthesizer": map[string]interface{}{
					"enabled":                p.EmotionSynthesizer.Enabled,
					"min_interval_seconds":   p.EmotionSynthesizer.MinIntervalSecs,
					"max_history_entries":    p.EmotionSynthesizer.MaxHistoryEntries,
					"trigger_on_mood_change": p.EmotionSynthesizer.TriggerOnMoodChange,
					"trigger_always":         p.EmotionSynthesizer.TriggerAlways,
				},
			}
		}

		// Strip legacy personality fields that are no longer shown in the UI.
		// These fields (v2_model, v2_url, v2_api_key, v2_timeout_secs) may still
		// exist in the raw YAML of older configs but must not be rendered by the UI.
		if pSection, ok := rawCfg["personality"]; ok {
			if pMap, ok := pSection.(map[string]interface{}); ok {
				delete(pMap, "v2_provider")
				delete(pMap, "v2_model")
				delete(pMap, "v2_url")
				delete(pMap, "v2_api_key")
				delete(pMap, "v2_timeout_secs")
				if voice := rawMap(pMap, "inner_voice"); voice != nil {
					delete(voice, "error_streak_min")
				}
			}
		}
		fillPersonaBoosterView(rawCfg, s.ConfigSnapshot().Personality.PersonaBooster)

		if maSection, ok := rawCfg["memory_analysis"]; ok {
			if maMap, ok := maSection.(map[string]interface{}); ok {
				delete(maMap, "provider")
				delete(maMap, "model")
			}
		}

		if toolsSection, ok := rawCfg["tools"]; ok {
			if toolsMap, ok := toolsSection.(map[string]interface{}); ok {
				for _, key := range []string{"web_scraper", "wikipedia", "ddg_search", "pdf_extractor"} {
					if toolSection, ok := toolsMap[key]; ok {
						if toolMap, ok := toolSection.(map[string]interface{}); ok {
							delete(toolMap, "summary_provider")
						}
					}
				}
			}
		}
		injectDefaultToolPermissions(rawCfg, s.Cfg)
		injectRuntimeDockerDefaults(rawCfg, s.Cfg)
		injectDockerHostAccessDefault(rawCfg, s.Cfg)
		injectAIGatewayDefaults(rawCfg, s.Cfg)
		injectGo2RTCConfig(rawCfg, s.ConfigSnapshot(), s.Vault)
		injectGameMakerDefaults(rawCfg, s.Cfg)
		injectLocalWikipediaDefaults(rawCfg, s.Cfg)
		injectCYDCreatorDefaults(rawCfg, s.Cfg)
		injectHereNowDefaults(rawCfg, s.Cfg)
		injectMQTTRelayDefaults(rawCfg, s.ConfigSnapshot())
		injectRetroNetDefault(rawCfg, s.ConfigSnapshot())
		injectRadarDefaults(rawCfg, s.ConfigSnapshot())
		injectTregDefaults(rawCfg, s.Cfg)

		// Mask sensitive fields
		maskSensitiveFields(rawCfg)

		// Inject masked indicators for vault-only secrets so the UI
		// shows "••••••••" for fields that have a value stored in the vault.
		injectVaultIndicators(rawCfg, s.Vault)
		// Inject feature availability flags so the UI can gray out
		// sections that are not functional in the current runtime.
		injectFeatureAvailability(rawCfg, s.Cfg.Runtime, s.Cfg.Agent.SudoEnabled)
		w.Header().Set("Content-Type", "application/json")
		rawCfg["_config_migrations"] = migrationNotices
		rawCfg["_flows_durable_status"] = s.flowDurableCapability(r.Context())
		if started := serverStartedAtMillis(s); started > 0 {
			rawCfg["_server_started_at"] = started
		}
		policy := agent.BuildToolingPolicy(s.Cfg, "")
		rawCfg["_effective_tool_policy"] = map[string]interface{}{"provider_profile": policy.ProviderToolProfile, "max_tools": policy.EffectiveMaxTotalTools, "max_tool_calls": s.Cfg.CircuitBreaker.MaxToolCalls, "schema_tokens": policy.EffectiveMaxSchemaTokens, "max_guides": policy.EffectiveMaxToolGuides, "output_bytes": s.Cfg.Agent.ToolOutputLimit}
		json.NewEncoder(w).Encode(rawCfg)
	}
}

// serverStartedAtMillis is the start time of the running server in Unix
// milliseconds, 0 when unknown. The Config UI keeps it with its restart marker
// to tell whether the server has restarted since a save.
func serverStartedAtMillis(s *Server) int64 {
	if s == nil || s.StartedAt.IsZero() {
		return 0
	}
	return s.StartedAt.UnixMilli()
}

func injectHereNowDefaults(rawCfg map[string]interface{}, cfg *config.Config) {
	if cfg == nil {
		return
	}
	section, ok := rawCfg["here_now"].(map[string]interface{})
	if !ok {
		section = make(map[string]interface{})
		rawCfg["here_now"] = section
	}
	section["enabled"] = cfg.HereNow.Enabled
	section["readonly"] = cfg.HereNow.ReadOnly
	section["allow_publish"] = cfg.HereNow.AllowPublish
	section["allow_site_management"] = cfg.HereNow.AllowSiteManagement
	section["allow_access_management"] = cfg.HereNow.AllowAccessManagement
	section["allow_delete"] = cfg.HereNow.AllowDelete
	section["default_account"] = cfg.HereNow.DefaultAccount
}

// injectMQTTRelayDefaults exposes the effective mqtt.allow_unauthenticated_relay
// and mqtt.allow_untrusted_transport. A config the merger has not rewritten yet
// lacks a key while config.Load grandfathers it; showing the raw absence as
// "off" would make the next MQTT save write false and refuse relays that were
// running. Each effective value equals an explicit key and otherwise matches
// what config-merger writes.
func injectMQTTRelayDefaults(rawCfg map[string]interface{}, cfg *config.Config) {
	if cfg == nil {
		return
	}
	section, ok := rawCfg["mqtt"].(map[string]interface{})
	if !ok {
		section = make(map[string]interface{})
		rawCfg["mqtt"] = section
	}
	section["allow_unauthenticated_relay"] = cfg.MQTT.AllowUnauthenticatedRelay
	section["allow_untrusted_transport"] = cfg.MQTT.AllowUntrustedTransport
}

// injectRetroNetDefault exposes the effective virtual_desktop.retronet_enabled
// when the raw YAML has no boolean for it (key missing, null or an unusual
// spelling). config.Load turns Retro-Net on by default, so showing the absence
// as "off" would make the next Virtual Desktop save write false. A written
// true or false is shown as it is.
func injectRetroNetDefault(rawCfg map[string]interface{}, cfg *config.Config) {
	if cfg == nil {
		return
	}
	section, ok := rawCfg["virtual_desktop"].(map[string]interface{})
	if !ok {
		section = make(map[string]interface{})
		rawCfg["virtual_desktop"] = section
	}
	if _, explicit := section["retronet_enabled"].(bool); !explicit {
		section["retronet_enabled"] = cfg.VirtualDesktop.RetroNetEnabled
	}
}

// injectRadarDefaults exposes the effective virtual_desktop.radar booleans when
// the raw YAML omits the radar block or leaves keys null/non-bool, preserving explicit values.
func injectRadarDefaults(rawCfg map[string]interface{}, cfg *config.Config) {
	if cfg == nil {
		return
	}
	vd, ok := rawCfg["virtual_desktop"].(map[string]interface{})
	if !ok {
		vd = make(map[string]interface{})
		rawCfg["virtual_desktop"] = vd
	}
	radarSection, ok := vd["radar"].(map[string]interface{})
	if !ok {
		radarSection = make(map[string]interface{})
		vd["radar"] = radarSection
	}
	if _, explicit := radarSection["enabled"].(bool); !explicit {
		radarSection["enabled"] = cfg.VirtualDesktop.Radar.Enabled
	}
	if _, explicit := radarSection["agent_access"].(bool); !explicit {
		radarSection["agent_access"] = cfg.VirtualDesktop.Radar.AgentAccess
	}
}

func injectGo2RTCConfig(rawCfg map[string]interface{}, cfg *config.Config, vault *security.Vault) {
	if cfg == nil {
		return
	}
	section, ok := rawCfg["go2rtc"].(map[string]interface{})
	if !ok {
		section = make(map[string]interface{})
		rawCfg["go2rtc"] = section
	}
	section["enabled"] = cfg.Go2RTC.Enabled
	section["auto_start"] = cfg.Go2RTC.AutoStart
	section["web_ui_enabled"] = cfg.Go2RTC.WebUIEnabled
	section["agent_access"] = cfg.Go2RTC.AgentAccess
	section["store_media"] = cfg.Go2RTC.StoreMedia
	section["tuya_accounts"] = safeTuyaAccounts(cfg.Go2RTC)
	section["image"] = cfg.Go2RTC.Image
	section["container_name"] = cfg.Go2RTC.ContainerName
	section["url"] = cfg.Go2RTC.URL
	section["api_host_port"] = cfg.Go2RTC.APIHostPort
	section["webrtc"] = map[string]interface{}{
		"enabled":      cfg.Go2RTC.WebRTC.Enabled,
		"bind_address": cfg.Go2RTC.WebRTC.BindAddress,
		"port":         cfg.Go2RTC.WebRTC.Port,
	}
	streams := make([]interface{}, 0, len(cfg.Go2RTC.Streams))
	for _, configured := range cfg.Go2RTC.Streams {
		entry := go2RTCMediaProjection(configured)
		mainSource := configured.Source
		for _, role := range []string{"main", "sub", "snapshot"} {
			field := "source"
			if role != "main" {
				field = role + "_source"
			}
			value := config.Go2RTCRoleSource(configured, role)
			if strings.TrimSpace(value) == "" && vault != nil {
				if stored, err := vault.ReadSecret(config.Go2RTCSourceKey(configured.ID, role)); err == nil {
					value = stored
				}
			}
			present := strings.TrimSpace(value) != ""
			if role == "main" {
				mainSource = value
			}
			entry[field+"_configured"] = present
			entry[field] = ""
			if present {
				entry[field] = "••••••••"
			}
		}
		withSource := configured
		withSource.Source = mainSource
		entry["source_type"] = config.Go2RTCStreamSourceType(withSource)
		entry["detection"] = go2RTCDetectionProjection(config.NormalizeGo2RTCStreamDetection(configured.Detection))
		streams = append(streams, entry)
	}
	section["hardware"] = go2RTCDetectionProjection(cfg.Go2RTC.Hardware)

	section["streams"] = streams
	section["detection"] = go2RTCDetectionProjection(config.NormalizeGo2RTCDetectionSettings(cfg.Go2RTC.Detection))
}

func injectDefaultToolPermissions(rawCfg map[string]interface{}, cfg *config.Config) {
	if cfg == nil {
		return
	}
	toolsSection, ok := rawCfg["tools"].(map[string]interface{})
	if !ok {
		toolsSection = make(map[string]interface{})
		rawCfg["tools"] = toolsSection
	}
	kgSection, ok := toolsSection["knowledge_graph"].(map[string]interface{})
	if !ok {
		kgSection = make(map[string]interface{})
		toolsSection["knowledge_graph"] = kgSection
	}
	setDefaultBool(kgSection, "enabled", cfg.Tools.KnowledgeGraph.Enabled)
	setDefaultBool(kgSection, "readonly", cfg.Tools.KnowledgeGraph.ReadOnly)
	setDefaultBool(kgSection, "auto_extraction", cfg.Tools.KnowledgeGraph.AutoExtraction)
	setDefaultBool(kgSection, "prompt_injection", cfg.Tools.KnowledgeGraph.PromptInjection)
	setDefaultInt(kgSection, "max_prompt_nodes", cfg.Tools.KnowledgeGraph.MaxPromptNodes)
	setDefaultInt(kgSection, "max_prompt_chars", cfg.Tools.KnowledgeGraph.MaxPromptChars)
	setDefaultBool(kgSection, "retrieval_fusion", cfg.Tools.KnowledgeGraph.RetrievalFusion)
	setDefaultInt(kgSection, "pending_co_mention_ttl_days", cfg.Tools.KnowledgeGraph.PendingCoMentionTTLDays)
	setDefaultInt(kgSection, "low_confidence_co_mention_min_weight", cfg.Tools.KnowledgeGraph.LowConfidenceCoMentionMinWeight)
	setDefaultBool(kgSection, "hide_low_confidence_by_default", cfg.Tools.KnowledgeGraph.HideLowConfidenceByDefault)
}

func injectGameMakerDefaults(rawCfg map[string]interface{}, cfg *config.Config) {
	if cfg == nil {
		return
	}
	section, ok := rawCfg["game_maker"].(map[string]interface{})
	if !ok {
		section = make(map[string]interface{})
		rawCfg["game_maker"] = section
	}
	setDefaultBool(section, "enabled", cfg.GameMaker.Enabled)
	setDefaultBool(section, "readonly", cfg.GameMaker.ReadOnly)
	setDefaultBool(section, "allow_create", cfg.GameMaker.AllowCreate)
	setDefaultBool(section, "allow_edit", cfg.GameMaker.AllowEdit)
	setDefaultBool(section, "allow_delete", cfg.GameMaker.AllowDelete)
	setDefaultBool(section, "allow_media_generation", cfg.GameMaker.AllowMediaGeneration)
	if _, ok := section["workspace_path"]; !ok {
		section["workspace_path"] = cfg.GameMaker.WorkspacePath
	}
	setDefaultInt(section, "max_projects", cfg.GameMaker.MaxProjects)
	setDefaultInt(section, "max_files_per_project", cfg.GameMaker.MaxFilesPerProject)
	setDefaultInt(section, "max_file_size_kb", cfg.GameMaker.MaxFileSizeKB)
	setDefaultInt(section, "max_asset_size_mb", cfg.GameMaker.MaxAssetSizeMB)
	setDefaultInt(section, "max_project_size_mb", cfg.GameMaker.MaxProjectSizeMB)
	setDefaultInt(section, "job_timeout_seconds", cfg.GameMaker.JobTimeoutSeconds)
}

func setDefaultBool(section map[string]interface{}, key string, value bool) {
	if _, ok := section[key]; !ok {
		section[key] = value
	}
}

func setDefaultInt(section map[string]interface{}, key string, value int) {
	if _, ok := section[key]; !ok {
		section[key] = value
	}
}

func injectRuntimeDockerDefaults(rawCfg map[string]interface{}, cfg *config.Config) {
	if cfg == nil {
		return
	}
	host := strings.TrimSpace(cfg.Docker.Host)
	if host == "" {
		return
	}
	dockerSection, ok := rawCfg["docker"].(map[string]interface{})
	if !ok {
		dockerSection = make(map[string]interface{})
		rawCfg["docker"] = dockerSection
	}
	if rawHost, ok := dockerSection["host"]; !ok || strings.TrimSpace(fmt.Sprint(rawHost)) == "" {
		dockerSection["host"] = host
	}
	if _, ok := dockerSection["enabled"]; !ok {
		dockerSection["enabled"] = cfg.Docker.Enabled
	}
}

// injectDockerHostAccessDefault shows the loaded docker.allow_host_access when
// config.yaml does not carry the key yet (grandfathered at load). The Danger
// Zone toggle then renders the real state and an untouched toggle is never
// dirty, so a save cannot write the template's false over the grandfather.
func injectDockerHostAccessDefault(rawCfg map[string]interface{}, cfg *config.Config) {
	if cfg == nil {
		return
	}
	dockerSection, ok := rawCfg["docker"].(map[string]interface{})
	if !ok {
		dockerSection = make(map[string]interface{})
		rawCfg["docker"] = dockerSection
	}
	setDefaultBool(dockerSection, "allow_host_access", cfg.Docker.AllowHostAccess)
}

func injectAIGatewayDefaults(rawCfg map[string]interface{}, cfg *config.Config) {
	if cfg == nil {
		return
	}
	section, ok := rawCfg["ai_gateway"].(map[string]interface{})
	if !ok {
		section = make(map[string]interface{})
		rawCfg["ai_gateway"] = section
	}
	cfgCopy := *cfg
	config.NormalizeAIGatewayConfig(&cfgCopy)
	if _, ok := section["mode"]; !ok {
		section["mode"] = cfgCopy.AIGateway.Mode
	}
	if _, ok := section["log_mode"]; !ok {
		section["log_mode"] = cfgCopy.AIGateway.LogMode
	}
	if _, ok := section["metadata"]; !ok {
		section["metadata"] = cfgCopy.AIGateway.Metadata
	}
	setDefaultInt(section, "request_timeout_ms", cfgCopy.AIGateway.RequestTimeoutMS)
	setDefaultInt(section, "max_attempts", cfgCopy.AIGateway.MaxAttempts)
	setDefaultInt(section, "retry_delay_ms", cfgCopy.AIGateway.RetryDelayMS)
	if _, ok := section["backoff"]; !ok {
		section["backoff"] = cfgCopy.AIGateway.Backoff
	}
}

// handleUILanguage updates the UI language independently from the main config patch.
func handleUILanguage(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPut {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		var body struct {
			Language string `json:"language"`
		}
		if err := decodeJSONRequest(w, r, &body, s); err != nil {
			jsonError(w, "Invalid JSON", jsonDecodeStatus(err))
			return
		}

		validLanguage := false
		for _, supported := range i18n.GetSupportedLanguages() {
			if body.Language == supported {
				validLanguage = true
				break
			}
		}
		if !validLanguage {
			jsonError(w, "Unsupported language", http.StatusBadRequest)
			return
		}

		s.CfgSaveMu.Lock()
		defer s.CfgSaveMu.Unlock()
		s.CfgMu.RLock()
		configPath := s.Cfg.ConfigPath
		s.CfgMu.RUnlock()
		if configPath == "" {
			jsonError(w, "Config path not set", http.StatusInternalServerError)
			return
		}
		if err := config.SaveUILanguage(configPath, body.Language); err != nil {
			s.Logger.Error("Failed to save UI language", "error", err)
			jsonError(w, "Failed to save configuration", http.StatusInternalServerError)
			return
		}
		s.CfgMu.Lock()
		cfgCopy := *s.Cfg
		cfgCopy.Server.UILanguage = body.Language
		s.replaceConfigSnapshot(&cfgCopy)
		s.CfgMu.Unlock()

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{
			"status": "ok",
		})
	}
}

// handleUpdateConfig patches the config.yaml with the provided JSON values.
func handleUpdateConfig(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPut {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		configPath := s.Cfg.ConfigPath
		if configPath == "" {
			jsonError(w, "Config path not set", http.StatusInternalServerError)
			return
		}

		// Read the incoming patch (with size limit to prevent OOM)
		maxBody := s.Cfg.Server.MaxBodyBytes
		if maxBody <= 0 {
			maxBody = 10 << 20 // 10 MB default
		}
		r.Body = http.MaxBytesReader(w, r.Body, maxBody)
		body, err := io.ReadAll(r.Body)
		if err != nil {
			jsonError(w, "Failed to read request body", http.StatusBadRequest)
			return
		}
		defer r.Body.Close()

		var patch map[string]interface{}
		if err := json.Unmarshal(body, &patch); err != nil {
			jsonError(w, "Invalid JSON", http.StatusBadRequest)
			return
		}
		delete(patch, "_effective_tool_policy")
		delete(patch, "_config_migrations")
		delete(patch, "_server_started_at")
		delete(patch, "_flows_durable_status")
		if _, ok := patch["local_asr"]; ok {
			jsonError(w, "local_asr_use_dedicated_api", http.StatusBadRequest)
			return
		}
		if section, ok := patch["whisper"].(map[string]any); ok {
			if mode, _ := section["mode"].(string); config.IsNano(mode) && !s.ConfigSnapshot().LocalASR.Enabled {
				jsonError(w, "local_asr_disabled", http.StatusBadRequest)
				return
			}
		}
		if _, present := patch["sip"]; present {
			writeSIPJSONStatus(w, http.StatusBadRequest, map[string]string{
				"status": "error", "code": "sip_use_dedicated_api",
				"message": "Change SIP settings through /api/sip/config and /api/sip/agent",
			})
			return
		}
		if err := config.ValidatePersonalityLegacyPatch(patch); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if _, present := patch["providers"]; present {
			writeProviderError(w, &providerWriteError{status: http.StatusBadRequest, code: "provider_use_api_providers", message: "Change provider settings through /api/providers"})
			return
		}
		if err := validateProviderReferencePatch(s.ConfigSnapshot(), patch); err != nil {
			writeProviderError(w, err)
			return
		}
		if err := config.ValidateToolDisclosurePatch(patch); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.ValidateMQTTPatch(patch); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		// Before any Vault write: a sparse list would replace the saved one.
		listErr := validateGo2RTCStreamsPatch(patch)
		if listErr == nil {
			listErr = validateCompleteConfigListPatch(patch)
		}
		if err := listErr; err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"status":  "error",
				"message": err.Error(),
			})
			return
		}
		// Secrets with vault-POST side effects (tsnet key validation, MQTT) are
		// checked before anything is written.
		secretEffects, effectsErr := prepareConfigSecretSideEffects(patch)
		if effectsErr != nil {
			jsonError(w, effectsErr.Error(), http.StatusBadRequest)
			return
		}
		// Keep config, Vault extraction, validation, and publication in one
		// transaction boundary. This prevents a rejected concurrent save from
		// rolling back stream sources committed by another request.
		s.CfgSaveMu.Lock()
		defer s.CfgSaveMu.Unlock()
		if rejectWebAuthnConfigPatch(s.ConfigSnapshot(), patch) {
			webAuthnError(w, "webauthn_use_settings_api", http.StatusForbidden)
			return
		}
		if err := s.validateDeepTutorPatch(patch); err != nil {
			if !writeDeepTutorPolicyError(s, w, err) {
				jsonError(w, err.Error(), http.StatusBadRequest)
			}
			return
		}
		go2RTCSourceTxn, txnErr := captureGo2RTCSourceVaultState(patch, s.Vault)
		if txnErr != nil {
			s.Logger.Error("[Config] Could not stage go2rtc stream sources", "error", txnErr)
			jsonError(w, "Could not stage go2rtc stream sources", http.StatusInternalServerError)
			return
		}
		defer func() {
			if rollbackErr := go2RTCSourceTxn.Rollback(); rollbackErr != nil && s.Logger != nil {
				s.Logger.Error("[Config] Failed to roll back rejected go2rtc stream sources", "error", rollbackErr)
			}
		}()
		// Read the current config
		data, err := os.ReadFile(configPath)
		if err != nil {
			s.Logger.Error("Failed to read config file for patching", "error", err)
			jsonError(w, "Failed to read config", http.StatusInternalServerError)
			return
		}

		var rawCfg map[string]interface{}
		if err := yaml.Unmarshal(data, &rawCfg); err != nil {
			s.Logger.Error("Failed to parse config for patching", "error", err)
			jsonError(w, "Failed to parse config", http.StatusInternalServerError)
			return
		}
		rawCfg = normalizeConfigYAMLMap(rawCfg)

		if err := validateMQTTConfigPatch(rawCfg, patch); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := prepareTuyaConfigPatch(s, rawCfg, patch, go2RTCSourceTxn); err != nil {
			var mutation *go2RTCMutationError
			if errors.As(err, &mutation) {
				writeGo2RTCMutationFailure(w, err)
			} else {
				jsonError(w, security.Scrub(err.Error()), http.StatusBadRequest)
			}
			return
		}
		if err := validateAIGatewayConfigPatch(rawCfg, patch); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		// The local_wikipedia values before the merge: the save validates
		// only the values it changes (validateLocalWikipediaSave).
		previousLocalWikipedia := localWikipediaSectionFromRaw(rawCfg)
		// Same rule for cyd_creator (validateCYDCreatorSave).
		previousCYDCreator := cydCreatorSectionFromRaw(rawCfg)

		// Deep merge the patch into the existing config, skipping masked password values.
		// Before merging, extract any secrets from the patch and write them to the vault
		// so they never end up in config.yaml.
		copyMaskedKlipperPrinterSecretsForRenamedIDs(patch, s.Cfg, s.Vault, s.Logger)
		if vaultErr := extractSecretsToVault(patch, s.Vault, s.Logger); vaultErr != nil {
			s.Logger.Error("[Config] Credential could not be saved to vault", "error", vaultErr)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"status":  "error",
				"message": "Credential could not be saved to vault.",
			})
			return
		}
		deepMerge(rawCfg, patch, "")
		rawCfg = normalizeConfigYAMLMap(rawCfg)
		normalizeAIGatewayYAMLSection(rawCfg)
		normalizeDetectiveYAMLSection(rawCfg)
		removeDeprecatedSpeechLabVoice(rawCfg)

		// Write back
		out, err := yaml.Marshal(rawCfg)
		if err != nil {
			s.Logger.Error("Failed to marshal patched config", "error", err)
			jsonError(w, "Failed to save config", http.StatusInternalServerError)
			return
		}

		out, err = config.NormalizeToolDisclosureConfig(out)
		if err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}

		if err := config.ValidateCloudflareTunnelPortYAML(out); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.ValidateCorpusLimitYAML(out); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		// Reject YAML that cannot load into Config and keep the previous file.
		// Validation must not share slices or pointers with a published snapshot.
		validateCfg := *s.ConfigSnapshot().Clone()
		if valErr := yaml.Unmarshal(out, &validateCfg); valErr != nil {
			s.Logger.Error("[Config] Pre-write validation failed — save rejected to protect config", "error", valErr)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"status":  "error",
				"message": "Config validation failed. Save rejected — your existing config is unchanged.",
			})
			return
		}
		if err := config.ValidateCloudflareTunnelConfig(&validateCfg); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.ValidateToolDisclosureSettings(&validateCfg); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.NormalizeVideoStudioConfig(&validateCfg.VideoStudio); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.NormalizeStorymakerConfig(&validateCfg.Storymaker); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.NormalizeChibiSenseiConfig(&validateCfg.ChibiSensei); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.NormalizeAuraSagaConfig(&validateCfg.AuraSaga); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.NormalizeHomeDashConfig(&validateCfg.HomeDash); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := validateCYDCreatorSave(previousCYDCreator, validateCfg.CYDCreator); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.NormalizeNewspaperConfig(&validateCfg.Newspaper); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}

		if meshErr := validateCfg.MeshCore.Normalize(); meshErr != nil {
			jsonError(w, meshErr.Error(), http.StatusBadRequest)
			return
		}
		if err := config.ValidateLLMRouterConfig(&validateCfg, true); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := validateInjectionGuardActivation(s, &validateCfg); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.ValidateActionPolicy(validateCfg.Agent.ActionPolicy); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.ValidateAgentMailBaseURL(validateCfg.AgentMail.BaseURL); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.ValidateAgentMailWebSocketURL(validateCfg.AgentMail.WebSocketURL); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.ValidateTelnyxOwner(&validateCfg); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.ValidateWhatsAppConfig(validateCfg.WhatsApp); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.ValidateDecisionsConfig(validateCfg.Decisions); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := config.ValidateDecisionsProvider(&validateCfg); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if localLLMErr := config.ValidateLocalLLMConfig(&validateCfg); localLLMErr != nil {
			s.Logger.Error("[Config] Invalid local LLM settings — save rejected", "error", localLLMErr)
			jsonError(w, localLLMErr.Error(), http.StatusBadRequest)
			return
		}
		if err := config.ValidateLocalMusicConfig(&validateCfg); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if err := validateMediaConversionPatch(patch); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if workspaceErr := config.ValidateVirtualComputersAgentControl(validateCfg.VirtualComputers.AgentControl); workspaceErr != nil {
			s.Logger.Error("[Config] Invalid Virtual Computers agent-control settings — save rejected", "error", workspaceErr)
			jsonError(w, workspaceErr.Error(), http.StatusBadRequest)
			return
		}
		config.NormalizeSpeechLabConfig(&validateCfg.SpeechLab, out)
		if exposureErr := validateRemoteAuthExposure(&validateCfg); exposureErr != nil {
			jsonError(w, exposureErr.Error(), http.StatusBadRequest)
			return
		}
		if speechLabErr := config.ValidateSpeechLabConfig(validateCfg.SpeechLab); speechLabErr != nil {
			s.Logger.Error("[Config] Invalid Speech Lab settings — save rejected", "error", speechLabErr)
			jsonError(w, speechLabErr.Error(), http.StatusBadRequest)
			return
		}
		if speechLabProviderErr := config.ValidateSpeechLabProviderReference(&validateCfg); speechLabProviderErr != nil {
			s.Logger.Error("[Config] Invalid Speech Lab chat provider — save rejected", "error", speechLabProviderErr)
			jsonError(w, speechLabProviderErr.Error(), http.StatusBadRequest)
			return
		}

		// Mutual exclusion: Security Proxy (Caddy) and built-in HTTPS both want port 443.
		// If the Security Proxy is enabled, AuraGo runs as a plain HTTP backend behind it.
		// Enabling both at the same time will always cause a port conflict.
		if validateCfg.Server.HTTPS.Enabled && validateCfg.SecurityProxy.Enabled {
			s.Logger.Error("[Config] Security Proxy and built-in HTTPS are both enabled — save rejected")
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"status": "error",
				"message": "Security Proxy and built-in HTTPS cannot both be active: both compete for port 443. " +
					"The Security Proxy (Caddy) already handles TLS — AuraGo runs as plain HTTP behind it. " +
					"Disable either security_proxy or server.https.",
			})
			return
		}

		s.CfgMu.RLock()
		runtimeSnapshot := s.Cfg.Runtime
		go2RTCWasEnabled := s.Cfg.Go2RTC.Enabled
		localMusicWasEnabled := s.Cfg.UsesLocalMusic() && s.Cfg.MusicGeneration.Enabled
		ollamaNeedsStop := s.Cfg.Ollama.ManagedInstance.Enabled && !validateCfg.Ollama.ManagedInstance.Enabled || s.Cfg.Embeddings.LocalOllama.Enabled && !validateCfg.Embeddings.LocalOllama.Enabled
		ollamaPreviousHost := s.Cfg.Docker.Host
		s.CfgMu.RUnlock()
		if ollamaNeedsStop && ollamaPreviousHost != validateCfg.Docker.Host {
			jsonError(w, "Stop managed Ollama before changing the Docker Engine", http.StatusBadRequest)
			return
		}
		if ollamaNeedsStop && (!validateCfg.Docker.Enabled || validateCfg.Docker.ReadOnly) {
			jsonError(w, "Disable managed Ollama while Docker writes are enabled, then revoke Docker writes in a separate save", http.StatusBadRequest)
			return
		}
		if (!validateCfg.Docker.Enabled || validateCfg.Docker.ReadOnly) && tools.OllamaStopsPending() {
			if err := tools.ConfirmOllamaStops(r.Context(), ollamaPreviousHost); err != nil {
				jsonError(w, "Wait until managed Ollama has stopped before revoking Docker writes", http.StatusBadRequest)
				return
			}
		}
		if (localMusicWasEnabled || localMusicStopPending(s)) && (!validateCfg.Docker.Enabled || validateCfg.Docker.ReadOnly) {
			jsonError(w, "Disable local music and wait until stopped before disabling Docker mutations", http.StatusBadRequest)
			return
		}
		if go2RTCWasEnabled && !validateCfg.Go2RTC.Enabled && (!validateCfg.Docker.Enabled || validateCfg.Docker.ReadOnly) {
			jsonError(w, "Disable go2rtc while Docker mutations are still enabled, then enable Docker read-only mode or disable Docker in a separate save", http.StatusBadRequest)
			return
		}
		if managedDockerErr := validateManagedDockerBackends(validateCfg, runtimeSnapshot); managedDockerErr != nil {
			s.Logger.Error("[Config] Managed Docker backend unavailable — save rejected", "error", managedDockerErr)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(map[string]interface{}{
				"status":  "error",
				"message": managedDockerErr.Error(),
			})
			return
		}
		config.NormalizeRuViewConfig(&validateCfg.RuView)
		if err := config.ValidateRuViewConfig(validateCfg.RuView, runtimeSnapshot.IsDocker); err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		if go2RTCErr := validateGo2RTCSettings(validateCfg.Go2RTC, runtimeSnapshot, s.Vault); go2RTCErr != nil {
			s.Logger.Error("[Config] Invalid go2rtc settings — save rejected", "error", go2RTCErr)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"status":  "error",
				"message": go2RTCErr.Error(),
			})
			return
		}
		if wikiErr := validateLocalWikipediaSave(s, previousLocalWikipedia, validateCfg.LocalWikipedia, runtimeSnapshot); wikiErr != nil {
			jsonError(w, wikiErr.Error(), http.StatusBadRequest)
			return
		}
		if localEmbeddingErr := validateLocalGraniteEmbeddingMode(&validateCfg); localEmbeddingErr != nil {
			s.Logger.Error("[Config] Local Granite is text-only — save rejected")
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"status":  "error",
				"message": localEmbeddingErr.Error(),
			})
			return
		}

		// Virtual Computers storage identity switch requires an explicit single-use token
		// when available volumes still bind the previous store.
		s.CfgMu.RLock()
		oldCfgForVC := *s.Cfg
		s.CfgMu.RUnlock()
		if msg, code, ok := virtualComputersEnforceStorageSwitchGate(s, r, oldCfgForVC, validateCfg); !ok {
			s.Logger.Warn("[Config] Virtual Computers storage switch blocked", "status", code, "message", msg)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(code)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"status":  "error",
				"code":    "storage_switch_required",
				"message": msg,
			})
			return
		}
		if gateErr := virtualComputersEnforceAgentControlGate(s, oldCfgForVC, validateCfg); gateErr != nil {
			s.Logger.Warn("[Config] Virtual Computers agent control blocked", "error", gateErr)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusConflict)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"status":  "error",
				"code":    "workspace_agent_upgrade_required",
				"message": gateErr.Error(),
			})
			return
		}

		// Pre-flight: if HTTPS is being newly enabled or the port is changing, verify the
		// configured port is actually bindable RIGHT NOW. Reject the save if not.
		// Skip this check if HTTPS was already active on the same port — AuraGo itself
		// holds that port, so net.Listen would always fail even though everything is fine.
		if validateCfg.Server.HTTPS.Enabled {
			httpsPort := validateCfg.Server.HTTPS.HTTPSPort
			if httpsPort <= 0 {
				httpsPort = 443
			}
			s.CfgMu.RLock()
			currentHTTPS := s.Cfg.Server.HTTPS.Enabled
			currentPort := s.Cfg.Server.HTTPS.HTTPSPort
			s.CfgMu.RUnlock()
			if currentPort <= 0 {
				currentPort = 443
			}
			// Only run the bind-test if HTTPS is being switched on or the port changed
			runBindTest := !currentHTTPS || (currentPort != httpsPort)
			if runBindTest {
				if ln, bindErr := net.Listen("tcp", net.JoinHostPort(validateCfg.Server.Host, fmt.Sprint(httpsPort))); bindErr != nil {
					errMsg := bindErr.Error()
					var userMsg string
					if strings.Contains(errMsg, "permission denied") || strings.Contains(errMsg, "access is denied") {
						userMsg = fmt.Sprintf(
							"Cannot enable HTTPS: port %d requires root or CAP_NET_BIND_SERVICE. "+
								"Use an unprivileged port (e.g. 8443) or run: sudo setcap cap_net_bind_service=+ep %s",
							httpsPort, os.Args[0])
					} else if strings.Contains(errMsg, "address already in use") || strings.Contains(errMsg, "bind: address already") {
						altPort := 8443
						if httpsPort == 8443 {
							altPort = 8444
						}
						userMsg = fmt.Sprintf(
							"Cannot enable HTTPS: port %d is already in use by another process (e.g. Security Proxy, Caddy, nginx). "+
								"Stop the conflicting service or use a different port (e.g. %d).",
							httpsPort, altPort)
					} else {
						userMsg = fmt.Sprintf("Cannot enable HTTPS: port %d is not available: %s", httpsPort, errMsg)
					}
					s.Logger.Error("[Config] HTTPS port pre-flight check failed — save rejected",
						"port", httpsPort, "error", bindErr)
					w.Header().Set("Content-Type", "application/json")
					w.WriteHeader(http.StatusBadRequest)
					json.NewEncoder(w).Encode(map[string]interface{}{
						"status":  "error",
						"message": userMsg,
					})
					return
				} else {
					ln.Close()
				}
			}
		}

		perm := os.FileMode(0o600)
		if info, statErr := os.Stat(configPath); statErr == nil {
			perm = info.Mode().Perm()
			if perm == 0 {
				perm = 0o600
			}
		}

		rustfsFinish, err := s.prepareRustFSConfigSave(r.Context(), &validateCfg)
		if err != nil {
			jsonError(w, err.Error(), http.StatusConflict)
			return
		}
		defer rustfsFinish(false, nil)
		_, cfExplicit := patch["cloudflare_tunnel"]
		cfFinish, cfErr := prepareCloudflareConfigSave(s, &validateCfg, cfExplicit)
		if cfErr != nil {
			jsonError(w, cfErr.Error(), http.StatusConflict)
			return
		}
		defer cfFinish(false)
		meshCorePrevious := s.ConfigSnapshot()
		meshCoreChanged := s.MeshCore != nil && !reflect.DeepEqual(meshCorePrevious.MeshCore, validateCfg.MeshCore)
		if meshCoreChanged {
			s.MeshCore.Suspend()
		}
		writeErr := config.WriteFileAtomic(configPath, out, perm)
		if writeErr != nil {
			if meshCoreChanged {
				_ = s.MeshCore.Configure(meshCorePrevious.MeshCore, meshCorePrevious.Runtime.IsDocker)
			}
			s.Logger.Error("Failed to write config file", "error", writeErr)
			jsonError(w, "Failed to write config", http.StatusInternalServerError)
			return
		}
		rustfsFinish(true, nil)
		go2RTCSourceTxn.Commit()

		// Snapshot old config under read lock, then do file I/O without holding any lock.
		s.CfgMu.RLock()
		oldCfg := *s.Cfg // snapshot before reload
		s.CfgMu.RUnlock()

		// Load new config outside any lock (disk I/O must not block readers).
		newCfg, loadErr := config.Load(configPath)

		// Hot-reload: re-parse config and apply to running instance
		s.CfgMu.Lock()

		needsRestart := false
		restartReasons := []configRestartReason{}
		embeddingsChanged := false
		discordChanged := false
		rocketChatChanged := false
		telegramChanged := false
		whatsAppChanged := false
		homeAssistantChanged := false
		uptimeKumaChanged := false
		fritzBoxChanged := false
		restartFileIndexerAfterUnlock := false
		fileIndexerEnabledAfterReload := false
		restartAgentMailAfterUnlock := false
		syncMCPAfterUnlock := false
		var mcpGeneration uint64
		bluetoothChanged := false
		networkSharesChanged := false
		go2RTCChanged := false
		go2RTCRecreate := false

		if loadErr != nil {
			s.Logger.Warn("[Config UI] Hot-reload failed, changes saved but require restart", "error", loadErr)
			needsRestart = true
			restartReasons = append(restartReasons, restartReasonReloadFailed)
		} else {
			// Apply vault secrets before comparison so vault-only fields match
			newCfg.ApplyVaultSecrets(s.Vault)
			newCfg.ResolveProviders()
			newCfg.ApplyOAuthTokens(s.Vault)

			// Carry over runtime detection (computed once at startup, not on reload)
			newCfg.Runtime = oldCfg.Runtime
			bluetoothChanged = !reflect.DeepEqual(oldCfg.Bluetooth, newCfg.Bluetooth)
			rocketChatChanged = !reflect.DeepEqual(oldCfg.RocketChat, newCfg.RocketChat) || oldCfg.EggMode.Enabled != newCfg.EggMode.Enabled
			telegramChanged = oldCfg.Telegram != newCfg.Telegram || oldCfg.EggMode.Enabled != newCfg.EggMode.Enabled
			whatsAppChanged = !oldCfg.WhatsApp.Equal(newCfg.WhatsApp) || oldCfg.EggMode.Enabled != newCfg.EggMode.Enabled ||
				oldCfg.Directories.DataDir != newCfg.Directories.DataDir
			homeAssistantChanged = !reflect.DeepEqual(oldCfg.HomeAssistant, newCfg.HomeAssistant) || oldCfg.EggMode.Enabled != newCfg.EggMode.Enabled
			fritzBoxChanged = !reflect.DeepEqual(oldCfg.FritzBox, newCfg.FritzBox) || oldCfg.EggMode.Enabled != newCfg.EggMode.Enabled
			networkSharesChanged = !reflect.DeepEqual(oldCfg.NetworkShares, newCfg.NetworkShares) ||
				oldCfg.Agent.SudoEnabled != newCfg.Agent.SudoEnabled ||
				oldCfg.Agent.SudoUnrestricted != newCfg.Agent.SudoUnrestricted
			go2RTCChanged, go2RTCRecreate = go2RTCRuntimeTransition(oldCfg, *newCfg)

			// Detect sections that need restart
			if oldCfg.Agent.MaxConcurrentLoops != newCfg.Agent.MaxConcurrentLoops {
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonAgentConcurrency)
			}
			if oldCfg.Tools.SkillManager.Enabled != newCfg.Tools.SkillManager.Enabled {
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonSkillManager)
			}

			if !reflect.DeepEqual(oldCfg.Server, newCfg.Server) {
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonServer)
			}
			// reflect.DeepEqual instead of == : the Discord section carries a
			// []string (allowed_channel_ids), which makes the struct non-comparable.
			if !reflect.DeepEqual(oldCfg.Discord, newCfg.Discord) {
				discordChanged = true
			}
			if agentMailConfigChanged(oldCfg.AgentMail, newCfg.AgentMail) || oldCfg.LLMGuardian.ScanEmails != newCfg.LLMGuardian.ScanEmails || oldCfg.EggMode.Enabled != newCfg.EggMode.Enabled {
				restartAgentMailAfterUnlock = true
			}
			if oldCfg.SQLite != newCfg.SQLite {
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonDatabases)
			}
			if oldCfg.Directories != newCfg.Directories {
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonDirectories)
			}
			if gameMakerRuntimeConfigChanged(oldCfg.GameMaker, newCfg.GameMaker) {
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonGameMakerRuntime)
			}
			if s.GameMaker == nil && newCfg.GameMaker.Enabled {
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonGameMakerService)
			}
			if reason := s.cydCreatorRestartReason(&oldCfg, newCfg); reason.ID != "" {
				needsRestart = true
				restartReasons = append(restartReasons, reason)
			}
			if flowsRuntimeConfigChanged(oldCfg.Flows, newCfg.Flows) {
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonFlows)
			}
			if embeddingsConfigChanged(oldCfg, *newCfg) {
				embeddingsChanged = true
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonEmbeddings)
			}
			if oldCfg.Embeddings.CorpusMaxSizeMB != newCfg.Embeddings.CorpusMaxSizeMB {
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonCorpusMaxSize)
			}
			if !reflect.DeepEqual(oldCfg.Chromecast, newCfg.Chromecast) {
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonChromecast)
			}
			if oldCfg.Webhooks.Enabled != newCfg.Webhooks.Enabled {
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonWebhooks)
			}
			if oldCfg.Tools.DaemonSkills != newCfg.Tools.DaemonSkills {
				needsRestart = true
				restartReasons = append(restartReasons, restartReasonDaemonSkills)
			}
			if oldCfg.Agent.SudoUnrestricted != newCfg.Agent.SudoUnrestricted {
				if newCfg.Agent.SudoUnrestricted && newCfg.Runtime.ProtectSystemStrict {
					needsRestart = true
					restartReasons = append(restartReasons, restartReasonSudoUnrestricted)
				}
			}

			newCfg.ConfigPath = s.Cfg.ConfigPath
			if s.TsNetManager != nil {
				s.TsNetManager.UpdateConfig(newCfg)
			}

			// Reconfigure the live LLM client when model, API key, base URL,
			// provider or fallback settings have changed. This ensures that model
			// name changes in the web UI take effect immediately without a restart.
			if llmHotReloadChanged(oldCfg, *newCfg) || oldCfg.FallbackLLM != newCfg.FallbackLLM {
				// Provider/model probes are keyed by the previous route configuration.
				// Drop them even when the active client is not a failover manager so the
				// next request resolves limits from the newly published configuration.
				llm.InvalidateModelLimitCache()
				if fm, ok := s.LLMClient.(*llm.FailoverManager); ok {
					fm.Reconfigure(newCfg)
					s.Logger.Info("[Config UI] LLM client reconfigured",
						"model", newCfg.LLM.Model,
						"provider", newCfg.LLM.ProviderType,
						"base_url", newCfg.LLM.BaseURL)
				}
			}
			if fm, ok := s.LLMClient.(*llm.FailoverManager); ok {
				fm.ConfigureRetryPolicy(newCfg)
			}
			if s.LocalLLM != nil && oldCfg.LocalLLM != newCfg.LocalLLM {
				s.LocalLLM.Configure(newCfg.LocalLLM)
				s.Logger.Info("[Config UI] Local LLM desired state updated")
			}

			// Apply hot-reload by publishing a new immutable config snapshot after
			// all synchronous auto-detection adjustments are complete.
			desktopMCPGrantChanged := oldCfg.VirtualDesktop.Enabled != newCfg.VirtualDesktop.Enabled || oldCfg.VirtualDesktop.ReadOnly != newCfg.VirtualDesktop.ReadOnly
			if desktopMCPGrantChanged || !reflect.DeepEqual(oldCfg.Agent, newCfg.Agent) || !reflect.DeepEqual(oldCfg.Docker, newCfg.Docker) || !reflect.DeepEqual(oldCfg.Sandbox, newCfg.Sandbox) || !reflect.DeepEqual(oldCfg.MCP, newCfg.MCP) || !reflect.DeepEqual(oldCfg.Dograh, newCfg.Dograh) {
				syncMCPAfterUnlock = true
				mcpGeneration = shutdownExternalMCPManager()
			}
			s.replaceConfigSnapshot(newCfg)
			cfFinish(true)
			tools.ConfigureRuntimePermissions(tools.RuntimePermissionsFromConfig(newCfg))
			if s.DaemonSupervisor != nil {
				s.DaemonSupervisor.SetRequireSandbox(newCfg.Tools.SkillManager.RequireSandbox)
				s.DaemonSupervisor.RefreshRuntimePermissions()
			}
			if s.CronManager != nil {
				if err := s.CronManager.RefreshRuntimePermissions(); err != nil {
					if s.Logger != nil {
						s.Logger.Warn("Failed to refresh cron runtime permissions", "error", err)
					}
				}
			}

			// Sync the global debug-mode flag used by the agent.
			if oldCfg.Agent.DebugMode != newCfg.Agent.DebugMode {
				agent.SetDebugMode(newCfg.Agent.DebugMode)
				s.Logger.Info("[Config UI] Debug mode updated", "enabled", newCfg.Agent.DebugMode)
			}

			// Update co-agent concurrency limit immediately.
			if oldCfg.CoAgents.MaxConcurrent != newCfg.CoAgents.MaxConcurrent {
				s.CoAgentRegistry.SetMaxSlots(newCfg.CoAgents.MaxConcurrent)
				s.Logger.Info("[Config UI] Co-agent max_concurrent updated", "slots", newCfg.CoAgents.MaxConcurrent)
			}
			if oldCfg.CoAgents.CleanupIntervalMins != newCfg.CoAgents.CleanupIntervalMins ||
				oldCfg.CoAgents.CleanupMaxAgeMins != newCfg.CoAgents.CleanupMaxAgeMins {
				s.CoAgentRegistry.ConfigureLifecycle(
					time.Duration(newCfg.CoAgents.CleanupIntervalMins)*time.Minute,
					time.Duration(newCfg.CoAgents.CleanupMaxAgeMins)*time.Minute,
				)
				s.Logger.Info("[Config UI] Co-agent cleanup lifecycle updated",
					"interval_minutes", newCfg.CoAgents.CleanupIntervalMins,
					"max_age_minutes", newCfg.CoAgents.CleanupMaxAgeMins)
			}

			// Update webhook payload / rate limits without restart.
			// Toggling webhooks.enabled requires restart (route registered at startup).
			if s.WebhookHandler != nil &&
				(oldCfg.Webhooks.MaxPayloadSize != newCfg.Webhooks.MaxPayloadSize ||
					oldCfg.Webhooks.RateLimit != newCfg.Webhooks.RateLimit) {
				s.WebhookHandler.Reconfigure(int64(newCfg.Webhooks.MaxPayloadSize), newCfg.Webhooks.RateLimit)
				s.Logger.Info("[Config UI] WebhookHandler reconfigured",
					"max_payload", newCfg.Webhooks.MaxPayloadSize,
					"rate_limit", newCfg.Webhooks.RateLimit)
			}

			// Always re-create BudgetTracker after a config reload so that
			// toggling budget.enabled or changing limits takes effect immediately.
			// reinitBudgetTracker also re-registers the MissionManagerV2 callback.
			s.reinitBudgetTracker(newCfg)
			if newCfg.Budget.Enabled {
				s.Logger.Info("[Config UI] BudgetTracker re-initialized", "enabled", true)
			} else {
				s.Logger.Info("[Config UI] BudgetTracker disabled")
			}

			// Re-create LLMGuardian when its settings change so the new model,
			// provider and protection level take effect without a restart.
			oldG, newG := oldCfg.LLMGuardian, newCfg.LLMGuardian
			guardianChanged := oldG.Enabled != newG.Enabled ||
				oldG.Provider != newG.Provider ||
				oldG.Model != newG.Model ||
				oldG.DefaultLevel != newG.DefaultLevel ||
				oldG.FailSafe != newG.FailSafe ||
				oldG.TimeoutSecs != newG.TimeoutSecs ||
				oldG.CacheTTL != newG.CacheTTL
			if guardianChanged || !reflect.DeepEqual(oldCfg.AIGateway, newCfg.AIGateway) {
				s.LLMGuardian = security.NewLLMGuardian(newCfg, s.Logger)
				if newCfg.LLMGuardian.Enabled {
					s.Logger.Info("[Config UI] LLMGuardian reconfigured",
						"model", newCfg.LLMGuardian.ResolvedModel,
						"level", newCfg.LLMGuardian.DefaultLevel,
						"provider", newCfg.LLMGuardian.Provider)
				} else {
					s.Logger.Info("[Config UI] LLMGuardian disabled")
				}
			}

			// Hot-reload Heartbeat scheduler when heartbeat settings change
			if oldCfg.Heartbeat != newCfg.Heartbeat {
				if s.HeartbeatScheduler != nil {
					s.HeartbeatScheduler.Restart(newCfg)
					s.Logger.Info("[Config UI] Heartbeat scheduler restarted")
				}
			}

			uptimeKumaChanged = oldCfg.UptimeKuma != newCfg.UptimeKuma || oldCfg.EggMode.Enabled != newCfg.EggMode.Enabled

			// Hot-reload File Indexer when any indexing setting changes.
			if !reflect.DeepEqual(oldCfg.Indexing, newCfg.Indexing) {
				restartFileIndexerAfterUnlock = true
				fileIndexerEnabledAfterReload = newCfg.Indexing.Enabled
			}

			// Auto-start Gotenberg container if document_creator just became active
			if newCfg.Docker.Enabled && newCfg.Tools.DocumentCreator.Enabled && strings.EqualFold(newCfg.Tools.DocumentCreator.Backend, "gotenberg") {
				if !oldCfg.Tools.DocumentCreator.Enabled || !strings.EqualFold(oldCfg.Tools.DocumentCreator.Backend, "gotenberg") ||
					oldCfg.Tools.DocumentCreator.Gotenberg.URL != newCfg.Tools.DocumentCreator.Gotenberg.URL || oldCfg.Docker.Host != newCfg.Docker.Host ||
					!oldCfg.Docker.Enabled || oldCfg.Docker.ReadOnly != newCfg.Docker.ReadOnly {
					if s.integrationCtx != nil {
						go func() {
							if err := tools.EnsureGotenbergRunning(s.integrationCtx, newCfg, false, s.Logger); err != nil {
								s.Logger.Warn("[Gotenberg] Sidecar configuration pending or refused", "error", err)
							}
						}()
					}
				}
			}

			// Auto-start Browser Automation sidecar when the integration becomes active
			// or relevant sidecar settings change.
			browserAutomationChanged := !reflect.DeepEqual(oldCfg.BrowserAutomation, newCfg.BrowserAutomation) ||
				oldCfg.Tools.BrowserAutomation.Enabled != newCfg.Tools.BrowserAutomation.Enabled ||
				oldCfg.Directories.WorkspaceDir != newCfg.Directories.WorkspaceDir
			if browserAutomationChanged &&
				newCfg.Docker.Enabled &&
				newCfg.BrowserAutomation.Enabled &&
				newCfg.BrowserAutomation.AutoStart &&
				newCfg.Tools.BrowserAutomation.Enabled &&
				strings.EqualFold(newCfg.BrowserAutomation.Mode, "sidecar") {
				if sidecarCfg, err := tools.ResolveBrowserAutomationSidecarConfig(newCfg); err != nil {
					s.Logger.Warn("[Config UI] Failed to resolve browser automation sidecar config", "error", err)
				} else {
					go func() {
						// Stop and remove the old container so it gets recreated
						// with updated env vars (viewport, TTL, read-only, etc.).
						tools.StopBrowserAutomationSidecar(newCfg.Docker.Host, sidecarCfg, s.Logger)
						tools.EnsureBrowserAutomationSidecarRunning(newCfg.Docker.Host, sidecarCfg, s.Logger)
					}()
				}
			}

			manifestChanged := !reflect.DeepEqual(oldCfg.Manifest, newCfg.Manifest) || oldCfg.Docker.Host != newCfg.Docker.Host || oldCfg.Runtime.IsDocker != newCfg.Runtime.IsDocker || manifestSidecarAuthConfigChanged(oldCfg, *newCfg)
			oldManifestRuntime := oldCfg.Manifest
			newManifestRuntime := newCfg.Manifest
			oldManifestRuntime.APIKey = ""
			newManifestRuntime.APIKey = ""
			manifestRuntimeChanged := !reflect.DeepEqual(oldManifestRuntime, newManifestRuntime) || oldCfg.Docker.Host != newCfg.Docker.Host || oldCfg.Runtime.IsDocker != newCfg.Runtime.IsDocker
			if manifestChanged && newCfg.Docker.Enabled && newCfg.Manifest.Enabled && newCfg.Manifest.AutoStart && strings.EqualFold(newCfg.Manifest.Mode, "managed") {
				if err := s.ensureManifestSecrets(newCfg); err != nil {
					s.Logger.Warn("[Config UI] Failed to ensure Manifest secrets", "error", err)
				} else {
					manifestBrowserBaseURL := manifestBrowserBaseURLForRequest(s, newCfg, r)
					go func() {
						ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
						defer cancel()
						if manifestRuntimeChanged && oldCfg.Manifest.Enabled && strings.EqualFold(oldCfg.Manifest.Mode, "managed") {
							if err := tools.StopManifestSidecars(ctx, oldCfg.Docker.Host, &oldCfg, s.Logger); err != nil {
								s.Logger.Warn("[Config UI] Failed to recreate old Manifest sidecars", "error", err)
							}
						}
						if err := tools.EnsureManifestSidecarsRunningWithBrowserURL(ctx, newCfg.Docker.Host, newCfg, manifestBrowserBaseURL, s.Logger); err != nil {
							s.Logger.Warn("[Config UI] Failed to start Manifest sidecars", "error", err)
						}
					}()
				}
			}
			if manifestChanged && (!newCfg.Manifest.Enabled || strings.EqualFold(newCfg.Manifest.Mode, "external")) && oldCfg.Manifest.Enabled && strings.EqualFold(oldCfg.Manifest.Mode, "managed") {
				go func() {
					ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
					defer cancel()
					if err := tools.StopManifestSidecars(ctx, oldCfg.Docker.Host, &oldCfg, s.Logger); err != nil {
						s.Logger.Warn("[Config UI] Failed to stop Manifest sidecars", "error", err)
					}
				}()
			}

			omniRouteChanged := !reflect.DeepEqual(oldCfg.OmniRoute, newCfg.OmniRoute) || oldCfg.Docker.Host != newCfg.Docker.Host || oldCfg.Runtime.IsDocker != newCfg.Runtime.IsDocker
			oldOmniRouteRuntime := oldCfg.OmniRoute
			newOmniRouteRuntime := newCfg.OmniRoute
			oldOmniRouteRuntime.APIKey = ""
			newOmniRouteRuntime.APIKey = ""
			omniRouteRuntimeChanged := !reflect.DeepEqual(oldOmniRouteRuntime, newOmniRouteRuntime) || oldCfg.Docker.Host != newCfg.Docker.Host || oldCfg.Runtime.IsDocker != newCfg.Runtime.IsDocker
			if omniRouteChanged && newCfg.Docker.Enabled && newCfg.OmniRoute.Enabled && newCfg.OmniRoute.AutoStart && strings.EqualFold(newCfg.OmniRoute.Mode, "managed") {
				if err := s.ensureOmniRouteSecrets(newCfg); err != nil {
					s.Logger.Warn("[Config UI] Failed to ensure OmniRoute secrets", "error", err)
				} else {
					omniRouteBrowserBaseURL := omniRouteBrowserBaseURLForRequest(s, newCfg, r)
					go func() {
						ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
						defer cancel()
						if omniRouteRuntimeChanged && oldCfg.OmniRoute.Enabled && strings.EqualFold(oldCfg.OmniRoute.Mode, "managed") {
							if err := tools.StopOmniRouteSidecar(ctx, oldCfg.Docker.Host, &oldCfg, s.Logger); err != nil {
								s.Logger.Warn("[Config UI] Failed to recreate old OmniRoute sidecar", "error", err)
							}
						}
						if err := tools.EnsureOmniRouteSidecarRunningWithBrowserURL(ctx, newCfg.Docker.Host, newCfg, omniRouteBrowserBaseURL, s.Logger); err != nil {
							s.Logger.Warn("[Config UI] Failed to start OmniRoute sidecar", "error", err)
						}
					}()
				}
			}
			if omniRouteChanged && (!newCfg.OmniRoute.Enabled || strings.EqualFold(newCfg.OmniRoute.Mode, "external")) && oldCfg.OmniRoute.Enabled && strings.EqualFold(oldCfg.OmniRoute.Mode, "managed") {
				go func() {
					ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
					defer cancel()
					if err := tools.StopOmniRouteSidecar(ctx, oldCfg.Docker.Host, &oldCfg, s.Logger); err != nil {
						s.Logger.Warn("[Config UI] Failed to stop OmniRoute sidecar", "error", err)
					}
				}()
			}

			dograhChanged := !reflect.DeepEqual(oldCfg.Dograh, newCfg.Dograh) || oldCfg.Docker.Host != newCfg.Docker.Host || oldCfg.Runtime.IsDocker != newCfg.Runtime.IsDocker
			oldDograhRuntime := oldCfg.Dograh
			newDograhRuntime := newCfg.Dograh
			oldDograhRuntime.APIKey = ""
			oldDograhRuntime.AuraGoMCPToken = ""
			newDograhRuntime.APIKey = ""
			newDograhRuntime.AuraGoMCPToken = ""
			dograhRuntimeChanged := !reflect.DeepEqual(oldDograhRuntime, newDograhRuntime) || oldCfg.Docker.Host != newCfg.Docker.Host || oldCfg.Runtime.IsDocker != newCfg.Runtime.IsDocker
			if dograhChanged && newCfg.Docker.Enabled && newCfg.Dograh.Enabled && newCfg.Dograh.AutoStart && strings.EqualFold(newCfg.Dograh.Mode, "managed") {
				if err := s.ensureDograhSecrets(newCfg); err != nil {
					s.Logger.Warn("[Config UI] Failed to ensure Dograh secrets", "error", err)
				} else {
					go func() {
						ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
						defer cancel()
						if dograhRuntimeChanged && oldCfg.Dograh.Enabled && strings.EqualFold(oldCfg.Dograh.Mode, "managed") {
							if err := tools.StopDograhStack(ctx, oldCfg.Docker.Host, &oldCfg, s.Logger); err != nil {
								s.Logger.Warn("[Config UI] Failed to recreate old Dograh stack", "error", err)
							}
						}
						if err := tools.EnsureDograhStackRunning(ctx, newCfg.Docker.Host, newCfg, s.Logger); err != nil {
							s.Logger.Warn("[Config UI] Failed to start Dograh stack", "error", err)
						}
					}()
				}
			}
			if dograhChanged && (!newCfg.Dograh.Enabled || strings.EqualFold(newCfg.Dograh.Mode, "external")) && oldCfg.Dograh.Enabled && strings.EqualFold(oldCfg.Dograh.Mode, "managed") {
				go func() {
					ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
					defer cancel()
					if err := tools.StopDograhStack(ctx, oldCfg.Docker.Host, &oldCfg, s.Logger); err != nil {
						s.Logger.Warn("[Config UI] Failed to stop Dograh stack", "error", err)
					}
				}()
			}

			// Auto-start / stop Security Proxy (Caddy) container when enabled flag changes
			if oldCfg.SecurityProxy.Enabled != newCfg.SecurityProxy.Enabled {
				if newCfg.SecurityProxy.Enabled {
					if securityProxyAutoStartAllowed(newCfg) {
						go func() {
							if err := s.ProxyManager.Start(); err != nil {
								s.Logger.Error("[Config UI] Failed to auto-start security proxy", "error", err)
							} else {
								s.Logger.Info("[Config UI] Security proxy auto-started")
							}
						}()
					} else if !newCfg.Docker.Enabled {
						s.Logger.Info("[Config UI] Docker is disabled; skipping security proxy auto-start")
					}
				} else {
					if newCfg.Docker.Enabled {
						go func() {
							if err := s.ProxyManager.Stop(); err != nil {
								s.Logger.Warn("[Config UI] Failed to stop security proxy", "error", err)
							} else {
								s.Logger.Info("[Config UI] Security proxy stopped")
							}
						}()
					} else {
						s.Logger.Info("[Config UI] Docker is disabled; skipping security proxy stop")
					}
				}
			}

			// Auto-start / stop Homepage dev container when homepage.enabled flag changes.
			homepageDevToggled := oldCfg.Homepage.Enabled != newCfg.Homepage.Enabled
			homepageDevPathChanged := newCfg.Homepage.Enabled && oldCfg.Homepage.WorkspacePath != newCfg.Homepage.WorkspacePath
			if homepageDevToggled || homepageDevPathChanged {
				if homepageDevAutoStartAllowed(newCfg) {
					go func() {
						homepageCfg := tools.HomepageConfig{
							DockerHost:       newCfg.Docker.Host,
							WorkspacePath:    newCfg.Homepage.WorkspacePath,
							WebServerPort:    newCfg.Homepage.WebServerPort,
							AllowLocalServer: newCfg.Homepage.AllowLocalServer,
						}
						result := tools.HomepageInit(homepageCfg, s.Logger)
						s.Logger.Info("[Config UI] Homepage dev container auto-started", "result", result)
					}()
				} else if newCfg.Homepage.Enabled && !newCfg.Docker.Enabled {
					s.Logger.Info("[Config UI] Docker is disabled; skipping Homepage dev container auto-start")
				} else if newCfg.Homepage.Enabled && newCfg.Homepage.WorkspacePath == "" {
					s.Logger.Warn("[Config UI] Homepage dev container enabled but workspace_path is not set — cannot start")
				} else if newCfg.Docker.Enabled {
					go func() {
						homepageCfg := tools.HomepageConfig{DockerHost: newCfg.Docker.Host}
						tools.HomepageStop(homepageCfg, s.Logger)
						s.Logger.Info("[Config UI] Homepage dev container stopped")
					}()
				} else {
					s.Logger.Info("[Config UI] Docker is disabled; skipping Homepage dev container stop")
				}
			}

			// Auto-start / stop Homepage web server (Caddy) when webserver_enabled flag changes.
			// Also restart if workspace_path changed while webserver is enabled.
			webserverToggled := oldCfg.Homepage.WebServerEnabled != newCfg.Homepage.WebServerEnabled
			webserverPathChanged := newCfg.Homepage.WebServerEnabled && oldCfg.Homepage.WorkspacePath != newCfg.Homepage.WorkspacePath
			if webserverToggled || webserverPathChanged {
				if homepageWebServerAutoStartAllowed(newCfg) {
					go func() {
						homepageCfg := tools.HomepageConfig{
							DockerHost:            newCfg.Docker.Host,
							WorkspacePath:         newCfg.Homepage.WorkspacePath,
							DataDir:               newCfg.Directories.DataDir,
							WebServerPort:         newCfg.Homepage.WebServerPort,
							WebServerDomain:       newCfg.Homepage.WebServerDomain,
							WebServerInternalOnly: newCfg.Homepage.WebServerInternalOnly,
							AllowLocalServer:      newCfg.Homepage.AllowLocalServer,
						}
						result := tools.HomepageManagedWebServerStart(homepageCfg, s.HomepageRegistryDB, "", "", "Homepage web server configuration changed", s.Logger)
						s.Logger.Info("[Config UI] Homepage web server auto-started", "result", result)
					}()
				} else if newCfg.Homepage.WebServerEnabled && !newCfg.Docker.Enabled {
					s.Logger.Info("[Config UI] Docker is disabled; skipping Homepage web server auto-start")
				} else if newCfg.Homepage.WebServerEnabled && newCfg.Homepage.WorkspacePath == "" {
					s.Logger.Warn("[Config UI] Homepage web server enabled but workspace_path is not set — cannot start")
				} else if newCfg.Docker.Enabled {
					go func() {
						homepageCfg := tools.HomepageConfig{DockerHost: newCfg.Docker.Host}
						tools.HomepageManagedWebServerStop(homepageCfg, s.HomepageRegistryDB, "Homepage web server disabled or configuration changed", s.Logger)
						s.Logger.Info("[Config UI] Homepage web server stopped")
					}()
				} else {
					s.Logger.Info("[Config UI] Docker is disabled; skipping Homepage web server stop")
				}
			}

			// Reconcile the embeddings container when it is enabled and its port, GPU, or model changed.
			if newCfg.Docker.Enabled && newCfg.Embeddings.LocalOllama.Enabled &&
				(!oldCfg.Embeddings.LocalOllama.Enabled || ollamaEmbeddingsInputsChanged(&oldCfg, newCfg)) {
				go tools.EnsureOllamaEmbeddingsRunning(newCfg, s.Logger)
			}
			if oldCfg.Embeddings.LocalOllama.Enabled && !newCfg.Embeddings.LocalOllama.Enabled {
				if _, err := tools.StartOllamaStop(newCfg, true); err != nil {
					s.Logger.Warn("[Ollama] Embeddings stop refused", "error", err)
				}
			}

			// Reconcile the managed container when it is enabled and its port, GPU, memory, volume, or model list changed.
			if newCfg.Docker.Enabled && newCfg.Ollama.ManagedInstance.Enabled &&
				(!oldCfg.Ollama.ManagedInstance.Enabled || ollamaManagedInputsChanged(&oldCfg, newCfg)) {
				go tools.EnsureOllamaManagedRunning(newCfg, s.Logger)
			}
			if oldCfg.Ollama.ManagedInstance.Enabled && !newCfg.Ollama.ManagedInstance.Enabled {
				if _, err := tools.StartOllamaStop(newCfg, false); err != nil {
					s.Logger.Warn("[Ollama] Managed stop refused", "error", err)
				}
			}
			if oldCfg.Docker.Host != newCfg.Docker.Host && (oldCfg.Ollama.ManagedInstance.Enabled || oldCfg.Embeddings.LocalOllama.Enabled) {
				s.Logger.Warn("[Ollama] Docker endpoint changed; containers on the previous Engine were retained for administrator review")
			}

			// Auto-start Piper TTS container if just enabled
			if newCfg.Docker.Enabled && newCfg.TTS.Piper.Enabled && !oldCfg.TTS.Piper.Enabled {
				go tools.EnsurePiperRunning(newCfg, s.Logger)
			}

			// Start or reconcile the Mirage vision sidecar when it was just enabled or its settings changed
			if newCfg.Docker.Enabled && newCfg.Vision.Mirage.Enabled && (!oldCfg.Vision.Mirage.Enabled || mirageInputsChanged(&oldCfg, newCfg)) {
				go func() {
					if err := tools.EnsureMirageRunning(newCfg, s.Logger, true); err != nil {
						s.Logger.Warn("[Mirage] Sidecar start failed", "error", err)
					}
				}()
			}

			newSupertonicAutoStart := strings.EqualFold(strings.TrimSpace(newCfg.TTS.Provider), "supertonic") && newCfg.TTS.Supertonic.AutoStart
			oldSupertonicAutoStart := strings.EqualFold(strings.TrimSpace(oldCfg.TTS.Provider), "supertonic") && oldCfg.TTS.Supertonic.AutoStart
			supertonicSidecarChanged := newCfg.TTS.Supertonic.ContainerName != oldCfg.TTS.Supertonic.ContainerName ||
				newCfg.TTS.Supertonic.Image != oldCfg.TTS.Supertonic.Image ||
				newCfg.TTS.Supertonic.ContainerPort != oldCfg.TTS.Supertonic.ContainerPort ||
				newCfg.TTS.Supertonic.DataPath != oldCfg.TTS.Supertonic.DataPath ||
				newCfg.TTS.Supertonic.Model != oldCfg.TTS.Supertonic.Model
			if newCfg.Docker.Enabled && newSupertonicAutoStart && (!oldSupertonicAutoStart || supertonicSidecarChanged) {
				go tools.EnsureSupertonicRunning(newCfg, s.Logger)
			}

			// Hot-reload SQL Connections pool when enabled state or runtime pool settings change.
			sqlEnabledChanged := newCfg.SQLConnections.Enabled != oldCfg.SQLConnections.Enabled
			sqlPoolSettingsChanged := newCfg.SQLConnections.Enabled &&
				(newCfg.SQLConnections.MaxPoolSize != oldCfg.SQLConnections.MaxPoolSize ||
					newCfg.SQLConnections.ConnectionTimeoutSec != oldCfg.SQLConnections.ConnectionTimeoutSec ||
					newCfg.SQLConnections.RateLimitWindowSec != oldCfg.SQLConnections.RateLimitWindowSec ||
					newCfg.SQLConnections.IdleTTLSec != oldCfg.SQLConnections.IdleTTLSec)
			if sqlEnabledChanged || sqlPoolSettingsChanged {
				if s.SQLConnectionPool != nil {
					s.SQLConnectionPool.CloseAll()
					s.SQLConnectionPool = nil
				}

				if newCfg.SQLConnections.Enabled {
					if s.SQLConnectionsDB == nil {
						s.Logger.Warn("[Config UI] SQL connection pool enabled but metadata DB is unavailable")
					} else {
						pool := sqlconnections.NewConnectionPool(
							s.SQLConnectionsDB, s.Vault,
							newCfg.SQLConnections.MaxPoolSize,
							newCfg.SQLConnections.ConnectionTimeoutSec,
							s.Logger,
						)
						if newCfg.SQLConnections.RateLimitWindowSec > 0 {
							pool.SetRateLimit(newCfg.SQLConnections.RateLimitWindowSec)
						}
						if newCfg.SQLConnections.IdleTTLSec > 0 {
							pool.SetIdleTTL(time.Duration(newCfg.SQLConnections.IdleTTLSec) * time.Second)
						}
						s.SQLConnectionPool = pool
						s.Logger.Info("[Config UI] SQL connection pool created")
					}
				} else {
					s.Logger.Info("[Config UI] SQL connection pool closed")
				}
			}

			// Ansible sidecar lifecycle management
			if newCfg.Ansible.Enabled && newCfg.Ansible.Mode == "sidecar" {
				inventoryDir := ""
				if newCfg.Ansible.DefaultInventory != "" {
					inventoryDir = filepath.Dir(newCfg.Ansible.DefaultInventory)
				}
				sidecarCfg := tools.AnsibleSidecarConfig{
					ReadOnly:         newCfg.Ansible.ReadOnly,
					DefaultInventory: newCfg.Ansible.DefaultInventory,
					Token:            newCfg.Ansible.Token,
					Timeout:          newCfg.Ansible.Timeout,
					Image:            newCfg.Ansible.Image,
					ContainerName:    newCfg.Ansible.ContainerName,
					PlaybooksDir:     newCfg.Ansible.PlaybooksDir,
					InventoryDir:     inventoryDir,
					AutoBuild:        newCfg.Ansible.AutoBuild,
					DockerfileDir:    newCfg.Ansible.DockerfileDir,
				}
				if newCfg.Docker.Enabled && (!oldCfg.Ansible.Enabled || oldCfg.Ansible.Mode != "sidecar") {
					// Newly enabled — create/start container
					go tools.EnsureAnsibleSidecarRunning(newCfg.Docker.Host, sidecarCfg, s.Logger)
				} else if newCfg.Docker.Enabled && (newCfg.Ansible.Token != oldCfg.Ansible.Token || newCfg.Ansible.ReadOnly != oldCfg.Ansible.ReadOnly || newCfg.Ansible.DefaultInventory != oldCfg.Ansible.DefaultInventory) {
					// Token changed while already running — recreate container to apply new token
					go tools.ReapplyAnsibleToken(newCfg.Docker.Host, sidecarCfg, s.Logger)
				}
			}

			// Reconcile tsnet exposure live when the web exposure toggles change
			// while the node is already connected to the Tailscale network.
			tsExposeChanged := tsnetExposureConfigChanged(oldCfg, *newCfg)
			spaceAgentHTTPSChanged := oldCfg.SpaceAgent.Enabled != newCfg.SpaceAgent.Enabled ||
				oldCfg.SpaceAgent.HTTPSEnabled != newCfg.SpaceAgent.HTTPSEnabled ||
				oldCfg.SpaceAgent.HTTPSPort != newCfg.SpaceAgent.HTTPSPort ||
				oldCfg.SpaceAgent.Port != newCfg.SpaceAgent.Port ||
				oldCfg.SpaceAgent.Host != newCfg.SpaceAgent.Host
			if spaceAgentHTTPSChanged {
				go s.reconcileSpaceAgentHTTPSProxy()
			}
			if s.TsNetManager != nil && tsExposeChanged {
				tsStatus := s.TsNetManager.GetStatus()
				if tsStatus.Running {
					if s.tsNetHandler != nil {
						go func() {
							if err := s.TsNetManager.ReconfigureExposure(s.tsNetHandler); err != nil {
								s.Logger.Warn("[Config UI] tsnet exposure reconfigure failed", "error", err)
							} else {
								s.Logger.Info("[Config UI] tsnet exposure reconfigured")
							}
						}()
					} else if !tsnetHasAnyExposure(*newCfg) {
						go func() {
							if err := s.TsNetManager.DowngradeToNetworkOnly(); err != nil {
								s.Logger.Warn("[Config UI] tsnet downgrade to network-only failed", "error", err)
							} else {
								s.Logger.Info("[Config UI] tsnet downgraded to network-only mode")
							}
						}()
					}
				}
			}

			// Config revocation completed before publishing the new permission snapshot.
			cfEnabledChanged := oldCfg.CloudflareTunnel.Enabled != newCfg.CloudflareTunnel.Enabled
			cfExposeChanged := oldCfg.CloudflareTunnel.ExposeWebUI != newCfg.CloudflareTunnel.ExposeWebUI || oldCfg.CloudflareTunnel.ExposeHomepage != newCfg.CloudflareTunnel.ExposeHomepage
			if newCfg.CloudflareTunnel.Enabled && !newCfg.CloudflareTunnel.ReadOnly && cloudflareTunnelRuntimeAllowed(newCfg) {
				cfCfg := cloudflareTunnelRuntimeConfig(newCfg)
				if cfEnabledChanged && cloudflareTunnelAutoStartAllowed(newCfg) {
					result := tools.CloudflareTunnelStart(cfCfg, s.Vault, s.Registry, s.Logger)
					s.Logger.Info("[CloudflareTunnel] Hot-reload start", "result", result)
				} else if cfExposeChanged && tools.IsTunnelRunning() {
					result := tools.CloudflareTunnelRestart(cfCfg, s.Vault, s.Registry, s.Logger)
					s.Logger.Info("[CloudflareTunnel] Hot-reload restart", "result", result)
				}
			}

			loopbackPortChanged := DedicatedInternalLoopbackPort(&oldCfg) != DedicatedInternalLoopbackPort(newCfg)
			if loopbackPortChanged && s.loopbackHandler != nil {
				// Stop the old listener if it exists.
				if s.loopbackSrv != nil {
					s.loopbackSrv.Close()
					s.loopbackSrv = nil
				}
				newPort := DedicatedInternalLoopbackPort(newCfg)
				if newPort > 0 {
					bindAddr := fmt.Sprintf("127.0.0.1:%d", newPort)
					if ln, bindErr := net.Listen("tcp4", bindAddr); bindErr != nil {
						s.Logger.Warn("[Loopback] Hot-reload: could not bind internal listener",
							"addr", bindAddr, "error", bindErr)
					} else {
						s.Logger.Info("[Loopback] Hot-reload: internal HTTP listener started", "port", newPort)
						s.loopbackSrv = newInternalLoopbackServer(s.trackHTTP(s.loopbackHandler))
						go func() {
							if serveErr := s.loopbackSrv.Serve(ln); serveErr != nil && serveErr != http.ErrServerClosed {
								s.Logger.Warn("[Loopback] Hot-reload: internal listener stopped", "error", serveErr)
							}
						}()
					}
				} else if newPort == 0 {
					s.Logger.Info("[Loopback] Hot-reload: internal listener disabled")
				}
			}

			s.Logger.Info("[Config UI] Configuration hot-reloaded successfully")
		}
		s.CfgMu.Unlock()
		var guiGateErr error
		if loadErr == nil && newCfg != nil {
			if manager := virtualWorkspaceManager(s); manager != nil {
				gateCtx, gateCancel := context.WithTimeout(context.Background(), 45*time.Second)
				guiGateErr = manager.ApplyGUIConfig(gateCtx, virtualcomputers.FromAuraConfig(&oldCfg), virtualcomputers.FromAuraConfig(newCfg))
				gateCancel()
			}
		}
		// Vault-POST side effects, only now that the save went through.
		if effectErr := s.applyConfigSecretSideEffects(secretEffects, loadErr == nil); effectErr != nil {
			s.Logger.Error("[Config] Credential refresh failed", "error", effectErr)
		}
		if loadErr == nil && newCfg != nil && !reflect.DeepEqual(oldCfg.SpeechLab, newCfg.SpeechLab) {
			clearWebhostsCache()
		}
		if loadErr == nil && go2RTCChanged && newCfg != nil && s.Go2RTC != nil {
			go func() {
				ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
				defer cancel()
				if err := applyGo2RTCRuntimeTransition(ctx, s, &oldCfg, newCfg, go2RTCRecreate, false); err != nil {
					s.Logger.Warn("[go2rtc] Failed to apply configuration change", "error", err)
				}
			}()
		}
		if loadErr == nil && newCfg != nil && s.MeshCore != nil && !reflect.DeepEqual(oldCfg.MeshCore, newCfg.MeshCore) {
			if err := s.MeshCore.Configure(newCfg.MeshCore, newCfg.Runtime.IsDocker); err != nil {
				s.Logger.Error("MeshCore configuration failed", "code", "meshcore_config_failed")
			}
		}
		if loadErr == nil && bluetoothChanged && newCfg != nil && s.Bluetooth != nil {
			s.Bluetooth.Configure(config.BluetoothRuntimeOptions(newCfg))
			probeCtx, cancelProbe := context.WithTimeout(r.Context(), 5*time.Second)
			bluetoothStatus := s.Bluetooth.Reprobe(probeCtx)
			cancelProbe()
			s.CfgMu.Lock()
			updatedCfg := *newCfg
			updatedCfg.Runtime.Bluetooth = bluetoothStatus
			newCfg = &updatedCfg
			s.replaceConfigSnapshot(newCfg)
			s.CfgMu.Unlock()
			s.Logger.Info("[Config UI] Bluetooth runtime hot-reloaded",
				"usable", bluetoothStatus.Usable,
				"audio_usable", bluetoothStatus.Audio.Usable,
				"audio_backend", bluetoothStatus.Audio.Backend)
		}
		if loadErr == nil && networkSharesChanged && newCfg != nil && s.NetworkShares != nil {
			sudoPassword := ""
			if s.Vault != nil && newCfg.Agent.SudoEnabled {
				sudoPassword, _ = s.Vault.ReadSecret("sudo_password")
			}
			s.NetworkShares.Configure(config.NetworkSharesOptions(newCfg, sudoPassword))
			probeCtx, cancelProbe := context.WithTimeout(r.Context(), 5*time.Second)
			networkSharesStatus := s.NetworkShares.Reprobe(probeCtx)
			cancelProbe()
			s.CfgMu.Lock()
			updatedCfg := *newCfg
			updatedCfg.Runtime.NetworkShares = networkSharesStatus
			newCfg = &updatedCfg
			s.replaceConfigSnapshot(newCfg)
			s.CfgMu.Unlock()
			s.Logger.Info("[Config UI] Network shares runtime hot-reloaded",
				"usable", networkSharesStatus.Usable,
				"smb_writable", networkSharesStatus.SMB.Writable,
				"nfs_writable", networkSharesStatus.NFS.Writable)
		}
		if loadErr == nil && newCfg != nil && s.RemoteHub != nil {
			s.RemoteHub.SetEnabled(newCfg.RemoteControl.Enabled)
			if newCfg.RemoteControl.Enabled {
				s.RemoteHub.StartHeartbeatMonitor(30*time.Second, 90*time.Second)
			}
		}
		if loadErr == nil && discordChanged && newCfg != nil && !newCfg.EggMode.Enabled {
			discord.StopBot(s.Logger)
			discord.StartBot(newCfg, s.Logger, s.LLMClient, s.ShortTermMem, s.LongTermMem, s.Vault, s.Registry, s.CronManager, s.HistoryManager, s.KG, s.InventoryDB, s.MissionManagerV2, s.RemoteHub, s.Guardian, s.budgetTrackerSnapshot, s.WebhookManager, s.chatRuntimeSnapshot, taskDecisionService{s})
			s.Logger.Info("[Config UI] Discord bot hot-reloaded", "enabled", newCfg.Discord.Enabled)
		}
		if loadErr == nil && uptimeKumaChanged {
			s.restartUptimeKumaPoller()
		}
		if loadErr == nil && fritzBoxChanged {
			s.configureFritzPoller()
		}
		if loadErr == nil && homeAssistantChanged {
			s.configureHomeAssistantPoller()
		}
		if loadErr == nil && rocketChatChanged {
			s.configureRocketChatBot()
		}
		if loadErr == nil && telegramChanged {
			s.configureTelegramBot()
		}
		if loadErr == nil && whatsAppChanged {
			s.configureWhatsAppBot()
		}
		if restartFileIndexerAfterUnlock && newCfg != nil {
			s.restartFileIndexer(newCfg)
			if fileIndexerEnabledAfterReload {
				s.Logger.Info("[Config UI] File indexer restarted")
			} else {
				s.Logger.Info("[Config UI] File indexer stopped")
			}
		}
		if loadErr == nil && restartAgentMailAfterUnlock && newCfg != nil {
			s.configureAgentMailRelay(newCfg)
			s.Logger.Info("[Config UI] AgentMail relay hot-reloaded", "enabled", newCfg.AgentMail.Enabled, "relay", newCfg.AgentMail.RelayToAgent)
		}
		if loadErr == nil && syncMCPAfterUnlock && newCfg != nil {
			syncExternalMCPRuntime(newCfg, s.Vault, s.Logger, mcpGeneration)
			s.syncStoreMCPs()
		}
		if loadErr == nil && newCfg != nil {
			optimizer.SetEnabled(newCfg.Agent.OptimizerEnabled)
		}
		if loadErr == nil && newCfg != nil && s.InventoryDB != nil {
			created, updated, syncErr := services.SyncThreeDPrinterDevices(s.InventoryDB, newCfg.ThreeDPrinters)
			if syncErr != nil {
				s.Logger.Warn("[Config UI] Failed to sync 3D printers into device registry", "error", syncErr)
			} else if created > 0 || updated > 0 {
				s.Logger.Info("[Config UI] Synced 3D printers into device registry", "created", created, "updated", updated)
			}
		}
		if loadErr == nil && newCfg != nil {
			cleanupRemovedKlipperPrinterSecrets(oldCfg.ThreeDPrinters.Klipper.Printers, newCfg.ThreeDPrinters.Klipper.Printers, s.Vault, s.Logger)
			cleanupRemovedGo2RTCStreamSecrets(oldCfg.Go2RTC.Streams, newCfg.Go2RTC.Streams, s.Vault, s.Logger)
			virtualComputersAutoSetupAfterConfigChange(s, oldCfg, *newCfg)
		}
		if loadErr == nil && embeddingsChanged && newCfg != nil {
			if err := WriteEmbeddingsResetMarker(newCfg, s.Logger, "config_ui_embedding_change"); err != nil {
				s.Logger.Error("[Config UI] Failed to schedule embeddings reset", "error", err)
				jsonError(w, "Embeddings reset could not be scheduled", http.StatusInternalServerError)
				return
			}
		}

		if guiGateErr != nil {
			jsonError(w, "Configuration saved; workspace input cancellation is not yet confirmed", http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if newCfg != nil && oldCfg.Server.HTTPS.Enabled && !newCfg.Server.HTTPS.Enabled && r.TLS != nil {
			w.Header().Set("Strict-Transport-Security", "max-age=0")
		}
		if needsRestart {
			reasonIDs, reasonLabels, msg := configRestartAnswer(restartReasons)
			response := map[string]interface{}{
				"status":             "saved",
				"message":            msg,
				"needs_restart":      true,
				"restart_url":        configRestartURL(r, &oldCfg, newCfg),
				"restart_from":       configRequestOrigin(r),
				"restart_reason":     reasonLabels,
				"restart_reasons":    reasonIDs,
				"embeddings_changed": embeddingsChanged,
			}
			if started := serverStartedAtMillis(s); started > 0 {
				response["server_started_at"] = started
			}
			json.NewEncoder(w).Encode(response)
		} else {
			json.NewEncoder(w).Encode(map[string]interface{}{
				"status":             "saved",
				"message":            "Configuration saved and applied.",
				"needs_restart":      false,
				"embeddings_changed": embeddingsChanged,
			})
		}
	}
}

func go2RTCRequiresRecreate(oldCfg, newCfg config.Go2RTCConfig) bool {
	// Person detection raises the sidecar's CPU and memory limits; a running
	// container only gets new limits when it is recreated. A sidecar that is
	// being enabled starts fresh and gets them from its fingerprint.
	if oldCfg.Enabled && newCfg.Enabled && !tools.Go2RTCResourcesFor(oldCfg).SameLimits(tools.Go2RTCResourcesFor(newCfg)) {
		return true
	}
	if oldCfg.Image != newCfg.Image ||
		oldCfg.ContainerName != newCfg.ContainerName ||
		oldCfg.URL != newCfg.URL ||
		oldCfg.APIHostPort != newCfg.APIHostPort ||
		!reflect.DeepEqual(oldCfg.WebRTC, newCfg.WebRTC) || !reflect.DeepEqual(oldCfg.Hardware, newCfg.Hardware) {
		return true
	}

	return false
}

func go2RTCRuntimeTransition(oldCfg, newCfg config.Config) (changed, recreate bool) {
	dockerTargetChanged := strings.TrimSpace(oldCfg.Docker.Host) != strings.TrimSpace(newCfg.Docker.Host) ||
		oldCfg.Runtime.IsDocker != newCfg.Runtime.IsDocker
	changed = !reflect.DeepEqual(oldCfg.Go2RTC, newCfg.Go2RTC) || dockerTargetChanged
	recreate = go2RTCRequiresRecreate(oldCfg.Go2RTC, newCfg.Go2RTC) || dockerTargetChanged
	return changed, recreate
}

func validateLocalGraniteEmbeddingMode(cfg *config.Config) error {
	if cfg == nil || !strings.EqualFold(strings.TrimSpace(cfg.Embeddings.Provider), "local-granite") {
		return nil
	}
	if strings.EqualFold(strings.TrimSpace(cfg.Embeddings.Local.Backend), "directml") {
		return fmt.Errorf("DirectML is no longer supported for local Granite embeddings. Select auto, CUDA, Vulkan, or CPU")
	}
	if cfg.Embeddings.Multimodal {
		return fmt.Errorf("Local Granite embeddings are text-only. Disable multimodal embeddings or select another provider")
	}
	return nil
}

func normalizeAIGatewayYAMLSection(rawCfg map[string]interface{}) {
	section, ok := rawCfg["ai_gateway"].(map[string]interface{})
	if !ok {
		return
	}
	data, err := yaml.Marshal(map[string]interface{}{"ai_gateway": section})
	if err != nil {
		return
	}
	var cfg config.Config
	if err := yaml.Unmarshal(data, &cfg); err != nil {
		return
	}
	config.NormalizeAIGatewayConfig(&cfg)

	setString := func(key, value, defaultValue string) {
		if _, exists := section[key]; exists || value != defaultValue {
			section[key] = value
		}
	}
	setInt := func(key string, value int) {
		if _, exists := section[key]; exists || value != 0 {
			section[key] = value
		}
	}

	setString("mode", cfg.AIGateway.Mode, "auto")
	setString("huggingface_provider_slug", cfg.AIGateway.HuggingFaceProviderSlug, "")
	setString("log_mode", cfg.AIGateway.LogMode, "metadata_only")
	setString("backoff", cfg.AIGateway.Backoff, "")
	setInt("request_timeout_ms", cfg.AIGateway.RequestTimeoutMS)
	setInt("max_attempts", cfg.AIGateway.MaxAttempts)
	setInt("retry_delay_ms", cfg.AIGateway.RetryDelayMS)
	if _, exists := section["metadata"]; exists || len(cfg.AIGateway.Metadata) > 0 {
		metadata := make(map[string]interface{}, len(cfg.AIGateway.Metadata))
		for key, value := range cfg.AIGateway.Metadata {
			metadata[key] = value
		}
		section["metadata"] = metadata
	}
}

func tsnetExposureConfigChanged(oldCfg, newCfg config.Config) bool {
	return oldCfg.Tailscale.TsNet.ServeHTTP != newCfg.Tailscale.TsNet.ServeHTTP ||
		oldCfg.Tailscale.TsNet.ExposeHomepage != newCfg.Tailscale.TsNet.ExposeHomepage ||
		oldCfg.Tailscale.TsNet.ExposeManifest != newCfg.Tailscale.TsNet.ExposeManifest ||
		oldCfg.Tailscale.TsNet.ManifestHostname != newCfg.Tailscale.TsNet.ManifestHostname ||
		oldCfg.Tailscale.TsNet.ManifestPort != newCfg.Tailscale.TsNet.ManifestPort ||
		oldCfg.Tailscale.TsNet.ExposeSpaceAgent != newCfg.Tailscale.TsNet.ExposeSpaceAgent ||
		oldCfg.Tailscale.TsNet.SpaceAgentHostname != newCfg.Tailscale.TsNet.SpaceAgentHostname ||
		oldCfg.Tailscale.TsNet.Funnel != newCfg.Tailscale.TsNet.Funnel ||
		oldCfg.Homepage.WebServerEnabled != newCfg.Homepage.WebServerEnabled ||
		oldCfg.Homepage.WebServerPort != newCfg.Homepage.WebServerPort ||
		oldCfg.Manifest.Enabled != newCfg.Manifest.Enabled ||
		oldCfg.Manifest.Port != newCfg.Manifest.Port ||
		oldCfg.Manifest.HostPort != newCfg.Manifest.HostPort ||
		oldCfg.Runtime.IsDocker != newCfg.Runtime.IsDocker ||
		oldCfg.SpaceAgent.Enabled != newCfg.SpaceAgent.Enabled ||
		oldCfg.SpaceAgent.HTTPSEnabled != newCfg.SpaceAgent.HTTPSEnabled ||
		oldCfg.SpaceAgent.HTTPSPort != newCfg.SpaceAgent.HTTPSPort ||
		oldCfg.SpaceAgent.Port != newCfg.SpaceAgent.Port
}

func tsnetHasAnyExposure(cfg config.Config) bool {
	return cfg.Tailscale.TsNet.ServeHTTP ||
		cfg.Tailscale.TsNet.ExposeHomepage ||
		cfg.Tailscale.TsNet.ExposeManifest ||
		cfg.Tailscale.TsNet.ExposeSpaceAgent
}

func manifestSidecarAuthConfigChanged(oldCfg, newCfg config.Config) bool {
	return oldCfg.Tailscale.TsNet.Enabled != newCfg.Tailscale.TsNet.Enabled ||
		oldCfg.Tailscale.TsNet.ExposeManifest != newCfg.Tailscale.TsNet.ExposeManifest
}

func validateManagedDockerBackends(cfg config.Config, rt config.Runtime) error {
	cfg.Runtime = rt
	if strings.TrimSpace(cfg.Docker.Host) == "" {
		cfg.Docker.Host = strings.TrimSpace(os.Getenv("DOCKER_HOST"))
	}
	needsManagedDocker := cfg.Embeddings.LocalOllama.Enabled || cfg.Ollama.ManagedInstance.Enabled || cfg.Go2RTC.Enabled
	if !needsManagedDocker {
		return nil
	}
	if !cfg.Docker.Enabled {
		return fmt.Errorf("Docker integration is disabled. Enable Docker before using managed Ollama or go2rtc containers")
	}
	if cfg.Docker.ReadOnly {
		return fmt.Errorf("Docker read-only mode cannot create or reconcile managed Ollama or go2rtc containers")
	}
	if err := tools.ValidateManagedOllamaInputs(&cfg); err != nil {
		return err
	}
	if strings.TrimSpace(cfg.Docker.Host) != "" {
		return nil
	}
	if rt.IsDocker && !rt.DockerSocketOK {
		return fmt.Errorf("Docker endpoint not reachable. Start the docker-proxy, mount /var/run/docker.sock, or configure docker.host before using managed Ollama or go2rtc containers")
	}
	return nil
}

func validateGo2RTCSettings(cfg config.Go2RTCConfig, rt config.Runtime, vault *security.Vault) error {
	if err := config.ValidateGo2RTCMedia(cfg); err != nil {
		return err
	}
	for _, stream := range cfg.Streams {
		for _, role := range []string{"sub", "snapshot"} {
			value := config.Go2RTCRoleSource(stream, role)
			if vault != nil {
				if secret, err := vault.ReadSecret(config.Go2RTCSourceKey(stream.ID, role)); err == nil {
					value = secret
				}
			}
			if value != "" {
				if err := tools.ValidateGo2RTCSource(value); err != nil {
					return fmt.Errorf("invalid camera %s source", role)
				}
			}
			required := (role == "sub" && (stream.PreviewSource == "sub" || stream.DetectionSource == "sub")) || (role == "snapshot" && stream.SnapshotMode == "camera")
			if required && value == "" {
				return fmt.Errorf("camera %q requires its %s source", stream.ID, role)
			}
		}
	}

	// Detection settings are validated even while go2rtc is off: config.Load
	// rejects invalid ones unconditionally.
	if err := validateGo2RTCDetectionSettings(cfg); err != nil {
		return err
	}
	if !cfg.Enabled {
		return nil
	}
	if cfg.APIHostPort < 1 || cfg.APIHostPort > 65535 {
		return fmt.Errorf("go2rtc API host port is invalid")
	}
	internalURL := config.ResolveGo2RTCInternalURL(cfg.URL, rt.IsDocker)
	if err := tools.ValidateGo2RTCInternalURL(internalURL, cfg.APIHostPort, rt.IsDocker); err != nil {
		return err
	}
	if cfg.WebRTC.Enabled {
		ip := net.ParseIP(strings.TrimSpace(cfg.WebRTC.BindAddress))
		if ip == nil || ip.IsUnspecified() || ip.IsLoopback() || ip.IsMulticast() || !ip.IsPrivate() {
			return fmt.Errorf("go2rtc WebRTC requires a concrete private LAN bind/candidate IP")
		}
		if cfg.WebRTC.Port < 1 || cfg.WebRTC.Port > 65535 {
			return fmt.Errorf("go2rtc WebRTC port is invalid")
		}
	}
	seen := make(map[string]struct{}, len(cfg.Streams))
	for _, stream := range cfg.Streams {
		key := config.Go2RTCStreamSourceVaultKey(stream.ID)
		if err := tools.ValidateGo2RTCStreamID(stream.ID); err != nil {
			return fmt.Errorf("go2rtc %w", err)
		}
		if _, duplicate := seen[key]; duplicate {
			return fmt.Errorf("go2rtc stream id %q is duplicated", stream.ID)
		}
		seen[key] = struct{}{}
		if !stream.Enabled {
			continue
		}
		if vault == nil {
			return fmt.Errorf("enabled go2rtc stream %q requires the secrets vault", stream.ID)
		}
		source, readErr := vault.ReadSecret(key)
		if readErr != nil || strings.TrimSpace(source) == "" {
			return fmt.Errorf("enabled go2rtc stream %q requires a saved source", stream.ID)
		}
		if err := tools.ValidateGo2RTCSource(source); err != nil {
			return fmt.Errorf("invalid source for go2rtc stream %q: %w", stream.ID, err)
		}
	}
	return nil
}

func managedDockerConfigFromRaw(rawCfg map[string]interface{}) config.Config {
	var cfg config.Config
	if dockerSection := rawMap(rawCfg, "docker"); dockerSection != nil {
		cfg.Docker.Enabled = rawBool(dockerSection, "enabled")
		cfg.Docker.ReadOnly = rawBool(dockerSection, "readonly")
		cfg.Docker.Host = rawString(dockerSection, "host")
	}
	if strings.TrimSpace(cfg.Docker.Host) == "" {
		cfg.Docker.Host = strings.TrimSpace(os.Getenv("DOCKER_HOST"))
	}
	if embeddingsSection := rawMap(rawCfg, "embeddings"); embeddingsSection != nil {
		if localOllama := rawMap(embeddingsSection, "local_ollama"); localOllama != nil {
			cfg.Embeddings.LocalOllama.Enabled = rawBool(localOllama, "enabled")
		}
	}
	if ollamaSection := rawMap(rawCfg, "ollama"); ollamaSection != nil {
		if managedInstance := rawMap(ollamaSection, "managed_instance"); managedInstance != nil {
			cfg.Ollama.ManagedInstance.Enabled = rawBool(managedInstance, "enabled")
		}
	}
	if go2RTCSection := rawMap(rawCfg, "go2rtc"); go2RTCSection != nil {
		cfg.Go2RTC.Enabled = rawBool(go2RTCSection, "enabled")
	}
	return cfg
}

func rawMap(parent map[string]interface{}, key string) map[string]interface{} {
	value, ok := parent[key]
	if !ok {
		return nil
	}
	if m, ok := value.(map[string]interface{}); ok {
		return m
	}
	return nil
}

// fillPersonaBoosterView shows the effective booster values for keys the raw
// YAML does not contain yet. The UI renders the raw file, and the booster is
// on by default, so an older file must not display it as off.
func fillPersonaBoosterView(rawCfg map[string]interface{}, booster config.PersonaBoosterConfig) {
	personality := rawMap(rawCfg, "personality")
	if personality == nil {
		return
	}
	view := rawMap(personality, "persona_booster")
	if view == nil {
		view = map[string]interface{}{}
		personality["persona_booster"] = view
	}
	for key, value := range map[string]interface{}{
		"enabled":          booster.Enabled,
		"intensity":        booster.Intensity,
		"spontaneous":      booster.Spontaneous,
		"cooldown_minutes": booster.CooldownMinutes,
	} {
		if _, ok := view[key]; !ok {
			view[key] = value
		}
	}
}

func rawBool(parent map[string]interface{}, key string) bool {
	value, ok := parent[key]
	if !ok {
		return false
	}
	switch v := value.(type) {
	case bool:
		return v
	case string:
		return strings.EqualFold(strings.TrimSpace(v), "true")
	default:
		return false
	}
}

func rawString(parent map[string]interface{}, key string) string {
	value, ok := parent[key]
	if !ok {
		return ""
	}
	return strings.TrimSpace(fmt.Sprint(value))
}

func llmHotReloadChanged(oldCfg config.Config, newCfg config.Config) bool {
	if !reflect.DeepEqual(oldCfg.AIGateway, newCfg.AIGateway) ||
		!reflect.DeepEqual(oldCfg.LLM.AnthropicThinking, newCfg.LLM.AnthropicThinking) {
		return true
	}
	type providerCapabilityFingerprint struct {
		ID                string
		Model             string
		ContextWindow     int
		MaxOutputTokens   int
		Auto              bool
		ToolCalling       bool
		StructuredOutputs bool
		Multimodal        bool
		DetectedModel     string
		Source            string
	}
	type llmFingerprint struct {
		Provider                     string
		LegacyURL                    string
		LegacyAPIKey                 string
		LegacyModel                  string
		HelperEnabled                bool
		HelperProvider               string
		HelperModel                  string
		UseNativeFunctions           bool
		Temperature                  float64
		StructuredOutputs            bool
		Multimodal                   bool
		MultimodalProviderTypesExtra []string
		ProviderCapabilities         []providerCapabilityFingerprint
	}
	providerCaps := func(cfg config.Config) []providerCapabilityFingerprint {
		out := make([]providerCapabilityFingerprint, 0, len(cfg.Providers))
		for _, p := range cfg.Providers {
			out = append(out, providerCapabilityFingerprint{
				ID:                p.ID,
				Model:             p.Model,
				ContextWindow:     p.ContextWindow,
				MaxOutputTokens:   p.MaxOutputTokens,
				Auto:              p.Capabilities.AutoEnabled(),
				ToolCalling:       p.Capabilities.ToolCalling,
				StructuredOutputs: p.Capabilities.StructuredOutputs,
				Multimodal:        p.Capabilities.Multimodal,
				DetectedModel:     p.Capabilities.DetectedModel,
				Source:            p.Capabilities.Source,
			})
		}
		return out
	}
	oldFP := llmFingerprint{
		Provider:                     oldCfg.LLM.Provider,
		LegacyURL:                    oldCfg.LLM.LegacyURL,
		LegacyAPIKey:                 oldCfg.LLM.LegacyAPIKey,
		LegacyModel:                  oldCfg.LLM.LegacyModel,
		HelperEnabled:                oldCfg.LLM.HelperEnabled,
		HelperProvider:               oldCfg.LLM.HelperProvider,
		HelperModel:                  oldCfg.LLM.HelperModel,
		UseNativeFunctions:           oldCfg.LLM.UseNativeFunctions,
		Temperature:                  oldCfg.LLM.Temperature,
		StructuredOutputs:            oldCfg.LLM.StructuredOutputs,
		Multimodal:                   oldCfg.LLM.Multimodal,
		MultimodalProviderTypesExtra: oldCfg.LLM.MultimodalProviderTypesExtra,
		ProviderCapabilities:         providerCaps(oldCfg),
	}
	newFP := llmFingerprint{
		Provider:                     newCfg.LLM.Provider,
		LegacyURL:                    newCfg.LLM.LegacyURL,
		LegacyAPIKey:                 newCfg.LLM.LegacyAPIKey,
		LegacyModel:                  newCfg.LLM.LegacyModel,
		HelperEnabled:                newCfg.LLM.HelperEnabled,
		HelperProvider:               newCfg.LLM.HelperProvider,
		HelperModel:                  newCfg.LLM.HelperModel,
		UseNativeFunctions:           newCfg.LLM.UseNativeFunctions,
		Temperature:                  newCfg.LLM.Temperature,
		StructuredOutputs:            newCfg.LLM.StructuredOutputs,
		Multimodal:                   newCfg.LLM.Multimodal,
		MultimodalProviderTypesExtra: newCfg.LLM.MultimodalProviderTypesExtra,
		ProviderCapabilities:         providerCaps(newCfg),
	}
	return !reflect.DeepEqual(oldFP, newFP)
}

// sensitiveKeys are YAML keys whose values should be masked in the API response.
var sensitiveKeys = map[string]bool{
	"v2_api_key":             true,
	"personality_v2_api_key": true,
	"api_key":                true,
	"bot_token":              true,
	"password":               true,
	"app_password":           true,
	"access_token":           true,
	"token":                  true,
	"user_key":               true,
	"app_token":              true,
	"login_token":            true, // MeshCentral token
	"access_key":             true, // S3 access key ID
	"secret_key":             true, // S3 secret access key
	"secret":                 true, // Proxmox token secret and similar vault-backed secrets
	"master_key":             true, // vault AES-256 key — never expose
	"password_hash":          true, // auth: bcrypt hash — never expose
	"session_secret":         true, // auth: HMAC signing key — never expose
	"totp_secret":            true, // auth: TOTP base32 secret — never expose
	"shared_key":             true, // egg mode shared AES key — never expose
}

// maskSensitiveFields recursively masks sensitive string values in a config map.
func maskSensitiveFields(m map[string]interface{}) {
	for key, val := range m {
		switch v := val.(type) {
		case map[string]interface{}:
			maskSensitiveFields(v)
		case []interface{}:
			for _, item := range v {
				if child, ok := item.(map[string]interface{}); ok {
					maskSensitiveFields(child)
				}
			}
		case string:
			if sensitiveKeys[key] && v != "" {
				m[key] = "••••••••"
			}
		}
	}
}

func klipperPrinterPatchItems(patch map[string]interface{}) []interface{} {
	threeD, ok := patch["three_d_printers"].(map[string]interface{})
	if !ok {
		return nil
	}
	klipper, ok := threeD["klipper"].(map[string]interface{})
	if !ok {
		return nil
	}
	rawPrinters, ok := klipper["printers"]
	if !ok {
		return nil
	}
	switch printers := rawPrinters.(type) {
	case []interface{}:
		return printers
	case map[string]interface{}:
		if converted, ok := numericKeyedMapToSlice(printers); ok {
			klipper["printers"] = converted
			return converted
		}
	}
	return nil
}

func copyMaskedKlipperPrinterSecretsForRenamedIDs(patch map[string]interface{}, current *config.Config, vault *security.Vault, logger *slog.Logger) {
	if current == nil || vault == nil {
		return
	}
	items := klipperPrinterPatchItems(patch)
	if len(items) == 0 {
		return
	}
	// A printer counts as renamed only when its index holds an id no saved
	// printer uses and its old id left the list. Removing a printer moves the
	// later ones up an index; their stored keys must stay their own.
	savedKeys := make(map[string]bool, len(current.ThreeDPrinters.Klipper.Printers))
	for _, printer := range current.ThreeDPrinters.Klipper.Printers {
		savedKeys[config.ThreeDPrinterKlipperAPIKeyVaultKey(printer.ID)] = true
	}
	patchKeys := make(map[string]bool, len(items))
	for _, item := range items {
		if printer, ok := item.(map[string]interface{}); ok {
			id, _ := printer["id"].(string)
			patchKeys[config.ThreeDPrinterKlipperAPIKeyVaultKey(id)] = true
		}
	}
	for i, item := range items {
		printer, ok := item.(map[string]interface{})
		if !ok || i >= len(current.ThreeDPrinters.Klipper.Printers) {
			continue
		}
		rawValue, hasAPIKey := printer["api_key"].(string)
		if !hasAPIKey || (rawValue != "" && rawValue != "••••••••") {
			continue
		}
		rawID, ok := printer["id"].(string)
		if !ok {
			continue
		}
		newID := strings.TrimSpace(rawID)
		if newID == "" {
			continue
		}
		oldPrinter := current.ThreeDPrinters.Klipper.Printers[i]
		if strings.EqualFold(strings.TrimSpace(oldPrinter.ID), newID) || strings.TrimSpace(oldPrinter.APIKey) == "" {
			continue
		}
		newKey := config.ThreeDPrinterKlipperAPIKeyVaultKey(newID)
		if newKey == "" || savedKeys[newKey] || patchKeys[config.ThreeDPrinterKlipperAPIKeyVaultKey(oldPrinter.ID)] {
			continue
		}
		if err := vault.WriteSecret(newKey, oldPrinter.APIKey); err != nil {
			if logger != nil {
				logger.Warn("[Config] Failed to carry Klipper API key to renamed printer", "printer_id", newID, "error", err)
			}
			continue
		}
		if logger != nil {
			logger.Info("[Config] Carried Klipper API key to renamed printer", "printer_id", newID)
		}
	}
}

func cleanupRemovedKlipperPrinterSecrets(oldPrinters, newPrinters []config.KlipperPrinterConfig, vault *security.Vault, logger *slog.Logger) {
	if vault == nil {
		return
	}
	active := make(map[string]bool, len(newPrinters))
	for _, printer := range newPrinters {
		key := config.ThreeDPrinterKlipperAPIKeyVaultKey(printer.ID)
		if key != "" {
			active[key] = true
		}
	}
	for _, printer := range oldPrinters {
		key := config.ThreeDPrinterKlipperAPIKeyVaultKey(printer.ID)
		if key == "" || active[key] {
			continue
		}
		if err := vault.DeleteSecret(key); err != nil {
			if logger != nil {
				logger.Warn("[Config] Failed to delete removed Klipper printer API key", "key", key, "error", err)
			}
			continue
		}
		if logger != nil {
			logger.Info("[Config] Deleted removed Klipper printer API key", "key", key)
		}
	}
}

// deepMerge recursively merges src into dst. Masked values ("••••••••") and empty
// strings for sensitive fields are skipped to avoid overwriting real secrets.
// path tracks the dotted YAML path for context-aware decisions.
func deepMerge(dst, src map[string]interface{}, path string) {
	for key, srcVal := range src {
		fullPath := key
		if path != "" {
			fullPath = path + "." + key
		}
		switch sv := srcVal.(type) {
		case map[string]interface{}:
			// Metadata is a complete validated map: merging would resurrect removed tags.
			if fullPath == "ai_gateway.metadata" {
				dst[key] = sv
				continue
			}
			if _, dstIsSlice := dst[key].([]interface{}); dstIsSlice || isConfigArrayPath(fullPath) {
				if converted, ok := numericKeyedMapToSlice(sv); ok {
					mergeConfigArrayValue(dst, key, fullPath, converted)
					continue
				}
			}
			// Recurse into nested maps
			if dstMap, ok := dst[key].(map[string]interface{}); ok {
				deepMerge(dstMap, sv, fullPath)
			} else {
				newMap := make(map[string]interface{}, len(sv))
				deepMerge(newMap, sv, fullPath)
				dst[key] = newMap
			}
		case []interface{}:
			mergeConfigArrayValue(dst, key, fullPath, sv)
		case string:
			// Always skip sensitive fields — extractSecretsToVault already handled them
			// (moved to vault or stripped). Never allow credentials into config.yaml.
			if sensitiveKeys[key] {
				continue
			}
			// Skip JavaScript-stringified values like "[object Object]"
			if strings.HasPrefix(sv, "[object") {
				continue
			}
			// If the existing value is a slice, never overwrite it with a plain string.
			// This happens e.g. when an empty textarea is saved without data-type="array-lines":
			// the JS sends "" but the YAML field is []string.
			if _, dstIsSlice := dst[key].([]interface{}); dstIsSlice {
				if sv == "" {
					// keep existing empty slice, don't corrupt it to a string
					continue
				}
				// non-empty string for a slice field: ignore silently
				continue
			}
			dst[key] = srcVal
		default:
			// JSON numbers decode as float64 in Go. If the value is an exact integer,
			// store it as int so yaml.Marshal writes it as an integer (e.g. 123456789)
			// rather than scientific notation (1.23456789e+08). The latter cannot be
			// unmarshaled back into int64 config fields, causing them to reset to 0.
			if f, ok := srcVal.(float64); ok && !math.IsInf(f, 0) && !math.IsNaN(f) && math.Trunc(f) == f {
				dst[key] = int(f)
			} else {
				dst[key] = srcVal
			}
		}
	}
}

func mergeConfigArrayValue(dst map[string]interface{}, key, fullPath string, sv []interface{}) {
	// JSON arrays: only accept if all elements are valid (not JS stringified objects)
	valid := true
	for _, elem := range sv {
		if s, ok := elem.(string); ok && strings.HasPrefix(s, "[object") {
			valid = false
			break
		}
	}
	if !valid {
		return
	}
	// Special handling for providers: merge by ID to preserve existing providers
	if fullPath == "providers" {
		mergeProvidersByID(dst, sv)
		return
	}
	// Special handling for budget.models: ensure all items are proper objects
	if fullPath == "budget.models" {
		// Protect against clearing non-empty models array with empty incoming
		if len(sv) == 0 {
			if existing, ok := dst[key].([]interface{}); ok && len(existing) > 0 {
				return // keep existing non-empty array
			}
		}
		cleanModels := make([]interface{}, 0, len(sv))
		for _, elem := range sv {
			if obj, ok := elem.(map[string]interface{}); ok {
				// Ensure required fields exist
				if _, hasName := obj["name"]; hasName {
					cleanModels = append(cleanModels, obj)
				}
			}
		}
		// Always set the models array (even if empty) to avoid corruption
		dst[key] = cleanModels
		return
	}
	// For regular arrays, an explicit JSON [] means the user cleared the list in
	// the config UI. Keep path-specific protections above for structured arrays
	// where an empty UI payload can be accidental.
	dst[key] = sv
}

func numericKeyedMapToSlice(m map[string]interface{}) ([]interface{}, bool) {
	if len(m) == 0 {
		return nil, false
	}
	values := make(map[int]interface{}, len(m))
	maxIdx := -1
	for key, val := range m {
		idx, err := strconv.Atoi(key)
		if err != nil || idx < 0 {
			return nil, false
		}
		values[idx] = val
		if idx > maxIdx {
			maxIdx = idx
		}
	}
	if maxIdx+1 != len(values) {
		return nil, false
	}
	out := make([]interface{}, maxIdx+1)
	for i := 0; i <= maxIdx; i++ {
		val, ok := values[i]
		if !ok {
			return nil, false
		}
		out[i] = val
	}
	return out, true
}

func isConfigArrayPath(path string) bool {
	switch path {
	case "three_d_printers.elegoo_centauri_carbon.printers",
		"three_d_printers.klipper.printers":
		return true
	default:
		return false
	}
}

// mergeProvidersByID merges an incoming providers array into the existing config
// by provider ID, preserving providers not present in the incoming list.
func mergeProvidersByID(dst map[string]interface{}, incoming []interface{}) {
	existing, _ := dst["providers"].([]interface{})

	// Build map of existing providers by ID
	byID := make(map[string]map[string]interface{})
	order := make([]string, 0)
	seen := make(map[string]bool)
	for _, item := range existing {
		if p, ok := item.(map[string]interface{}); ok {
			if id, _ := p["id"].(string); id != "" && !seen[id] {
				byID[id] = p
				order = append(order, id)
				seen[id] = true
			}
		}
	}

	// Update existing or insert new providers
	for _, item := range incoming {
		if p, ok := item.(map[string]interface{}); ok {
			id, _ := p["id"].(string)
			if id == "" {
				continue
			}
			if existing, exists := byID[id]; exists {
				// Merge fields into existing provider entry
				for k, v := range p {
					existing[k] = v
				}
			} else {
				copy := make(map[string]interface{}, len(p))
				for k, v := range p {
					copy[k] = v
				}
				byID[id] = copy
				order = append(order, id)
			}
		}
	}

	// Rebuild ordered list
	merged := make([]interface{}, 0, len(order))
	for _, id := range order {
		if p, ok := byID[id]; ok {
			merged = append(merged, p)
		}
	}
	dst["providers"] = merged
}

// vaultKeyMap maps dotted YAML paths to vault key names for static config fields.
// Dynamic fields (providers, email accounts) are handled in their own PUT handlers.
var vaultKeyMap = map[string]string{
	"ai_gateway.token":                        "ai_gateway_token",
	"telegram.bot_token":                      "telegram_bot_token",
	"discord.bot_token":                       "discord_bot_token",
	"meshcentral.password":                    "meshcentral_password",
	"meshcentral.login_token":                 "meshcentral_token",
	"tailscale.api_key":                       "tailscale_api_key",
	"tailscale.tsnet.auth_key":                "tailscale_tsnet_authkey",
	"ansible.token":                           "ansible_token",
	"virustotal.api_key":                      "virustotal_api_key",
	"brave_search.api_key":                    "brave_search_api_key",
	"tts.elevenlabs.api_key":                  "tts_elevenlabs_api_key",
	"tts.minimax.api_key":                     "tts_minimax_api_key",
	"tts.mistral.api_key":                     "tts_mistral_api_key",
	"tts.xai.api_key":                         "tts_xai_api_key",
	"tts.openai.api_key":                      "tts_openai_api_key",
	"tts.stepfun.api_key":                     "tts_stepfun_api_key",
	"tts.resemble.api_key":                    "tts_resemble_api_key",
	"agentmail.api_key":                       "agentmail_api_key",
	"notifications.ntfy.token":                "ntfy_token",
	"auth.password_hash":                      "auth_password_hash",
	"auth.session_secret":                     "auth_session_secret",
	"auth.totp_secret":                        "auth_totp_secret",
	"home_assistant.access_token":             "home_assistant_access_token",
	"webdav.password":                         "webdav_password",
	"webdav.token":                            "webdav_token",
	"koofr.app_password":                      "koofr_password",
	"s3.access_key":                           "s3_access_key",
	"s3.secret_key":                           "s3_secret_key",
	"proxmox.secret":                          "proxmox_secret",
	"frigate.api_token":                       "frigate_api_token",
	"ruview.api_token":                        "ruview_api_token",
	"github.token":                            "github_token",
	"rocketchat.auth_token":                   "rocketchat_auth_token",
	"mqtt.password":                           "mqtt_password",
	"email.password":                          "email_password",
	"notifications.pushover.user_key":         "pushover_user_key",
	"notifications.pushover.app_token":        "pushover_app_token",
	"adguard.password":                        "adguard_password",
	"fritzbox.password":                       "fritzbox_password",
	"homepage.deploy_password":                "homepage_deploy_password",
	"homepage.deploy_key":                     "homepage_deploy_key",
	"uptime_kuma.api_key":                     "uptime_kuma_api_key",
	"grafana.api_key":                         "grafana_api_key",
	"egg_mode.shared_key":                     "egg_shared_key",
	"google_workspace.client_secret":          "google_workspace_client_secret",
	"onedrive.client_secret":                  "onedrive_client_secret",
	"paperless_ngx.api_token":                 "paperless_ngx_api_token",
	"netlify.token":                           "netlify_token",
	"here_now.api_key":                        "here_now_api_key",
	"treg.token":                              "treg_token",
	"vercel.token":                            "vercel_token",
	"telnyx.api_key":                          "telnyx_api_key",
	"cloudflare_tunnel.token":                 "cloudflared_token",
	"a2a.auth.api_key":                        "a2a_api_key",
	"a2a.auth.bearer_secret":                  "a2a_bearer_secret",
	"truenas.api_key":                         "truenas_api_key",
	"jellyfin.api_key":                        "jellyfin_api_key",
	"obsidian.api_key":                        "obsidian_api_key",
	"ldap.bind_password":                      "ldap_bind_password",
	"space_agent.admin_password":              "space_agent_admin_password",
	"manifest.api_key":                        "manifest_api_key",
	"manifest.postgres_password":              "manifest_postgres_password",
	"manifest.better_auth_secret":             "manifest_better_auth_secret",
	"omniroute.api_key":                       "omniroute_api_key",
	"omniroute.initial_password":              "omniroute_initial_password",
	"omniroute.jwt_secret":                    "omniroute_jwt_secret",
	"omniroute.api_key_secret":                "omniroute_api_key_secret",
	"omniroute.ws_bridge_secret":              "omniroute_ws_bridge_secret",
	"composio.api_key":                        "composio_api_key",
	"manus.api_key":                           "manus_api_key",
	"huggingface.token":                       "huggingface_token",
	"evomap.node_secret":                      "evomap_node_secret",
	"evomap.api_key":                          "evomap_api_key",
	"dograh.api_key":                          "dograh_api_key",
	"dograh.oss_jwt_secret":                   "dograh_oss_jwt_secret",
	"dograh.postgres_password":                "dograh_postgres_password",
	"dograh.redis_password":                   "dograh_redis_password",
	"dograh.minio_root_password":              "dograh_minio_root_password",
	"dograh.aurago_mcp_token":                 "dograh_aurago_mcp_token",
	"virtual_computers.boring_token":          "virtual_computers_boring_token",
	"virtual_computers.boring_anthropic_key":  "virtual_computers_anthropic_key",
	"virtual_computers.boring_openrouter_key": "virtual_computers_openrouter_key",
	"virtual_computers.s3_access_key_id":      "virtual_computers_s3_access_key_id",
	"virtual_computers.s3_secret_key":         "virtual_computers_s3_secret_key",
	"virtual_computers.garage_access_key_id":  "virtual_computers_garage_access_key_id",
	"virtual_computers.garage_secret_key":     "virtual_computers_garage_secret_key",
	"virtual_computers.garage_rpc_secret":     "virtual_computers_garage_rpc_secret",
}

// extractSecretsToVault walks a JSON patch map and moves sensitive values into the vault.
// Sensitive keys are removed from the patch so they never reach config.yaml.
// extractSecretsToVault moves sensitive credential fields out of the patch map
// and into the vault. It always strips sensitive fields from the patch to
// ensure they never reach config.yaml, even when no vault is available.
// Returns an error if any credential could not be written to the vault so that
// the caller can surface the failure instead of silently discarding credentials.
func extractSecretsToVault(patch map[string]interface{}, vault *security.Vault, logger *slog.Logger) error {
	return extractRecursive(patch, "", vault, logger)
}

// configSecretNoTrimPaths lists secrets that are saved verbatim: a broker password
// may legitimately start or end with whitespace.
var configSecretNoTrimPaths = map[string]bool{"mqtt.password": true}

func extractRecursive(m map[string]interface{}, prefix string, vault configSecretWriter, logger *slog.Logger) error {
	var firstErr error
	for key, val := range m {
		fullPath := key
		if prefix != "" {
			fullPath = prefix + "." + key
		}

		switch v := val.(type) {
		case map[string]interface{}:
			if fullPath == "three_d_printers.klipper.printers" {
				if converted, ok := numericKeyedMapToSlice(v); ok {
					m[key] = converted
					if err := extractKlipperPrinterAPIKeysToVault(converted, vault, logger); err != nil && firstErr == nil {
						firstErr = err
					}
					continue
				}
			}
			if fullPath == "go2rtc.streams" {
				if converted, ok := numericKeyedMapToSlice(v); ok {
					m[key] = converted
					if err := extractGo2RTCStreamSourcesToVault(converted, vault, logger); err != nil && firstErr == nil {
						firstErr = err
					}
					continue
				}
			}
			if fullPath == "a2a.client.remote_agents" {
				if converted, ok := numericKeyedMapToSlice(v); ok {
					m[key] = converted
					if err := extractA2ARemoteAgentSecretsToVault(converted, vault, logger); err != nil && firstErr == nil {
						firstErr = err
					}
					continue
				}
			}
			if err := extractRecursive(v, fullPath, vault, logger); err != nil && firstErr == nil {
				firstErr = err
			}
		case []interface{}:
			if fullPath == "three_d_printers.klipper.printers" {
				if err := extractKlipperPrinterAPIKeysToVault(v, vault, logger); err != nil && firstErr == nil {
					firstErr = err
				}
			}
			if fullPath == "go2rtc.streams" {
				if err := extractGo2RTCStreamSourcesToVault(v, vault, logger); err != nil && firstErr == nil {
					firstErr = err
				}
			}
			if fullPath == "a2a.client.remote_agents" {
				if err := extractA2ARemoteAgentSecretsToVault(v, vault, logger); err != nil && firstErr == nil {
					firstErr = err
				}
			}
		case string:
			_, isMappedVaultPath := vaultKeyMap[fullPath]
			if !sensitiveKeys[key] && !isMappedVaultPath {
				continue
			}
			// Always remove from patch — sensitive fields must never reach config.yaml.
			delete(m, key)
			// Empty or masked values are just removed, nothing to store. Pasted
			// secrets often carry a trailing newline or space; a few passwords are
			// exact strings and stay untouched (configSecretNoTrimPaths).
			if configSecretNoTrimPaths[fullPath] {
				if strings.TrimSpace(v) == "" || strings.TrimSpace(v) == "••••••••" {
					continue
				}
			} else {
				v = strings.TrimSpace(v)
				if v == "" || v == "••••••••" {
					continue
				}
			}
			if configSecretWriterMissing(vault) {
				// No vault available — credential is stripped but cannot be persisted.
				// Return an error so the caller can inform the user.
				if firstErr == nil {
					firstErr = fmt.Errorf("credential '%s' cannot be saved: no vault configured (AURAGO_MASTER_KEY required)", fullPath)
				}
				continue
			}
			// Check if this path maps to a known vault key
			vaultKey, ok := vaultKeyMap[fullPath]
			if !ok {
				// Unknown sensitive path — stripped from YAML, not stored
				logger.Warn("[Config] Sensitive field not in vault map, stripping from YAML", "path", fullPath)
				continue
			}
			if err := vault.WriteSecret(vaultKey, v); err != nil {
				logger.Error("[Config] Failed to write secret to vault", "key", vaultKey, "error", err)
				if firstErr == nil {
					firstErr = fmt.Errorf("failed to save credential '%s' to vault: %w", fullPath, err)
				}
			} else {
				logger.Info("[Config] Secret accepted for Vault storage", "key", vaultKey)
			}
		}
	}
	return firstErr
}

func extractKlipperPrinterAPIKeysToVault(items []interface{}, vault configSecretWriter, logger *slog.Logger) error {
	var firstErr error
	for _, item := range items {
		printer, ok := item.(map[string]interface{})
		if !ok {
			continue
		}
		raw, exists := printer["api_key"]
		if !exists {
			continue
		}
		delete(printer, "api_key")
		value, ok := raw.(string)
		if !ok {
			continue
		}
		value = strings.TrimSpace(value)
		if value == "" || value == "••••••••" {
			continue
		}
		id, _ := printer["id"].(string)
		id = strings.TrimSpace(id)
		vaultKey := config.ThreeDPrinterKlipperAPIKeyVaultKey(id)
		if vaultKey == "" {
			if firstErr == nil {
				firstErr = fmt.Errorf("credential 'three_d_printers.klipper.printers.api_key' cannot be saved: printer id is required")
			}
			continue
		}
		if configSecretWriterMissing(vault) {
			if firstErr == nil {
				firstErr = fmt.Errorf("credential 'three_d_printers.klipper.printers.%s.api_key' cannot be saved: no vault configured (AURAGO_MASTER_KEY required)", id)
			}
			continue
		}
		if err := vault.WriteSecret(vaultKey, value); err != nil {
			if logger != nil {
				logger.Error("[Config] Failed to write Klipper API key to vault", "key", vaultKey, "error", err)
			}
			if firstErr == nil {
				firstErr = fmt.Errorf("failed to save Klipper API key for printer %q to vault: %w", id, err)
			}
			continue
		}
		if logger != nil {
			logger.Info("[Config] Klipper API key accepted for Vault storage", "key", vaultKey)
		}
	}
	return firstErr
}

func extractGo2RTCStreamSourcesToVault(items []interface{}, vault configSecretWriter, logger *slog.Logger) error {
	changes, err := go2RTCSourceChanges(items, true)
	if err != nil {
		return err
	}
	if staged, ok := vault.(*configSecretMutations); ok && staged != nil && len(changes) > 0 {
		// Setup stages its writes; the shared config transaction publishes them
		// after the YAML is saved.
		for _, change := range changes {
			key := go2RTCChangeKey(change)
			if key == "" {
				return fmt.Errorf("invalid camera or account ID")
			}
			if !change.Delete {
				security.RegisterSensitive(change.Value)
			}
			*staged = append(*staged, vaultMutation{key: key, value: change.Value, delete: change.Delete})
		}
		return nil
	}
	if len(changes) == 0 {
		return nil
	}
	store, _ := vault.(*security.Vault)
	if store == nil {
		return fmt.Errorf("camera sources require the secrets vault")
	}
	txn, err := stageGo2RTCSourceChanges(&Server{Vault: store}, changes)
	if err != nil {
		return err
	}
	txn.Commit()
	return nil
}

type go2RTCSourceVaultSnapshot struct {
	value  string
	exists bool
}

type go2RTCSourceVaultTransaction struct {
	vault     *security.Vault
	previous  map[string]go2RTCSourceVaultSnapshot
	committed bool
}

func captureGo2RTCSourceVaultState(patch map[string]interface{}, vault *security.Vault) (*go2RTCSourceVaultTransaction, error) {
	txn := &go2RTCSourceVaultTransaction{vault: vault, previous: make(map[string]go2RTCSourceVaultSnapshot)}
	if vault == nil {
		return txn, nil
	}
	section, ok := patch["go2rtc"].(map[string]interface{})
	if !ok {
		return txn, nil
	}
	var items []interface{}
	switch streams := section["streams"].(type) {
	case []interface{}:
		items = streams
	case map[string]interface{}:
		items, _ = numericKeyedMapToSlice(streams)
	}
	changes, err := go2RTCSourceChanges(items, false)
	if err != nil {
		return nil, err
	}
	for _, change := range changes {
		key := config.Go2RTCSourceKey(change.ID, change.Role)
		if _, captured := txn.previous[key]; captured {
			continue
		}
		value, err := vault.ReadSecret(key)
		if err == nil {
			txn.previous[key] = go2RTCSourceVaultSnapshot{value: value, exists: true}
		} else if strings.Contains(strings.ToLower(err.Error()), "secret not found") {
			txn.previous[key] = go2RTCSourceVaultSnapshot{}
		} else {
			return nil, fmt.Errorf("read previous camera source: %w", err)
		}
	}

	return txn, nil
}

func (t *go2RTCSourceVaultTransaction) Commit() {
	if t != nil {
		t.committed = true
	}
}

func (t *go2RTCSourceVaultTransaction) Rollback() error {
	if t == nil || t.committed || t.vault == nil || len(t.previous) == 0 {
		return nil
	}
	var firstErr error
	for key, previous := range t.previous {
		var err error
		if previous.exists {
			err = t.vault.WriteSecret(key, previous.value)
		} else {
			err = t.vault.DeleteSecret(key)
		}
		if err != nil && firstErr == nil {
			firstErr = fmt.Errorf("restore %s: %w", key, err)
		}
	}
	t.committed = true
	return firstErr
}

func cleanupRemovedGo2RTCStreamSecrets(oldStreams, newStreams []config.Go2RTCStreamConfig, vault *security.Vault, logger *slog.Logger) {
	if vault == nil {
		return
	}
	remaining := map[string]bool{}
	for _, stream := range newStreams {
		remaining[stream.ID] = true
	}
	for _, stream := range oldStreams {
		if remaining[stream.ID] {
			continue
		}
		for _, role := range []string{"main", "sub", "snapshot"} {
			_ = vault.DeleteSecret(config.Go2RTCSourceKey(stream.ID, role))
		}
	}
}

// normalizeDetectiveYAMLSection trims the administrator-owned allowlist inside the merged
// YAML map, so a Config save cannot persist blank tools or blank operations.
func normalizeDetectiveYAMLSection(rawCfg map[string]interface{}) {
	section, ok := rawCfg["detective"].(map[string]interface{})
	if !ok {
		return
	}
	value, present := section["extra_read_operations"]
	if !present {
		return
	}
	entries, ok := value.(map[string]interface{})
	if !ok {
		section["extra_read_operations"] = map[string]interface{}{}
		return
	}
	cleaned := map[string]interface{}{}
	for tool, raw := range entries {
		name := strings.TrimSpace(tool)
		list, _ := raw.([]interface{})
		kept := []interface{}{}
		seen := map[string]bool{}
		for _, item := range list {
			operation, ok := item.(string)
			if !ok {
				continue
			}
			operation = strings.TrimSpace(operation)
			if operation == "" || seen[operation] {
				continue
			}
			seen[operation] = true
			kept = append(kept, operation)
		}
		if name != "" && len(kept) > 0 {
			cleaned[name] = kept
		}
	}
	section["extra_read_operations"] = cleaned
}

// agentMailConfigChanged compares two AgentMail sections. The struct carries a
// slice (allowed_senders), so == does not compile; a nil list and an empty list
// mean the same and must not restart the relay.
func agentMailConfigChanged(oldCfg, newCfg config.AgentMailConfig) bool {
	if len(oldCfg.AllowedSenders) == 0 {
		oldCfg.AllowedSenders = nil
	}
	if len(newCfg.AllowedSenders) == 0 {
		newCfg.AllowedSenders = nil
	}
	return !reflect.DeepEqual(oldCfg, newCfg)
}
