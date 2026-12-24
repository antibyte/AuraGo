package server

import (
	"errors"
	"strings"

	"aurago/internal/config"
	"aurago/internal/llm"
)

// Provider and model a client chose for one desktop feature (Homepage Studio, Code
// Studio). Callers word the errors for their own window.

// chosenChatModelMaxLength bounds a client-chosen model name.
const chosenChatModelMaxLength = 200

var (
	errChosenProviderUnavailable = errors.New("the chosen model provider is not available for chat")
	errChosenModelInvalid        = errors.New("the chosen model name is invalid")
)

// chosenChatModel validates a client's choice. Without a provider there is no choice
// (nil, "", nil); a model without a provider is ignored, because a model name only
// means something for one provider. An empty model keeps the provider's own.
// FindProvider may write to cfg, so hold CfgMu or pass a copy.
func chosenChatModel(cfg *config.Config, providerID, model string) (*config.ProviderEntry, string, error) {
	providerID = strings.TrimSpace(providerID)
	if cfg == nil || providerID == "" {
		return nil, "", nil
	}
	provider := usableChatProvider(cfg, providerID)
	if provider == nil {
		return nil, "", errChosenProviderUnavailable
	}
	model = strings.TrimSpace(model)
	if len(model) > chosenChatModelMaxLength || strings.ContainsFunc(model, func(r rune) bool { return r < 0x20 || r == 0x7f }) {
		return nil, "", errChosenModelInvalid
	}
	return provider, model, nil
}

// usableChatProvider returns the configured provider id when it may serve general
// chat, otherwise nil.
func usableChatProvider(cfg *config.Config, id string) *config.ProviderEntry {
	if id == "" {
		return nil
	}
	provider := cfg.FindProvider(id)
	if provider == nil || !config.ProviderUsageAllowsGeneralChat(provider) {
		return nil
	}
	return provider
}

// hasChatModel reports whether cfg names a model that could answer, the main one or its
// fallback. A server that was never set up has a client all the same, and even a provider
// type (config.migrateInlineProviders), but no address and no model. An incomplete or broken
// provider counts: its own error says what is wrong with it.
func hasChatModel(cfg *config.Config) bool {
	return namesMainModel(cfg) || cfg.FallbackLLM.Enabled && (cfg.FallbackLLM.BaseURL != "" || cfg.FallbackLLM.AccountID != "")
}

func namesMainModel(cfg *config.Config) bool {
	return strings.TrimSpace(cfg.LLM.Model) != "" || strings.TrimSpace(cfg.LLM.BaseURL) != ""
}

// applyChosenChatModel points cfg at a chosen provider and returns its client. The
// choice is exact: an empty model means the provider's own, and no fallback answers in
// its place.
func applyChosenChatModel(cfg *config.Config, provider *config.ProviderEntry, model string) llm.ChatClient {
	cfg.LLM.Model = provider.Model
	if model = strings.TrimSpace(model); model != "" {
		cfg.LLM.Model = model
	}
	cfg.FallbackLLM.Enabled = false
	return applyChatProvider(cfg, provider)
}

// applyChatProvider sets the connection of cfg.LLM. Set the model and the fallback
// before: the client is built from cfg.
func applyChatProvider(cfg *config.Config, provider *config.ProviderEntry) llm.ChatClient {
	cfg.LLM.Provider = provider.ID
	cfg.LLM.ProviderType = provider.Type
	cfg.LLM.BaseURL = provider.BaseURL
	cfg.LLM.APIKey = provider.APIKey
	cfg.LLM.AccountID = provider.AccountID
	return llm.WrapOpenAIClient(llm.NewClientFromProviderWithConfig(cfg, provider.Type, provider.BaseURL, provider.APIKey, provider.AccountID, provider.GatewayID))
}
