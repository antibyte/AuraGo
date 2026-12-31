package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"runtime"
	"strings"

	"aurago/internal/buildinfo"
	"aurago/internal/services/optimizer"
	"aurago/internal/tools"
	"aurago/internal/webassets"
)

func (s *Server) registerConfigAPIRoutes(mux *http.ServeMux, sse *SSEBroadcaster) {
	s.registerKaggleRoutes(mux)
	s.registerSelfTestRoutes(mux)
	mux.Handle("/api/agent/actions", requireAdmin(s, handleActionApprovals(s)))
	mux.Handle("/api/agent/action-policy/preview", requireAdmin(s, handleActionPolicyPreview(s)))
	mux.Handle("/api/agent/action-policy/catalog", requireAdmin(s, handleActionPolicyCatalog(s)))
	if !s.Cfg.WebConfig.Enabled {
		return
	}
	mux.Handle(mailReceiptsRoute, requireAdmin(s, handleMailReceipts(s)))
	mux.Handle(mailReceiptsRoute+"/", requireAdmin(s, handleMailReceipts(s)))
	for _, operation := range []string{"status", "download", "cancel", "test"} {
		mux.Handle("/api/guardian/injection-guard/"+operation, requireAdmin(s, handleInjectionGuard(s, operation)))
	}

	// Security audit — list hints and apply auto-fixable hardening measures
	mux.HandleFunc("/api/security/hints", handleSecurityHints(s))
	mux.HandleFunc("/api/security/harden", handleSecurityHarden(s))

	mux.Handle("/api/providers/status", requireAdmin(s, handleProviderStatus(s)))
	mux.Handle("/api/providers/test", requireAdmin(s, handleProviderTest(s)))
	mux.HandleFunc("/api/providers", handleProviders(s))
	mux.HandleFunc("/api/providers/capabilities", handleProviderCapabilities(s))
	mux.HandleFunc("/api/providers/pricing", handleProviderPricing(s))
	mux.HandleFunc("/api/models/catalog", handleModelCatalog(s))
	mux.HandleFunc("/api/email-accounts", handleEmailAccounts(s))
	mux.HandleFunc("/api/email-accounts/test", handleEmailAccountsTest(s))
	mux.HandleFunc("/api/mcp-servers", handleMCPServers(s))
	mux.HandleFunc("/api/mcp-secrets", handleMCPSecrets(s))
	mux.HandleFunc("/api/mcp-preferences", handleMCPPreferences(s))
	mux.HandleFunc("/api/mcp-runtime/servers", handleMCPRuntimeServers(s))
	mux.HandleFunc("/api/mcp-runtime/tools", handleMCPRuntimeTools(s))
	mux.HandleFunc("/api/mcp-runtime/test-connection", handleMCPRuntimeTestConnection(s))
	mux.HandleFunc("/api/composio/status", handleComposioStatus(s))
	mux.HandleFunc("/api/composio/test", handleComposioTest(s))
	mux.HandleFunc("/api/composio/toolkits", handleComposioToolkits(s))
	mux.HandleFunc("/api/composio/tools", handleComposioTools(s))
	mux.HandleFunc("/api/composio/auth-configs", handleComposioAuthConfigs(s))
	mux.HandleFunc("/api/composio/connected-accounts", handleComposioConnectedAccounts(s))
	mux.HandleFunc("/api/composio/connect-link", handleComposioConnectLink(s))
	mux.HandleFunc("/api/composio/callback", handleComposioCallback(s))
	mux.HandleFunc("/api/composio/selection", handleComposioSelection(s))
	mux.HandleFunc("/api/manus/status", handleManusStatus(s))
	mux.HandleFunc("/api/manus/test", handleManusTest(s))
	mux.HandleFunc("/api/manus/projects", handleManusProjects(s))
	mux.HandleFunc("/api/manus/connectors", handleManusConnectors(s))
	mux.HandleFunc("/api/manus/skills", handleManusSkills(s))
	mux.HandleFunc("/api/huggingface/status", handleHuggingFaceStatus(s))
	mux.HandleFunc("/api/huggingface/test", handleHuggingFaceTest(s))
	mux.HandleFunc("/api/huggingface/jobs", handleHuggingFaceJobs(s))
	mux.HandleFunc("/api/outgoing-webhooks", handleOutgoingWebhooks(s))
	mux.HandleFunc("/api/sandbox/status", handleSandboxStatus(s))
	mux.HandleFunc("/api/sandbox/shell-status", handleShellSandboxStatus(s))

	// MCP Server config API
	mux.HandleFunc("/api/mcp-server/tools", handleMCPServerTools(s))
	mux.HandleFunc("/api/mcp-server/token", handleMCPServerToken(s))
	mux.HandleFunc("/api/mcp-server/vscode-bridge", handleMCPServerVSCodeBridgeInfo(s))

	// Python Tool Bridge config API (Skill Manager UI helper)
	mux.HandleFunc("/api/python-tool-bridge/tools", handlePythonToolBridgeTools(s))

	// OAuth2 Authorization Code flow endpoints
	mux.Handle("/api/gog/", requireAdmin(s, handleGog(s)))
	mux.HandleFunc("/api/oauth/start", handleOAuthStart(s))
	mux.HandleFunc("/api/oauth/callback", handleOAuthCallback(s))
	mux.HandleFunc("/api/oauth/manual", handleOAuthManual(s))
	mux.HandleFunc("/api/oauth/status", handleOAuthStatus(s))
	mux.HandleFunc("/api/oauth/revoke", handleOAuthRevoke(s))

	// GitHub Copilot device-code flow endpoints
	mux.HandleFunc("/api/copilot/device-code", handleCopilotDeviceCode(s))
	mux.HandleFunc("/api/copilot/poll-token", handleCopilotPollToken(s))
	mux.HandleFunc("/api/copilot/models", handleCopilotModels(s))

	mux.HandleFunc("/api/config", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			handleGetConfig(s)(w, r)
		case http.MethodPut:
			requireAdmin(s, handleUpdateConfig(s)).ServeHTTP(w, r)
		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/config/schema", handleGetConfigSchema(s))
	mux.Handle("/api/config/rules", requireAdmin(s, handleConfigRules(s)))
	mux.Handle("/api/config/rules/", requireAdmin(s, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(strings.TrimSuffix(r.URL.Path, "/"), "/restore") {
			handleConfigRuleRestore(s)(w, r)
			return
		}
		handleConfigRuleByID(s)(w, r)
	})))
	mux.HandleFunc("/api/ui-language", handleUILanguage(s))
	// Lists models available on the configured Ollama instance.
	// Returns the model names as JSON so the UI can offer a model picker.
	mux.HandleFunc("/api/ollama/models", handleOllamaModels(s))
	// Returns status of the managed Ollama container.
	mux.HandleFunc("/api/ollama/managed/status", handleOllamaManagedStatus(s))
	// Creates/starts the managed Ollama container (recovery after manual deletion).
	mux.HandleFunc("/api/ollama/managed/recreate", handleOllamaManagedRecreate(s))
	// Tests MeshCentral connectivity using saved or provided credentials.
	mux.Handle("/api/meshcentral/test", requireAdmin(s, handleMeshCentralTest(s)))
	mux.HandleFunc("/api/restart", handleRestart(s))
	mux.HandleFunc("/api/embeddings/reset", handleEmbeddingsReset(s))
	mux.HandleFunc("/api/embeddings/test", handleEmbeddingsTest(s))
	mux.HandleFunc("/api/embeddings/status", handleEmbeddingsStatus(s))
	mux.HandleFunc("/api/embeddings/benchmark", handleEmbeddingsBenchmark(s))
	// Read-only integration connection checks. These probes use saved
	// configuration and stored Vault credentials and therefore require admin
	// authorization; they never send messages or execute remote actions.
	// Keep the read-only connection probe separate from the legacy Telegram
	// test-message route, which may be preserved by local updater commits.
	mux.Handle("/api/telegram/test-connection", requireAdmin(s, handleTelegramConnectionTest(s)))
	mux.Handle("/api/discord/test", requireAdmin(s, handleDiscordTest(s)))
	mux.Handle("/api/rocketchat/test", requireAdmin(s, handleRocketChatTest(s)))
	mux.Handle("/api/home-assistant/test", requireAdmin(s, handleHomeAssistantTest(s)))
	mux.Handle("/api/proxmox/test", requireAdmin(s, handleProxmoxTest(s)))
	mux.Handle("/api/s3/test", requireAdmin(s, handleS3Test(s)))
	mux.Handle("/api/jellyfin/test", requireAdmin(s, handleJellyfinTest(s)))
	mux.Handle("/api/truenas/test", requireAdmin(s, handleTrueNASTest(s)))
	mux.Handle("/api/obsidian/test", requireAdmin(s, handleObsidianTest(s)))
	mux.HandleFunc("/api/updates/check", handleUpdateCheck(s))
	mux.HandleFunc("/api/updates/install", handleUpdateInstall(s))
	mux.HandleFunc("/api/vault/status", handleVaultStatus(s))
	mux.Handle("/api/vault/secrets", requireAdmin(s, handleVaultSecrets(s)))
	mux.Handle("/api/vault", requireAdmin(s, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodDelete {
			handleVaultDelete(s)(w, r)
		} else {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})))

	// Backup & Restore (.ago archives)
	mux.Handle("/api/backup/create", requireAdmin(s, requireRebindingSafeHostWithoutLogin(s, handleBackupCreate(s))))
	mux.Handle("/api/backup/import", requireAdmin(s, requireRebindingSafeHostWithoutLogin(s, handleBackupImport(s))))
	mux.Handle("/api/backup/restore-status", requireAdmin(s, requireRebindingSafeHostWithoutLogin(s, handleBackupRestoreStatus(s))))
	mux.Handle("/api/backup/estimate", requireAdmin(s, requireRebindingSafeHostWithoutLogin(s, handleBackupEstimate(s))))
	mux.Handle("/api/backup/report", requireAdmin(s, requireRebindingSafeHostWithoutLogin(s, handleBackupReport(s))))

	// Chromecast discovery and the saved-device test announcement are admin-only.
	mux.Handle("/api/chromecast/discover", requireAdmin(s, handleChromecastDiscover(s)))
	mux.Handle("/api/chromecast/test", requireAdmin(s, handleChromecastTest(s)))

	// Linux Bluetooth / BlueZ administration. All routes require an
	// authenticated admin identity, including status and discovery.
	mux.Handle("/api/bluetooth/status", requireAdmin(s, handleBluetoothStatus(s)))
	mux.Handle("/api/bluetooth/reprobe", requireAdmin(s, handleBluetoothReprobe(s)))
	mux.Handle("/api/bluetooth/discover", requireAdmin(s, handleBluetoothDiscover(s)))
	mux.Handle("/api/bluetooth/devices/action", requireAdmin(s, handleBluetoothDeviceAction(s)))
	mux.Handle("/api/bluetooth/audio/test", requireAdmin(s, handleBluetoothAudioTest(s)))
	mux.Handle("/api/bluetooth/audio/stop", requireAdmin(s, handleBluetoothAudioStop(s)))
	mux.Handle("/api/bluetooth/power", requireAdmin(s, handleBluetoothPower(s)))
	mux.Handle("/api/bluetooth/discovery", requireAdmin(s, handleBluetoothDiscovery(s)))
	mux.Handle("/api/bluetooth/discoverable", requireAdmin(s, handleBluetoothDiscoverable(s)))
	mux.Handle("/api/bluetooth/interactions/", requireAdmin(s, handleBluetoothInteraction(s)))

	// Local SMB/NFS server share administration. Read and write routes both
	// require an authenticated administrator; backend policy remains enforced
	// by the shared manager used by the agent tool.
	mux.Handle("/api/network-shares/status", requireAdmin(s, handleNetworkSharesStatus(s)))
	mux.Handle("/api/network-shares/reprobe", requireAdmin(s, handleNetworkSharesReprobe(s)))
	mux.Handle("/api/network-shares/validate", requireAdmin(s, handleNetworkSharesValidate(s)))
	mux.Handle("/api/network-shares", requireAdmin(s, handleNetworkSharesCollection(s)))
	mux.Handle("/api/network-shares/", requireAdmin(s, handleNetworkShareByID(s)))

	// Runtime environment detection (Docker, socket, broadcast, firewall)
	mux.HandleFunc("/api/runtime", handleRuntime(s))
	mux.HandleFunc("/api/debug/helper-llm/stats", handleHelperLLMStats(s))

	// Homepage tool endpoints
	mux.HandleFunc("/api/homepage/status", handleHomepageStatus(s))
	mux.HandleFunc("/api/homepage/detect-workspace", handleHomepageDetectWorkspace(s))
	mux.HandleFunc("/api/homepage/test-connection", handleHomepageTestConnection(s))
	mux.HandleFunc("/api/homepage/history", handleHomepageHistory(s))
	mux.HandleFunc("/api/homepage/sites", handleHomepageSites(s))
	mux.HandleFunc("/api/homepage/sites/", handleHomepageSiteByID(s))
	mux.HandleFunc("/api/homepage/studio-preview", handleHomepageStudioPreviewLink(s))
	mux.HandleFunc("/api/homepage/studio-page", handleHomepageStudioPage(s))
	mux.HandleFunc("/api/homepage/studio-publish", handleHomepageStudioPublish(s))
	mux.HandleFunc("/api/homepage/studio-image", handleHomepageStudioImage(s, tools.GenerateImageContext))
	mux.HandleFunc(homepageStudioPreviewPrefix, handleHomepageStudioPreview(s))
	mux.HandleFunc("/api/homepage/designs", handleHomepageDesigns(s))
	mux.HandleFunc("/api/homepage/designs/select", handleHomepageDesignSelect(s))
	mux.HandleFunc("/api/homepage/designs/", handleHomepageDesignByID(s))
	mux.HandleFunc("/api/homepage/annotation-snapshot", handleHomepageAnnotationSnapshot(s))

	// Cloudflare Tunnel endpoints
	mux.HandleFunc("/api/tunnel/status", handleTunnelStatus(s))
	mux.HandleFunc("/api/tunnel/quick", handleTunnelQuick(s))

	// Netlify integration endpoints
	mux.HandleFunc("/api/netlify/status", handleNetlifyStatus(s))
	mux.HandleFunc("/api/netlify/test-connection", handleNetlifyTestConnection(s))
	mux.HandleFunc("/api/here-now/status", handleHereNowStatus(s))
	mux.Handle("/api/treg/", requireAdmin(s, handleTreg(s)))
	mux.HandleFunc("/api/here-now/test-connection", handleHereNowTestConnection(s))
	mux.HandleFunc("/api/here-now/accounts", handleHereNowAccounts(s))
	mux.HandleFunc("/api/vercel/status", handleVercelStatus(s))
	mux.HandleFunc("/api/vercel/test-connection", handleVercelTestConnection(s))

	// Google Workspace integration endpoints
	mux.Handle("/api/google-workspace/test", requireAdminUnlessGET(s, handleGoogleWorkspaceTest(s)))

	// OneDrive integration endpoints (Device Code Flow)
	mux.Handle("/api/onedrive/auth/start", requireAdmin(s, handleOneDriveAuthStart(s)))
	mux.Handle("/api/onedrive/auth/poll", requireAdmin(s, handleOneDriveAuthPoll(s)))
	mux.HandleFunc("/api/onedrive/auth/status", handleOneDriveAuthStatus(s))
	mux.Handle("/api/onedrive/auth/revoke", requireAdmin(s, handleOneDriveAuthRevoke(s)))
	mux.Handle("/api/onedrive/test", requireAdminUnlessGET(s, handleOneDriveTest(s)))

	// Music Generation endpoints
	mux.Handle("/api/music-generation/test", requireAdmin(s, handleMusicGenerationTest(s)))
	registerLocalMusicRoutes(mux, s)
	registerLocalASRRoutes(mux, s)
	registerRustFSRoutes(mux, s)

	// Video Generation endpoints
	mux.Handle("/api/video-generation/test", requireAdminUnlessGET(s, handleVideoGenerationTest(s)))

	// Image Generation endpoints
	mux.Handle("/api/image-generation/test", requireAdminUnlessGET(s, handleImageGenerationTest(s)))
	mux.HandleFunc("/api/image-gallery", handleImageGalleryList(s))
	mux.HandleFunc("/api/image-gallery/bulk-delete", handleImageGalleryBulkDelete(s))
	mux.HandleFunc("/api/image-gallery/", handleImageGalleryByID(s))

	// Media Registry endpoints (audio, documents, and agent-sent media)
	mux.HandleFunc("/api/media", handleMediaList(s))
	mux.HandleFunc("/api/media/bulk-delete", handleMediaBulkDelete(s))
	mux.HandleFunc("/api/media/", handleMediaByID(s))

	// AdGuard Home integration endpoints
	mux.HandleFunc("/api/adguard/status", handleAdGuardStatus(s))
	mux.HandleFunc("/api/adguard/test", handleAdGuardTest(s))
	registerKoofrHandlers(mux, s)
	registerWebDAVHandlers(mux, s)
	registerTelnyxHandlers(mux, s)
	registerTailscaleHandlers(mux, s)
	registerAIGatewayHandlers(mux, s)
	mux.HandleFunc("/api/uptime-kuma/status", handleUptimeKumaStatus(s))
	mux.HandleFunc("/api/uptime-kuma/test", handleUptimeKumaTest(s))
	mux.HandleFunc("/api/grafana/status", handleGrafanaStatus(s))
	mux.HandleFunc("/api/grafana/test", handleGrafanaTest(s))
	mux.HandleFunc("/api/evomap/status", handleEvomapStatus(s))
	mux.HandleFunc("/api/evomap/test", handleEvomapTest(s))
	mux.HandleFunc("/api/evomap/register", handleEvomapRegister(s))
	mux.HandleFunc("/api/agentmail/status", handleAgentMailStatus(s))
	mux.HandleFunc("/api/agentmail/test", handleAgentMailTest(s))
	mux.Handle("/api/frigate/test", requireAdmin(s, handleFrigateTest(s)))
	mux.Handle("/api/3d-printers/test", requireAdmin(s, handleThreeDPrinterTest(s)))
	mux.HandleFunc("/api/3d-printers/status", handleThreeDPrinterWidgetStatus(s))
	mux.HandleFunc("/api/3d-printers/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/camera/snapshot") {
			handleThreeDPrinterCameraSnapshot(s)(w, r)
			return
		}
		if strings.HasSuffix(r.URL.Path, "/camera/stream") {
			handleThreeDPrinterCameraStream(s)(w, r)
			return
		}
		jsonError(w, "Not found", http.StatusNotFound)
	})

	// MQTT integration endpoints
	mux.HandleFunc("/api/mqtt/status", handleMQTTStatus(s))
	mux.HandleFunc("/api/mqtt/test", handleMQTTTest(s))
	mux.HandleFunc("/api/mqtt/messages", handleMQTTMessages(s))

	// Fritz!Box integration endpoints
	mux.HandleFunc("/api/fritzbox/status", handleFritzBoxStatus(s))
	mux.HandleFunc("/api/fritzbox/test", handleFritzBoxTest(s))

	// Paperless-ngx integration endpoints
	mux.HandleFunc("/api/paperless/test", handlePaperlessTest(s))

	// LDAP integration endpoints
	mux.HandleFunc("/api/ldap/test", handleLDAPTest(s))

	// Document Creator endpoints
	mux.HandleFunc("/api/document-creator/test", handleGotenbergTest(s))
	mux.Handle("/api/media-conversion/test", requireAdmin(s, handleMediaConversionTest(s)))
	mux.HandleFunc("/api/browser-automation/status", handleBrowserAutomationStatus(s))
	mux.HandleFunc("/api/browser-automation/test", handleBrowserAutomationTest(s))
	mux.HandleFunc("/api/manifest/status", handleManifestStatus(s))
	mux.HandleFunc("/api/manifest/test", handleManifestTest(s))
	mux.HandleFunc("/api/manifest/start", handleManifestStart(s))
	mux.HandleFunc("/api/manifest/stop", handleManifestStop(s))
	mux.HandleFunc("/api/omniroute/status", handleOmniRouteStatus(s))
	mux.HandleFunc("/api/omniroute/test", handleOmniRouteTest(s))
	mux.HandleFunc("/api/omniroute/start", handleOmniRouteStart(s))
	mux.HandleFunc("/api/omniroute/stop", handleOmniRouteStop(s))
	mux.HandleFunc("/api/dograh/status", handleDograhStatus(s))
	mux.HandleFunc("/api/dograh/test", handleDograhTest(s))
	mux.HandleFunc("/api/dograh/start", handleDograhStart(s))
	mux.HandleFunc("/api/dograh/stop", handleDograhStop(s))
	mux.HandleFunc("/api/dograh/recreate", handleDograhRecreate(s))
	mux.HandleFunc("/api/dograh/provision-webhook", handleDograhProvisionWebhook(s))
	mux.HandleFunc("/api/dograh/register-aurago-mcp-tool", handleDograhRegisterAuraGoMCPTool(s))

	// YepAPI integration endpoints
	mux.Handle("/api/yepapi/test", requireAdmin(s, handleYepAPITest(s)))

	// Ansible endpoints
	mux.Handle("/api/ansible/test", requireAdmin(s, handleAnsibleTest(s)))
	mux.HandleFunc("/api/ansible/generate-token", handleAnsibleGenerateToken(s))

	// Local TTS sidecar endpoints
	mux.Handle("/api/tts/routes", requireAdmin(s, handleTTSRoutes(s)))
	mux.Handle("/api/tts/phonon/voices", requireAdmin(s, handlePhononVoices(s)))
	mux.Handle("/api/tts/phonon/voices/", requireAdmin(s, handlePhononVoiceDownload(s)))
	mux.HandleFunc("/api/piper/status", handlePiperStatus(s))
	mux.HandleFunc("/api/mirage/status", handleMirageStatus(s))
	mux.HandleFunc("/api/piper/voices", handlePiperVoices(s))
	mux.HandleFunc("/api/supertonic/status", handleSupertonicStatus(s))
	mux.HandleFunc("/api/supertonic/styles", handleSupertonicStyles(s))

	// A2A Protocol endpoints (config UI management)
	mux.HandleFunc("/api/a2a/status", handleA2AStatus(s))
	mux.HandleFunc("/api/a2a/remote-agents", handleA2ARemoteAgents(s))
	mux.HandleFunc("/api/a2a/card", handleA2ACard(s))
	mux.HandleFunc("/api/a2a/test", handleA2ATest(s))
	mux.HandleFunc("/api/a2a/remote-agents/test", handleA2ARemoteAgentTest(s))

	// Device Registry (inventory CRUD)
	mux.HandleFunc("/api/devices", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			handleListDevices(s)(w, r)
		case http.MethodPost:
			handleCreateDevice(s)(w, r)
		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/devices/", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			handleGetDevice(s)(w, r)
		case http.MethodPut:
			handleUpdateDevice(s)(w, r)
		case http.MethodDelete:
			handleDeleteDevice(s)(w, r)
		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/tools/mac_lookup", handleMACLookup(s))

	// Credentials Registry (vault-backed access data)
	mux.HandleFunc("/api/credentials", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			handleListCredentials(s)(w, r)
		case http.MethodPost:
			handleCreateCredential(s)(w, r)
		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/credentials/python-accessible", func(w http.ResponseWriter, r *http.Request) {
		handleListPythonAccessibleCredentials(s)(w, r)
	})
	mux.HandleFunc("/api/credentials/export/", func(w http.ResponseWriter, r *http.Request) {
		handleExportCredential(s)(w, r)
	})
	mux.HandleFunc("/api/credentials/", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			handleGetCredential(s)(w, r)
		case http.MethodPut:
			handleUpdateCredential(s)(w, r)
		case http.MethodDelete:
			handleDeleteCredential(s)(w, r)
		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})

	// Personality file management (create / read / delete .md files)
	mux.HandleFunc("/api/config/personality-files", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			handleGetPersonalityContent(s)(w, r)
		case http.MethodPost:
			handleSavePersonalityFile(s)(w, r)
		case http.MethodDelete:
			handleDeletePersonalityFile(s)(w, r)
		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})

	// Token admin API (requires web config enabled)
	if s.currentTokenManager() != nil {
		mux.HandleFunc("/api/tokens", func(w http.ResponseWriter, r *http.Request) {
			switch r.Method {
			case http.MethodGet:
				handleListTokens(s.currentTokenManager())(w, r)
			case http.MethodPost:
				if rejectWebhookMutationIfReadOnly(w, s) {
					return
				}
				handleCreateToken(s.currentTokenManager())(w, r)
			default:
				http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			}
		})
		mux.HandleFunc("/api/tokens/", func(w http.ResponseWriter, r *http.Request) {
			switch r.Method {
			case http.MethodPut:
				if rejectWebhookMutationIfReadOnly(w, s) {
					return
				}
				handleUpdateToken(s.currentTokenManager())(w, r)
			case http.MethodDelete:
				if rejectWebhookMutationIfReadOnly(w, s) {
					return
				}
				handleDeleteToken(s.currentTokenManager())(w, r)
			default:
				http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			}
		})
	}

	// Webhook admin API (requires web config enabled)
	if s.WebhookManager != nil {
		mux.HandleFunc("/api/webhooks", func(w http.ResponseWriter, r *http.Request) {
			switch r.Method {
			case http.MethodGet:
				handleListWebhooks(s, s.WebhookManager)(w, r)
			case http.MethodPost:
				handleCreateWebhook(s, s.WebhookManager)(w, r)
			default:
				http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			}
		})
		mux.HandleFunc("/api/webhooks/presets", handleWebhookPresets)
		mux.HandleFunc("/api/webhooks/log", handleWebhookLogGlobal(s.WebhookManager))
		mux.HandleFunc("/api/webhooks/", func(w http.ResponseWriter, r *http.Request) {
			path := strings.TrimPrefix(r.URL.Path, "/api/webhooks/")
			parts := strings.Split(path, "/")
			if len(parts) >= 2 && parts[1] == "log" {
				handleWebhookLog(s.WebhookManager)(w, r)
				return
			}
			if len(parts) >= 2 && parts[1] == "test" {
				handleTestWebhook(s.WebhookManager, s.WebhookHandler)(w, r)
				return
			}
			switch r.Method {
			case http.MethodPut:
				handleUpdateWebhook(s, s.WebhookManager)(w, r)
			case http.MethodDelete:
				handleDeleteWebhook(s, s.WebhookManager)(w, r)
			default:
				http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			}
		})
	} else {
		// Return empty list when webhooks are disabled so the UI doesn't get a 404.
		mux.HandleFunc("/api/webhooks", func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			w.Write([]byte("[]"))
		})
	}

	// Dashboard API endpoints
	mux.HandleFunc("/api/dashboard/system", handleDashboardSystem(s, sse, s.StartedAt))
	mux.HandleFunc("/api/dashboard/mood-history", handleDashboardMoodHistory(s))
	mux.HandleFunc("/api/dashboard/emotion-history", handleDashboardEmotionHistory(s))
	mux.HandleFunc("/api/dashboard/memory", handleDashboardMemory(s))
	mux.HandleFunc("/api/dashboard/memory/curation", handleDashboardMemoryCuration(s))
	mux.HandleFunc("/api/dashboard/memory/curation/dry-run", handleDashboardMemoryCuration(s))
	mux.Handle("/api/dashboard/memory/curation/apply", requireAdmin(s, handleDashboardMemoryCuration(s)))
	mux.Handle("/api/dashboard/memory/curation/", requireAdmin(s, handleDashboardMemoryCuration(s)))
	mux.Handle("/api/dashboard/memory/reflection/run", requireAdmin(s, handleDashboardMemoryReflectionRun(s)))
	mux.HandleFunc("/api/dashboard/memory/hygiene", handleDashboardMemoryHygiene(s))
	mux.HandleFunc("/api/dashboard/memory/hygiene/dry-run", handleDashboardMemoryHygiene(s))
	mux.Handle("/api/dashboard/memory/hygiene/apply", requireAdmin(s, handleDashboardMemoryHygiene(s)))
	mux.Handle("/api/memory/conflicts/resolve", requireAdmin(s, handleMemoryConflictResolve(s)))
	mux.HandleFunc("/api/dashboard/core-memory", handleDashboardCoreMemory(s))
	mux.HandleFunc("/api/dashboard/core-memory/mutate", handleDashboardCoreMemoryMutate(s, sse))
	mux.HandleFunc("/api/dashboard/profile", handleDashboardProfile(s))
	mux.HandleFunc("/api/dashboard/profile/entry", handleDashboardProfileEntry(s))
	mux.HandleFunc("/api/dashboard/activity", handleDashboardActivity(s))
	mux.HandleFunc("/api/dashboard/audit", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodDelete {
			requireAdmin(s, handleDashboardAudit(s, sse)).ServeHTTP(w, r)
			return
		}
		handleDashboardAudit(s, sse)(w, r)
	})
	mux.Handle("/api/dashboard/audit/", requireAdmin(s, handleDashboardAuditByID(s, sse)))
	mux.Handle("/api/dashboard/cronjobs", requireAdmin(s, handleDashboardCronjobs(s)))
	mux.Handle("/api/dashboard/cronjobs/", requireAdmin(s, handleDashboardCronjobByID(s)))
	mux.Handle("/api/dashboard/summary", requireAdmin(s, handleDashboardSummary(s)))
	mux.Handle("/api/operational-issues", requireAdmin(s, handleOperationalIssues(s)))
	mux.Handle("/api/operational-issues/", requireAdmin(s, handleOperationalIssues(s)))
	mux.Handle("/api/cron", requireAdmin(s, handleCronAPI(s)))
	mux.Handle("/api/cron/", requireAdmin(s, handleCronAPI(s)))
	mux.HandleFunc("/api/background-tasks", handleBackgroundTasks(s))
	mux.HandleFunc("/api/background-tasks/", handleBackgroundTaskByID(s))
	mux.HandleFunc("/api/dashboard/prompt-stats", handleDashboardPromptStats())
	mux.HandleFunc("/api/dashboard/tool-stats", handleDashboardToolStats(s.Cfg))
	mux.HandleFunc("/api/dashboard/github-repos", handleDashboardGitHubRepos(s))
	mux.HandleFunc("/api/github/repos", handleGitHubReposForUI(s))
	mux.HandleFunc("/api/dashboard/logs", handleDashboardLogs(s))
	mux.HandleFunc("/api/dashboard/overview", handleDashboardOverview(s))
	mux.HandleFunc("/api/dashboard/maintenance/status", handleDashboardMaintenanceStatus(s))
	mux.HandleFunc("/api/dashboard/notes", handleDashboardNotes(s))
	mux.HandleFunc("/api/dashboard/optimization", optimizer.OptimizationDashboardHandler)
	mux.HandleFunc("/api/memory/activity-overview", handleActivityOverview(s))
	mux.HandleFunc("/api/dashboard/journal", handleDashboardJournal(s))
	mux.HandleFunc("/api/dashboard/journal/summaries", handleDashboardJournalSummary(s))
	mux.HandleFunc("/api/dashboard/journal/stats", handleDashboardJournalStats(s))
	mux.HandleFunc("/api/dashboard/helper-llm", handleDashboardHelperLLM(s))
	mux.HandleFunc("/api/dashboard/guardian", handleDashboardGuardian(s))
	mux.HandleFunc("/api/dashboard/errors", handleDashboardErrors(s))
	mux.HandleFunc("/api/dashboard/compression", handleDashboardCompression(s))
	mux.HandleFunc("/api/dashboard/mission-history", handleDashboardMissionHistory(s))
	mux.Handle("/api/knowledge-graph/node", requireAdminUnlessGET(s, handleKnowledgeGraphNodeDetail(s)))
	mux.Handle("/api/knowledge-graph/node/protect", requireAdmin(s, handleKnowledgeGraphNodeProtect(s)))
	mux.Handle("/api/knowledge-graph/edge", requireAdmin(s, handleKnowledgeGraphEdgeMutate(s)))
	mux.HandleFunc("/api/knowledge-graph/edge/claims", handleKnowledgeGraphEdgeClaims(s))
	mux.HandleFunc("/api/knowledge-graph/conflicts", handleKnowledgeGraphConflicts(s))
	mux.Handle("/api/knowledge-graph/conflicts/resolve", requireAdmin(s, handleKnowledgeGraphConflictResolve(s)))
	mux.HandleFunc("/api/knowledge-graph/nodes", handleKnowledgeGraphNodes(s))
	mux.HandleFunc("/api/knowledge-graph/edges", handleKnowledgeGraphEdges(s))
	mux.HandleFunc("/api/knowledge-graph/important", handleKnowledgeGraphImportant(s))
	mux.HandleFunc("/api/knowledge-graph/stats", handleKnowledgeGraphStats(s))
	mux.HandleFunc("/api/knowledge-graph/search", handleKnowledgeGraphSearch(s))
	mux.HandleFunc("/api/knowledge-graph/quality", handleKnowledgeGraphQuality(s))
	mux.HandleFunc("/api/knowledge-graph/health", handleKnowledgeGraphHealth(s))
	mux.Handle("/api/knowledge-graph/merge", requireAdmin(s, handleKnowledgeGraphMerge(s)))

	// System endpoints
	mux.HandleFunc("/api/system/os", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"os": runtime.GOOS})
	})

	mux.HandleFunc("/api/system/info", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		info := tools.GetHostInfo()
		build := buildinfo.Current()
		resp := map[string]string{
			"hostname":         info.Hostname,
			"os":               info.OS,
			"platform":         info.Platform,
			"platform_version": info.PlatformVersion,
			"kernel_version":   info.KernelVersion,
			"go_version":       runtime.Version(),
			"go_arch":          runtime.GOARCH,
			"build_id":         build.BuildID,
			"asset_set_id":     webassets.Default.Pin.ID,
			"assets_ready":     fmt.Sprintf("%t", webassets.Default.Ready()),
			"vcs_revision":     build.VCSRevision,
			"vcs_time":         build.VCSTime,
			"vcs_modified":     fmt.Sprintf("%t", build.VCSModified),
		}
		json.NewEncoder(w).Encode(resp)
	})

	// File Indexing API endpoints
	mux.HandleFunc("/api/indexing/status", handleIndexingStatus(s))
	mux.HandleFunc("/api/indexing/rescan", handleIndexingRescan(s))
	mux.HandleFunc("/api/indexing/directories", handleIndexingDirectories(s))

	// FileIndexer→KG Debug/Inspection endpoints
	mux.HandleFunc("/api/debug/kg-file-sync-stats", handleDebugKGFileSyncStats(s))
	mux.HandleFunc("/api/debug/kg-orphans", handleDebugKGOrphans(s))
	mux.HandleFunc("/api/debug/file-sync-status", handleDebugFileSyncStatus(s))
	mux.HandleFunc("/api/debug/file-sync-last-run", handleDebugFileSyncLastRun(s))
	mux.HandleFunc("/api/debug/kg-file-entities", handleDebugKGFileEntities(s))
	mux.HandleFunc("/api/debug/kg-node-sources", handleDebugKGNodeSources(s))
	mux.Handle("/api/debug/kg-file-sync-cleanup", requireAdmin(s, handleDebugKGFileSyncCleanup(s)))

	// Mission Control API endpoints (enhanced with triggers and queue)
	mux.HandleFunc("/api/missions", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			handleListMissionsV2(s)(w, r)
		case http.MethodPost:
			handleCreateMissionV2(s)(w, r)
		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})

	// Mission Control API endpoints v2 (enhanced with triggers and queue)
	mux.HandleFunc("/api/missions/v2", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			handleListMissionsV2(s)(w, r)
		case http.MethodPost:
			handleCreateMissionV2(s)(w, r)
		default:
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/missions/v2/queue", handleMissionQueue(s))
	mux.HandleFunc("/api/missions/v2/execution", handleMissionsV2ByExecution(s))
	mux.HandleFunc("/api/missions/v2/dependencies", handleMissionDependencies(s))
	mux.HandleFunc("/api/missions/v2/history", handleMissionV2History(s))
	mux.HandleFunc("/api/missions/v2/remote-targets", handleMissionRemoteTargets(s))
	mux.HandleFunc("/api/missions/v2/", handleMissionV2ByID(s))
	mux.HandleFunc("/api/internal/missions/sync", handleInternalMissionSync(s))
	mux.HandleFunc("/api/internal/missions/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/run") {
			handleInternalMissionRun(s)(w, r)
			return
		}
		handleInternalMissionDelete(s)(w, r)
	})
}
