package agent

import (
	"aurago/internal/tools"
	"encoding/json"
	"fmt"
	"sync/atomic"

	openai "github.com/sashabaranov/go-openai"
)

var discoveryRunCounter atomic.Uint64

func acquireDiscoveryRun() string {
	id := fmt.Sprintf("run:%d", discoveryRunCounter.Add(1))
	discoverToolsState.mu.Lock()
	if discoverToolsState.liveRuns == nil {
		discoverToolsState.liveRuns = make(map[string]bool)
	}
	discoverToolsState.liveRuns[id] = true
	discoverToolsState.mu.Unlock()
	return id
}

func releaseDiscoveryRun(id string) {
	discoverToolsState.mu.Lock()
	defer discoverToolsState.mu.Unlock()
	delete(discoverToolsState.liveRuns, id)
	delete(discoverToolsState.snapshots, id)
	delete(discoverToolsState.requested, id)
	forgetDiscoverSearchOrdersLocked(id)
}

// discoveryReinjectsSchemas reports whether the main loop re-attaches the
// schemas of hidden native tools that discovery or a direct call requested
// (agent_loop.go, before each request). A stable-prompt, frozen-catalog or
// prepared-prompt run keeps its tool list fixed, so there a hidden tool stays
// reachable only through invoke_tool.
func discoveryReinjectsSchemas(runCfg RunConfig, useNative bool) bool {
	return useNative && !runCfg.StableSystemPrompt && runCfg.NativeToolSchemas == nil && runCfg.PreparedPrompt == nil
}

func (dc *DispatchContext) discoveryKey() string {
	if dc.DiscoveryRunID != "" {
		return dc.DiscoveryRunID
	}
	return dc.SessionID
}

func dispatchCatalogSchemas(dc *DispatchContext) []openai.Tool {
	if dc == nil || dc.Cfg == nil {
		return nil
	}
	policy := BuildToolingPolicy(dc.Cfg, "")
	flags := buildToolFeatureFlags(RunConfig{
		Config: dc.Cfg, IsCoAgent: dc.IsCoAgent, InvasionDB: dc.InvasionDB,
		RemoteHub: dc.RemoteHub, MediaRegistryDB: dc.MediaRegistryDB,
		HomepageRegistryDB: dc.HomepageRegistryDB, ContactsDB: dc.ContactsDB,
		PlannerDB: dc.PlannerDB, SQLConnectionsDB: dc.SQLConnectionsDB,
		SQLConnectionPool: dc.SQLConnectionPool, ShortTermMem: dc.ShortTermMem,
		MessageSource: dc.MessageSource, SessionID: dc.SessionID, FormaWebOwner: dc.FormaWebOwner,
		IsMission: dc.MissionID != "", IsMaintenance: dc.IsMaintenance,
	}, policy)
	schemas := BuildNativeToolSchemas(dc.Cfg.Directories.SkillsDir, dc.Manifest, flags, dc.Logger)
	if dc.ToolScopeRestricted {
		names := make([]string, 0, len(dc.AllowedTools))
		for name := range dc.AllowedTools {
			names = append(names, name)
		}
		schemas = filterSchemasByAllowedTools(schemas, names)
	}
	return schemas
}

func configuredNativeToolEnabled(dc *DispatchContext, name string) bool {
	// The network shares schema is already filtered by the local SMB/NFS probe.
	if name == "network_shares" {
		return dc.Cfg != nil && dc.Cfg.NetworkShares.Enabled
	}
	schemas := BuildNativeToolSchemas(dc.Cfg.Directories.SkillsDir, dc.Manifest, buildToolFlagsFromConfig(dc.Cfg), dc.Logger)
	for _, schema := range schemas {
		if schema.Function != nil && canonicalActionName(schema.Function.Name) == canonicalActionName(name) {
			return true
		}
	}
	return false
}

func setRunDiscoverToolsState(dc *DispatchContext, all, active []openai.Tool) {
	SetDiscoverToolsState(dc.discoveryKey(), all, active, dc.Cfg.Directories.PromptsDir, dc)
}

func applyCatalogScope(catalog *ToolCatalog, dc *DispatchContext) {
	addIntegrationCatalogEntries(catalog, dc)
	applyCatalogEntryPolicies(catalog, dc)
}

