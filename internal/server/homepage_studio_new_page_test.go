package server

import (
	"strings"
	"testing"

	"aurago/internal/config"
)

func TestHomepageStudioModelChoice(t *testing.T) {
	s := &Server{Cfg: &config.Config{}}
	s.Cfg.Providers = []config.ProviderEntry{
		{ID: "main", Type: "openai", Model: "gpt-main"},
		{ID: "embed", Type: "openai", Model: "embed-1", Usage: config.ProviderUsageDecisions},
	}

	cases := []struct {
		name         string
		ctx          desktopChatContext
		wantProvider string
		wantModel    string
		wantErr      bool
	}{
		{name: "no choice keeps the normal route", ctx: desktopChatContext{HomepageMode: true}},
		{name: "model without provider is ignored", ctx: desktopChatContext{HomepageMode: true, Model: "x"}},
		{name: "provider default model", ctx: desktopChatContext{HomepageMode: true, ProviderID: " main "}, wantProvider: "main"},
		{name: "provider and model", ctx: desktopChatContext{HomepageMode: true, ProviderID: "main", Model: " gpt-other "}, wantProvider: "main", wantModel: "gpt-other"},
		{name: "unknown provider", ctx: desktopChatContext{HomepageMode: true, ProviderID: "nope"}, wantErr: true},
		{name: "provider not for chat", ctx: desktopChatContext{HomepageMode: true, ProviderID: "embed"}, wantErr: true},
		{name: "control characters in model", ctx: desktopChatContext{HomepageMode: true, ProviderID: "main", Model: "a\nb"}, wantErr: true},
		{name: "overlong model", ctx: desktopChatContext{HomepageMode: true, ProviderID: "main", Model: strings.Repeat("m", homepageStudioMaxModelLength+1)}, wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			provider, model, err := homepageStudioModelChoice(s, tc.ctx)
			if (err != nil) != tc.wantErr {
				t.Fatalf("err = %v, wantErr %v", err, tc.wantErr)
			}
			if provider != tc.wantProvider || model != tc.wantModel {
				t.Fatalf("got (%q, %q), want (%q, %q)", provider, model, tc.wantProvider, tc.wantModel)
			}
		})
	}
}

func TestHomepageStudioNewPagePrompt(t *testing.T) {
	prompt := buildHomepageStudioAgentContext(desktopChatContext{HomepageMode: true, NewSite: true})
	if !strings.Contains(prompt, "\"New page\" dialog") || !strings.Contains(prompt, "create a NEW homepage project") {
		t.Fatalf("new-page turn must tell the agent to create a new project:\n%s", prompt)
	}
	plain := buildHomepageStudioAgentContext(desktopChatContext{HomepageMode: true})
	if strings.Contains(plain, "\"New page\" dialog") {
		t.Fatalf("an ordinary turn must not carry the new-page instruction")
	}
}