func applyCatalogEntryPolicies(catalog *ToolCatalog, dc *DispatchContext) {
	local := *dc
	var policyValid bool
	local.Cfg, policyValid = dispatchAuthorization(dc.Cfg)
	revoked := revokedNativeTools(dc.Cfg, local.Cfg)
	dc = &local
	for _, entry := range catalog.Entries() {
		if !policyValid || revoked[entry.Name] || revoked[entry.Routing.NativeAction] {
			entry.Enabled, entry.Active, entry.Status, entry.HiddenReason = false, false, ToolStatusDisabled, "authorization_changed"
			continue
		}
		if !catalogEntryAllowed(dc, entry) {
			entry.Enabled, entry.Active, entry.Status, entry.HiddenReason = false, false, ToolStatusDisabled, "out_of_scope"
			continue
		}
		entry.ReadOnly = catalogReadOnly(dc.Cfg, entry)
		if reason := toolRuntimeUnavailable(dc, entry.Name); reason != "" {
			// A runtime-filtered schema must not disguise an enabled integration
			// as config-disabled. Keep this metadata out of the callable schemas.
			missingConfigured := !entry.Enabled && entry.HiddenReason == "config_disabled" && configuredNativeToolEnabled(dc, entry.Name)
			if missingConfigured || entry.Enabled && (dc.ExecutionHooks == nil || dc.ExecutionHooks.HandleTool == nil) {
				entry.Enabled, entry.Active, entry.Status, entry.HiddenReason = false, false, ToolStatusNeedsSetup, reason
			}
		}
		if !entry.Enabled {
			continue
		}
		peerMCPGateway := isA2ARun(dc) && entry.Name == "mcp_call"
		if entry.Kind != ToolKindNative && !peerMCPGateway {
			if catalogRoleToolRestriction(ToolCall{Action: catalogEntryAction(entry)}, dc) != "" {
				entry.Enabled, entry.Active, entry.Status, entry.HiddenReason = false, false, ToolStatusDisabled, "role_restricted"
			}
			continue
		}
		ops := toolCatalogOperationField(entry, "operation")
		if peerMCPGateway {
			// The shared gateway describes its operations in prose.
			ops = []string{"list_servers", "list_tools", "call_tool"}
		}
		if len(ops) == 0 {
			if catalogRoleToolRestriction(ToolCall{Action: entry.Name}, dc) != "" {
				entry.Enabled, entry.Active, entry.Status, entry.HiddenReason = false, false, ToolStatusDisabled, "role_restricted"
			}
			continue
		}
		allowed := make([]string, 0, len(ops))
		for _, op := range ops {
			if catalogRoleToolRestriction(ToolCall{Action: entry.Name, Operation: op}, dc) == "" {
				allowed = append(allowed, op)
			}
		}
		if len(allowed) == len(ops) {
			continue
		}
		if len(allowed) == 0 {
			entry.Enabled, entry.Active, entry.Status, entry.HiddenReason = false, false, ToolStatusDisabled, "role_restricted"
			continue
		}
		// Never mutate cached schemas shared with another run.
		raw, _ := json.Marshal(entry.Schema)
		var cloned openai.Tool
		if json.Unmarshal(raw, &cloned) == nil {
			entry.Schema = cloned
			props, _ := schemaParameters(cloned)["properties"].(map[string]interface{})
			if op, ok := props["operation"].(map[string]interface{}); ok {
				op["enum"] = allowed
			}
		}
	}
}

func catalogEntryAllowed(dc *DispatchContext, entry *ToolCatalogEntry) bool {
	return dispatchToolAllowed(dc, catalogEntryAction(entry))
}

func catalogEntryAction(entry *ToolCatalogEntry) string {
	action := entry.Routing.NativeAction
	if entry.Kind == ToolKindSkill {
		action = "execute_skill"
	}
	if entry.Kind == ToolKindCustom {
		action = "run_tool"
	}
	if action == "" {
		action = entry.Name
	}
	return action
}

func addIntegrationCatalogEntries(catalog *ToolCatalog, dc *DispatchContext) {
	if parent, ok := catalog.Get("mcp_call"); ok && parent.Enabled && dispatchToolAllowed(dc, "mcp_call") {
		if manager := tools.GetMCPManager(); manager != nil {
			for _, item := range manager.CachedTools("") {
				// The server writes the description and the schema: every refresh
				// vets them (cached by content) before the model can read them.
				catalog.add(mcpCatalogEntry(dc, parent, item))
			}
		}
	}
	parent, packageEnabled := catalog.Get("activate_agent_skill")
	if manager := tools.DefaultAgentSkillManager(); manager != nil && packageEnabled && parent.Enabled && dispatchToolAllowed(dc, "activate_agent_skill") {
		if entries, err := manager.ListAgentSkills(true, ""); err == nil {
			for _, item := range entries {
				if !agentSkillAllowed(dc, item.Name) || ensureAgentSkillUsable(&item) != nil {
					continue
				}
				catalog.add(&ToolCatalogEntry{Name: "package__" + item.Name, Kind: ToolKindPackage, Aliases: []string{item.Name}, Category: "agent_skills", Description: item.Description, Enabled: true, Status: ToolStatusHidden, HiddenReason: "on_demand_package", Routing: ToolRouting{NativeAction: "activate_agent_skill", SkillName: item.Name}})
			}
		}
	}
}

func discoveryRunKey(cfg RunConfig) string {
	if cfg.DiscoveryRunID != "" {
		return cfg.DiscoveryRunID
	}
	return cfg.SessionID
}

func scopedCatalogSchemas(schemas []openai.Tool, dc *DispatchContext) []openai.Tool {
	if dc == nil {
		return schemas
	}
	// This view only filters supplied schemas. Discovery still needs disabled
	// entries to distinguish unavailable tools from unknown names.
	catalog := newToolCatalog(schemas, schemas, "", false)
	applyCatalogEntryPolicies(catalog, dc)
	result := make([]openai.Tool, 0, len(schemas))
	for _, schema := range schemas {
		if schema.Function == nil {
			continue
		}
		if entry, ok := catalog.Get(schema.Function.Name); ok && entry.Enabled {
			result = append(result, entry.Schema)
		}
	}
	return result
}
